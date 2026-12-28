import type { GameConfig } from './config'
import { advancePlayerGauge } from './actionGauge'
import {
  addCoins,
  areTilesDisabledByShroud,
  computeFocalTileForCell,
  getConnectedCopperTileCells,
  getEffectiveBeaconLevel,
  getEffectiveBossRuleId,
  getEffectiveMaterial,
  getGuidingStarRollsForCell,
  getMaterialMatchesAt,
  getMirroredMaterialForCell,
  hasActiveCharm,
  isChargeGainingBeacon,
  isCharmActive,
  isPieceDisabled,
  isPlainPiece,
  spendCharge
} from './effects'
import {
  getBeaconDef,
  getBossRuleDef,
  getCharmDef,
  getPieceUpgrade,
  getTileDef,
  type ScoreLineCtx,
  type ScorePieceCtx
} from './factories'
import { pickRandom } from './rng'
import {
  LINE_ORDER,
  STANDARD_LINES,
  type CellIndex,
  type CombatState,
  type CompletedLine,
  type FocalTileInfo,
  type GameEvent,
  type LineId,
  type OwnedItemState,
  type PieceInstance,
  type RngState,
  type RunState,
  type ScoreLogCategory,
  type ScoreLogNode
} from './types'

export interface ResolvedCopySnapshots {
  /** Charm index -> resolved target Charm owned state (null if cycle or blacklisted/non-copyable). */
  charmCopies: Map<number, OwnedItemState | null>
}

export function resolveCopySnapshots(state: CombatState): ResolvedCopySnapshots {
  const charmCopies = new Map<number, OwnedItemState | null>()
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!
    if (charm.defId !== 'blueprint_prism' || !isCharmActive(state, charm.uid)) continue
    const visited = new Set<number>([i])
    let cursor = i + 1
    let resolved: OwnedItemState | null = null
    while (cursor < state.charms.length) {
      if (visited.has(cursor)) {
        resolved = null
        break
      }
      visited.add(cursor)
      const target = state.charms[cursor]!
      if (!isCharmActive(state, target.uid)) {
        resolved = null
        break
      }
      if (target.defId === 'blueprint_prism') {
        cursor += 1
        continue
      }
      const def = getCharmDef(target.defId)
      if (!def || !def.copyable || def.blacklistedForCopy) {
        resolved = null
        break
      }
      resolved = target
      break
    }
    charmCopies.set(i, resolved)
  }

  return { charmCopies }
}

export interface LineScoreResult {
  line: CompletedLine
  base: number
  mult: number
  forkMult: number
  globalMult: number
  followUp: number
  totalDamage: number
  pieceExecutions: Record<number, number>
  engravingTriggersCount: number
  scoredCells: CellIndex[]
  triggeredBeaconLines: LineId[]
  logNode: ScoreLogNode
}

type LogGroupKey = 'pieces_tiles' | 'beacon_piece' | 'beacon_line' | 'focal' | 'charms' | 'boss'

const LOG_GROUP_LABELS: Record<LogGroupKey, string> = {
  pieces_tiles: 'Pieces & Tiles',
  beacon_piece: 'Beacon (Piece)',
  beacon_line: 'Beacon (Line)',
  focal: 'Focal Tile',
  charms: 'Charms',
  boss: 'Boss Modifiers'
}

export function scoreCompletedLine(opts: {
  run: RunState
  state: CombatState
  config: GameConfig
  rngState: RngState
  events: GameEvent[]
  line: CompletedLine
  lineCount: number
  snapshots: ResolvedCopySnapshots
}): LineScoreResult {
  const { run, state, config, rngState, events, line, lineCount, snapshots } = opts
  const sortedCells = [...line.cells].sort((a, b) => a - b) as CellIndex[]
  const linePieces = sortedCells
    .map(cell => ({ cell, piece: state.grid[cell] }))
    .filter((entry): entry is { cell: CellIndex; piece: PieceInstance } =>
      entry.piece != null && entry.piece.owner === 'player'
    )

  let lineBase = 0
  const initialBaseMult = config.baseLineMult ?? 2
  let lineMult = initialBaseMult
  let followUp = 0
  let engravingTriggersCount = 0
  let attemptedResonantOnAmplifying = false
  let radiantLv3BeaconTriggers = 0
  const chargeAtStart = state.charge
  let logSeq = 0
  const nextLogId = (prefix: string) => `${line.id}-${prefix}-${++logSeq}`

  const logGroups: Record<LogGroupKey, ScoreLogNode[]> = {
    pieces_tiles: [],
    beacon_piece: [],
    beacon_line: [],
    focal: [],
    charms: [],
    boss: []
  }

  let activeLogGroup: LogGroupKey = 'pieces_tiles'
  let activeLogNode: ScoreLogNode | null = null

  const pushLogNode = (group: LogGroupKey, node: ScoreLogNode) => {
    logGroups[group].push(node)
  }

  const hasLogContribution = (node: ScoreLogNode, eventsBefore: number): boolean => (
    Boolean(node.deltaBase)
    || Boolean(node.deltaMult)
    || (node.mulMult !== undefined && node.mulMult !== 1)
    || Boolean(node.followUp)
    || Boolean(node.sideEffects && node.sideEffects.length > 0)
    || Boolean(node.children && node.children.length > 0)
    || node.balancedFromBase !== undefined
    || events.length > eventsBefore
  )

  const makeLogNode = (
    category: ScoreLogCategory,
    label: string,
    sourceId?: string
  ): ScoreLogNode => ({
    id: nextLogId(category),
    category,
    label,
    ...(sourceId ? { sourceId } : {}),
    children: []
  })

  const recordLogDelta = (
    field: 'deltaBase' | 'deltaMult' | 'mulMult' | 'followUp',
    val: number,
    sideEffect?: string
  ) => {
    const target = activeLogNode
    if (!target) return
    if (field === 'mulMult') {
      target.mulMult = (target.mulMult ?? 1) * val
    } else {
      target[field] = (target[field] ?? 0) + val
    }
    if (sideEffect) {
      target.sideEffects = target.sideEffects ?? []
      target.sideEffects.push(sideEffect)
    }
  }

  type StepTarget = {
    targetKind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'
    cell?: CellIndex
    popupCell?: CellIndex
    beaconName?: string
    lineId?: LineId
    charmIndex?: number
  }

  let activeTarget: StepTarget = { targetKind: 'line', lineId: line.beaconLineId ?? undefined }

  const emitStep = (
    label: string,
    source: string,
    tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count',
    delta?: number,
    targetOverride?: StepTarget,
    valueOverride?: { base: number; mult: number }
  ) => {
    const tgt = targetOverride ?? activeTarget
    events.push({
      type: 'SCORE_STEP',
      targetKind: tgt.targetKind,
      cell: tgt.cell,
      popupCell: tgt.popupCell,
      beaconName: tgt.beaconName,
      lineId: tgt.lineId,
      charmIndex: tgt.charmIndex,
      source,
      label,
      tone,
      currentBase: valueOverride?.base ?? lineBase,
      currentMult: valueOverride?.mult ?? lineMult,
      delta
    })
  }

  const addBase = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    lineBase += amount
    recordLogDelta('deltaBase', amount)
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Base`, cell: targetOverride?.popupCell ?? cell, value: amount, tone: 'base' })
    emitStep(`+${amount} Base`, source, 'base', amount, targetOverride)
  }
  const addMult = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    lineMult += amount
    recordLogDelta('deltaMult', amount)
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Mult`, cell: targetOverride?.popupCell ?? cell, value: amount, tone: 'mult' })
    emitStep(`+${amount} Mult`, source, 'mult', amount, targetOverride)
  }
  const mulMult = (factor: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (factor === 1) return
    lineMult *= factor
    recordLogDelta('mulMult', factor)
    events.push({ type: 'TRIGGER_BADGE', source, label: `×${factor} Mult`, cell: targetOverride?.popupCell ?? cell, value: factor, tone: 'mult' })
    emitStep(`×${factor} Mult`, source, 'mult', factor, targetOverride)
  }
  const addFollowUp = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    followUp += amount
    recordLogDelta('followUp', amount)
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Dmg`, cell: targetOverride?.popupCell ?? cell, value: amount, tone: 'dmg' })
    emitStep(`+${amount} Dmg`, source, 'dmg', amount, targetOverride)
  }
  const healPlayer = (amount: number, source: string) => {
    if (amount <= 0) return
    const before = state.playerHp
    state.playerHp = Math.min(state.playerMaxHp, state.playerHp + amount)
    const gained = state.playerHp - before
    if (gained > 0) {
      if (activeLogNode) {
        activeLogNode.sideEffects = activeLogNode.sideEffects ?? []
        activeLogNode.sideEffects.push(`+${gained} HP`)
      }
      events.push({ type: 'PLAYER_HEALED', amount: gained, remainingHp: state.playerHp, source })
      emitStep(`+${gained} HP`, source, 'hp', gained)
    }
  }
  const gainAegis = (amount: number, source: string) => {
    if (amount <= 0) return
    const maxStacks = config.aegisMaxStacks ?? 2
    const before = state.aegisStacks
    state.aegisStacks = Math.min(maxStacks, state.aegisStacks + amount)
    const gained = state.aegisStacks - before
    if (gained > 0) {
      if (activeLogNode) {
        activeLogNode.sideEffects = activeLogNode.sideEffects ?? []
        activeLogNode.sideEffects.push(`+${gained} Aegis`)
      }
      events.push({ type: 'AEGIS_GAINED', total: state.aegisStacks, source })
      emitStep(`+${gained} Aegis`, source, 'count', gained)
    }
  }

  // Per-session Focal Tile cache helper
  if (!state.sessionFocalCache) {
    state.sessionFocalCache = {}
  }
  const getSessionFocal = (cell: CellIndex): FocalTileInfo | null => {
    const cached = state.sessionFocalCache![cell]
    if (cached !== undefined) return cached
    const computed = computeFocalTileForCell(state.beacons, cell, rngState)
    state.sessionFocalCache![cell] = computed
    return computed
  }

  const watchedBeacon = line.beaconLineId ? state.beacons[line.beaconLineId] : null
  const watchedBeaconDef = watchedBeacon ? getBeaconDef(watchedBeacon.defId) : undefined

  // Crowning check (non-stacking): if finishing piece has Crowning engraving, all Beacons in this scoring instance act as +1 Level.
  if (
    state.lastPlacedCell !== null
    && linePieces.some(lp => lp.cell === state.lastPlacedCell && lp.piece.engraving === 'crowning')
  ) {
    if (!state.crowningActiveThisSession) {
      state.crowningActiveThisSession = true
      events.push({ type: 'TRIGGER_BADGE', source: 'Crowning', label: '[Crowning!]', cell: state.lastPlacedCell, tone: 'count' })
      emitStep('[Crowning!]', 'Crowning', 'count', undefined, { targetKind: 'piece', cell: state.lastPlacedCell })
    }
  }

  const astrolabeBonus = hasActiveCharm(state, 'astrolabe') ? 1 : 0
  const watchedEffLevel = watchedBeacon && watchedBeaconDef
    ? getEffectiveBeaconLevel(watchedBeacon, watchedBeaconDef, state.crowningActiveThisSession, astrolabeBonus)
    : 1

  const allPlain = linePieces.every(lp => isPlainPiece(lp.piece))
  const effectiveBossRule = getEffectiveBossRuleId(state)
  const isSilencer = effectiveBossRule === 'silencer'
  const silencerBlocks = isSilencer && allPlain
  const bossDef = getBossRuleDef(effectiveBossRule)
  const isEraser = Boolean(bossDef?.disablesFirstEngraving)
  const eraserCell = isEraser && linePieces.length > 0 ? linePieces[0]!.cell : null

  // V6/V10 Charm modifiers computed once for the line (including Blueprint Prism copies)
  let forkBonusAdd = 0
  let amberEngravingRetriggers = 0
  let waxStampRemaining = 0
  let crossroadSignCount = 0
  let echoChamberCount = 0
  for (let i = 0; i < state.charms.length; i++) {
    const c = state.charms[i]!
    if (!isCharmActive(state, c.uid)) continue
    const cd = getCharmDef(c.defId)
    if (cd?.forkBonusAdd && lineCount > 1) forkBonusAdd += cd.forkBonusAdd
    if (cd?.amberEngravingRetriggers) amberEngravingRetriggers += cd.amberEngravingRetriggers
    if (cd?.firstEngravingRetrigger) waxStampRemaining += 1
    if (c.defId === 'crossroad_sign') crossroadSignCount += 1
    if (c.defId === 'echo_chamber') echoChamberCount += 1

    const copied = snapshots.charmCopies.get(i)
    if (copied) {
      const ccd = getCharmDef(copied.defId)
      if (ccd?.forkBonusAdd && lineCount > 1) forkBonusAdd += ccd.forkBonusAdd
      if (ccd?.amberEngravingRetriggers) amberEngravingRetriggers += ccd.amberEngravingRetriggers
      if (ccd?.firstEngravingRetrigger) waxStampRemaining += 1
      if (copied.defId === 'crossroad_sign') crossroadSignCount += 1
      if (copied.defId === 'echo_chamber') echoChamberCount += 1
    }
  }

  // Garnet Sconce Pre-Check (before Beacons run):
  // If any piece in linePieces qualifies for a Radiant Focal Tile, count active garnet_sconce + Prism copies.
  let extraRadiantBeaconTriggers = 0
  let garnetSconceCount = 0
  for (let i = 0; i < state.charms.length; i++) {
    const c = state.charms[i]!
    if (!isCharmActive(state, c.uid)) continue
    if (c.defId === 'garnet_sconce') garnetSconceCount += 1
    const copied = snapshots.charmCopies.get(i)
    if (copied?.defId === 'garnet_sconce') garnetSconceCount += 1
  }
  if (garnetSconceCount > 0) {
    const hasRadiantFocalInLine = linePieces.some(({ cell, piece }) => {
      if (cell !== state.lastPlacedCell && piece.engraving !== 'focusing') return false
      return getSessionFocal(cell)?.category === 'radiant'
    })
    if (hasRadiantFocalInLine) {
      extraRadiantBeaconTriggers = garnetSconceCount
    }
  }

  const pieceExecutions: Record<number, number> = {}
  let lineRetriggerCount = 0
  const copperConductedCells = new Set<CellIndex>()
  const amplifyingFreeUsedCells = new Set<CellIndex>()
  const triggeredBeaconLines = new Set<LineId>()
  const tilesDisabledByShroud = areTilesDisabledByShroud(state)

  const makeLineCtx = (target: StepTarget, isPrismCopy = false, actorUid?: string): ScoreLineCtx => {
    activeTarget = target
    return {
      run,
      state,
      config,
      rngState,
      events,
      line,
      lineCount,
      pieces: linePieces,
      isPrismCopy,
      actorUid,
      addBase: (amt, src) => addBase(amt, src, undefined, target),
      addMult: (amt, src) => addMult(amt, src, undefined, target),
      mulMult: (fac, src) => mulMult(fac, src, undefined, target),
      addFollowUp: (amt, src) => addFollowUp(amt, src, undefined, target),
      healPlayer,
      gainAegis
    }
  }

  // Helper to run a Beacon trigger + notify onBeaconTriggered Charms (+ Pillar Pin with Tollbooth & Blueprint Prism)
  const triggerPillarPinForCell = (targetCell: CellIndex | undefined) => {
    if (tilesDisabledByShroud) return
    const fallbackCell = linePieces[0]?.cell
    const pinCell = targetCell ?? fallbackCell
    if (pinCell === undefined) return
    const pinPiece = state.grid[pinCell]
    const tileItem = state.tiles[pinCell]
    const tileDef = tileItem ? getTileDef(tileItem.defId) : undefined
    if (!pinPiece || !tileItem || !tileDef?.onScorePiece) return

    if (!state.pillarPinUsedByUid) state.pillarPinUsedByUid = []

    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!
      if (!isCharmActive(state, charm.uid)) continue
      const copied = snapshots.charmCopies.get(i)
      const isPin = charm.defId === 'pillar_pin' || copied?.defId === 'pillar_pin'
      if (!isPin) continue
      if (state.pillarPinUsedByUid.includes(charm.uid)) continue

      // Enforce Tollbooth
      if (effectiveBossRule === 'tollbooth') {
        if (state.coins >= 1) {
          addCoins(state, -1, events, 'Tollbooth', true)
        } else {
          events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need $1)', cell: pinCell })
          continue
        }
      }

      state.pillarPinUsedByUid.push(charm.uid)
      state.pillarPinUsedThisSession = true
      const pinRolls = getGuidingStarRollsForCell(state, pinCell)
      events.push({ type: 'TRIGGER_BADGE', source: 'Pillar Pin', label: 'Retrigger Tile', cell: pinCell, tone: 'count' })

      const tileLog = makeLogNode('tile', `Pillar Pin → ${tileDef.name} @ Cell ${pinCell}`, tileItem.defId)
      activeLogGroup = 'charms'
      activeLogNode = tileLog
      pushLogNode('charms', tileLog)

      const tCtx: ScorePieceCtx = {
        run,
        state,
        config,
        rngState,
        events,
        line,
        cell: pinCell,
        piece: pinPiece,
        hasGuidingStar: pinRolls > 1,
        guidingStarRolls: pinRolls,
        isCompletingPiece: state.lastPlacedCell === pinCell,
        addBase: (amt, src) => addBase(amt, src, pinCell, { targetKind: 'tile', cell: pinCell }),
        addMult: (amt, src) => addMult(amt, src, pinCell, { targetKind: 'tile', cell: pinCell }),
        mulMult: (fac, src) => mulMult(fac, src, pinCell, { targetKind: 'tile', cell: pinCell }),
        addFollowUp: (amt, src) => addFollowUp(amt, src, pinCell, { targetKind: 'tile', cell: pinCell }),
        healPlayer,
        gainAegis,
        triggerInternalPieceRetrigger: () => {},
        triggerInternalTileRetrigger: () => {}
      }
      tileDef.onScorePiece(tCtx, tileItem)
      activeLogNode = null
    }
  }

  const notifyBeaconCharms = (
    bLineId: LineId,
    bItem: OwnedItemState,
    bDef: NonNullable<ReturnType<typeof getBeaconDef>>,
    effLvl: number,
    triggeredCell?: CellIndex
  ) => {
    const bTarget: StepTarget = { targetKind: 'beacon', lineId: bLineId }
    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!
      if (!isCharmActive(state, charm.uid)) continue
      const cDef = getCharmDef(charm.defId)
      if (cDef?.onBeaconTriggered) {
        const cLog = makeLogNode('charm', cDef.name, charm.defId)
        const evBefore = events.length
        activeLogGroup = 'charms'
        activeLogNode = cLog
        const bCtx: ScoreLineCtx = { ...makeLineCtx(bTarget, false, charm.uid), triggeredCell }
        cDef.onBeaconTriggered(bCtx, bItem, bDef, effLvl, charm)
        activeLogNode = null
        if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
      }
      const copied = snapshots.charmCopies.get(i)
      if (copied) {
        const ccDef = getCharmDef(copied.defId)
        if (ccDef?.onBeaconTriggered) {
          const cLog = makeLogNode('charm', `${ccDef.name} (Prism)`, copied.defId)
          const evBefore = events.length
          activeLogGroup = 'charms'
          activeLogNode = cLog
          const bCtx: ScoreLineCtx = { ...makeLineCtx(bTarget, true, charm.uid), triggeredCell }
          ccDef.onBeaconTriggered(bCtx, bItem, bDef, effLvl, copied)
          activeLogNode = null
          if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
        }
      }
    }
    activeLogNode = null
    if (bDef.beaconCategory === 'vanguard') {
      triggerPillarPinForCell(triggeredCell)
    }
  }

  // 1. Per-piece pipeline in strict 0 -> 8 order.
  for (let idx = 0; idx < linePieces.length; idx++) {
    const { cell, piece } = linePieces[idx]!
    if (isPieceDisabled(piece)) {
      pieceExecutions[cell] = 0
      const disabledLog = makeLogNode('piece', `Disabled @ Cell ${cell}`, piece.uid)
      pushLogNode('pieces_tiles', disabledLog)
      emitStep('Disabled', 'Disabled', 'count', 0, { targetKind: 'piece', cell })
      continue
    }
    const isCompletingPiece = state.lastPlacedCell === cell
    const silencerBlocksPiece = isSilencer && isPlainPiece(piece)

    // Compute additive external retriggers from Beacon (+ copied) and Charms (+ copied).
    let externalRetriggers = 0
    if (watchedBeacon && watchedBeaconDef?.getExternalRetriggerCount && !silencerBlocksPiece) {
      externalRetriggers += watchedBeaconDef.getExternalRetriggerCount(line, cell, idx, watchedBeacon, state, watchedEffLevel)
    }
    for (let cIdx = 0; cIdx < state.charms.length; cIdx++) {
      const charm = state.charms[cIdx]!
      if (!isCharmActive(state, charm.uid)) continue
      const cDef = getCharmDef(charm.defId)
      if (cDef?.getExternalRetriggerCount) {
        externalRetriggers += cDef.getExternalRetriggerCount(line, cell, idx, charm, state)
      }
      const copied = snapshots.charmCopies.get(cIdx)
      if (copied) {
        const ccDef = getCharmDef(copied.defId)
        if (ccDef?.getExternalRetriggerCount) {
          externalRetriggers += ccDef.getExternalRetriggerCount(line, cell, idx, copied, state)
        }
      }
    }
    // Crossroad Sign: shared pivot piece in a Fork retriggers 1 extra time per copy.
    if (lineCount > 1 && crossroadSignCount > 0 && state.lastPlacedCell === cell) {
      externalRetriggers += crossroadSignCount
    }

    const totalCycles = Math.max(1, 1 + externalRetriggers)
    let executionsForPiece = 0

    for (let cycle = 0; cycle < totalCycles; cycle++) {
      if (executionsForPiece >= config.retriggerHardCap) break
      if (cycle > 0) {
        lineRetriggerCount += 1
      }

      const cellGuidingRolls = getGuidingStarRollsForCell(state, cell)
      const cellHasGuidingStar = cellGuidingRolls > 1

      let allowEchoing = true
      let allowResonant = true
      let allowAmplifying = true
      let echoingQueued = false
      let resonantQueued = false
      let amplifyingQueued = false

      const makePieceCtx = (kind: 'piece' | 'tile', targetOverride?: StepTarget): ScorePieceCtx => {
        const resolvedTarget = targetOverride ?? { targetKind: kind, cell }
        activeTarget = resolvedTarget
        return {
          run,
          state,
          config,
          rngState,
          events,
          line,
          cell,
          piece,
          hasGuidingStar: cellHasGuidingStar,
          guidingStarRolls: cellGuidingRolls,
          isCompletingPiece,
          addBase: (amt, src) => addBase(amt, src, cell, resolvedTarget),
          addMult: (amt, src) => addMult(amt, src, cell, resolvedTarget),
          mulMult: (fac, src) => mulMult(fac, src, cell, resolvedTarget),
          addFollowUp: (amt, src) => addFollowUp(amt, src, cell, resolvedTarget),
          healPlayer,
          gainAegis,
          triggerInternalPieceRetrigger: (flagKey, src) => {
            if (flagKey === 'echoing') {
              if (!allowEchoing || echoingQueued) return
              echoingQueued = true
              events.push({ type: 'TRIGGER_BADGE', source: src, label: 'Echo!', cell, tone: 'count' })
              emitStep('Echo!', src, 'count', 1, resolvedTarget)
            } else if (flagKey === 'amplifying_tile') {
              if (!allowAmplifying || amplifyingQueued) return
              amplifyingQueued = true
              events.push({ type: 'TRIGGER_BADGE', source: src, label: 'Amplify!', cell, tone: 'count' })
              emitStep('Amplify!', src, 'count', 1, resolvedTarget)
            }
          },
          triggerInternalTileRetrigger: (flagKey, src) => {
            if (flagKey === 'resonant') {
              if (!allowResonant || resonantQueued) return
              if (state.tiles[cell]?.defId === 'amplifying_tile') {
                attemptedResonantOnAmplifying = true
              }
              if (tilesDisabledByShroud) return
              resonantQueued = true
              events.push({ type: 'TRIGGER_BADGE', source: src, label: 'Resonate!', cell, tone: 'count' })
              emitStep('Resonate!', src, 'count', 1, resolvedTarget)
            }
          }
        }
      }

      const runTileBeneathCore = (): boolean => {
        if (tilesDisabledByShroud) return false
        const tileItem = state.tiles[cell]
        const tileDef = tileItem ? getTileDef(tileItem.defId) : undefined
        if (!tileItem || !tileDef?.onScorePiece) return false
        let tileAllowed = false
        if (effectiveBossRule === 'tollbooth') {
          if (state.coins >= 1) {
            addCoins(state, -1, events, 'Tollbooth', true)
            tileAllowed = true
          } else {
            events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need $1)', cell })
          }
        } else {
          tileAllowed = true
        }
        if (!tileAllowed) return false

        const tileLog = makeLogNode('tile', `${tileDef.name} @ Cell ${cell}`, tileItem.defId)
        activeLogGroup = 'pieces_tiles'
        activeLogNode = tileLog
        if (tileItem.defId !== 'amplifying_tile') {
          pushLogNode('pieces_tiles', tileLog)
        }
        amplifyingQueued = false
        tileDef.onScorePiece(makePieceCtx('tile'), tileItem)
        activeLogNode = null

        const wantsAmplify = amplifyingQueued && executionsForPiece < config.retriggerHardCap
        amplifyingQueued = false
        return wantsAmplify
      }

      const runCopperConductivity = () => {
        if (tilesDisabledByShroud) return
        const effMatForCopper = getEffectiveMaterial(piece)
        const mirroredForCopper = getMirroredMaterialForCell(state, cell)
        if (
          !getPieceUpgrade(effMatForCopper)?.triggersConnectedCopperTiles
          && !getPieceUpgrade(mirroredForCopper ?? undefined)?.triggersConnectedCopperTiles
        ) return
        if (copperConductedCells.has(cell)) return
        copperConductedCells.add(cell)
        const connectedCells = getConnectedCopperTileCells(state, cell)
        let firedCopperCount = 0
        for (const cCell of connectedCells) {
          const cTile = state.tiles[cCell]
          const cTileDef = cTile ? getTileDef(cTile.defId) : undefined
          if (!cTile || !cTileDef?.onScorePiece) continue
          let cAllowed = true
          if (effectiveBossRule === 'tollbooth') {
            if (state.coins >= 1) {
              addCoins(state, -1, events, 'Tollbooth', true)
            } else {
              events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need $1)', cell: cCell })
              cAllowed = false
            }
          }
          if (cAllowed) {
            firedCopperCount += 1
            if (!line.cells.includes(cCell)) {
              state.copperOutOfLineTileTriggered = true
            }
            const cLog = makeLogNode('copper_tile', `Copper → ${cTileDef.name} @ Cell ${cCell}`, cTile.defId)
            activeLogGroup = 'pieces_tiles'
            activeLogNode = cLog
            pushLogNode('pieces_tiles', cLog)
            events.push({ type: 'TRIGGER_BADGE', source: 'Copper', label: 'Conducted!', cell: cCell, tone: 'count' })
            const conductedCtx: ScorePieceCtx = {
              ...makePieceCtx('tile', { targetKind: 'tile', cell: cCell }),
              cell: cCell
            }
            cTileDef.onScorePiece(conductedCtx, cTile)
            activeLogNode = null
          }
        }
        if (firedCopperCount > (state.copperChainTilesThisScore ?? 0)) {
          state.copperChainTilesThisScore = firedCopperCount
        }
      }

      const runPieceAndUpgrades = (
        passLabel?: string,
        isRetriggerPass = false,
        opts: { runTile?: boolean; runCopper?: boolean } = { runTile: true, runCopper: true }
      ) => {
        if (executionsForPiece >= config.retriggerHardCap) return
        executionsForPiece += 1

        const pieceLog = makeLogNode(
          isRetriggerPass ? 'retrigger' : 'piece',
          passLabel ?? `${piece.isAnchor ? 'X*' : 'X'} @ Cell ${cell}`,
          piece.uid
        )
        activeLogGroup = 'pieces_tiles'
        activeLogNode = pieceLog
        pushLogNode('pieces_tiles', pieceLog)

        const rawBaseAdd = (amt: number, src: string) => {
          addBase(amt, src, cell, { targetKind: 'piece', cell })
        }
        const getPieceCtx = (): ScorePieceCtx => ({
          ...makePieceCtx('piece'),
          addBase: rawBaseAdd
        })

        // 1. Piece Base & Grown Stats
        const totalBase = piece.baseValue + piece.bonusBase + (piece.wanderingBase ?? 0)
        lineBase += totalBase
        recordLogDelta('deltaBase', totalBase)
        emitStep(`+${totalBase}`, piece.isAnchor ? 'X*' : 'X', 'base', totalBase, { targetKind: 'piece', cell })

        const totalBonusMult = piece.bonusMult + (piece.jadeMult ?? 0)
        if (totalBonusMult !== 0) {
          lineMult += totalBonusMult
          recordLogDelta('deltaMult', totalBonusMult)
          emitStep(`+${totalBonusMult} Mult`, 'Bonus', 'mult', totalBonusMult, { targetKind: 'piece', cell })
        }

        const mat = getEffectiveMaterial(piece)
        const mirroredMat = getMirroredMaterialForCell(state, cell)
        const computeEngRuns = (): number => {
          let engRuns = 1
          if (mat === 'amber' || mirroredMat === 'amber') {
            engRuns += 1
          }
          if (amberEngravingRetriggers > 0 && getMaterialMatchesAt(state, cell, piece, ['amber'])) {
            engRuns += amberEngravingRetriggers
          }
          if (waxStampRemaining > 0) {
            engRuns += 1
            waxStampRemaining -= 1
          }
          return engRuns
        }

        // 2. Pre-Beacon Charge: run Empowering engraving here so Charge-using Tiles/Beacons see +1 Charge.
        if (piece.engraving === 'empowering' && eraserCell !== cell) {
          const engDef = getPieceUpgrade('empowering')
          const engRuns = computeEngRuns()
          const empCtx = getPieceCtx()
          for (let er = 0; er < engRuns; er++) {
            engDef?.onScore?.(empCtx)
            engravingTriggersCount += 1
          }
        }

        // 3. Engraving (onScore) — skip empowering (already ran in Step 2); keep Amber / Fossil Locket / Wax Stamp repetition.
        if (eraserCell === cell && piece.engraving) {
          events.push({ type: 'BOSS_EVENT', bossRule: 'eraser', message: 'Engraving disabled', cell })
        } else if (piece.engraving && piece.engraving !== 'empowering') {
          const engDef = getPieceUpgrade(piece.engraving)
          const engRuns = computeEngRuns()
          const engCtx = getPieceCtx()
          for (let er = 0; er < engRuns; er++) {
            engDef?.onScore?.(engCtx)
            engravingTriggersCount += 1
          }
        }

        // 5. Tile Beneath + Copper Conductivity + Resonant
        let pendingAmplifyCount = 0
        if (opts.runTile) {
          activeLogNode = null
          if (runTileBeneathCore()) pendingAmplifyCount += 1
          if (opts.runCopper) {
            runCopperConductivity()
          }
          if (resonantQueued) {
            resonantQueued = false
            lineRetriggerCount += 1
            if (runTileBeneathCore()) pendingAmplifyCount += 1
          }
          activeLogGroup = 'pieces_tiles'
          activeLogNode = pieceLog
        }

        // 5.5 Per-Piece Beacons moved to Step 2a (post-piece loop).

        // 6. Material (onScore) — runs after Tile & Engraving so Glass/Fiberglass ×2 multiply all additive Mult.
        const postTileCtx = getPieceCtx()
        const matDef = getPieceUpgrade(mat)
        matDef?.onScore?.(postTileCtx)
        if (mirroredMat && mirroredMat !== 'jade') {
          const mirrorMatDef = getPieceUpgrade(mirroredMat)
          if (mirrorMatDef?.onScore) {
            events.push({
              type: 'TRIGGER_BADGE',
              source: 'Mirror Tile',
              label: `Mirrored ${mirrorMatDef.name}`,
              cell,
              tone: 'count'
            })
            mirrorMatDef.onScore(postTileCtx)
          }
        }

        // 7. Volatile (onScore)
        const volDef = getPieceUpgrade(piece.volatileTrait)
        volDef?.onScore?.(postTileCtx)

        // 8. Per-Piece Charms (onScorePiece) + Blueprint Prism copies
        for (let cIdx = 0; cIdx < state.charms.length; cIdx++) {
          const charm = state.charms[cIdx]!
          if (!isCharmActive(state, charm.uid)) continue
          const cDef = getCharmDef(charm.defId)
          if (cDef?.onScorePiece) {
            const cLog = makeLogNode('charm', cDef.name, charm.defId)
            const evBefore = events.length
            activeLogGroup = 'charms'
            activeLogNode = cLog
            cDef.onScorePiece({ ...postTileCtx, isPrismCopy: false, actorUid: charm.uid }, charm)
            activeLogNode = null
            if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
          }
          const copied = snapshots.charmCopies.get(cIdx)
          if (copied) {
            const ccDef = getCharmDef(copied.defId)
            if (ccDef?.onScorePiece) {
              const cLog = makeLogNode('charm', `${ccDef.name} (Prism)`, copied.defId)
              const evBefore = events.length
              activeLogGroup = 'charms'
              activeLogNode = cLog
              ccDef.onScorePiece({ ...postTileCtx, isPrismCopy: true, actorUid: charm.uid }, copied)
              activeLogNode = null
              if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
            }
          }
        }
        activeLogGroup = 'pieces_tiles'
        activeLogNode = null

        // Amplifying Tile: retrigger Material & Engraving only (1 free per line; subsequent triggers on the same cell cost 1 Charge). Cannot nest retriggers.
        for (let a = 0; a < pendingAmplifyCount; a++) {
          if (executionsForPiece >= config.retriggerHardCap) break
          if (!amplifyingFreeUsedCells.has(cell)) {
            amplifyingFreeUsedCells.add(cell)
          } else {
            const spent = spendCharge(run, state, config, 1, events, 'Amplifying Tile', { duringScoring: true, cell })
            if (spent < 1) {
              events.push({ type: 'TRIGGER_BADGE', source: 'Amplifying Tile', label: 'Need 1 Charge', cell, tone: 'chance' })
              break
            }
          }
          lineRetriggerCount += 1
          executionsForPiece += 1
          const prevEcho = allowEchoing
          const prevRes = allowResonant
          const prevAmp = allowAmplifying
          allowEchoing = false
          allowResonant = false
          allowAmplifying = false

          const ampLog = makeLogNode('retrigger', `Amplifying Tile @ Cell ${cell}`, 'amplifying_tile')
          activeLogGroup = 'pieces_tiles'
          activeLogNode = ampLog

          const ampCtx: ScorePieceCtx = {
            ...makePieceCtx('piece', { targetKind: 'piece', cell }),
            triggerInternalPieceRetrigger: () => {},
            triggerInternalTileRetrigger: () => {}
          }
          // Engraving only (respecting Eraser; explicitly cannot trigger Resonant)
          if (piece.engraving && eraserCell !== cell && piece.engraving !== 'resonant') {
            const engDef = getPieceUpgrade(piece.engraving)
            const engRuns = computeEngRuns()
            for (let er = 0; er < engRuns; er++) {
              engDef?.onScore?.(ampCtx)
              engravingTriggersCount += 1
            }
          }
          // Material + mirrored Material
          const ampMatDef = getPieceUpgrade(mat)
          ampMatDef?.onScore?.(ampCtx)
          if (mirroredMat && mirroredMat !== 'jade') {
            const mirrorMatDef = getPieceUpgrade(mirroredMat)
            if (mirrorMatDef?.onScore) {
              events.push({
                type: 'TRIGGER_BADGE',
                source: 'Mirror Tile',
                label: `Mirrored ${mirrorMatDef.name}`,
                cell,
                tone: 'count'
              })
              mirrorMatDef.onScore(ampCtx)
            }
          }
          activeLogNode = null
          if (
            ampLog.deltaBase
            || ampLog.deltaMult
            || (ampLog.mulMult !== undefined && ampLog.mulMult !== 1)
          ) {
            pushLogNode('pieces_tiles', ampLog)
          }

          allowEchoing = prevEcho
          allowResonant = prevRes
          allowAmplifying = prevAmp
        }
      }

      // Tier 1 — External Charm Cycle
      allowEchoing = true
      allowResonant = true
      allowAmplifying = true
      runPieceAndUpgrades(
        cycle > 0 ? `Retrigger ${cycle} @ Cell ${cell}` : undefined,
        cycle > 0,
        { runTile: true, runCopper: true }
      )

      // Echo Chamber: randomly retrigger Material, Engraving, or Tile beneath (no nested retriggers)
      if (echoChamberCount > 0) {
        const echoAvailable: Array<'material' | 'engraving' | 'tile'> = []
        const echoMat = getEffectiveMaterial(piece)
        if (echoMat && getPieceUpgrade(echoMat)?.onScore) echoAvailable.push('material')
        if (piece.engraving && eraserCell !== cell && getPieceUpgrade(piece.engraving)?.onScore) {
          echoAvailable.push('engraving')
        }
        const echoTile = state.tiles[cell]
        if (!tilesDisabledByShroud && echoTile && getTileDef(echoTile.defId)?.onScorePiece) echoAvailable.push('tile')

        if (echoAvailable.length > 0) {
          for (let ec = 0; ec < echoChamberCount; ec++) {
            const pickedTarget = pickRandom(echoAvailable, rngState)
            if (!pickedTarget) continue
            lineRetriggerCount += 1
            const noRetriggerCtx = (kind: 'piece' | 'tile'): ScorePieceCtx => ({
              ...makePieceCtx(kind, { targetKind: kind, cell }),
              triggerInternalPieceRetrigger: () => {},
              triggerInternalTileRetrigger: () => {}
            })
            if (pickedTarget === 'material' && echoMat) {
              const matDef = getPieceUpgrade(echoMat)
              if (matDef?.onScore) {
                const eLog = makeLogNode('charm', `Echo Chamber → ${matDef.name} @ Cell ${cell}`, 'echo_chamber')
                activeLogGroup = 'charms'
                activeLogNode = eLog
                pushLogNode('charms', eLog)
                events.push({ type: 'TRIGGER_BADGE', source: 'Echo Chamber', label: `Echo: ${matDef.name}`, cell, tone: 'count' })
                matDef.onScore(noRetriggerCtx('piece'))
                activeLogNode = null
              }
            } else if (pickedTarget === 'engraving' && piece.engraving) {
              const engDef = getPieceUpgrade(piece.engraving)
              if (engDef?.onScore) {
                const eLog = makeLogNode('charm', `Echo Chamber → ${engDef.name} @ Cell ${cell}`, 'echo_chamber')
                activeLogGroup = 'charms'
                activeLogNode = eLog
                pushLogNode('charms', eLog)
                events.push({ type: 'TRIGGER_BADGE', source: 'Echo Chamber', label: `Echo: ${engDef.name}`, cell, tone: 'count' })
                engDef.onScore(noRetriggerCtx('piece'))
                engravingTriggersCount += 1
                activeLogNode = null
              }
            } else if (pickedTarget === 'tile' && echoTile) {
              const tileDef = getTileDef(echoTile.defId)
              if (tileDef?.onScorePiece) {
                let tileAllowed = true
                if (effectiveBossRule === 'tollbooth') {
                  if (state.coins >= 1) {
                    addCoins(state, -1, events, 'Tollbooth', true)
                  } else {
                    events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need $1)', cell })
                    tileAllowed = false
                  }
                }
                if (tileAllowed) {
                  const eLog = makeLogNode('charm', `Echo Chamber → ${tileDef.name} @ Cell ${cell}`, 'echo_chamber')
                  activeLogGroup = 'charms'
                  activeLogNode = eLog
                  pushLogNode('charms', eLog)
                  events.push({ type: 'TRIGGER_BADGE', source: 'Echo Chamber', label: `Echo: ${tileDef.name}`, cell, tone: 'count' })
                  tileDef.onScorePiece(noRetriggerCtx('tile'), echoTile)
                  activeLogNode = null
                }
              }
            }
          }
          activeLogGroup = 'pieces_tiles'
          activeLogNode = null
        }
      }

      // Tier 2 — Volatile Pass (Echoing): full piece excluding Tile, Beacons, and nested retriggers.
      if (echoingQueued && executionsForPiece < config.retriggerHardCap) {
        echoingQueued = false
        lineRetriggerCount += 1
        allowEchoing = false
        allowResonant = false
        allowAmplifying = false
        runPieceAndUpgrades(`Echoing @ Cell ${cell}`, true, { runTile: false, runCopper: false })
      }
    }

    pieceExecutions[cell] = executionsForPiece
  }

  // 2a. Post-Piece Per-Piece Beacons (onPieceScoredOnLine) — Voltaic first, then LINE_ORDER.
  // Skips disabled pieces, Silencer-blocked Plain pieces, and Trojan lines.
  if (!line.isTrojan && !silencerBlocks) {
    for (const { cell, piece } of linePieces) {
      if (isPieceDisabled(piece)) continue
      const silencerBlocksPiece = isSilencer && isPlainPiece(piece)
      if (silencerBlocksPiece) continue
      const pieceBeacons: Array<{
        bLineId: LineId
        bItem: OwnedItemState
        bDef: NonNullable<ReturnType<typeof getBeaconDef>>
        effLvl: number
      }> = []
      for (const bLineId of LINE_ORDER) {
        if (!STANDARD_LINES[bLineId].includes(cell)) continue
        const bItem = state.beacons[bLineId]
        if (!bItem) continue
        const bDef = getBeaconDef(bItem.defId)
        if (!bDef?.onPieceScoredOnLine) continue
        const effLvl = getEffectiveBeaconLevel(bItem, bDef, state.crowningActiveThisSession, astrolabeBonus)
        pieceBeacons.push({ bLineId, bItem, bDef, effLvl })
      }
      pieceBeacons.sort((a, b) => {
        const chargeDiff = Number(isChargeGainingBeacon(b.bItem)) - Number(isChargeGainingBeacon(a.bItem))
        if (chargeDiff !== 0) return chargeDiff
        return LINE_ORDER.indexOf(a.bLineId) - LINE_ORDER.indexOf(b.bLineId)
      })
      for (const pb of pieceBeacons) {
        triggeredBeaconLines.add(pb.bLineId)
        const repeats = pb.bLineId === line.beaconLineId && pb.bDef.beaconCategory === 'radiant'
          ? 1 + extraRadiantBeaconTriggers
          : 1
        for (let r = 0; r < repeats; r++) {
          if (pb.bDef.beaconCategory === 'radiant' && pb.effLvl >= 3) {
            radiantLv3BeaconTriggers += 1
          }
          const bLog = makeLogNode('beacon_piece', `${pb.bDef.name} (${pb.bLineId}) @ Cell ${cell}`, pb.bItem.defId)
          activeLogGroup = 'beacon_piece'
          activeLogNode = bLog
          pushLogNode('beacon_piece', bLog)
          const bTarget: StepTarget = {
            targetKind: 'beacon',
            lineId: pb.bLineId,
            popupCell: cell,
            beaconName: pb.bDef.name
          }
          const bCtx: ScoreLineCtx = {
            ...makeLineCtx(bTarget),
            triggeredCell: cell
          }
          pb.bDef.onPieceScoredOnLine!(bCtx, pb.bLineId, pb.bItem, pb.effLvl, cell, piece)
          activeLogNode = null
          notifyBeaconCharms(pb.bLineId, pb.bItem, pb.bDef, pb.effLvl, cell)
        }
      }
    }
  }

  const triggerBeacon = (bLineId: LineId, bItem: OwnedItemState, repeats = 1) => {
    const bDef = getBeaconDef(bItem.defId)
    if (!bDef) return
    triggeredBeaconLines.add(bLineId)
    const effLvl = getEffectiveBeaconLevel(bItem, bDef, state.crowningActiveThisSession, astrolabeBonus)
    const bTarget: StepTarget = { targetKind: 'beacon', lineId: bLineId }
    const runCount = Math.max(1, repeats)
    for (let r = 0; r < runCount; r++) {
      if (bDef.beaconCategory === 'radiant' && effLvl >= 3) {
        radiantLv3BeaconTriggers += 1
      }
      const bLog = makeLogNode('beacon_line', `${bDef.name} (${bLineId})`, bItem.defId)
      activeLogGroup = 'beacon_line'
      activeLogNode = bLog
      pushLogNode('beacon_line', bLog)
      const bCtx = makeLineCtx(bTarget)
      bDef.onScoreLine?.(bCtx, bItem, effLvl)
      activeLogNode = null
      if (bItem.defId === 'anvil_beacon' || bItem.defId === 'siphon_flare') {
        bItem.runtime.usedSinceScore = false
      }
      notifyBeaconCharms(bLineId, bItem, bDef, effLvl)
    }
  }

  // 2b. Collect watched "On line trigger:" Beacon.
  const queuedBeacons: Array<{ lineId: LineId; item: OwnedItemState; repeats: number }> = []
  if (watchedBeacon && watchedBeaconDef && line.beaconLineId && !silencerBlocks && !line.isTrojan) {
    if (watchedBeaconDef.onScoreLine) {
      const repeats = watchedBeaconDef.beaconCategory === 'radiant' ? 1 + extraRadiantBeaconTriggers : 1
      queuedBeacons.push({ lineId: line.beaconLineId, item: watchedBeacon, repeats })
    }
  } else if (watchedBeacon && silencerBlocks && !line.isTrojan) {
    events.push({ type: 'BOSS_EVENT', bossRule: 'silencer', message: 'Plain line silenced Beacon' })
  }

  for (const qb of queuedBeacons) {
    triggerBeacon(qb.lineId, qb.item, qb.repeats)
  }

  // 2c. Focal Tiles (fires AFTER Beacons and BEFORE Per-Line Charms).
  // Radiant/Vanguard apply per completed line through the Focal cell.
  // Kinetic/Fortune trigger once per scoring session per Focal cell.
  for (const { cell, piece } of linePieces) {
    const canTriggerFocal = cell === state.lastPlacedCell || piece.engraving === 'focusing'
    if (!canTriggerFocal) continue
    const focal = getSessionFocal(cell)
    if (!focal) continue
    const focalTarget: StepTarget = { targetKind: 'tile', cell }
    const isOncePerSession = focal.category === 'kinetic' || focal.category === 'fortune'
    const alreadyFiredSession = state.focalTriggeredCellsThisSession.includes(cell)

    if (!isOncePerSession || !alreadyFiredSession) {
      if (isOncePerSession) {
        state.focalTriggeredCellsThisSession.push(cell)
      }
      const focalLog = makeLogNode('focal', `${focal.category} Focal Lv${focal.level} @ Cell ${cell}`, focal.category)
      activeLogGroup = 'focal'
      activeLogNode = focalLog
      pushLogNode('focal', focalLog)

      events.push({ type: 'FOCAL_TRIGGERED', cell, category: focal.category, level: focal.level })
      state.focalTriggersThisRound += 1
      if (focal.category === 'radiant') {
        const mult = ([1.5, 1.75, 2.0][focal.level - 1]) ?? 1.5
        mulMult(mult, `Radiant Focal Lv${focal.level}`, cell, focalTarget)
      } else if (focal.category === 'vanguard') {
        const base = ([40, 80, 160][focal.level - 1]) ?? 40
        addBase(base, `Vanguard Focal Lv${focal.level}`, cell, focalTarget)
      } else if (focal.category === 'kinetic') {
        const adv = ([30, 60, 100][focal.level - 1]) ?? 30
        focalLog.sideEffects = focalLog.sideEffects ?? []
        focalLog.sideEffects.push(`+${adv}% Gauge`)
        advancePlayerGauge(state, adv, config, events, `Kinetic Focal Lv${focal.level}`, {
          cell,
          fromLineScore: true,
          run
        })
      } else if (focal.category === 'fortune') {
        const coins = ([1, 2, 2][focal.level - 1]) ?? 1
        focalLog.sideEffects = focalLog.sideEffects ?? []
        focalLog.sideEffects.push(`+$${coins}`)
        addCoins(state, coins, events, `Fortune Focal Lv${focal.level}`)
      }
      activeLogNode = null

      // Notify Focal Tile Charms
      for (let i = 0; i < state.charms.length; i++) {
        const charm = state.charms[i]!
        if (!isCharmActive(state, charm.uid)) continue
        const cDef = getCharmDef(charm.defId)
        if (cDef?.onFocalTriggered) {
          const cLog = makeLogNode('charm', cDef.name, charm.defId)
          const evBefore = events.length
          activeLogGroup = 'charms'
          activeLogNode = cLog
          cDef.onFocalTriggered(makeLineCtx(focalTarget, false, charm.uid), focal, charm)
          activeLogNode = null
          if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
        }
        const copied = snapshots.charmCopies.get(i)
        if (copied) {
          const ccDef = getCharmDef(copied.defId)
          if (ccDef?.onFocalTriggered) {
            const cLog = makeLogNode('charm', `${ccDef.name} (Prism)`, copied.defId)
            const evBefore = events.length
            activeLogGroup = 'charms'
            activeLogNode = cLog
            ccDef.onFocalTriggered(makeLineCtx(focalTarget, true, charm.uid), focal, copied)
            activeLogNode = null
            if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
          }
        }
      }
      activeLogNode = null
    }
  }

  // 3. Charms 0 -> maxSlots - 1 (+ Blueprint Prism snapshot).
  // Snapshot array so decaying Charms (e.g., Paper Lantern) can safely remove themselves without skipping siblings.
  const charmSnapshot = [...state.charms]
  for (let i = 0; i < charmSnapshot.length; i++) {
    const charm = charmSnapshot[i]!
    if (!state.charms.includes(charm)) continue
    if (!isCharmActive(state, charm.uid)) continue
    const liveIdx = state.charms.indexOf(charm)
    const cTarget: StepTarget = { targetKind: 'charm', charmIndex: liveIdx >= 0 ? liveIdx : i }
    const cDef = getCharmDef(charm.defId)
    if (cDef?.onScoreLine) {
      const cLog = makeLogNode('charm', cDef.name, charm.defId)
      const evBefore = events.length
      activeLogGroup = 'charms'
      activeLogNode = cLog
      cDef.onScoreLine(makeLineCtx(cTarget, false, charm.uid), charm)
      activeLogNode = null
      if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
    }
    const copied = snapshots.charmCopies.get(i)
    if (copied && state.charms.includes(copied)) {
      const ccDef = getCharmDef(copied.defId)
      if (ccDef?.onScoreLine) {
        const cLog = makeLogNode('charm', `${ccDef.name} (Prism)`, copied.defId)
        const evBefore = events.length
        activeLogGroup = 'charms'
        activeLogNode = cLog
        ccDef.onScoreLine(makeLineCtx(cTarget, true, charm.uid), copied)
        activeLogNode = null
        if (hasLogContribution(cLog, evBefore)) pushLogNode('charms', cLog)
      }
    }
  }

  // 4. Final damage calculation.
  activeTarget = { targetKind: 'line', lineId: line.beaconLineId ?? undefined }
  if (line.isTrojan) {
    lineBase = Math.max(0, lineBase - 15)
    const tLog = makeLogNode('charm', 'Double Agent (-15 Base)', 'double_agent')
    tLog.deltaBase = -15
    pushLogNode('charms', tLog)
    emitStep('-15 Base', 'Double Agent', 'base', -15, { targetKind: 'line', lineId: line.beaconLineId ?? undefined })
  }
  const effectiveForkStep = hasActiveCharm(state, 'trifurca') ? 0.5 : config.forkBonusStep
  const forkMult = bossDef?.suppressesForkBonus
    ? 1
    : lineCount > 1
      ? 1 + forkBonusAdd + effectiveForkStep * (lineCount - 1)
      : 1
  if (bossDef?.suppressesForkBonus && lineCount > 1) {
    events.push({ type: 'BOSS_EVENT', bossRule: 'censor', message: 'Fork bonus disabled (×1.0)' })
  }

  let globalMult = 1
  if (bossDef?.getLineGlobalMult) {
    const gm = bossDef.getLineGlobalMult(line, state)
    if (gm !== 1) {
      globalMult *= gm
      const bLog = makeLogNode('boss', bossDef.name, bossDef.id)
      bLog.mulMult = gm
      pushLogNode('boss', bLog)
    }
  }
  if (bossDef?.retriggerDamagePenaltyPct && lineRetriggerCount > 0) {
    const penaltyFactor = Math.max(0.01, 1 - bossDef.retriggerDamagePenaltyPct * lineRetriggerCount)
    globalMult *= penaltyFactor
    const bLog = makeLogNode('boss', `${bossDef.name} (${lineRetriggerCount} retriggers)`, bossDef.id)
    bLog.mulMult = penaltyFactor
    pushLogNode('boss', bLog)
    events.push({
      type: 'BOSS_EVENT',
      bossRule: bossDef.id,
      message: `Retrigger penalty ×${Number(penaltyFactor.toFixed(2))}`
    })
  }

  if ((run.bloodTemperStacks ?? 0) > 0) {
    const btMult = Math.min(2, run.bloodTemperStacks!) >= 2 ? 2.0 : 1.5
    globalMult *= btMult
    pushLogNode('charms', {
      id: nextLogId('blood-temper'),
      category: 'group',
      label: 'Blood Temper',
      mulMult: btMult
    })
  }

  const hasGleichgewicht = hasActiveCharm(state, 'gleichgewicht')
  let effectiveBase = lineBase
  let effectiveMult = lineMult * globalMult
  if (hasGleichgewicht) {
    const preBalanceBase = effectiveBase
    const preBalanceMult = effectiveMult
    const balanced = (effectiveBase + effectiveMult) / 2
    effectiveBase = balanced
    effectiveMult = balanced
    const gLog = makeLogNode('charm', 'Balanced from', 'gleichgewicht')
    gLog.balancedFromBase = preBalanceBase
    gLog.balancedFromMult = preBalanceMult
    pushLogNode('charms', gLog)
    const gleichIdx = state.charms.findIndex(c => c.defId === 'gleichgewicht' && isCharmActive(state, c.uid))
    const gTarget: StepTarget = gleichIdx >= 0
      ? { targetKind: 'charm', charmIndex: gleichIdx }
      : { targetKind: 'line', lineId: line.beaconLineId ?? undefined }
    emitStep(
      `Balanced ${Number(balanced.toFixed(1))}`,
      'Gleichgewicht',
      'chance',
      undefined,
      gTarget,
      { base: effectiveBase, mult: effectiveMult }
    )
  }
  const finalBase = hasGleichgewicht ? effectiveBase : lineBase
  const finalMult = hasGleichgewicht ? effectiveMult : lineMult
  const finalGlobalMult = hasGleichgewicht ? 1 : globalMult
  const baseDamage = Math.floor(effectiveBase * effectiveMult * forkMult)
  const totalDamage = Math.max(0, baseDamage + followUp)

  events.push({
    type: 'LINE_SCORED',
    line,
    lineCount,
    base: finalBase,
    mult: finalMult,
    forkMult,
    globalMult: finalGlobalMult,
    followUp,
    totalDamage
  })

  // Assemble line ScoreLogNode with non-empty collapsible groups
  const groupOrder: LogGroupKey[] = ['pieces_tiles', 'beacon_piece', 'beacon_line', 'focal', 'charms', 'boss']
  const groupNodes: ScoreLogNode[] = []
  for (const key of groupOrder) {
    const children = logGroups[key]
    if (children.length === 0) continue
    let deltaBase = 0
    let deltaMult = 0
    let groupMulMult = 1
    let groupFollowUp = 0
    for (const ch of children) {
      if (ch.deltaBase) deltaBase += ch.deltaBase
      if (ch.deltaMult) deltaMult += ch.deltaMult
      if (ch.mulMult) groupMulMult *= ch.mulMult
      if (ch.followUp) groupFollowUp += ch.followUp
    }
    groupNodes.push({
      id: nextLogId(`grp-${key}`),
      category: 'group',
      label: LOG_GROUP_LABELS[key],
      ...(deltaBase !== 0 ? { deltaBase } : {}),
      ...(deltaMult !== 0 ? { deltaMult } : {}),
      ...(groupMulMult !== 1 ? { mulMult: groupMulMult } : {}),
      ...(groupFollowUp !== 0 ? { followUp: groupFollowUp } : {}),
      defaultExpanded: false,
      children
    })
  }

  const lineLabel = line.isTrojan
    ? `Trojan Line (${line.id})`
    : (line.beaconLineId
      ? `Line ${line.beaconLineId}`
      : (line.isTorus ? 'Torus Line' : line.isRefracted ? 'Refracted Line' : `Line ${line.id}`))

  const lineChildren: ScoreLogNode[] = [
    {
      id: nextLogId('base-mult'),
      category: 'group',
      label: 'Base Mult',
      snapshotMult: initialBaseMult
    },
    ...groupNodes
  ]

  const logNode: ScoreLogNode = {
    id: nextLogId('line'),
    category: 'line',
    label: lineLabel,
    snapshotBase: finalBase,
    snapshotMult: finalMult,
    ...(forkMult !== 1 ? { snapshotForkMult: forkMult } : {}),
    ...(followUp !== 0 ? { followUp } : {}),
    totalDamage,
    defaultExpanded: true,
    children: lineChildren
  }

  state.retriggersThisSession = (state.retriggersThisSession ?? 0) + lineRetriggerCount
  if (line.beaconLineId) {
    const scoredLinesList = run.scoredStandardLinesThisRun ?? (run.scoredStandardLinesThisRun = [])
    if (!scoredLinesList.includes(line.beaconLineId)) {
      scoredLinesList.push(line.beaconLineId)
    }
  }
  const finishingPiece = state.lastPlacedCell !== null ? state.grid[state.lastPlacedCell] : null
  const finishingMaterial = finishingPiece ? (getEffectiveMaterial(finishingPiece) ?? null) : null
  const nonEmptyHand = state.hand.filter((h): h is PieceInstance => h !== null)
  const snapshot: import('./types').ScoredLineSnapshot = {
    lineId: line.beaconLineId,
    cells: [...line.cells],
    pieceMaterials: linePieces.map(lp => getEffectiveMaterial(lp.piece) ?? null),
    allHaveMaterial: linePieces.length === 3 && linePieces.every(lp => Boolean(getEffectiveMaterial(lp.piece))),
    allHaveEngraving: linePieces.length === 3 && linePieces.every(lp => Boolean(lp.piece.engraving)),
    pieceCount: linePieces.length,
    allVolatile: linePieces.length === 3 && linePieces.every(lp => Boolean(lp.piece.isVolatile)),
    allPlain,
    engravedAmberCount: linePieces.filter(lp => getEffectiveMaterial(lp.piece) === 'amber' && Boolean(lp.piece.engraving)).length,
    allResonantOnAmplifying: attemptedResonantOnAmplifying,
    goldOnMintWithFortuneFocal:
      linePieces.some(lp => getEffectiveMaterial(lp.piece) === 'gold' && state.tiles[lp.cell]?.defId === 'mint_tile')
      && linePieces.some(lp => (lp.cell === state.lastPlacedCell || lp.piece.engraving === 'focusing') && getSessionFocal(lp.cell)?.category === 'fortune'),
    allThreeTilesWatchedByVanguard:
      linePieces.length === 3
      && linePieces.every(lp => state.tiles[lp.cell] !== null)
      && watchedBeaconDef?.beaconCategory === 'vanguard',
    engravingTriggersCount,
    chargeAtStart,
    chargeAtEnd: state.charge,
    upgradedInHandCount: nonEmptyHand.filter(h => Boolean(getEffectiveMaterial(h)) || Boolean(h.engraving)).length,
    finishingMaterial,
    handMaterials: nonEmptyHand.map(h => getEffectiveMaterial(h) ?? null),
    nonEmptyHandCount: nonEmptyHand.length,
    radiantLv3BeaconTriggers,
    hasDisabledPiece: linePieces.some(lp => isPieceDisabled(lp.piece))
  }
  if (!state.lineSnapshotsThisAction) state.lineSnapshotsThisAction = []
  state.lineSnapshotsThisAction.push(snapshot)

  return {
    line,
    base: finalBase,
    mult: finalMult,
    forkMult,
    globalMult: finalGlobalMult,
    followUp,
    totalDamage,
    pieceExecutions,
    engravingTriggersCount,
    scoredCells: linePieces.map(lp => lp.cell),
    triggeredBeaconLines: Array.from(triggeredBeaconLines),
    logNode
  }
}
