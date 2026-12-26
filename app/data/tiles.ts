import { advancePlayerGauge } from "../engine/actionGauge";
import {
  addCoins,
  addVolatileToTray,
  createVolatilePiece,
  gainCharge,
  getBaseChargeCap,
  getCellCoords,
  getEffectiveMaterial,
  getMaterialMatchesAt,
  notifyEnemyRemovedUnscored,
  spendCharge,
  withPerRoundCap,
} from "../engine/effects";
import { defineTile } from "../engine/factories";
import { hasActiveCharm, isCharmActive } from "../engine/effects";
import { nextFloat, pickRandom } from "../engine/rng";
import type { CellIndex, VolatileId } from "../engine/types";

const ALL_VOLATILE_IDS: readonly VolatileId[] = [
  "smoldering",
  "surging",
  "echoing",
  "splintering",
  "hasting",
  "cleansing",
  "guarding",
  "shattering",
  "gilding",
  "rewinding",
] as const;

// TODO: Confirm provisional Tile prices, rarities, and Material Symbols icons.
export const TILES = [
  defineTile({
    id: "battery_tile",
    name: "Battery Tile",
    category: "Tile · Charge",
    description: "On piece scored here: {charge:+1 Charge}.",
    rarity: "common",
    cost: 4,
    visual: {
      icon: "i-material-symbols-battery-charging-full",
      bgClass: "bg-np-tetsukon/45",
      borderClass: "border-np-fuji/70",
      iconColorClass: "text-np-fuji",
    },
    onScorePiece(ctx) {
      gainCharge(ctx.state, ctx.config, 1, ctx.events, "Battery Tile", {
        cell: ctx.cell,
        run: ctx.run,
      });
    },
  }),
  defineTile({
    id: "forge_tile",
    name: "Forge-Tile",
    category: "Tile · Additive",
    description:
      "On piece scored here: If piece has a Material, {mult:+2 Mult}.",
    rarity: "common",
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
      "On piece scored here: If piece has a Material, {mult:×1.25 Mult}.",
    rarity: "uncommon",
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
    description: "Once: On piece played here: Gain {coins:+$2}. (Reset: Round)",
    rarity: "common",
    cost: 4,
    visual: {
      icon: "i-material-symbols-savings",
      bgClass: "bg-np-kyara/40",
      borderClass: "border-np-yamabuki/65",
      iconColorClass: "text-np-yamabuki",
    },
    onPiecePlaced(ctx, item) {
      withPerRoundCap(
        ctx.state,
        `mint_${item.uid}`,
        1,
        () => {
          addCoins(ctx.state, 2, ctx.events, "Mint Tile");
        },
        { respectFatigue: true },
      );
    },
    isDormant(item, state) {
      return (
        (state.capUsage[`mint_${item.uid}`] ?? 0) >= 1 ||
        Boolean(item.runtime.usedThisRound) ||
        state.fatigueActive
      );
    },
  }),
  defineTile({
    id: "spike_tile",
    name: "Spike Tile",
    category: "Tile · Counterplay",
    description:
      "On Enemy piece played here: Gain {coins:+$1} and reduce Enemy speed by {dmg:15%} until next Enemy action (cannot stack).",
    rarity: "common",
    cost: 4,
    visual: {
      icon: "i-material-symbols-crisis-alert",
      bgClass: "bg-np-kuwazome/40",
      borderClass: "border-np-kohaku/70",
      iconColorClass: "text-np-kohaku",
    },
    onEnemyPlaced(ctx) {
      addCoins(ctx.state, 1, ctx.events, "Spike Tile");
      ctx.state.spikeTileSlowActive = true;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Spike Tile",
        label: "Slow -15%",
        cell: ctx.cell,
        tone: "dmg",
      });
    },
  }),
  defineTile({
    id: "aegis_tile",
    name: "Aegis Tile",
    category: "Tile · Survival",
    description:
      "Once: On piece scored here: Gain {count:1} Aegis. (Reset: Round)",
    rarity: "uncommon",
    cost: 5,
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-onando/40",
      borderClass: "border-np-mizu/65",
      iconColorClass: "text-np-mizu",
    },
    onScorePiece(ctx, item) {
      withPerRoundCap(ctx.state, `aegis_${item.uid}`, 1, () => {
        ctx.gainAegis(1, "Aegis Tile");
      });
    },
    isDormant(item, state) {
      return (state.capUsage[`aegis_${item.uid}`] ?? 0) >= 1;
    },
  }),
  defineTile({
    id: "amplifying_tile",
    name: "Amplifying Tile",
    category: "Tile · Retrigger",
    description:
      "On piece scored here: Retrigger its Material & Engraving 1 extra time; Consume 1 charge per subsequent trigger, cost reset after line. Cannot be retriggered.",
    rarity: "rare",
    cost: 7,
    visual: {
      icon: "i-material-symbols-double-arrow",
      bgClass: "bg-np-tetsukon/45",
      borderClass: "border-np-benimidori/70",
      iconColorClass: "text-np-benimidori",
    },
    onScorePiece(ctx) {
      ctx.triggerInternalPieceRetrigger("amplifying_tile", "Amplifying Tile");
    },
  }),
  defineTile({
    id: "conveyor_tile",
    name: "Conveyor Tile",
    category: "Tile · Spatial",
    description:
      "Once: On piece played here: Push piece in the arrow direction (destroys Enemy pieces; enters locked cells). Direction randomizes each round. (Reset: Turn)",
    rarity: "common",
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
      "Once: On line cleared through here: Generate {count:1} random Volatile piece in Tray. (Reset: Round)",
    rarity: "uncommon",
    cost: 5,
    visual: {
      icon: "i-material-symbols-precision-manufacturing",
      bgClass: "bg-np-kyara/35",
      borderClass: "border-np-usugaki/65",
      iconColorClass: "text-np-usugaki",
    },
    onLineCleared(ctx, item) {
      withPerRoundCap(ctx.state, `fab_${item.uid}`, 1, () => {
        const trait =
          pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? "smoldering";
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
      "On piece scored here: {chance:1 / 5} chance for {mult:×2 Mult}, {chance:1 / 5} chance for {mult:×0.5 Mult}.",
    rarity: "uncommon",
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
      const mapOutcome = (r: number): 2 | 1 | 0.5 =>
        r < pGood ? 2 : r < pGood + pBad ? 0.5 : 1;
      const rolls = Math.max(1, ctx.guidingStarRolls);
      let outcome: 2 | 1 | 0.5 = 0.5;
      for (let i = 0; i < rolls; i++) {
        const candidate = mapOutcome(nextFloat(ctx.rngState));
        if (i === 0 || candidate > outcome) outcome = candidate;
      }
      if (outcome === 0.5 && hasActiveCharm(ctx.state, "rabbits_foot")) {
        const footCount = ctx.state.charms.filter(
          (c) => c.defId === "rabbits_foot" && isCharmActive(ctx.state, c.uid),
        ).length;
        for (let i = 0; i < footCount; i++) {
          if (nextFloat(ctx.rngState) < 0.25) {
            const rerolled = mapOutcome(nextFloat(ctx.rngState));
            outcome = rerolled;
            if (outcome > 0.5) break;
          }
        }
      }
      if (outcome === 2) {
        ctx.mulMult(2, "Roulette Win");
      } else if (outcome === 0.5) {
        ctx.mulMult(0.5, "Roulette Miss");
      }
    },
  }),
  defineTile({
    id: "tempo_tile",
    name: "Tempo Tile",
    category: "Tile · Tempo",
    description:
      "Once: On piece played here: Advance action {count:15%}. (Reset: Turn)",
    rarity: "uncommon",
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
      "On Steel or Copper piece scored here: Permanently gain {base:+5 Base} on this Tile.",
    rarity: "uncommon",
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
        ]) &&
        !ctx.state.fatigueActive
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
    isDormant(item, state) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b <= 0 && state.fatigueActive;
    },
  }),
  defineTile({
    id: "quarry_tile",
    name: "Quarry Tile",
    category: "Tile · Conditional",
    description:
      "On piece scored here: If piece has no Engraving, {base:+30 Base}.",
    rarity: "common",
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
      "Limit: {count:2}: On Obsidian or Volatile placed here: Permanently gain {mult:+0.5 Mult} on this Tile. (Reset: Score)",
    rarity: "uncommon",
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
      if (ctx.state.fatigueActive) return;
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
    isDormant(item, state) {
      const b =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (b > 0) return false;
      const g =
        typeof item.runtime.placeGrows === "number"
          ? item.runtime.placeGrows
          : 0;
      return g >= 2 || state.fatigueActive;
    },
  }),
  defineTile({
    id: "annealing_tile",
    name: "Annealing Tile",
    category: "Tile · Protection",
    description:
      "Passive: On Glass break here, prevent breaking and disable the piece for the rest of the round. Vanishing pieces have a fixed {chance:1 / 2} chance to lose Vanishing when leaving the board.",
    rarity: "uncommon",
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
    description:
      "Player piece here dynamically mimics the Material behavior of the player piece in Center without modifying the piece. Growth is disabled",
    rarity: "uncommon",
    cost: 5,
    visual: {
      icon: "i-material-symbols-flip",
      bgClass: "bg-np-noshime/45",
      borderClass: "border-np-mizu/70",
      iconColorClass: "text-np-mizu",
    },
  }),
  defineTile({
    id: "capacitor_tile",
    name: "Capacitor Tile",
    category: "Tile · Charge",
    description:
      "Once: On piece scored here: Spend {count:1} Charge to gain {base:+30 Base} for the rest of the round (doubles if Overcharged). (Reset: Scoring)",
    rarity: "common",
    cost: 4,
    initRuntime: () => ({ roundBase: 0 }),
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-tetsukon/45",
      borderClass: "border-np-fuji/70",
      iconColorClass: "text-np-sora",
    },
    onScorePiece(ctx, item) {
      const key = `cap_tile_${item.uid}_s${ctx.state.scoringSessions}`;
      withPerRoundCap(ctx.state, key, 1, () => {
        if (ctx.state.charge < 1) return;
        const wasOvercharged =
          ctx.state.charge > getBaseChargeCap(ctx.state, ctx.config);
        const spent = spendCharge(
          ctx.run,
          ctx.state,
          ctx.config,
          1,
          ctx.events,
          "Capacitor Tile",
          {
            duringScoring: true,
            cell: ctx.cell,
          },
        );
        if (spent >= 1) {
          const gain = wasOvercharged ? 60 : 30;
          const cur =
            typeof item.runtime.roundBase === "number"
              ? item.runtime.roundBase
              : 0;
          item.runtime.roundBase = cur + gain;
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Capacitor Tile",
            label: `+${gain} Base (Round)`,
            cell: ctx.cell,
            value: gain,
            tone: "base",
          });
        }
      });
      const rb =
        typeof item.runtime.roundBase === "number" ? item.runtime.roundBase : 0;
      if (rb > 0) ctx.addBase(rb, "Capacitor Tile");
    },
    isDormant(item, state) {
      const rb =
        typeof item.runtime.roundBase === "number" ? item.runtime.roundBase : 0;
      if (rb > 0) return false;
      return (
        (state.capUsage[`cap_tile_${item.uid}_s${state.scoringSessions}`] ??
          0) >= 1 || state.charge < 1
      );
    },
  }),
  defineTile({
    id: "lightning_rod_tile",
    name: "Lightning Rod Tile",
    category: "Tile · Counterplay",
    description:
      "Once: On Enemy piece played here: Spend {count:1} Charge to destroy it. (Reset: Full Charge)",
    rarity: "uncommon",
    cost: 5,
    initRuntime: () => ({ used: false }),
    visual: {
      icon: "i-material-symbols-flash-on",
      bgClass: "bg-np-kuwazome/45",
      borderClass: "border-np-fuji/70",
      iconColorClass: "text-np-yamabuki",
    },
    onEnemyPlaced(ctx, item) {
      if (item.runtime.used || ctx.state.charge < 1) return;
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        1,
        ctx.events,
        "Lightning Rod Tile",
        {
          duringScoring: false,
          cell: ctx.cell,
        },
      );
      if (spent >= 1) {
        item.runtime.used = true;
        ctx.state.grid[ctx.cell] = null;
        ctx.events.push({
          type: "ENEMY_PIECE_DESTROYED",
          cell: ctx.cell,
          pieceUid: ctx.piece.uid,
          source: "Lightning Rod Tile",
        });
        ctx.events.push({
          type: "PIECE_CLEARED",
          cell: ctx.cell,
          pieceUid: ctx.piece.uid,
          reason: "score",
        });
        notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events);
      }
    },
    onFullChargeReached(ctx) {
      if (ctx.item.runtime.used) {
        ctx.item.runtime.used = false;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Lightning Rod Tile",
          label: "Recharged!",
          cell: ctx.cell,
          tone: "chance",
        });
      }
    },
    isDormant(item, state) {
      return Boolean(item.runtime.used) || state.charge < 1;
    },
  }),
];
