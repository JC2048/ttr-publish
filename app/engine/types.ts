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
  | 'jagged'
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
export type VolatileId =
  | 'smoldering'
  | 'surging'
  | 'echoing'
  | 'splintering'
  | 'hasting'
  | 'cleansing'
  | 'overloading'
  | 'shattering'
  | 'gilding'
  | 'rewinding'
export type ActionActor = 'player' | 'enemy'
export type GridKeyLayout = 'default' | 'numpad' | 'magic_square' | 'chaotic'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'cursed'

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
  material?: MaterialId
  tempMaterial?: MaterialId
  engraving?: EngravingId
  volatileTrait?: VolatileId
  placedThisTurn?: boolean
  movedThisTurn?: boolean
  placedTurn?: number
  obsidianSurviveUsed?: boolean
  /** Plain JSON metadata for upgrade-specific counters. */
  runtime?: JsonRecord
}

export type CharmTag = 'everlasting' | 'rental'
export type BeaconTag = 'anchoring' | 'fragile'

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

export interface CombatState {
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
  misdirectionActive: boolean
  misdirectionUsedLastTurn: boolean
  enemyScoredLastTurn: boolean
  enemyHp: number
  enemyMaxHp: number
  aiDepth: number
  playerGauge: number
  enemyGauge: number
  queuedPlayerTurns: number
  playerSpeedSurgeRemaining: number
  instantAdvanceUsedThisSession: boolean
  extraTurnsFromAdvanceThisSession: number
  playerBaseSpeed: number
  playerBonusSpeedThisRound: number
  enemyBaseSpeed: number
  enemySpeedPenaltyTurns: number
  enemySlowActionsRemaining: number
  enemyChillStacks: number
  enemySlowPctUntilNextMove: number
  charge: number
  focalTriggeredCellsThisSession: CellIndex[]
  focalBatteryUsedThisSession: boolean
  crowningActiveThisSession: boolean
  kaleidoscopePendingRotate: boolean
  discardsRemaining: number
  solarDialLineId: string | null
  solarDialTurns: number
  consecutivePlayerActions: number
  enemyTurnsTakenThisRound: number
  gaugeAdvanceUsedThisScore: number
  scoringSessions: number
  forksThisRound: number
  runicTabletEngraving: EngravingId | null
  censorsSealUsedThisRound: boolean
  wipeCountThisFight: number
  wipeBasePlayerOverride: number | null
  wipeBossPctOverride: number | null
  fatigueActive: boolean
  weightedCoinPity: number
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

export interface ShopState {
  roundCleared: number
  itemOffers: ShopItemOffer[]
  packOffers: ShopPackOffer[]
  previewHand: PieceInstance[]
  rerollsUsed: number
  purchasesMade: number
  openPack: PackOpenState | null
  pendingTileDefId: string | null
  pendingBeaconDefId: string | null
  pendingBeaconTag: BeaconTag | null
}

export interface RoundClearSummary {
  round: number
  rentalUpkeep: number
  baseReward: number
  interestReward: number
  sessionBonusReward: number
  bonusReward: number
  totalReward: number
  overkillBanked: number
  isBossRound: boolean
  bossRuleCleared: string | null
  endOfRoundMessages: string[]
}

export interface RunState {
  version: 1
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
  victoryRecorded?: boolean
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
  | { type: 'PIECE_MUTATED'; cell: CellIndex; pieceUid: string; label: string; material?: MaterialId; bonusBase?: number; bonusMult?: number }
  | { type: 'TRIGGER_BADGE'; source: string; label: string; cell?: CellIndex; value?: number; tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count' }
  | { type: 'LINE_DETECTED'; lines: CompletedLine[]; forkMult: number }
  | { type: 'LINE_SCORED'; line: CompletedLine; base: number; mult: number; forkMult: number; globalMult: number; followUp: number; totalDamage: number }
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
  | { type: 'SCORE_STEP'; targetKind: 'piece' | 'tile' | 'beacon' | 'charm' | 'line'; cell?: CellIndex; lineId?: LineId; charmIndex?: number; source: string; label: string; tone: 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'count'; currentBase: number; currentMult: number; delta?: number }
  | { type: 'TRICK_USED'; defId: string; name: string }
  | { type: 'HAND_DISCARDED_ALL'; discardedUids: string[]; drawnUids: string[] }
  | { type: 'ITEM_SOLD'; kind: 'volatile' | 'trick' | 'charm' | 'beacon'; name: string; payout: number }
  | { type: 'BEACON_BROKEN'; lineId: LineId; defId: string; reason: string }
  | { type: 'BEACON_UPGRADED'; lineId: LineId; defId: string; level: number; progress: number; required: number }
  | { type: 'CHARGE_CHANGED'; delta: number; total: number; baseCap: number; maxCap: number; source: string; cell?: CellIndex }
  | { type: 'FOCAL_TRIGGERED'; cell: CellIndex; category: FocalCategory; level: 1 | 2 | 3 }
  | { type: 'BOARD_REWIND'; source: string }
  | { type: 'SHATTER_LINE_TRIGGERED'; lineId: LineId; cell: CellIndex }
  | { type: 'ENEMY_CHILLED'; stacks: number; source: string; cell?: CellIndex }
  | { type: 'ENEMY_PIECE_DESTROYED'; cell: CellIndex; pieceUid: string; source: string }
  | { type: 'ROUND_ENDED'; winner: 'player' | 'enemy'; reason: string }

export interface EngineActionResult {
  ok: boolean
  error?: string
  events: GameEvent[]
}
