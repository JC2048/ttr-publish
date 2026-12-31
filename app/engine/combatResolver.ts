import {
  FORMATIONS,
  ensureRunFormations,
  getEffectiveFormationsForLine,
  getMostPlayedFormations,
} from "../data/formations";
import {
  advanceToNextActor,
  getEffectiveSpeeds,
  predictNextActors,
  staggerEnemyGauge,
} from "./actionGauge";
import { getDevCheats } from "./devCheats";
import {
  BASE_ROUND_HP,
  ROUND_HP_TABLES,
  getEffectiveConfig,
  getEndlessEnemyHp,
  type GameConfig,
} from "./config";
import {
  addBeaconUpgradeStep,
  addCoins,
  areTilesDisabledByShroud,
  calculateWipePreview,
  createUid,
  getBeaconTotalCopiesInvested,
  getCellCoords,
  getDiscardCap,
  getEffectiveBeaconLevel,
  getEffectiveBossRuleId,
  getEffectiveMaterial,
  getMirroredMaterialForCell,
  getGuidingStarRollsForCell,
  hasActiveCharm,
  isBeaconMaxed,
  isPieceDisabled,
  isPlainPiece,
  isCharmActive,
  isTileDisabled,
  notifyEnemyRemoved,
  notifyEnemyRemovedUnscored,
  notifyGlassShattered,
  notifyKaleidoscopeBeaconTriggered,
  resolveMergedBeaconTag,
  tryNegateBossSealCrackLock,
  withPerRoundCap,
} from "./effects";
import {
  getBeaconDef,
  getBossRuleDef,
  getCharmDef,
  getPieceUpgrade,
  getTileDef,
  getTrickDef,
  type HookBaseCtx,
  type ScoreSessionCtx,
} from "./factories";
import { detectAiLines, detectPlayerLines } from "./lineDetector";
import {
  chooseAiMove,
  type ConveyorLink,
  type MinimaxTileContext,
} from "./minimax";
import { nextFloat, pickRandom, rollChance, shuffleInPlace } from "./rng";
import { resolveCopySnapshots, scoreCompletedLine } from "./scoringPipeline";
import {
  LINE_ORDER,
  STANDARD_LINES,
  type CellIndex,
  type CombatState,
  type CompletedLine,
  type EngineActionResult,
  type EngravingId,
  type FormationId,
  type GameEvent,
  type LineId,
  type MaterialId,
  type PieceInstance,
  type RunState,
  type ScoreLogNode,
  type TrickTargetPayload,
  type TypedBeaconCategory,
} from "./types";

const ALL_STANDARD_ENGRAVINGS: readonly EngravingId[] = [
  "blazing",
  "wandering",
  "resonant",
  "fated",
  "swift",
  "chilling",
  "crowning",
  "warding",
] as const;

export interface RoundSpec {
  round: number;
  baseHp: number;
  aiDepth: number;
  isBoss: boolean;
  label: string;
}

export function getRoundSpec(
  round: number,
  configOrTier: GameConfig | number = 0,
): RoundSpec {
  const config =
    typeof configOrTier === "number"
      ? getEffectiveConfig(configOrTier)
      : configOrTier;
  const isBoss = round > 0 && round % config.bossCadence === 0;
  const isMajor = round > 0 && round % 12 === 0;
  const labels: Record<number, string> = {
    1: "Skirmisher",
    2: "Scout",
    3: "Sentinel",
    4: "Minor Boss",
    5: "Tactician",
    6: "Warden",
    7: "Executioner",
    8: "Minor Boss",
    9: "Duelist",
    10: "Vanguard",
    11: "Harbinger",
    12: "Major Boss",
    13: "Inquisitor",
    14: "Arbiter",
    15: "Marshal",
    16: "Minor Boss",
    17: "Bulwark",
    18: "Ravager",
    19: "Strategist",
    20: "Minor Boss",
    21: "Grandmaster",
    22: "Overlord",
    23: "Emissary",
    24: "Final Boss",
  };
  const idx = Math.min(23, Math.max(0, round - 1));
  const r24Hp = ROUND_HP_TABLES[config.hpCurveTier][23]!;

  if (round >= 1 && round <= 24) {
    const baseHp = BASE_ROUND_HP[idx]!;
    const label = isMajor
      ? `Major Boss · R${round}`
      : isBoss
        ? `Minor Boss · R${round}`
        : (labels[round] ?? `Round ${round}`);
    return {
      round,
      baseHp,
      aiDepth: getAiDepthForRun(round, 0, isBoss),
      isBoss,
      label,
    };
  }

  return {
    round,
    baseHp: getEndlessEnemyHp(round, r24Hp),
    aiDepth: getAiDepthForRun(round, 0, isBoss),
    isBoss,
    label: isMajor
      ? `Major Boss · R${round}`
      : isBoss
        ? `Minor Boss · R${round}`
        : `Endless ${round}`,
  };
}

export function getEnemyMaxHpForRun(round: number, difficultyTier = 0): number {
  const config = getEffectiveConfig(difficultyTier);
  const r24Hp = ROUND_HP_TABLES[config.hpCurveTier][23]!;

  if (round >= 1 && round <= 24) {
    return ROUND_HP_TABLES[config.hpCurveTier][round - 1]!;
  }
  return getEndlessEnemyHp(round, r24Hp);
}

export function getAiDepthForRun(
  round: number,
  _difficultyTier = 0,
  isBoss = false,
): number {
  const base = round >= 7 ? 5 : 4;
  return isBoss ? base + 1 : base;
}

function clonePieceForCombat(piece: PieceInstance): PieceInstance {
  return {
    ...piece,
    placedThisTurn: false,
    movedThisTurn: false,
    protected: false,
    obsidianSurviveUsed: false,
    disabledThisRound: false,
    tempMaterial: undefined,
    runtime: piece.runtime ? { ...piece.runtime } : {},
  };
}

function syncRunFromCombat(run: RunState, state: CombatState): void {
  run.playerHp = state.playerHp;
  run.playerMaxHp = state.playerMaxHp;
  run.coins = state.coins;
  run.bestSingleHit = Math.max(run.bestSingleHit, state.bestSingleHit);
  run.charms = state.charms;
  run.tricks = state.tricks;
  run.tiles = state.tiles;
  run.beacons = state.beacons;
  run.volatileTray = state.volatileTray;
  run.solarDialLineId = state.solarDialLineId;
  run.solarDialTurns = state.solarDialTurns;
  for (const charm of state.charms) {
    if (charm.defId === "solar_dial") {
      charm.runtime.lineId = state.solarDialLineId;
      charm.runtime.bonusMultX = Number(
        (0.25 * state.solarDialTurns).toFixed(2),
      );
    }
  }
  // Rebuild permanentBag from surviving non-anchor, non-volatile player pieces.
  const onBoard = state.grid.filter(
    (p): p is PieceInstance =>
      p !== null &&
      p.owner === "player" &&
      !p.isAnchor &&
      !p.isVolatile &&
      !p.isVanishing,
  );
  const handPieces = state.hand.filter((p): p is PieceInstance => p !== null);
  const allPerm = [
    ...state.drawPile,
    ...state.discardPile,
    ...handPieces,
    ...onBoard,
  ].map((p) => ({
    ...p,
    tempMaterial: undefined,
    placedThisTurn: false,
    movedThisTurn: false,
    protected: false,
    obsidianSurviveUsed: false,
    disabledThisRound: false,
  }));
  // Deduplicate by uid defensively
  const seen = new Set<string>();
  run.permanentBag = allPerm.filter((p) => {
    if (seen.has(p.uid)) return false;
    seen.add(p.uid);
    return true;
  });
}

export function drawOnePiece(
  state: CombatState,
  run: RunState,
  events: GameEvent[],
  preferredSlot?: number,
  opts?: { preferSwift?: boolean },
): PieceInstance | null {
  const targetSlot =
    preferredSlot !== undefined &&
    preferredSlot >= 0 &&
    preferredSlot < state.hand.length &&
    state.hand[preferredSlot] === null
      ? preferredSlot
      : state.hand.findIndex((p) => p === null);

  if (targetSlot < 0) return null;

  if (state.drawPile.length === 0 && state.discardPile.length > 0) {
    state.drawPile = shuffleInPlace([...state.discardPile], run.rngState);
    state.discardPile = [];
  }
  if (state.drawPile.length === 0) return null;

  let pickIdx = 0;
  let usedAfterimage = false;
  if (opts?.preferSwift) {
    const swiftIndices: number[] = [];
    for (let i = 0; i < state.drawPile.length; i++) {
      if (state.drawPile[i]!.engraving === "swift") swiftIndices.push(i);
    }
    if (swiftIndices.length > 0) {
      pickIdx = pickRandom(swiftIndices, run.rngState) ?? swiftIndices[0]!;
      usedAfterimage = true;
    }
  }
  if (!usedAfterimage && state.pendingHomingMaterial) {
    const matchIdx = state.drawPile.findIndex(
      (p) => getEffectiveMaterial(p) === state.pendingHomingMaterial,
    );
    if (matchIdx >= 0) pickIdx = matchIdx;
    state.pendingHomingMaterial = null;
  }
  const [drawn] = state.drawPile.splice(pickIdx, 1);
  if (!drawn) return null;
  drawn.protected = false;
  drawn.obsidianSurviveUsed = false;
  state.hand[targetSlot] = drawn;
  events.push({
    type: "PIECE_DRAWN",
    pieceUid: drawn.uid,
    slotIndex: targetSlot,
  });
  if (usedAfterimage) {
    events.push({
      type: "TRIGGER_BADGE",
      source: "Afterimage",
      label: "Swift Draw",
      tone: "count",
    });
  }
  return drawn;
}

export function drawWithAfterimage(
  state: CombatState,
  run: RunState,
  events: GameEvent[],
  preferredSlot?: number,
): PieceInstance | null {
  const preferSwift = hasActiveCharm(state, "afterimage");
  return drawOnePiece(state, run, events, preferredSlot, { preferSwift });
}

export function refillHandToCap(
  state: CombatState,
  run: RunState,
  events: GameEvent[],
): void {
  for (let i = 0; i < state.hand.length; i++) {
    if (state.hand[i] === null) {
      drawOnePiece(state, run, events, i);
    }
  }
}

function makeBaseCtx(
  run: RunState,
  state: CombatState,
  events: GameEvent[],
): HookBaseCtx {
  return {
    run,
    state,
    config: getEffectiveConfig(run.difficultyTier, run.setId),
    rngState: run.rngState,
    events,
  };
}

export function finishCombatVictory(
  run: RunState,
  state: CombatState,
  events: GameEvent[],
  reason: string,
): void {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  state.endedAtMaxShieldNoDamage =
    !state.tookHpDamageThisCombat &&
    state.aegisStacks >= (config.aegisMaxStacks ?? 3);
  state.subPhase = "COMBAT_END";
  state.aegisStacks = 0;
  const overkill = Math.max(0, -state.enemyHp);
  state.enemyHp = 0;
  const spec = getRoundSpec(run.round, config);
  if (spec.isBoss && config.bossClearHeal > 0) {
    const prev = state.playerHp;
    state.playerHp = Math.min(
      state.playerMaxHp,
      state.playerHp + config.bossClearHeal,
    );
    const gained = state.playerHp - prev;
    if (gained > 0) {
      events.push({
        type: "PLAYER_HEALED",
        amount: gained,
        remainingHp: state.playerHp,
        source: "Boss Clear",
      });
    }
  }
  run.totalTurns += state.turn;
  run.mostCoinsHeld = Math.max(run.mostCoinsHeld, state.coins);
  syncRunFromCombat(run, state);
  events.push({ type: "ROUND_ENDED", winner: "player", reason });
  run.combat = state;

  // Store overkill for round clear summary/Momentum Capacitor (consumed by stateMachine).
  const rentalUpkeep =
    state.charms.filter((c) => c.charmTag === "rental").length *
    config.economy.rentalUpkeepPerRound;
  let interestStep = config.economy.interestStep;
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue;
    const override = getCharmDef(charm.defId)?.interestStepOverride;
    if (typeof override === "number" && override > 0) {
      interestStep = Math.min(interestStep, override);
    }
  }
  const projectedCoinsAfterUpkeep = run.coins - rentalUpkeep;
  const interest = !config.economy.interestEnabled
    ? 0
    : Math.min(
        config.economy.interestCap,
        Math.floor(Math.max(0, projectedCoinsAfterUpkeep) / interestStep),
      );
  const bossBonus = spec.isBoss ? config.economy.bossClearBonus : 0;
  const sessionBonus =
    state.scoringSessions <= 0
      ? 0
      : Math.max(0, config.economy.fastRoundBaseBonus - state.scoringSessions);
  let gildedChiselReward = 0;
  for (const charm of state.charms) {
    if (charm.defId === "gilded_chisel" && isCharmActive(state, charm.uid)) {
      const p =
        typeof charm.runtime.roundPayout === "number"
          ? charm.runtime.roundPayout
          : 1;
      gildedChiselReward += Math.max(0, p);
    }
  }
  const noDamageBonus = state.tookHpDamageThisCombat ? 0 : 2;
  run.lastRoundClear = {
    round: run.round,
    rentalUpkeep,
    baseReward: config.economy.baseClearReward,
    interestReward: interest,
    sessionBonusReward: sessionBonus,
    bonusReward: bossBonus,
    ...(noDamageBonus > 0 ? { noDamageBonus } : {}),
    ...(gildedChiselReward > 0 ? { gildedChiselReward } : {}),
    totalReward:
      config.economy.baseClearReward +
      interest +
      sessionBonus +
      bossBonus +
      noDamageBonus +
      gildedChiselReward,
    overkillBanked: overkill,
    isBossRound: spec.isBoss,
    bossRuleCleared: state.bossRule,
    endOfRoundMessages: [],
  };
  run.phase = "ROUND_CLEAR";
}

export function finishCombatDefeat(
  run: RunState,
  state: CombatState,
  events: GameEvent[],
  reason: string,
): void {
  state.subPhase = "COMBAT_END";
  state.aegisStacks = 0;
  state.playerHp = Math.max(0, state.playerHp);
  run.totalTurns += state.turn;
  run.mostCoinsHeld = Math.max(run.mostCoinsHeld, state.coins);
  syncRunFromCombat(run, state);
  run.combat = state;
  run.phase = "RUN_DEFEAT";
  events.push({ type: "ROUND_ENDED", winner: "enemy", reason });
}

export interface InitCombatOptions {
  deferStartHooks?: boolean;
}

export function initCombat(
  run: RunState,
  opts?: InitCombatOptions,
): EngineActionResult {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const events: GameEvent[] = [];
  const bossRuleId = run.bossSchedule[run.round] ?? null;
  const bossDef = getBossRuleDef(bossRuleId);
  const baseEnemyMaxHp = getEnemyMaxHpForRun(run.round, run.difficultyTier);
  const aiDepth = getAiDepthForRun(
    run.round,
    run.difficultyTier,
    Boolean(bossRuleId),
  );
  const enemyBaseSpeed = config.enemyBaseSpeed;

  const state: CombatState = {
    setId: run.setId,
    round: run.round,
    turn: 1,
    subPhase: "COMBAT_INIT",
    grid: Array.from({ length: 9 }, () => null),
    tiles: run.tiles.map((t) =>
      t ? { ...t, runtime: { ...t.runtime } } : null,
    ),
    beacons: {
      R0: run.beacons.R0
        ? { ...run.beacons.R0, runtime: { ...run.beacons.R0.runtime } }
        : null,
      R1: run.beacons.R1
        ? { ...run.beacons.R1, runtime: { ...run.beacons.R1.runtime } }
        : null,
      R2: run.beacons.R2
        ? { ...run.beacons.R2, runtime: { ...run.beacons.R2.runtime } }
        : null,
      C0: run.beacons.C0
        ? { ...run.beacons.C0, runtime: { ...run.beacons.C0.runtime } }
        : null,
      C1: run.beacons.C1
        ? { ...run.beacons.C1, runtime: { ...run.beacons.C1.runtime } }
        : null,
      C2: run.beacons.C2
        ? { ...run.beacons.C2, runtime: { ...run.beacons.C2.runtime } }
        : null,
      D0: run.beacons.D0
        ? { ...run.beacons.D0, runtime: { ...run.beacons.D0.runtime } }
        : null,
      D1: run.beacons.D1
        ? { ...run.beacons.D1, runtime: { ...run.beacons.D1.runtime } }
        : null,
    },
    sealedCells: [],
    crackedCells: [],
    playerHp: run.playerHp,
    playerMaxHp: run.playerMaxHp,
    aegisStacks: 0,
    smokeActive: false,
    misdirectionStacks: 0,
    enemyScoredLastTurn: false,
    enemyHp: baseEnemyMaxHp,
    enemyMaxHp: baseEnemyMaxHp,
    aiDepth,
    playerGauge: 0,
    enemyGauge: 0,
    enemyStaggerRemaining: 0,
    tension: 0,
    tensionMax: config.tensionBaseMax,
    rageLevel: 0,
    isFrenzied: false,
    queuedPlayerTurns: 0,
    queuedEnemyTurns: 0,
    playerBaseSpeed: config.playerBaseSpeed + (run.forgeSpeedBonus ?? 0),
    playerBonusSpeedThisRound: 0,
    tookHpDamageThisCombat: false,
    enemyBaseSpeed,
    enemySpeedPenaltyTurns: 0,
    crowningActiveThisSession: false,
    pillarPinUsedByUid: [],
    discardsRemaining: getDiscardCap({ charms: run.charms }, config),
    solarDialLineId: run.solarDialLineId ?? null,
    solarDialTurns: run.solarDialTurns ?? 0,
    sovereignNegatedThisFight: false,
    shroudClearedThisFight: false,
    titheDisabledCharmUid: null,
    tridentCrestLineId: null,
    tridentCrestScoredThisRound: false,
    spurredHeelActiveThisRound: false,
    paperLanternBurnedOut: false,
    consecutivePlayerActions: 0,
    enemyTurnsTakenThisRound: 0,
    playerPiecesPlacedThisRound: 0,
    sameTypeBeaconMultiTriggersThisRound: 0,
    scoringSessions: 0,
    forksThisRound: 0,
    runicTabletEngraving: null,
    censorsSealUsedThisRound: false,
    wipeCountThisFight: 0,
    wipeBasePlayerOverride: null,
    wipeBossPctOverride: null,
    lastScoredLineId: null,
    lastPlacedCell: null,
    lastPlacedBy: null,
    scoredLineCountsThisRound: {},
    drawPile: shuffleInPlace(
      run.permanentBag.map(clonePieceForCombat),
      run.rngState,
    ),
    discardPile: [],
    hand: Array.from({ length: config.handSize }, () => null),
    volatileTray: run.volatileTray.map(clonePieceForCombat),
    charms: run.charms.map((c) => ({ ...c, runtime: { ...c.runtime } })),
    tricks: run.tricks.map((t) => ({ ...t, runtime: { ...t.runtime } })),
    lockedCharmUids: [],
    coins: run.coins,
    capUsage: {},
    difficultyTier: run.difficultyTier,
    chronophageStacks: 0,
    bossRule: bossRuleId,
    pendingHomingMaterial: null,
    guaranteedRareShopSlot: false,
    bestSingleHit: 0,
    lastLine: null,
    usedOnlyPlainPiecesThisFight: true,
    usedOnlyVolatilesThisFight: true,
    obsidianSurvivesThisCombat: 0,
    damageBlockedThisCombat: 0,
    goldCoinsEarnedThisCombat: 0,
    friendlyRollsPassedThisCombat: 0,
    friendlyRollsFailedThisCombat: 0,
    friendlyRollsPassedAccounted: 0,
    friendlyRollsFailedAccounted: 0,
    discardsUsedThisRound: 0,
    volatilesPlayedThisTurn: 0,
    volatilesPlacedThisRound: 0,
    tricksPlayedThisTurn: 0,
    retriggersThisSession: 0,
    coinsEarnedThisRound: 0,
    paperLanternBurnedThisSession: false,
    copperOutOfLineTileTriggered: false,
    copperChainTilesThisScore: 0,
    conveyorToConveyorTriggered: false,
    fossilizedNineAmberTriggered: false,
    liveWireTriggered: false,
    machGridTriggered: false,
    frozenInTimeTriggered: false,
    fatedBothSucceededThisCombat: false,
    endedAtMaxShieldNoDamage: false,
    maxRadiantLv3TriggersInSession: 0,
    defeatedDuringAiTurn: false,
    lineSnapshotsThisAction: [],
  };

  run.combat = state;
  run.phase = "COMBAT";

  // Boss combat start modifiers
  const effectiveBossAtStart = getBossRuleDef(getEffectiveBossRuleId(state));
  state.wipeBasePlayerOverride =
    effectiveBossAtStart?.wipeBasePlayerOverride ?? null;
  state.wipeBossPctOverride = effectiveBossAtStart?.wipeBossPctOverride ?? null;
  const enemyMaxHp = Math.floor(
    baseEnemyMaxHp * (effectiveBossAtStart?.hpMult ?? 1),
  );
  state.enemyMaxHp = enemyMaxHp;
  state.enemyHp = enemyMaxHp;

  events.push({
    type: "COMBAT_STARTED",
    round: run.round,
    enemyMaxHp,
    aiDepth,
    bossRule: bossRuleId,
  });

  // Reset per-round tile runtime flags if needed
  for (const tile of state.tiles) {
    if (!tile) continue;
    tile.runtime.usedThisRound = false;
    tile.runtime.disabledThisRound = false;
    if (tile.defId === "kiln_tile") tile.runtime.placeGrows = 0;
    if (tile.defId === "conveyor_tile" && typeof tile.runtime.direction !== "string") {
      const cellIdx = state.tiles.indexOf(tile) as CellIndex;
      const { row, col } = getCellCoords(cellIdx);
      const dirs: Array<"up" | "down" | "left" | "right"> = [];
      if (row > 0) dirs.push("up");
      if (row < 2) dirs.push("down");
      if (col > 0) dirs.push("left");
      if (col < 2) dirs.push("right");
      tile.runtime.direction = pickRandom(dirs, run.rngState) ?? "right";
    }
  }
  // Reset per-round beacon runtime flags (Bastion Lamp, Anvil Beacon, Siphon Flare, Chrono Lighthouse, Toll Lantern)
  for (const charm of state.charms) {
    if (charm.defId === "solar_dial") {
      charm.runtime.lineId = state.solarDialLineId;
      charm.runtime.bonusMultX = Number(
        (0.25 * state.solarDialTurns).toFixed(2),
      );
    }
  }
  for (const lineId of LINE_ORDER) {
    const b = state.beacons[lineId];
    if (!b) continue;
    if (b.defId === "bastion_lamp") b.runtime.roundBase = 0;
    if (b.defId === "chrono_lighthouse") b.runtime.usedThisRound = false;
    if (b.defId === "toll_lantern") b.runtime.usedSinceEnemyLine = false;
  }

  // Draw initial hand (Afterimage guarantees 1 Swift draw on first slot if available)
  for (let i = 0; i < config.handSize; i++) {
    if (i === 0) {
      drawWithAfterimage(state, run, events);
    } else {
      drawOnePiece(state, run, events);
    }
  }

  if (opts?.deferStartHooks) {
    return { ok: true, events };
  }

  const hookRes = finalizeCombatStart(run);
  events.push(...hookRes.events);
  return { ok: true, events };
}

export function finalizeCombatStart(run: RunState): EngineActionResult {
  const state = run.combat;
  if (!state || run.phase !== "COMBAT") {
    return { ok: false, error: "No active combat to finalize", events: [] };
  }
  if (state.subPhase !== "COMBAT_INIT") {
    return { ok: false, error: "Combat start already finalized", events: [] };
  }

  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const events: GameEvent[] = [];
  const effectiveBossAtStart = getBossRuleDef(getEffectiveBossRuleId(state));
  state.enemyGauge = effectiveBossAtStart?.enemyStartGauge ?? 0;

  const baseCtx = makeBaseCtx(run, state, events);

  // Boss combat start hook (e.g., Gatekeeper seals a cell — disabled if Heckler's Mask active)
  effectiveBossAtStart?.onCombatStart?.(baseCtx);

  // The Tithe: disable 1 random Charm at combat start (Censor's Seal negates the first selection)
  if (
    effectiveBossAtStart?.titheRotatesDisabledCharm &&
    state.charms.length > 0
  ) {
    if (
      !tryNegateBossSealCrackLock(run, state, config, events, "Charm Disable")
    ) {
      const picked = pickRandom(state.charms, run.rngState);
      if (picked) {
        state.titheDisabledCharmUid = picked.uid;
        events.push({
          type: "BOSS_EVENT",
          bossRule: "tithe",
          message: `Disabled ${getCharmDef(picked.defId)?.name ?? "1 Charm"}`,
        });
      }
    }
  }

  // Charm combat start hooks (e.g., Pocket Watch, Aegis Generator) + Blueprint Prism
  const startSnapshots = resolveCopySnapshots(state);
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!;
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onCombatStart?.(
      { ...baseCtx, isPrismCopy: false, actorUid: charm.uid },
      charm,
    );
    const copied = startSnapshots.charmCopies.get(i);
    if (copied) {
      getCharmDef(copied.defId)?.onCombatStart?.(
        { ...baseCtx, isPrismCopy: true, actorUid: charm.uid },
        copied,
      );
    }
  }

  dispatchNextActor(run, state, events);

  return { ok: true, events };
}

function dispatchNextActor(
  run: RunState,
  state: CombatState,
  events: GameEvent[],
): void {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  const checkNoPlayablePiecesDefeat = (): boolean => {
    if (state.subPhase !== "PLAYER_INPUT") return false;
    if (
      state.hand.every((p) => p === null) &&
      state.drawPile.length + state.discardPile.length > 0
    ) {
      refillHandToCap(state, run, events);
    }
    if (
      state.hand.every((p) => p === null) &&
      state.volatileTray.length === 0
    ) {
      finishCombatDefeat(run, state, events, "No playable pieces remaining");
      return true;
    }
    return false;
  };

  if (state.queuedPlayerTurns > 0) {
    state.queuedPlayerTurns -= 1;
    state.subPhase = "PLAYER_INPUT";
    state.consecutivePlayerActions += 1;
    if (state.consecutivePlayerActions >= 2) {
      const cbCtx = makeBaseCtx(run, state, events);
      for (const charm of state.charms) {
        if (!isCharmActive(state, charm.uid)) continue;
        getCharmDef(charm.defId)?.onConsecutivePlayerTurns?.(cbCtx, charm);
      }
    }
    events.push({
      type: "GAUGE_ADVANCED",
      playerGauge: state.playerGauge,
      enemyGauge: state.enemyGauge,
      nextActor: "player",
      nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
    });
    events.push({ type: "TURN_CHANGED", turn: state.turn, next: "player" });
    checkNoPlayablePiecesDefeat();
    return;
  }

  if ((state.queuedEnemyTurns ?? 0) > 0) {
    state.queuedEnemyTurns = Math.max(0, (state.queuedEnemyTurns ?? 0) - 1);
    state.subPhase = "AI_THINKING";
    state.consecutivePlayerActions = 0;
    events.push({
      type: "GAUGE_ADVANCED",
      playerGauge: state.playerGauge,
      enemyGauge: state.enemyGauge,
      nextActor: "enemy",
      nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
    });
    events.push({ type: "TURN_CHANGED", turn: state.turn, next: "enemy" });
    return;
  }

  // Banked Action Advance turn check: consume 100% from playerGauge for immediate turn
  if (state.playerGauge >= config.actionGaugeGoal) {
    state.playerGauge = Number(
      (state.playerGauge - config.actionGaugeGoal).toFixed(2),
    );
    state.subPhase = "PLAYER_INPUT";
    state.consecutivePlayerActions += 1;
    if (state.consecutivePlayerActions >= 2) {
      const cbCtx = makeBaseCtx(run, state, events);
      for (const charm of state.charms) {
        if (!isCharmActive(state, charm.uid)) continue;
        getCharmDef(charm.defId)?.onConsecutivePlayerTurns?.(cbCtx, charm);
      }
    }
    events.push({
      type: "GAUGE_ADVANCED",
      playerGauge: state.playerGauge,
      enemyGauge: state.enemyGauge,
      nextActor: "player",
      nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
    });
    events.push({ type: "TURN_CHANGED", turn: state.turn, next: "player" });
    checkNoPlayablePiecesDefeat();
    return;
  }

  const { playerSpeed, enemySpeed } = getEffectiveSpeeds(state);
  let step = advanceToNextActor(
    state.playerGauge,
    state.enemyGauge,
    playerSpeed,
    enemySpeed,
    config.actionGaugeGoal,
    state.enemyStaggerRemaining ?? 0,
  );

  while (step.actor === "enemy" && (state.misdirectionStacks ?? 0) > 0) {
    state.misdirectionStacks -= 1;
    state.playerGauge = step.nextPlayerGauge;
    state.enemyGauge = step.nextEnemyGauge;
    state.enemyStaggerRemaining = step.nextEnemyStaggerRemaining;
    events.push({
      type: "TRIGGER_BADGE",
      source: "Misdirection",
      label: "Enemy Turn Skipped",
      tone: "count",
    });
    step = advanceToNextActor(
      state.playerGauge,
      state.enemyGauge,
      playerSpeed,
      enemySpeed,
      config.actionGaugeGoal,
      state.enemyStaggerRemaining ?? 0,
    );
  }

  state.playerGauge = step.nextPlayerGauge;
  state.enemyGauge = step.nextEnemyGauge;
  state.enemyStaggerRemaining = step.nextEnemyStaggerRemaining;

  if (step.actor === "player") {
    state.subPhase = "PLAYER_INPUT";
    state.consecutivePlayerActions += 1;
    if (state.consecutivePlayerActions >= 2) {
      const cbCtx = makeBaseCtx(run, state, events);
      for (const charm of state.charms) {
        if (!isCharmActive(state, charm.uid)) continue;
        getCharmDef(charm.defId)?.onConsecutivePlayerTurns?.(cbCtx, charm);
      }
    }
  } else {
    state.subPhase = "AI_THINKING";
    state.consecutivePlayerActions = 0;
  }

  events.push({
    type: "GAUGE_ADVANCED",
    playerGauge: state.playerGauge,
    enemyGauge: state.enemyGauge,
    nextActor: step.actor,
    nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
  });
  events.push({ type: "TURN_CHANGED", turn: state.turn, next: step.actor });
  checkNoPlayablePiecesDefeat();
}

function isBoardFull(state: CombatState): boolean {
  for (let i = 0; i < 9; i++) {
    const cell = i as CellIndex;
    if (state.sealedCells.includes(cell) || state.crackedCells.includes(cell))
      continue;
    if (state.grid[cell] === null) return false;
  }
  return true;
}

function applyPlayerDamage(
  run: RunState,
  state: CombatState,
  rawAmount: number,
  events: GameEvent[],
  source: string,
  opts?: { bypassShield?: boolean },
): number {
  let dmg = Math.max(0, rawAmount);
  if (getDevCheats().lockPlayerHp) {
    events.push({
      type: "PLAYER_DAMAGED",
      amount: 0,
      remainingHp: state.playerHp,
      source: `${source} (HP Locked)`,
    });
    return 0;
  }
  if (dmg > 0 && state.smokeActive) {
    state.smokeActive = false;
    state.damageBlockedThisCombat = (state.damageBlockedThisCombat ?? 0) + dmg;
    events.push({
      type: "PLAYER_DAMAGED",
      amount: 0,
      remainingHp: state.playerHp,
      source: `${source} (Smoke & Mirrors)`,
      blockedByAegis: true,
    });
    return 0;
  }

  const applyDamageCap = (amount: number): number => {
    let capped = amount;
    for (const charm of state.charms) {
      if (!isCharmActive(state, charm.uid)) continue;
      const cap = getCharmDef(charm.defId)?.damageCap;
      if (typeof cap === "number") capped = Math.min(capped, cap);
    }
    return capped;
  };

  const notifyDamaged = (damageTaken: number) => {
    if (damageTaken <= 0) return;
    const cfg = getEffectiveConfig(state.difficultyTier, state.setId);
    const dmgSnapshots = resolveCopySnapshots(state);
    const charmSnapshot = [...state.charms];
    for (let i = 0; i < charmSnapshot.length; i++) {
      const charm = charmSnapshot[i]!;
      if (!state.charms.includes(charm)) continue;
      if (!isCharmActive(state, charm.uid)) continue;
      getCharmDef(charm.defId)?.onPlayerDamaged?.({
        state,
        config: cfg,
        events,
        item: charm,
        damageTaken,
        actorUid: charm.uid,
        isPrismCopy: false,
      });
      const copied = dmgSnapshots.charmCopies.get(i);
      if (copied && state.charms.includes(copied)) {
        getCharmDef(copied.defId)?.onPlayerDamaged?.({
          state,
          config: cfg,
          events,
          item: copied,
          damageTaken,
          actorUid: charm.uid,
          isPrismCopy: true,
        });
      }
    }
  };

  // 2. Hardened Shell damage cap (BEFORE Shield subtraction)
  dmg = applyDamageCap(dmg);

  // 3. Shield (1 Shield blocks 1 HP damage)
  let shieldBlocked = 0;
  if (!opts?.bypassShield && dmg > 0 && state.aegisStacks > 0) {
    shieldBlocked = Math.min(state.aegisStacks, dmg);
    state.aegisStacks -= shieldBlocked;
    dmg -= shieldBlocked;
    state.damageBlockedThisCombat =
      (state.damageBlockedThisCombat ?? 0) + shieldBlocked;
  }

  // 4. Deduct remaining damage from HP
  if (dmg > 0) {
    state.playerHp = Math.max(0, state.playerHp - dmg);
    state.tookHpDamageThisCombat = true;
    run.tookHpDamageThisRun = true;
    events.push({
      type: "PLAYER_DAMAGED",
      amount: dmg,
      remainingHp: state.playerHp,
      source: shieldBlocked > 0 ? `${source} (Shield -${shieldBlocked})` : source,
      ...(shieldBlocked > 0 ? { blockedByAegis: true } : {}),
    });
    notifyDamaged(dmg);
  } else if (shieldBlocked > 0) {
    events.push({
      type: "PLAYER_DAMAGED",
      amount: 0,
      remainingHp: state.playerHp,
      source: `${source} (Shield)`,
      blockedByAegis: true,
    });
  }

  // Sanctuary Bell: on losing shield, stagger enemy 25% (+ heal 1 HP 1/round if took damage this round).
  if (shieldBlocked > 0) {
    const bellSnapshots = resolveCopySnapshots(state);
    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!;
      if (!isCharmActive(state, charm.uid)) continue;
      const copied = bellSnapshots.charmCopies.get(i);
      const triggers: Array<{ actorUid: string }> = [];
      if (charm.defId === "sanctuary_bell") triggers.push({ actorUid: charm.uid });
      if (copied?.defId === "sanctuary_bell") triggers.push({ actorUid: charm.uid });
      for (const trig of triggers) {
        staggerEnemyGauge(state, 25, events, "Sanctuary Bell");
        if (state.tookHpDamageThisCombat) {
          withPerRoundCap(state, `sanctuary_bell_heal_${trig.actorUid}`, 1, () => {
            const before = state.playerHp;
            state.playerHp = Math.min(state.playerMaxHp, state.playerHp + 1);
            const gained = state.playerHp - before;
            if (gained > 0) {
              events.push({
                type: "PLAYER_HEALED",
                amount: gained,
                remainingHp: state.playerHp,
                source: "Sanctuary Bell",
              });
            }
          });
        }
      }
    }
  }
  return dmg;
}

function notifyPlayerPieceRemovedFromBoard(
  state: CombatState,
  events: GameEvent[],
): void {
  for (const charm of state.charms) {
    if (charm.defId !== "ossuary" || !isCharmActive(state, charm.uid)) continue;
    let removed = Number(charm.runtime.piecesRemoved ?? 0) + 1;
    let bonusMultX = Number(charm.runtime.bonusMultX ?? 1);
    let grew = false;
    while (removed >= 6) {
      removed -= 6;
      bonusMultX = Number((bonusMultX + 0.1).toFixed(2));
      grew = true;
      events.push({
        type: "TRIGGER_BADGE",
        source: "Ossuary",
        label: "Ossuary ×0.1",
        value: 0.1,
        tone: "mult",
      });
    }
    charm.runtime.piecesRemoved = removed;
    if (grew) {
      charm.runtime.bonusMultX = bonusMultX;
    }
  }
}

function fireOnPieceLostProtected(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[],
  cell: CellIndex,
  piece: PieceInstance,
  reason: "score" | "wipe",
): void {
  const snapshots = resolveCopySnapshots(state);
  const ctxBase = {
    run,
    state,
    config,
    rngState: run.rngState,
    events,
    cell,
    piece,
    reason,
  };
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!;
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onPieceLostProtected?.(
      { ...ctxBase, isPrismCopy: false, actorUid: charm.uid },
      charm,
    );
    const copied = snapshots.charmCopies.get(i);
    if (copied) {
      getCharmDef(copied.defId)?.onPieceLostProtected?.(
        { ...ctxBase, isPrismCopy: true, actorUid: charm.uid },
        copied,
      );
    }
  }
}

export function resolveBoardWipe(
  run: RunState,
  placedBy: "player" | "enemy",
): EngineActionResult {
  const state = run.combat;
  if (!state) return { ok: false, error: "No active combat", events: [] };
  const events: GameEvent[] = [];
  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  state.subPhase = "RESOLVING_WIPE";
  const preview = calculateWipePreview(state, config);

  state.wipeCountThisFight += 1;
  run.wipesSurvived += 1;
  const wipeNumber = state.wipeCountThisFight;

  events.push({
    type: "BOARD_WIPED",
    wipeNumber,
    bossDamage: preview.bossDamage,
    playerDamage: preview.playerDamage,
  });

  // Apply Boss Wipe damage / Auditor & Chronophage rules (using getEffectiveBossRuleId for Heckler's Mask)
  const effectiveBossWipe = getEffectiveBossRuleId(state);
  const tilesWereShroudDisabled = areTilesDisabledByShroud(state);
  if (effectiveBossWipe === "auditor") {
    const steal = Math.min(3, Math.max(0, state.coins));
    if (steal > 0) addCoins(state, -steal, events, "Auditor Wipe", true);
    events.push({
      type: "BOSS_EVENT",
      bossRule: "auditor",
      message: `Stole $${steal} on Wipe (0% boss dmg)`,
    });
  } else if (effectiveBossWipe === "chronophage") {
    events.push({
      type: "BOSS_EVENT",
      bossRule: "chronophage",
      message: "Speed reset on Wipe (0% boss dmg)",
    });
  } else if (preview.bossDamage > 0) {
    if (!getDevCheats().lockBossHp) {
      state.enemyHp -= preview.bossDamage;
    }
    events.push({
      type: "ENEMY_DAMAGED",
      amount: preview.bossDamage,
      remainingHp: Math.max(0, state.enemyHp),
      source: "Board Wipe",
    });
  }

  // Compute raw pre-Shield wipe damage so applyPlayerDamage runs Smoke -> Hardened Shell -> Shield cleanly.
  const basePlayerDmg =
    state.wipeBasePlayerOverride ?? config.defaultWipeBasePlayerDmg;
  const rawWipePlayerDmg = basePlayerDmg * Math.pow(2, wipeNumber - 1);
  const actualPlayerDmg = applyPlayerDamage(
    run,
    state,
    rawWipePlayerDmg,
    events,
    "Board Wipe",
  );

  // Un-crack Fracture cells, reset Chronophage speed stacks, unlock Sovereign-locked Charms, clear Shroud & reset enemy gauge/stagger on Wipe (preserve playerGauge)
  state.crackedCells = [];
  state.lockedCharmUids = [];
  state.chronophageStacks = 0;
  state.enemyGauge = 0;
  state.enemyStaggerRemaining = 0;
  if (effectiveBossWipe === "shroud" && !state.shroudClearedThisFight) {
    state.shroudClearedThisFight = true;
    events.push({
      type: "BOSS_EVENT",
      bossRule: "shroud",
      message: "Tiles re-enabled!",
    });
  }

  // Clear all pieces (including X*; excluding Obsidian 1-wipe survival)
  if (
    state.grid.every(
      (p) =>
        p !== null &&
        p.owner === "player" &&
        getEffectiveMaterial(p) === "amber",
    )
  ) {
    state.fossilizedNineAmberTriggered = true;
  }
  const baseCtx = makeBaseCtx(run, state, events);
  for (let i = 0; i < 9; i++) {
    const cell = i as CellIndex;
    const piece = state.grid[cell];
    if (!piece) continue;

    if (piece.owner === "player") {
      if (piece.protected) {
        piece.protected = false;
        piece.obsidianSurviveUsed = true;
        state.obsidianSurvivesThisCombat =
          (state.obsidianSurvivesThisCombat ?? 0) + 1;
        events.push({
          type: "TRIGGER_BADGE",
          source: "Protected",
          label: "Survived Wipe",
          cell,
          tone: "count",
        });
        fireOnPieceLostProtected(run, state, config, events, cell, piece, "wipe");
        continue;
      }

      // Gold gives +1c when cleared by Wipe
      if (getEffectiveMaterial(piece) === "gold") {
        addCoins(state, 1, events, "Gold (Wipe)");
      }

      // Fire piece cleared hooks (Jagged, Splintering)
      getPieceUpgrade(piece.engraving)?.onPieceCleared?.({
        ...baseCtx,
        cell,
        piece,
        reason: "wipe",
      });
      getPieceUpgrade(piece.volatileTrait)?.onPieceCleared?.({
        ...baseCtx,
        cell,
        piece,
        reason: "wipe",
      });

      if (!piece.isAnchor && !piece.isVolatile) {
        const wipeTile = state.tiles[cell];
        if (
          !tilesWereShroudDisabled &&
          piece.isVanishing &&
          wipeTile?.defId === "annealing_tile" &&
          !isTileDisabled(wipeTile)
        ) {
          if (nextFloat(run.rngState) < 0.5) {
            piece.isVanishing = false;
            events.push({
              type: "TRIGGER_BADGE",
              source: "Annealing Tile",
              label: "Annealing: Kept!",
              cell,
              tone: "count",
            });
          }
        }
        if (!piece.isVanishing) {
          piece.tempMaterial = undefined;
          piece.protected = false;
          piece.obsidianSurviveUsed = false;
          state.discardPile.push(piece);
        } else {
          run.piecesDestroyedOrVanishedThisRun =
            (run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;
        }
      }
    } else {
      // Enemy O removed by Board Wipe (unscored) -> Vulture Claw hook
      notifyEnemyRemovedUnscored(run, state, config, events);
    }

    if (piece.owner === "player") {
      notifyPlayerPieceRemovedFromBoard(state, events);
    }
    state.grid[cell] = null;
    events.push({
      type: "PIECE_CLEARED",
      cell,
      pieceUid: piece.uid,
      reason: "wipe",
    });
  }

  // Fire onBoardWipe Beacons in LINE_ORDER
  const wipeBeaconLines = [...LINE_ORDER];
  for (const lineId of wipeBeaconLines) {
    const beacon = state.beacons[lineId];
    if (!beacon) continue;
    const bDef = getBeaconDef(beacon.defId);
    if (!bDef?.onBoardWipe) continue;
    const astrolabeBonus = hasActiveCharm(state, "astrolabe") ? 1 : 0;
    const effLvl = getEffectiveBeaconLevel(beacon, bDef, false, astrolabeBonus);
    const beforeEvents = events.length;
    bDef.onBoardWipe(
      { ...baseCtx, wipeNumber, playerDamageTaken: actualPlayerDmg },
      lineId,
      beacon,
      effLvl,
    );
    if (events.length > beforeEvents) {
      notifyKaleidoscopeBeaconTriggered(run, state, config, events, beacon, bDef, effLvl);
    }
  }

  // Fire onBoardWipe Charms (e.g., Phoenix Ash) + Blueprint Prism
  const wipeSnapshots = resolveCopySnapshots(state);
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!;
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onBoardWipe?.(
      {
        ...baseCtx,
        wipeNumber,
        playerDamageTaken: actualPlayerDmg,
        isPrismCopy: false,
        actorUid: charm.uid,
      },
      charm,
    );
    const copied = wipeSnapshots.charmCopies.get(i);
    if (copied) {
      getCharmDef(copied.defId)?.onBoardWipe?.(
        {
          ...baseCtx,
          wipeNumber,
          playerDamageTaken: actualPlayerDmg,
          isPrismCopy: true,
          actorUid: charm.uid,
        },
        copied,
      );
    }
  }

  // LETHAL PRIORITY: Check playerHp <= 0 FIRST — even if enemyHp <= 0 simultaneously!
  if (state.playerHp <= 0) {
    finishCombatDefeat(run, state, events, "Defeated by Board Wipe");
    return { ok: true, events };
  }
  if (state.enemyHp <= 0) {
    if (placedBy === "enemy") state.defeatedDuringAiTurn = true;
    finishCombatVictory(run, state, events, "Boss defeated by Board Wipe");
    return { ok: true, events };
  }

  // Advance Action Gauge to determine next actor
  if (placedBy === "enemy") {
    state.turn += 1;
  }
  dispatchNextActor(run, state, events);

  return { ok: true, events };
}

export function placePlayerPiece(
  run: RunState,
  source: "hand" | "volatile",
  pieceUid: string,
  targetCell: CellIndex,
): EngineActionResult {
  const state = run.combat;
  if (!state) return { ok: false, error: "No active combat", events: [] };
  if (state.subPhase !== "PLAYER_INPUT") {
    return { ok: false, error: "Not player turn", events: [] };
  }
  if (state.grid[targetCell] !== null) {
    return { ok: false, error: "Cell is already occupied", events: [] };
  }
  if (
    state.sealedCells.includes(targetCell) ||
    state.crackedCells.includes(targetCell)
  ) {
    return { ok: false, error: "Cell is blocked", events: [] };
  }

  const events: GameEvent[] = [];
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  let piece: PieceInstance | undefined;
  let handSlotIdx = -1;

  if (source === "hand") {
    handSlotIdx = state.hand.findIndex((p) => p?.uid === pieceUid);
    if (handSlotIdx < 0) {
      return { ok: false, error: "Piece not found in source pool", events: [] };
    }
    piece = state.hand[handSlotIdx] ?? undefined;
    if (!piece) return { ok: false, error: "Missing piece", events: [] };
    state.hand[handSlotIdx] = null;
    state.usedOnlyVolatilesThisFight = false;
  } else {
    const pieceIdx = state.volatileTray.findIndex((p) => p.uid === pieceUid);
    if (pieceIdx < 0) {
      return { ok: false, error: "Piece not found in source pool", events: [] };
    }
    [piece] = state.volatileTray.splice(pieceIdx, 1);
    if (!piece) return { ok: false, error: "Missing piece", events: [] };
    run.volatilesConsumed += 1;
    state.volatilesPlayedThisTurn = (state.volatilesPlayedThisTurn ?? 0) + 1;
    state.volatilesPlacedThisRound = (state.volatilesPlacedThisRound ?? 0) + 1;
  }
  run.piecesPlaced += 1;

  // Reset per-turn flags on existing pieces
  for (const existing of state.grid) {
    if (existing) {
      existing.placedThisTurn = false;
      existing.movedThisTurn = false;
    }
  }

  state.subPhase = "RESOLVING_PLAYER_ACTION";
  piece.placedThisTurn = true;
  piece.movedThisTurn = false;
  piece.placedTurn = state.turn;
  state.grid[targetCell] = piece;
  state.lastPlacedCell = targetCell;
  state.lastPlacedBy = "player";
  state.playerPiecesPlacedThisRound =
    (state.playerPiecesPlacedThisRound ?? 0) + 1;

  events.push({
    type: "PIECE_PLACED",
    owner: "player",
    cell: targetCell,
    pieceUid: piece.uid,
  });

  // Defer refilling the vacated Hand slot until after scoring so "in hand" triggers
  // only count pieces remaining in Hand during scoring (not the replacement draw).
  let handRefilled = source !== "hand";
  const refillPlacedHandSlot = (afterScoring = false) => {
    if (handRefilled) return;
    handRefilled = true;
    if (afterScoring) {
      drawWithAfterimage(state, run, events, handSlotIdx);
    } else {
      drawOnePiece(state, run, events, handSlotIdx);
    }
  };

  // Placement Hook Order: Engraving -> Tile (Smelter, Conveyor) -> Beacons -> Charms
  const baseCtx = makeBaseCtx(run, state, events);
  const placedCtx = { ...baseCtx, cell: targetCell, piece, source };

  getPieceUpgrade(piece.engraving)?.onPiecePlaced?.(placedCtx);
  getPieceUpgrade(piece.volatileTrait)?.onPiecePlaced?.(placedCtx);

  const placedTile = state.tiles[targetCell];
  if (placedTile && !isTileDisabled(placedTile) && !areTilesDisabledByShroud(state)) {
    getTileDef(placedTile.defId)?.onPiecePlaced?.(placedCtx, placedTile);
  }

  // Determine where the piece ended up after placement hooks (e.g., Conveyor slide)
  const finalCell = state.grid.findIndex((p) => p?.uid === piece.uid);
  if (finalCell >= 0) {
    state.lastPlacedCell = finalCell as CellIndex;
  }
  if (
    state.grid.every(
      (p) =>
        p !== null &&
        p.owner === "player" &&
        getEffectiveMaterial(p) === "amber",
    )
  ) {
    state.fossilizedNineAmberTriggered = true;
  }
  const placedCellFinal = (
    finalCell >= 0 ? finalCell : targetCell
  ) as CellIndex;
  const finalPlacedCtx = { ...placedCtx, cell: placedCellFinal };

  // Obsidian (or mirrored Obsidian) or Bastion Anchor + Warding grants protected status when placed.
  if (
    getEffectiveMaterial(piece) === "obsidian" ||
    getMirroredMaterialForCell(state, placedCellFinal) === "obsidian" ||
    (piece.engraving === "warding" && hasActiveCharm(state, "bastion_anchor"))
  ) {
    piece.protected = true;
  }

  // Placement Beacon hooks in LINE_ORDER
  const silencerBlocksPlacementBeacon =
    getEffectiveBossRuleId(state) === "silencer" && isPlainPiece(piece);
  const placedBeaconLines = [...LINE_ORDER];
  for (const lineId of placedBeaconLines) {
    if (!STANDARD_LINES[lineId].includes(placedCellFinal)) continue;
    const beacon = state.beacons[lineId];
    if (!beacon) continue;
    const bDef = getBeaconDef(beacon.defId);
    if (!bDef) continue;
    const astrolabeBonus = hasActiveCharm(state, "astrolabe") ? 1 : 0;
    const effLvl = getEffectiveBeaconLevel(
      beacon,
      bDef,
      false,
      astrolabeBonus,
    );
    if (bDef.onPiecePlaced && !silencerBlocksPlacementBeacon) {
      const beforeEvents = events.length;
      bDef.onPiecePlaced(finalPlacedCtx, lineId, beacon, effLvl);
      if (events.length > beforeEvents) {
        notifyKaleidoscopeBeaconTriggered(
          run,
          state,
          config,
          events,
          beacon,
          bDef,
          effLvl,
          placedCellFinal,
        );
      }
    } else if (bDef.getSpeedModifiers) {
      const mods = bDef.getSpeedModifiers(state, lineId, beacon, effLvl);
      if (mods?.playerSpeed || mods?.enemySpeed) {
        notifyKaleidoscopeBeaconTriggered(
          run,
          state,
          config,
          events,
          beacon,
          bDef,
          effLvl,
          placedCellFinal,
        );
      }
    }
  }

  const placedSnapshots = resolveCopySnapshots(state);
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!;
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onPiecePlaced?.(
      { ...finalPlacedCtx, isPrismCopy: false, actorUid: charm.uid },
      charm,
    );
    const copied = placedSnapshots.charmCopies.get(i);
    if (copied) {
      getCharmDef(copied.defId)?.onPiecePlaced?.(
        { ...finalPlacedCtx, isPrismCopy: true, actorUid: charm.uid },
        copied,
      );
    }
  }

  const skipsTurn = Boolean(
    getPieceUpgrade(piece.volatileTrait)?.skipsTurnConsumption,
  );

  // Helper to fire onTurnElapsed across active Charms (e.g., Solar Dial)
  const fireTurnElapsed = (actor: "player" | "enemy") => {
    for (const charm of state.charms) {
      if (!isCharmActive(state, charm.uid)) continue;
      getCharmDef(charm.defId)?.onTurnElapsed?.(baseCtx, charm, actor);
    }
  };

  // Helper to wipe & post-process a set of cleared cells for a scored/shattered line
  const cleanupLineRecords = (
    linesToClean: CompletedLine[],
    includeEnemyOs: boolean,
  ): boolean => {
    const uniqueCells = Array.from(
      new Set(linesToClean.flatMap((l) => l.cells)),
    ).sort((a, b) => a - b) as CellIndex[];
    const trojanEnemyCells = new Set<CellIndex>();
    for (const l of linesToClean) {
      if (l.isTrojan) {
        for (const c of l.cells) {
          if (state.grid[c]?.owner === "enemy") trojanEnemyCells.add(c);
        }
      }
    }
    const clearedRecords: { cell: CellIndex; piece: PieceInstance }[] = [];
    const mirroredMatsByCell = new Map<CellIndex, MaterialId | null>();
    const tilesDisabledForClear = areTilesDisabledByShroud(state);
    if (!tilesDisabledForClear) {
      for (const cell of uniqueCells) {
        mirroredMatsByCell.set(cell, getMirroredMaterialForCell(state, cell));
      }
    }
    let rewindTriggered = false;

    // Gatekeeper unlocks the sealed cell after 1st clear
    if (
      getEffectiveBossRuleId(state) === "gatekeeper" &&
      state.sealedCells.length > 0
    ) {
      state.sealedCells = [];
      events.push({
        type: "BOSS_EVENT",
        bossRule: "gatekeeper",
        message: "Sealed cell unlocked!",
      });
    }

    for (const cell of uniqueCells) {
      const p = state.grid[cell];
      if (!p) continue;
      if (p.owner === "enemy" && !includeEnemyOs && !trojanEnemyCells.has(cell))
        continue;
      if (p.owner === "player") {
        if (p.protected) {
          p.protected = false;
          p.obsidianSurviveUsed = true;
          state.obsidianSurvivesThisCombat =
            (state.obsidianSurvivesThisCombat ?? 0) + 1;
          events.push({
            type: "TRIGGER_BADGE",
            source: "Protected",
            label: "Survived Clear",
            cell,
            tone: "count",
          });
          fireOnPieceLostProtected(run, state, config, events, cell, p, "score");
          continue;
        }
      } else {
        // Enemy O removed by Shattering (unscored)
        notifyEnemyRemovedUnscored(run, state, config, events);
      }
      clearedRecords.push({ cell, piece: p });
      if (p.owner === "player") {
        notifyPlayerPieceRemovedFromBoard(state, events);
      }
      state.grid[cell] = null;
      events.push({
        type: "PIECE_CLEARED",
        cell,
        pieceUid: p.uid,
        reason: "score",
      });
    }

    if (
      getEffectiveBossRuleId(state) === "rustmonger" &&
      state.lastPlacedCell !== null
    ) {
      const fin =
        clearedRecords.find((r) => r.cell === state.lastPlacedCell)?.piece ??
        state.grid[state.lastPlacedCell];
      if (
        fin &&
        fin.owner === "player" &&
        (fin.material || fin.tempMaterial || fin.engraving)
      ) {
        fin.material = undefined;
        fin.tempMaterial = undefined;
        fin.engraving = undefined;
        fin.bonusMult = 0;
        fin.jadeMult = 0;
        fin.wanderingBase = 0;
        events.push({
          type: "BOSS_EVENT",
          bossRule: "rustmonger",
          message: "Stripped Material & Engraving",
          cell: state.lastPlacedCell,
        });
      }
    }

    for (const { cell, piece: clearedPiece } of clearedRecords) {
      if (clearedPiece.owner === "enemy") continue;

      const guidingStarRolls = getGuidingStarRollsForCell(state, cell);
      const hasGuidingStar = guidingStarRolls > 1;

      if (getPieceUpgrade(clearedPiece.volatileTrait)?.triggersBoardRewind) {
        rewindTriggered = true;
      }

      getPieceUpgrade(clearedPiece.engraving)?.onPieceCleared?.({
        ...baseCtx,
        cell,
        piece: clearedPiece,
        reason: "score",
      });
      getPieceUpgrade(clearedPiece.volatileTrait)?.onPieceCleared?.({
        ...baseCtx,
        cell,
        piece: clearedPiece,
        reason: "score",
      });

      if (clearedPiece.isVolatile) {
        const clearSnapshots = resolveCopySnapshots(state);
        for (let i = 0; i < state.charms.length; i++) {
          const charm = state.charms[i]!;
          if (!isCharmActive(state, charm.uid)) continue;
          getCharmDef(charm.defId)?.onVolatileScoredClear?.(
            {
              ...baseCtx,
              cell,
              piece: clearedPiece,
              reason: "score",
              isPrismCopy: false,
              actorUid: charm.uid,
            },
            charm,
          );
          const copied = clearSnapshots.charmCopies.get(i);
          if (copied) {
            getCharmDef(copied.defId)?.onVolatileScoredClear?.(
              {
                ...baseCtx,
                cell,
                piece: clearedPiece,
                reason: "score",
                isPrismCopy: true,
                actorUid: charm.uid,
              },
              copied,
            );
          }
        }
        continue;
      }

      if (clearedPiece.isAnchor) continue;

      // Glass shatter check (respecting Fiberglass cannotShatter, Annealing Tile disable, and Mirror Tile Glass risk; no minBagFloor)
      let shattered = false;
      const effMat = getEffectiveMaterial(clearedPiece);
      const mirroredMat = mirroredMatsByCell.get(cell) ?? null;
      const tileItem = state.tiles[cell];
      const tileDef =
        !tilesDisabledForClear && tileItem && !isTileDisabled(tileItem)
          ? getTileDef(tileItem.defId)
          : undefined;
      const matDef = getPieceUpgrade(effMat);
      const forceShatter = Boolean(
        clearedPiece.runtime?.forceShatterByQuicksilver,
      );
      if (
        clearedPiece.runtime &&
        "forceShatterByQuicksilver" in clearedPiece.runtime
      ) {
        delete clearedPiece.runtime.forceShatterByQuicksilver;
      }
      if ((effMat === "glass" || forceShatter) && !matDef?.cannotShatter) {
        const wantsShatter =
          forceShatter ||
          rollChance(1, 3, state, run.rngState, {
            isHazard: true,
            hasGuidingStar,
            rabbitsFootMode: "prevent_hazard",
          });
        if (wantsShatter) {
          if (tileDef?.preventsGlassShatter) {
            if (!clearedPiece.isVolatile) {
              clearedPiece.disabledThisRound = true;
              events.push({
                type: "TRIGGER_BADGE",
                source: "Annealing Tile",
                label: "Annealing: Disabled",
                cell,
                tone: "count",
              });
            } else {
              events.push({
                type: "TRIGGER_BADGE",
                source: "Annealing Tile",
                label: "Volatile: Immune",
                cell,
                tone: "count",
              });
            }
          } else {
            shattered = true;
            events.push({
              type: "PIECE_SHATTERED",
              pieceUid: clearedPiece.uid,
              reason: forceShatter
                ? "Quicksilver shattered Glass!"
                : "Glass shattered!",
            });
            notifyGlassShattered(run, state, config, events);
          }
        }
      } else if (
        !tilesDisabledForClear &&
        mirroredMat === "glass" &&
        effMat !== "glass" &&
        effMat !== "fiberglass"
      ) {
        if (
          rollChance(1, 3, state, run.rngState, {
            isHazard: true,
            hasGuidingStar,
            rabbitsFootMode: "prevent_hazard",
          })
        ) {
          shattered = true;
          events.push({
            type: "PIECE_SHATTERED",
            pieceUid: clearedPiece.uid,
            reason: "Mirrored Glass shattered!",
          });
          notifyGlassShattered(run, state, config, events);
        }
      }

      if (
        !shattered &&
        !tilesDisabledForClear &&
        clearedPiece.isVanishing &&
        tileItem?.defId === "annealing_tile" &&
        !isTileDisabled(tileItem)
      ) {
        if (nextFloat(run.rngState) < 0.5) {
          clearedPiece.isVanishing = false;
          events.push({
            type: "TRIGGER_BADGE",
            source: "Annealing Tile",
            label: "Annealing: Kept!",
            cell,
            tone: "count",
          });
        }
      }

      if (!shattered && !clearedPiece.isVanishing) {
        clearedPiece.tempMaterial = undefined;
        clearedPiece.protected = false;
        clearedPiece.obsidianSurviveUsed = false;
        state.discardPile.push(clearedPiece);
      } else {
        run.piecesDestroyedOrVanishedThisRun =
          (run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;
      }
    }

    const bossDef = getBossRuleDef(getEffectiveBossRuleId(state));
    // The Saboteur: disable 1 cleared piece per scored line for the rest of the round (prioritizes non-disabled pieces)
    if (bossDef?.disablesOnePiecePerScoredLine) {
      for (const line of linesToClean) {
        const lineCandidates = clearedRecords.filter(
          (r) =>
            line.cells.includes(r.cell) &&
            r.piece.owner === "player" &&
            !r.piece.isAnchor &&
            !r.piece.isVolatile &&
            state.discardPile.includes(r.piece),
        );
        if (lineCandidates.length === 0) continue;
        const nonDisabled = lineCandidates.filter(
          (r) => !isPieceDisabled(r.piece),
        );
        const pool = nonDisabled.length > 0 ? nonDisabled : lineCandidates;
        const picked = pickRandom(pool, run.rngState);
        if (picked && !picked.piece.isVolatile) {
          picked.piece.disabledThisRound = true;
          events.push({
            type: "BOSS_EVENT",
            bossRule: "saboteur",
            message: "Disabled 1 piece for the round",
            cell: picked.cell,
          });
        }
      }
    }
    for (const line of linesToClean) {
      const lineClearedPieces = clearedRecords.filter(
        (r) => line.cells.includes(r.cell) && r.piece.owner === "player",
      );
      const lcCtx = { ...baseCtx, line, clearedPieces: lineClearedPieces };
      if (!tilesDisabledForClear) {
        for (const cell of line.cells) {
          const tile = state.tiles[cell];
          if (tile && !isTileDisabled(tile)) {
            getTileDef(tile.defId)?.onLineCleared?.(lcCtx, tile);
          }
        }
      }
      bossDef?.onLineCleared?.(lcCtx);

      if (line.beaconLineId) {
        const beacon = state.beacons[line.beaconLineId];
        if (beacon) {
          const bDef = getBeaconDef(beacon.defId);
          if (bDef?.onPostClear) {
            const effLvl = getEffectiveBeaconLevel(
              beacon,
              bDef,
              state.crowningActiveThisSession,
              hasActiveCharm(state, "astrolabe") ? 1 : 0,
            );
            const beforeEvents = events.length;
            bDef.onPostClear(lcCtx, line.beaconLineId, beacon, effLvl);
            if (events.length > beforeEvents) {
              notifyKaleidoscopeBeaconTriggered(
                run,
                state,
                config,
                events,
                beacon,
                bDef,
                effLvl,
              );
            }
          }
        }
      }

      // Chronophage boss: +15% Enemy Speed per scored line clear (resets on Wipe).
      if (bossDef?.speedGainPerClear) {
        state.chronophageStacks += 1;
        events.push({
          type: "BOSS_EVENT",
          bossRule: "chronophage",
          message: `Speed +${state.chronophageStacks * 15}%`,
        });
      }
    }

    // The Rotator boss: after every scored line clear, remaining pieces rotate 90° clockwise
    // (Tiles & Beacons stay fixed; does not re-trigger line detection).
    if (bossDef?.rotatesBoardOnClear && linesToClean.length > 0) {
      const rotMap: readonly CellIndex[] = [2, 5, 8, 1, 4, 7, 0, 3, 6];
      const nextGrid: (PieceInstance | null)[] = Array.from(
        { length: 9 },
        () => null,
      );
      for (let i = 0; i < 9; i++) {
        const p = state.grid[i];
        if (!p) continue;
        const dest = rotMap[i]!;
        nextGrid[dest] = p;
        if (dest !== i) {
          events.push({
            type: "PIECE_MOVED",
            from: i as CellIndex,
            to: dest,
            pieceUid: p.uid,
            reason: "The Rotator",
          });
        }
      }
      state.grid = nextGrid;
      events.push({
        type: "BOSS_EVENT",
        bossRule: "rotator",
        message: "Board rotated 90° clockwise",
      });
    }

    return rewindTriggered;
  };

  // Helper to execute Rewinding volatile effect after line scoring & cleanup
  const applyBoardRewind = () => {
    for (let i = 0; i < 9; i++) {
      const cell = i as CellIndex;
      const p = state.grid[cell];
      if (!p || p.owner !== "enemy") continue;
      state.grid[cell] = null;
      events.push({
        type: "ENEMY_PIECE_DESTROYED",
        cell,
        pieceUid: p.uid,
        source: "Rewinding",
      });
      events.push({
        type: "PIECE_CLEARED",
        cell,
        pieceUid: p.uid,
        reason: "score",
      });
      notifyEnemyRemovedUnscored(run, state, config, events);
    }
    state.discardsRemaining += 1;
    events.push({ type: "BOARD_REWIND", source: "Rewinding" });
  };

  let rewindRequested = false;

  const resolveScoringSession = (
    linesToScore: CompletedLine[],
    opts: { isShatter: boolean; includeEnemyOs: boolean; labelSuffix?: string },
  ): boolean => {
    state.crowningActiveThisSession = false;
    state.pillarPinUsedThisSession = false;
    state.pillarPinUsedByUid = [];
    state.momentumFlareDoubledThisSession = false;
    state.retriggersThisSession = 0;
    state.paperLanternBurnedThisSession = false;
    state.copperChainTilesThisScore = 0;
    state.scoringSessions += 1;

    const snapshots = resolveCopySnapshots(state);
    const bossDef = getBossRuleDef(getEffectiveBossRuleId(state));
    const hasTrifurca = hasActiveCharm(state, "trifurca");
    const effectiveLineCount = linesToScore.length + (hasTrifurca ? 3 : 0);
    let forkBonusAdd = 0;
    if (effectiveLineCount > 1) {
      state.forksThisRound += 1;
      for (let i = 0; i < state.charms.length; i++) {
        const c = state.charms[i]!;
        if (!isCharmActive(state, c.uid)) continue;
        const cd = getCharmDef(c.defId);
        if (cd?.forkBonusAdd) forkBonusAdd += cd.forkBonusAdd;
        const copied = snapshots.charmCopies.get(i);
        if (copied) {
          const ccd = getCharmDef(copied.defId);
          if (ccd?.forkBonusAdd) forkBonusAdd += ccd.forkBonusAdd;
        }
      }
    }
    const effectiveForkStep = hasTrifurca ? 0.5 : config.forkBonusStep;
    const forkMult = bossDef?.suppressesForkBonus
      ? 1
      : effectiveLineCount > 1
        ? 1 + forkBonusAdd + effectiveForkStep * (effectiveLineCount - 1)
        : 1;
    events.push({
      type: "LINE_DETECTED",
      lines: linesToScore,
      forkMult,
      baseLineMult: config.baseLineMult ?? 2,
    });

    const scoredLines: CompletedLine[] = [];
    const lineResults = [];
    if (effectiveLineCount > 1) {
      run.forksTriggered += 1;
    }
    const orderedCompletedLines = [...linesToScore];
    const isPhysicalFork = linesToScore.length >= 2;
    const hasRotunda = hasActiveCharm(state, "rotunda");
    const sessionFormations = new Set<FormationId>();
    for (const l of orderedCompletedLines) {
      for (const fId of getEffectiveFormationsForLine(l, isPhysicalFork, hasRotunda)) {
        sessionFormations.add(fId);
      }
    }
    const mostPlayedBefore = getMostPlayedFormations(run);
    const matchedMostPlayed = Array.from(sessionFormations).some((fId) =>
      mostPlayedBefore.includes(fId),
    );
    const formationsState = ensureRunFormations(run);
    for (const fId of sessionFormations) {
      formationsState[fId].playCount += 1;
    }
    // Treasure Trove: +5 Base if session includes most-played Formation (ties count, incl. all 0s); resets otherwise.
    for (const charm of state.charms) {
      if (charm.defId !== "treasure_trove" || !isCharmActive(state, charm.uid)) continue;
      if (matchedMostPlayed) {
        const next = Number(charm.runtime.bonusBase ?? 0) + 5;
        charm.runtime.bonusBase = next;
        events.push({
          type: "TRIGGER_BADGE",
          source: "Treasure Trove",
          label: "+5 Base",
          value: 5,
          tone: "base",
        });
      } else if (Number(charm.runtime.bonusBase ?? 0) > 0) {
        charm.runtime.bonusBase = 0;
        events.push({
          type: "TRIGGER_BADGE",
          source: "Treasure Trove",
          label: "Reset!",
          tone: "dmg",
        });
      }
    }

    let activeSnapshots = snapshots;
    let sessionRadiantLv3Count = 0;
    for (const line of orderedCompletedLines) {
      const prevCharmLen = state.charms.length;
      const result = scoreCompletedLine({
        run,
        state,
        config,
        rngState: run.rngState,
        events,
        line,
        lineCount: effectiveLineCount,
        isPhysicalFork,
        allLines: orderedCompletedLines,
        snapshots: activeSnapshots,
      });
      if (state.charms.length !== prevCharmLen) {
        activeSnapshots = resolveCopySnapshots(state);
      }
      scoredLines.push(line);
      lineResults.push(result);
      state.lastScoredLineId = line.id;
      state.scoredLineCountsThisRound[line.id] =
        (state.scoredLineCountsThisRound[line.id] ?? 0) + 1;
      for (const cell of line.cells) {
        const p = state.grid[cell];
        if (p && p.owner === "player" && !isPlainPiece(p)) {
          state.usedOnlyPlainPiecesThisFight = false;
        }
      }
      const latestSnap =
        state.lineSnapshotsThisAction?.[
          state.lineSnapshotsThisAction.length - 1
        ];
      if (latestSnap)
        sessionRadiantLv3Count += latestSnap.radiantLv3BeaconTriggers;

      // The Tithe: rotate disabled Charm after each scored line (different Charm when 2+ exist)
      if (bossDef?.titheRotatesDisabledCharm && state.charms.length > 0) {
        const curUid = state.titheDisabledCharmUid;
        const pool =
          state.charms.length >= 2
            ? state.charms.filter((c) => c.uid !== curUid)
            : state.charms;
        const picked = pickRandom(pool, run.rngState);
        if (picked) {
          state.titheDisabledCharmUid = picked.uid;
          events.push({
            type: "BOSS_EVENT",
            bossRule: "tithe",
            message: `Disabled ${getCharmDef(picked.defId)?.name ?? "1 Charm"}`,
          });
        }
      }
    }
    if (sessionRadiantLv3Count > (state.maxRadiantLv3TriggersInSession ?? 0)) {
      state.maxRadiantLv3TriggersInSession = sessionRadiantLv3Count;
    }

    // Solar Dial: consecutive single-line scoring on the same line; any Fork (incl. Trifurca) or other line resets to ×1.0
    if (effectiveLineCount > 1) {
      state.solarDialLineId = null;
      state.solarDialTurns = 0;
    } else {
      const onlyLine = scoredLines[0];
      if (
        state.solarDialLineId !== null &&
        onlyLine?.id === state.solarDialLineId
      ) {
        state.solarDialTurns += 1;
      } else {
        state.solarDialLineId = onlyLine?.id ?? null;
        state.solarDialTurns = 0;
      }
    }
    for (const charm of state.charms) {
      if (charm.defId === "solar_dial") {
        charm.runtime.lineId = state.solarDialLineId;
        charm.runtime.bonusMultX = Number(
          (0.25 * state.solarDialTurns).toFixed(2),
        );
      }
    }

    // Trident Crest: check if targetLineId was scored; grow on Fork containing it; rotate after scoring on it
    if (
      state.tridentCrestLineId &&
      scoredLines.some((l) => l.beaconLineId === state.tridentCrestLineId)
    ) {
      state.tridentCrestScoredThisRound = true;
      if (effectiveLineCount >= 2) {
        for (const charm of state.charms) {
          if (
            charm.defId !== "trident_crest" ||
            !isCharmActive(state, charm.uid)
          )
            continue;
          const next = Number(
            (Number(charm.runtime.multBonus ?? 0) + 0.25).toFixed(2),
          );
          charm.runtime.multBonus = next;
          events.push({
            type: "TRIGGER_BADGE",
            source: "Trident Crest",
            label: `Grew +0.25× (×${Number((1 + next).toFixed(2))})`,
            tone: "mult",
          });
        }
      }
      const others = LINE_ORDER.filter((id) => id !== state.tridentCrestLineId);
      const nextLine = pickRandom(others, run.rngState) ?? others[0]!;
      state.tridentCrestLineId = nextLine;
      for (const charm of state.charms) {
        if (charm.defId === "trident_crest") {
          charm.runtime.targetLineId = nextLine;
        }
      }
    }

    const effectiveForkMult = lineResults[0]?.forkMult ?? forkMult;
    const sumLineDamage = lineResults.reduce(
      (acc, r) => acc + r.base * r.mult * r.globalMult,
      0,
    );
    const sumFollowUp = lineResults.reduce((acc, r) => acc + r.followUp, 0);
    const combinedAfterFork = sumLineDamage * effectiveForkMult;

    let sessionBaseAdd = 0;
    let sessionMulMult = 1;
    let sessionFollowUp = 0;
    const totalEngravingTriggers = lineResults.reduce(
      (acc, r) => acc + r.engravingTriggersCount,
      0,
    );
    const scoredCellsSet = new Set<CellIndex>();
    for (const r of lineResults) {
      for (const c of r.scoredCells) scoredCellsSet.add(c);
    }
    const scoredCells = Array.from(scoredCellsSet);

    const sessionCtxBase: Omit<ScoreSessionCtx, "isPrismCopy" | "actorUid"> = {
      ...makeBaseCtx(run, state, events),
      lines: scoredLines,
      lineCount: effectiveLineCount,
      scoredCells,
      engravingTriggersCount: totalEngravingTriggers,
      addBase: (amt) => {
        sessionBaseAdd += amt;
      },
      addMult: () => {},
      mulMult: (fac) => {
        sessionMulMult *= fac;
      },
      addFollowUp: (amt) => {
        sessionFollowUp += amt;
      },
      healPlayer: (amt, src) => {
        if (amt <= 0) return;
        const prev = state.playerHp;
        state.playerHp = Math.min(state.playerMaxHp, state.playerHp + amt);
        const gained = state.playerHp - prev;
        if (gained > 0) {
          events.push({
            type: "PLAYER_HEALED",
            amount: gained,
            remainingHp: state.playerHp,
            source: src,
          });
        }
      },
      gainAegis: (amt, src) => {
        if (amt <= 0) return;
        const maxStacks = config.aegisMaxStacks ?? 3;
        const before = state.aegisStacks;
        state.aegisStacks = Math.min(maxStacks, state.aegisStacks + amt);
        const gained = state.aegisStacks - before;
        if (gained > 0) {
          events.push({
            type: "AEGIS_GAINED",
            total: state.aegisStacks,
            source: src,
          });
        }
      },
    };

    // Track distinct mounted Beacons per category triggered in this scoring session (no Focal Tiles exposed)
    const mountedByCategory = new Map<TypedBeaconCategory, Set<string>>();
    for (const r of lineResults) {
      for (const mb of r.triggeredMountedBeacons) {
        let set = mountedByCategory.get(mb.category);
        if (!set) {
          set = new Set<string>();
          mountedByCategory.set(mb.category, set);
        }
        set.add(mb.uid);
      }
    }
    const fortuneBeaconTriggered = mountedByCategory.has("fortune");
    if (fortuneBeaconTriggered && state.lineSnapshotsThisAction) {
      for (const snap of state.lineSnapshotsThisAction) {
        if (snap.goldOnMint) snap.goldOnMintWithFortuneBeacon = true;
      }
    }
    for (const [cat, uidSet] of mountedByCategory.entries()) {
      if (uidSet.size < 2) continue;
      state.sameTypeBeaconMultiTriggersThisRound =
        (state.sameTypeBeaconMultiTriggersThisRound ?? 0) + 1;
      for (let i = 0; i < state.charms.length; i++) {
        const charm = state.charms[i]!;
        if (!isCharmActive(state, charm.uid)) continue;
        getCharmDef(charm.defId)?.onSameTypeBeaconsTriggered?.(
          { ...sessionCtxBase, isPrismCopy: false, actorUid: charm.uid },
          cat,
          charm,
        );
        const copied = snapshots.charmCopies.get(i);
        if (copied) {
          getCharmDef(copied.defId)?.onSameTypeBeaconsTriggered?.(
            { ...sessionCtxBase, isPrismCopy: true, actorUid: charm.uid },
            cat,
            copied,
          );
        }
      }
    }

    for (let i = 0; i < state.charms.length; i++) {
      const charm = state.charms[i]!;
      if (!isCharmActive(state, charm.uid)) continue;
      const cDef = getCharmDef(charm.defId);
      cDef?.onScoringSession?.(
        { ...sessionCtxBase, isPrismCopy: false, actorUid: charm.uid },
        charm,
      );
      const copied = snapshots.charmCopies.get(i);
      if (copied) {
        getCharmDef(copied.defId)?.onScoringSession?.(
          { ...sessionCtxBase, isPrismCopy: true, actorUid: charm.uid },
          copied,
        );
      }
    }

    let combinedTotalDamage = Math.max(
      0,
      Math.floor((combinedAfterFork + sessionBaseAdd) * sessionMulMult) +
        sumFollowUp +
        sessionFollowUp,
    );

    // Boss overkill modifiers: Sovereign (Minor, once negate >10× HP + lock charm) & Crucible (Major, cap >10× HP to 25% + 1 HP dmg)
    let crucibleHitDefeatedPlayer = false;
    if (
      bossDef?.sovereignNegateOverkillMult &&
      !state.sovereignNegatedThisFight &&
      combinedTotalDamage >
        state.enemyMaxHp * bossDef.sovereignNegateOverkillMult
    ) {
      state.sovereignNegatedThisFight = true;
      combinedTotalDamage = 0;
      events.push({
        type: "BOSS_EVENT",
        bossRule: "sovereign",
        message: "Hit >10× Boss HP negated!",
      });
      const unlockable = state.charms.filter(
        (c) => !state.lockedCharmUids.includes(c.uid),
      );
      if (
        unlockable.length > 0 &&
        !tryNegateBossSealCrackLock(run, state, config, events, "Charm Lock")
      ) {
        const picked = pickRandom(unlockable, run.rngState);
        if (picked) {
          state.lockedCharmUids.push(picked.uid);
          events.push({
            type: "BOSS_EVENT",
            bossRule: "sovereign",
            message: "Locked 1 Charm until Wipe",
          });
        }
      }
    } else if (
      bossDef?.overkillCapThresholdMult &&
      combinedTotalDamage > state.enemyMaxHp * bossDef.overkillCapThresholdMult
    ) {
      combinedTotalDamage = Math.floor(
        state.enemyMaxHp * (bossDef.overkillCapDamagePct ?? 0.25),
      );
      events.push({
        type: "BOSS_EVENT",
        bossRule: "crucible",
        message: `Overkill capped to ${Math.round((bossDef.overkillCapDamagePct ?? 0.25) * 100)}% HP (-${bossDef.overkillCapPlayerDmg ?? 1} HP)`,
      });
      applyPlayerDamage(
        run,
        state,
        bossDef.overkillCapPlayerDmg ?? 1,
        events,
        bossDef.name,
      );
      if (state.playerHp <= 0) {
        crucibleHitDefeatedPlayer = true;
      }
    }

    // Per-session Gilding: once per gilding piece in scoredCells against combinedTotalDamage
    const primaryLine = linesToScore[0]!;
    const primaryResult = lineResults[0]!;
    for (const cell of scoredCells) {
      const p = state.grid[cell];
      if (!p || p.owner !== "player") continue;
      const volDef = getPieceUpgrade(p.volatileTrait);
      if (volDef?.onLineScoreFinal) {
        volDef.onLineScoreFinal(
          {
            ...makeBaseCtx(run, state, events),
            line: primaryLine,
            lineCount: effectiveLineCount,
            pieces: scoredCells
              .map((c) => ({ cell: c, piece: state.grid[c]! }))
              .filter((e) => e.piece),
            addBase: () => {},
            addMult: () => {},
            mulMult: () => {},
            addFollowUp: () => {},
            healPlayer: () => {},
            gainAegis: () => {},
          },
          combinedTotalDamage,
          cell,
          p,
        );
      }
    }

    // Assemble & commit recursive ScoreLogNode for this session
    const sessionChildren: ScoreLogNode[] = lineResults.map((r) => r.logNode);
    if (sessionBaseAdd !== 0 || sessionMulMult !== 1 || sessionFollowUp !== 0) {
      sessionChildren.push({
        id: `session-${state.scoringSessions}-effects`,
        category: "group",
        label: "Session Effects",
        ...(sessionBaseAdd !== 0 ? { deltaBase: sessionBaseAdd } : {}),
        ...(sessionMulMult !== 1 ? { mulMult: sessionMulMult } : {}),
        ...(sessionFollowUp !== 0 ? { followUp: sessionFollowUp } : {}),
        defaultExpanded: false,
      });
    }
    events.push({
      type: "SCORE_LOG_COMMITTED",
      sessionNode: {
        id: `session-${state.scoringSessions}`,
        category: "session",
        label: opts.isShatter
          ? `Shatter (${primaryLine.id})`
          : linesToScore.length > 1
            ? `Fork (${linesToScore.length} lines)`
            : `Line ${primaryLine.id}`,
        ...(effectiveLineCount > 1 ? { isFork: true } : {}),
        totalDamage: combinedTotalDamage,
        defaultExpanded: true,
        children: sessionChildren,
      },
    });

    if (!getDevCheats().lockBossHp) {
      state.enemyHp -= combinedTotalDamage;
    }
    run.totalDamageDealt += combinedTotalDamage;
    run.totalLinesScored += linesToScore.length;
    state.bestSingleHit = Math.max(state.bestSingleHit, combinedTotalDamage);
    if (effectiveLineCount > 1) {
      run.biggestFork = Math.max(run.biggestFork, effectiveLineCount);
    }

    state.lastLine = {
      lineLabel: opts.labelSuffix
        ? `${primaryLine.id} ${opts.labelSuffix}`
        : linesToScore.length > 1
          ? `FORK (${linesToScore.map((l) => (l.isTorus ? "TORUS" : l.isRefracted ? "BENT" : l.isTrojan ? `${l.id}*` : l.id)).join("+")})`
          : primaryLine.isTorus
            ? "TORUS WRAP"
            : primaryLine.isRefracted
              ? "BENT LINE"
              : primaryLine.isTrojan
                ? `TROJAN (${primaryLine.id})`
                : primaryLine.id,
      lineCount: linesToScore.length,
      base: lineResults.reduce((acc, r) => acc + r.base, 0),
      mult: lineResults.reduce((acc, r) => acc + r.mult, 0),
      forkMult: effectiveForkMult,
      globalMult: primaryResult.globalMult * sessionMulMult,
      followUp: sumFollowUp + sessionFollowUp,
      totalDamage: combinedTotalDamage,
      cells: scoredCells,
    };

    events.push({
      type: "ENEMY_DAMAGED",
      amount: combinedTotalDamage,
      remainingHp: Math.max(0, state.enemyHp),
      source: linesToScore.length > 1 ? "FORK" : primaryLine.id,
    });

    const lethalLineId =
      state.enemyHp <= 0
        ? linesToScore.length > 1
          ? "FORK"
          : primaryLine.id
        : null;
    run.mostCoinsHeld = Math.max(run.mostCoinsHeld, state.coins);

    // Rotate Runic Tablet once per scoring session
    if (state.runicTabletEngraving && hasActiveCharm(state, "runic_tablet")) {
      const current = state.runicTabletEngraving;
      const others = ALL_STANDARD_ENGRAVINGS.filter((e) => e !== current);
      const next = pickRandom(others, run.rngState) ?? others[0]!;
      state.runicTabletEngraving = next;
      for (const c of state.charms) {
        if (c.defId === "runic_tablet") {
          c.runtime.activeEngraving = next;
        }
      }
    }

    const didRewind = cleanupLineRecords(scoredLines, opts.includeEnemyOs);
    if (didRewind) rewindRequested = true;

    // Apply Stagger strictly for extra physical lines scored (NOT increased by Trifurca)
    const extraPhysicalLines = Math.max(0, linesToScore.length - 1);
    if (extraPhysicalLines > 0) {
      staggerEnemyGauge(state, extraPhysicalLines * 10, events, "Fork Stagger");
    }

    // Coronation: when Crowning triggers, 1/3 chance per active copy (+ Prism) to add +1 copy to 1 random non-maxed triggered Beacon.
    if (state.crowningActiveThisSession) {
      const triggeredLines = Array.from(
        new Set(lineResults.flatMap((r) => r.triggeredBeaconLines)),
      );
      if (triggeredLines.length > 0) {
        const corSnapshots = resolveCopySnapshots(state);
        for (let i = 0; i < state.charms.length; i++) {
          const charm = state.charms[i]!;
          if (!isCharmActive(state, charm.uid)) continue;
          const copied = corSnapshots.charmCopies.get(i);
          let rolls = 0;
          if (charm.defId === "coronation") rolls += 1;
          if (copied?.defId === "coronation") rolls += 1;
          for (let r = 0; r < rolls; r++) {
            const upgradeable = triggeredLines.filter((lId) => {
              const b = state.beacons[lId];
              const bDef = b ? getBeaconDef(b.defId) : undefined;
              return Boolean(b && bDef && !isBeaconMaxed(b, bDef));
            });
            if (upgradeable.length === 0) break;
            if (
              rollChance(1, 3, state, run.rngState, {
                rabbitsFootMode: "positive_reroll",
              })
            ) {
              const pickedLine = pickRandom(upgradeable, run.rngState);
              const b = pickedLine ? state.beacons[pickedLine] : null;
              const bDef = b ? getBeaconDef(b.defId) : undefined;
              if (pickedLine && b && bDef) {
                const res = addBeaconUpgradeStep(b, bDef);
                events.push({
                  type: "BEACON_UPGRADED",
                  lineId: pickedLine,
                  defId: b.defId,
                  level: res.newLevel,
                  progress: res.progress,
                  required: res.required,
                });
                events.push({
                  type: "TRIGGER_BADGE",
                  source: "Coronation",
                  label: `${bDef.name} +1`,
                  tone: "count",
                });
              }
            }
          }
        }
      }
    }

    if (crucibleHitDefeatedPlayer || state.playerHp <= 0) {
      finishCombatDefeat(run, state, events, "Defeated by The Crucible");
      return true;
    }
    if (lethalLineId || state.enemyHp <= 0) {
      finishCombatVictory(
        run,
        state,
        events,
        lethalLineId
          ? `Cleared ${lethalLineId}`
          : "Finished by follow-up damage",
      );
      return true;
    }

    // Post-scoring Tension / Rage / Frenzy resolution (skipped if enemy died)
    const uniquePieces = scoredCells.length;
    const forkBonus = effectiveLineCount > 1 ? 1 : 0;
    const tensionDelta = uniquePieces + forkBonus;
    state.tension = Math.min(state.tensionMax, (state.tension ?? 0) + tensionDelta);
    if (state.tension >= state.tensionMax) {
      state.tension = 0;
      state.rageLevel = (state.rageLevel ?? 0) + 1;
      const minMax = config.tensionMinMax ?? 3;
      const nextMax = Math.max(
        minMax,
        state.tensionMax - (config.tensionDecayStep ?? 2),
      );
      state.tensionMax = nextMax;
      if (nextMax <= minMax && !state.isFrenzied) {
        state.isFrenzied = true;
        state.enemyStaggerRemaining = 0;
      }
      const rageDmg = state.rageLevel === 1 ? 0 : state.isFrenzied ? 2 : 1;
      if (rageDmg > 0) {
        applyPlayerDamage(
          run,
          state,
          rageDmg,
          events,
          state.isFrenzied ? "Frenzy" : "Rage",
          { bypassShield: true },
        );
      }
      events.push({
        type: "ENEMY_ENRAGED",
        rageLevel: state.rageLevel,
        isFrenzied: state.isFrenzied,
        newTensionMax: state.tensionMax,
        damageDealt: rageDmg,
      });
      if (state.playerHp <= 0) {
        finishCombatDefeat(
          run,
          state,
          events,
          state.isFrenzied ? "Defeated by Frenzy" : "Defeated by Rage",
        );
        return true;
      }
    }
    return false;
  };

  // Line Detection (ALWAYS BEFORE WIPE)
  const completedLines = detectPlayerLines(state);
  if (completedLines.length === 0) {
    refillPlacedHandSlot();
    if (rewindRequested) {
      applyBoardRewind();
    }
    if (isBoardFull(state)) {
      const wipeRes = resolveBoardWipe(run, "player");
      return { ok: true, events: [...events, ...wipeRes.events] };
    }
    state.enemyScoredLastTurn = false;
    if (skipsTurn) {
      state.subPhase = "PLAYER_INPUT";
      events.push({
        type: "GAUGE_ADVANCED",
        playerGauge: state.playerGauge,
        enemyGauge: state.enemyGauge,
        nextActor: "player",
        nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
      });
      events.push({ type: "TURN_CHANGED", turn: state.turn, next: "player" });
      return { ok: true, events };
    }
    fireTurnElapsed("player");
    state.volatilesPlayedThisTurn = 0;
    state.tricksPlayedThisTurn = 0;
    dispatchNextActor(run, state, events);
    return { ok: true, events };
  }

  let linesToScore = completedLines;
  if (getEffectiveBossRuleId(state) === "censor" && completedLines.length > 1) {
    const picked =
      pickRandom(completedLines, run.rngState) ?? completedLines[0]!;
    linesToScore = [picked];
    events.push({
      type: "BOSS_EVENT",
      bossRule: "censor",
      message: `Fork blocked — only ${picked.id} scored`,
    });
  }
  const ended = resolveScoringSession(linesToScore, {
    isShatter: false,
    includeEnemyOs: false,
  });
  if (ended) return { ok: true, events };
  refillPlacedHandSlot(true);

  if (rewindRequested) {
    applyBoardRewind();
    state.enemyScoredLastTurn = false;
    state.playerGauge = 0;
    state.subPhase = "PLAYER_INPUT";
    fireTurnElapsed("player");
    events.push({
      type: "GAUGE_ADVANCED",
      playerGauge: 0,
      enemyGauge: state.enemyGauge,
      nextActor: "player",
      nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
    });
    events.push({ type: "TURN_CHANGED", turn: state.turn, next: "player" });
    return { ok: true, events };
  }

  // Stage 6: Turn Handoff via Action Gauge
  state.enemyScoredLastTurn = false;
  if (skipsTurn) {
    state.subPhase = "PLAYER_INPUT";
    events.push({
      type: "GAUGE_ADVANCED",
      playerGauge: state.playerGauge,
      enemyGauge: state.enemyGauge,
      nextActor: "player",
      nextQueue: predictNextActors(state, 3, config.actionGaugeGoal),
    });
    events.push({ type: "TURN_CHANGED", turn: state.turn, next: "player" });
    return { ok: true, events };
  }
  fireTurnElapsed("player");
  state.volatilesPlayedThisTurn = 0;
  state.tricksPlayedThisTurn = 0;
  dispatchNextActor(run, state, events);

  return { ok: true, events };
}

function buildMinimaxTileContext(state: CombatState): MinimaxTileContext {
  if (areTilesDisabledByShroud(state)) return {};
  const lightningRodCells: CellIndex[] = [];
  const conveyorLinks: ConveyorLink[] = [];
  const spikeCells: CellIndex[] = [];
  const playerGainCells: CellIndex[] = [];
  const highPriorityPlayerGainCells: CellIndex[] = [];

  for (let i = 0; i < 9; i++) {
    const tile = state.tiles[i];
    if (!tile) continue;
    const cell = i as CellIndex;
    if (tile.defId === "conveyor_tile") {
      const { row, col } = getCellCoords(cell);
      const dir =
        typeof tile.runtime.direction === "string"
          ? tile.runtime.direction
          : "right";
      const dRow = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      const dCol = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const nRow = row + dRow;
      const nCol = col + dCol;
      if (nRow >= 0 && nRow <= 2 && nCol >= 0 && nCol <= 2) {
        conveyorLinks.push({ from: cell, to: (nRow * 3 + nCol) as CellIndex });
      }
    } else if (tile.defId === "spike_tile") {
      spikeCells.push(cell);
    } else if (tile.defId === "aegis_tile") {
      const def = getTileDef(tile.defId);
      if (!def?.isDormant?.(tile, state)) {
        highPriorityPlayerGainCells.push(cell);
      }
    } else if (
      tile.defId === "mint_tile" ||
      tile.defId === "fabricator_tile" ||
      tile.defId === "tempo_tile"
    ) {
      const def = getTileDef(tile.defId);
      if (!def?.isDormant?.(tile, state)) {
        playerGainCells.push(cell);
      }
    }
  }

  return {
    lightningRodCells,
    conveyorLinks,
    spikeCells,
    playerGainCells,
    highPriorityPlayerGainCells,
  };
}

export function resolveAiTurn(run: RunState): EngineActionResult {
  const state = run.combat;
  if (!state) return { ok: false, error: "No active combat", events: [] };
  if (state.subPhase !== "AI_THINKING") {
    return { ok: false, error: "Not AI turn", events: [] };
  }

  const events: GameEvent[] = [];
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  state.subPhase = "RESOLVING_AI_ACTION";

  const blockedCells: CellIndex[] = [
    ...state.sealedCells,
    ...state.crackedCells,
  ];
  const speeds = getEffectiveSpeeds(state);
  const aiCell = chooseAiMove(
    state.grid,
    blockedCells,
    state.aiDepth,
    {
      playerGauge: state.playerGauge,
      enemyGauge: 0,
      playerSpeed: speeds.playerSpeed,
      enemySpeed: speeds.enemySpeed,
      goal: config.actionGaugeGoal,
    },
    run.rngState,
    {
      flags: {
        ...config.minimaxFlags,
        rabbitsFoot:
          config.minimaxFlags.rabbitsFoot ||
          hasActiveCharm(state, "rabbits_foot"),
        deepConsider:
          config.minimaxFlags.deepConsider || Boolean(state.bossRule),
      },
      tiles: buildMinimaxTileContext(state),
    },
  );

  if (aiCell === null) {
    if (isBoardFull(state)) {
      const wipeRes = resolveBoardWipe(run, "enemy");
      return { ok: true, events: [...events, ...wipeRes.events] };
    }
    state.turn += 1;
    dispatchNextActor(run, state, events);
    return { ok: true, events };
  }

  const oPiece: PieceInstance = {
    uid: createUid(run, "o"),
    owner: "enemy",
    baseValue: 0,
    bonusBase: 0,
    bonusMult: 0,
    placedTurn: state.turn,
  };

  state.grid[aiCell] = oPiece;
  state.lastPlacedCell = aiCell;
  state.lastPlacedBy = "enemy";
  events.push({
    type: "PIECE_PLACED",
    owner: "enemy",
    cell: aiCell,
    pieceUid: oPiece.uid,
  });

  // Paper Lantern: loses -0.02× on every actual Enemy piece placement; vanishes at ×1.0 (ignores Everlasting)
  const lanternSnapshot = [...state.charms];
  for (const charm of lanternSnapshot) {
    if (charm.defId !== "paper_lantern") continue;
    if (!state.charms.includes(charm)) continue;
    if (!isCharmActive(state, charm.uid)) continue;
    const prev =
      typeof charm.runtime.currentMult === "number"
        ? charm.runtime.currentMult
        : 2.0;
    const next = Number((prev - 0.02).toFixed(2));
    charm.runtime.currentMult = Math.max(1.0, next);
    if (next <= 1.0) {
      const sIdx = state.charms.indexOf(charm);
      if (sIdx >= 0) state.charms.splice(sIdx, 1);
      const rIdx = run.charms.findIndex((c) => c.uid === charm.uid);
      if (rIdx >= 0) run.charms.splice(rIdx, 1);
      state.paperLanternBurnedOut = true;
      events.push({
        type: "TRIGGER_BADGE",
        source: "Paper Lantern",
        label: "Burned out!",
        tone: "mult",
      });
    }
  }

  // Optional FIFO decay fallback if configured
  if (config.maxEnemyPiecesOnBoard !== null) {
    const enemyEntries = state.grid
      .map((p, idx) =>
        p && p.owner === "enemy"
          ? {
              cell: idx as CellIndex,
              placedTurn: p.placedTurn ?? 0,
              uid: p.uid,
            }
          : null,
      )
      .filter(
        (e): e is { cell: CellIndex; placedTurn: number; uid: string } =>
          e !== null,
      )
      .sort((a, b) => a.placedTurn - b.placedTurn);
    while (enemyEntries.length > config.maxEnemyPiecesOnBoard) {
      const oldest = enemyEntries.shift();
      if (!oldest) break;
      state.grid[oldest.cell] = null;
      events.push({
        type: "PIECE_CLEARED",
        cell: oldest.cell,
        pieceUid: oldest.uid,
        reason: "wipe",
      });
      notifyEnemyRemoved(run, state, config, events);
    }
  }

  // AI Counterplay Order: Tile (Spike Tile + immediate enemy lethal check) -> Beacons (Toll Lantern)
  const baseCtx = makeBaseCtx(run, state, events);
  const enemyCtx = { ...baseCtx, cell: aiCell, piece: oPiece };

  const tile = state.tiles[aiCell];
  if (tile && !isTileDisabled(tile) && !areTilesDisabledByShroud(state)) {
    getTileDef(tile.defId)?.onEnemyPlaced?.(enemyCtx, tile);
  }

  if (state.enemyHp <= 0) {
    state.defeatedDuringAiTurn = true;
    finishCombatVictory(
      run,
      state,
      events,
      "Boss defeated by Counterplay Tile",
    );
    return { ok: true, events };
  }

  // Beacons watching lines containing aiCell
  if (state.grid[aiCell]) {
    const enemyBeaconLines = [...LINE_ORDER];
    for (const lineId of enemyBeaconLines) {
      const beacon = state.beacons[lineId];
      if (!beacon) continue;
      if (!STANDARD_LINES[lineId].includes(aiCell)) continue;
      const bDef = getBeaconDef(beacon.defId);
      if (!bDef?.onEnemyPlaced) continue;
      const astrolabeBonus = hasActiveCharm(state, "astrolabe") ? 1 : 0;
      const effLvl = getEffectiveBeaconLevel(
        beacon,
        bDef,
        false,
        astrolabeBonus,
      );
      const beforeEvents = events.length;
      bDef.onEnemyPlaced(enemyCtx, lineId, beacon, effLvl);
      if (events.length > beforeEvents) {
        notifyKaleidoscopeBeaconTriggered(
          run,
          state,
          config,
          events,
          beacon,
          bDef,
          effLvl,
          aiCell,
        );
      }
    }
  }

  // Record enemy turn & fire enemy-turn hooks (Pendulum Weight), decrement speed debuffs
  // before AI line/wipe checks so every completed AI placement triggers them.
  state.enemyTurnsTakenThisRound += 1;
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onEnemyTurnTaken?.(baseCtx, charm);
  }
  if (state.enemySpeedPenaltyTurns > 0) state.enemySpeedPenaltyTurns -= 1;
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onTurnElapsed?.(baseCtx, charm, "enemy");
  }

  // AI standard 8-line check BEFORE Wipe
  const aiLines = detectAiLines(state.grid);
  if (aiLines.length > 0) {
    const effectiveAiBoss = getEffectiveBossRuleId(state);
    const lineDmg = effectiveAiBoss
      ? config.bossLineDamage
      : config.enemyLineDamage;
    for (const line of aiLines) {
      applyPlayerDamage(
        run,
        state,
        lineDmg,
        events,
        `Enemy Line (${line.id})`,
      );
      for (const cell of line.cells) {
        const p = state.grid[cell];
        if (!p) continue;
        if (p.owner === "player") {
          notifyPlayerPieceRemovedFromBoard(state, events);
        } else if (p.owner === "enemy") {
          notifyEnemyRemoved(run, state, config, events);
        }
        state.grid[cell] = null;
        events.push({
          type: "PIECE_CLEARED",
          cell,
          pieceUid: p.uid,
          reason: "score",
        });
      }
      // Reset Toll Lantern once-per-enemy-line cooldown
      for (const lineId of LINE_ORDER) {
        const b = state.beacons[lineId];
        if (b?.defId === "toll_lantern") {
          b.runtime.usedSinceEnemyLine = false;
        }
      }
      getBossRuleDef(effectiveAiBoss)?.onEnemyLineScored?.(baseCtx);
      for (const charm of state.charms) {
        if (!isCharmActive(state, charm.uid)) continue;
        getCharmDef(charm.defId)?.onEnemyLineScored?.(baseCtx, charm);
      }
      state.enemyScoredLastTurn = true;
      if (state.playerHp <= 0) {
        finishCombatDefeat(run, state, events, "Defeated by Enemy line");
        return { ok: true, events };
      }
    }
  } else if (isBoardFull(state)) {
    const wipeRes = resolveBoardWipe(run, "enemy");
    return { ok: true, events: [...events, ...wipeRes.events] };
  }

  state.turn += 1;
  dispatchNextActor(run, state, events);
  return { ok: true, events };
}

export function useTrick(
  run: RunState,
  trickUid: string,
  target?: TrickTargetPayload,
): EngineActionResult {
  const state = run.combat;
  if (!state)
    return {
      ok: false,
      error: "Tricks can only be used in combat",
      events: [],
    };
  if (state.subPhase !== "PLAYER_INPUT") {
    return { ok: false, error: "Cannot use tricks right now", events: [] };
  }
  const idx = state.tricks.findIndex((t) => t.uid === trickUid);
  if (idx < 0) return { ok: false, error: "Trick not found", events: [] };
  const trick = state.tricks[idx]!;
  const def = getTrickDef(trick.defId);
  if (!def) return { ok: false, error: "Unknown trick", events: [] };

  const can = def.canUse(run, target);
  if (!can.ok)
    return { ok: false, error: can.reason ?? "Cannot use trick", events: [] };

  // Nullifier boss: playing a Trick costs $2 (disabled if coins < 2).
  const bossDef = getBossRuleDef(getEffectiveBossRuleId(state));
  const trickTax = bossDef?.trickCoinCost ?? 0;
  if (trickTax > 0 && state.coins < trickTax) {
    return {
      ok: false,
      error: `Nullifier requires $${trickTax} to play a Trick`,
      events: [],
    };
  }

  const events: GameEvent[] = [];
  const ctx = makeBaseCtx(run, state, events);
  const exec = def.execute(ctx, target);
  if (!exec.ok)
    return { ok: false, error: exec.error ?? "Trick failed", events };

  if (trickTax > 0) {
    addCoins(state, -trickTax, events, "Nullifier", true);
    run.coinsSpent += trickTax;
  }

  state.tricks.splice(idx, 1);
  run.tricksPlayed += 1;
  state.tricksPlayedThisTurn = (state.tricksPlayedThisTurn ?? 0) + 1;
  events.push({ type: "TRICK_USED", defId: def.id, name: def.name });

  // Auto-draw into any vacated Hand slots (e.g., Flash Paper destroying a Hand piece)
  refillHandToCap(state, run, events);

  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onTrickPlayed?.(ctx, charm);
  }

  // Guard: if player triggers a line using a trick (not in vertical slice tricks, safe check)
  return { ok: true, events };
}

/**
 * Discard all pieces currently in Hand into discardPile and draw a fresh hand (once per round default).
 */
export function discardAllHand(run: RunState): EngineActionResult {
  const state = run.combat;
  if (!state) return { ok: false, error: "No active combat", events: [] };
  if (state.subPhase !== "PLAYER_INPUT") {
    return { ok: false, error: "Can only discard on player turn", events: [] };
  }
  if (getEffectiveBossRuleId(state) === "miser") {
    return {
      ok: false,
      error: "Miser disables Discard All this combat",
      events: [],
    };
  }
  if (state.discardsRemaining <= 0) {
    return {
      ok: false,
      error: "No Discard All remaining this round",
      events: [],
    };
  }

  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const events: GameEvent[] = [];
  state.discardsRemaining -= 1;
  state.discardsUsedThisRound = (state.discardsUsedThisRound ?? 0) + 1;

  const discardedUids: string[] = [];
  const discardedPieces: PieceInstance[] = [];
  for (let i = 0; i < state.hand.length; i++) {
    const p = state.hand[i];
    if (p) {
      discardedUids.push(p.uid);
      discardedPieces.push(p);
      p.tempMaterial = undefined;
      state.discardPile.push(p);
      state.hand[i] = null;
    }
  }

  const drawnUids: string[] = [];
  for (let i = 0; i < config.handSize; i++) {
    const drawn = drawOnePiece(state, run, events, i);
    if (drawn) drawnUids.push(drawn.uid);
  }

  const baseCtx = makeBaseCtx(run, state, events);
  const discardSnapshots = resolveCopySnapshots(state);
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!;
    if (!isCharmActive(state, charm.uid)) continue;
    getCharmDef(charm.defId)?.onDiscardAll?.(
      { ...baseCtx, discardedPieces, isPrismCopy: false, actorUid: charm.uid },
      charm,
    );
    const copied = discardSnapshots.charmCopies.get(i);
    if (copied) {
      getCharmDef(copied.defId)?.onDiscardAll?.(
        { ...baseCtx, discardedPieces, isPrismCopy: true, actorUid: charm.uid },
        copied,
      );
    }
  }

  events.push({ type: "HAND_DISCARDED_ALL", discardedUids, drawnUids });
  return { ok: true, events };
}

/**
 * Reorder Charms at any time (including mid-combat for Blueprint Prism).
 */
export function reorderCharms(
  run: RunState,
  fromIndex: number,
  toIndex: number,
): EngineActionResult {
  const list = run.combat ? run.combat.charms : run.charms;
  if (
    fromIndex < 0 ||
    fromIndex >= list.length ||
    toIndex < 0 ||
    toIndex >= list.length
  ) {
    return { ok: false, error: "Invalid charm indices", events: [] };
  }
  if (fromIndex === toIndex) return { ok: true, events: [] };
  const [moved] = list.splice(fromIndex, 1);
  if (!moved) return { ok: false, error: "Missing charm", events: [] };
  list.splice(toIndex, 0, moved);
  if (run.combat) run.charms = [...run.combat.charms];
  return { ok: true, events: [] };
}

/**
 * Swap Beacons STRICTLY in SHOP or ROUND_PREP (locked during COMBAT unless dev cheat unlocks it).
 */
export function swapBeacons(
  run: RunState,
  fromLine: LineId,
  toLine: LineId,
): EngineActionResult {
  const unlockCombat = getDevCheats().unlockBeaconLockingInCombat;
  const inCombat = run.phase === "COMBAT" && Boolean(run.combat);
  if (
    run.phase !== "SHOP" &&
    run.phase !== "ROUND_PREP" &&
    !(unlockCombat && inCombat)
  ) {
    return { ok: false, error: "Beacons are locked during combat", events: [] };
  }
  if (fromLine === toLine) return { ok: true, events: [] };
  const activeBeacons = inCombat ? run.combat!.beacons : run.beacons;
  const a = activeBeacons[fromLine];
  const b = activeBeacons[toLine];
  if (!unlockCombat) {
    if (a?.beaconTag === "anchoring" || b?.beaconTag === "anchoring") {
      return {
        ok: false,
        error: "Anchoring Beacon cannot be moved",
        events: [],
      };
    }
    if (a?.locked || b?.locked) {
      return { ok: false, error: "Locked beacon cannot be moved", events: [] };
    }
  }
  activeBeacons[fromLine] = b;
  activeBeacons[toLine] = a;
  if (inCombat) {
    run.beacons[fromLine] = b;
    run.beacons[toLine] = a;
  }
  return { ok: true, events: [] };
}

/**
 * Merge a dragged Beacon into another matching non-max Beacon on the board.
 * Strictly in SHOP or ROUND_PREP (locked during COMBAT unless dev cheat unlocks it).
 * Contributes all copies invested in the source Beacon and inherits compatible tags.
 */
export function mergeBeacons(
  run: RunState,
  fromLine: LineId,
  toLine: LineId,
): EngineActionResult {
  const unlockCombat = getDevCheats().unlockBeaconLockingInCombat;
  const inCombat = run.phase === "COMBAT" && Boolean(run.combat);
  if (
    run.phase !== "SHOP" &&
    run.phase !== "ROUND_PREP" &&
    !(unlockCombat && inCombat)
  ) {
    return { ok: false, error: "Beacons are locked during combat", events: [] };
  }
  if (fromLine === toLine)
    return {
      ok: false,
      error: "Cannot merge a Beacon into itself",
      events: [],
    };
  const activeBeacons = inCombat ? run.combat!.beacons : run.beacons;
  const src = activeBeacons[fromLine];
  const dst = activeBeacons[toLine];
  if (!src || !dst)
    return {
      ok: false,
      error: "Both Beacon slots must be occupied",
      events: [],
    };
  if (!unlockCombat && (src.beaconTag === "anchoring" || src.locked)) {
    return { ok: false, error: "Anchoring Beacon cannot be moved", events: [] };
  }
  if (src.defId !== dst.defId) {
    return {
      ok: false,
      error: "Only identical Beacons can be merged",
      events: [],
    };
  }
  const def = getBeaconDef(dst.defId);
  if (!def) return { ok: false, error: "Unknown Beacon", events: [] };
  if (isBeaconMaxed(dst, def)) {
    return {
      ok: false,
      error: "Target Beacon is already max level",
      events: [],
    };
  }

  const copies = getBeaconTotalCopiesInvested(src, def);
  for (let i = 0; i < copies; i++) {
    if (isBeaconMaxed(dst, def)) break;
    addBeaconUpgradeStep(dst, def);
  }
  const mergedTag = resolveMergedBeaconTag(dst.beaconTag, src.beaconTag);
  if (mergedTag) {
    dst.beaconTag = mergedTag;
  }
  for (const key of ["bonusMult", "bonusBase", "roundBase"] as const) {
    const sVal = typeof src.runtime[key] === "number" ? src.runtime[key] : 0;
    const dVal = typeof dst.runtime[key] === "number" ? dst.runtime[key] : 0;
    if (sVal > 0 || dVal > 0) {
      dst.runtime[key] = Math.max(sVal, dVal);
    }
  }
  activeBeacons[fromLine] = null;
  if (inCombat) {
    run.beacons[fromLine] = null;
    run.beacons[toLine] = dst;
  }
  return { ok: true, events: [] };
}

/**
 * Convenience helper for deterministic testing of random float consumer.
 */
export function debugNextFloat(run: RunState): number {
  return nextFloat(run.rngState);
}
