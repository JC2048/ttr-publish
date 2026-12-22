import type { GameConfig } from './config'
import { advancePlayerGauge } from './actionGauge'
import {
  addCoins,
  computeFocalTileForCell,
  getConnectedCopperTileCells,
  getEffectiveBeaconLevel,
  getEffectiveBossRuleId,
  getEffectiveMaterial,
  getGuidingStarRollsForCell,
  hasActiveCharm,
  isChargeGainingBeacon,
  isCharmActive,
  isPlainPiece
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
import { pickRandom, rollChance } from './rng'
import {
  LINE_ORDER,
  STANDARD_LINES,
  type CellIndex,
  type CombatState,
  type CompletedLine,
  type EngravingId,
  type GameEvent,
  type LineId,
  type OwnedItemState,
  type PieceInstance,
  type RngState,
  type RunState
} from './types'

const ALL_STANDARD_ENGRAVINGS: readonly EngravingId[] = [
  'blazing',
  'wandering',
  'jagged',
  'resonant',
  'fated',
  'swift',
  'chilling',
  'empowering',
  'crowning'
] as const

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
  let lineMult = config.baseLineMult ?? 2
  let followUp = 0
  let engravingTriggersCount = 0

  type StepTarget = {
    targetKind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'
    cell?: CellIndex
    lineId?: LineId
    charmIndex?: number
  }

  let activeTarget: StepTarget = { targetKind: 'line', lineId: line.beaconLineId ?? undefined }

  const emitStep = (
    label: string,
    source: string,
    tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count',
    delta?: number,
    targetOverride?: StepTarget
  ) => {
    const tgt = targetOverride ?? activeTarget
    events.push({
      type: 'SCORE_STEP',
      targetKind: tgt.targetKind,
      cell: tgt.cell,
      lineId: tgt.lineId,
      charmIndex: tgt.charmIndex,
      source,
      label,
      tone,
      currentBase: lineBase,
      currentMult: Number(lineMult.toFixed(2)),
      delta
    })
  }

  const addBase = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    lineBase += amount
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Base`, cell, value: amount, tone: 'base' })
    emitStep(`+${amount} Base`, source, 'base', amount, targetOverride)
  }
  const addMult = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    lineMult += amount
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Mult`, cell, value: amount, tone: 'mult' })
    emitStep(`+${amount} Mult`, source, 'mult', amount, targetOverride)
  }
  const mulMult = (factor: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (factor === 1) return
    lineMult *= factor
    events.push({ type: 'TRIGGER_BADGE', source, label: `×${factor} Mult`, cell, value: factor, tone: 'mult' })
    emitStep(`×${factor} Mult`, source, 'mult', factor, targetOverride)
  }
  const addFollowUp = (amount: number, source: string, cell?: CellIndex, targetOverride?: StepTarget) => {
    if (amount === 0) return
    followUp += amount
    events.push({ type: 'TRIGGER_BADGE', source, label: `+${amount} Dmg`, cell, value: amount, tone: 'dmg' })
    emitStep(`+${amount} Dmg`, source, 'dmg', amount, targetOverride)
  }
  const healPlayer = (amount: number, source: string) => {
    if (amount <= 0) return
    const before = state.playerHp
    state.playerHp = Math.min(state.playerMaxHp, state.playerHp + amount)
    const gained = state.playerHp - before
    if (gained > 0) {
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
      events.push({ type: 'AEGIS_GAINED', total: state.aegisStacks, source })
      emitStep(`+${gained} Aegis`, source, 'count', gained)
    }
  }

  const watchedBeacon = line.beaconLineId ? state.beacons[line.beaconLineId] : null
  const watchedBeaconDef = watchedBeacon ? getBeaconDef(watchedBeacon.defId) : undefined

  // Crowning check (non-stacking): if finishing piece has Crowning engraving, all Beacons in this scoring instance act as +1 Level.
  if (
    state.lastPlacedCell !== null
    && linePieces.some(lp => lp.cell === state.lastPlacedCell && lp.piece.engraving === 'crowning')
  ) {
    state.crowningActiveThisSession = true
  }

  const watchedEffLevel = watchedBeacon && watchedBeaconDef
    ? getEffectiveBeaconLevel(watchedBeacon, watchedBeaconDef, state.crowningActiveThisSession)
    : 1
  // Per-piece Guiding Star check covers intersecting lines too (V9).
  const lineHasGuidingStar = (cell: CellIndex) => getGuidingStarRollsForCell(state, cell) > 1

  const allPlain = linePieces.every(lp => isPlainPiece(lp.piece))
  const effectiveBossRule = getEffectiveBossRuleId(state)
  const silencerBlocks = effectiveBossRule === 'silencer' && allPlain
  const bossDef = getBossRuleDef(effectiveBossRule)
  const isEclipse = Boolean(bossDef?.disablesExternalRetriggers)
  const eclipseInternalCap = bossDef?.internalRetriggerCap ?? Infinity
  let eclipseInternalRetriggersUsed = 0
  const isEraser = Boolean(bossDef?.disablesFirstEngraving)
  const eraserCell = isEraser && linePieces.length > 0 ? linePieces[0]!.cell : null
  const rustmongerPenalty = bossDef?.materialBasePenalty ?? 0

  // V6 Charm modifiers computed once for the line
  let forkBonusAdd = 0
  let amberEngravingRetriggers = 0
  let waxStampAvailable = false
  for (const c of state.charms) {
    if (!isCharmActive(state, c.uid)) continue
    const cd = getCharmDef(c.defId)
    if (cd?.forkBonusAdd) forkBonusAdd += cd.forkBonusAdd
    if (cd?.amberEngravingRetriggers) amberEngravingRetriggers += cd.amberEngravingRetriggers
    if (cd?.firstEngravingRetrigger) waxStampAvailable = true
  }
  const hasCrossroadSign = lineCount > 1 && hasActiveCharm(state, 'crossroad_sign')

  const pieceExecutions: Record<number, number> = {}

  // 1. Per-piece pipeline in strict 0 -> 8 order.
  for (let idx = 0; idx < linePieces.length; idx++) {
    const { cell, piece } = linePieces[idx]!
    const isCompletingPiece = state.lastPlacedCell === cell

    // Compute additive external retriggers from Beacon (+ copied) and Charms (+ copied).
    // The Eclipse disables all external retriggers.
    let externalRetriggers = 0
    if (!isEclipse) {
      if (watchedBeacon && watchedBeaconDef?.getExternalRetriggerCount && !silencerBlocks) {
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
      // Crossroad Sign: shared pivot piece in a Fork retriggers 1 extra time per completed line.
      if (hasCrossroadSign && state.lastPlacedCell === cell) {
        externalRetriggers += 1
      }
    }

    const totalCycles = Math.max(1, 1 + externalRetriggers)
    let executionsForPiece = 0

    for (let cycle = 0; cycle < totalCycles; cycle++) {
      if (executionsForPiece >= config.retriggerHardCap) break

      // Internal trigger flags reset at the start of every external cycle.
      const internalPieceFlags = new Set<string>()
      const internalTileFlags = new Set<string>()
      let pendingPieceRetrigger = false
      let pendingTileRetrigger = false

      const cellGuidingRolls = getGuidingStarRollsForCell(state, cell)
      const cellHasGuidingStar = cellGuidingRolls > 1

      const makePieceCtx = (kind: 'piece' | 'tile'): ScorePieceCtx => {
        activeTarget = { targetKind: kind, cell }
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
          addBase: (amt, src) => addBase(amt, src, cell, { targetKind: kind, cell }),
          addMult: (amt, src) => addMult(amt, src, cell, { targetKind: kind, cell }),
          mulMult: (fac, src) => mulMult(fac, src, cell, { targetKind: kind, cell }),
          addFollowUp: (amt, src) => addFollowUp(amt, src, cell, { targetKind: kind, cell }),
          healPlayer,
          gainAegis,
          triggerInternalPieceRetrigger: (flagKey, src) => {
            if (eclipseInternalRetriggersUsed >= eclipseInternalCap) return
            if (!internalPieceFlags.has(flagKey)) {
              internalPieceFlags.add(flagKey)
              eclipseInternalRetriggersUsed += 1
              pendingPieceRetrigger = true
              events.push({ type: 'TRIGGER_BADGE', source: src, label: 'Echo!', cell, tone: 'count' })
              emitStep('Echo!', src, 'count', 1, { targetKind: kind, cell })
            }
          },
          triggerInternalTileRetrigger: (flagKey, src) => {
            if (eclipseInternalRetriggersUsed >= eclipseInternalCap) return
            if (!internalTileFlags.has(flagKey)) {
              internalTileFlags.add(flagKey)
              eclipseInternalRetriggersUsed += 1
              pendingTileRetrigger = true
              events.push({ type: 'TRIGGER_BADGE', source: src, label: 'Resonate!', cell, tone: 'count' })
              emitStep('Resonate!', src, 'count', 1, { targetKind: kind, cell })
            }
          }
        }
      }

      const runPieceAndUpgrades = () => {
        if (executionsForPiece >= config.retriggerHardCap) return
        executionsForPiece += 1
        let pieceBaseContribution = 0
        const rawBaseAdd = (amt: number, src: string) => {
          pieceBaseContribution += amt
          addBase(amt, src, cell, { targetKind: 'piece', cell })
        }
        const pCtx: ScorePieceCtx = {
          ...makePieceCtx('piece'),
          addBase: rawBaseAdd
        }
        const totalBase = piece.baseValue + piece.bonusBase
        lineBase += totalBase
        pieceBaseContribution += totalBase
        emitStep(`+${totalBase}`, piece.isAnchor ? 'X*' : 'X', 'base', totalBase, { targetKind: 'piece', cell })
        if (piece.bonusMult !== 0) {
          lineMult += piece.bonusMult
          emitStep(`+${piece.bonusMult} Mult`, 'Bonus', 'mult', piece.bonusMult, { targetKind: 'piece', cell })
        }
        const mat = getEffectiveMaterial(piece)
        const matDef = getPieceUpgrade(mat)
        matDef?.onScore?.(pCtx)
        // Eraser boss: first (top-leftmost) piece in line has its Engraving disabled.
        if (eraserCell === cell && piece.engraving) {
          events.push({ type: 'BOSS_EVENT', bossRule: 'eraser', message: 'Engraving disabled', cell })
        } else if (piece.engraving) {
          const engDef = getPieceUpgrade(piece.engraving)
          let engRuns = 1
          if (mat === 'amber' && amberEngravingRetriggers > 0) {
            engRuns += amberEngravingRetriggers
          }
          if (waxStampAvailable) {
            engRuns += 1
            waxStampAvailable = false
          }
          for (let er = 0; er < engRuns; er++) {
            engDef?.onScore?.(pCtx)
            engravingTriggersCount += 1
          }
        }
        const volDef = getPieceUpgrade(piece.volatileTrait)
        volDef?.onScore?.(pCtx)

        // V8 Per-piece Beacon hooks (Ember Sconce, Arc Spire)
        if (watchedBeacon && watchedBeaconDef?.onScorePiece && line.beaconLineId && !silencerBlocks) {
          watchedBeaconDef.onScorePiece(pCtx, line.beaconLineId, watchedBeacon, watchedEffLevel)
        }

        // V6 Per-piece Charm hooks (e.g. Forged Shield, Midas Ring, Copper Coil, Patina Coin, Volcanic Shard, Chisel Kit, Runic Tablet)
        for (let cIdx = 0; cIdx < state.charms.length; cIdx++) {
          const charm = state.charms[cIdx]!
          if (!isCharmActive(state, charm.uid)) continue
          const cDef = getCharmDef(charm.defId)
          cDef?.onScorePiece?.(pCtx, charm)
          const copied = snapshots.charmCopies.get(cIdx)
          if (copied) {
            getCharmDef(copied.defId)?.onScorePiece?.(pCtx, copied)
          }
        }

        // Rustmonger boss: scoring pieces with a Material lose -10 Base (clamped at 0 per piece).
        if (rustmongerPenalty > 0 && mat) {
          const penalty = Math.min(pieceBaseContribution, rustmongerPenalty)
          if (penalty > 0) {
            lineBase -= penalty
            events.push({ type: 'BOSS_EVENT', bossRule: 'rustmonger', message: `-${penalty} Base`, cell })
            emitStep(`-${penalty} Base`, 'Rustmonger', 'base', -penalty, { targetKind: 'piece', cell })
          }
        }
      }

      // First run of Piece + Piece Upgrades in this cycle.
      runPieceAndUpgrades()

      // Check Tile beneath piece (Tollbooth rule: costs 1 Coin to fire).
      const tileItem = state.tiles[cell]
      const tileDef = tileItem ? getTileDef(tileItem.defId) : undefined
      let tileAllowed = false
      if (tileItem && tileDef?.onScorePiece) {
        if (effectiveBossRule === 'tollbooth') {
          if (state.coins >= 1) {
            addCoins(state, -1, events, 'Tollbooth', true)
            tileAllowed = true
          } else {
            events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need 1c)', cell })
          }
        } else {
          tileAllowed = true
        }
      }

      if (tileAllowed && tileItem && tileDef?.onScorePiece) {
        tileDef.onScorePiece(makePieceCtx('tile'), tileItem)
      }

      // Copper Conductivity (V6): fire Tile beneath every OTHER orthogonally connected Copper piece once per cycle.
      const effMatForCopper = getEffectiveMaterial(piece)
      if (getPieceUpgrade(effMatForCopper)?.triggersConnectedCopperTiles) {
        const connectedCells = getConnectedCopperTileCells(state, cell)
        for (const cCell of connectedCells) {
          const cTile = state.tiles[cCell]
          const cTileDef = cTile ? getTileDef(cTile.defId) : undefined
          if (!cTile || !cTileDef?.onScorePiece) continue
          let cAllowed = true
          if (effectiveBossRule === 'tollbooth') {
            if (state.coins >= 1) {
              addCoins(state, -1, events, 'Tollbooth', true)
            } else {
              events.push({ type: 'BOSS_EVENT', bossRule: 'tollbooth', message: 'Tile suppressed (need 1c)', cell: cCell })
              cAllowed = false
            }
          }
          if (cAllowed) {
            events.push({ type: 'TRIGGER_BADGE', source: 'Copper', label: 'Conducted!', cell: cCell, tone: 'count' })
            const conductedCtx: ScorePieceCtx = {
              ...makePieceCtx('tile'),
              cell: cCell
            }
            cTileDef.onScorePiece(conductedCtx, cTile)
          }
        }
      }

      // Internal Piece/Upgrade retriggers (Echoing, Amplifying Tile) — each fires at most once per cycle.
      let safety = 0
      while (pendingPieceRetrigger && executionsForPiece < config.retriggerHardCap && safety < config.retriggerHardCap) {
        pendingPieceRetrigger = false
        safety += 1
        runPieceAndUpgrades()
      }

      // Internal Tile retrigger (Resonant) — fires at most once per cycle.
      if (pendingTileRetrigger && tileAllowed && tileItem && tileDef?.onScorePiece) {
        pendingTileRetrigger = false
        tileDef.onScorePiece(makePieceCtx('tile'), tileItem)
      }
    }

    pieceExecutions[cell] = executionsForPiece
  }

  const makeLineCtx = (target: StepTarget): ScoreLineCtx => {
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
      addBase: (amt, src) => addBase(amt, src, undefined, target),
      addMult: (amt, src) => addMult(amt, src, undefined, target),
      mulMult: (fac, src) => mulMult(fac, src, undefined, target),
      addFollowUp: (amt, src) => addFollowUp(amt, src, undefined, target),
      healPlayer,
      gainAegis
    }
  }

  // Track Beacons triggered during this line score for Fragile 1-in-5 hazardous break checks.
  const triggeredBeaconLines = new Set<LineId>()

  // 1b. Focal Tiles (fires right after Per-Piece/Tiles and right before Watched Beacon).
  // Radiant/Vanguard apply per completed line through the Focal cell.
  // Kinetic/Fortune trigger once per scoring session per Focal cell.
  let extraRadiantBeaconTriggers = 0
  for (const { cell, piece } of linePieces) {
    const canTriggerFocal = cell === state.lastPlacedCell || piece.engraving === 'focusing'
    if (!canTriggerFocal) continue
    const focal = computeFocalTileForCell(state.beacons, cell, rngState)
    if (!focal) continue
    const focalTarget: StepTarget = { targetKind: 'tile', cell }
    const fCtx = makeLineCtx(focalTarget)
    const isOncePerSession = focal.category === 'kinetic' || focal.category === 'fortune'
    const alreadyFiredSession = state.focalTriggeredCellsThisSession.includes(cell)

    if (!isOncePerSession || !alreadyFiredSession) {
      if (isOncePerSession) {
        state.focalTriggeredCellsThisSession.push(cell)
      }
      events.push({ type: 'FOCAL_TRIGGERED', cell, category: focal.category, level: focal.level })
      if (focal.category === 'radiant') {
        const mult = ([1.5, 2.0, 2.5][focal.level - 1]) ?? 1.5
        mulMult(mult, `Radiant Focal Lv${focal.level}`, cell, focalTarget)
      } else if (focal.category === 'vanguard') {
        const base = ([40, 80, 160][focal.level - 1]) ?? 40
        addBase(base, `Vanguard Focal Lv${focal.level}`, cell, focalTarget)
      } else if (focal.category === 'kinetic') {
        const adv = ([30, 60, 100][focal.level - 1]) ?? 30
        advancePlayerGauge(state, adv, config, events, `Kinetic Focal Lv${focal.level}`, {
          cell,
          fromLineScore: true,
          run
        })
      } else if (focal.category === 'fortune') {
        const coins = ([1, 3, 6][focal.level - 1]) ?? 1
        addCoins(state, coins, events, `Fortune Focal Lv${focal.level}`)
      }

      // Notify Focal Tile Charms (Garnet Sconce, Plumb Bob, Flywheel Ring, Gilded Compass, Focal Battery)
      for (let i = 0; i < state.charms.length; i++) {
        const charm = state.charms[i]!
        if (!isCharmActive(state, charm.uid)) continue
        if (charm.defId === 'garnet_sconce' && focal.category === 'radiant') {
          extraRadiantBeaconTriggers += 1
          events.push({ type: 'TRIGGER_BADGE', source: 'Garnet Sconce', label: '+1 Radiant Beacon', cell, tone: 'mult' })
        }
        const cDef = getCharmDef(charm.defId)
        cDef?.onFocalTriggered?.(fCtx, focal, charm)
        const copied = snapshots.charmCopies.get(i)
        if (copied) {
          getCharmDef(copied.defId)?.onFocalTriggered?.(fCtx, focal, copied)
        }
      }
    }
  }

  // Helper to run a Beacon trigger + notify onBeaconTriggered Charms (+ Pillar Pin nerf: first piece only, reset per Scoring)
  const triggerPillarPinForCell = (targetCell: CellIndex | undefined) => {
    if (state.pillarPinUsedThisSession) return
    if (!hasActiveCharm(state, 'pillar_pin')) return
    const fallbackCell = linePieces[0]?.cell
    const pinCell = targetCell ?? fallbackCell
    if (pinCell === undefined) return
    const pinPiece = state.grid[pinCell]
    const tileItem = state.tiles[pinCell]
    const tileDef = tileItem ? getTileDef(tileItem.defId) : undefined
    if (!pinPiece || !tileItem || !tileDef?.onScorePiece) return
    state.pillarPinUsedThisSession = true
    const pinRolls = getGuidingStarRollsForCell(state, pinCell)
    events.push({ type: 'TRIGGER_BADGE', source: 'Pillar Pin', label: 'Retrigger Tile', cell: pinCell, tone: 'count' })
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
  }

  const notifyBeaconCharms = (bLineId: LineId, bItem: OwnedItemState, bDef: NonNullable<ReturnType<typeof getBeaconDef>>, effLvl: number, triggeredCell?: CellIndex) => {
    const bTarget: StepTarget = { targetKind: 'beacon', lineId: bLineId }
    const bCtx: ScoreLineCtx = {
      ...makeLineCtx(bTarget),
      triggeredCell
    }
    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!
      if (!isCharmActive(state, charm.uid)) continue
      const cDef = getCharmDef(charm.defId)
      cDef?.onBeaconTriggered?.(bCtx, bItem, bDef, effLvl, charm)
      const copied = snapshots.charmCopies.get(i)
      if (copied) {
        getCharmDef(copied.defId)?.onBeaconTriggered?.(bCtx, bItem, bDef, effLvl, copied)
      }
    }
    if (bDef.beaconCategory === 'vanguard') {
      triggerPillarPinForCell(triggeredCell)
    }
  }

  const triggerBeacon = (bLineId: LineId, bItem: OwnedItemState, repeats = 1) => {
    const bDef = getBeaconDef(bItem.defId)
    if (!bDef) return
    triggeredBeaconLines.add(bLineId)
    const effLvl = getEffectiveBeaconLevel(bItem, bDef, state.crowningActiveThisSession)
    const bTarget: StepTarget = { targetKind: 'beacon', lineId: bLineId }
    const bCtx = makeLineCtx(bTarget)
    const runCount = Math.max(1, repeats)
    for (let r = 0; r < runCount; r++) {
      bDef.onScoreLine?.(bCtx, bItem, effLvl)
      if (bItem.defId === 'anvil_beacon' || bItem.defId === 'siphon_flare') {
        bItem.runtime.usedSinceScore = false
      }
      notifyBeaconCharms(bLineId, bItem, bDef, effLvl)
    }
  }

  // 2a. V9 "On piece scored on line:" Beacons (own line = 3x, intersecting = 1x, NO piece-retrigger stacking).
  // Voltaic charge-gaining Beacons execute before spenders so newly gained Charge is available.
  const pieceLineTriggers: Array<{ bLineId: LineId; bItem: OwnedItemState; cell: CellIndex; piece: PieceInstance }> = []
  for (const { cell, piece } of linePieces) {
    for (const bLineId of LINE_ORDER) {
      if (!STANDARD_LINES[bLineId].includes(cell)) continue
      if (silencerBlocks && bLineId === line.beaconLineId) continue
      const bItem = state.beacons[bLineId]
      if (!bItem) continue
      const bDef = getBeaconDef(bItem.defId)
      if (!bDef?.onPieceScoredOnLine) continue
      pieceLineTriggers.push({ bLineId, bItem, cell, piece })
    }
  }
  const orderedPieceLineTriggers = pieceLineTriggers.sort(
    (a, b) => Number(isChargeGainingBeacon(b.bItem)) - Number(isChargeGainingBeacon(a.bItem))
  )
  for (const pt of orderedPieceLineTriggers) {
    const bDef = getBeaconDef(pt.bItem.defId)
    if (!bDef?.onPieceScoredOnLine) continue
    triggeredBeaconLines.add(pt.bLineId)
    const effLvl = getEffectiveBeaconLevel(pt.bItem, bDef, state.crowningActiveThisSession)
    const bTarget: StepTarget = { targetKind: 'beacon', lineId: pt.bLineId }
    const bCtx: ScoreLineCtx = {
      ...makeLineCtx(bTarget),
      triggeredCell: pt.cell
    }
    bDef.onPieceScoredOnLine(bCtx, pt.bLineId, pt.bItem, effLvl, pt.cell, pt.piece)
    notifyBeaconCharms(pt.bLineId, pt.bItem, bDef, effLvl, pt.cell)
  }

  // 2b. Collect watched "On line trigger:" Beacon.
  const queuedBeacons: Array<{ lineId: LineId; item: OwnedItemState; repeats: number }> = []
  if (watchedBeacon && watchedBeaconDef && line.beaconLineId && !silencerBlocks) {
    if (watchedBeaconDef.onScoreLine) {
      const repeats = watchedBeaconDef.beaconCategory === 'radiant' ? 1 + extraRadiantBeaconTriggers : 1
      queuedBeacons.push({ lineId: line.beaconLineId, item: watchedBeacon, repeats })
    }
  } else if (watchedBeacon && silencerBlocks) {
    events.push({ type: 'BOSS_EVENT', bossRule: 'silencer', message: 'Plain line silenced Beacon' })
  }

  const orderedBeacons = queuedBeacons.sort(
    (a, b) => Number(isChargeGainingBeacon(b.item)) - Number(isChargeGainingBeacon(a.item))
  )
  for (const qb of orderedBeacons) {
    triggerBeacon(qb.lineId, qb.item, qb.repeats)
  }

  // Ensure lineHasGuidingStar stays referenced cleanly (no unused local warning).
  void lineHasGuidingStar

  // 2c. Fragile Beacon Break Checks (V5 Rule 6B): 1-in-5 hazardous break check (Loaded Die doubles to 2-in-5).
  for (const bLineId of triggeredBeaconLines) {
    const bItem = state.beacons[bLineId]
    if (!bItem || bItem.beaconTag !== 'fragile') continue
    if (rollChance(1, 5, state, rngState, { isHazard: true })) {
      state.beacons[bLineId] = null
      events.push({ type: 'BEACON_BROKEN', lineId: bLineId, defId: bItem.defId, reason: 'Fragile Beacon shattered!' })
    }
  }

  // 3. Charms 0 -> maxSlots - 1 (+ Blueprint Prism snapshot).
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!
    if (!isCharmActive(state, charm.uid)) continue
    const cTarget: StepTarget = { targetKind: 'charm', charmIndex: i }
    const cDef = getCharmDef(charm.defId)
    cDef?.onScoreLine?.(makeLineCtx(cTarget), charm)
    const copied = snapshots.charmCopies.get(i)
    if (copied) {
      const ccDef = getCharmDef(copied.defId)
      ccDef?.onScoreLine?.(makeLineCtx(cTarget), copied)
    }
  }

  // 4. Final damage calculation.
  activeTarget = { targetKind: 'line', lineId: line.beaconLineId ?? undefined }
  const forkMult = bossDef?.suppressesForkBonus
    ? 1
    : 1 + (config.forkBonusStep + forkBonusAdd) * Math.max(0, lineCount - 1)
  if (bossDef?.suppressesForkBonus && lineCount > 1) {
    events.push({ type: 'BOSS_EVENT', bossRule: 'censor', message: 'Fork bonus disabled (×1.0)' })
  }
  let globalMult = 1
  if (bossDef?.getLineGlobalMult) {
    globalMult *= bossDef.getLineGlobalMult(line, state)
  }

  const baseDamage = Math.floor(lineBase * lineMult * forkMult * globalMult)
  const totalDamage = Math.max(0, baseDamage + followUp)

  // Post-total Volatile hooks (e.g. Gilding coins from cube root of final score)
  for (const { cell, piece } of linePieces) {
    const volDef = getPieceUpgrade(piece.volatileTrait)
    volDef?.onLineScoreFinal?.(makeLineCtx({ targetKind: 'piece', cell }), totalDamage, cell, piece)
  }

  // Runic Tablet rotates to a DIFFERENT Engraving after a line scores.
  if (state.runicTabletEngraving && hasActiveCharm(state, 'runic_tablet')) {
    const current = state.runicTabletEngraving
    const others = ALL_STANDARD_ENGRAVINGS.filter(e => e !== current)
    const next = pickRandom(others, rngState) ?? others[0]!
    state.runicTabletEngraving = next
    for (const c of state.charms) {
      if (c.defId === 'runic_tablet') {
        c.runtime.activeEngraving = next
      }
    }
  }

  events.push({
    type: 'LINE_SCORED',
    line,
    base: lineBase,
    mult: Number(lineMult.toFixed(2)),
    forkMult,
    globalMult,
    followUp,
    totalDamage
  })

  return {
    line,
    base: lineBase,
    mult: Number(lineMult.toFixed(2)),
    forkMult,
    globalMult,
    followUp,
    totalDamage,
    pieceExecutions,
    engravingTriggersCount,
    scoredCells: linePieces.map(lp => lp.cell)
  }
}
