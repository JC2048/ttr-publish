import { getSetDef } from '../data/sets'
import { formatLargeDamage, type SetId } from './types'

export interface EconomyConfig {
  startingCoins: number
  baseClearReward: number
  bossClearBonus: number
  fastRoundBaseBonus: number
  interestEnabled: boolean
  interestStep: number
  interestCap: number
  baseRerollCost: number
  rerollIncrement: number
  sellRatio: number
  minSellValue: number
  rentalUpkeepPerRound: number
}

export interface ShopTuningConfig {
  charmBeaconSlots: number
  beaconOfferChance: number
  trickSlots: number
  packSlotCount: number
  packOfferCount: number
  packPrices: {
    piece: number
    large_piece: number
    volatile: number
    large_volatile: number
    tile: number
    large_tile: number
    beacon: number
    charm: number
    rare_charm: number
    general_tricks: number
    big_tricks: number
    upgrade_tricks: number
  }
  itemRarityWeights: {
    common: number
    uncommon: number
    rare: number
  }
  rabbitsFootItemRarityWeights: {
    common: number
    uncommon: number
    rare: number
  }
  rareCharmPackItemRarityWeights: {
    common: number
    uncommon: number
    rare: number
  }
  rareCharmPackRabbitsFootWeights: {
    common: number
    uncommon: number
    rare: number
  }
}

export type HpCurveTier = 1 | 2 | 5 | 10

export interface GameConfig {
  handSize: number
  volatileTrayCap: number
  charmCap: number
  trickCap: number
  minBagFloor: number
  starterBagCount: number
  playerStartMaxHp: number
  enemyLineDamage: number
  bossLineDamage: number
  baseDiscardsPerRound: number
  bossCadence: number
  bossClearHeal: number
  hpCurveTier: HpCurveTier
  aegisAbsorb: number
  aegisCap: number
  aegisMaxStacks: number
  everlastingEnabled: boolean
  anchoringEnabled: boolean
  rentalEnabled: boolean
  fragileEnabled: boolean
  basePieceValue: number
  baseLineMult: number
  forkBonusStep: number
  retriggerHardCap: number
  fatigueWipeThreshold: number
  fatigueTurnThreshold: number
  defaultBossWipePct: number
  defaultWipeBasePlayerDmg: number
  debtLimit: number
  totalRounds: number
  playerBaseSpeed: number
  enemyBaseSpeed: number
  actionGaugeGoal: number
  maxGaugeAdvancePerScore: number
  baseChargeCap: number
  globalEnemySlowCap: number
  actionAdvanceSurgeMult: number
  maxActionAdvanceBank: number
  maxActionAdvanceSurge: number
  enemySpeedRoundStepInterval: number
  enemySpeedRoundStepBase: number
  enemySpeedRoundStepEndless: number
  maxExtraTurnsPerAdvance: number
  maxEnemyPiecesOnBoard: number | null
  minimaxFlags: MinimaxBehaviorFlags
  economy: EconomyConfig
  shop: ShopTuningConfig
}

export interface MinimaxBehaviorFlags {
  avoidDestroy: boolean
  avoidNegative: boolean
  preventPlayerGain: boolean
  rabbitsFoot: boolean
  deepConsider: boolean
}

export const ROUND_HP_TABLES: Readonly<Record<HpCurveTier, readonly number[]>> = {
  1:  [100, 130, 170, 220, 280, 350, 450, 600, 750, 950, 1200, 1600, 2000, 2500, 3200, 4000, 5000, 6200, 7800, 9500, 11500, 14000, 17000, 20000],
  2:  [100, 140, 190, 250, 330, 430, 570, 780, 1000, 1300, 1700, 2300, 3000, 3900, 5100, 6600, 8500, 11000, 14000, 18000, 22500, 28000, 34000, 40000],
  5:  [100, 150, 220, 300, 420, 580, 800, 1150, 1550, 2100, 2900, 4000, 5400, 7400, 10000, 13500, 18000, 24000, 32000, 42000, 54000, 68000, 84000, 100000],
  10: [100, 160, 250, 360, 520, 750, 1100, 1600, 2200, 3100, 4400, 6400, 9000, 12500, 17500, 24000, 33000, 45000, 61000, 82000, 108000, 138000, 170000, 200000]
} as const

export const BASE_ROUND_HP: readonly number[] = ROUND_HP_TABLES[1]

export const ROUND_AI_DEPTH: readonly number[] = [
  4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5
] as const

export const HP_CURVE_MULTIPLIERS: Readonly<Record<HpCurveTier, readonly number[]>> = {
  1:  ROUND_HP_TABLES[1].map((v, i) => Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2))),
  2:  ROUND_HP_TABLES[2].map((v, i) => Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2))),
  5:  ROUND_HP_TABLES[5].map((v, i) => Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2))),
  10: ROUND_HP_TABLES[10].map((v, i) => Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2)))
} as const

export const ENDLESS_CONFIG = {
  expStartRound: 25,
  expEndRound: 36,
  polyBase: 1.6,
  polyK: 0.75,
  polyExpStep: 0.2,
  sciNotationThreshold: 1e10
} as const

export function getEndlessEnemyHp(round: number, round24Hp: number): number {
  if (round <= ENDLESS_CONFIG.expEndRound) {
    return round24Hp * Math.pow(2, round - 24)
  }
  const anchor36 = round24Hp * Math.pow(2, 12)
  const c = round - ENDLESS_CONFIG.expEndRound
  const d = 1 + ENDLESS_CONFIG.polyExpStep * c
  const raw = anchor36 * Math.pow(ENDLESS_CONFIG.polyBase + Math.pow(ENDLESS_CONFIG.polyK * c, d), c)
  if (!Number.isFinite(raw)) return Infinity
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1)
  return Math.floor(Math.floor(raw) / mag) * mag
}

export function formatHp(hp: number): string {
  return formatLargeDamage(hp)
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  handSize: 4,
  volatileTrayCap: 3,
  charmCap: 5,
  trickCap: 2,
  minBagFloor: 8,
  starterBagCount: 12,
  playerStartMaxHp: 10,
  enemyLineDamage: 1,
  bossLineDamage: 1,
  baseDiscardsPerRound: 2,
  bossCadence: 4,
  bossClearHeal: 3,
  hpCurveTier: 1,
  aegisAbsorb: Infinity,
  aegisCap: 0,
  aegisMaxStacks: 2,
  everlastingEnabled: false,
  anchoringEnabled: false,
  rentalEnabled: false,
  fragileEnabled: false,
  basePieceValue: 15,
  baseLineMult: 3,
  forkBonusStep: 0.5,
  retriggerHardCap: 12,
  fatigueWipeThreshold: 4,
  fatigueTurnThreshold: 20,
  defaultBossWipePct: 0.1,
  defaultWipeBasePlayerDmg: 1,
  debtLimit: -15,
  totalRounds: 24,
  playerBaseSpeed: 100,
  enemyBaseSpeed: 50,
  actionGaugeGoal: 100,
  maxGaugeAdvancePerScore: 300,
  baseChargeCap: 4,
  globalEnemySlowCap: 0.8,
  actionAdvanceSurgeMult: 2,
  maxActionAdvanceBank: 100,
  maxActionAdvanceSurge: 300,
  enemySpeedRoundStepInterval: 6,
  enemySpeedRoundStepBase: 5,
  enemySpeedRoundStepEndless: 10,
  maxExtraTurnsPerAdvance: 2,
  maxEnemyPiecesOnBoard: null,
  minimaxFlags: {
    avoidDestroy: false,
    avoidNegative: false,
    preventPlayerGain: false,
    rabbitsFoot: false,
    deepConsider: false
  },
  economy: {
    startingCoins: 6,
    baseClearReward: 3,
    bossClearBonus: 3,
    fastRoundBaseBonus: 3,
    interestEnabled: true,
    interestStep: 5,
    interestCap: 5,
    baseRerollCost: 4,
    rerollIncrement: 1,
    sellRatio: 0.5,
    minSellValue: 1,
    rentalUpkeepPerRound: 2
  },
  // TODO: Provisional shop slot counts, pack prices, and rarity weights pending final balance pass.
  shop: {
    charmBeaconSlots: 3,
    beaconOfferChance: 0.6,
    trickSlots: 2,
    packSlotCount: 3,
    packOfferCount: 3,
    packPrices: {
      piece: 4,
      large_piece: 6,
      volatile: 5,
      large_volatile: 7,
      tile: 4,
      large_tile: 6,
      beacon: 5,
      charm: 6,
      rare_charm: 8,
      general_tricks: 3,
      big_tricks: 5,
      upgrade_tricks: 4
    },
    itemRarityWeights: {
      common: 4,
      uncommon: 3,
      rare: 2
    },
    rabbitsFootItemRarityWeights: {
      common: 5,
      uncommon: 4,
      rare: 3
    },
    rareCharmPackItemRarityWeights: {
      common: 2,
      uncommon: 3,
      rare: 4
    },
    rareCharmPackRabbitsFootWeights: {
      common: 2,
      uncommon: 3,
      rare: 5
    }
  }
}

export function getEffectiveConfig(
  difficultyTier = 0,
  baseOrSetId?: GameConfig | SetId,
  setIdOverride?: SetId
): GameConfig {
  const tier = Math.max(0, Math.min(12, Math.floor(difficultyTier)))
  const baseConfig = typeof baseOrSetId === 'string'
    ? DEFAULT_GAME_CONFIG
    : (baseOrSetId ?? DEFAULT_GAME_CONFIG)
  const resolvedSetId: SetId = typeof baseOrSetId === 'string'
    ? baseOrSetId
    : (setIdOverride ?? 'standard')
  const setDef = getSetDef(resolvedSetId)

  const base: GameConfig = {
    ...baseConfig,
    starterBagCount: setDef.starterBagCount,
    basePieceValue: setDef.basePieceValue,
    baseLineMult: setDef.baseLineMult,
    handSize: setDef.handSize ?? baseConfig.handSize,
    volatileTrayCap: setDef.volatileTrayCap ?? baseConfig.volatileTrayCap,
    trickCap: setDef.trickCap ?? baseConfig.trickCap,
    baseDiscardsPerRound: setDef.baseDiscardsPerRound ?? baseConfig.baseDiscardsPerRound,
    playerBaseSpeed: setDef.playerBaseSpeed ?? baseConfig.playerBaseSpeed,
    minimaxFlags: { ...baseConfig.minimaxFlags },
    economy: {
      ...baseConfig.economy,
      startingCoins: setDef.startingCoins,
      interestEnabled: setDef.interestEnabled,
      baseClearReward: setDef.baseClearReward ?? baseConfig.economy.baseClearReward,
      bossClearBonus: setDef.bossClearBonus ?? baseConfig.economy.bossClearBonus,
      fastRoundBaseBonus: setDef.fastRoundBaseBonus ?? baseConfig.economy.fastRoundBaseBonus
    },
    shop: {
      ...baseConfig.shop,
      packPrices: { ...baseConfig.shop.packPrices },
      itemRarityWeights: { ...baseConfig.shop.itemRarityWeights },
      rabbitsFootItemRarityWeights: { ...baseConfig.shop.rabbitsFootItemRarityWeights },
      rareCharmPackItemRarityWeights: { ...baseConfig.shop.rareCharmPackItemRarityWeights },
      rareCharmPackRabbitsFootWeights: { ...baseConfig.shop.rareCharmPackRabbitsFootWeights }
    }
  }

  const baseDiscardsPerRound = tier >= 1 ? Math.max(0, base.baseDiscardsPerRound - 1) : base.baseDiscardsPerRound
  const bossClearBonus = tier >= 1 ? Math.max(0, base.economy.bossClearBonus - 1) : base.economy.bossClearBonus
  const hpCurveTier: HpCurveTier = tier >= 10 ? 10 : tier >= 5 ? 5 : tier >= 2 ? 2 : 1
  const enemyBaseSpeed = tier >= 5
    ? 65
    : tier >= 2
      ? 60
      : base.enemyBaseSpeed
  const defaultWipeBasePlayerDmg = tier >= 3 ? 2 : base.defaultWipeBasePlayerDmg
  const playerStartMaxHp = tier >= 3 ? 8 : base.playerStartMaxHp
  const everlastingEnabled = tier >= 4
  const anchoringEnabled = tier >= 6
  const aegisAbsorb = tier >= 6 ? 1 : Infinity
  const aegisCap = tier >= 6 ? 1 : 0
  const bossClearHeal = tier >= 10 ? 2 : base.bossClearHeal
  const volatileTrayCap = tier >= 7 ? Math.max(1, base.volatileTrayCap - 1) : base.volatileTrayCap
  const handSize = tier >= 8 ? Math.max(1, base.handSize - 1) : base.handSize
  const defaultBossWipePct = tier >= 8 ? 0.06 : base.defaultBossWipePct
  const rentalEnabled = tier >= 9
  const fragileEnabled = tier >= 9
  const bossCadence = tier >= 11 ? 3 : base.bossCadence
  const enemyLineDamage = tier >= 12 ? 2 : base.enemyLineDamage
  const bossLineDamage = tier >= 12 ? 2 : base.bossLineDamage

  return {
    ...base,
    handSize,
    volatileTrayCap,
    playerStartMaxHp,
    baseDiscardsPerRound,
    bossCadence,
    bossClearHeal,
    enemyLineDamage,
    bossLineDamage,
    hpCurveTier,
    aegisAbsorb,
    aegisCap,
    aegisMaxStacks: base.aegisMaxStacks,
    everlastingEnabled,
    anchoringEnabled,
    rentalEnabled,
    fragileEnabled,
    defaultBossWipePct,
    defaultWipeBasePlayerDmg,
    enemyBaseSpeed,
    minimaxFlags: { ...base.minimaxFlags },
    economy: {
      ...base.economy,
      bossClearBonus
    },
    shop: {
      ...base.shop,
      packPrices: { ...base.shop.packPrices },
      itemRarityWeights: { ...base.shop.itemRarityWeights },
      rabbitsFootItemRarityWeights: { ...base.shop.rabbitsFootItemRarityWeights },
      rareCharmPackItemRarityWeights: { ...base.shop.rareCharmPackItemRarityWeights },
      rareCharmPackRabbitsFootWeights: { ...base.shop.rareCharmPackRabbitsFootWeights }
    }
  }
}
