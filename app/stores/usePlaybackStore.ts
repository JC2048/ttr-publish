import { defineStore } from 'pinia'
import { animate, createTimeline, utils } from 'animejs'
import { computed, ref } from 'vue'
import { formatMult, type ActionActor, type CellIndex, type GameEvent, type LastLineBreakdown, type LineId, type PieceInstance, type ScoreLogNode } from '~/engine/types'
import { getPieceUpgrade } from '~/engine/factories'
import { useSoundEffects } from '~/composables/useSoundEffects'
import { useMetaStore } from './useMetaStore'

export interface FloatingPopup {
  id: number
  cell: CellIndex | 'global'
  lineId?: LineId
  charmIndex?: number
  text: string
  className: string
  durationMs?: number
}

export interface ExitingPiece {
  id: number
  cell: CellIndex
  piece: PieceInstance
}

export interface LogEntry {
  id: number
  text: string
  className: string
}

export interface ActivePopTarget {
  kind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'
  cell?: CellIndex
  lineId?: LineId
  charmIndex?: number
  label: string
  tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count'
  seq: number
}

export interface TallyState {
  visible: boolean
  base: number
  mult: number
  forkMult: number
  total: number
  balanced: boolean
  lastPunch: 'base' | 'mult' | 'balance' | 'total' | null
  punchSeq: number
}

export interface ScoreReceiptItem {
  id: number
  source: string
  label: string
  className: string
}

export interface PlaybackSnapshot {
  initialGrid?: (PieceInstance | null)[]
  initialHand?: (PieceInstance | null)[]
  pieceLookup?: Record<string, PieceInstance>
  initialPlayerGauge?: number
  initialEnemyGauge?: number
  initialEnemyStagger?: number
  initialTension?: number
  initialTensionMax?: number
  initialRageLevel?: number
  initialIsFrenzied?: boolean
  initialCoins?: number
  initialPlayerHp?: number
  initialAegis?: number
  initialVolatileCount?: number
  charmNames?: Record<string, number>
  beaconNames?: Record<string, LineId>
}

interface TriggerTarget {
  kind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'
  cell?: CellIndex
  lineId?: LineId
  charmIndex?: number
}

export const usePlaybackStore = defineStore('playback', () => {
  const metaStore = useMetaStore()
  const sfx = useSoundEffects()

  const isPlaying = ref(false)
  /** V6 UX #2: True during AI-only placement animation so player can act immediately without waiting. */
  const allowEarlyInput = ref(false)
  const displayGrid = ref<(PieceInstance | null)[] | null>(null)
  const displayHand = ref<(PieceInstance | null)[] | null>(null)
  const displayPlayerGauge = ref<number | null>(null)
  const displayEnemyGauge = ref<number | null>(null)
  const displayEnemyStagger = ref<number | null>(null)
  const displayTension = ref<number | null>(null)
  const displayTensionMax = ref<number | null>(null)
  const displayRageLevel = ref<number | null>(null)
  const displayIsFrenzied = ref<boolean | null>(null)
  const displayCoins = ref<number | null>(null)
  const displayPlayerHp = ref<number | null>(null)
  const displayAegis = ref<number | null>(null)
  const displayVolatileCount = ref<number | null>(null)

  const highlightedCells = ref<CellIndex[]>([])
  const boardShaking = ref(false)
  const floatingPopups = ref<FloatingPopup[]>([])
  const exitingPieces = ref<ExitingPiece[]>([])
  const combatLog = ref<LogEntry[]>([])
  const lastLineSummary = ref<LastLineBreakdown | null>(null)
  const activePopTarget = ref<ActivePopTarget | null>(null)
  const displayedEnemyHp = ref(0)

  const enemyHpImpactSeq = ref(0)
  const playerGaugePunchSeq = ref(0)
  const enemyGaugePunchSeq = ref(0)
  const enemyEnragedBanner = ref<{ seq: number; isFrenzied: boolean; rageLevel: number; damageDealt: number } | null>(null)
  const coinsPunchSeq = ref(0)
  const hpPunchSeq = ref(0)
  const aegisPunchSeq = ref(0)
  const volatileTrayPunchSeq = ref(0)

  const wipeWaveSeq = ref(0)
  const placementPopCell = ref<{ cell: CellIndex; seq: number } | null>(null)
  const mutatedCellSeq = ref<{ cell: CellIndex; seq: number } | null>(null)
  const boardPieceModifySeq = ref<{ cell: CellIndex; seq: number; onSwap: () => void } | null>(null)
  const transformedTileSeq = ref<{ cell: CellIndex; seq: number } | null>(null)
  const movedCellSeq = ref<{ cell: CellIndex; seq: number } | null>(null)
  const slideMovesSeq = ref<{
    moves: { from: CellIndex; to: CellIndex; pieceUid: string }[]
    seq: number
  } | null>(null)
  const mutatedHandPieceSeq = ref<{ uid: string; seq: number } | null>(null)
  const handPieceOverrides = ref<Record<string, PieceInstance>>({})
  const heldSelectedHandUids = ref<string[]>([])
  const handPieceModifyBatch = ref<{
    seq: number
    items: { uid: string; before: PieceInstance; wasSelected?: boolean }[]
    staggerMs: number
    onComplete?: () => void
  } | null>(null)
  const shuffleOfFateSequence = ref<{
    seq: number
    items: { before: PieceInstance; after: PieceInstance }[]
  } | null>(null)
  const isShopAnimating = ref(false)
  const handDiscardSeq = ref(0)

  const nextQueuePreview = ref<ActionActor[]>(['player', 'player', 'enemy'])
  const lastScoreReceipt = ref<ScoreReceiptItem[]>([])
  const scoreLogSessions = ref<ScoreLogNode[]>([])

  const tally = ref<TallyState>({
    visible: false,
    base: 0,
    mult: 1,
    forkMult: 1,
    total: 0,
    balanced: false,
    lastPunch: null,
    punchSeq: 0
  })

  let nextId = 1
  let popSeqCounter = 1
  let scoreStepCounter = 0
  let currentTimeline: ReturnType<typeof createTimeline> | null = null
  let enemyHpRollAnim: ReturnType<typeof animate> | null = null
  let pendingTargetEnemyHp: number | null = null
  let currentResolve: (() => void) | null = null
  let isSkipping = false
  let playbackRunId = 0
  let pendingEventsForSkip: GameEvent[] = []
  let nextEventIdxForSkip = 0
  let activePieceLookup: Record<string, PieceInstance> = {}
  let activeCharmNames: Record<string, number> = {}
  let activeBeaconNames: Record<string, LineId> = {}
  let lastPlacedCellRef: CellIndex | undefined
  let lastActiveTarget: TriggerTarget | null = null

  const scoringSpeedRate = computed(() => metaStore.scoringSpeedRate)
  const animationSpeedRate = computed(() => metaStore.animationSpeedRate)
  const activeEventSpeedRate = ref(1)
  const coinsPunchSpeedRate = ref(1)
  let inScoringVisualContext = false

  function getScoringRate(): number {
    return metaStore.scoringSpeedRate
  }

  function getAnimationRate(): number {
    return metaStore.animationSpeedRate
  }

  function getActiveRate(): number {
    return inScoringVisualContext ? getScoringRate() : getAnimationRate()
  }

  function toneToClass(tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count'): string {
    switch (tone) {
      case 'base': return 'text-sky-400'
      case 'mult': return 'text-rose-500'
      case 'coins': return 'text-amber-400'
      case 'hp': return 'text-emerald-400'
      case 'dmg': return 'text-orange-400'
      case 'chance': return 'text-purple-500'
      case 'count': return 'text-slate-50'
    }
  }

  function pushPopup(
    cell: CellIndex | 'global',
    text: string,
    className: string,
    extra?: { lineId?: LineId; charmIndex?: number; durationMs?: number },
    rateOverride?: number
  ) {
    const id = nextId++
    const { durationMs, ...restExtra } = extra ?? {}
    floatingPopups.value.push({ id, cell, text, className, ...restExtra, ...(durationMs ? { durationMs } : {}) })
    const ttl = durationMs
      ? durationMs + 150
      : Math.max(450, Math.round(1450 / (rateOverride ?? getActiveRate())))
    setTimeout(() => {
      floatingPopups.value = floatingPopups.value.filter(p => p.id !== id)
    }, ttl)
  }

  function pushLog(text: string, className = 'text-slate-300') {
    const id = nextId++
    combatLog.value.unshift({ id, text, className })
    if (combatLog.value.length > 24) {
      combatLog.value.pop()
    }
  }

  function cancelEnemyHpRoll() {
    const anim = enemyHpRollAnim
    enemyHpRollAnim = null
    if (anim) {
      try {
        anim.pause()
        ;(anim as { cancel?: () => void }).cancel?.()
      } catch {
        // Ignore cancellation errors.
      }
    }
  }

  function rollEnemyHpTo(targetHp: number, instant = false) {
    const clamped = Math.max(0, Math.round(targetHp))
    cancelEnemyHpRoll()
    if (instant) {
      pendingTargetEnemyHp = null
      displayedEnemyHp.value = clamped
      return
    }
    pendingTargetEnemyHp = clamped
    const proxy = { value: displayedEnemyHp.value }
    enemyHpRollAnim = animate(proxy, {
      value: clamped,
      duration: Math.max(200, Math.round(720 / getAnimationRate())),
      ease: 'outQuart',
      modifier: utils.round(0),
      onUpdate: () => {
        displayedEnemyHp.value = proxy.value
      },
      onComplete: () => {
        enemyHpRollAnim = null
        pendingTargetEnemyHp = null
        displayedEnemyHp.value = clamped
      }
    })
  }

  function triggerTileTransform(cell: CellIndex) {
    transformedTileSeq.value = { cell, seq: popSeqCounter++ }
  }

  function triggerHandPieceTransform(uid: string) {
    mutatedHandPieceSeq.value = { uid, seq: popSeqCounter++ }
  }

  function triggerHandPieceModify(
    items: { uid: string; before: PieceInstance; wasSelected?: boolean }[],
    staggerMs = 180,
    opts?: { lockShop?: boolean; onComplete?: () => void }
  ) {
    if (items.length === 0) return
    const nextOverrides = { ...handPieceOverrides.value }
    const nextHeld = [...heldSelectedHandUids.value]
    for (const item of items) {
      nextOverrides[item.uid] = item.before
      if (item.wasSelected && !nextHeld.includes(item.uid)) {
        nextHeld.push(item.uid)
      }
    }
    handPieceOverrides.value = nextOverrides
    heldSelectedHandUids.value = nextHeld
    if (items.length > 1 || opts?.lockShop) {
      isShopAnimating.value = true
    }
    handPieceModifyBatch.value = {
      seq: popSeqCounter++,
      items,
      staggerMs,
      onComplete: opts?.onComplete
    }
  }

  function releaseHeldSelectedHandUid(uid: string) {
    if (!heldSelectedHandUids.value.includes(uid)) return
    heldSelectedHandUids.value = heldSelectedHandUids.value.filter(id => id !== uid)
  }

  function clearHandPieceOverride(uid: string) {
    if (!(uid in handPieceOverrides.value)) return
    const next = { ...handPieceOverrides.value }
    delete next[uid]
    handPieceOverrides.value = next
  }

  function finishHandPieceModifyBatch() {
    isShopAnimating.value = false
  }

  function triggerShuffleOfFate(
    items: { before: PieceInstance; after: PieceInstance }[]
  ) {
    if (items.length === 0) return
    isShopAnimating.value = true
    shuffleOfFateSequence.value = {
      seq: popSeqCounter++,
      items
    }
  }

  function finishShuffleOfFate() {
    shuffleOfFateSequence.value = null
    isShopAnimating.value = false
  }

  function triggerHandDiscard() {
    handDiscardSeq.value += 1
  }

  function resolveTriggerTarget(ev: GameEvent): TriggerTarget | null {
    if (ev.type === 'SCORE_STEP') {
      return {
        kind: ev.targetKind,
        cell: ev.cell ?? (ev.targetKind === 'beacon' ? ev.popupCell : undefined),
        lineId: ev.lineId,
        charmIndex: ev.charmIndex
      }
    }

    const src = 'source' in ev && typeof ev.source === 'string' ? ev.source : ''
    const cleanSrc = src.split(' (')[0] ?? src

    // Explicit cell on event
    if ('cell' in ev && typeof ev.cell === 'number') {
      if (cleanSrc && activeBeaconNames[cleanSrc] !== undefined) {
        return { kind: 'beacon', lineId: activeBeaconNames[cleanSrc], cell: ev.cell as CellIndex }
      }
      if (cleanSrc.includes('Tile')) {
        return { kind: 'tile', cell: ev.cell as CellIndex }
      }
      return { kind: 'piece', cell: ev.cell as CellIndex }
    }

    // Match Charm by display name
    if (cleanSrc && activeCharmNames[cleanSrc] !== undefined) {
      return { kind: 'charm', charmIndex: activeCharmNames[cleanSrc] }
    }

    // Match Beacon by display name
    if (cleanSrc && activeBeaconNames[cleanSrc] !== undefined) {
      return { kind: 'beacon', lineId: activeBeaconNames[cleanSrc] }
    }

    // PIECE_MOVED originates from `from` cell
    if (ev.type === 'PIECE_MOVED') {
      return { kind: 'piece', cell: ev.from }
    }

    // Fall back to last active scoring target for chained secondary effects (e.g., Gold/Fated coins, Swift gauge)
    if (
      lastActiveTarget
      && (ev.type === 'COINS_CHANGED'
        || ev.type === 'GAUGE_MODIFIED'
        || ev.type === 'PLAYER_HEALED'
        || ev.type === 'AEGIS_GAINED'
        || ev.type === 'VOLATILE_GAINED'
        || ev.type === 'VOLATILE_FIZZLED'
        || ev.type === 'TRIGGER_BADGE')
    ) {
      return lastActiveTarget
    }

    if (lastPlacedCellRef !== undefined && (ev.type === 'GAUGE_MODIFIED' || ev.type === 'COINS_CHANGED')) {
      return { kind: 'piece', cell: lastPlacedCellRef }
    }

    return null
  }

  function jumpTriggerer(
    target: TriggerTarget | null,
    label: string,
    tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count'
  ) {
    if (!target) return
    lastActiveTarget = target
    activePopTarget.value = {
      kind: target.kind,
      cell: target.cell,
      lineId: target.lineId,
      charmIndex: target.charmIndex,
      label,
      tone,
      seq: popSeqCounter++
    }
  }

  function resetDisplaysToLive() {
    displayGrid.value = null
    displayHand.value = null
    displayPlayerGauge.value = null
    displayEnemyGauge.value = null
    displayEnemyStagger.value = null
    displayTension.value = null
    displayTensionMax.value = null
    displayRageLevel.value = null
    displayIsFrenzied.value = null
    displayCoins.value = null
    displayPlayerHp.value = null
    displayAegis.value = null
    displayVolatileCount.value = null
    activePieceLookup = {}
    activeCharmNames = {}
    activeBeaconNames = {}
    lastPlacedCellRef = undefined
    lastActiveTarget = null
    inScoringVisualContext = false
    activeEventSpeedRate.value = getAnimationRate()
    coinsPunchSpeedRate.value = 1
  }

  function resetCombatVisuals() {
    highlightedCells.value = []
    floatingPopups.value = []
    exitingPieces.value = []
    combatLog.value = []
    lastLineSummary.value = null
    activePopTarget.value = null
    lastScoreReceipt.value = []
    enemyEnragedBanner.value = null
    tally.value = {
      visible: false,
      base: 0,
      mult: 1,
      forkMult: 1,
      total: 0,
      balanced: false,
      lastPunch: null,
      punchSeq: 0
    }
  }

  function clearCombatFeed() {
    skipCurrentPlayback()
    resetDisplaysToLive()
    resetCombatVisuals()
  }

  function skipCurrentPlayback() {
    playbackRunId += 1
    isSkipping = true
    const tl = currentTimeline
    currentTimeline = null
    if (tl) {
      try {
        tl.pause()
        ;(tl as { cancel?: () => void }).cancel?.()
      } catch {
        // Always finish teardown even if timeline cancellation fails.
      }
    }
    // Silently commit non-popup, non-SFX summary events so score log and HUD stay accurate.
    cancelEnemyHpRoll()
    if (pendingTargetEnemyHp !== null) {
      displayedEnemyHp.value = pendingTargetEnemyHp
      pendingTargetEnemyHp = null
    }
    const remaining = pendingEventsForSkip.slice(nextEventIdxForSkip)
    pendingEventsForSkip = []
    nextEventIdxForSkip = 0
    for (const ev of remaining) {
      if (ev.type === 'COMBAT_STARTED') {
        displayedEnemyHp.value = ev.enemyMaxHp
      } else if (ev.type === 'ENEMY_DAMAGED') {
        displayedEnemyHp.value = Math.max(0, Math.round(ev.remainingHp))
      } else if (ev.type === 'ENEMY_ENRAGED') {
        enemyEnragedBanner.value = {
          seq: popSeqCounter++,
          isFrenzied: ev.isFrenzied,
          rageLevel: ev.rageLevel,
          damageDealt: ev.damageDealt
        }
      } else if (ev.type === 'SCORE_LOG_COMMITTED') {
        scoreLogSessions.value.unshift(ev.sessionNode)
        if (scoreLogSessions.value.length > 3) {
          scoreLogSessions.value.pop()
        }
      } else if (ev.type === 'LINE_SCORED') {
        lastLineSummary.value = {
          lineLabel: ev.line.beaconLineId ?? ev.line.id,
          lineCount: ev.lineCount,
          base: ev.base,
          mult: ev.mult,
          forkMult: ev.forkMult,
          globalMult: ev.globalMult,
          followUp: ev.followUp,
          totalDamage: ev.totalDamage,
          cells: [...ev.line.cells]
        }
      }
    }
    floatingPopups.value = []
    exitingPieces.value = []
    highlightedCells.value = []
    activePopTarget.value = null
    tally.value.visible = false
    resetDisplaysToLive()
    isPlaying.value = false
    allowEarlyInput.value = false
    isSkipping = false
    const done = currentResolve
    currentResolve = null
    done?.()
  }

  function applyEventVisual(ev: GameEvent, instant = false) {
    switch (ev.type) {
      case 'COMBAT_STARTED':
        resetCombatVisuals()
        displayedEnemyHp.value = ev.enemyMaxHp
        pushLog(`Round ${ev.round} started (${ev.enemyMaxHp} HP)`, 'text-slate-100 font-semibold')
        break

      case 'GAUGE_ADVANCED':
        displayPlayerGauge.value = ev.playerGauge
        displayEnemyGauge.value = ev.enemyGauge
        nextQueuePreview.value = ev.nextQueue
        break

      case 'GAUGE_MODIFIED': {
        if (ev.target === 'player') {
          displayPlayerGauge.value = ev.value
          playerGaugePunchSeq.value += 1
        } else {
          displayEnemyGauge.value = ev.value
          enemyGaugePunchSeq.value += 1
        }
        const prefix = ev.delta >= 0 ? '+' : ''
        const label = `${prefix}${ev.delta}% Gauge`
        const tgt = resolveTriggerTarget(ev)
        pushPopup(
          tgt?.cell ?? 'global',
          label,
          ev.target === 'player' ? 'text-sky-300 font-extrabold' : 'text-cyan-300 font-extrabold',
          { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex }
        )
        pushLog(`${ev.source}: ${label}`, ev.target === 'player' ? 'text-sky-300' : 'text-cyan-300')
        if (!instant) sfx.playScorePop(scoreStepCounter + 1)
        break
      }

      case 'PIECE_PLACED': {
        lastPlacedCellRef = ev.cell
        if (displayHand.value) {
          const handIdx = displayHand.value.findIndex(p => p?.uid === ev.pieceUid)
          if (handIdx >= 0) {
            const nextHand = displayHand.value.slice()
            nextHand[handIdx] = null
            displayHand.value = nextHand
          }
        }
        if (displayGrid.value) {
          const next = displayGrid.value.slice()
          const found = activePieceLookup[ev.pieceUid]
          const piece: PieceInstance = found
            ? { ...found }
            : {
                uid: ev.pieceUid,
                owner: ev.owner,
                baseValue: ev.owner === 'player' ? 10 : 0,
                bonusBase: 0,
                bonusMult: 0
              }
          activePieceLookup[piece.uid] = piece
          next[ev.cell] = piece
          displayGrid.value = next
        }
        if (!instant) sfx.playPlacementClack()
        placementPopCell.value = { cell: ev.cell, seq: popSeqCounter++ }
        break
      }

      case 'PIECE_DRAWN': {
        if (displayHand.value) {
          const targetSlot = (
            ev.slotIndex !== undefined
            && ev.slotIndex >= 0
            && ev.slotIndex < displayHand.value.length
          )
            ? ev.slotIndex
            : displayHand.value.findIndex(p => p === null)
          if (targetSlot >= 0) {
            const found = activePieceLookup[ev.pieceUid]
            if (found) {
              const next = displayHand.value.slice()
              next[targetSlot] = { ...found }
              displayHand.value = next
            }
          }
        }
        break
      }

      case 'PIECE_CLEARED':
        if (displayGrid.value) {
          const cleared = displayGrid.value[ev.cell]
          if (cleared) {
            const id = nextId++
            exitingPieces.value.push({ id, cell: ev.cell, piece: { ...cleared } })
            const ttl = Math.max(220, Math.round(420 / getAnimationRate()))
            setTimeout(() => {
              exitingPieces.value = exitingPieces.value.filter(e => e.id !== id)
            }, ttl)
          }
          const next = displayGrid.value.slice()
          next[ev.cell] = null
          displayGrid.value = next
        }
        break

      case 'PIECE_SHATTERED': {
        if (displayGrid.value) {
          const idx = displayGrid.value.findIndex(p => p?.uid === ev.pieceUid)
          if (idx >= 0) {
            mutatedCellSeq.value = { cell: idx as CellIndex, seq: popSeqCounter++ }
            pushPopup(idx as CellIndex, 'SHATTER!', 'text-purple-400 font-extrabold')
          }
        }
        pushLog(ev.reason, 'text-purple-400 font-semibold')
        break
      }

      case 'LINE_DETECTED':
        highlightedCells.value = Array.from(new Set(ev.lines.flatMap(l => l.cells)))
        scoreStepCounter = 0
        lastScoreReceipt.value = []
        lastActiveTarget = null
        tally.value = {
          visible: true,
          base: 0,
          mult: ev.baseLineMult ?? 2,
          forkMult: ev.forkMult,
          total: 0,
          balanced: false,
          lastPunch: null,
          punchSeq: tally.value.punchSeq + 1
        }
        if (ev.forkMult > 1) {
          pushLog(`FORK! ${ev.lines.length} lines (×${formatMult(ev.forkMult)})`, 'text-rose-400 font-bold')
        }
        break

      case 'SCORE_STEP': {
        scoreStepCounter += 1
        if (!instant) sfx.playScorePop(scoreStepCounter)
        const isBalance = ev.source === 'Gleichgewicht'
        lastActiveTarget = isBalance
          ? { kind: 'line', lineId: ev.lineId }
          : {
              kind: ev.targetKind,
              cell: ev.cell ?? (ev.targetKind === 'beacon' ? ev.popupCell : undefined),
              lineId: ev.lineId,
              charmIndex: ev.charmIndex
            }
        const isCrowning = ev.label === '[Crowning!]'
        const crowningColor = isCrowning ? (getPieceUpgrade('crowning')?.visual.iconColorClass ?? 'text-np-yamabuki') : ''
        const cls = isCrowning ? `${crowningColor} font-extrabold` : `${toneToClass(ev.tone)} font-extrabold`
        if (!isBalance) {
          const popupCell = ev.targetKind === 'beacon' && ev.popupCell !== undefined
            ? ev.popupCell
            : (ev.cell ?? 'global')
          const popupText = ev.targetKind === 'beacon' && ev.popupCell !== undefined && ev.beaconName
            ? `${ev.beaconName}: ${ev.label}`
            : ev.label
          pushPopup(
            popupCell,
            popupText,
            cls,
            { lineId: ev.lineId, charmIndex: ev.charmIndex }
          )
        }
        lastScoreReceipt.value.push({
          id: nextId++,
          source: ev.source,
          label: ev.label,
          className: isCrowning ? crowningColor : toneToClass(ev.tone)
        })
        const nextTotal = Math.floor(ev.currentBase * ev.currentMult * tally.value.forkMult)
        tally.value = {
          visible: true,
          base: ev.currentBase,
          mult: ev.currentMult,
          forkMult: tally.value.forkMult,
          total: nextTotal,
          balanced: isBalance,
          lastPunch: isBalance ? 'balance' : (ev.tone === 'mult' ? 'mult' : 'base'),
          punchSeq: tally.value.punchSeq + 1
        }
        break
      }

      case 'LINE_SCORED':
        tally.value = {
          visible: true,
          base: ev.base,
          mult: ev.mult,
          forkMult: ev.forkMult,
          total: ev.totalDamage,
          balanced: tally.value.balanced,
          lastPunch: 'total',
          punchSeq: tally.value.punchSeq + 1
        }
        lastLineSummary.value = {
          lineLabel: ev.line.isTorus ? 'TORUS WRAP' : ev.line.id,
          lineCount: ev.lineCount,
          base: ev.base,
          mult: ev.mult,
          forkMult: ev.forkMult,
          globalMult: ev.globalMult,
          followUp: ev.followUp,
          totalDamage: ev.totalDamage,
          cells: [...ev.line.cells]
        }
        pushLog(
          `${ev.line.id}: ${ev.base} × ${formatMult(ev.mult)}${ev.forkMult > 1 ? ` × ${formatMult(ev.forkMult)}` : ''} = ${ev.totalDamage}`,
          'text-sky-300 font-semibold'
        )
        break

      case 'SCORE_LOG_COMMITTED':
        scoreLogSessions.value.unshift(ev.sessionNode)
        if (scoreLogSessions.value.length > 3) {
          scoreLogSessions.value.pop()
        }
        break

      case 'TRIGGER_BADGE': {
        const tgt = resolveTriggerTarget(ev)
        // Live update grown stats on pieces (Jade +Mult -> jadeMult, Wandering +Base -> wanderingBase)
        if (ev.cell !== undefined && displayGrid.value && ev.value && ev.label.startsWith('Grew ')) {
          const next = displayGrid.value.slice()
          const targetPiece = next[ev.cell]
          if (targetPiece) {
            const updated: PieceInstance = {
              ...targetPiece,
              wanderingBase: ev.tone === 'base' ? (targetPiece.wanderingBase ?? 0) + ev.value : targetPiece.wanderingBase,
              jadeMult: ev.tone === 'mult' ? (targetPiece.jadeMult ?? 0) + ev.value : targetPiece.jadeMult
            }
            next[ev.cell] = updated
            activePieceLookup[updated.uid] = updated
            displayGrid.value = next
            mutatedCellSeq.value = { cell: ev.cell, seq: popSeqCounter++ }
          }
        }
        pushPopup(
          tgt?.cell ?? 'global',
          `${ev.label}`,
          `${toneToClass(ev.tone)} font-extrabold`,
          { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex }
        )
        if (tgt?.kind === 'charm') {
          pushLog(`${ev.source}: ${ev.label}`, toneToClass(ev.tone))
        }
        break
      }

      case 'ENEMY_DAMAGED': {
        if (!instant) sfx.playDamageSlam()
        enemyHpImpactSeq.value += 1
        rollEnemyHpTo(ev.remainingHp, instant)
        const dmgPopupDurationMs = Math.max(500, Math.round(1650 / getAnimationRate()))
        pushPopup(
          ev.cell ?? 'global',
          `-${ev.amount}`,
          'text-sky-300 font-extrabold text-lg',
          { durationMs: dmgPopupDurationMs },
          getAnimationRate()
        )
        pushLog(`${ev.source} dealt ${ev.amount} dmg`, 'text-sky-400')
        break
      }

      case 'PLAYER_DAMAGED':
        if (!instant) sfx.playDamageSlam()
        displayPlayerHp.value = ev.remainingHp
        hpPunchSeq.value += 1
        boardShaking.value = true
        setTimeout(() => { boardShaking.value = false }, 280)
        if (ev.blockedByAegis) {
          pushPopup('global', 'BLOCKED!', 'text-cyan-300 font-bold')
          pushLog(`${ev.source} blocked!`, 'text-cyan-300')
        } else {
          pushPopup('global', `-${ev.amount} HP`, 'text-orange-400 font-extrabold')
          pushLog(`${ev.source}: -${ev.amount} HP`, 'text-orange-400')
        }
        break

      case 'PLAYER_HEALED': {
        displayPlayerHp.value = ev.remainingHp
        hpPunchSeq.value += 1
        const tgt = resolveTriggerTarget(ev)
        pushPopup(tgt?.cell ?? 'global', `+${ev.amount} HP`, 'text-emerald-400 font-extrabold', { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex })
        pushLog(`${ev.source}: +${ev.amount} HP`, 'text-emerald-400')
        break
      }

      case 'AEGIS_GAINED': {
        displayAegis.value = ev.total
        aegisPunchSeq.value += 1
        const tgt = resolveTriggerTarget(ev)
        pushPopup(tgt?.cell ?? 'global', `+1 Shield`, 'text-cyan-300 font-extrabold', { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex })
        pushLog(`${ev.source}: Shield (${ev.total})`, 'text-cyan-300')
        break
      }

      case 'COINS_CHANGED': {
        displayCoins.value = ev.total
        coinsPunchSpeedRate.value = isPlaying.value ? getActiveRate() : 1
        coinsPunchSeq.value += 1
        const amountText = ev.delta >= 0 ? `+$${ev.delta}` : `-$${Math.abs(ev.delta)}`
        const tgt = resolveTriggerTarget(ev)
        pushPopup(
          tgt?.cell ?? 'global',
          amountText,
          'text-amber-400 font-extrabold',
          { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex }
        )
        pushLog(`${ev.source}: ${amountText}`, 'text-amber-400')
        break
      }

      case 'VOLATILE_GAINED': {
        if (displayVolatileCount.value !== null) displayVolatileCount.value += 1
        volatileTrayPunchSeq.value += 1
        const tgt = resolveTriggerTarget(ev)
        pushPopup(tgt?.cell ?? 'global', '+1 Volatile', 'text-orange-300 font-extrabold', { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex })
        pushLog(`${ev.source}: +1 Volatile`, 'text-orange-300')
        break
      }

      case 'VOLATILE_FIZZLED': {
        volatileTrayPunchSeq.value += 1
        const tgt = resolveTriggerTarget(ev)
        pushPopup(tgt?.cell ?? 'global', 'Tray Full!', 'text-slate-300 font-bold', { lineId: tgt?.lineId, charmIndex: tgt?.charmIndex })
        pushLog(`${ev.source}: Tray full (fizzled)`, 'text-slate-400')
        break
      }

      case 'BOARD_WIPED':
        if (!instant) sfx.playWipeThud()
        wipeWaveSeq.value += 1
        boardShaking.value = true
        setTimeout(() => { boardShaking.value = false }, 340)
        pushPopup('global', `WIPE #${ev.wipeNumber}`, 'text-orange-400 font-extrabold text-xl')
        pushLog(`Board Wipe #${ev.wipeNumber}: ${ev.bossDamage} Boss · -${ev.playerDamage} You`, 'text-orange-400 font-semibold')
        break

      case 'BOSS_EVENT':
        pushLog(`${ev.bossRule.toUpperCase()}: ${ev.message}`, 'text-red-300')
        break

      case 'TRICK_USED':
        pushLog(`Used ${ev.name}`, 'text-violet-300 font-semibold')
        break

      case 'HAND_DISCARDED_ALL':
        pushLog(`Discarded ${ev.discardedUids.length}, drew ${ev.drawnUids.length}`, 'text-sky-300')
        break

      case 'ITEM_SOLD':
        pushPopup('global', `Sold ${ev.name} +$${ev.payout}`, 'text-amber-400 font-extrabold')
        pushLog(`Sold ${ev.name} (+$${ev.payout})`, 'text-amber-400')
        break

      case 'BOARD_REWIND':
        wipeWaveSeq.value += 1
        pushPopup('global', 'REWIND!', 'text-cyan-300 font-extrabold text-xl')
        pushLog('Rewinding: Removed all enemy pieces, +1 Discard', 'text-cyan-300 font-semibold')
        break

      case 'ENEMY_PIECE_DESTROYED':
        pushPopup(ev.cell, 'CLEANSED!', 'text-emerald-300 font-extrabold')
        pushLog(`${ev.source}: Destroyed enemy O`, 'text-emerald-300')
        break

      case 'ENEMY_ENRAGED': {
        if (!instant) sfx.playWipeThud()
        enemyGaugePunchSeq.value += 1
        displayTension.value = 0
        displayTensionMax.value = ev.newTensionMax
        displayRageLevel.value = ev.rageLevel
        displayIsFrenzied.value = ev.isFrenzied
        if (ev.isFrenzied) {
          displayEnemyStagger.value = 0
        }
        enemyEnragedBanner.value = {
          seq: popSeqCounter++,
          isFrenzied: ev.isFrenzied,
          rageLevel: ev.rageLevel,
          damageDealt: ev.damageDealt
        }
        const label = ev.isFrenzied ? `Frenzied! Lv ${ev.rageLevel}` : `Enraged! Lv ${ev.rageLevel}`
        const dmgSuffix = ev.damageDealt > 0 ? ` (-${ev.damageDealt} HP)` : ''
        pushLog(`${label}${dmgSuffix}`, ev.isFrenzied ? 'text-rose-400 font-extrabold' : 'text-amber-400 font-bold')
        break
      }

      case 'PIECE_MUTATED': {
        const applyBoardMutation = () => {
          if (!displayGrid.value) return
          const next = displayGrid.value.slice()
          const target = next[ev.cell] ?? activePieceLookup[ev.pieceUid] ?? null
          if (!target) return
          const updated: PieceInstance = {
            ...target,
            ...(ev.material !== undefined ? { material: ev.material } : {}),
            ...(ev.engraving !== undefined ? { engraving: ev.engraving } : {}),
            ...(ev.bonusBase !== undefined ? { bonusBase: ev.bonusBase } : {}),
            ...(ev.bonusMult !== undefined ? { bonusMult: ev.bonusMult } : {})
          }
          next[ev.cell] = updated
          activePieceLookup[updated.uid] = updated
          displayGrid.value = next
        }
        if (instant) {
          applyBoardMutation()
        } else {
          boardPieceModifySeq.value = {
            cell: ev.cell,
            seq: popSeqCounter++,
            onSwap: applyBoardMutation
          }
        }
        pushPopup(ev.cell, ev.label, 'text-amber-300 font-bold')
        pushLog(ev.label, 'text-amber-300')
        break
      }

      case 'PIECE_MOVED': {
        if (displayGrid.value) {
          const next = displayGrid.value.slice()
          const mover = activePieceLookup[ev.pieceUid] ?? next[ev.from] ?? null
          if (mover) {
            if (next[ev.from]?.uid === ev.pieceUid) {
              next[ev.from] = null
            }
            next[ev.to] = mover
            activePieceLookup[mover.uid] = mover
            displayGrid.value = next
          }
        }
        movedCellSeq.value = { cell: ev.to, seq: popSeqCounter++ }
        pushLog(`${ev.reason}: ${ev.from} → ${ev.to}`, 'text-teal-300')
        break
      }

      default:
        break
    }
  }

  function needsJumpBeat(ev: GameEvent): boolean {
    return (
      ev.type === 'SCORE_STEP'
      || ev.type === 'GAUGE_MODIFIED'
      || ev.type === 'COINS_CHANGED'
      || ev.type === 'PLAYER_HEALED'
      || ev.type === 'AEGIS_GAINED'
      || ev.type === 'VOLATILE_GAINED'
      || ev.type === 'VOLATILE_FIZZLED'
      || ev.type === 'PIECE_MUTATED'
      || ev.type === 'PIECE_MOVED'
      || ev.type === 'TRIGGER_BADGE'
    )
  }

  async function enqueue(
    events: GameEvent[],
    snapshot?: PlaybackSnapshot,
    opts?: { allowEarlyInput?: boolean }
  ): Promise<void> {
    if (events.length === 0) return

    // Cancel any stale timeline cleanly before starting a new one.
    if (currentTimeline) {
      skipCurrentPlayback()
    }

    const runId = ++playbackRunId
    pendingEventsForSkip = [...events]
    nextEventIdxForSkip = 0
    isSkipping = false
    isPlaying.value = true
    allowEarlyInput.value = Boolean(opts?.allowEarlyInput)

    activePieceLookup = snapshot?.pieceLookup ? { ...snapshot.pieceLookup } : {}
    activeCharmNames = snapshot?.charmNames ? { ...snapshot.charmNames } : {}
    activeBeaconNames = snapshot?.beaconNames ? { ...snapshot.beaconNames } : {}

    if (snapshot?.initialGrid) {
      displayGrid.value = snapshot.initialGrid.map(p => (p ? { ...p } : null))
      for (const p of displayGrid.value) {
        if (p) activePieceLookup[p.uid] = p
      }
    } else {
      displayGrid.value = null
    }

    if (snapshot?.initialHand) {
      displayHand.value = snapshot.initialHand.map(p => (p ? { ...p } : null))
      for (const p of displayHand.value) {
        if (p) activePieceLookup[p.uid] = p
      }
    } else {
      displayHand.value = null
    }

    displayPlayerGauge.value = snapshot?.initialPlayerGauge ?? null
    displayEnemyGauge.value = snapshot?.initialEnemyGauge ?? null
    displayEnemyStagger.value = snapshot?.initialEnemyStagger ?? null
    displayTension.value = snapshot?.initialTension ?? null
    displayTensionMax.value = snapshot?.initialTensionMax ?? null
    displayRageLevel.value = snapshot?.initialRageLevel ?? null
    displayIsFrenzied.value = snapshot?.initialIsFrenzied ?? null
    displayCoins.value = snapshot?.initialCoins ?? null
    displayPlayerHp.value = snapshot?.initialPlayerHp ?? null
    displayAegis.value = snapshot?.initialAegis ?? null
    displayVolatileCount.value = snapshot?.initialVolatileCount ?? null
    inScoringVisualContext = false
    activeEventSpeedRate.value = getAnimationRate()
    coinsPunchSpeedRate.value = 1
    // 2-beat cadence: Triggerer Jumps (260ms) -> Corresponding Change Occurs -> Hold before next!
    const jumpLeadMs = 260
    const scoreHoldMs = 540

    return new Promise<void>(resolve => {
      currentResolve = resolve
      const finish = () => {
        if (isSkipping || runId !== playbackRunId) return
        currentTimeline = null
        pendingEventsForSkip = []
        nextEventIdxForSkip = 0
        resetDisplaysToLive()
        isPlaying.value = false
        allowEarlyInput.value = false
        activePopTarget.value = null
        highlightedCells.value = []
        const done = currentResolve
        currentResolve = null
        done?.()
      }

      const tl = createTimeline({
        autoplay: true,
        playbackRate: 1,
        onComplete: finish
      })

      let cursorMs = 0
      let inScoringSession = false
      const scaleStep = (baseMs: number, useScoring: boolean) =>
        Math.round(baseMs / (useScoring ? getScoringRate() : getAnimationRate()))

      for (let evIdx = 0; evIdx < events.length; evIdx++) {
        const ev = events[evIdx]!
        const isTriggerBadgeDuplicate =
          ev.type === 'TRIGGER_BADGE'
          && !ev.label.startsWith('Grew ')
          && (ev.label.includes('Base') || ev.label.includes('Mult') || ev.label.includes('Dmg') || ev.label === 'Echo!' || ev.label === 'Resonate!' || ev.label === 'Amplify!' || ev.label === '[Crowning!]')
        if (isTriggerBadgeDuplicate) continue

        if (ev.type === 'LINE_DETECTED') {
          inScoringSession = true
        } else if (
          ev.type === 'PIECE_PLACED'
          || ev.type === 'PIECE_DRAWN'
          || ev.type === 'PIECE_CLEARED'
          || ev.type === 'PIECE_SHATTERED'
          || ev.type === 'BOARD_WIPED'
          || ev.type === 'GAUGE_ADVANCED'
          || ev.type === 'TURN_CHANGED'
          || ev.type === 'ROUND_ENDED'
        ) {
          inScoringSession = false
        }

        const nextEv = events[evIdx + 1]
        const isSwapPair =
          ev.type === 'PIECE_MOVED' &&
          nextEv?.type === 'PIECE_MOVED' &&
          nextEv.from === ev.to &&
          nextEv.to === ev.from

        const stepUsesScoring =
          ev.type !== 'PIECE_MUTATED'
          && ev.type !== 'ENEMY_DAMAGED'
          && !isSwapPair
          && (
            inScoringSession
            || ev.type === 'SCORE_STEP'
            || ev.type === 'LINE_SCORED'
          )
        const stepRate = stepUsesScoring ? getScoringRate() : getAnimationRate()

        if (isSwapPair) {
          const evA = ev
          const evB = nextEv
          const capturedNextIdx = evIdx + 1
          tl.call(() => {
            if (isSkipping || runId !== playbackRunId) return
            nextEventIdxForSkip = Math.max(nextEventIdxForSkip, capturedNextIdx + 1)
            try {
              inScoringVisualContext = false
              activeEventSpeedRate.value = getAnimationRate()
              if (displayGrid.value) {
                const next = displayGrid.value.slice()
                const pieceA = activePieceLookup[evA.pieceUid] ?? next[evA.from] ?? null
                const pieceB = activePieceLookup[evB.pieceUid] ?? next[evB.from] ?? null
                if (pieceA) {
                  next[evA.to] = pieceA
                  activePieceLookup[pieceA.uid] = pieceA
                }
                if (pieceB) {
                  next[evB.to] = pieceB
                  activePieceLookup[pieceB.uid] = pieceB
                }
                displayGrid.value = next
              }
              slideMovesSeq.value = {
                moves: [
                  { from: evA.from, to: evA.to, pieceUid: evA.pieceUid },
                  { from: evB.from, to: evB.to, pieceUid: evB.pieceUid }
                ],
                seq: popSeqCounter++
              }
              pushLog(`${evA.reason}: ${evA.from} ⇄ ${evA.to}`, 'text-teal-300')
            } catch (err) {
              console.error('Playback swap error:', err)
            }
          }, cursorMs)
          cursorMs += scaleStep(520, false)
          evIdx++
          continue
        }

        if (needsJumpBeat(ev)) {
          // Beat 1: Triggerer Jumps
          const tone = 'tone' in ev ? ev.tone : (ev.type === 'COINS_CHANGED' ? 'coins' : ev.type === 'PLAYER_HEALED' ? 'hp' : 'count')
          const label = 'label' in ev ? ev.label : ''
          tl.call(() => {
            if (isSkipping || runId !== playbackRunId) return
            try {
              inScoringVisualContext = stepUsesScoring
              activeEventSpeedRate.value = stepRate
              const target = resolveTriggerTarget(ev)
              jumpTriggerer(target, label, tone)
            } catch (err) {
              console.error('Jump beat error:', ev.type, err)
            }
          }, cursorMs)
          cursorMs += scaleStep(jumpLeadMs, ev.type === 'PIECE_MUTATED' ? false : stepUsesScoring)
        }

        // Beat 2: Corresponding Change Occurs
        const capturedIdx = evIdx
        tl.call(() => {
          if (isSkipping || runId !== playbackRunId) return
          nextEventIdxForSkip = Math.max(nextEventIdxForSkip, capturedIdx + 1)
          try {
            inScoringVisualContext = stepUsesScoring
            activeEventSpeedRate.value = stepRate
            applyEventVisual(ev, false)
          } catch (err) {
            console.error('Playback event error:', ev.type, err)
          }
        }, cursorMs)

        if (ev.type === 'LINE_SCORED') {
          cursorMs += scaleStep(1000, stepUsesScoring)
        } else if (ev.type === 'SCORE_STEP') {
          cursorMs += scaleStep(ev.source === 'Gleichgewicht' ? 900 : scoreHoldMs, stepUsesScoring)
        } else if (ev.type === 'PIECE_MUTATED') {
          const nextEv = events[evIdx + 1]
          cursorMs += scaleStep(nextEv?.type === 'PIECE_MUTATED' ? 180 : 749, false)
        } else if (ev.type === 'GAUGE_MODIFIED' || ev.type === 'COINS_CHANGED' || ev.type === 'PIECE_MOVED') {
          cursorMs += scaleStep(520, stepUsesScoring)
        } else if (ev.type === 'TRIGGER_BADGE') {
          cursorMs += scaleStep(460, stepUsesScoring)
        } else if (ev.type === 'PLAYER_HEALED' || ev.type === 'AEGIS_GAINED' || ev.type === 'VOLATILE_GAINED' || ev.type === 'VOLATILE_FIZZLED') {
          cursorMs += scaleStep(460, stepUsesScoring)
        } else if (ev.type === 'BOARD_WIPED') {
          cursorMs += scaleStep(900, false)
        } else if (ev.type === 'ENEMY_ENRAGED') {
          cursorMs += scaleStep(760, false)
        } else if (ev.type === 'ENEMY_DAMAGED') {
          cursorMs += scaleStep(960, false)
        } else if (ev.type === 'COMBAT_STARTED') {
          cursorMs += scaleStep(100, false)
        } else if (ev.type === 'PIECE_PLACED') {
          cursorMs += scaleStep(360, false)
        } else if (ev.type === 'PIECE_DRAWN') {
          if (displayHand.value) {
            cursorMs += scaleStep(240, false)
          }
        } else if (ev.type === 'PIECE_CLEARED') {
          cursorMs += scaleStep(200, false)
        } else if (ev.type === 'PIECE_SHATTERED') {
          cursorMs += scaleStep(460, false)
        } else if (ev.type !== 'TURN_CHANGED' && ev.type !== 'GAUGE_ADVANCED') {
          cursorMs += scaleStep(360, stepUsesScoring)
        }

        if (ev.type === 'SCORE_LOG_COMMITTED') {
          inScoringSession = false
        }
      }

      // Hold slightly after last event (especially winning hits) before closing playback / showing summary
      tl.add({ _: 0 }, { _: 1, duration: scaleStep(240, false) }, cursorMs)
      currentTimeline = tl
    })
  }

  return {
    isPlaying,
    allowEarlyInput,
    displayGrid,
    displayHand,
    scoringSpeedRate,
    animationSpeedRate,
    activeEventSpeedRate,
    coinsPunchSpeedRate,
    displayPlayerGauge,
    displayEnemyGauge,
    displayEnemyStagger,
    displayTension,
    displayTensionMax,
    displayRageLevel,
    displayIsFrenzied,
    displayCoins,
    displayPlayerHp,
    displayAegis,
    displayVolatileCount,
    highlightedCells,
    boardShaking,
    floatingPopups,
    exitingPieces,
    combatLog,
    lastLineSummary,
    activePopTarget,
    displayedEnemyHp,
    enemyHpImpactSeq,
    playerGaugePunchSeq,
    enemyGaugePunchSeq,
    enemyEnragedBanner,
    coinsPunchSeq,
    hpPunchSeq,
    aegisPunchSeq,
    volatileTrayPunchSeq,
    wipeWaveSeq,
    placementPopCell,
    mutatedCellSeq,
    boardPieceModifySeq,
    transformedTileSeq,
    movedCellSeq,
    slideMovesSeq,
    mutatedHandPieceSeq,
    handPieceOverrides,
    heldSelectedHandUids,
    handPieceModifyBatch,
    shuffleOfFateSequence,
    isShopAnimating,
    handDiscardSeq,
    nextQueuePreview,
    lastScoreReceipt,
    scoreLogSessions,
    tally,
    enqueue,
    skipCurrentPlayback,
    clearCombatFeed,
    triggerTileTransform,
    triggerHandPieceTransform,
    triggerHandPieceModify,
    releaseHeldSelectedHandUid,
    clearHandPieceOverride,
    finishHandPieceModifyBatch,
    triggerShuffleOfFate,
    finishShuffleOfFate,
    triggerHandDiscard,
    pushLog,
    rollEnemyHpTo
  }
})
