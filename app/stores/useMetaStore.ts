import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { useStorage } from "@vueuse/core";
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_STAT_KEYS,
  MYTHIC_PRESTIGE_REQUIREMENT,
  getUnlockAchievementForBeacon,
  getUnlockAchievementForCharm,
  type AchievementStatKey,
} from "~/data/achievements";
import { BEACONS } from "~/data/beacons";
import { BOSS_RULES } from "~/data/bosses";
import { CHARMS } from "~/data/charms";
import { ENGRAVINGS } from "~/data/engravings";
import { MATERIALS } from "~/data/materials";
import { SET_ORDER } from "~/data/sets";
import { TILES } from "~/data/tiles";
import { TRICKS } from "~/data/tricks";
import { VOLATILES } from "~/data/volatiles";
import { syncDevCheats, syncUnlockStatus } from "~/engine/devCheats";
import { getCharmDef, getPieceUpgrade } from "~/engine/factories";
import type { SavePayload } from "~/engine/saveCodec";
import {
  LINE_ORDER,
  type GridKeyLayout,
  type RunState,
  type SetId,
} from "~/engine/types";

export const PROFILE_SLOT_IDS = [1, 2, 3] as const;
export type ProfileSlotId = (typeof PROFILE_SLOT_IDS)[number];
export const PROFILE_NAME_MAX_LENGTH = 24;
export const PROFILES_STORAGE_KEY = "ttr_profiles_v1";
export const DEV_MODE_MIRROR_KEY = "ttr_dev_mode";

export const PLAYBACK_SPEED_OPTIONS = ["0.5x", "1x", "2x", "4x", "8x"] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEED_OPTIONS)[number];

export function isPlaybackSpeed(value: unknown): value is PlaybackSpeed {
  return (
    typeof value === "string" &&
    (PLAYBACK_SPEED_OPTIONS as readonly string[]).includes(value)
  );
}

export function speedToRate(speed: PlaybackSpeed): number {
  if (speed === "8x") return 8;
  if (speed === "4x") return 4;
  if (speed === "2x") return 2;
  if (speed === "0.5x") return 0.5;
  return 1;
}

export type CompendiumCategory =
  | "materials"
  | "engravings"
  | "volatiles"
  | "volatileVariants"
  | "tiles"
  | "beacons"
  | "charms"
  | "tricks"
  | "bosses";

export interface LifetimeStats {
  runsPlayed: number;
  runsWon: number;
  maxRoundAchieved: number;
  bestHit: number;
  totalDamageDealt: number;
  highestTierCleared: number | null;
  currentWinStreak: number;
  bestWinStreak: number;
  fastestVictoryTurns: number | null;
  biggestFork: number;
  mostCoinsHeld: number;
  linesScored: number;
  forksTriggered: number;
  wipesSurvived: number;
  piecesPlaced: number;
  volatilesConsumed: number;
  tricksPlayed: number;
  coinsSpent: number;
  itemUsage: {
    charms: Record<string, number>;
    beacons: Record<string, number>;
    tiles: Record<string, number>;
    tricks: Record<string, number>;
  };
}

export interface CompendiumSave {
  unlocked: Record<CompendiumCategory, string[]>;
  mastery: {
    charms: Record<string, number>;
    beacons: Record<string, number>;
    tiles: Record<string, number>;
  };
}

export interface MetaSaveData {
  highestUnlockedTier: number;
  unlockedSets: SetId[];
  setHighestTierCleared: Record<string, number>;
  unlockedAchievements: string[];
  achievementStats: Record<AchievementStatKey, number>;
  playbackSpeed: PlaybackSpeed;
  animationSpeed: PlaybackSpeed;
  skipBossAnimation: boolean;
  hideBasicTooltips: boolean;
  muted: boolean;
  gridKeyLayout: GridKeyLayout;
  lastUpdatedAt: string | null;
  stats: LifetimeStats;
  compendium: CompendiumSave;
}

export interface TestingFlags {
  unlockAllCompendiumEntries: boolean;
  unlockAllDifficultyTiers: boolean;
  unlockAllSetsForPlaytest: boolean;
  unlockAllAchievementsForPlaytest: boolean;
  unlockBeaconLockingInCombat: boolean;
  disableBeaconShattering: boolean;
  disableEverlasting: boolean;
  lockBossHp: boolean;
  lockPlayerHp: boolean;
}

export interface ProfileRecord {
  slot: ProfileSlotId;
  name: string;
  meta: MetaSaveData;
  testing: TestingFlags;
  devModeEnabled: boolean;
  run: RunState | null;
}

export interface ProfilesStoreData {
  version: 1;
  activeSlot: ProfileSlotId;
  slots: Partial<Record<ProfileSlotId, ProfileRecord>>;
}

export interface ProfileSummary {
  slot: ProfileSlotId;
  name: string;
  isActive: boolean;
  devModeEnabled: boolean;
  maxRound: number;
  activeRunRound: number | null;
  compendiumPercent: number;
  achievementPercent: number;
}

export interface AchievementUnlockSummary {
  unlockedCount: number;
  totalCount: number;
  percent: number;
}

type LegacyMetaSaveData = MetaSaveData & {
  unlockAllTiersForPlaytest?: boolean;
  unlockAllSetsForPlaytest?: boolean;
};

function createDefaultStats(): LifetimeStats {
  return {
    runsPlayed: 0,
    runsWon: 0,
    maxRoundAchieved: 0,
    bestHit: 0,
    totalDamageDealt: 0,
    highestTierCleared: null,
    currentWinStreak: 0,
    bestWinStreak: 0,
    fastestVictoryTurns: null,
    biggestFork: 0,
    mostCoinsHeld: 0,
    linesScored: 0,
    forksTriggered: 0,
    wipesSurvived: 0,
    piecesPlaced: 0,
    volatilesConsumed: 0,
    tricksPlayed: 0,
    coinsSpent: 0,
    itemUsage: {
      charms: {},
      beacons: {},
      tiles: {},
      tricks: {},
    },
  };
}

function createDefaultCompendium(): CompendiumSave {
  return {
    unlocked: {
      materials: [],
      engravings: [],
      volatiles: [],
      volatileVariants: [],
      tiles: [],
      beacons: [],
      charms: [],
      tricks: [],
      bosses: [],
    },
    mastery: {
      charms: {},
      beacons: {},
      tiles: {},
    },
  };
}

function createDefaultAchievementStats(): Record<AchievementStatKey, number> {
  const stats = {} as Record<AchievementStatKey, number>;
  for (const key of ACHIEVEMENT_STAT_KEYS) {
    stats[key] = 0;
  }
  return stats;
}

function createDefaultMeta(): MetaSaveData {
  return {
    highestUnlockedTier: 0,
    unlockedSets: ["standard"],
    setHighestTierCleared: {},
    unlockedAchievements: [],
    achievementStats: createDefaultAchievementStats(),
    playbackSpeed: "1x",
    animationSpeed: "1x",
    skipBossAnimation: false,
    hideBasicTooltips: false,
    muted: false,
    gridKeyLayout: "default",
    lastUpdatedAt: null,
    stats: createDefaultStats(),
    compendium: createDefaultCompendium(),
  };
}

function isIsoTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !Number.isNaN(Date.parse(value))
  );
}

export function createDefaultTestingFlags(): TestingFlags {
  return {
    unlockAllCompendiumEntries: false,
    unlockAllDifficultyTiers: false,
    unlockAllSetsForPlaytest: false,
    unlockAllAchievementsForPlaytest: false,
    unlockBeaconLockingInCombat: false,
    disableBeaconShattering: false,
    disableEverlasting: false,
    lockBossHp: false,
    lockPlayerHp: false,
  };
}

export function hydrateTestingFlags(
  raw?: Partial<TestingFlags> | null,
): TestingFlags {
  const defaults = createDefaultTestingFlags();
  const source = raw ?? {};
  return {
    unlockAllCompendiumEntries:
      typeof source.unlockAllCompendiumEntries === "boolean"
        ? source.unlockAllCompendiumEntries
        : defaults.unlockAllCompendiumEntries,
    unlockAllDifficultyTiers:
      typeof source.unlockAllDifficultyTiers === "boolean"
        ? source.unlockAllDifficultyTiers
        : defaults.unlockAllDifficultyTiers,
    unlockAllSetsForPlaytest:
      typeof source.unlockAllSetsForPlaytest === "boolean"
        ? source.unlockAllSetsForPlaytest
        : defaults.unlockAllSetsForPlaytest,
    unlockAllAchievementsForPlaytest:
      typeof source.unlockAllAchievementsForPlaytest === "boolean"
        ? source.unlockAllAchievementsForPlaytest
        : defaults.unlockAllAchievementsForPlaytest,
    unlockBeaconLockingInCombat:
      typeof source.unlockBeaconLockingInCombat === "boolean"
        ? source.unlockBeaconLockingInCombat
        : defaults.unlockBeaconLockingInCombat,
    disableBeaconShattering:
      typeof source.disableBeaconShattering === "boolean"
        ? source.disableBeaconShattering
        : defaults.disableBeaconShattering,
    disableEverlasting:
      typeof source.disableEverlasting === "boolean"
        ? source.disableEverlasting
        : defaults.disableEverlasting,
    lockBossHp:
      typeof source.lockBossHp === "boolean"
        ? source.lockBossHp
        : defaults.lockBossHp,
    lockPlayerHp:
      typeof source.lockPlayerHp === "boolean"
        ? source.lockPlayerHp
        : defaults.lockPlayerHp,
  };
}

export function defaultProfileName(slot: ProfileSlotId): string {
  return `Profile ${slot}`;
}

export function validateProfileName(
  raw: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Profile name cannot be empty." };
  }
  if (trimmed.length > PROFILE_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Profile name must be at most ${PROFILE_NAME_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, name: trimmed };
}

function isValidRunState(value: unknown): value is RunState {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { version?: unknown }).version === 1
  );
}

export function createDefaultProfileRecord(
  slot: ProfileSlotId,
  opts?: Partial<
    Pick<ProfileRecord, "name" | "meta" | "testing" | "devModeEnabled" | "run">
  >,
): ProfileRecord {
  const nameCheck =
    typeof opts?.name === "string" ? validateProfileName(opts.name) : null;
  return {
    slot,
    name: nameCheck?.ok ? nameCheck.name : defaultProfileName(slot),
    meta: hydrateMetaSave(opts?.meta),
    testing: hydrateTestingFlags(opts?.testing),
    devModeEnabled:
      typeof opts?.devModeEnabled === "boolean" ? opts.devModeEnabled : false,
    run: isValidRunState(opts?.run) ? cloneJson(opts.run) : null,
  };
}

function createDefaultProfilesStore(): ProfilesStoreData {
  return {
    version: 1,
    activeSlot: 1,
    slots: {
      1: createDefaultProfileRecord(1),
    },
  };
}

export function hydrateProfilesStore(raw: unknown): ProfilesStoreData {
  const source =
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? (raw as Partial<ProfilesStoreData>)
      : {};
  const rawSlots =
    typeof source.slots === "object" &&
    source.slots !== null &&
    !Array.isArray(source.slots)
      ? (source.slots as Record<string, Partial<ProfileRecord> | undefined>)
      : {};

  const slots: Partial<Record<ProfileSlotId, ProfileRecord>> = {};
  for (const slot of PROFILE_SLOT_IDS) {
    const entry = rawSlots[String(slot)] ?? rawSlots[slot];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    slots[slot] = createDefaultProfileRecord(slot, {
      name:
        typeof entry.name === "string" ? entry.name : defaultProfileName(slot),
      meta: entry.meta,
      testing: entry.testing,
      devModeEnabled: Boolean(entry.devModeEnabled),
      run: isValidRunState(entry.run) ? entry.run : null,
    });
  }

  const occupied = PROFILE_SLOT_IDS.filter((slot) => Boolean(slots[slot]));
  if (occupied.length === 0) {
    slots[1] = createDefaultProfileRecord(1);
    return { version: 1, activeSlot: 1, slots };
  }

  const requestedSlot = source.activeSlot;
  const activeSlot: ProfileSlotId =
    requestedSlot !== undefined &&
    PROFILE_SLOT_IDS.includes(requestedSlot) &&
    slots[requestedSlot]
      ? requestedSlot
      : occupied[0]!;

  return {
    version: 1,
    activeSlot,
    slots,
  };
}

function safeParseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readLegacyProfileForSlot1(): ProfileRecord | null {
  if (typeof window === "undefined") return null;
  const rawMetaV2 = window.localStorage.getItem("ttr_meta_v2");
  const rawMetaV1 = window.localStorage.getItem("ttr_meta_v1");
  const rawRun = window.localStorage.getItem("current run");
  const rawTesting = window.localStorage.getItem("ttr_testing_v1");
  if (
    rawMetaV2 === null &&
    rawMetaV1 === null &&
    rawRun === null &&
    rawTesting === null
  ) {
    return null;
  }

  const parsedMetaV2 = safeParseJson(
    rawMetaV2,
  ) as Partial<LegacyMetaSaveData> | null;
  const meta = hydrateMetaSave(parsedMetaV2);
  const testing = hydrateTestingFlags(
    safeParseJson(rawTesting) as Partial<TestingFlags> | null,
  );

  if (parsedMetaV2?.unlockAllTiersForPlaytest) {
    testing.unlockAllDifficultyTiers = true;
  }
  if (parsedMetaV2?.unlockAllSetsForPlaytest) {
    testing.unlockAllSetsForPlaytest = true;
  }

  if (
    rawMetaV1 &&
    meta.stats.runsPlayed === 0 &&
    meta.stats.maxRoundAchieved === 0
  ) {
    const legacy = safeParseJson(rawMetaV1) as Partial<{
      bestRound: number;
      highScore: number;
      playbackSpeed: PlaybackSpeed;
      muted: boolean;
      gridKeyLayout: GridKeyLayout;
    }> | null;
    if (legacy) {
      if (typeof legacy.bestRound === "number")
        meta.stats.maxRoundAchieved = legacy.bestRound;
      if (typeof legacy.highScore === "number")
        meta.stats.bestHit = legacy.highScore;
      if (isPlaybackSpeed(legacy.playbackSpeed)) {
        meta.playbackSpeed = legacy.playbackSpeed;
      }
      if (typeof legacy.muted === "boolean") meta.muted = legacy.muted;
      if (legacy.gridKeyLayout) meta.gridKeyLayout = legacy.gridKeyLayout;
    }
  }

  const parsedRun = safeParseJson(rawRun);
  const run = isValidRunState(parsedRun) ? parsedRun : null;
  const devModeEnabled =
    window.localStorage.getItem(DEV_MODE_MIRROR_KEY) === "1";

  return createDefaultProfileRecord(1, {
    name: defaultProfileName(1),
    meta,
    testing,
    devModeEnabled,
    run,
  });
}

function clearLegacyStorageKeys(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("ttr_meta_v2");
  window.localStorage.removeItem("ttr_meta_v1");
  window.localStorage.removeItem("current run");
  window.localStorage.removeItem("ttr_testing_v1");
}

export function summarizeAchievementUnlocks(
  meta: MetaSaveData,
): AchievementUnlockSummary {
  const validIds = new Set(ACHIEVEMENTS.map((a) => a.id));
  const unlockedCount = new Set(
    (meta.unlockedAchievements ?? []).filter((id) => validIds.has(id)),
  ).size;
  const totalCount = ACHIEVEMENTS.length;
  return {
    unlockedCount,
    totalCount,
    percent: Math.round((unlockedCount / Math.max(1, totalCount)) * 100),
  };
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface CompendiumUnlockSummary {
  unlockedCount: number;
  totalCount: number;
  percent: number;
}

export function summarizeCompendiumUnlocks(
  meta: MetaSaveData,
): CompendiumUnlockSummary {
  const u = meta.compendium?.unlocked;
  const stdMatIds = new Set(
    MATERIALS.filter((m) => !getPieceUpgrade(m.id)?.volatileOnly).map(
      (m) => m.id,
    ),
  );
  const stdEngIds = new Set(
    ENGRAVINGS.filter((e) => !getPieceUpgrade(e.id)?.volatileOnly).map(
      (e) => e.id,
    ),
  );
  const volIds = new Set(VOLATILES.map((v) => v.id));
  const volVarIds = new Set([
    ...MATERIALS.filter((m) => getPieceUpgrade(m.id)?.volatileOnly).map(
      (m) => m.id,
    ),
    ...ENGRAVINGS.filter((e) => getPieceUpgrade(e.id)?.volatileOnly).map(
      (e) => e.id,
    ),
  ]);
  const tileIds = new Set(TILES.map((t) => t.id));
  const beaconIds = new Set(BEACONS.map((b) => b.id));
  const charmIds = new Set(CHARMS.map((c) => c.id));
  const trickIds = new Set(TRICKS.map((t) => t.id));
  const bossIds = new Set(BOSS_RULES.map((b) => b.id));

  const totalCount =
    stdMatIds.size +
    stdEngIds.size +
    volIds.size +
    volVarIds.size +
    tileIds.size +
    beaconIds.size +
    charmIds.size +
    trickIds.size +
    bossIds.size;

  const unlockedCount =
    (u?.materials ?? []).filter((id) => stdMatIds.has(id as never)).length +
    (u?.engravings ?? []).filter((id) => stdEngIds.has(id as never)).length +
    (u?.volatiles ?? []).filter((id) => volIds.has(id as never)).length +
    (u?.volatileVariants ?? []).filter((id) => volVarIds.has(id as never))
      .length +
    (u?.tiles ?? []).filter((id) => tileIds.has(id as never)).length +
    (u?.beacons ?? []).filter((id) => beaconIds.has(id as never)).length +
    (u?.charms ?? []).filter((id) => charmIds.has(id as never)).length +
    (u?.tricks ?? []).filter((id) => trickIds.has(id as never)).length +
    (u?.bosses ?? []).filter((id) => bossIds.has(id as never)).length;

  return {
    unlockedCount,
    totalCount,
    percent: Math.round((unlockedCount / Math.max(1, totalCount)) * 100),
  };
}

export function hydrateMetaSave(
  raw: Partial<LegacyMetaSaveData> | null | undefined,
): MetaSaveData {
  const defaults = createDefaultMeta();
  const source = raw ?? {};
  const statsSource = source.stats ?? defaults.stats;
  const unlockedSource = source.compendium?.unlocked;
  const masterySource = source.compendium?.mastery;
  const defaultUnlocked = defaults.compendium.unlocked;

  const unlocked = { ...defaultUnlocked };
  for (const category of Object.keys(defaultUnlocked) as CompendiumCategory[]) {
    const list = unlockedSource?.[category];
    unlocked[category] = Array.isArray(list) ? [...list] : [];
  }

  const rawAchStats = source.achievementStats;
  const achievementStats = createDefaultAchievementStats();
  if (
    rawAchStats &&
    typeof rawAchStats === "object" &&
    !Array.isArray(rawAchStats)
  ) {
    for (const key of ACHIEVEMENT_STAT_KEYS) {
      const val = (rawAchStats as Partial<Record<AchievementStatKey, unknown>>)[
        key
      ];
      if (typeof val === "number" && Number.isFinite(val)) {
        achievementStats[key] = val;
      }
    }
  }

  return {
    highestUnlockedTier:
      typeof source.highestUnlockedTier === "number"
        ? source.highestUnlockedTier
        : 0,
    unlockedSets:
      Array.isArray(source.unlockedSets) && source.unlockedSets.length > 0
        ? [...source.unlockedSets]
        : ["standard"],
    setHighestTierCleared:
      source.setHighestTierCleared &&
      typeof source.setHighestTierCleared === "object" &&
      !Array.isArray(source.setHighestTierCleared)
        ? { ...source.setHighestTierCleared }
        : {},
    unlockedAchievements: Array.isArray(source.unlockedAchievements)
      ? Array.from(
          new Set(
            source.unlockedAchievements.filter(
              (id): id is string => typeof id === "string",
            ),
          ),
        )
      : [],
    achievementStats,
    playbackSpeed: isPlaybackSpeed(source.playbackSpeed)
      ? source.playbackSpeed
      : "1x",
    animationSpeed: isPlaybackSpeed(source.animationSpeed)
      ? source.animationSpeed
      : "1x",
    skipBossAnimation:
      typeof source.skipBossAnimation === "boolean"
        ? source.skipBossAnimation
        : false,
    hideBasicTooltips:
      typeof source.hideBasicTooltips === "boolean"
        ? source.hideBasicTooltips
        : false,
    muted: typeof source.muted === "boolean" ? source.muted : false,
    gridKeyLayout: source.gridKeyLayout ?? "default",
    lastUpdatedAt: isIsoTimestamp(source.lastUpdatedAt)
      ? source.lastUpdatedAt
      : null,
    stats: {
      ...defaults.stats,
      ...statsSource,
      itemUsage: {
        charms: { ...(statsSource.itemUsage?.charms ?? {}) },
        beacons: { ...(statsSource.itemUsage?.beacons ?? {}) },
        tiles: { ...(statsSource.itemUsage?.tiles ?? {}) },
        tricks: { ...(statsSource.itemUsage?.tricks ?? {}) },
      },
    },
    compendium: {
      unlocked,
      mastery: {
        charms: { ...(masterySource?.charms ?? {}) },
        beacons: { ...(masterySource?.beacons ?? {}) },
        tiles: { ...(masterySource?.tiles ?? {}) },
      },
    },
  };
}

export const useMetaStore = defineStore("meta", () => {
  const hadProfilesKeyInStorage =
    typeof window !== "undefined"
      ? window.localStorage.getItem(PROFILES_STORAGE_KEY) !== null
      : false;
  const hadDevMirrorInStorage =
    typeof window !== "undefined"
      ? window.localStorage.getItem(DEV_MODE_MIRROR_KEY) !== null
      : false;

  const devModeRaw = useStorage<string>(DEV_MODE_MIRROR_KEY, "0");
  const profiles = useStorage<ProfilesStoreData>(
    PROFILES_STORAGE_KEY,
    createDefaultProfilesStore(),
    undefined,
    { mergeDefaults: false, deep: true },
  );

  if (!hadProfilesKeyInStorage) {
    const migrated = readLegacyProfileForSlot1();
    if (migrated) {
      profiles.value = {
        version: 1,
        activeSlot: 1,
        slots: { 1: migrated },
      };
      clearLegacyStorageKeys();
    } else {
      profiles.value = hydrateProfilesStore(profiles.value);
      // Adopt pre-existing dev mirror (e.g. test setups or fresh browser DevTools flag)
      const activeInit = profiles.value.slots[profiles.value.activeSlot]!;
      if (devModeRaw.value === "1") {
        activeInit.devModeEnabled = true;
      }
    }
  } else {
    profiles.value = hydrateProfilesStore(profiles.value);
    const activeInit = profiles.value.slots[profiles.value.activeSlot]!;
    if (!hadDevMirrorInStorage) {
      devModeRaw.value = activeInit.devModeEnabled ? "1" : "0";
    } else {
      // Respect external DevTools flip of ttr_dev_mode across reload
      activeInit.devModeEnabled = devModeRaw.value === "1";
    }
  }

  // Ensure localStorage key "ttr_dev_mode" exists with active profile's mirrored value
  if (
    typeof window !== "undefined" &&
    window.localStorage.getItem(DEV_MODE_MIRROR_KEY) === null
  ) {
    const activeInit = profiles.value.slots[profiles.value.activeSlot]!;
    window.localStorage.setItem(
      DEV_MODE_MIRROR_KEY,
      activeInit.devModeEnabled ? "1" : "0",
    );
  }

  function ensureActiveProfile(): ProfileRecord {
    const current = profiles.value.slots[profiles.value.activeSlot];
    if (current) return current;
    const hydrated = hydrateProfilesStore(profiles.value);
    profiles.value = hydrated;
    return hydrated.slots[hydrated.activeSlot]!;
  }

  const activeSlot = computed<ProfileSlotId>(() => ensureActiveProfile().slot);
  const activeProfile = computed<ProfileRecord>(() => ensureActiveProfile());

  const meta = computed<MetaSaveData>({
    get: () => ensureActiveProfile().meta,
    set: (val) => {
      ensureActiveProfile().meta = val;
    },
  });

  const testing = computed<TestingFlags>({
    get: () => ensureActiveProfile().testing,
    set: (val) => {
      ensureActiveProfile().testing = val;
    },
  });

  const activeRun = computed<RunState | null>({
    get: () => ensureActiveProfile().run,
    set: (val) => {
      ensureActiveProfile().run = val;
    },
  });

  const devModeEnabled = computed(() => ensureActiveProfile().devModeEnabled);

  // Mirror direct mutations to devModeRaw (tests / live DevTools storage updates) into the active profile
  watch(
    devModeRaw,
    (raw) => {
      const next = raw === "1";
      const current = ensureActiveProfile();
      if (current.devModeEnabled !== next) {
        current.devModeEnabled = next;
      }
    },
    { flush: "sync" },
  );

  function syncDevMirrorFromActiveProfile() {
    const expected = ensureActiveProfile().devModeEnabled ? "1" : "0";
    if (devModeRaw.value !== expected) {
      devModeRaw.value = expected;
    }
  }

  const profileSummaries = computed<ProfileSummary[]>(() => {
    const currentSlot = activeSlot.value;
    const out: ProfileSummary[] = [];
    for (const slot of PROFILE_SLOT_IDS) {
      const rec = profiles.value.slots[slot];
      if (!rec) continue;
      const hydratedMeta = hydrateMetaSave(rec.meta);
      out.push({
        slot,
        name: rec.name,
        isActive: slot === currentSlot,
        devModeEnabled: Boolean(rec.devModeEnabled),
        maxRound: hydratedMeta.stats.maxRoundAchieved,
        activeRunRound: isValidRunState(rec.run) ? rec.run.round : null,
        compendiumPercent: summarizeCompendiumUnlocks(hydratedMeta).percent,
        achievementPercent: summarizeAchievementUnlocks(hydratedMeta).percent,
      });
    }
    return out;
  });

  function getProfileSlot(slot: ProfileSlotId): ProfileRecord | null {
    return profiles.value.slots[slot] ?? null;
  }

  const effectiveUnlockAllCompendium = computed(
    () => devModeEnabled.value && testing.value.unlockAllCompendiumEntries,
  );
  const effectiveUnlockAllDifficultyTiers = computed(
    () => devModeEnabled.value && testing.value.unlockAllDifficultyTiers,
  );
  const effectiveUnlockAllSets = computed(
    () => devModeEnabled.value && testing.value.unlockAllSetsForPlaytest,
  );
  const effectiveUnlockAllAchievements = computed(
    () =>
      devModeEnabled.value && testing.value.unlockAllAchievementsForPlaytest,
  );
  const recentAchievementUnlocks = ref<string[]>([]);
  const prestigeUnlockedCount = computed(
    () =>
      ACHIEVEMENTS.filter(
        (a) =>
          a.category === "prestige" &&
          meta.value.unlockedAchievements.includes(a.id),
      ).length,
  );
  const areMythicsUnlocked = computed(
    () =>
      effectiveUnlockAllAchievements.value ||
      prestigeUnlockedCount.value >= MYTHIC_PRESTIGE_REQUIREMENT,
  );
  const effectiveUnlockBeaconLockingInCombat = computed(
    () => devModeEnabled.value && testing.value.unlockBeaconLockingInCombat,
  );
  const effectiveDisableBeaconShattering = computed(
    () => devModeEnabled.value && testing.value.disableBeaconShattering,
  );
  const effectiveDisableEverlasting = computed(
    () => devModeEnabled.value && testing.value.disableEverlasting,
  );
  const effectiveLockBossHp = computed(
    () => devModeEnabled.value && testing.value.lockBossHp,
  );
  const effectiveLockPlayerHp = computed(
    () => devModeEnabled.value && testing.value.lockPlayerHp,
  );

  watch(
    [devModeEnabled, testing],
    () => {
      syncDevCheats(devModeEnabled.value, testing.value);
    },
    { deep: true, immediate: true },
  );

  function touchSaveUpdatedAt() {
    meta.value.lastUpdatedAt = new Date().toISOString();
  }

  const scoringSpeedRate = computed(() =>
    speedToRate(meta.value.playbackSpeed),
  );
  const animationSpeedRate = computed(() =>
    speedToRate(meta.value.animationSpeed),
  );

  function setPlaybackSpeed(speed: PlaybackSpeed) {
    meta.value.playbackSpeed = speed;
    touchSaveUpdatedAt();
  }

  function setAnimationSpeed(speed: PlaybackSpeed) {
    meta.value.animationSpeed = speed;
    touchSaveUpdatedAt();
  }

  function setGridKeyLayout(layout: GridKeyLayout) {
    meta.value.gridKeyLayout = layout;
    touchSaveUpdatedAt();
  }

  function cyclePlaybackSpeed() {
    const idx = PLAYBACK_SPEED_OPTIONS.indexOf(meta.value.playbackSpeed);
    meta.value.playbackSpeed =
      PLAYBACK_SPEED_OPTIONS[(idx + 1) % PLAYBACK_SPEED_OPTIONS.length]!;
    touchSaveUpdatedAt();
  }

  function cycleAnimationSpeed() {
    const idx = PLAYBACK_SPEED_OPTIONS.indexOf(meta.value.animationSpeed);
    meta.value.animationSpeed =
      PLAYBACK_SPEED_OPTIONS[(idx + 1) % PLAYBACK_SPEED_OPTIONS.length]!;
    touchSaveUpdatedAt();
  }

  function toggleMute() {
    meta.value.muted = !meta.value.muted;
    touchSaveUpdatedAt();
  }

  function setSkipBossAnimation(enabled: boolean) {
    meta.value.skipBossAnimation = enabled;
    touchSaveUpdatedAt();
  }

  function toggleSkipBossAnimation() {
    meta.value.skipBossAnimation = !meta.value.skipBossAnimation;
    touchSaveUpdatedAt();
  }

  function setHideBasicTooltips(enabled: boolean) {
    meta.value.hideBasicTooltips = enabled;
    touchSaveUpdatedAt();
  }

  function toggleHideBasicTooltips() {
    meta.value.hideBasicTooltips = !meta.value.hideBasicTooltips;
    touchSaveUpdatedAt();
  }

  function setUnlockAllDifficultyTiers(enabled: boolean) {
    testing.value.unlockAllDifficultyTiers = enabled;
  }

  function setUnlockAllSetsForPlaytest(enabled: boolean) {
    testing.value.unlockAllSetsForPlaytest = enabled;
  }

  function setUnlockAllAchievementsForPlaytest(enabled: boolean) {
    testing.value.unlockAllAchievementsForPlaytest = enabled;
  }

  function consumeAchievementToast(id: string) {
    const idx = recentAchievementUnlocks.value.indexOf(id);
    if (idx >= 0) recentAchievementUnlocks.value.splice(idx, 1);
  }

  function isAchievementUnlocked(id: string): boolean {
    return meta.value.unlockedAchievements.includes(id);
  }

  function unlockAchievement(id: string): boolean {
    if (meta.value.unlockedAchievements.includes(id)) return false;
    meta.value.unlockedAchievements.push(id);
    recentAchievementUnlocks.value.push(id);
    touchSaveUpdatedAt();
    return true;
  }

  function lockAchievement(id: string): boolean {
    const idx = meta.value.unlockedAchievements.indexOf(id);
    if (idx < 0) return false;
    meta.value.unlockedAchievements.splice(idx, 1);
    consumeAchievementToast(id);
    touchSaveUpdatedAt();
    return true;
  }

  function incrementAchievementStat(key: AchievementStatKey, delta = 1): void {
    if (!Number.isFinite(delta) || delta === 0) return;
    meta.value.achievementStats[key] =
      (meta.value.achievementStats[key] ?? 0) + delta;
    const current = meta.value.achievementStats[key];
    for (const def of ACHIEVEMENTS) {
      if (
        def.statKey === key &&
        typeof def.target === "number" &&
        current >= def.target
      ) {
        unlockAchievement(def.id);
      }
    }
    touchSaveUpdatedAt();
  }

  function isCharmUnlocked(charmId: string): boolean {
    if (effectiveUnlockAllAchievements.value) return true;
    if (getCharmDef(charmId)?.rarity === "mythic")
      return areMythicsUnlocked.value;
    const req = getUnlockAchievementForCharm(charmId);
    if (!req) return true;
    return meta.value.unlockedAchievements.includes(req.id);
  }

  function isBeaconUnlocked(beaconId: string): boolean {
    if (effectiveUnlockAllAchievements.value) return true;
    const req = getUnlockAchievementForBeacon(beaconId);
    if (!req) return true;
    return meta.value.unlockedAchievements.includes(req.id);
  }

  watch(
    [devModeEnabled, testing, () => meta.value.unlockedAchievements],
    () => {
      syncUnlockStatus({
        isCharmUnlocked: (id) => isCharmUnlocked(id),
        isBeaconUnlocked: (id) => isBeaconUnlocked(id),
        areMythicsUnlocked: () => areMythicsUnlocked.value,
      });
    },
    { deep: true, immediate: true },
  );

  function setUnlockAllCompendiumEntries(enabled: boolean) {
    testing.value.unlockAllCompendiumEntries = enabled;
  }

  function setUnlockBeaconLockingInCombat(enabled: boolean) {
    testing.value.unlockBeaconLockingInCombat = enabled;
  }

  function setDisableBeaconShattering(enabled: boolean) {
    testing.value.disableBeaconShattering = enabled;
  }

  function setDisableEverlasting(enabled: boolean) {
    testing.value.disableEverlasting = enabled;
  }

  function setLockBossHp(enabled: boolean) {
    testing.value.lockBossHp = enabled;
  }

  function setLockPlayerHp(enabled: boolean) {
    testing.value.lockPlayerHp = enabled;
  }

  function isTierUnlocked(tier: number, setId: SetId = "standard"): boolean {
    if (effectiveUnlockAllDifficultyTiers.value) return true;
    if (tier <= 6) return tier <= meta.value.highestUnlockedTier;
    return (meta.value.setHighestTierCleared[setId] ?? -1) >= tier - 1;
  }

  function isSetUnlocked(setId: SetId): boolean {
    if (effectiveUnlockAllSets.value) return true;
    return meta.value.unlockedSets.includes(setId);
  }

  function getSetHighestTierCleared(setId: SetId): number | null {
    const val = meta.value.setHighestTierCleared[setId];
    return typeof val === "number" ? val : null;
  }

  function isCompendiumEntryUnlocked(
    category: CompendiumCategory,
    id: string,
  ): boolean {
    if (effectiveUnlockAllCompendium.value) return true;
    const list = meta.value.compendium.unlocked[category];
    return Array.isArray(list) && list.includes(id);
  }

  function discoverItem(
    category: CompendiumCategory,
    id: string | null | undefined,
  ) {
    if (!id) return;
    const list = meta.value.compendium.unlocked[category];
    if (!list.includes(id)) {
      list.push(id);
      touchSaveUpdatedAt();
    }
  }

  function discoverPieceUpgrades(
    piece:
      | { material?: string; engraving?: string; volatileTrait?: string }
      | null
      | undefined,
  ) {
    if (!piece) return;
    if (piece.material) {
      const def = getPieceUpgrade(piece.material);
      discoverItem(
        def?.volatileOnly ? "volatileVariants" : "materials",
        piece.material,
      );
    }
    if (piece.engraving) {
      const def = getPieceUpgrade(piece.engraving);
      discoverItem(
        def?.volatileOnly ? "volatileVariants" : "engravings",
        piece.engraving,
      );
    }
    if (piece.volatileTrait) {
      discoverItem("volatiles", piece.volatileTrait);
    }
  }

  function incrementItemUsage(
    category: "charms" | "beacons" | "tiles" | "tricks",
    id: string | null | undefined,
  ) {
    if (!id) return;
    const map = meta.value.stats.itemUsage[category];
    map[id] = (map[id] ?? 0) + 1;
    touchSaveUpdatedAt();
  }

  function recordRunStart() {
    meta.value.stats.runsPlayed += 1;
    touchSaveUpdatedAt();
  }

  function recordRunProgress(run: RunState) {
    const s = meta.value.stats;
    if (run.round > s.maxRoundAchieved) s.maxRoundAchieved = run.round;
    if (run.bestSingleHit > s.bestHit) s.bestHit = run.bestSingleHit;
    if (run.biggestFork > s.biggestFork) s.biggestFork = run.biggestFork;
    if (run.mostCoinsHeld > s.mostCoinsHeld)
      s.mostCoinsHeld = run.mostCoinsHeld;
    touchSaveUpdatedAt();
  }

  function recordRunVictory(run: RunState) {
    const s = meta.value.stats;
    s.runsWon += 1;
    s.currentWinStreak += 1;
    if (s.currentWinStreak > s.bestWinStreak)
      s.bestWinStreak = s.currentWinStreak;

    const setId: SetId = run.setId ?? "standard";
    const tier = run.difficultyTier;
    if (s.highestTierCleared === null || tier > s.highestTierCleared) {
      s.highestTierCleared = tier;
    }
    if (
      tier >= meta.value.highestUnlockedTier &&
      meta.value.highestUnlockedTier < 6
    ) {
      meta.value.highestUnlockedTier = Math.min(6, tier + 1);
    }
    const prevSetBest = meta.value.setHighestTierCleared[setId] ?? -1;
    if (tier > prevSetBest) {
      meta.value.setHighestTierCleared[setId] = tier;
    }
    const setIdx = SET_ORDER.indexOf(setId);
    if (setIdx >= 0 && setIdx + 1 < SET_ORDER.length) {
      const nextSet = SET_ORDER[setIdx + 1]!;
      if (!meta.value.unlockedSets.includes(nextSet)) {
        meta.value.unlockedSets.push(nextSet);
      }
    }
    if (
      s.fastestVictoryTurns === null ||
      run.totalTurns < s.fastestVictoryTurns
    ) {
      s.fastestVictoryTurns = run.totalTurns;
    }

    // Stamp Mastery Badges for held Charms, Beacons, and Tiles
    for (const c of run.charms) {
      const prev = meta.value.compendium.mastery.charms[c.defId];
      if (prev === undefined || tier > prev)
        meta.value.compendium.mastery.charms[c.defId] = tier;
      discoverItem("charms", c.defId);
    }
    for (const lineId of LINE_ORDER) {
      const b = run.beacons[lineId];
      if (!b) continue;
      const prev = meta.value.compendium.mastery.beacons[b.defId];
      if (prev === undefined || tier > prev)
        meta.value.compendium.mastery.beacons[b.defId] = tier;
      discoverItem("beacons", b.defId);
    }
    for (const t of run.tiles) {
      if (!t) continue;
      const prev = meta.value.compendium.mastery.tiles[t.defId];
      if (prev === undefined || tier > prev)
        meta.value.compendium.mastery.tiles[t.defId] = tier;
      discoverItem("tiles", t.defId);
    }

    recordRunProgress(run);
  }

  function recordRunEnd(run: RunState, wonBeforeDefeat: boolean) {
    const s = meta.value.stats;
    s.totalDamageDealt += run.totalDamageDealt;
    s.linesScored += run.totalLinesScored;
    s.forksTriggered += run.forksTriggered;
    s.wipesSurvived += run.wipesSurvived;
    s.piecesPlaced += run.piecesPlaced;
    s.volatilesConsumed += run.volatilesConsumed;
    s.tricksPlayed += run.tricksPlayed;
    s.coinsSpent += run.coinsSpent;
    recordRunProgress(run);
    if (!wonBeforeDefeat) {
      s.currentWinStreak = 0;
    }
    touchSaveUpdatedAt();
  }

  function snapshotMetaForExport(): MetaSaveData {
    return hydrateMetaSave(cloneJson(meta.value));
  }

  function snapshotTestingForExport(): TestingFlags {
    return hydrateTestingFlags(cloneJson(testing.value));
  }

  function applyImportedMeta(imported: MetaSaveData) {
    meta.value = hydrateMetaSave(cloneJson(imported));
  }

  function createProfile(
    slot: ProfileSlotId,
    name?: string,
  ): { ok: boolean; error?: string } {
    if (profiles.value.slots[slot]) {
      return { ok: false, error: `Slot ${slot} is already occupied.` };
    }
    let resolvedName = defaultProfileName(slot);
    if (name !== undefined) {
      const check = validateProfileName(name);
      if (!check.ok) return check;
      resolvedName = check.name;
    }
    profiles.value.slots[slot] = createDefaultProfileRecord(slot, {
      name: resolvedName,
      devModeEnabled: false,
    });
    profiles.value.activeSlot = slot;
    recentAchievementUnlocks.value = [];
    syncDevMirrorFromActiveProfile();
    return { ok: true };
  }

  function switchProfile(slot: ProfileSlotId): boolean {
    if (!profiles.value.slots[slot]) return false;
    if (profiles.value.activeSlot === slot) return true;
    profiles.value.activeSlot = slot;
    recentAchievementUnlocks.value = [];
    syncDevMirrorFromActiveProfile();
    return true;
  }

  function renameProfile(
    slot: ProfileSlotId,
    newName: string,
  ): { ok: boolean; error?: string } {
    const rec = profiles.value.slots[slot];
    if (!rec) return { ok: false, error: `Slot ${slot} is empty.` };
    const check = validateProfileName(newName);
    if (!check.ok) return check;
    rec.name = check.name;
    rec.meta.lastUpdatedAt = new Date().toISOString();
    return { ok: true };
  }

  function deleteProfile(slot: ProfileSlotId): {
    ok: boolean;
    recreatedSlot1: boolean;
  } {
    if (!profiles.value.slots[slot]) {
      return { ok: false, recreatedSlot1: false };
    }
    const wasActive = profiles.value.activeSlot === slot;
    delete profiles.value.slots[slot];

    const remaining = PROFILE_SLOT_IDS.filter((s) =>
      Boolean(profiles.value.slots[s]),
    );
    if (remaining.length === 0) {
      profiles.value.slots[1] = createDefaultProfileRecord(1, {
        name: defaultProfileName(1),
        devModeEnabled: false,
      });
      profiles.value.activeSlot = 1;
      recentAchievementUnlocks.value = [];
      syncDevMirrorFromActiveProfile();
      return { ok: true, recreatedSlot1: true };
    }

    if (wasActive) {
      profiles.value.activeSlot = remaining[0]!;
      recentAchievementUnlocks.value = [];
      syncDevMirrorFromActiveProfile();
    }
    return { ok: true, recreatedSlot1: false };
  }

  function importProfileIntoSlot(
    slot: ProfileSlotId,
    payload: SavePayload,
    opts: {
      sourceVersion: 1 | 2;
      useIncomingName: boolean;
      switchToSlot?: boolean;
    },
  ): void {
    const existing = profiles.value.slots[slot];
    const incomingName = payload.profileName.trim();
    let resolvedName: string;
    if (existing) {
      resolvedName =
        opts.sourceVersion === 2 && opts.useIncomingName && incomingName
          ? validateProfileName(incomingName).ok
            ? incomingName
            : existing.name
          : existing.name;
    } else {
      resolvedName =
        opts.sourceVersion === 2 &&
        incomingName &&
        validateProfileName(incomingName).ok
          ? incomingName
          : defaultProfileName(slot);
    }

    const nextDevMode =
      opts.sourceVersion === 2
        ? Boolean(payload.devModeEnabled)
        : existing
          ? existing.devModeEnabled
          : false;
    const nextTesting =
      opts.sourceVersion === 2
        ? hydrateTestingFlags(cloneJson(payload.testing))
        : existing
          ? hydrateTestingFlags(cloneJson(existing.testing))
          : createDefaultTestingFlags();
    const nextRun =
      payload.run &&
      isValidRunState(payload.run) &&
      payload.run.phase !== "RUN_DEFEAT"
        ? cloneJson(payload.run)
        : null;

    profiles.value.slots[slot] = createDefaultProfileRecord(slot, {
      name: resolvedName,
      meta: hydrateMetaSave(cloneJson(payload.meta)),
      testing: nextTesting,
      devModeEnabled: nextDevMode,
      run: nextRun,
    });

    if (opts.switchToSlot || profiles.value.activeSlot === slot) {
      profiles.value.activeSlot = slot;
      recentAchievementUnlocks.value = [];
      syncDevMirrorFromActiveProfile();
    }
  }

  function resetAllSavedData() {
    const current = ensureActiveProfile();
    current.meta = createDefaultMeta();
    current.testing = createDefaultTestingFlags();
    current.run = null;
    // Preserve current.slot, current.name, and current.devModeEnabled
    touchSaveUpdatedAt();
    recentAchievementUnlocks.value = [];
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("ttr_meta_v1");
    }
  }

  const compendiumCompletionPct = computed(
    () => summarizeCompendiumUnlocks(hydrateMetaSave(meta.value)).percent,
  );

  return {
    profiles,
    activeSlot,
    activeProfile,
    profileSummaries,
    getProfileSlot,
    createProfile,
    switchProfile,
    renameProfile,
    deleteProfile,
    importProfileIntoSlot,
    meta,
    testing,
    activeRun,
    devModeRaw,
    devModeEnabled,
    effectiveUnlockAllCompendium,
    effectiveUnlockAllDifficultyTiers,
    effectiveUnlockAllSets,
    effectiveUnlockAllAchievements,
    recentAchievementUnlocks,
    prestigeUnlockedCount,
    areMythicsUnlocked,
    effectiveUnlockBeaconLockingInCombat,
    effectiveDisableBeaconShattering,
    effectiveDisableEverlasting,
    effectiveLockBossHp,
    effectiveLockPlayerHp,
    compendiumCompletionPct,
    scoringSpeedRate,
    animationSpeedRate,
    setPlaybackSpeed,
    setAnimationSpeed,
    setGridKeyLayout,
    cyclePlaybackSpeed,
    cycleAnimationSpeed,
    toggleMute,
    setSkipBossAnimation,
    toggleSkipBossAnimation,
    setHideBasicTooltips,
    toggleHideBasicTooltips,
    setUnlockAllDifficultyTiers,
    setUnlockAllSetsForPlaytest,
    setUnlockAllAchievementsForPlaytest,
    consumeAchievementToast,
    isAchievementUnlocked,
    unlockAchievement,
    lockAchievement,
    incrementAchievementStat,
    isCharmUnlocked,
    isBeaconUnlocked,
    setUnlockAllCompendiumEntries,
    setUnlockBeaconLockingInCombat,
    setDisableBeaconShattering,
    setDisableEverlasting,
    setLockBossHp,
    setLockPlayerHp,
    isTierUnlocked,
    isSetUnlocked,
    getSetHighestTierCleared,
    isCompendiumEntryUnlocked,
    discoverItem,
    discoverPieceUpgrades,
    incrementItemUsage,
    recordRunStart,
    recordRunProgress,
    recordRunVictory,
    recordRunEnd,
    snapshotMetaForExport,
    snapshotTestingForExport,
    applyImportedMeta,
    resetAllSavedData,
    touchSaveUpdatedAt,
  };
});
