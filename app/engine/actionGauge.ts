import type { GameConfig } from './config'
import { getEffectiveBossRuleId, isCharmActive } from './effects'
import { getBeaconDef, getCharmDef } from './factories'
import {
  LINE_ORDER,
  type ActionActor,
  type CellIndex,
  type CombatState,
  type GameEvent
} from './types'

export interface GaugeStepResult {
  actor: ActionActor
  dt: number
  filledPlayerGauge: number
  filledEnemyGauge: number
  nextPlayerGauge: number
  nextEnemyGauge: number
}

export function getEffectiveSpeeds(state: CombatState): { playerSpeed: number; enemySpeed: number } {
  let playerSpeed = state.playerBaseSpeed
  let enemySpeed = state.enemyBaseSpeed
  const isJammer = getEffectiveBossRuleId(state) === 'jammer'

  for (const lineId of LINE_ORDER) {
    const beacon = state.beacons[lineId]
    if (!beacon) continue
    const mods = getBeaconDef(beacon.defId)?.getSpeedModifiers?.(state, lineId, beacon)
    if (mods?.playerSpeed) playerSpeed += mods.playerSpeed
    if (mods?.enemySpeed && (!isJammer || mods.enemySpeed > 0)) enemySpeed += mods.enemySpeed
  }

  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    const mods = getCharmDef(charm.defId)?.getSpeedModifiers?.(state, charm)
    if (mods?.playerSpeed) playerSpeed += mods.playerSpeed
    if (mods?.enemySpeed && (!isJammer || mods.enemySpeed > 0)) enemySpeed += mods.enemySpeed
  }

  if (!isJammer) {
    if (state.enemySpeedPenaltyTurns > 0) {
      enemySpeed -= 10
    }
    if (state.enemySlowActionsRemaining > 0) {
      enemySpeed = Math.floor(enemySpeed * 0.5)
    }
    if (state.enemyChillStacks > 0) {
      const slowPct = Math.min(0.8, state.enemyChillStacks * 0.1)
      enemySpeed = Math.max(1, Math.round(enemySpeed * (1 - slowPct)))
    }
  }

  if (state.chronophageStacks > 0) {
    enemySpeed = Math.round(enemySpeed * (1 + 0.15 * state.chronophageStacks))
  }

  return {
    playerSpeed: Math.max(10, playerSpeed),
    enemySpeed: Math.max(1, enemySpeed)
  }
}

/**
 * Pure ATB-style Action Gauge advancement.
 * Tie-break: if both reach `goal` simultaneously, Player acts first.
 */
export function advanceToNextActor(
  playerGauge: number,
  enemyGauge: number,
  playerSpeed: number,
  enemySpeed: number,
  goal = 100
): GaugeStepResult {
  const safePSpeed = Math.max(1, playerSpeed)
  const safeESpeed = Math.max(1, enemySpeed)

  const dtP = Math.max(0, (goal - playerGauge) / safePSpeed)
  const dtE = Math.max(0, (goal - enemyGauge) / safeESpeed)
  const dt = Math.min(dtP, dtE)

  const filledP = Math.min(goal, playerGauge + safePSpeed * dt)
  const filledE = Math.min(goal, enemyGauge + safeESpeed * dt)

  if (filledP >= goal - 1e-9) {
    return {
      actor: 'player',
      dt,
      filledPlayerGauge: filledP,
      filledEnemyGauge: filledE,
      nextPlayerGauge: 0,
      nextEnemyGauge: Number(filledE.toFixed(4))
    }
  }

  return {
    actor: 'enemy',
    dt,
    filledPlayerGauge: filledP,
    filledEnemyGauge: filledE,
    nextPlayerGauge: Number(filledP.toFixed(4)),
    nextEnemyGauge: 0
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

  if (state.subPhase === 'PLAYER_INPUT') {
    queue.push('player')
  } else if (state.subPhase === 'AI_THINKING') {
    queue.push('enemy')
  }

  for (let i = 0; i < (state.queuedPlayerTurns ?? 0) && queue.length < count; i++) {
    queue.push('player')
  }

  while (queue.length < count) {
    const step = advanceToNextActor(pG, eG, playerSpeed, enemySpeed, goal)
    queue.push(step.actor)
    pG = step.nextPlayerGauge
    eG = step.nextEnemyGauge
  }

  return queue
}

export function advancePlayerGauge(
  state: CombatState,
  amount: number,
  config: GameConfig,
  events: GameEvent[],
  source: string,
  opts: { cell?: CellIndex; fromLineScore?: boolean } = {}
): number {
  let allowed = Math.max(0, amount)
  if (opts.fromLineScore) {
    const remaining = Math.max(0, config.maxGaugeAdvancePerScore - state.gaugeAdvanceUsedThisScore)
    allowed = Math.min(allowed, remaining)
    state.gaugeAdvanceUsedThisScore += allowed
  }
  if (allowed <= 0) return 0

  state.playerGauge += allowed
  while (state.playerGauge >= config.actionGaugeGoal) {
    state.playerGauge -= config.actionGaugeGoal
    state.queuedPlayerTurns += 1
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

export function delayEnemyGauge(
  state: CombatState,
  amount: number,
  events: GameEvent[],
  source: string,
  cell?: CellIndex
): number {
  if (state.bossRule === 'jammer') {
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
