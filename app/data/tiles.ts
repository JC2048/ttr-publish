import { advancePlayerGauge, staggerEnemyGauge } from "../engine/actionGauge";
import {
  addCoins,
  addVolatileToTray,
  createVolatilePiece,
  getCellCoords,
  getEffectiveMaterial,
  getMaterialMatchesAt,
  notifyEnemyRemovedUnscored,
  withPerRoundCap,
} from "../engine/effects";
import { defineTile } from "../engine/factories";
import { hasActiveCharm, isCharmActive } from "../engine/effects";
import { nextFloat, pickRandom } from "../engine/rng";
import { VOLATILE_IDS, type CellIndex } from "../engine/types";

// TODO: Confirm provisional Tile prices and Material Symbols icons.
export const TILES = [
  defineTile({
    id: "forge_tile",
    name: "Forge-Tile",
    category: "Tile · Additive",
    description: "{trigger:Scored piece with material:} {mult:+2 mult}.",
    keywords: [],
    tags: ["additive", "material", "mult", "tile"],
    cost: 4,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-kuwazome/35",
      borderClass: "border-np-imayoh/60",
      iconColorClass: "text-np-imayoh",
    },
    onScorePiece(ctx) {
      if (getEffectiveMaterial(ctx.piece)) {
        ctx.addMult(2, "Forge-Tile");
      }
    },
  }),
  defineTile({
    id: "alloy_tile",
    name: "Alloy Tile",
    category: "Tile · Mult",
    description:
      "{trigger:Scored piece with} {material:material}{trigger::} {mult:×1.25 mult}.",
    keywords: ["material"],
    tags: ["material", "mult", "tile", "xmult"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-layers",
      bgClass: "bg-np-kyara/35",
      borderClass: "border-np-kohaku/65",
      iconColorClass: "text-np-usugaki",
    },
    onScorePiece(ctx) {
      if (getEffectiveMaterial(ctx.piece)) {
        ctx.mulMult(1.25, "Alloy Tile");
      }
    },
  }),
  defineTile({
    id: "mint_tile",
    name: "Mint Tile",
    category: "Tile · Currency",
    description: "{trigger:First piece played here each round:} {coins:+$2}.",
    keywords: [],
    tags: ["coins", "currency", "tile"],
    cost: 4,
    visual: {
      icon: "i-material-symbols-savings",
      bgClass: "bg-np-kyara/40",
      borderClass: "border-np-yamabuki/65",
      iconColorClass: "text-np-yamabuki",
    },
    onPiecePlaced(ctx, item) {
      withPerRoundCap(ctx.state, `mint_${item.uid}`, 1, () => {
        addCoins(ctx.state, 2, ctx.events, "Mint Tile");
      });
    },
    isDormant(item, state) {
      return (
        (state.capUsage[`mint_${item.uid}`] ?? 0) >= 1 ||
        Boolean(item.runtime.usedThisRound)
      );
    },
  }),
  defineTile({
    id: "spike_tile",
    name: "Spike Tile",
    category: "Tile · Counterplay",
    description:
      "{trigger:Enemy piece placed here:} {coins:+$1} and {stagger:stagger} enemy {count:25%}.",
    keywords: ["stagger"],
    tags: ["coins", "counterplay", "stagger", "tile"],
    cost: 4,
    visual: {
      icon: "i-material-symbols-crisis-alert",
      bgClass: "bg-np-kuwazome/40",
      borderClass: "border-np-kohaku/70",
      iconColorClass: "text-np-kohaku",
    },
    onEnemyPlaced(ctx) {
      addCoins(ctx.state, 1, ctx.events, "Spike Tile");
      staggerEnemyGauge(ctx.state, 25, ctx.events, "Spike Tile", ctx.cell);
    },
  }),
  defineTile({
    id: "aegis_tile",
    name: "Shield Tile",
    category: "Tile · Survival",
    description:
      "{trigger:First piece scored here each round:} {shield:+1 shield}.",
    keywords: ["shield"],
    tags: ["shield", "survival", "tile"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-onando/40",
      borderClass: "border-np-mizu/65",
      iconColorClass: "text-np-mizu",
    },
    onScorePiece(ctx, item) {
      withPerRoundCap(ctx.state, `aegis_${item.uid}`, 1, () => {
        ctx.gainAegis(1, "Shield Tile");
      });
    },
    isDormant(item, state) {
      return (state.capUsage[`aegis_${item.uid}`] ?? 0) >= 1;
    },
  }),
  defineTile({
    id: "conveyor_tile",
    name: "Conveyor Tile",
    category: "Tile · Spatial",
    description:
      "{trigger:On place:} slide piece {count:1} cell along arrow (can {remove:remove} enemy piece). Direction is set once on install.",
    keywords: [],
    tags: ["remove", "spatial", "tile"],
    cost: 4,
    initRuntime: () => ({ direction: "right" }),
    visual: {
      icon: "i-material-symbols-east",
      bgClass: "bg-np-onando/35",
      borderClass: "border-np-rokusyoh/65",
      iconColorClass: "text-np-rokusyoh",
    },
    onPiecePlaced(ctx, item) {
      if (ctx.piece.movedThisTurn) return;
      const { row, col } = getCellCoords(ctx.cell);
      const dir =
        typeof item.runtime.direction === "string"
          ? item.runtime.direction
          : "right";
      const dRow = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      const dCol = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const nRow = row + dRow;
      const nCol = col + dCol;
      if (nRow < 0 || nRow > 2 || nCol < 0 || nCol > 2) return;

      const destCell = (nRow * 3 + nCol) as CellIndex;
      const occupant = ctx.state.grid[destCell];
      // Cannot push onto a player-owned piece; CAN push onto enemy O or locked/cracked cells.
      if (occupant?.owner === "player") return;
      if (occupant?.owner === "enemy") {
        ctx.events.push({
          type: "ENEMY_PIECE_DESTROYED",
          cell: destCell,
          pieceUid: occupant.uid,
          source: "Conveyor Tile",
        });
        ctx.events.push({
          type: "PIECE_CLEARED",
          cell: destCell,
          pieceUid: occupant.uid,
          reason: "score",
        });
        notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events);
      }

      ctx.state.grid[destCell] = ctx.piece;
      ctx.state.grid[ctx.cell] = null;
      ctx.piece.movedThisTurn = true;
      if (ctx.state.tiles[destCell]?.defId === "conveyor_tile") {
        ctx.state.conveyorToConveyorTriggered = true;
      }
      ctx.events.push({
        type: "PIECE_MOVED",
        from: ctx.cell,
        to: destCell,
        pieceUid: ctx.piece.uid,
        reason: "Conveyor Tile",
      });
    },
  }),
  defineTile({
    id: "fabricator_tile",
    name: "Fabricator Tile",
    category: "Tile · Bag/Gen",
    description:
      "{trigger:First line scored here each round:} {count:+1} random {volatile:volatile}.",
    keywords: ["volatile"],
    tags: ["bag", "tile", "tray", "volatile"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-precision-manufacturing",
      bgClass: "bg-np-kyara/35",
      borderClass: "border-np-usugaki/65",
      iconColorClass: "text-np-usugaki",
    },
    onLineCleared(ctx, item) {
      withPerRoundCap(ctx.state, `fab_${item.uid}`, 1, () => {
        const trait = pickRandom(VOLATILE_IDS, ctx.rngState) ?? "smoldering";
        const piece = createVolatilePiece(ctx.run, ctx.config, {
          volatileTrait: trait,
          rngState: ctx.rngState,
        });
        addVolatileToTray(
          ctx.state,
          piece,
          ctx.events,
          ctx.config,
          "Fabricator Tile",
        );
      });
    },
    isDormant(item, state) {
      return (state.capUsage[`fab_${item.uid}`] ?? 0) >= 1;
    },
  }),
  defineTile({
    id: "roulette_tile",
    name: "Roulette Tile",
    category: "Tile · Probability",
    description:
      "{trigger:On score:} {chance:1/5} chance for {mult:×2 mult}; {chance:1/5} chance to lose {coins:$2}.",
    keywords: [],
    tags: ["chance", "coins", "mult", "probability", "tile", "xmult"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-casino",
      bgClass: "bg-np-tetsukon/45",
      borderClass: "border-np-fuji/70",
      iconColorClass: "text-np-fuji",
    },
    onScorePiece(ctx) {
      const loadedDieCount = ctx.state.charms.filter(
        (c) => c.defId === "loaded_die" && isCharmActive(ctx.state, c.uid),
      ).length;
      const probMult = Math.pow(2, loadedDieCount);
      const pGood = Math.min(1, (1 / 5) * probMult);
      const pBad = Math.min(
        Math.max(0, 1 - pGood),
        Math.min(1, (1 / 5) * probMult),
      );
      const mapOutcome = (r: number): 2 | 1 | 0 =>
        r < pGood ? 2 : r < pGood + pBad ? 0 : 1;
      const rolls = Math.max(1, ctx.guidingStarRolls);
      let outcome: 2 | 1 | 0 = 0;
      for (let i = 0; i < rolls; i++) {
        const candidate = mapOutcome(nextFloat(ctx.rngState));
        if (i === 0 || candidate > outcome) outcome = candidate;
      }
      if (outcome === 0 && hasActiveCharm(ctx.state, "rabbits_foot")) {
        const footCount = ctx.state.charms.filter(
          (c) => c.defId === "rabbits_foot" && isCharmActive(ctx.state, c.uid),
        ).length;
        for (let i = 0; i < footCount; i++) {
          if (nextFloat(ctx.rngState) < 0.25) {
            const rerolled = mapOutcome(nextFloat(ctx.rngState));
            outcome = rerolled;
            if (outcome > 0) break;
          }
        }
      }
      if (outcome === 2) {
        ctx.mulMult(2, "Roulette Win");
      } else if (outcome === 0) {
        addCoins(ctx.state, -2, ctx.events, "Roulette Miss", true);
      }
    },
  }),
  defineTile({
    id: "tempo_tile",
    name: "Tempo Tile",
    category: "Tile · Tempo",
    description:
      "{trigger:Piece played here:} {advance:advance} {count:15%} (1/turn).",
    keywords: ["advance"],
    tags: ["advance", "tempo", "tile"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-np-noshime/40",
      borderClass: "border-np-sora/70",
      iconColorClass: "text-np-sora",
    },
    onPiecePlaced(ctx, item) {
      withPerRoundCap(
        ctx.state,
        `tempo_${item.uid}_t${ctx.state.turn}`,
        1,
        () => {
          advancePlayerGauge(
            ctx.state,
            15,
            ctx.config,
            ctx.events,
            "Tempo Tile",
            { cell: ctx.cell },
          );
        },
      );
    },
    isDormant(item, state) {
      return (state.capUsage[`tempo_${item.uid}_t${state.turn}`] ?? 0) >= 1;
    },
  }),
  defineTile({
    id: "foundry_tile",
    name: "Foundry Tile",
    category: "Tile · Growth",
    description:
      "{steel:Steel} {trigger:or} {copper:copper} {trigger:scored here:} tile permanently gains {base:+5 base}.",
    keywords: ["steel", "copper"],
    tags: ["base", "copper", "growth", "steel", "tile"],
    cost: 5,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-construction",
      bgClass: "bg-np-noshime/45",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onScorePiece(ctx, item) {
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (cur > 0) ctx.addBase(cur, "Foundry Tile");
      if (
        getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, [
          "steel",
          "copper",
        ])
      ) {
        const next = cur + 5;
        item.runtime.bonusBase = next;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Foundry Tile",
          label: `Grew +5 Base`,
          cell: ctx.cell,
          value: 5,
          tone: "base",
        });
      }
    },
    isDormant() {
      return false;
    },
  }),
  defineTile({
    id: "quarry_tile",
    name: "Quarry Tile",
    category: "Tile · Conditional",
    description:
      "{trigger:Scored piece without} {engraving:engraving}{trigger::} {base:+30 base}.",
    keywords: ["engraving"],
    tags: ["base", "conditional", "engraving", "tile"],
    cost: 4,
    visual: {
      icon: "i-material-symbols-terrain",
      bgClass: "bg-np-keshizumi/45",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-byakuroku",
    },
    onScorePiece(ctx) {
      if (!ctx.piece.engraving) {
        ctx.addBase(30, "Quarry Tile");
      }
    },
  }),
  defineTile({
    id: "kiln_tile",
    name: "Kiln Tile",
    category: "Tile · Conditional",
    description:
      "{obsidian:Obsidian} {trigger:or} {volatile:volatile} {trigger:played here:} tile permanently gains {mult:+0.5 mult} (max {count:2}/score).",
    keywords: ["obsidian", "volatile"],
    tags: ["conditional", "growth", "mult", "obsidian", "tile", "volatile"],
    cost: 5,
    initRuntime: () => ({ bonusMult: 0, placeGrows: 0 }),
    visual: {
      icon: "i-material-symbols-fireplace",
      bgClass: "bg-np-kuwazome/45",
      borderClass: "border-np-imayoh/75",
      iconColorClass: "text-np-nadeshiko",
    },
    onPiecePlaced(ctx, item) {
      const qualifies =
        Boolean(ctx.piece.isVolatile) ||
        getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["obsidian"]);
      if (!qualifies) return;
      const grows =
        typeof item.runtime.placeGrows === "number"
          ? item.runtime.placeGrows
          : 0;
      if (grows >= 2) return;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = Number((cur + 0.5).toFixed(2));
      item.runtime.placeGrows = grows + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Kiln Tile",
        label: "Grew +0.5 Mult",
        cell: ctx.cell,
        tone: "mult",
      });
    },
    onScorePiece(ctx, item) {
      const bonusMult =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (bonusMult > 0) ctx.addMult(bonusMult, "Kiln Tile");
      item.runtime.placeGrows = 0;
    },
    isDormant(item) {
      const b =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (b > 0) return false;
      const g =
        typeof item.runtime.placeGrows === "number"
          ? item.runtime.placeGrows
          : 0;
      return g >= 2;
    },
  }),
  defineTile({
    id: "annealing_tile",
    name: "Annealing Tile",
    category: "Tile · Protection",
    description:
      "{glass:Glass} scored here cannot break; instead {disabled:disable} it this round. {vanishing:Vanishing} pieces have a fixed {chance:1/2} chance to not vanish.",
    keywords: ["glass", "disabled", "vanishing"],
    tags: ["disabled", "glass", "protection", "tile", "vanishing"],
    cost: 5,
    preventsGlassShatter: true,
    visual: {
      icon: "i-material-symbols-health-and-safety",
      bgClass: "bg-np-onando/45",
      borderClass: "border-np-mizu/70",
      iconColorClass: "text-np-byakuroku",
    },
  }),
  defineTile({
    id: "mirror_tile",
    name: "Mirror Tile",
    category: "Tile · Spatial",
    description: "Piece here copies center piece's {material:material trait}.",
    keywords: ["material"],
    tags: ["center", "material", "spatial", "tile"],
    cost: 5,
    visual: {
      icon: "i-material-symbols-flip",
      bgClass: "bg-np-noshime/45",
      borderClass: "border-np-mizu/70",
      iconColorClass: "text-np-mizu",
    },
  }),
];
