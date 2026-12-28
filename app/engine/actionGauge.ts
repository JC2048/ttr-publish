import type { GameConfig } from './config'
import { getBeaconLevel, getEffectiveBeaconLevel, getEffectiveBossRuleId, hasActiveCharm, isCharmActive } from './effects'
import { getBeaconDef, getBossRuleDef, getCharmDef } from './factories'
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
  nextEnemyStaggerRemaining: number
}

export function getEffectiveSpeeds(state: CombatState, globalSlowCap = 0.8): { playerSpeed: number; enemySpeed: number; enemySlowPct: number; brokenHourglassSpeedReduced: number } {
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

  const effectiveBossId = getEffectiveBossRuleId(state)
  const bossDef = getBossRuleDef(effectiveBossId)
  const pacemakerBonus = bossDef?.enemySpeedPctBonus ?? 0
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
    enemySpeed = Math.max(1, Math.round(baseEnemyBeforeSlow * Math.max(0.05, 1 + pacemakerBonus - enemySlowPct)))
  } else if (pacemakerBonus > 0) {
    enemySpeed = Math.max(1, Math.round(Math.max(1, enemySpeed) * (1 + pacemakerBonus)))
  }

  if (state.chronophageStacks > 0) {
    enemySpeed = Math.round(enemySpeed * (1 + 0.15 * state.chronophageStacks))
  }

  // Sandglass Pendant: multiplicative 0.9x Enemy Speed per active copy (respects Jammer immunity).
  if (!isJammer) {
    let sandglassCount = 0
    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!
      if (!isCharmActive(state, charm.uid)) continue
      if (charm.defId === 'sandglass_pendant') sandglassCount += 1
      const copied = snapshots.charmCopies.get(i)
      if (copied?.defId === 'sandglass_pendant') sandglassCount += 1
    }
    if (sandglassCount > 0) {
      enemySpeed = Math.max(1, Math.round(enemySpeed * Math.pow(0.9, sandglassCount)))
    }
  }

  // Broken Hourglass: subtract 10% of final Player Speed per active owned copy (Blueprint Prism does not double-penalize).
  const hourglassCount = state.charms.filter(
    c => c.defId === 'broken_hourglass' && isCharmActive(state, c.uid)
  ).length
  let brokenHourglassSpeedReduced = 0
  if (hourglassCount > 0) {
    const perCopyReduction = Math.round(Math.max(10, playerSpeed) * 0.1)
    brokenHourglassSpeedReduced = perCopyReduction * hourglassCount
    playerSpeed = Math.max(10, playerSpeed - brokenHourglassSpeedReduced)
  }

  return {
    playerSpeed: Math.max(10, playerSpeed),
    enemySpeed: Math.max(1, enemySpeed),
    enemySlowPct,
    brokenHourglassSpeedReduced
  }
}

/**
 * Pure ATB-style Action Gauge advancement with 2× Player Speed Surge overflow.
 * Tie-break: if both reach `goal` simultaneously, Player acts first.
 */
export function advanceToNextActor(
  playerGauge: number,
  enemyGauge: number,
  playerSpeed: number,
  enemySpeed: number,
  goal = 100,
  playerSpeedSurgeRemaining = 0,
  surgeMult = 2,
  enemyStaggerRemaining = 0
): GaugeStepResult {
  const safePSpeed = Math.max(1, playerSpeed)
  const safeESpeed = Math.max(1, enemySpeed)
  let pG = playerGauge
  let eG = enemyGauge
  let surge = Math.max(0, playerSpeedSurgeRemaining)
  let stagger = Math.max(0, enemyStaggerRemaining)
  let totalDt = 0

  for (let i = 0; i < 16; i++) {
    const pSpeed = surge > 1e-9 ? safePSpeed * surgeMult : safePSpeed
    const dtP = Math.max(0, (goal - pG) / pSpeed)
    const dtE = stagger > 1e-9 ? Infinity : Math.max(0, (goal - eG) / safeESpeed)
    const dtSurgeEnd = surge > 1e-9 ? surge / pSpeed : Infinity
    const dtStaggerEnd = stagger > 1e-9 ? stagger / safeESpeed : Infinity
    const dtStep = Math.min(dtP, dtE, dtSurgeEnd, dtStaggerEnd)

    pG = Math.min(goal, pG + pSpeed * dtStep)
    if (stagger > 1e-9) {
      stagger = Math.max(0, stagger - safeESpeed * dtStep)
      if (stagger < 1e-9) stagger = 0
    } else {
      eG = Math.min(goal, eG + safeESpeed * dtStep)
    }
    if (surge > 1e-9) {
      surge = Math.max(0, surge - pSpeed * dtStep)
      if (surge < 1e-9) surge = 0
    }
    totalDt += dtStep

    if (pG >= goal - 1e-9) {
      return {
        actor: 'player',
        dt: totalDt,
        filledPlayerGauge: pG,
        filledEnemyGauge: eG,
        nextPlayerGauge: 0,
        nextEnemyGauge: Number(eG.toFixed(4)),
        nextPlayerSpeedSurgeRemaining: Number(surge.toFixed(4)),
        nextEnemyStaggerRemaining: Number(stagger.toFixed(4))
      }
    }
    if (stagger <= 1e-9 && eG >= goal - 1e-9) {
      return {
        actor: 'enemy',
        dt: totalDt,
        filledPlayerGauge: pG,
        filledEnemyGauge: eG,
        nextPlayerGauge: Number(pG.toFixed(4)),
        nextEnemyGauge: 0,
        nextPlayerSpeedSurgeRemaining: Number(surge.toFixed(4)),
        nextEnemyStaggerRemaining: 0
      }
    }
  }

  return {
    actor: pG >= eG ? 'player' : 'enemy',
    dt: totalDt,
    filledPlayerGauge: pG,
    filledEnemyGauge: eG,
    nextPlayerGauge: pG >= eG ? 0 : Number(pG.toFixed(4)),
    nextEnemyGauge: pG >= eG ? Number(eG.toFixed(4)) : 0,
    nextPlayerSpeedSurgeRemaining: Number(surge.toFixed(4)),
    nextEnemyStaggerRemaining: Number(stagger.toFixed(4))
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
  let stagger = state.enemyStaggerRemaining ?? 0

  if (state.subPhase === 'PLAYER_INPUT') {
    queue.push('player')
  } else if (state.subPhase === 'AI_THINKING') {
    queue.push('enemy')
  }

  for (let i = 0; i < (state.queuedPlayerTurns ?? 0) && queue.length < count; i++) {
    queue.push('player')
  }
  for (let i = 0; i < (state.queuedEnemyTurns ?? 0) && queue.length < count; i++) {
    queue.push('enemy')
  }

  let pendingSkips = state.misdirectionStacks ?? 0
  while (queue.length < count) {
    if (pG >= goal) {
      pG = Number((pG - goal).toFixed(4))
      queue.push('player')
      continue
    }
    const step = advanceToNextActor(pG, eG, playerSpeed, enemySpeed, goal, surge, 2, stagger)
    pG = step.nextPlayerGauge
    eG = step.nextEnemyGauge
    surge = step.nextPlayerSpeedSurgeRemaining
    stagger = step.nextEnemyStaggerRemaining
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

  const bankCap = hasTachyon ? config.maxActionAdvanceBank * 2 : config.maxActionAdvanceBank
  const surgeCap = hasTachyon ? config.maxActionAdvanceSurge * 2 : config.maxActionAdvanceSurge
  const total = state.playerGauge + allowed
  const nextGauge = Math.min(bankCap, total)
  const overflow = Math.max(0, total - bankCap)
  state.playerGauge = Number(nextGauge.toFixed(2))
  if (overflow > 0) {
    state.playerSpeedSurgeRemaining = Number(
      Math.min(surgeCap, (state.playerSpeedSurgeRemaining ?? 0) + overflow).toFixed(2)
    )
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

export function staggerEnemyGauge(
  state: CombatState,
  amount: number,
  events: GameEvent[],
  source: string,
  cell?: CellIndex
): number {
  let allowed = Math.max(0, amount)
  if (getEffectiveBossRuleId(state) === 'jammer') {
    allowed *= 0.5
  }
  if (allowed <= 0) return 0
  const applied = Number(allowed.toFixed(2))
  state.enemyStaggerRemaining = Number(((state.enemyStaggerRemaining ?? 0) + applied).toFixed(2))
  events.push({
    type: 'GAUGE_MODIFIED',
    target: 'enemy',
    delta: -applied,
    value: Number(state.enemyGauge.toFixed(2)),
    source,
    cell
  })
  events.push({
    type: 'TRIGGER_BADGE',
    source,
    label: `Stagger ${Math.round(applied)}%`,
    cell,
    tone: 'dmg'
  })
  return applied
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
