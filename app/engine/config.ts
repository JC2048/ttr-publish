import { getSetDef } from "../data/sets";
import { formatLargeDamage, type SetId } from "./types";

export interface EconomyConfig {
  startingCoins: number;
  baseClearReward: number;
  bossClearBonus: number;
  fastRoundBaseBonus: number;
  interestEnabled: boolean;
  interestStep: number;
  interestCap: number;
  baseRerollCost: number;
  rerollIncrement: number;
  sellRatio: number;
  minSellValue: number;
  rentalUpkeepPerRound: number;
}

export interface ShopTuningConfig {
  charmBeaconSlots: number;
  beaconOfferChance: number;
  trickSlots: number;
  packSlotCount: number;
  packOfferCount: number;
  packPrices: {
    piece: number;
    large_piece: number;
    volatile: number;
    large_volatile: number;
    tile: number;
    large_tile: number;
    beacon: number;
    charm: number;
    rare_charm: number;
    general_tricks: number;
    big_tricks: number;
    coating: number;
    mega_coating: number;
    chisel: number;
    mega_chisel: number;
    blueprint: number;
    large_blueprint: number;
  };
  itemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  rabbitsFootItemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  rareCharmPackItemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  rareCharmPackRabbitsFootWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  beaconItemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  trickItemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
  trickRabbitsFootItemRarityWeights: {
    common: number;
    uncommon: number;
    rare: number;
  };
}

export type HpCurveTier = 1 | 2 | 5 | 10;

export interface GameConfig {
  handSize: number;
  volatileTrayCap: number;
  charmCap: number;
  trickCap: number;
  minBagFloor: number;
  starterBagCount: number;
  playerStartMaxHp: number;
  enemyLineDamage: number;
  bossLineDamage: number;
  baseDiscardsPerRound: number;
  bossCadence: number;
  bossClearHeal: number;
  hpCurveTier: HpCurveTier;
  aegisMaxStacks: number;
  everlastingEnabled: boolean;
  anchoringEnabled: boolean;
  rentalEnabled: boolean;
  basePieceValue: number;
  baseLineMult: number;
  forkBonusStep: number;
  retriggerHardCap: number;
  defaultBossWipePct: number;
  defaultWipeBasePlayerDmg: number;
  debtLimit: number;
  totalRounds: number;
  playerBaseSpeed: number;
  enemyBaseSpeed: number;
  actionGaugeGoal: number;
  tensionBaseMax: number;
  tensionMinMax: number;
  tensionDecayStep: number;
  rageSpeedBonusPct: number;
  enemySpeedRoundStepInterval: number;
  enemySpeedRoundStepBase: number;
  enemySpeedRoundStepEndless: number;
  maxEnemyPiecesOnBoard: number | null;
  minimaxFlags: MinimaxBehaviorFlags;
  economy: EconomyConfig;
  shop: ShopTuningConfig;
}

export interface MinimaxBehaviorFlags {
  avoidDestroy: boolean;
  avoidNegative: boolean;
  preventPlayerGain: boolean;
  rabbitsFoot: boolean;
  deepConsider: boolean;
}

export const ROUND_HP_TABLES: Readonly<Record<HpCurveTier, readonly number[]>> =
  {
    //       R1   R2   R3   R4    R5    R6    R7    R8    R9    R10   R11    R12    R13    R14    R15    R16    R17     R18     R19     R20     R21     R22     R23      R24
    1: [
      500, 660, 840, 1100, 1400, 1840, 2400, 3100, 4000, 5200, 6800, 8800,
      11600, 15000, 19200, 25000, 32000, 42000, 56000, 70000, 96000, 120000,
      156000, 200000,
    ],
    2: [
      500, 680, 900, 1200, 1600, 2200, 3000, 3800, 5200, 6800, 9200, 12200,
      16400, 22000, 30000, 40000, 52000, 70000, 94000, 124000, 168000, 220000,
      300000, 400000,
    ],
    5: [
      500, 700, 1000, 1400, 2000, 2600, 3600, 5000, 7000, 9800, 13600, 19000,
      26000, 37000, 51000, 71000, 100000, 138000, 192000, 270000, 370000,
      520000, 720000, 1000000,
    ],
    10: [
      500, 720, 1100, 1500, 2200, 3000, 4400, 6200, 9000, 12800, 18400, 27000,
      38000, 54000, 78000, 112000, 160000, 230000, 330000, 470000, 680000,
      970000, 1400000, 2000000,
    ],
  } as const;

export const BASE_ROUND_HP: readonly number[] = ROUND_HP_TABLES[1];

export const ROUND_AI_DEPTH: readonly number[] = [
  4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
] as const;

export const HP_CURVE_MULTIPLIERS: Readonly<
  Record<HpCurveTier, readonly number[]>
> = {
  1: ROUND_HP_TABLES[1].map((v, i) =>
    Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2)),
  ),
  2: ROUND_HP_TABLES[2].map((v, i) =>
    Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2)),
  ),
  5: ROUND_HP_TABLES[5].map((v, i) =>
    Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2)),
  ),
  10: ROUND_HP_TABLES[10].map((v, i) =>
    Number((v / ROUND_HP_TABLES[1][i]!).toFixed(2)),
  ),
} as const;

export const ENDLESS_CONFIG = {
  expStartRound: 25,
  expEndRound: 48,
  baseGrowth: 1.6,
  quadAccel: 0.08,
  sciNotationThreshold: 1e10,
} as const;

export function getEndlessEnemyHp(round: number, round24Hp: number): number {
  if (round <= ENDLESS_CONFIG.expEndRound) {
    const raw = round24Hp * Math.pow(ENDLESS_CONFIG.baseGrowth, round - 24);
    return Number(raw.toPrecision(2));
  }
  const anchor48 = round24Hp * Math.pow(ENDLESS_CONFIG.baseGrowth, 24);
  const c = round - ENDLESS_CONFIG.expEndRound;
  const raw =
    anchor48 *
    Math.pow(ENDLESS_CONFIG.baseGrowth, c + ENDLESS_CONFIG.quadAccel * c * c);
  if (!Number.isFinite(raw)) return Infinity;
  return Number(raw.toPrecision(2));
}

export function formatHp(hp: number): string {
  return formatLargeDamage(hp);
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  handSize: 4,
  volatileTrayCap: 3,
  charmCap: 5,
  trickCap: 2,
  minBagFloor: 8,
  starterBagCount: 12,
  playerStartMaxHp: 10,
  enemyLineDamage: 2,
  bossLineDamage: 2,
  baseDiscardsPerRound: 2,
  bossCadence: 4,
  bossClearHeal: 3,
  hpCurveTier: 1,
  aegisMaxStacks: 3,
  everlastingEnabled: false,
  anchoringEnabled: false,
  rentalEnabled: false,
  basePieceValue: 20,
  baseLineMult: 0,
  forkBonusStep: 0.25,
  retriggerHardCap: 12,
  defaultBossWipePct: 0.1,
  defaultWipeBasePlayerDmg: 1,
  debtLimit: -15,
  totalRounds: 24,
  playerBaseSpeed: 100,
  enemyBaseSpeed: 50,
  actionGaugeGoal: 100,
  tensionBaseMax: 12,
  tensionMinMax: 3,
  tensionDecayStep: 2,
  rageSpeedBonusPct: 0.2,
  enemySpeedRoundStepInterval: 6,
  enemySpeedRoundStepBase: 5,
  enemySpeedRoundStepEndless: 10,
  maxEnemyPiecesOnBoard: null,
  minimaxFlags: {
    avoidDestroy: false,
    avoidNegative: false,
    preventPlayerGain: false,
    rabbitsFoot: false,
    deepConsider: false,
  },
  economy: {
    startingCoins: 6,
    baseClearReward: 5,
    bossClearBonus: 3,
    fastRoundBaseBonus: 3,
    interestEnabled: true,
    interestStep: 5,
    interestCap: 5,
    baseRerollCost: 4,
    rerollIncrement: 1,
    sellRatio: 0.5,
    minSellValue: 1,
    rentalUpkeepPerRound: 2,
  },
  // TODO: Provisional shop slot counts, pack prices, and rarity weights pending final balance pass.
  shop: {
    charmBeaconSlots: 4,
    beaconOfferChance: 0.4,
    trickSlots: 0,
    packSlotCount: 3,
    packOfferCount: 3,
    packPrices: {
      piece: 4,
      large_piece: 6,
      volatile: 3,
      large_volatile: 5,
      tile: 4,
      large_tile: 6,
      beacon: 5,
      charm: 6,
      rare_charm: 8,
      general_tricks: 3,
      big_tricks: 5,
      coating: 4,
      mega_coating: 6,
      chisel: 4,
      mega_chisel: 6,
      blueprint: 4,
      large_blueprint: 6,
    },
    itemRarityWeights: {
      common: 6,
      uncommon: 3,
      rare: 1,
    },
    rabbitsFootItemRarityWeights: {
      common: 5,
      uncommon: 3,
      rare: 1,
    },
    rareCharmPackItemRarityWeights: {
      common: 3,
      uncommon: 4,
      rare: 1,
    },
    rareCharmPackRabbitsFootWeights: {
      common: 2,
      uncommon: 4,
      rare: 1,
    },
    beaconItemRarityWeights: {
      common: 4,
      uncommon: 2,
      rare: 1,
    },
    trickItemRarityWeights: {
      common: 4,
      uncommon: 3,
      rare: 2,
    },
    trickRabbitsFootItemRarityWeights: {
      common: 5,
      uncommon: 4,
      rare: 3,
    },
  },
};

export function getEffectiveConfig(
  difficultyTier = 0,
  baseOrSetId?: GameConfig | SetId,
  setIdOverride?: SetId,
): GameConfig {
  const tier = Math.max(0, Math.min(12, Math.floor(difficultyTier)));
  const baseConfig =
    typeof baseOrSetId === "string"
      ? DEFAULT_GAME_CONFIG
      : (baseOrSetId ?? DEFAULT_GAME_CONFIG);
  const resolvedSetId: SetId =
    typeof baseOrSetId === "string"
      ? baseOrSetId
      : (setIdOverride ?? "standard");
  const setDef = getSetDef(resolvedSetId);

  const base: GameConfig = {
    ...baseConfig,
    starterBagCount: setDef.starterBagCount,
    basePieceValue: setDef.basePieceValue,
    baseLineMult: setDef.baseLineMult,
    handSize: setDef.handSize ?? baseConfig.handSize,
    volatileTrayCap: setDef.volatileTrayCap ?? baseConfig.volatileTrayCap,
    trickCap: setDef.trickCap ?? baseConfig.trickCap,
    baseDiscardsPerRound:
      setDef.baseDiscardsPerRound ?? baseConfig.baseDiscardsPerRound,
    playerBaseSpeed: setDef.playerBaseSpeed ?? baseConfig.playerBaseSpeed,
    minimaxFlags: { ...baseConfig.minimaxFlags },
    economy: {
      ...baseConfig.economy,
      startingCoins: setDef.startingCoins,
      interestEnabled: setDef.interestEnabled,
      baseClearReward:
        setDef.baseClearReward ?? baseConfig.economy.baseClearReward,
      bossClearBonus:
        setDef.bossClearBonus ?? baseConfig.economy.bossClearBonus,
      fastRoundBaseBonus:
        setDef.fastRoundBaseBonus ?? baseConfig.economy.fastRoundBaseBonus,
    },
    shop: {
      ...baseConfig.shop,
      packPrices: { ...baseConfig.shop.packPrices },
      itemRarityWeights: { ...baseConfig.shop.itemRarityWeights },
      rabbitsFootItemRarityWeights: {
        ...baseConfig.shop.rabbitsFootItemRarityWeights,
      },
      rareCharmPackItemRarityWeights: {
        ...baseConfig.shop.rareCharmPackItemRarityWeights,
      },
      rareCharmPackRabbitsFootWeights: {
        ...baseConfig.shop.rareCharmPackRabbitsFootWeights,
      },
      beaconItemRarityWeights: {
        ...baseConfig.shop.beaconItemRarityWeights,
      },
      trickItemRarityWeights: {
        ...baseConfig.shop.trickItemRarityWeights,
      },
      trickRabbitsFootItemRarityWeights: {
        ...baseConfig.shop.trickRabbitsFootItemRarityWeights,
      },
    },
  };

  const baseDiscardsPerRound =
    tier >= 1
      ? Math.max(0, base.baseDiscardsPerRound - 1)
      : base.baseDiscardsPerRound;
  const bossClearBonus =
    tier >= 1
      ? Math.max(0, base.economy.bossClearBonus - 1)
      : base.economy.bossClearBonus;
  const baseClearReward =
    tier >= 7
      ? Math.max(1, base.economy.baseClearReward - 1)
      : base.economy.baseClearReward;
  const hpCurveTier: HpCurveTier =
    tier >= 10 ? 10 : tier >= 5 ? 5 : tier >= 2 ? 2 : 1;
  const enemyBaseSpeed = tier >= 5 ? 65 : tier >= 2 ? 60 : base.enemyBaseSpeed;
  const defaultWipeBasePlayerDmg =
    tier >= 3 ? 2 : base.defaultWipeBasePlayerDmg;
  const playerStartMaxHp = tier >= 3 ? 8 : base.playerStartMaxHp;
  const everlastingEnabled = tier >= 4;
  const anchoringEnabled = tier >= 6;
  const aegisMaxStacks = tier >= 6 ? 2 : base.aegisMaxStacks;
  const bossClearHeal = tier >= 10 ? 2 : base.bossClearHeal;
  const volatileTrayCap =
    tier >= 7 ? Math.max(1, base.volatileTrayCap - 1) : base.volatileTrayCap;
  const handSize = tier >= 8 ? Math.max(1, base.handSize - 1) : base.handSize;
  const defaultBossWipePct = tier >= 8 ? 0.06 : base.defaultBossWipePct;
  const rentalEnabled = tier >= 9;
  const tensionBaseMax =
    tier >= 12 ? 9 : tier >= 4 ? 10 : base.tensionBaseMax;
  const tensionDecayStep = tier >= 9 ? 3 : base.tensionDecayStep;
  const rageSpeedBonusPct = tier >= 12 ? 0.3 : base.rageSpeedBonusPct;
  const bossCadence = tier >= 11 ? 3 : base.bossCadence;
  const enemyLineDamage = tier >= 11 ? 3 : base.enemyLineDamage;
  const bossLineDamage = tier >= 11 ? 3 : base.bossLineDamage;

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
    aegisMaxStacks,
    everlastingEnabled,
    anchoringEnabled,
    rentalEnabled,
    tensionBaseMax,
    tensionMinMax: base.tensionMinMax,
    tensionDecayStep,
    rageSpeedBonusPct,
    defaultBossWipePct,
    defaultWipeBasePlayerDmg,
    enemyBaseSpeed,
    minimaxFlags: { ...base.minimaxFlags },
    economy: {
      ...base.economy,
      baseClearReward,
      bossClearBonus,
    },
    shop: {
      ...base.shop,
      packPrices: { ...base.shop.packPrices },
      itemRarityWeights: { ...base.shop.itemRarityWeights },
      rabbitsFootItemRarityWeights: {
        ...base.shop.rabbitsFootItemRarityWeights,
      },
      rareCharmPackItemRarityWeights: {
        ...base.shop.rareCharmPackItemRarityWeights,
      },
      rareCharmPackRabbitsFootWeights: {
        ...base.shop.rareCharmPackRabbitsFootWeights,
      },
      beaconItemRarityWeights: {
        ...base.shop.beaconItemRarityWeights,
      },
      trickItemRarityWeights: {
        ...base.shop.trickItemRarityWeights,
      },
      trickRabbitsFootItemRarityWeights: {
        ...base.shop.trickRabbitsFootItemRarityWeights,
      },
    },
  };
}

export function getEndlessSpeedMult(round: number): number {
  if (round < 25) return 1;
  const steps = Math.floor((round - 25) / 6) + 1;
  return 1 + 0.06 * steps;
}
