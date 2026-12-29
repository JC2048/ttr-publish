import type { GameConfig } from "./config";
import type { KeywordId } from "../data/keywords";
import { CHARM_EFFECT_META, CHARM_TRIGGER_META } from "./types";
import type {
  BeaconCategory,
  CellIndex,
  CharmEffect,
  CharmTrigger,
  CombatState,
  CompletedLine,
  EngravingId,
  GameEvent,
  JsonRecord,
  LineId,
  MaterialId,
  OwnedItemState,
  PieceInstance,
  Rarity,
  RngState,
  RunState,
  TrickTargetMode,
  TrickTargetPayload,
  TypedBeaconCategory,
  VisualToken,
  VolatileId,
} from "./types";

export interface HookBaseCtx {
  run: RunState;
  state: CombatState;
  config: GameConfig;
  rngState: RngState;
  events: GameEvent[];
  isPrismCopy?: boolean;
  actorUid?: string;
}

export interface ScorePieceCtx extends HookBaseCtx {
  line: CompletedLine;
  cell: CellIndex;
  piece: PieceInstance;
  hasGuidingStar: boolean;
  guidingStarRolls: number;
  isCompletingPiece: boolean;
  addBase: (amount: number, source: string) => void;
  addMult: (amount: number, source: string) => void;
  mulMult: (factor: number, source: string) => void;
  addFollowUp: (amount: number, source: string) => void;
  healPlayer: (amount: number, source: string) => void;
  gainAegis: (amount: number, source: string) => void;
  triggerInternalPieceRetrigger: (flagKey: string, source: string) => void;
  triggerInternalTileRetrigger: (flagKey: string, source: string) => void;
}

export interface ScoreLineCtx extends HookBaseCtx {
  line: CompletedLine;
  lineCount: number;
  pieces: { cell: CellIndex; piece: PieceInstance }[];
  triggeredCell?: CellIndex;
  addBase: (amount: number, source: string) => void;
  addMult: (amount: number, source: string) => void;
  mulMult: (factor: number, source: string) => void;
  addFollowUp: (amount: number, source: string) => void;
  healPlayer: (amount: number, source: string) => void;
  gainAegis: (amount: number, source: string) => void;
}

export interface ScoreSessionCtx extends HookBaseCtx {
  lines: CompletedLine[];
  lineCount: number;
  scoredCells: CellIndex[];
  engravingTriggersCount: number;
  addBase: (amount: number, source: string) => void;
  addMult: (amount: number, source: string) => void;
  mulMult: (factor: number, source: string) => void;
  addFollowUp: (amount: number, source: string) => void;
  healPlayer: (amount: number, source: string) => void;
  gainAegis: (amount: number, source: string) => void;
}

export interface PiecePlacedCtx extends HookBaseCtx {
  cell: CellIndex;
  piece: PieceInstance;
  source: "hand" | "volatile";
}

export interface PieceClearedCtx extends HookBaseCtx {
  cell: CellIndex;
  piece: PieceInstance;
  reason: "score" | "wipe";
}

export interface LineClearedCtx extends HookBaseCtx {
  line: CompletedLine;
  clearedPieces: { cell: CellIndex; piece: PieceInstance }[];
}

export interface EnemyPlacedCtx extends HookBaseCtx {
  cell: CellIndex;
  piece: PieceInstance;
}

export interface BoardWipeCtx extends HookBaseCtx {
  wipeNumber: number;
  playerDamageTaken: number;
}

export interface RoundEndCtx {
  run: RunState;
  config: GameConfig;
  rngState: RngState;
  item: OwnedItemState;
  isBossRound: boolean;
  messages: string[];
}

export interface ShopEnterCtx {
  run: RunState;
  config: GameConfig;
  rngState: RngState;
  item: OwnedItemState;
}

export interface PieceUpgradeDef {
  id: MaterialId | EngravingId | VolatileId;
  slot: "material" | "engraving" | "volatile";
  name: string;
  category: string;
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  visual: VisualToken;
  isWildMaterial?: boolean;
  survivesFirstClearOrWipe?: boolean;
  cannotCompleteLine?: boolean;
  triggersConnectedCopperTiles?: boolean;
  excludeFromVolatile?: boolean;
  volatileOnly?: boolean;
  cannotShatter?: boolean;
  isPlainRect?: boolean;
  skipsTurnConsumption?: boolean;
  triggersOverloadBeacons?: boolean;
  triggersBoardRewind?: boolean;
  onPiecePlaced?: (ctx: PiecePlacedCtx) => void;
  onScore?: (ctx: ScorePieceCtx) => void;
  onLineScoreFinal?: (
    ctx: ScoreLineCtx,
    finalDamage: number,
    pieceCell: CellIndex,
    piece: PieceInstance,
  ) => void;
  onPieceCleared?: (ctx: PieceClearedCtx) => void;
}

export interface TileDef {
  id: string;
  name: string;
  category: string;
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  cost: number;
  visual: VisualToken;
  preventsGlassShatter?: boolean;
  initRuntime?: () => JsonRecord;
  onPiecePlaced?: (ctx: PiecePlacedCtx, item: OwnedItemState) => void;
  onScorePiece?: (ctx: ScorePieceCtx, item: OwnedItemState) => void;
  onEnemyPlaced?: (ctx: EnemyPlacedCtx, item: OwnedItemState) => void;
  onLineCleared?: (ctx: LineClearedCtx, item: OwnedItemState) => void;
  getLiveBadge?: (item: OwnedItemState) => string | undefined;
  isDormant?: (item: OwnedItemState, state: CombatState) => boolean;
}

export interface BeaconDef {
  id: string;
  name: string;
  beaconCategory: BeaconCategory;
  category: string;
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  rarity: Rarity;
  cost: number;
  copyable: boolean;
  isMechanic?: boolean;
  grantsGuidingStar?: boolean;
  visual: VisualToken;
  initRuntime?: () => JsonRecord;
  getExternalRetriggerCount?: (
    line: CompletedLine,
    cell: CellIndex,
    pieceIndexInLine: number,
    item: OwnedItemState,
    state: CombatState,
    effectiveLevel: number,
  ) => number;
  getSpeedModifiers?: (
    state: CombatState,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => { playerSpeed?: number; enemySpeed?: number };
  onPiecePlaced?: (
    ctx: PiecePlacedCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  onScorePiece?: (
    ctx: ScorePieceCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  onPieceScoredOnLine?: (
    ctx: ScoreLineCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
    cell: CellIndex,
    piece: PieceInstance,
  ) => void;
  onScoreLine?: (
    ctx: ScoreLineCtx,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  onEnemyPlaced?: (
    ctx: EnemyPlacedCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  onPostClear?: (
    ctx: LineClearedCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  onBoardWipe?: (
    ctx: BoardWipeCtx,
    lineId: LineId,
    item: OwnedItemState,
    effectiveLevel: number,
  ) => void;
  getLiveBadge?: (item: OwnedItemState) => string | undefined;
}

export type CharmVisualInput = Pick<
  VisualToken,
  "icon" | "badgeText" | "badgeColorClass" | "charmShape" | "hideIcon"
> &
  Partial<Pick<VisualToken, "bgClass" | "borderClass" | "iconColorClass">>;

export interface CharmDef {
  id: string;
  name: string;
  trigger: CharmTrigger;
  effect: CharmEffect;
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  rarity: Rarity;
  cost: number;
  copyable: boolean;
  blacklistedForCopy?: boolean;
  allowDuplicates?: boolean;
  enablesTorus?: boolean;
  enablesBentPrism?: boolean;
  enablesDoubleAgent?: boolean;
  trayCapBonus?: number;
  discardBonus?: number;
  forkBonusAdd?: number;
  damageCap?: number;
  interestStepOverride?: number;
  negatesBossSealCrackLock?: boolean;
  amberEngravingRetriggers?: number;
  firstEngravingRetrigger?: boolean;
  jadeGrowthMult?: number;
  clearJadeRoundMult?: number;
  signalRegistryBoost?: boolean;
  visual: VisualToken;
  initRuntime?: () => JsonRecord;
  getSellValue?: (item: OwnedItemState, config: GameConfig) => number;
  onCombatStart?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onPiecePlaced?: (ctx: PiecePlacedCtx, item: OwnedItemState) => void;
  onPieceLostProtected?: (
    ctx: HookBaseCtx & {
      cell: CellIndex;
      piece: PieceInstance;
      reason: "score" | "wipe";
    },
    item: OwnedItemState,
  ) => void;
  onEnemyTurnTaken?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onEnemyLineScored?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onTurnElapsed?: (
    ctx: HookBaseCtx,
    item: OwnedItemState,
    actor: "player" | "enemy",
  ) => void;
  onTrickPlayed?: (
    ctx: {
      run: RunState;
      state: CombatState | null;
      config: GameConfig;
      rngState: RngState;
      events?: GameEvent[];
    },
    item: OwnedItemState,
  ) => void;
  onEngravingApplied?: (ctx: {
    run: RunState;
    state: CombatState | null;
    item: OwnedItemState;
    events?: GameEvent[];
  }) => void;
  onGlassShattered?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onEnemyRemovedUnscored?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onEnemyRemoved?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onShopReroll?: (ctx: ShopEnterCtx) => void;
  onConsecutivePlayerTurns?: (ctx: HookBaseCtx, item: OwnedItemState) => void;
  onItemSold?: (ctx: {
    run: RunState;
    state: CombatState | null;
    item: OwnedItemState;
    kind: "volatile" | "trick" | "charm" | "beacon";
    events?: GameEvent[];
  }) => void;
  getSpeedModifiers?: (
    state: CombatState,
    item: OwnedItemState,
  ) => { playerSpeed?: number; enemySpeed?: number };
  onScoreLine?: (ctx: ScoreLineCtx, item: OwnedItemState) => void;
  onScoringSession?: (ctx: ScoreSessionCtx, item: OwnedItemState) => void;
  onScorePiece?: (ctx: ScorePieceCtx, item: OwnedItemState) => void;
  onBeaconTriggered?: (
    ctx: ScoreLineCtx,
    beaconItem: OwnedItemState,
    beaconDef: BeaconDef,
    effectiveLevel: number,
    charmItem: OwnedItemState,
  ) => void;
  onSameTypeBeaconsTriggered?: (
    ctx: ScoreSessionCtx,
    category: TypedBeaconCategory,
    charmItem: OwnedItemState,
  ) => void;
  onDiscardAll?: (
    ctx: HookBaseCtx & { discardedPieces: PieceInstance[] },
    item: OwnedItemState,
  ) => void;
  onPlayerDamaged?: (ctx: {
    state: CombatState;
    config: GameConfig;
    events: GameEvent[];
    item: OwnedItemState;
    damageTaken: number;
    actorUid?: string;
    isPrismCopy?: boolean;
  }) => void;
  onActionAdvance?: (ctx: HookBaseCtx, charmItem: OwnedItemState) => void;
  onFortuneBeaconCoins?: (
    ctx: HookBaseCtx,
    coinsGained: number,
    charmItem: OwnedItemState,
  ) => void;
  getExternalRetriggerCount?: (
    line: CompletedLine,
    cell: CellIndex,
    pieceIndexInLine: number,
    item: OwnedItemState,
    state: CombatState,
  ) => number;
  onVolatileScoredClear?: (ctx: PieceClearedCtx, item: OwnedItemState) => void;
  onBoardWipe?: (ctx: BoardWipeCtx, item: OwnedItemState) => void;
  onRoundEnd?: (ctx: RoundEndCtx) => void;
  onShopEnter?: (ctx: ShopEnterCtx) => void;
  onShopExit?: (ctx: ShopEnterCtx) => void;
  onPackSkipped?: (ctx: ShopEnterCtx) => void;
  getLiveBadge?: (item: OwnedItemState) => string | undefined;
}

export type TrickGroup = "utility";

export interface TrickDef {
  id: string;
  name: string;
  category: string;
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  rarity: Rarity;
  cost: number;
  trickGroup: TrickGroup;
  targetMode: TrickTargetMode;
  usableInShop?: boolean;
  visual: VisualToken;
  canUse: (
    run: RunState,
    target?: TrickTargetPayload,
  ) => { ok: boolean; reason?: string };
  execute: (
    ctx: HookBaseCtx,
    target?: TrickTargetPayload,
  ) => { ok: boolean; error?: string };
  executeInShop?: (
    run: RunState,
    target?: TrickTargetPayload,
  ) => { ok: boolean; error?: string };
}

export interface BossRoundEntry {
  round: number;
  label: string;
  isBoss: boolean;
  tier?: 1 | 2 | 3 | 4;
  baseHp: number;
  aiDepth: number;
}

export interface BossRuleDef {
  id: string;
  name: string;
  bossClass: "minor" | "major";
  description: string;
  keywords?: KeywordId[];
  tags?: string[];
  visual: VisualToken;
  wipeBossPctOverride?: number;
  wipeBasePlayerOverride?: number;
  blocksBeaconsOnPlainLine?: boolean;
  suppressesForkBonus?: boolean;
  disablesDiscardAll?: boolean;
  zeroesCombatCoins?: boolean;
  immuneToSlowAndDelay?: boolean;
  trickCoinCost?: number;
  materialBasePenalty?: number;
  disablesFirstEngraving?: boolean;
  disablesExternalRetriggers?: boolean;
  internalRetriggerCap?: number;
  retriggerDamagePenaltyPct?: number;
  rotatesBoardOnClear?: boolean;
  speedGainPerClear?: number;
  sovereignHpThresholdPct?: number;
  sovereignNegateOverkillMult?: number;
  hpMult?: number;
  enemySpeedPctBonus?: number;
  enemyStartGauge?: number;
  disablesTilesUntilWipe?: boolean;
  overkillCapThresholdMult?: number;
  overkillCapDamagePct?: number;
  overkillCapPlayerDmg?: number;
  disablesOnePiecePerScoredLine?: boolean;
  titheRotatesDisabledCharm?: boolean;
  onCombatStart?: (ctx: HookBaseCtx) => void;
  onLineCleared?: (ctx: LineClearedCtx) => void;
  onEnemyLineScored?: (ctx: HookBaseCtx) => void;
  onBoardWipe?: (ctx: BoardWipeCtx) => void;
  getLineGlobalMult?: (line: CompletedLine, state: CombatState) => number;
}

export interface CircleDef {
  id: string;
  level: number;
  name: string;
  description: string;
  implemented: boolean;
  visual: VisualToken;
}

export const pieceUpgradeRegistry = new Map<string, PieceUpgradeDef>();
export const tileRegistry = new Map<string, TileDef>();
export const beaconRegistry = new Map<string, BeaconDef>();
export const charmRegistry = new Map<string, CharmDef>();
export const trickRegistry = new Map<string, TrickDef>();
export const bossRuleRegistry = new Map<string, BossRuleDef>();
export const circleRegistry = new Map<string, CircleDef>();

export function definePieceUpgrade<T extends PieceUpgradeDef>(cfg: T): T {
  pieceUpgradeRegistry.set(cfg.id, cfg);
  return cfg;
}

export function defineTile(cfg: TileDef): TileDef {
  tileRegistry.set(cfg.id, cfg);
  return cfg;
}

export function defineBeacon(cfg: BeaconDef): BeaconDef {
  beaconRegistry.set(cfg.id, cfg);
  return cfg;
}

export type CharmDefInput = Omit<CharmDef, "visual"> & {
  visual: CharmVisualInput;
};

export function defineCharm(cfg: CharmDefInput): CharmDef {
  const triggerMeta = CHARM_TRIGGER_META[cfg.trigger];
  const effectMeta = CHARM_EFFECT_META[cfg.effect];
  const resolved: CharmDef = {
    ...cfg,
    visual: {
      icon: cfg.visual.icon,
      bgClass: cfg.visual.bgClass ?? triggerMeta.bgClass,
      borderClass: cfg.visual.borderClass ?? triggerMeta.borderClass,
      iconColorClass: cfg.visual.iconColorClass ?? effectMeta.iconColorClass,
      ...(cfg.visual.badgeText !== undefined
        ? { badgeText: cfg.visual.badgeText }
        : {}),
      ...(cfg.visual.badgeColorClass !== undefined
        ? { badgeColorClass: cfg.visual.badgeColorClass }
        : {}),
      ...(cfg.visual.charmShape !== undefined
        ? { charmShape: cfg.visual.charmShape }
        : {}),
      ...(cfg.visual.hideIcon ? { hideIcon: true } : {}),
      ...(cfg.rarity === "mythic" ? { mythicGlow: true } : {}),
    },
  };
  charmRegistry.set(resolved.id, resolved);
  return resolved;
}

export function defineTrick(cfg: TrickDef): TrickDef {
  trickRegistry.set(cfg.id, cfg);
  return cfg;
}

export function defineBossRule(cfg: BossRuleDef): BossRuleDef {
  bossRuleRegistry.set(cfg.id, cfg);
  return cfg;
}

export function defineCircle(cfg: CircleDef): CircleDef {
  circleRegistry.set(cfg.id, cfg);
  return cfg;
}

export function getPieceUpgrade(
  id: string | undefined,
): PieceUpgradeDef | undefined {
  return id ? pieceUpgradeRegistry.get(id) : undefined;
}

export function getTileDef(id: string | undefined): TileDef | undefined {
  return id ? tileRegistry.get(id) : undefined;
}

export function getBeaconDef(id: string | undefined): BeaconDef | undefined {
  return id ? beaconRegistry.get(id) : undefined;
}

export function getCharmDef(id: string | undefined): CharmDef | undefined {
  return id ? charmRegistry.get(id) : undefined;
}

export function getTrickDef(id: string | undefined): TrickDef | undefined {
  return id ? trickRegistry.get(id) : undefined;
}

export function getBossRuleDef(
  id: string | null | undefined,
): BossRuleDef | undefined {
  return id ? bossRuleRegistry.get(id) : undefined;
}

export function getCircleDef(id: string | undefined): CircleDef | undefined {
  return id ? circleRegistry.get(id) : undefined;
}
