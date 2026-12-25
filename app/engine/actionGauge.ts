import type { GameConfig } from './config'
import { getBeaconLevel, getEffectiveBeaconLevel, getEffectiveBossRuleId, hasActiveCharm, isCharmActive } from './effects'
import { getBeaconDef, getCharmDef } from './factories'
import { resolveCopySnapshots } from './scoringPipeline'
import {
  LINE_ORDER,
  type ActionActor,
  type CellIndex,
  type CombatState,
  type GameEvent,
  type RunState
} from './types'

export interface GaugeStepResult {
  actor: ActionActor
  dt: number
  filledPlayerGauge: number
  filledEnemyGauge: number
  nextPlayerGauge: number
  nextEnemyGauge: number
  nextPlayerSpeedSurgeRemaining: number
}

export function getEffectiveSpeeds(state: CombatState, globalSlowCap = 0.8): { playerSpeed: number; enemySpeed: number; enemySlowPct: number } {
  let playerSpeed = state.playerBaseSpeed + (state.playerBonusSpeedThisRound ?? 0)
  let enemySpeed = state.enemyBaseSpeed
  const isJammer = getEffectiveBossRuleId(state) === 'jammer'

  for (const lineId of LINE_ORDER) {
    const beacon = state.beacons[lineId]
    if (!beacon) continue
    const def = getBeaconDef(beacon.defId)
    if (!def?.getSpeedModifiers) continue
    const effLevel = getEffectiveBeaconLevel(beacon, def, false, hasActiveCharm(state, 'astrolabe') ? 1 : 0)
    const mods = def.getSpeedModifiers(state, lineId, beacon, effLevel)
    if (mods?.playerSpeed) playerSpeed += mods.playerSpeed
    if (mods?.enemySpeed && (!isJammer || mods.enemySpeed > 0)) enemySpeed += mods.enemySpeed
  }

  const snapshots = resolveCopySnapshots(state)
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!
    if (!isCharmActive(state, charm.uid)) continue
    const mods = getCharmDef(charm.defId)?.getSpeedModifiers?.(state, charm)
    if (mods?.playerSpeed) playerSpeed += mods.playerSpeed
    if (mods?.enemySpeed && (!isJammer || mods.enemySpeed > 0)) enemySpeed += mods.enemySpeed
    const copied = snapshots.charmCopies.get(i)
    if (copied) {
      const cMods = getCharmDef(copied.defId)?.getSpeedModifiers?.(state, copied)
      if (cMods?.playerSpeed) playerSpeed += cMods.playerSpeed
      if (cMods?.enemySpeed && (!isJammer || cMods.enemySpeed > 0)) enemySpeed += cMods.enemySpeed
    }
  }

  let enemySlowPct = 0
  if (!isJammer) {
    const baseEnemyBeforeSlow = Math.max(1, enemySpeed)
    let flatPenaltyPct = 0
    if (state.enemySpeedPenaltyTurns > 0) {
      flatPenaltyPct = 10 / baseEnemyBeforeSlow
    }
    const slowMotionPct = state.enemySlowActionsRemaining > 0 ? 0.5 : 0
    const chillPct = state.enemyChillStacks > 0 ? state.enemyChillStacks * 0.1 : 0
    const pctSlow = state.enemySlowPctUntilNextMove ?? 0
    const spikeSlowPct = state.spikeTileSlowActive ? 0.15 : 0
    enemySlowPct = Math.min(globalSlowCap, flatPenaltyPct + slowMotionPct + chillPct + pctSlow + spikeSlowPct)
    enemySpeed = Math.max(1, Math.round(baseEnemyBeforeSlow * (1 - enemySlowPct)))
  }

  if (state.chronophageStacks > 0) {
    enemySpeed = Math.round(enemySpeed * (1 + 0.15 * state.chronophageStacks))
  }

  return {
    playerSpeed: Math.max(10, playerSpeed),
    enemySpeed: Math.max(1, enemySpeed),
    enemySlowPct
  }
}

/**
 * Pure ATB-style Action Gauge advancement with 5× Player Speed Surge overflow.
 * Tie-break: if both reach `goal` simultaneously, Player acts first.
 */
export function advanceToNextActor(
  playerGauge: number,
  enemyGauge: number,
  playerSpeed: number,
  enemySpeed: number,
  goal = 100,
  playerSpeedSurgeRemaining = 0,
  surgeMult = 5
): GaugeStepResult {
  const safePSpeed = Math.max(1, playerSpeed)
  const safeESpeed = Math.max(1, enemySpeed)
  let pG = playerGauge
  let eG = enemyGauge
  let surge = Math.max(0, playerSpeedSurgeRemaining)
  let totalDt = 0

  if (surge > 0) {
    const surgeSpeed = safePSpeed * surgeMult
    const dtSurgeEnd = surge / surgeSpeed
    const dtPSurge = Math.max(0, (goal - pG) / surgeSpeed)
    const dtESurge = Math.max(0, (goal - eG) / safeESpeed)
    const dtStep = Math.min(dtSurgeEnd, dtPSurge, dtESurge)

    pG = Math.min(goal, pG + surgeSpeed * dtStep)
    eG = Math.min(goal, eG + safeESpeed * dtStep)
    surge = Math.max(0, surge - surgeSpeed * dtStep)
    totalDt += dtStep

    if (pG >= goal - 1e-9) {
      return {
        actor: 'player',
        dt: totalDt,
        filledPlayerGauge: pG,
        filledEnemyGauge: eG,
        nextPlayerGauge: 0,
        nextEnemyGauge: Number(eG.toFixed(4)),
        nextPlayerSpeedSurgeRemaining: Number(surge.toFixed(4))
      }
    }
    if (eG >= goal - 1e-9) {
      return {
        actor: 'enemy',
        dt: totalDt,
        filledPlayerGauge: pG,
        filledEnemyGauge: eG,
        nextPlayerGauge: Number(pG.toFixed(4)),
        nextEnemyGauge: 0,
        nextPlayerSpeedSurgeRemaining: Number(surge.toFixed(4))
      }
    }
  }

  const dtP = Math.max(0, (goal - pG) / safePSpeed)
  const dtE = Math.max(0, (goal - eG) / safeESpeed)
  const dt = Math.min(dtP, dtE)

  const filledP = Math.min(goal, pG + safePSpeed * dt)
  const filledE = Math.min(goal, eG + safeESpeed * dt)
  totalDt += dt

  if (filledP >= goal - 1e-9) {
    return {
      actor: 'player',
      dt: totalDt,
      filledPlayerGauge: filledP,
      filledEnemyGauge: filledE,
      nextPlayerGauge: 0,
      nextEnemyGauge: Number(filledE.toFixed(4)),
      nextPlayerSpeedSurgeRemaining: 0
    }
  }

  return {
    actor: 'enemy',
    dt: totalDt,
    filledPlayerGauge: filledP,
    filledEnemyGauge: filledE,
    nextPlayerGauge: Number(filledP.toFixed(4)),
    nextEnemyGauge: 0,
    nextPlayerSpeedSurgeRemaining: 0
  }
}

/**
 * Read-only simulation predicting the next `count` actors (default 3).
 * Includes the currently active actor first when in PLAYER_INPUT or AI_THINKING.
 */
export function predictNextActors(
  state: CombatState,
  count = 3,
  goal = 100
): ActionActor[] {
  const { playerSpeed, enemySpeed } = getEffectiveSpeeds(state)
  const queue: ActionActor[] = []
  let pG = state.playerGauge
  let eG = state.enemyGauge
  let surge = state.playerSpeedSurgeRemaining ?? 0

  if (state.subPhase === 'PLAYER_INPUT') {
    queue.push('player')
  } else if (state.subPhase === 'AI_THINKING') {
    queue.push('enemy')
  }

  for (let i = 0; i < (state.queuedPlayerTurns ?? 0) && queue.length < count; i++) {
    queue.push('player')
  }

  let pendingSkips = state.misdirectionStacks ?? 0
  while (queue.length < count) {
    const step = advanceToNextActor(pG, eG, playerSpeed, enemySpeed, goal, surge)
    pG = step.nextPlayerGauge
    eG = step.nextEnemyGauge
    surge = step.nextPlayerSpeedSurgeRemaining
    if (step.actor === 'enemy' && pendingSkips > 0) {
      pendingSkips -= 1
      continue
    }
    queue.push(step.actor)
  }

  return queue
}

export function advancePlayerGauge(
  state: CombatState,
  amount: number,
  config: GameConfig,
  events: GameEvent[],
  source: string,
  opts: { cell?: CellIndex; fromLineScore?: boolean; run?: RunState } = {}
): number {
  const hasTachyon = hasActiveCharm(state, 'tachyon')
  let allowed = Math.max(0, amount)
  if (getEffectiveBossRuleId(state) === 'jammer') {
    allowed *= 0.5
  }
  if (hasTachyon) {
    allowed *= 2
  }
  if (opts.fromLineScore) {
    const cap = hasTachyon ? config.maxGaugeAdvancePerScore * 2 : config.maxGaugeAdvancePerScore
    const remaining = Math.max(0, cap - state.gaugeAdvanceUsedThisScore)
    allowed = Math.min(allowed, remaining)
    state.gaugeAdvanceUsedThisScore += allowed
  }
  if (allowed <= 0) return 0

  // Notify Jetstream Dial / advance listeners (each advance event counts as 1 trigger regardless of %).
  if (opts.run) {
    const hookCtx = { run: opts.run, state, config, rngState: opts.run.rngState, events }
    for (const charm of state.charms) {
      if (!isCharmActive(state, charm.uid)) continue
      getCharmDef(charm.defId)?.onActionAdvance?.(hookCtx, charm)
    }
  }

  const goal = config.actionGaugeGoal
  const maxInstantTurns = hasTachyon ? 2 : 1
  const maxExtraTurns = hasTachyon ? config.maxExtraTurnsPerAdvance * 2 : config.maxExtraTurnsPerAdvance
  const totalWithAdvance = state.playerGauge + allowed

  if (totalWithAdvance < goal) {
    state.playerGauge = totalWithAdvance
  } else {
    // Crossing >= 100%:
    let remainingAfterFirst = totalWithAdvance
    let grantedInstant = false
    while (
      remainingAfterFirst >= goal
      && state.instantAdvancesUsedThisSession < maxInstantTurns
      && state.extraTurnsFromAdvanceThisSession < maxExtraTurns
    ) {
      state.instantAdvancesUsedThisSession += 1
      state.queuedPlayerTurns += 1
      state.extraTurnsFromAdvanceThisSession += 1
      remainingAfterFirst -= goal
      state.playerGauge = 0
      grantedInstant = true
    }
    if (!grantedInstant) {
      // Already used instant turn(s) this session: leave gauge at goal boundary and put excess into surge.
      remainingAfterFirst -= state.playerGauge
    }

    // Any remaining advance beyond instant turn(s) enters the 5× Player Speed surge buffer.
    // Cap surge so total extra turns from advances in this session <= maxExtraTurns.
    const remainingTurnsAllowed = Math.max(0, maxExtraTurns - state.extraTurnsFromAdvanceThisSession)
    if (remainingTurnsAllowed > 0 && remainingAfterFirst > 0) {
      const maxSurge = remainingTurnsAllowed * goal - state.playerGauge
      const nextSurge = Math.min(
        Math.max(0, maxSurge),
        (state.playerSpeedSurgeRemaining ?? 0) + remainingAfterFirst
      )
      state.playerSpeedSurgeRemaining = Number(nextSurge.toFixed(2))
    } else if (remainingTurnsAllowed <= 0) {
      // Keep gauge just under goal if no more extra turns are permitted.
      state.playerGauge = Math.min(goal - 0.01, state.playerGauge)
    }
  }

  const applied = Number(allowed.toFixed(2))
  events.push({
    type: 'GAUGE_MODIFIED',
    target: 'player',
    delta: applied,
    value: Number(state.playerGauge.toFixed(2)),
    source,
    cell: opts.cell
  })
  return applied
}

export function addEnemySpeedSlowPct(
  state: CombatState,
  pct: number,
  events: GameEvent[],
  source: string,
  cell?: CellIndex
): number {
  if (getEffectiveBossRuleId(state) === 'jammer') {
    events.push({ type: 'BOSS_EVENT', bossRule: 'jammer', message: `${source} blocked (Immune to slow)`, cell })
    return 0
  }
  const add = Math.max(0, pct)
  if (add <= 0) return 0
  state.enemySlowPctUntilNextMove = Number(Math.min(0.8, (state.enemySlowPctUntilNextMove ?? 0) + add).toFixed(4))
  const totalPct = Math.round(state.enemySlowPctUntilNextMove * 100)
  events.push({
    type: 'TRIGGER_BADGE',
    source,
    label: `Slow -${totalPct}%`,
    cell,
    tone: 'dmg'
  })
  return add
}

export function delayEnemyGauge(
  state: CombatState,
  amount: number,
  events: GameEvent[],
  source: string,
  cell?: CellIndex
): number {
  if (getEffectiveBossRuleId(state) === 'jammer') {
    events.push({ type: 'BOSS_EVENT', bossRule: 'jammer', message: `${source} blocked (Immune to delay)`, cell })
    return 0
  }
  const raw = Math.abs(amount)
  if (raw <= 0) return 0
  const before = state.enemyGauge
  state.enemyGauge = Math.max(0, state.enemyGauge - raw)
  const applied = Number((state.enemyGauge - before).toFixed(2))
  events.push({
    type: 'GAUGE_MODIFIED',
    target: 'enemy',
    delta: applied,
    value: Number(state.enemyGauge.toFixed(2)),
    source,
    cell
  })
  return applied
}

// Re-export helper so callers inspecting Beacon level in gauge tooltips have it handy.
export { getBeaconLevel }
