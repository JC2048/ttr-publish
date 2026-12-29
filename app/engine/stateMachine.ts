import { createInitialFormations } from '../data/formations'
import { MOSAIC_TILE_POOL, getSetDef } from '../data/sets'
import { finalizeCombatStart, initCombat, type InitCombatOptions } from './combatResolver'
import { getEffectiveConfig, type GameConfig } from './config'
import { buildTileRuntimeForCell, createEmptyBeacons, createStarterBag, createUid, createVolatilePiece } from './effects'
import { bossRuleRegistry, getCharmDef, getTileDef, pieceUpgradeRegistry } from './factories'
import { pickRandom, shuffleInPlace } from './rng'
import { generateShop } from './shopGenerator'
import {
  CORNER_CELLS,
  EDGE_CELLS,
  type AppPhase,
  type CellIndex,
  type EngineActionResult,
  type RunState,
  type SetId,
  type VolatileId
} from './types'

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
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const nextBoss = getNextBossRoundFrom(round, config)
  if (!run.bossSchedule[nextBoss]) {
    const bossClass: 'minor' | 'major' = isMajorBossRound(nextBoss) ? 'major' : 'minor'
    run.bossSchedule[nextBoss] = rollBossForClass(run, nextBoss, bossClass)
  }
}

export function createNewRun(seed: number, difficultyTier = 0, setId: SetId = 'standard'): RunState {
  const clampedTier = Math.max(0, Math.min(12, Math.floor(difficultyTier)))
  const setDef = getSetDef(setId)
  const config = getEffectiveConfig(clampedTier, setId)
  const run: RunState = {
    version: 1,
    setId,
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
    tookHpDamageThisRun: false,
    maxCharmsHeldThisRun: setDef.startingCharms?.length ?? 0,
    tilesInstalledThisRun: Boolean(setId === 'mosaic' || (setDef.startingTiles && setDef.startingTiles.length > 0)),
    enemyPiecesDestroyedUnscoredThisRun: 0,
    piecesDestroyedOrVanishedThisRun: 0,
    engravingImbuesThisRun: 0,
    scoredStandardLinesThisRun: [],
    friendlyRollsPassedThisRun: 0,
    forgeSpeedBonus: 0,
    forgeSpeedPurchases: 0,
    bloodTemperStacks: 0,
    formations: createInitialFormations(),
    combat: null,
    shop: null,
    lastRoundClear: null
  }

  run.permanentBag = createStarterBag(run, config, setDef)

  // Starting Tiles
  if (setId === 'mosaic') {
    const chosenCorner = pickRandom(CORNER_CELLS, run.rngState) ?? 0
    const chosenEdge = pickRandom(EDGE_CELLS, run.rngState) ?? 1
    const cells: CellIndex[] = [4, chosenCorner, chosenEdge]
    const poolShuffled = shuffleInPlace([...MOSAIC_TILE_POOL], run.rngState)
    const tileIds = shuffleInPlace(['quarry_tile', poolShuffled[0]!, poolShuffled[1]!], run.rngState)
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i]!
      const tid = tileIds[i]!
      const def = getTileDef(tid)
      run.tiles[cell] = {
        uid: createUid(run, 'tile'),
        defId: tid,
        runtime: def ? buildTileRuntimeForCell(def, cell, run.rngState) : {}
      }
    }
  } else if (setDef.startingTiles && setDef.startingTiles.length > 0) {
    const poolShuffled = shuffleInPlace([...MOSAIC_TILE_POOL], run.rngState)
    let poolIdx = 0
    for (const entry of setDef.startingTiles) {
      const cell: CellIndex = entry.cell === 'random_corner'
        ? (pickRandom(CORNER_CELLS, run.rngState) ?? 0)
        : entry.cell === 'random_edge'
          ? (pickRandom(EDGE_CELLS, run.rngState) ?? 1)
          : entry.cell
      const tid = entry.tileId === 'mosaic_pool'
        ? poolShuffled[poolIdx++ % poolShuffled.length]!
        : entry.tileId
      const def = getTileDef(tid)
      run.tiles[cell] = {
        uid: createUid(run, 'tile'),
        defId: tid,
        runtime: def ? buildTileRuntimeForCell(def, cell, run.rngState) : {}
      }
    }
  }

  // Starting Charms (free)
  for (const charmId of setDef.startingCharms ?? []) {
    const def = getCharmDef(charmId)
    run.charms.push({
      uid: createUid(run, 'charm'),
      defId: charmId,
      paidCost: 0,
      runtime: def?.initRuntime ? def.initRuntime() : {}
    })
  }

  // Starting Volatiles
  const startingVolCount = setDef.startingVolatiles ?? 0
  if (startingVolCount > 0) {
    const volatileTraits = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'volatile')
    for (let i = 0; i < startingVolCount; i++) {
      const trait = pickRandom(volatileTraits, run.rngState)?.id as VolatileId | undefined
      run.volatileTray.push(createVolatilePiece(run, config, { volatileTrait: trait }))
    }
  }

  if (run.charms.length > (run.maxCharmsHeldThisRun ?? 0)) {
    run.maxCharmsHeldThisRun = run.charms.length
  }
  run.chaoticGridKeyMap = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], run.rngState)
  ensureBossScheduleForRound(run, 1)
  return run
}

export function beginRoundCombat(run: RunState, opts?: InitCombatOptions): EngineActionResult {
  if (run.phase !== 'ROUND_PREP') {
    return { ok: false, error: 'Can only start combat from ROUND_PREP', events: [] }
  }
  return initCombat(run, opts)
}

export { finalizeCombatStart }

export function completeRoundClear(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'ROUND_CLEAR') {
    return { ok: false, error: 'Not in ROUND_CLEAR' }
  }
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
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
    const postUpkeepInterest = !config.economy.interestEnabled
      ? 0
      : Math.min(
          config.economy.interestCap,
          Math.floor(Math.max(0, run.coins) / interestStep)
        )
    summary.interestReward = postUpkeepInterest
    summary.totalReward = summary.baseReward + summary.interestReward + (summary.sessionBonusReward ?? 0) + summary.bonusReward + (summary.noDamageBonus ?? 0) + (summary.gildedChiselReward ?? 0)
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
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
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
