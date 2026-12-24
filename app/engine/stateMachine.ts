import { initCombat } from './combatResolver'
import { DEFAULT_GAME_CONFIG, getEffectiveConfig, type GameConfig } from './config'
import { createEmptyBeacons, createStarterBag } from './effects'
import { bossRuleRegistry, getCharmDef } from './factories'
import { pickRandom, shuffleInPlace } from './rng'
import { generateShop } from './shopGenerator'
import type { AppPhase, EngineActionResult, RunState } from './types'

export const ALLOWED_PHASE_TRANSITIONS: Readonly<Record<AppPhase, readonly AppPhase[]>> = {
  TITLE: ['ROUND_PREP'],
  ROUND_PREP: ['COMBAT'],
  COMBAT: ['ROUND_CLEAR', 'RUN_DEFEAT'],
  ROUND_CLEAR: ['SHOP', 'RUN_VICTORY'],
  SHOP: ['PACK_OPEN', 'ROUND_PREP'],
  PACK_OPEN: ['SHOP'],
  RUN_VICTORY: ['SHOP', 'TITLE'],
  RUN_DEFEAT: ['ROUND_PREP', 'TITLE']
} as const

export function isBossRound(round: number, config: GameConfig): boolean {
  return round > 0 && round % config.bossCadence === 0
}

export function isMajorBossRound(round: number): boolean {
  return round > 0 && round % 12 === 0
}

export function isStableCheckpointPhase(run: RunState): boolean {
  if (
    run.phase === 'ROUND_PREP'
    || run.phase === 'SHOP'
    || run.phase === 'RUN_VICTORY'
    || run.phase === 'RUN_DEFEAT'
  ) {
    return true
  }
  if (run.phase === 'ROUND_CLEAR' && run.lastRoundClear?.isBossRound) {
    return true
  }
  if (run.phase === 'COMBAT' && run.combat?.subPhase === 'PLAYER_INPUT') {
    return true
  }
  return false
}

function getPreviousScheduledBossInPool(
  run: RunState,
  round: number,
  bossClass: 'minor' | 'major'
): string | null {
  const prevRounds = Object.keys(run.bossSchedule)
    .map(Number)
    .filter(r => r < round && (bossClass === 'major' ? isMajorBossRound(r) : !isMajorBossRound(r)))
    .sort((a, b) => b - a)
  const latest = prevRounds[0]
  return latest !== undefined ? (run.bossSchedule[latest] ?? null) : null
}

function rollBossForClass(run: RunState, round: number, bossClass: 'minor' | 'major'): string {
  const all = Array.from(bossRuleRegistry.values()).filter(b => b.bossClass === bossClass)
  if (all.length === 0) return bossClass === 'major' ? 'fracture' : 'gatekeeper'

  if (round <= 24) {
    // No-repeat within the same 24-round run.
    const usedInRun = new Set(
      Object.entries(run.bossSchedule)
        .filter(([r]) => Number(r) <= 24)
        .map(([, id]) => id)
    )
    const fresh = all.filter(b => !usedInRun.has(b.id))
    const picked = pickRandom(fresh.length > 0 ? fresh : all, run.rngState)
    return picked?.id ?? all[0]!.id
  }

  // Endless Mode (R25+): prevent back-to-back repeats within the same pool.
  const prevId = getPreviousScheduledBossInPool(run, round, bossClass)
  const fresh = prevId ? all.filter(b => b.id !== prevId) : all
  const picked = pickRandom(fresh.length > 0 ? fresh : all, run.rngState)
  return picked?.id ?? all[0]!.id
}

export function getNextBossRoundFrom(round: number, config: GameConfig): number {
  if (round <= 0) return config.bossCadence
  return Math.ceil(round / config.bossCadence) * config.bossCadence
}

export function ensureBossScheduleForRound(run: RunState, round: number): void {
  const config = getEffectiveConfig(run.difficultyTier)
  const nextBoss = getNextBossRoundFrom(round, config)
  if (!run.bossSchedule[nextBoss]) {
    const bossClass: 'minor' | 'major' = isMajorBossRound(nextBoss) ? 'major' : 'minor'
    run.bossSchedule[nextBoss] = rollBossForClass(run, nextBoss, bossClass)
  }
}

export function createNewRun(seed: number, difficultyTier = 0): RunState {
  const clampedTier = Math.max(0, Math.min(12, Math.floor(difficultyTier)))
  const config = getEffectiveConfig(clampedTier, DEFAULT_GAME_CONFIG)
  const run: RunState = {
    version: 1,
    seed,
    rngState: { s: seed >>> 0 },
    uidCounter: 0,
    phase: 'ROUND_PREP',
    round: 1,
    isEndless: false,
    difficultyTier: clampedTier,
    playerHp: config.playerStartMaxHp,
    playerMaxHp: config.playerStartMaxHp,
    coins: config.economy.startingCoins,
    permanentBag: [],
    volatileTray: [],
    tiles: Array.from({ length: 9 }, () => null),
    beacons: createEmptyBeacons(),
    charms: [],
    tricks: [],
    bossSchedule: {},
    chaoticGridKeyMap: [],
    momentumBank: 0,
    bankedFreeRerolls: 0,
    wholesaleDiscounts: 0,
    wholesaleBonusSlots: 0,
    bestSingleHit: 0,
    totalDamageDealt: 0,
    totalLinesScored: 0,
    totalTurns: 0,
    biggestFork: 0,
    mostCoinsHeld: config.economy.startingCoins,
    forksTriggered: 0,
    wipesSurvived: 0,
    piecesPlaced: 0,
    volatilesConsumed: 0,
    tricksPlayed: 0,
    coinsSpent: 0,
    solarDialLineId: null,
    solarDialTurns: 0,
    victoryRecorded: false,
    combat: null,
    shop: null,
    lastRoundClear: null
  }

  run.permanentBag = createStarterBag(run, config)
  run.chaoticGridKeyMap = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], run.rngState)
  ensureBossScheduleForRound(run, 1)
  return run
}

export function beginRoundCombat(run: RunState): EngineActionResult {
  if (run.phase !== 'ROUND_PREP') {
    return { ok: false, error: 'Can only start combat from ROUND_PREP', events: [] }
  }
  return initCombat(run)
}

export function completeRoundClear(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'ROUND_CLEAR') {
    return { ok: false, error: 'Not in ROUND_CLEAR' }
  }
  const config = getEffectiveConfig(run.difficultyTier)
  const summary = run.lastRoundClear
  const bossFlag = summary?.isBossRound ?? isBossRound(run.round, config)
  const messages: string[] = []

  // V5 Rule 6B: Rental Charm upkeep (-$2 per Rental Charm) runs BEFORE Interest and Round/Boss Payouts.
  // No $0 floor — balance may drop negative before incoming payouts are added.
  const rentalCount = run.charms.filter(c => c.charmTag === 'rental').length
  const rentalUpkeep = rentalCount * config.economy.rentalUpkeepPerRound
  if (rentalUpkeep > 0) {
    run.coins -= rentalUpkeep
    messages.push(`Rental upkeep: -$${rentalUpkeep} (${rentalCount} Charm${rentalCount > 1 ? 's' : ''})`)
  }

  if (summary) {
    summary.rentalUpkeep = rentalUpkeep
    // Recalculate Interest after Rental upkeep so the payout order is exact.
    let interestStep = config.economy.interestStep
    for (const charm of run.charms) {
      const override = getCharmDef(charm.defId)?.interestStepOverride
      if (typeof override === 'number' && override > 0) {
        interestStep = Math.min(interestStep, override)
      }
    }
    const postUpkeepInterest = Math.min(
      config.economy.interestCap,
      Math.floor(Math.max(0, run.coins) / interestStep)
    )
    summary.interestReward = postUpkeepInterest
    summary.totalReward = summary.baseReward + summary.interestReward + (summary.sessionBonusReward ?? 0) + summary.bonusReward + (summary.staticCoinReward ?? 0)
    run.coins += summary.totalReward
    run.mostCoinsHeld = Math.max(run.mostCoinsHeld, run.coins)
  }

  // Fire onRoundEnd hooks (e.g., Abyssal Kiln, Brass Piggybank, Ice Cube)
  // Snapshot array so decaying Charms can safely remove themselves mid-iteration.
  for (const charm of [...run.charms]) {
    getCharmDef(charm.defId)?.onRoundEnd?.({
      run,
      config,
      rngState: run.rngState,
      item: charm,
      isBossRound: bossFlag,
      messages
    })
  }

  if (summary) {
    summary.endOfRoundMessages = messages
  }

  const guaranteedRare = Boolean(run.combat?.guaranteedRareShopSlot)
  run.combat = null

  // Re-check playerHp <= 0 after end-of-round hooks
  if (run.playerHp <= 0) {
    run.playerHp = 0
    run.phase = 'RUN_DEFEAT'
    return { ok: true }
  }

  if (!run.isEndless && run.round >= config.totalRounds) {
    run.phase = 'RUN_VICTORY'
    return { ok: true }
  }

  run.phase = 'SHOP'
  generateShop(run, guaranteedRare)
  return { ok: true }
}

export function exitShopToNextRound(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP') {
    return { ok: false, error: 'Not in SHOP' }
  }
  if (run.shop?.openPack) {
    return { ok: false, error: 'Finish open pack first' }
  }
  if (run.shop?.pendingTileDefId) {
    return { ok: false, error: 'Install your pending Tile first' }
  }
  if (run.shop?.pendingBeaconDefId) {
    return { ok: false, error: 'Install your pending Beacon first' }
  }
  const config = getEffectiveConfig(run.difficultyTier)
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopExit?.({ run, config, rngState: run.rngState, item: charm })
  }
  run.shop = null
  run.round += 1
  ensureBossScheduleForRound(run, run.round)
  run.phase = 'ROUND_PREP'
  return { ok: true }
}

export function startEndlessFromVictory(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'RUN_VICTORY') {
    return { ok: false, error: 'Not in RUN_VICTORY' }
  }
  run.isEndless = true
  run.phase = 'SHOP'
  generateShop(run, false)
  return { ok: true }
}
