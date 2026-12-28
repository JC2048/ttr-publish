import type { CharmShapeId } from '../composables/usePolygonShape'

export type CellIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export type LineId = 'R0' | 'R1' | 'R2' | 'C0' | 'C1' | 'C2' | 'D0' | 'D1'

export const LINE_ORDER: readonly LineId[] = ['R0', 'R1', 'R2', 'C0', 'C1', 'C2', 'D0', 'D1'] as const

export const STANDARD_LINES: Readonly<Record<LineId, readonly [CellIndex, CellIndex, CellIndex]>> = {
  R0: [0, 1, 2],
  R1: [3, 4, 5],
  R2: [6, 7, 8],
  C0: [0, 3, 6],
  C1: [1, 4, 7],
  C2: [2, 5, 8],
  D0: [0, 4, 8],
  D1: [2, 4, 6]
} as const

export const CORNER_CELLS: readonly CellIndex[] = [0, 2, 6, 8] as const
export const EDGE_CELLS: readonly CellIndex[] = [1, 3, 5, 7] as const

export type MaterialId = 'steel' | 'gold' | 'glass' | 'jade' | 'obsidian' | 'neon' | 'amber' | 'copper' | 'clear_jade' | 'fiberglass'
export type BeaconCategory = 'radiant' | 'vanguard' | 'kinetic' | 'fortune' | 'voltaic' | 'typeless'
export type FocalCategory = 'radiant' | 'vanguard' | 'kinetic' | 'fortune'

export interface FocalTileInfo {
  cell: CellIndex
  category: FocalCategory
  level: 1 | 2 | 3
  lines: LineId[]
  tied?: boolean
}

export type EngravingId =
  | 'blazing'
  | 'wandering'
  | 'vampiric'
  | 'anchored'
  | 'resonant'
  | 'spreading'
  | 'solitary'
  | 'homing'
  | 'crowning'
  | 'focusing'
  | 'empowering'
  | 'fated'
  | 'swift'
  | 'chilling'
  | 'destined'
  | 'seasoned'
  | 'warding'
export const VOLATILE_IDS = [
  'smoldering',
  'surging',
  'echoing',
  'splintering',
  'hasting',
  'cleansing',
  'guarding',
  'gilding',
  'rewinding'
] as const
export type VolatileId = (typeof VOLATILE_IDS)[number]
export type ActionActor = 'player' | 'enemy'
export type GridKeyLayout = 'default' | 'numpad' | 'magic_square' | 'chaotic'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic' | 'cursed'

export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }
export type JsonRecord = Record<string, JsonValue>

export interface VisualToken {
  icon: string
  bgClass: string
  borderClass: string
  iconColorClass: string
  badgeText?: string
  badgeColorClass?: string
  charmShape?: CharmShapeId
  mythicGlow?: boolean
  hideIcon?: boolean
}

export interface RngState {
  s: number
}

export interface PieceInstance {
  uid: string
  owner: 'player' | 'enemy'
  isAnchor?: boolean
  isVolatile?: boolean
  isVanishing?: boolean
  baseValue: number
  bonusBase: number
  bonusMult: number
  jadeMult?: number
  wanderingBase?: number
  material?: MaterialId
  tempMaterial?: MaterialId
  engraving?: EngravingId
  volatileTrait?: VolatileId
  placedThisTurn?: boolean
  movedThisTurn?: boolean
  placedTurn?: number
  obsidianSurviveUsed?: boolean
  disabledThisRound?: boolean
  temperCount?: number
  /** Plain JSON metadata for upgrade-specific counters. */
  runtime?: JsonRecord
}

export type CharmTag = 'everlasting' | 'rental'
export type BeaconTag = 'anchoring' | 'fragile'

export type CharmTrigger =
  | 'line'
  | 'fork'
  | 'place'
  | 'enhancement'
  | 'beacon'
  | 'currency'
  | 'tempo'
  | 'combat'
  | 'passive'

export type CharmEffect =
  | 'base'
  | 'mult'
  | 'retrigger'
  | 'currency'
  | 'action'
  | 'survival'
  | 'charge'
  | 'utility'

export const CHARM_TRIGGER_ORDER: readonly CharmTrigger[] = [
  'line',
  'fork',
  'place',
  'enhancement',
  'beacon',
  'currency',
  'tempo',
  'combat',
  'passive'
] as const

export const CHARM_EFFECT_ORDER: readonly CharmEffect[] = [
  'base',
  'mult',
  'retrigger',
  'currency',
  'action',
  'survival',
  'charge',
  'utility'
] as const

export const CHARM_TRIGGER_META: Readonly<Record<CharmTrigger, { label: string; bgClass: string; borderClass: string }>> = {
  line:        { label: 'Line',        bgClass: 'bg-np-sumi/90',      borderClass: 'border-np-shironezumi' },
  fork:        { label: 'Fork',        bgClass: 'bg-np-kachi/90',     borderClass: 'border-np-benimidori' },
  place:       { label: 'Place',       bgClass: 'bg-np-chitose/90',   borderClass: 'border-np-wakatake' },
  enhancement: { label: 'Enhancement', bgClass: 'bg-np-noshime/90',   borderClass: 'border-np-sora' },
  beacon:      { label: 'Beacon',      bgClass: 'bg-np-tetsukon/90',  borderClass: 'border-np-fuji' },
  currency:    { label: 'Currency',    bgClass: 'bg-np-kyara/90',     borderClass: 'border-np-yamabuki' },
  tempo:       { label: 'Tempo',       bgClass: 'bg-np-onando/90',    borderClass: 'border-np-rokusyoh' },
  combat:      { label: 'Combat',      bgClass: 'bg-np-kuwazome/90',  borderClass: 'border-np-imayoh' },
  passive:     { label: 'Passive',     bgClass: 'bg-np-keshizumi/90', borderClass: 'border-np-ainezumi' }
} as const

export const CHARM_EFFECT_META: Readonly<Record<CharmEffect, { label: string; iconColorClass: string }>> = {
  base:      { label: 'Base',      iconColorClass: 'text-np-sora' },
  mult:      { label: 'Mult',      iconColorClass: 'text-np-nadeshiko' },
  retrigger: { label: 'Retrigger', iconColorClass: 'text-np-usugaki' },
  currency:  { label: 'Currency',  iconColorClass: 'text-np-yamabuki' },
  action:    { label: 'Action',    iconColorClass: 'text-np-mizu' },
  survival:  { label: 'Survival',  iconColorClass: 'text-np-byakuroku' },
  charge:    { label: 'Charge',    iconColorClass: 'text-np-fuji' },
  utility:   { label: 'Utility',   iconColorClass: 'text-np-shironezumi' }
} as const

export function formatCharmCategory(def: { trigger: CharmTrigger; effect: CharmEffect }): string {
  return `Charm · ${CHARM_TRIGGER_META[def.trigger].label} · ${CHARM_EFFECT_META[def.effect].label}`
}

export interface OwnedItemState {
  uid: string
  defId: string
  level?: number
  upgradeProgress?: number
  charmTag?: CharmTag
  beaconTag?: BeaconTag
  paidCost?: number
  locked?: boolean
  brittleRoundsLeft?: number
  taxed?: boolean
  runtime: JsonRecord
}

export type AppPhase =
  | 'TITLE'
  | 'ROUND_PREP'
  | 'COMBAT'
  | 'ROUND_CLEAR'
  | 'SHOP'
  | 'PACK_OPEN'
  | 'RUN_VICTORY'
  | 'RUN_DEFEAT'

export type CombatSubPhase =
  | 'COMBAT_INIT'
  | 'PLAYER_INPUT'
  | 'RESOLVING_PLAYER_ACTION'
  | 'AI_THINKING'
  | 'RESOLVING_AI_ACTION'
  | 'RESOLVING_WIPE'
  | 'COMBAT_END'

export interface CompletedLine {
  id: string
  beaconLineId: LineId | null
  cells: [CellIndex, CellIndex, CellIndex]
  isDiagonal: boolean
  isTorus?: boolean
  isRefracted?: boolean
  isTrojan?: boolean
}

export interface WipePreview {
  bossDamage: number
  playerDamage: number
  blockedByAegis: boolean
  negatedBySmoke: boolean
  nextWipeNumber: number
  fatigueWillTrigger: boolean
}

export interface LastLineBreakdown {
  lineLabel: string
  lineCount: number
  base: number
  mult: number
  forkMult: number
  globalMult: number
  followUp: number
  totalDamage: number
  cells: CellIndex[]
}

export type SetId = 'standard' | 'gilded' | 'artisan' | 'clockwork' | 'mosaic' | 'alchemist'
export type SetPieceShape =
  | 'circle'
  | 'octagon'
  | 'rounded_square'
  | 'clockface'
  | 'checker_square'
  | 'reuleaux_triangle'

export interface ScoredLineSnapshot {
  lineId: LineId | null
  cells: CellIndex[]
  pieceMaterials: (MaterialId | null)[]
  allHaveMaterial: boolean
  allHaveEngraving: boolean
  pieceCount: number
  allVolatile: boolean
  allPlain: boolean
  engravedAmberCount: number
  allResonantOnAmplifying: boolean
  goldOnMintWithFortuneFocal: boolean
  allThreeTilesWatchedByVanguard: boolean
  engravingTriggersCount: number
  chargeAtStart: number
  chargeAtEnd: number
  upgradedInHandCount: number
  finishingMaterial: MaterialId | null
  handMaterials: (MaterialId | null)[]
  nonEmptyHandCount: number
  radiantLv3BeaconTriggers: number
  hasDisabledPiece?: boolean
}

export interface CombatState {
  setId: SetId
  round: number
  turn: number
  subPhase: CombatSubPhase
  grid: (PieceInstance | null)[]
  tiles: (OwnedItemState | null)[]
  beacons: Record<LineId, OwnedItemState | null>
  sealedCells: CellIndex[]
  crackedCells: CellIndex[]
  playerHp: number
  playerMaxHp: number
  aegisStacks: number
  smokeActive: boolean
  misdirectionStacks: number
  /** @deprecated Migrated to misdirectionStacks on load. */
  misdirectionActive?: boolean
  /** @deprecated No longer restricts back-to-back Misdirection. */
  misdirectionUsedLastTurn?: boolean
  enemyScoredLastTurn: boolean
  enemyHp: number
  enemyMaxHp: number
  aiDepth: number
  playerGauge: number
  enemyGauge: number
  enemyStaggerRemaining: number
  queuedPlayerTurns: number
  queuedEnemyTurns?: number
  playerSpeedSurgeRemaining: number
  playerBaseSpeed: number
  playerBonusSpeedThisRound: number
  enemyBaseSpeed: number
  enemySpeedPenaltyTurns: number
  enemySlowActionsRemaining: number
  enemyChillStacks: number
  enemySlowPctUntilNextMove: number
  spikeTileSlowActive?: boolean
  charge: number
  focalTriggeredCellsThisSession: CellIndex[]
  focalBatteryUsedThisSession: boolean
  crowningActiveThisSession: boolean
  sessionFocalCache?: Partial<Record<CellIndex, FocalTileInfo | null>>
  momentumFlareDoubledThisSession?: boolean
  pillarPinUsedThisSession?: boolean
  pillarPinUsedByUid?: string[]
  discardsRemaining: number
  solarDialLineId: string | null
  solarDialTurns: number
  sovereignNegatedThisFight?: boolean
  shroudClearedThisFight?: boolean
  titheDisabledCharmUid?: string | null
  minorBossDisabledByMask?: boolean
  tridentCrestLineId?: LineId | null
  tridentCrestScoredThisRound?: boolean
  spurredHeelActiveThisRound?: boolean
  paperLanternBurnedOut?: boolean
  consecutivePlayerActions: number
  enemyTurnsTakenThisRound: number
  gaugeAdvanceUsedThisScore: number
  scoringSessions: number
  focalTriggersThisRound: number
  forksThisRound: number
  runicTabletEngraving: EngravingId | null
  censorsSealUsedThisRound: boolean
  wipeCountThisFight: number
  wipeBasePlayerOverride: number | null
  wipeBossPctOverride: number | null
  fatigueActive: boolean
  lastScoredLineId: string | null
  lastPlacedCell: CellIndex | null
  lastPlacedBy: 'player' | 'enemy' | null
  scoredLineCountsThisRound: Record<string, number>
  drawPile: PieceInstance[]
  discardPile: PieceInstance[]
  hand: (PieceInstance | null)[]
  volatileTray: PieceInstance[]
  charms: OwnedItemState[]
  tricks: OwnedItemState[]
  lockedCharmUids: string[]
  coins: number
  capUsage: Record<string, number>
  difficultyTier: number
  chronophageStacks: number
  bossRule: string | null
  pendingHomingMaterial: MaterialId | null
  guaranteedRareShopSlot: boolean
  bestSingleHit: number
  lastLine: LastLineBreakdown | null
  usedOnlyPlainPiecesThisFight?: boolean
  usedOnlyVolatilesThisFight?: boolean
  obsidianSurvivesThisCombat?: number
  damageBlockedThisCombat?: number
  goldCoinsEarnedThisCombat?: number
  fullChargeReachedThisCombat?: number
  friendlyRollsPassedThisCombat?: number
  friendlyRollsFailedThisCombat?: number
  friendlyRollsPassedAccounted?: number
  friendlyRollsFailedAccounted?: number
  discardsUsedThisRound?: number
  volatilesPlayedThisTurn?: number
  tricksPlayedThisTurn?: number
  retriggersThisSession?: number
  coinsEarnedThisRound?: number
  paperLanternBurnedThisSession?: boolean
  copperOutOfLineTileTriggered?: boolean
  copperChainTilesThisScore?: number
  conveyorToConveyorTriggered?: boolean
  fossilizedNineAmberTriggered?: boolean
  liveWireTriggered?: boolean
  machGridTriggered?: boolean
  maxChargeHeldThisCombat?: number
  maxRadiantLv3TriggersInSession?: number
  defeatedDuringAiTurn?: boolean
  tookHpDamageThisCombat?: boolean
  forgeChargeCapBonus?: number
  lineSnapshotsThisAction?: ScoredLineSnapshot[]
}

export interface ShopItemOffer {
  uid: string
  kind: 'charm' | 'beacon' | 'trick'
  defId: string
  price: number
  rarity: Rarity
  sold: boolean
  charmTag?: CharmTag
  beaconTag?: BeaconTag
  locked?: boolean
  brittleRoundsLeft?: number
  taxed?: boolean
}

export type PackKind =
  | 'piece'
  | 'large_piece'
  | 'volatile'
  | 'large_volatile'
  | 'tile'
  | 'large_tile'
  | 'beacon'
  | 'charm'
  | 'rare_charm'
  | 'general_tricks'
  | 'big_tricks'
  | 'upgrade_tricks'

export interface ShopPackOffer {
  uid: string
  packKind: PackKind
  price: number
  sold: boolean
}

export interface PackOption {
  uid: string
  kind: 'new_permanent_piece' | 'volatile_piece' | 'tile' | 'beacon' | 'charm' | 'trick'
  defId: string
  label: string
  piece?: PieceInstance
  charmTag?: CharmTag
  beaconTag?: BeaconTag
}

export interface PackOpenState {
  packUid: string
  packKind: PackKind
  options: PackOption[]
  picksRemaining: number
}

export type ForgeSectionKind =
  | 'pack_discount'
  | 'incinerator'
  | 'beacon_calibration'
  | 'beacon_enhancement'
  | 'piece_tempering'
  | 'permanent_speed'
  | 'duplicator'
  | 'purifier'
  | 'overload_vault'
  | 'blood_temper'
  | 'great_magician'

export type GreatMagicianSpellId =
  | 'convert_hand_engraving'
  | 'convert_hand_material'
  | 'randomize_half_bag'
  | 'destroy_hand_for_coins'
  | 'fill_trays'
  | 'create_rare_charm'
  | 'create_everlasting_mythic'
  | 'grand_duplication'
  | 'mosaic_surge'
  | 'constellation_rite'
  | 'phantasm'

export interface ForgeSlotState {
  uid: string
  kind: ForgeSectionKind
  usedCount: number
  maxUses: number
  rerolled: boolean
  packKind?: PackKind
  packPrice?: number
  spellId?: GreatMagicianSpellId
}

export interface ForgeUsePayload {
  pieceUid?: string
  temperMode?: 'base' | 'mult'
  targetBeaconLine?: LineId
  purifyKind?: 'charm' | 'beacon'
  purifyUid?: string
}

export interface ShopState {
  roundCleared: number
  itemOffers: ShopItemOffer[]
  packOffers: ShopPackOffer[]
  previewHand: PieceInstance[]
  forgeSlots: ForgeSlotState[]
  forgeRerolled?: boolean
  rerollsUsed: number
  purchasesMade: number
  openPack: PackOpenState | null
  pendingTileDefId: string | null
  pendingBeaconDefId: string | null
  pendingBeaconTag: BeaconTag | null
  pendingBeaconOfferUid?: string | null
  pendingBeaconPrice?: number | null
  consecutiveRerolls?: number
  spentThisVisit?: number
  seenPackCharmIds?: string[]
}

export interface RoundClearSummary {
  round: number
  rentalUpkeep: number
  baseReward: number
  interestReward: number
  sessionBonusReward: number
  bonusReward: number
  noDamageBonus?: number
  staticCoinReward?: number
  totalReward: number
  overkillBanked: number
  isBossRound: boolean
  bossRuleCleared: string | null
  endOfRoundMessages: string[]
}

export interface RunState {
  version: 1
  setId: SetId
  seed: number
  rngState: RngState
  uidCounter: number
  phase: AppPhase
  round: number
  isEndless: boolean
  difficultyTier: number
  playerHp: number
  playerMaxHp: number
  coins: number
  permanentBag: PieceInstance[]
  volatileTray: PieceInstance[]
  tiles: (OwnedItemState | null)[]
  beacons: Record<LineId, OwnedItemState | null>
  charms: OwnedItemState[]
  tricks: OwnedItemState[]
  bossSchedule: Record<number, string>
  chaoticGridKeyMap: number[]
  momentumBank: number
  bankedFreeRerolls: number
  wholesaleDiscounts: number
  wholesaleBonusSlots: number
  bestSingleHit: number
  totalDamageDealt: number
  totalLinesScored: number
  totalTurns: number
  biggestFork: number
  mostCoinsHeld: number
  forksTriggered: number
  wipesSurvived: number
  piecesPlaced: number
  volatilesConsumed: number
  tricksPlayed: number
  coinsSpent: number
  solarDialLineId?: string | null
  solarDialTurns?: number
  victoryRecorded?: boolean
  tookHpDamageThisRun?: boolean
  maxCharmsHeldThisRun?: number
  tilesInstalledThisRun?: boolean
  enemyPiecesDestroyedUnscoredThisRun?: number
  piecesDestroyedOrVanishedThisRun?: number
  engravingImbuesThisRun?: number
  scoredStandardLinesThisRun?: LineId[]
  focalTypesTriggeredThisRun?: FocalCategory[]
  friendlyRollsPassedThisRun?: number
  forgeSpeedBonus?: number
  forgeSpeedPurchases?: number
  forgeChargeCapBonus?: number
  bloodTemperStacks?: number
  combat: CombatState | null
  shop: ShopState | null
  lastRoundClear: RoundClearSummary | null
}

export type TrickTargetMode =
  | 'NONE'
  | 'ENEMY_CELL'
  | 'TWO_OCCUPIED_CELLS'
  | 'HAND_PIECE'
  | 'BAG_PIECE'
  | 'TILE_CELL'

export interface TrickTargetPayload {
  cell?: CellIndex
  cells?: [CellIndex, CellIndex]
  pieceUid?: string
}

export type GameEvent =
  | { type: 'COMBAT_STARTED'; round: number; enemyMaxHp: number; aiDepth: number; bossRule: string | null }
  | { type: 'ANCHOR_SPAWNED'; cell: CellIndex }
  | { type: 'PIECE_DRAWN'; pieceUid: string; slotIndex?: number }
  | { type: 'PIECE_PLACED'; owner: 'player' | 'enemy'; cell: CellIndex; pieceUid: string }
  | { type: 'PIECE_MOVED'; from: CellIndex; to: CellIndex; pieceUid: string; reason: string }
  | { type: 'PIECE_MUTATED'; cell: CellIndex; pieceUid: string; label: string; material?: MaterialId; engraving?: EngravingId; bonusBase?: number; bonusMult?: number }
  | { type: 'TRIGGER_BADGE'; source: string; label: string; cell?: CellIndex; value?: number; tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count' }
  | { type: 'LINE_DETECTED'; lines: CompletedLine[]; forkMult: number; baseLineMult: number }
  | { type: 'LINE_SCORED'; line: CompletedLine; lineCount: number; base: number; mult: number; forkMult: number; globalMult: number; followUp: number; totalDamage: number }
  | { type: 'ENEMY_DAMAGED'; amount: number; remainingHp: number; source: string; cell?: CellIndex }
  | { type: 'PLAYER_DAMAGED'; amount: number; remainingHp: number; source: string; blockedByAegis?: boolean }
  | { type: 'PLAYER_HEALED'; amount: number; remainingHp: number; source: string }
  | { type: 'AEGIS_GAINED'; total: number; source: string }
  | { type: 'COINS_CHANGED'; delta: number; total: number; source: string }
  | { type: 'PIECE_CLEARED'; cell: CellIndex; pieceUid: string; reason: 'score' | 'wipe' | 'trick' | 'boss' }
  | { type: 'PIECE_SHATTERED'; pieceUid: string; reason: string }
  | { type: 'VOLATILE_GAINED'; pieceUid: string; source: string }
  | { type: 'VOLATILE_FIZZLED'; source: string }
  | { type: 'FATIGUE_ACTIVE'; reason: 'wipe' | 'turn' }
  | { type: 'BOARD_WIPED'; wipeNumber: number; bossDamage: number; playerDamage: number }
  | { type: 'BOSS_EVENT'; bossRule: string; message: string; cell?: CellIndex }
  | { type: 'TURN_CHANGED'; turn: number; next: 'player' | 'enemy' }
  | { type: 'GAUGE_ADVANCED'; playerGauge: number; enemyGauge: number; nextActor: ActionActor; nextQueue: ActionActor[] }
  | { type: 'GAUGE_MODIFIED'; target: ActionActor; delta: number; value: number; source: string; cell?: CellIndex }
  | { type: 'SCORE_STEP'; targetKind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'; cell?: CellIndex; popupCell?: CellIndex; beaconName?: string; lineId?: LineId; charmIndex?: number; source: string; label: string; tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count'; currentBase: number; currentMult: number; delta?: number }
  | { type: 'SCORE_LOG_COMMITTED'; sessionNode: ScoreLogNode }
  | { type: 'TRICK_USED'; defId: string; name: string }
  | { type: 'HAND_DISCARDED_ALL'; discardedUids: string[]; drawnUids: string[] }
  | { type: 'ITEM_SOLD'; kind: 'volatile' | 'trick' | 'charm' | 'beacon'; name: string; payout: number }
  | { type: 'BEACON_BROKEN'; lineId: LineId; defId: string; reason: string }
  | { type: 'BEACON_UPGRADED'; lineId: LineId; defId: string; level: number; progress: number; required: number }
  | { type: 'CHARGE_CHANGED'; delta: number; total: number; baseCap: number; maxCap: number; source: string; cell?: CellIndex }
  | { type: 'FOCAL_TRIGGERED'; cell: CellIndex; category: FocalCategory; level: 1 | 2 | 3 }
  | { type: 'BOARD_REWIND'; source: string }
  | { type: 'ENEMY_CHILLED'; stacks: number; source: string; cell?: CellIndex }
  | { type: 'ENEMY_PIECE_DESTROYED'; cell: CellIndex; pieceUid: string; source: string }
  | { type: 'ROUND_ENDED'; winner: 'player' | 'enemy'; reason: string }

export type ScoreLogCategory =
  | 'session' | 'line' | 'group' | 'piece' | 'retrigger'
  | 'tile' | 'copper_tile' | 'focal' | 'beacon_piece'
  | 'beacon_line' | 'charm' | 'boss' | 'fork'

export interface ScoreLogNode {
  id: string
  category: ScoreLogCategory
  label: string
  sourceId?: string
  deltaBase?: number
  deltaMult?: number
  mulMult?: number
  followUp?: number
  sideEffects?: string[]
  snapshotBase?: number
  snapshotMult?: number
  snapshotForkMult?: number
  balancedFromBase?: number
  balancedFromMult?: number
  totalDamage?: number
  isFork?: boolean
  defaultExpanded?: boolean
  children?: ScoreLogNode[]
}

export function formatMult(mult: number): string {
  if (!Number.isFinite(mult)) return '0'
  if (Math.abs(mult) >= 100) return String(Math.round(mult))
  if (Math.abs(mult) >= 10) return Number(mult.toFixed(1)).toString()
  return Number(mult.toFixed(2)).toString()
}

/**
 * Floors `value` to `sigFigs` significant digits in scientific notation (e.g. 1.23e5, 1e5, 1.234e10).
 */
export function formatSciFloor(value: number, sigFigs: number): string {
  if (!Number.isFinite(value)) return '∞'
  if (value === 0) return '0'
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  // Small epsilon prevents 100000 from flooring to 9.99e4 due to log10 float drift
  const exp = Math.floor(Math.log10(abs) + 1e-12)
  const scale = Math.pow(10, exp - (sigFigs - 1))
  const flooredMantissa = Math.floor((abs / scale) + 1e-9) / Math.pow(10, sigFigs - 1)
  const decimals = Math.max(0, sigFigs - 1)
  return `${sign}${flooredMantissa.toFixed(decimals)}e${exp}`
}

/** More than 5 digits (>= 1e5): 3 sig fig scientific floored (1.23e5). */
export function formatScoreNumber(value: number): string {
  if (!Number.isFinite(value)) return '∞'
  if (Math.abs(value) >= 1e5) return formatSciFloor(value, 3)
  return formatMult(value)
}

/** More than 5 digits (>= 1e5): 1 sig fig scientific floored (1e5) for compact growth badges. */
export function formatCompactGrowth(value: number): string {
  if (!Number.isFinite(value)) return '∞'
  if (Math.abs(value) >= 1e5) return formatSciFloor(value, 1)
  return String(Number(value.toFixed(2)))
}

/** More than 10 digits (>= 1e10): 4 sig fig scientific floored (1.234e10) for Boss HP & Log total damage. */
export function formatLargeDamage(value: number): string {
  if (!Number.isFinite(value)) return '∞'
  if (Math.abs(value) >= 1e10) return formatSciFloor(value, 4)
  return Math.floor(value).toLocaleString('en-US')
}

export interface EngineActionResult {
  ok: boolean
  error?: string
  events: GameEvent[]
}
