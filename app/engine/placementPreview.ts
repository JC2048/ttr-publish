import {
  FORMATIONS,
  ensureRunFormations,
  getEffectiveFormationsForLine,
  getFormationStats,
} from "../data/formations";
import { advancePlayerGauge, getEffectiveSpeeds, predictNextActors, staggerEnemyGauge } from "./actionGauge";
import { getEffectiveConfig } from "./config";
import {
  areTilesDisabledByShroud,
  getActiveCharmCountWithPrism,
  getCellCoords,
  getEffectiveBeaconLevel,
  getEffectiveBossRuleId,
  getMaterialMatchesAt,
  hasActiveCharm,
  isCharmActive,
  isPieceDisabled,
  isPlainPiece,
  isTileDisabled,
} from "./effects";
import { getBeaconDef, getBossRuleDef, getCharmDef, getPieceUpgrade } from "./factories";
import { detectPlayerLines } from "./lineDetector";
import {
  CORNER_CELLS,
  LINE_ORDER,
  STANDARD_LINES,
  type ActionActor,
  type CellIndex,
  type CombatState,
  type CompletedLine,
  type FormationId,
  type GameEvent,
  type LineId,
  type OwnedItemState,
  type PieceInstance,
  type RunState,
} from "./types";

export interface PlacementPreviewLine {
  line: CompletedLine;
  formationIds: FormationId[];
  label: string;
  base: number;
  mult: number;
  cells: CellIndex[];
}

export interface PlacementPreviewResult {
  lines: PlacementPreviewLine[];
  allScoredCells: CellIndex[];
  isFork: boolean;
  forkMult: number;
  actionOrderChanged: boolean;
  nextQueueAfter: ActionActor[];
  tensionBefore: number;
  tensionMaxBefore: number;
  tensionAdded: number;
  tensionAfter: number;
  willEnrage: boolean;
  predictedRageLevel: number;
  predictedIsFrenzied: boolean;
  predictedEnemySpeed: number;
}

function cloneItemShallow(item: OwnedItemState | null): OwnedItemState | null {
  if (!item) return null;
  return { ...item, runtime: item.runtime ? { ...item.runtime } : {} };
}

function clonePieceShallow(piece: PieceInstance | null): PieceInstance | null {
  if (!piece) return null;
  return { ...piece, runtime: piece.runtime ? { ...piece.runtime } : {} };
}

function cloneCombatForPreview(state: CombatState): CombatState {
  const beacons: Record<LineId, OwnedItemState | null> = {
    R0: cloneItemShallow(state.beacons.R0),
    R1: cloneItemShallow(state.beacons.R1),
    R2: cloneItemShallow(state.beacons.R2),
    C0: cloneItemShallow(state.beacons.C0),
    C1: cloneItemShallow(state.beacons.C1),
    C2: cloneItemShallow(state.beacons.C2),
    D0: cloneItemShallow(state.beacons.D0),
    D1: cloneItemShallow(state.beacons.D1),
  };
  return {
    ...state,
    grid: state.grid.map(clonePieceShallow),
    tiles: state.tiles.map(cloneItemShallow),
    beacons,
    charms: state.charms.map((c) => cloneItemShallow(c)!),
    capUsage: { ...state.capUsage },
    scoredLineCountsThisRound: { ...state.scoredLineCountsThisRound },
    sealedCells: [...state.sealedCells],
    crackedCells: [...state.crackedCells],
    lockedCharmUids: [...state.lockedCharmUids],
  };
}

function buildFormationLabel(formationIds: readonly FormationId[]): string {
  return formationIds.map((id) => FORMATIONS[id].name).join(" + ");
}

/**
 * Pure dry-run placement preview. Never mutates live RunState/CombatState or RNG.
 */
export function previewPiecePlacement(
  run: RunState,
  source: "hand" | "volatile",
  pieceUid: string,
  targetCell: CellIndex,
): PlacementPreviewResult | null {
  const state = run.combat;
  if (!state || state.subPhase !== "PLAYER_INPUT") return null;
  if (state.grid[targetCell] !== null) return null;
  if (state.sealedCells.includes(targetCell) || state.crackedCells.includes(targetCell)) {
    return null;
  }

  const pool = source === "hand" ? state.hand : state.volatileTray;
  const origPiece = pool.find((p) => p?.uid === pieceUid);
  if (!origPiece) return null;

  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const simState = cloneCombatForPreview(state);
  const simPiece = clonePieceShallow(origPiece)!;
  const simEvents: GameEvent[] = [];

  simPiece.placedThisTurn = true;
  simPiece.movedThisTurn = false;
  simState.grid[targetCell] = simPiece;
  simState.lastPlacedCell = targetCell;
  simState.lastPlacedBy = "player";

  let placedCellFinal: CellIndex = targetCell;
  const tilesDisabledByShroud = areTilesDisabledByShroud(simState);

  // Simulate Conveyor slide (matches tiles.ts conveyor_tile)
  const placedTile = simState.tiles[targetCell];
  if (placedTile && !isTileDisabled(placedTile) && !tilesDisabledByShroud) {
    if (placedTile.defId === "conveyor_tile" && !simPiece.movedThisTurn) {
      const { row, col } = getCellCoords(targetCell);
      const dir = typeof placedTile.runtime.direction === "string" ? placedTile.runtime.direction : "right";
      const dRow = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      const dCol = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const nRow = row + dRow;
      const nCol = col + dCol;
      if (nRow >= 0 && nRow <= 2 && nCol >= 0 && nCol <= 2) {
        const destCell = (nRow * 3 + nCol) as CellIndex;
        if (simState.grid[destCell]?.owner !== "player") {
          simState.grid[destCell] = simPiece;
          simState.grid[targetCell] = null;
          simPiece.movedThisTurn = true;
          placedCellFinal = destCell;
          simState.lastPlacedCell = destCell;
        }
      }
    }

    // Deterministic placement tempo: Tempo Tile (+15% AA, 1/turn)
    if (placedTile.defId === "tempo_tile") {
      const capKey = `tempo_${placedTile.uid}_t${simState.turn}`;
      if ((simState.capUsage[capKey] ?? 0) < 1) {
        simState.capUsage[capKey] = 1;
        advancePlayerGauge(simState, 15, config, simEvents, "Tempo Tile", { cell: targetCell });
      }
    }
  }

  // Deterministic placement tempo: Slipstream Stone (+10% AA on Swift)
  if (simPiece.engraving === "swift") {
    const slipCount = getActiveCharmCountWithPrism(simState, "slipstream_stone");
    for (let i = 0; i < slipCount; i++) {
      advancePlayerGauge(simState, 10, config, simEvents, "Slipstream Stone", {
        cell: placedCellFinal,
        fromSwift: true,
      });
    }
  }

  // Deterministic placement tempo: Hasting volatile skips turn consumption
  const skipsTurn = Boolean(getPieceUpgrade(simPiece.volatileTrait)?.skipsTurnConsumption);
  if (skipsTurn) {
    simState.queuedPlayerTurns = (simState.queuedPlayerTurns ?? 0) + 1;
  }

  // Detect player lines (respects Amber cannot-complete-line)
  const completedLines = detectPlayerLines(simState);
  const formationsState = ensureRunFormations(run);

  let lines: PlacementPreviewLine[] = [];
  let isFork = false;
  let forkMult = 1;
  const allScoredCellSet = new Set<CellIndex>();
  const tensionBefore = state.tension ?? 0;
  const tensionMaxBefore = state.tensionMax ?? config.tensionBaseMax;
  let tensionAdded = 0;
  let tensionAfter = tensionBefore;
  let willEnrage = false;
  let predictedRageLevel = state.rageLevel ?? 0;
  let predictedIsFrenzied = Boolean(state.isFrenzied);

  if (completedLines.length >= 1) {
    const isPhysicalFork = completedLines.length >= 2;
    isFork = isPhysicalFork;
    const hasRotunda = hasActiveCharm(simState, "rotunda");
    const hasTrifurca = hasActiveCharm(simState, "trifurca");
    const bossDef = getBossRuleDef(getEffectiveBossRuleId(simState));
    const effectiveLineCount = completedLines.length + (hasTrifurca ? 3 : 0);

    let forkBonusAdd = 0;
    if (effectiveLineCount > 1) {
      for (const c of simState.charms) {
        if (!isCharmActive(simState, c.uid)) continue;
        const cd = getCharmDef(c.defId);
        if (cd?.forkBonusAdd) forkBonusAdd += cd.forkBonusAdd;
      }
    }
    const effectiveForkStep = hasTrifurca ? 0.5 : config.forkBonusStep;
    forkMult = bossDef?.suppressesForkBonus
      ? 1
      : effectiveLineCount > 1
        ? 1 + forkBonusAdd + effectiveForkStep * (effectiveLineCount - 1)
        : 1;

    const astrolabeBonus = hasActiveCharm(simState, "astrolabe") ? 1 : 0;
    const isSilencer = getEffectiveBossRuleId(simState) === "silencer";
    const pocketWatchCount = getActiveCharmCountWithPrism(simState, "pocket_watch");
    const copperCoilCount = getActiveCharmCountWithPrism(simState, "copper_coil");
    const plainCanvasCount = getActiveCharmCountWithPrism(simState, "plain_canvas");

    const hasRoyalDecree = hasActiveCharm(simState, "royal_decree");
    const crowningActive = completedLines.some((l) => {
      const sorted = [...l.cells].sort((a, b) => a - b) as CellIndex[];
      const lPieces = sorted
        .map((c) => ({ cell: c, piece: simState.grid[c] }))
        .filter((e): e is { cell: CellIndex; piece: PieceInstance } => e.piece != null && e.piece.owner === "player");
      return Boolean(
        (simState.lastPlacedCell !== null &&
          lPieces.some((lp) => lp.cell === simState.lastPlacedCell && lp.piece.engraving === "crowning")) ||
          (hasRoyalDecree && lPieces.some((lp) => lp.piece.engraving === "crowning")),
      );
    });

    for (const line of completedLines) {
      const formationIds = getEffectiveFormationsForLine(line, isPhysicalFork, hasRotunda);
      let base = 0;
      let mult = config.baseLineMult ?? 0;
      for (const fId of formationIds) {
        const lvl = formationsState[fId]?.level ?? 1;
        const stats = getFormationStats(fId, lvl);
        base += stats.base;
        mult = Number((mult + stats.mult).toFixed(2));
      }
      for (const c of line.cells) allScoredCellSet.add(c);
      lines.push({
        line,
        formationIds,
        label: buildFormationLabel(formationIds),
        base,
        mult,
        cells: [...line.cells],
      });

      const sortedCells = [...line.cells].sort((a, b) => a - b) as CellIndex[];
      const linePieces = sortedCells
        .map((c) => ({ cell: c, piece: simState.grid[c] }))
        .filter((e): e is { cell: CellIndex; piece: PieceInstance } => e.piece != null && e.piece.owner === "player");
      const allPlain = linePieces.every((lp) => isPlainPiece(lp.piece));
      const silencerBlocks = isSilencer && allPlain;

      // Deterministic per-piece scoring tempo: Swift & Chilling
      for (const { cell, piece } of linePieces) {
        if (isPieceDisabled(piece)) continue;
        if (piece.engraving === "swift") {
          advancePlayerGauge(simState, 10, config, simEvents, "Swift", {
            cell,
            fromLineScore: true,
            fromSwift: true,
          });
        }
        if (piece.engraving === "chilling") {
          const shardCount = CORNER_CELLS.includes(cell)
            ? getActiveCharmCountWithPrism(simState, "icicle_shard")
            : 0;
          const amount = 5 * Math.pow(2, shardCount);
          staggerEnemyGauge(simState, amount, simEvents, "Chilling", cell);
        }

        // Snare Flare (per-piece Beacon on intersecting lines)
        if (!line.isTrojan && !silencerBlocks && !(isSilencer && isPlainPiece(piece))) {
          for (const bLineId of LINE_ORDER) {
            if (!STANDARD_LINES[bLineId].includes(cell)) continue;
            const bItem = simState.beacons[bLineId];
            if (!bItem || bItem.defId !== "snare_flare") continue;
            const bDef = getBeaconDef(bItem.defId);
            if (!bDef) continue;
            const effLvl = getEffectiveBeaconLevel(bItem, bDef, crowningActive, astrolabeBonus);
            const amt = [2.5, 5, 7.5, 10][Math.max(0, Math.min(3, effLvl - 1))] ?? 2.5;
            staggerEnemyGauge(simState, amt, simEvents, "Snare Flare", cell);
          }
        }
      }

      // Chrono Lighthouse (1/round AA + Speed on watched line)
      if (line.beaconLineId && !silencerBlocks && !line.isTrojan) {
        const wb = simState.beacons[line.beaconLineId];
        if (wb && wb.defId === "chrono_lighthouse" && !wb.runtime.usedThisRound) {
          const bDef = getBeaconDef(wb.defId);
          if (bDef) {
            wb.runtime.usedThisRound = true;
            const effLvl = getEffectiveBeaconLevel(wb, bDef, crowningActive, astrolabeBonus);
            const aa = [40, 70, 100, 130][Math.max(0, Math.min(3, effLvl - 1))] ?? 40;
            const spd = [10, 15, 20, 25][Math.max(0, Math.min(3, effLvl - 1))] ?? 10;
            advancePlayerGauge(simState, aa, config, simEvents, "Chrono Lighthouse", { fromLineScore: true });
            simState.playerBonusSpeedThisRound = (simState.playerBonusSpeedThisRound ?? 0) + spd;
          }
        }
      }

      // Pocket Watch (+50% AA on diagonal formation)
      if (formationIds.includes("diagonal") && pocketWatchCount > 0) {
        for (let i = 0; i < pocketWatchCount; i++) {
          advancePlayerGauge(simState, 50, config, simEvents, "Pocket Watch", { fromLineScore: true });
        }
      }

      // Copper Coil (+10% AA per Copper piece scored)
      if (copperCoilCount > 0) {
        const copperCount = linePieces.filter((p) =>
          getMaterialMatchesAt(simState, p.cell, p.piece, ["copper"]),
        ).length;
        if (copperCount > 0) {
          for (let i = 0; i < copperCoilCount; i++) {
            advancePlayerGauge(simState, copperCount * 10, config, simEvents, "Copper Coil", {
              fromLineScore: true,
            });
          }
        }
      }

      // Plain Canvas (+2 Speed on 2+ plain pieces)
      if (plainCanvasCount > 0) {
        const plainCount = linePieces.filter((p) => isPlainPiece(p.piece)).length;
        if (plainCount >= 2) {
          const canvasCharm = simState.charms.find(
            (c) => c.defId === "plain_canvas" && isCharmActive(simState, c.uid),
          );
          if (canvasCharm) {
            canvasCharm.runtime.bonusSpeed = Number(canvasCharm.runtime.bonusSpeed ?? 0) + 2 * plainCanvasCount;
          }
        }
      }
    }

    // Spurred Heel activates after 1st scoring session
    simState.scoringSessions += 1;

    // Fork 10% Stagger per extra physical line
    const extraPhysicalLines = Math.max(0, completedLines.length - 1);
    if (extraPhysicalLines > 0) {
      staggerEnemyGauge(simState, extraPhysicalLines * 10, simEvents, "Fork Stagger");
    }

    // Dry-run Tension / Rage / Frenzy prediction (unique scored player pieces + fork bonus)
    const uniquePlayerPieces = Array.from(allScoredCellSet).filter(
      (c) => simState.grid[c]?.owner === "player",
    ).length;
    const forkBonus = effectiveLineCount > 1 ? 1 : 0;
    tensionAdded = uniquePlayerPieces + forkBonus;
    tensionAfter = Math.min(tensionMaxBefore, tensionBefore + tensionAdded);
    willEnrage = tensionBefore + tensionAdded >= tensionMaxBefore;
    if (willEnrage) {
      predictedRageLevel = (simState.rageLevel ?? 0) + 1;
      const minMax = config.tensionMinMax ?? 3;
      const nextMax = Math.max(
        minMax,
        tensionMaxBefore - (config.tensionDecayStep ?? 2),
      );
      predictedIsFrenzied = Boolean(simState.isFrenzied) || nextMax <= minMax;
      simState.rageLevel = predictedRageLevel;
      simState.tensionMax = nextMax;
      simState.tension = 0;
      if (predictedIsFrenzied) {
        simState.isFrenzied = true;
        simState.enemyStaggerRemaining = 0;
      }
    }
  }

  const predictedEnemySpeed = getEffectiveSpeeds(simState).enemySpeed;

  // Compare baseline next 4 actors (after current player turn resolves with no tempo change)
  // vs simulated next 4 actors (after this placement's deterministic tempo effects).
  const baselineAfter = predictNextActors(
    { ...state, subPhase: "RESOLVING_PLAYER_ACTION" },
    4,
    config.actionGaugeGoal,
  );
  const simAfter = predictNextActors(
    { ...simState, subPhase: "RESOLVING_PLAYER_ACTION" },
    4,
    config.actionGaugeGoal,
  );
  const actionOrderChanged = baselineAfter.some((actor, idx) => actor !== simAfter[idx]);
  const nextQueueAfter: ActionActor[] = ["player", ...simAfter];

  return {
    lines,
    allScoredCells: Array.from(allScoredCellSet),
    isFork,
    forkMult,
    actionOrderChanged,
    nextQueueAfter,
    tensionBefore,
    tensionMaxBefore,
    tensionAdded,
    tensionAfter,
    willEnrage,
    predictedRageLevel,
    predictedIsFrenzied,
    predictedEnemySpeed,
  };
}
