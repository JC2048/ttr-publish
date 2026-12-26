import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_STAT_KEYS,
  MYTHIC_PRESTIGE_REQUIREMENT,
  getUnlockAchievementForBeacon,
  getUnlockAchievementForCharm,
  type AchievementStatKey
} from '~/data/achievements'
import { BEACONS } from '~/data/beacons'
import { BOSS_RULES } from '~/data/bosses'
import { CHARMS } from '~/data/charms'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { SET_ORDER } from '~/data/sets'
import { TILES } from '~/data/tiles'
import { TRICKS } from '~/data/tricks'
import { VOLATILES } from '~/data/volatiles'
import { syncDevCheats, syncUnlockStatus } from '~/engine/devCheats'
import { getCharmDef, getPieceUpgrade } from '~/engine/factories'
import { LINE_ORDER, type GridKeyLayout, type RunState, type SetId } from '~/engine/types'

export type PlaybackSpeed = '1x' | '2x' | '4x'

export function speedToRate(speed: PlaybackSpeed): number {
  if (speed === '4x') return 4
  if (speed === '2x') return 2
  return 1
}

export type CompendiumCategory =
  | 'materials'
  | 'engravings'
  | 'volatiles'
  | 'volatileVariants'
  | 'tiles'
  | 'beacons'
  | 'charms'
  | 'tricks'
  | 'bosses'

export interface LifetimeStats {
  runsPlayed: number
  runsWon: number
  maxRoundAchieved: number
  bestHit: number
  totalDamageDealt: number
  highestTierCleared: number | null
  currentWinStreak: number
  bestWinStreak: number
  fastestVictoryTurns: number | null
  biggestFork: number
  mostCoinsHeld: number
  linesScored: number
  forksTriggered: number
  wipesSurvived: number
  piecesPlaced: number
  volatilesConsumed: number
  tricksPlayed: number
  coinsSpent: number
  itemUsage: {
    charms: Record<string, number>
    beacons: Record<string, number>
    tiles: Record<string, number>
    tricks: Record<string, number>
  }
}

export interface CompendiumSave {
  unlocked: Record<CompendiumCategory, string[]>
  mastery: {
    charms: Record<string, number>
    beacons: Record<string, number>
    tiles: Record<string, number>
  }
}

export interface MetaSaveData {
  highestUnlockedTier: number
  unlockedSets: SetId[]
  setHighestTierCleared: Record<string, number>
  unlockedAchievements: string[]
  achievementStats: Record<AchievementStatKey, number>
  playbackSpeed: PlaybackSpeed
  animationSpeed: PlaybackSpeed
  skipBossAnimation: boolean
  muted: boolean
  gridKeyLayout: GridKeyLayout
  lastUpdatedAt: string | null
  stats: LifetimeStats
  compendium: CompendiumSave
}

export interface TestingFlags {
  unlockAllCompendiumEntries: boolean
  unlockAllDifficultyTiers: boolean
  unlockAllSetsForPlaytest: boolean
  unlockAllAchievementsForPlaytest: boolean
  unlockBeaconLockingInCombat: boolean
  disableBeaconShattering: boolean
  disableEverlasting: boolean
  lockBossHp: boolean
  lockPlayerHp: boolean
}

type LegacyMetaSaveData = MetaSaveData & {
  unlockAllTiersForPlaytest?: boolean
  unlockAllSetsForPlaytest?: boolean
}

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
      tricks: {}
    }
  }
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
      bosses: []
    },
    mastery: {
      charms: {},
      beacons: {},
      tiles: {}
    }
  }
}

function createDefaultAchievementStats(): Record<AchievementStatKey, number> {
  const stats = {} as Record<AchievementStatKey, number>
  for (const key of ACHIEVEMENT_STAT_KEYS) {
    stats[key] = 0
  }
  return stats
}

function createDefaultMeta(): MetaSaveData {
  return {
    highestUnlockedTier: 0,
    unlockedSets: ['standard'],
    setHighestTierCleared: {},
    unlockedAchievements: [],
    achievementStats: createDefaultAchievementStats(),
    playbackSpeed: '1x',
    animationSpeed: '1x',
    skipBossAnimation: false,
    muted: false,
    gridKeyLayout: 'default',
    lastUpdatedAt: null,
    stats: createDefaultStats(),
    compendium: createDefaultCompendium()
  }
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
}

function createDefaultTestingFlags(): TestingFlags {
  return {
    unlockAllCompendiumEntries: false,
    unlockAllDifficultyTiers: false,
    unlockAllSetsForPlaytest: false,
    unlockAllAchievementsForPlaytest: false,
    unlockBeaconLockingInCombat: false,
    disableBeaconShattering: false,
    disableEverlasting: false,
    lockBossHp: false,
    lockPlayerHp: false
  }
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export interface CompendiumUnlockSummary {
  unlockedCount: number
  totalCount: number
  percent: number
}

export function summarizeCompendiumUnlocks(meta: MetaSaveData): CompendiumUnlockSummary {
  const u = meta.compendium?.unlocked
  const stdMatIds = new Set(MATERIALS.filter(m => !getPieceUpgrade(m.id)?.volatileOnly).map(m => m.id))
  const stdEngIds = new Set(ENGRAVINGS.filter(e => !getPieceUpgrade(e.id)?.volatileOnly).map(e => e.id))
  const volIds = new Set(VOLATILES.map(v => v.id))
  const volVarIds = new Set([
    ...MATERIALS.filter(m => getPieceUpgrade(m.id)?.volatileOnly).map(m => m.id),
    ...ENGRAVINGS.filter(e => getPieceUpgrade(e.id)?.volatileOnly).map(e => e.id)
  ])
  const tileIds = new Set(TILES.map(t => t.id))
  const beaconIds = new Set(BEACONS.map(b => b.id))
  const charmIds = new Set(CHARMS.map(c => c.id))
  const trickIds = new Set(TRICKS.map(t => t.id))
  const bossIds = new Set(BOSS_RULES.map(b => b.id))

  const totalCount =
    stdMatIds.size + stdEngIds.size + volIds.size + volVarIds.size
    + tileIds.size + beaconIds.size + charmIds.size + trickIds.size + bossIds.size

  const unlockedCount =
    (u?.materials ?? []).filter(id => stdMatIds.has(id as never)).length
    + (u?.engravings ?? []).filter(id => stdEngIds.has(id as never)).length
    + (u?.volatiles ?? []).filter(id => volIds.has(id as never)).length
    + (u?.volatileVariants ?? []).filter(id => volVarIds.has(id as never)).length
    + (u?.tiles ?? []).filter(id => tileIds.has(id as never)).length
    + (u?.beacons ?? []).filter(id => beaconIds.has(id as never)).length
    + (u?.charms ?? []).filter(id => charmIds.has(id as never)).length
    + (u?.tricks ?? []).filter(id => trickIds.has(id as never)).length
    + (u?.bosses ?? []).filter(id => bossIds.has(id as never)).length

  return {
    unlockedCount,
    totalCount,
    percent: Math.round((unlockedCount / Math.max(1, totalCount)) * 100)
  }
}

export function hydrateMetaSave(raw: Partial<LegacyMetaSaveData> | null | undefined): MetaSaveData {
  const defaults = createDefaultMeta()
  const source = raw ?? {}
  const statsSource = source.stats ?? defaults.stats
  const unlockedSource = source.compendium?.unlocked
  const masterySource = source.compendium?.mastery
  const defaultUnlocked = defaults.compendium.unlocked

  const unlocked = { ...defaultUnlocked }
  for (const category of Object.keys(defaultUnlocked) as CompendiumCategory[]) {
    const list = unlockedSource?.[category]
    unlocked[category] = Array.isArray(list) ? [...list] : []
  }

  const rawAchStats = source.achievementStats
  const achievementStats = createDefaultAchievementStats()
  if (rawAchStats && typeof rawAchStats === 'object' && !Array.isArray(rawAchStats)) {
    for (const key of ACHIEVEMENT_STAT_KEYS) {
      const val = (rawAchStats as Partial<Record<AchievementStatKey, unknown>>)[key]
      if (typeof val === 'number' && Number.isFinite(val)) {
        achievementStats[key] = val
      }
    }
  }

  return {
    highestUnlockedTier: typeof source.highestUnlockedTier === 'number' ? source.highestUnlockedTier : 0,
    unlockedSets: Array.isArray(source.unlockedSets) && source.unlockedSets.length > 0
      ? [...source.unlockedSets]
      : ['standard'],
    setHighestTierCleared: source.setHighestTierCleared && typeof source.setHighestTierCleared === 'object' && !Array.isArray(source.setHighestTierCleared)
      ? { ...source.setHighestTierCleared }
      : {},
    unlockedAchievements: Array.isArray(source.unlockedAchievements)
      ? Array.from(new Set(source.unlockedAchievements.filter((id): id is string => typeof id === 'string')))
      : [],
    achievementStats,
    playbackSpeed: source.playbackSpeed === '1x' || source.playbackSpeed === '2x' || source.playbackSpeed === '4x'
      ? source.playbackSpeed
      : '1x',
    animationSpeed: source.animationSpeed === '1x' || source.animationSpeed === '2x' || source.animationSpeed === '4x'
      ? source.animationSpeed
      : '1x',
    skipBossAnimation: typeof source.skipBossAnimation === 'boolean' ? source.skipBossAnimation : false,
    muted: typeof source.muted === 'boolean' ? source.muted : false,
    gridKeyLayout: source.gridKeyLayout ?? 'default',
    lastUpdatedAt: isIsoTimestamp(source.lastUpdatedAt) ? source.lastUpdatedAt : null,
    stats: {
      ...defaults.stats,
      ...statsSource,
      itemUsage: {
        charms: { ...(statsSource.itemUsage?.charms ?? {}) },
        beacons: { ...(statsSource.itemUsage?.beacons ?? {}) },
        tiles: { ...(statsSource.itemUsage?.tiles ?? {}) },
        tricks: { ...(statsSource.itemUsage?.tricks ?? {}) }
      }
    },
    compendium: {
      unlocked,
      mastery: {
        charms: { ...(masterySource?.charms ?? {}) },
        beacons: { ...(masterySource?.beacons ?? {}) },
        tiles: { ...(masterySource?.tiles ?? {}) }
      }
    }
  }
}

export const useMetaStore = defineStore('meta', () => {
  const meta = useStorage<LegacyMetaSaveData>('ttr_meta_v2', createDefaultMeta(), undefined, {
    mergeDefaults: true
  })
  const testing = useStorage<TestingFlags>('ttr_testing_v1', createDefaultTestingFlags(), undefined, {
    mergeDefaults: true
  })

  // Ensure localStorage key "ttr_dev_mode" exists with default "0"
  if (typeof window !== 'undefined' && window.localStorage.getItem('ttr_dev_mode') === null) {
    window.localStorage.setItem('ttr_dev_mode', '0')
  }
  const devModeRaw = useStorage<string>('ttr_dev_mode', '0')
  const devModeEnabled = computed(() => devModeRaw.value === '1')

  // One-time lightweight migration from legacy ttr_meta_v1 if present
  if (typeof window !== 'undefined') {
    const legacyRaw = window.localStorage.getItem('ttr_meta_v1')
    if (legacyRaw && meta.value.stats.runsPlayed === 0 && meta.value.stats.maxRoundAchieved === 0) {
      try {
        const legacy = JSON.parse(legacyRaw) as Partial<{
          bestRound: number
          highScore: number
          playbackSpeed: PlaybackSpeed
          muted: boolean
          gridKeyLayout: GridKeyLayout
        }>
        if (typeof legacy.bestRound === 'number') meta.value.stats.maxRoundAchieved = legacy.bestRound
        if (typeof legacy.highScore === 'number') meta.value.stats.bestHit = legacy.highScore
        if (legacy.playbackSpeed === '1x' || legacy.playbackSpeed === '2x' || legacy.playbackSpeed === '4x') {
          meta.value.playbackSpeed = legacy.playbackSpeed
        }
        if (typeof legacy.muted === 'boolean') meta.value.muted = legacy.muted
        if (legacy.gridKeyLayout) meta.value.gridKeyLayout = legacy.gridKeyLayout
      } catch {
        // Ignore malformed legacy save
      }
    }
  }

  if (meta.value.unlockAllTiersForPlaytest) {
    testing.value.unlockAllDifficultyTiers = true
  }
  if (meta.value.unlockAllSetsForPlaytest) {
    testing.value.unlockAllSetsForPlaytest = true
  }
  meta.value = hydrateMetaSave(meta.value)

  if (typeof testing.value.unlockAllCompendiumEntries !== 'boolean') {
    testing.value.unlockAllCompendiumEntries = false
  }
  if (typeof testing.value.unlockAllDifficultyTiers !== 'boolean') {
    testing.value.unlockAllDifficultyTiers = false
  }
  if (typeof testing.value.unlockAllSetsForPlaytest !== 'boolean') {
    testing.value.unlockAllSetsForPlaytest = false
  }
  if (typeof testing.value.unlockAllAchievementsForPlaytest !== 'boolean') {
    testing.value.unlockAllAchievementsForPlaytest = false
  }
  if (typeof testing.value.unlockBeaconLockingInCombat !== 'boolean') {
    testing.value.unlockBeaconLockingInCombat = false
  }
  if (typeof testing.value.disableBeaconShattering !== 'boolean') {
    testing.value.disableBeaconShattering = false
  }
  if (typeof testing.value.disableEverlasting !== 'boolean') {
    testing.value.disableEverlasting = false
  }
  if (typeof testing.value.lockBossHp !== 'boolean') {
    testing.value.lockBossHp = false
  }
  if (typeof testing.value.lockPlayerHp !== 'boolean') {
    testing.value.lockPlayerHp = false
  }

  const effectiveUnlockAllCompendium = computed(() =>
    devModeEnabled.value && testing.value.unlockAllCompendiumEntries
  )
  const effectiveUnlockAllDifficultyTiers = computed(() =>
    devModeEnabled.value && testing.value.unlockAllDifficultyTiers
  )
  const effectiveUnlockAllSets = computed(() =>
    devModeEnabled.value && testing.value.unlockAllSetsForPlaytest
  )
  const effectiveUnlockAllAchievements = computed(() =>
    devModeEnabled.value && testing.value.unlockAllAchievementsForPlaytest
  )
  const recentAchievementUnlocks = ref<string[]>([])
  const prestigeUnlockedCount = computed(() =>
    ACHIEVEMENTS.filter(a => a.category === 'prestige' && meta.value.unlockedAchievements.includes(a.id)).length
  )
  const areMythicsUnlocked = computed(() =>
    effectiveUnlockAllAchievements.value || prestigeUnlockedCount.value >= MYTHIC_PRESTIGE_REQUIREMENT
  )
  const effectiveUnlockBeaconLockingInCombat = computed(() =>
    devModeEnabled.value && testing.value.unlockBeaconLockingInCombat
  )
  const effectiveDisableBeaconShattering = computed(() =>
    devModeEnabled.value && testing.value.disableBeaconShattering
  )
  const effectiveDisableEverlasting = computed(() =>
    devModeEnabled.value && testing.value.disableEverlasting
  )
  const effectiveLockBossHp = computed(() =>
    devModeEnabled.value && testing.value.lockBossHp
  )
  const effectiveLockPlayerHp = computed(() =>
    devModeEnabled.value && testing.value.lockPlayerHp
  )

  watch(
    [devModeEnabled, testing],
    () => {
      syncDevCheats(devModeEnabled.value, testing.value)
    },
    { deep: true, immediate: true }
  )

  function touchSaveUpdatedAt() {
    meta.value.lastUpdatedAt = new Date().toISOString()
  }

  const scoringSpeedRate = computed(() => speedToRate(meta.value.playbackSpeed))
  const animationSpeedRate = computed(() => speedToRate(meta.value.animationSpeed))

  function setPlaybackSpeed(speed: PlaybackSpeed) {
    meta.value.playbackSpeed = speed
    touchSaveUpdatedAt()
  }

  function setAnimationSpeed(speed: PlaybackSpeed) {
    meta.value.animationSpeed = speed
    touchSaveUpdatedAt()
  }

  function setGridKeyLayout(layout: GridKeyLayout) {
    meta.value.gridKeyLayout = layout
    touchSaveUpdatedAt()
  }

  function cyclePlaybackSpeed() {
    const order: PlaybackSpeed[] = ['1x', '2x', '4x']
    const idx = order.indexOf(meta.value.playbackSpeed)
    meta.value.playbackSpeed = order[(idx + 1) % order.length]!
    touchSaveUpdatedAt()
  }

  function cycleAnimationSpeed() {
    const order: PlaybackSpeed[] = ['1x', '2x', '4x']
    const idx = order.indexOf(meta.value.animationSpeed)
    meta.value.animationSpeed = order[(idx + 1) % order.length]!
    touchSaveUpdatedAt()
  }

  function toggleMute() {
    meta.value.muted = !meta.value.muted
    touchSaveUpdatedAt()
  }

  function setSkipBossAnimation(enabled: boolean) {
    meta.value.skipBossAnimation = enabled
    touchSaveUpdatedAt()
  }

  function toggleSkipBossAnimation() {
    meta.value.skipBossAnimation = !meta.value.skipBossAnimation
    touchSaveUpdatedAt()
  }

  function setUnlockAllDifficultyTiers(enabled: boolean) {
    testing.value.unlockAllDifficultyTiers = enabled
  }

  function setUnlockAllSetsForPlaytest(enabled: boolean) {
    testing.value.unlockAllSetsForPlaytest = enabled
  }

  function setUnlockAllAchievementsForPlaytest(enabled: boolean) {
    testing.value.unlockAllAchievementsForPlaytest = enabled
  }

  function consumeAchievementToast(id: string) {
    const idx = recentAchievementUnlocks.value.indexOf(id)
    if (idx >= 0) recentAchievementUnlocks.value.splice(idx, 1)
  }

  function isAchievementUnlocked(id: string): boolean {
    return meta.value.unlockedAchievements.includes(id)
  }

  function unlockAchievement(id: string): boolean {
    if (meta.value.unlockedAchievements.includes(id)) return false
    meta.value.unlockedAchievements.push(id)
    recentAchievementUnlocks.value.push(id)
    touchSaveUpdatedAt()
    return true
  }

  function lockAchievement(id: string): boolean {
    const idx = meta.value.unlockedAchievements.indexOf(id)
    if (idx < 0) return false
    meta.value.unlockedAchievements.splice(idx, 1)
    consumeAchievementToast(id)
    touchSaveUpdatedAt()
    return true
  }

  function incrementAchievementStat(key: AchievementStatKey, delta = 1): void {
    if (!Number.isFinite(delta) || delta === 0) return
    meta.value.achievementStats[key] = (meta.value.achievementStats[key] ?? 0) + delta
    const current = meta.value.achievementStats[key]
    for (const def of ACHIEVEMENTS) {
      if (def.statKey === key && typeof def.target === 'number' && current >= def.target) {
        unlockAchievement(def.id)
      }
    }
    touchSaveUpdatedAt()
  }

  function isCharmUnlocked(charmId: string): boolean {
    if (effectiveUnlockAllAchievements.value) return true
    if (getCharmDef(charmId)?.rarity === 'mythic') return areMythicsUnlocked.value
    const req = getUnlockAchievementForCharm(charmId)
    if (!req) return true
    return meta.value.unlockedAchievements.includes(req.id)
  }

  function isBeaconUnlocked(beaconId: string): boolean {
    if (effectiveUnlockAllAchievements.value) return true
    const req = getUnlockAchievementForBeacon(beaconId)
    if (!req) return true
    return meta.value.unlockedAchievements.includes(req.id)
  }

  watch(
    [devModeEnabled, testing, () => meta.value.unlockedAchievements],
    () => {
      syncUnlockStatus({
        isCharmUnlocked: (id) => isCharmUnlocked(id),
        isBeaconUnlocked: (id) => isBeaconUnlocked(id),
        areMythicsUnlocked: () => areMythicsUnlocked.value
      })
    },
    { deep: true, immediate: true }
  )

  function setUnlockAllCompendiumEntries(enabled: boolean) {
    testing.value.unlockAllCompendiumEntries = enabled
  }

  function setUnlockBeaconLockingInCombat(enabled: boolean) {
    testing.value.unlockBeaconLockingInCombat = enabled
  }

  function setDisableBeaconShattering(enabled: boolean) {
    testing.value.disableBeaconShattering = enabled
  }

  function setDisableEverlasting(enabled: boolean) {
    testing.value.disableEverlasting = enabled
  }

  function setLockBossHp(enabled: boolean) {
    testing.value.lockBossHp = enabled
  }

  function setLockPlayerHp(enabled: boolean) {
    testing.value.lockPlayerHp = enabled
  }

  function isTierUnlocked(tier: number, setId: SetId = 'standard'): boolean {
    if (effectiveUnlockAllDifficultyTiers.value) return true
    if (tier <= 6) return tier <= meta.value.highestUnlockedTier
    return (meta.value.setHighestTierCleared[setId] ?? -1) >= tier - 1
  }

  function isSetUnlocked(setId: SetId): boolean {
    if (effectiveUnlockAllSets.value) return true
    return meta.value.unlockedSets.includes(setId)
  }

  function getSetHighestTierCleared(setId: SetId): number | null {
    const val = meta.value.setHighestTierCleared[setId]
    return typeof val === 'number' ? val : null
  }

  function isCompendiumEntryUnlocked(category: CompendiumCategory, id: string): boolean {
    if (effectiveUnlockAllCompendium.value) return true
    const list = meta.value.compendium.unlocked[category]
    return Array.isArray(list) && list.includes(id)
  }

  function discoverItem(category: CompendiumCategory, id: string | null | undefined) {
    if (!id) return
    const list = meta.value.compendium.unlocked[category]
    if (!list.includes(id)) {
      list.push(id)
      touchSaveUpdatedAt()
    }
  }

  function discoverPieceUpgrades(piece: { material?: string; engraving?: string; volatileTrait?: string } | null | undefined) {
    if (!piece) return
    if (piece.material) {
      const def = getPieceUpgrade(piece.material)
      discoverItem(def?.volatileOnly ? 'volatileVariants' : 'materials', piece.material)
    }
    if (piece.engraving) {
      const def = getPieceUpgrade(piece.engraving)
      discoverItem(def?.volatileOnly ? 'volatileVariants' : 'engravings', piece.engraving)
    }
    if (piece.volatileTrait) {
      discoverItem('volatiles', piece.volatileTrait)
    }
  }

  function incrementItemUsage(category: 'charms' | 'beacons' | 'tiles' | 'tricks', id: string | null | undefined) {
    if (!id) return
    const map = meta.value.stats.itemUsage[category]
    map[id] = (map[id] ?? 0) + 1
    touchSaveUpdatedAt()
  }

  function recordRunStart() {
    meta.value.stats.runsPlayed += 1
    touchSaveUpdatedAt()
  }

  function recordRunProgress(run: RunState) {
    const s = meta.value.stats
    if (run.round > s.maxRoundAchieved) s.maxRoundAchieved = run.round
    if (run.bestSingleHit > s.bestHit) s.bestHit = run.bestSingleHit
    if (run.biggestFork > s.biggestFork) s.biggestFork = run.biggestFork
    if (run.mostCoinsHeld > s.mostCoinsHeld) s.mostCoinsHeld = run.mostCoinsHeld
    touchSaveUpdatedAt()
  }

  function recordRunVictory(run: RunState) {
    const s = meta.value.stats
    s.runsWon += 1
    s.currentWinStreak += 1
    if (s.currentWinStreak > s.bestWinStreak) s.bestWinStreak = s.currentWinStreak

    const setId: SetId = run.setId ?? 'standard'
    const tier = run.difficultyTier
    if (s.highestTierCleared === null || tier > s.highestTierCleared) {
      s.highestTierCleared = tier
    }
    if (tier >= meta.value.highestUnlockedTier && meta.value.highestUnlockedTier < 6) {
      meta.value.highestUnlockedTier = Math.min(6, tier + 1)
    }
    const prevSetBest = meta.value.setHighestTierCleared[setId] ?? -1
    if (tier > prevSetBest) {
      meta.value.setHighestTierCleared[setId] = tier
    }
    const setIdx = SET_ORDER.indexOf(setId)
    if (setIdx >= 0 && setIdx + 1 < SET_ORDER.length) {
      const nextSet = SET_ORDER[setIdx + 1]!
      if (!meta.value.unlockedSets.includes(nextSet)) {
        meta.value.unlockedSets.push(nextSet)
      }
    }
    if (s.fastestVictoryTurns === null || run.totalTurns < s.fastestVictoryTurns) {
      s.fastestVictoryTurns = run.totalTurns
    }

    // Stamp Mastery Badges for held Charms, Beacons, and Tiles
    for (const c of run.charms) {
      const prev = meta.value.compendium.mastery.charms[c.defId]
      if (prev === undefined || tier > prev) meta.value.compendium.mastery.charms[c.defId] = tier
      discoverItem('charms', c.defId)
    }
    for (const lineId of LINE_ORDER) {
      const b = run.beacons[lineId]
      if (!b) continue
      const prev = meta.value.compendium.mastery.beacons[b.defId]
      if (prev === undefined || tier > prev) meta.value.compendium.mastery.beacons[b.defId] = tier
      discoverItem('beacons', b.defId)
    }
    for (const t of run.tiles) {
      if (!t) continue
      const prev = meta.value.compendium.mastery.tiles[t.defId]
      if (prev === undefined || tier > prev) meta.value.compendium.mastery.tiles[t.defId] = tier
      discoverItem('tiles', t.defId)
    }

    recordRunProgress(run)
  }

  function recordRunEnd(run: RunState, wonBeforeDefeat: boolean) {
    const s = meta.value.stats
    s.totalDamageDealt += run.totalDamageDealt
    s.linesScored += run.totalLinesScored
    s.forksTriggered += run.forksTriggered
    s.wipesSurvived += run.wipesSurvived
    s.piecesPlaced += run.piecesPlaced
    s.volatilesConsumed += run.volatilesConsumed
    s.tricksPlayed += run.tricksPlayed
    s.coinsSpent += run.coinsSpent
    recordRunProgress(run)
    if (!wonBeforeDefeat) {
      s.currentWinStreak = 0
    }
    touchSaveUpdatedAt()
  }

  function snapshotMetaForExport(): MetaSaveData {
    return hydrateMetaSave(cloneJson(meta.value))
  }

  function applyImportedMeta(imported: MetaSaveData) {
    meta.value = hydrateMetaSave(cloneJson(imported))
  }

  function resetAllSavedData() {
    meta.value = createDefaultMeta()
    testing.value = createDefaultTestingFlags()
    touchSaveUpdatedAt()
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('ttr_meta_v1')
    }
  }

  const compendiumCompletionPct = computed(() => summarizeCompendiumUnlocks(hydrateMetaSave(meta.value)).percent)

  return {
    meta,
    testing,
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
    applyImportedMeta,
    resetAllSavedData,
    touchSaveUpdatedAt
  }
})
