import {
  addAegis,
  addCoins,
  addVolatileToTray,
  applyMaterialToPiece,
  createVolatilePiece,
  getEffectiveMaterial,
  normalizeVolatileMaterial,
  getOrthogonalNeighbors,
  notifyEnemyRemovedUnscored,
} from "../engine/effects";
import { definePieceUpgrade } from "../engine/factories";
import { pickRandom } from "../engine/rng";
import {
  STANDARD_LINES,
  type CellIndex,
  type VolatileId,
} from "../engine/types";

const NON_SPLINTERING_VOLATILES: readonly VolatileId[] = [
  "smoldering",
  "surging",
  "echoing",
  "hasting",
  "cleansing",
  "guarding",
  "shattering",
  "gilding",
  "rewinding",
] as const;

// TODO: Confirm final Material Symbols icon choices for individual Volatiles.
export const VOLATILES = [
  definePieceUpgrade({
    id: "smoldering",
    slot: "volatile",
    name: "Smoldering",
    category: "Volatile · Mult",
    description: "{mult:×3 Mult} on score.",
    visual: {
      icon: "i-material-symbols-whatshot",
      bgClass: "bg-np-kuwazome/75",
      borderClass: "border-np-imayoh border-dashed",
      iconColorClass: "text-np-imayoh",
    },
    onScore(ctx) {
      ctx.mulMult(3, "Smoldering");
    },
  }),
  definePieceUpgrade({
    id: "surging",
    slot: "volatile",
    name: "Surging",
    category: "Volatile · Spatial",
    description:
      "On place, copies its Material to {count:1} adjacent Pieces. (prioritizes pieces with no Material).",
    visual: {
      icon: "i-material-symbols-open-with",
      bgClass: "bg-np-kyara/70",
      borderClass: "border-np-usugaki border-dashed",
      iconColorClass: "text-np-yamabuki",
    },
    onPiecePlaced(ctx) {
      const rawMat = getEffectiveMaterial(ctx.piece);
      if (!rawMat) return;
      const copiedMat = normalizeVolatileMaterial(rawMat);
      const neighbors = getOrthogonalNeighbors(ctx.cell)
        .map((nCell) => ({ cell: nCell, piece: ctx.state.grid[nCell] }))
        .filter(
          (e): e is { cell: CellIndex; piece: NonNullable<typeof e.piece> } =>
            e.piece != null && e.piece.owner === "player" && !e.piece.isAnchor,
        );
      if (neighbors.length === 0) return;
      const withoutMat = neighbors.filter(
        (n) => !getEffectiveMaterial(n.piece),
      );
      const pool = withoutMat.length > 0 ? withoutMat : neighbors;
      const chosen = pickRandom(pool, ctx.rngState);
      if (!chosen) return;
      applyMaterialToPiece(chosen.piece, copiedMat);
      ctx.events.push({
        type: "PIECE_MUTATED",
        cell: chosen.cell,
        pieceUid: chosen.piece.uid,
        label: `Copied ${copiedMat}`,
        material: chosen.piece.material,
        bonusBase: chosen.piece.bonusBase,
        bonusMult: chosen.piece.bonusMult,
      });
    },
  }),
  definePieceUpgrade({
    id: "echoing",
    slot: "volatile",
    name: "Echoing",
    category: "Volatile · Retrigger",
    description: "Retriggers itself {count:1} extra time per cycle.",
    visual: {
      icon: "i-material-symbols-replay",
      bgClass: "bg-np-noshime/75",
      borderClass: "border-np-benimidori border-dashed",
      iconColorClass: "text-np-benimidori",
    },
    onScore(ctx) {
      ctx.triggerInternalPieceRetrigger("echoing", "Echoing");
    },
  }),
  definePieceUpgrade({
    id: "splintering",
    slot: "volatile",
    name: "Splintering",
    category: "Volatile · Bag/Gen",
    description:
      "When cleared, adds {count:1} random Volatile piece to Volatile Tray (cannot spawn Splintering).",
    visual: {
      icon: "i-material-symbols-auto-awesome",
      bgClass: "bg-np-tetsukon/75",
      borderClass: "border-np-nadeshiko border-dashed",
      iconColorClass: "text-np-nadeshiko",
    },
    onPieceCleared(ctx) {
      // Self-exclusion guardrail: Splintering never spawns Splintering.
      const trait =
        pickRandom(NON_SPLINTERING_VOLATILES, ctx.rngState) ?? "smoldering";
      const spawned = createVolatilePiece(ctx.run, ctx.config, {
        volatileTrait: trait,
        rngState: ctx.rngState,
      });
      addVolatileToTray(
        ctx.state,
        spawned,
        ctx.events,
        ctx.config,
        "Splintering",
      );
    },
  }),
  definePieceUpgrade({
    id: "hasting",
    slot: "volatile",
    name: "Hasting",
    category: "Volatile · Tempo",
    description: "Placing this piece does not consume your turn.",
    skipsTurnConsumption: true,
    visual: {
      icon: "i-material-symbols-fast-forward",
      bgClass: "bg-np-noshime/75",
      borderClass: "border-np-sora border-dashed",
      iconColorClass: "text-np-sora",
    },
  }),
  definePieceUpgrade({
    id: "cleansing",
    slot: "volatile",
    name: "Cleansing",
    category: "Volatile · Control",
    description:
      "On Cleansing piece played: immediately destroy {count:1} adjacent Enemy piece.",
    visual: {
      icon: "i-material-symbols-cleaning-services",
      bgClass: "bg-np-chitose/75",
      borderClass: "border-np-rokusyoh border-dashed",
      iconColorClass: "text-np-wakatake",
    },
    onPiecePlaced(ctx) {
      const adjEnemies = getOrthogonalNeighbors(ctx.cell).filter(
        (nc) => ctx.state.grid[nc]?.owner === "enemy",
      );
      if (adjEnemies.length === 0) return;
      // Prefer an O blocking a Player 2-in-a-row line
      const lineValues = Object.values(STANDARD_LINES);
      const blocking = adjEnemies.filter((oCell) =>
        lineValues.some((cells) => {
          if (!cells.includes(oCell)) return false;
          const xCount = cells.filter(
            (c) => c !== oCell && ctx.state.grid[c]?.owner === "player",
          ).length;
          return xCount === 2;
        }),
      );
      const targetCell = pickRandom(
        blocking.length > 0 ? blocking : adjEnemies,
        ctx.rngState,
      );
      if (targetCell == null) return;
      const enemyPiece = ctx.state.grid[targetCell];
      if (!enemyPiece) return;
      ctx.state.grid[targetCell] = null;
      ctx.events.push({
        type: "ENEMY_PIECE_DESTROYED",
        cell: targetCell,
        pieceUid: enemyPiece.uid,
        source: "Cleansing",
      });
      ctx.events.push({
        type: "PIECE_CLEARED",
        cell: targetCell,
        pieceUid: enemyPiece.uid,
        reason: "score",
      });
      notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events);
    },
  }),
  definePieceUpgrade({
    id: "guarding",
    slot: "volatile",
    name: "Guarding",
    category: "Volatile · Survival",
    description:
      "On piece played: Gain {count:1} Aegis.",
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-chitose/80",
      borderClass: "border-np-wakatake border-dashed",
      iconColorClass: "text-np-wakatake",
    },
    onPiecePlaced(ctx) {
      addAegis(ctx.state, ctx.config, 1, ctx.events, "Guarding");
    },
  }),
  definePieceUpgrade({
    id: "shattering",
    slot: "volatile",
    name: "Shattering",
    category: "Volatile · Spatial",
    description:
      "On piece played: Score {count:1} line through this cell (prioritizing most Enemy pieces, then fewest Player pieces) and clear all pieces on it.",
    triggersShatterLineOnPlace: true,
    visual: {
      icon: "i-material-symbols-explosion",
      bgClass: "bg-np-kuwazome/80",
      borderClass: "border-np-kohaku border-dashed",
      iconColorClass: "text-np-enji",
    },
  }),
  definePieceUpgrade({
    id: "gilding",
    slot: "volatile",
    name: "Gilding",
    category: "Volatile · Currency",
    description:
      "When scored, gain {coins:$} equal to half the cube root of the total score (max {coins:$25}).",
    visual: {
      icon: "i-material-symbols-monetization-on",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-yamabuki border-dashed",
      iconColorClass: "text-np-yamabuki",
    },
    onLineScoreFinal(ctx, finalDamage) {
      const coins = Math.min(
        25,
        Math.floor(0.5 * Math.cbrt(Math.max(0, finalDamage))),
      );
      if (coins > 0) {
        addCoins(ctx.state, coins, ctx.events, "Gilding");
      }
    },
  }),
  definePieceUpgrade({
    id: "rewinding",
    slot: "volatile",
    name: "Rewinding",
    category: "Volatile · Tempo",
    description:
      "When scored, clear the board, set Enemy Gauge to {count:0%}, and refund {count:1} Discard All.",
    triggersBoardRewind: true,
    visual: {
      icon: "i-material-symbols-history",
      bgClass: "bg-np-onando/80",
      borderClass: "border-np-mizu border-dashed",
      iconColorClass: "text-np-mizu",
    },
  }),
];
