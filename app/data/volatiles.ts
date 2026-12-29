import {
  addAegis,
  addCoins,
  addVolatileToTray,
  applyMaterialToPiece,
  createVolatilePiece,
  getEffectiveMaterial,
  isPieceDisabled,
  normalizeVolatileMaterial,
  getOrthogonalNeighbors,
  notifyEnemyRemovedUnscored,
} from "../engine/effects";
import { definePieceUpgrade } from "../engine/factories";
import { pickRandom } from "../engine/rng";
import { STANDARD_LINES, VOLATILE_IDS, type CellIndex } from "../engine/types";

const NON_SPLINTERING_VOLATILES = VOLATILE_IDS.filter(
  (id) => id !== "splintering",
);

// TODO: Confirm final Material Symbols icon choices for individual Volatiles.
export const VOLATILES = [
  definePieceUpgrade({
    id: "smoldering",
    slot: "volatile",
    name: "Smoldering",
    category: "Volatile · Mult",
    description: "{mult:×3 mult}.",
    keywords: ["volatile"],
    tags: ["mult", "single-use", "smoldering", "volatile", "xmult"],
    visual: {
      icon: "i-material-symbols-whatshot",
      bgClass: "bg-np-kuwazome",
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
      "{trigger:On place:} copy this {material:material} to {count:1} adjacent un-coated piece.",
    keywords: ["volatile", "material"],
    tags: ["material", "single-use", "spatial", "surging", "volatile"],
    visual: {
      icon: "i-material-symbols-open-with",
      bgClass: "bg-np-kyara",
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
            e.piece != null &&
            e.piece.owner === "player" &&
            !e.piece.isAnchor &&
            !isPieceDisabled(e.piece) &&
            !getEffectiveMaterial(e.piece),
        );
      if (neighbors.length === 0) return;
      const chosen = pickRandom(neighbors, ctx.rngState);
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
    description: "{retrigger:Retriggers} itself {count:+1} time.",
    keywords: ["volatile", "retrigger"],
    tags: ["echoing", "retrigger", "single-use", "volatile"],
    visual: {
      icon: "i-material-symbols-replay",
      bgClass: "bg-np-noshime",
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
      "{trigger:On place:} {count:+1} random {volatile:volatile} to tray.",
    keywords: ["volatile"],
    tags: ["bag", "single-use", "splintering", "tray", "volatile"],
    visual: {
      icon: "i-material-symbols-auto-awesome",
      bgClass: "bg-np-tetsukon",
      borderClass: "border-np-nadeshiko border-dashed",
      iconColorClass: "text-np-nadeshiko",
    },
    onPiecePlaced(ctx) {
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
    description: "Playing this does not use your turn.",
    keywords: ["volatile"],
    tags: ["hasting", "single-use", "tempo", "volatile"],
    skipsTurnConsumption: true,
    visual: {
      icon: "i-material-symbols-fast-forward",
      bgClass: "bg-np-noshime",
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
      "{trigger:On place:} {remove:remove} {count:1} enemy piece (prefer adjacent).",
    keywords: ["volatile"],
    tags: ["cleansing", "control", "remove", "single-use", "volatile"],
    visual: {
      icon: "i-material-symbols-cleaning-services",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-rokusyoh border-dashed",
      iconColorClass: "text-np-wakatake",
    },
    onPiecePlaced(ctx) {
      const adjEnemies = getOrthogonalNeighbors(ctx.cell).filter(
        (nc) => ctx.state.grid[nc]?.owner === "enemy",
      );
      let targetCell: CellIndex | null | undefined;
      if (adjEnemies.length > 0) {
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
        targetCell = pickRandom(
          blocking.length > 0 ? blocking : adjEnemies,
          ctx.rngState,
        );
      } else {
        const allEnemies: CellIndex[] = [];
        for (let i = 0; i < 9; i++) {
          if (ctx.state.grid[i]?.owner === "enemy") {
            allEnemies.push(i as CellIndex);
          }
        }
        targetCell = pickRandom(allEnemies, ctx.rngState);
      }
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
    description: "{trigger:On place:} {shield:+2 shield}.",
    keywords: ["volatile", "shield"],
    tags: ["guarding", "shield", "single-use", "survival", "volatile"],
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-wakatake border-dashed",
      iconColorClass: "text-np-wakatake",
    },
    onPiecePlaced(ctx) {
      addAegis(ctx.state, ctx.config, 2, ctx.events, "Guarding");
    },
  }),
  definePieceUpgrade({
    id: "gilding",
    slot: "volatile",
    name: "Gilding",
    category: "Volatile · Currency",
    description: "Gain more {coins:$} based on damage done (max {coins:$8}).",
    keywords: ["volatile"],
    tags: ["coins", "currency", "gilding", "single-use", "volatile"],
    visual: {
      icon: "i-material-symbols-monetization-on",
      bgClass: "bg-np-kyara",
      borderClass: "border-np-yamabuki border-dashed",
      iconColorClass: "text-np-yamabuki",
    },
    onLineScoreFinal(ctx, finalDamage) {
      const coins = Math.min(
        8,
        Math.floor(Math.log10(Math.max(1, finalDamage)) * 1.35),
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
      "{trigger:On score:} {remove:remove} all enemy pieces and {discard:+1 discard}.",
    keywords: ["volatile", "discard"],
    tags: ["discard", "remove", "rewinding", "single-use", "tempo", "volatile"],
    triggersBoardRewind: true,
    visual: {
      icon: "i-material-symbols-history",
      bgClass: "bg-np-onando",
      borderClass: "border-np-mizu border-dashed",
      iconColorClass: "text-np-mizu",
    },
  }),
];
