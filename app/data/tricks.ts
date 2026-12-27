import { advancePlayerGauge } from "../engine/actionGauge";
import { getEffectiveConfig } from "../engine/config";
import {
  addAegis,
  addVolatileToTray,
  applyEngravingToPiece,
  applyMaterialToPiece,
  createVolatilePiece,
  gainCharge,
  getEffectivePermanentBagSize,
  getVolatileTrayCap,
  notifyEnemyRemovedUnscored,
  spendCharge,
} from "../engine/effects";
import { defineTrick } from "../engine/factories";
import { pickRandom } from "../engine/rng";
import {
  VOLATILE_IDS,
  type EngravingId,
  type MaterialId,
  type VisualToken,
} from "../engine/types";

// Amber is excluded from Volatile material rolls (V6 Rule 3A). Copper IS included.
const BASE_MATERIAL_IDS: readonly MaterialId[] = [
  "steel",
  "gold",
  "glass",
  "jade",
  "obsidian",
  "neon",
  "copper",
] as const;

const MATERIAL_IMBUE_SPECS: readonly {
  id: MaterialId;
  name: string;
  visual: VisualToken;
}[] = [
  {
    id: "steel",
    name: "Steel",
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-noshime/55",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
  },
  {
    id: "gold",
    name: "Gold",
    visual: {
      icon: "i-material-symbols-monetization-on",
      bgClass: "bg-np-kyara/55",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  },
  {
    id: "glass",
    name: "Glass",
    visual: {
      icon: "i-material-symbols-diamond",
      bgClass: "bg-np-onando/45",
      borderClass: "border-np-mizu border-dashed",
      iconColorClass: "text-np-mizu",
    },
  },
  {
    id: "jade",
    name: "Jade",
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose/65",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
  },
  {
    id: "obsidian",
    name: "Obsidian",
    visual: {
      icon: "i-material-symbols-security",
      bgClass: "bg-np-tetsukon/80",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
  },
  {
    id: "neon",
    name: "Neon",
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-kuwazome/55",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-nadeshiko",
    },
  },
  {
    id: "amber",
    name: "Amber",
    visual: {
      icon: "i-material-symbols-spa",
      bgClass: "bg-np-kyara/70",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
  },
  {
    id: "copper",
    name: "Copper",
    visual: {
      icon: "i-material-symbols-cable",
      bgClass: "bg-np-kyara/60",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-rokusyoh",
    },
  },
];

const ENGRAVING_IMBUE_SPECS: readonly {
  id: EngravingId;
  name: string;
  visual: VisualToken;
}[] = [
  {
    id: "blazing",
    name: "Blazing",
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-imayoh",
    },
  },
  {
    id: "wandering",
    name: "Wandering",
    visual: {
      icon: "i-material-symbols-explore",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-sora",
    },
  },
  {
    id: "resonant",
    name: "Resonant",
    visual: {
      icon: "i-material-symbols-waves",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-benimidori",
    },
  },
  {
    id: "fated",
    name: "Fated",
    visual: {
      icon: "i-material-symbols-casino",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-fuji",
    },
  },
  {
    id: "swift",
    name: "Swift",
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-yamabuki",
    },
  },
  {
    id: "chilling",
    name: "Chilling",
    visual: {
      icon: "i-material-symbols-ac-unit",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-mizu",
    },
  },
  {
    id: "empowering",
    name: "Empowering",
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-fuji",
    },
  },
  {
    id: "crowning",
    name: "Crowning",
    visual: {
      icon: "i-material-symbols-crown",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-yamabuki",
    },
  },
  {
    id: "warding",
    name: "Warding",
    visual: {
      icon: "i-material-symbols-health-and-safety",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-wakatake",
    },
  },
];

// TODO: Confirm provisional Trick prices, rarities, and Material Symbols icons.
const UTILITY_TRICKS = [
  defineTrick({
    id: "vanishing_act",
    name: "Vanishing Act",
    category: "Trick · Control",
    description: "Remove {count:1} Enemy piece from the board this turn.",
    rarity: "common",
    cost: 2,
    trickGroup: "utility",
    targetMode: "ENEMY_CELL",
    visual: {
      icon: "i-material-symbols-visibility-off",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
    canUse(run, target) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      if (target && typeof target.cell === "number") {
        const p = run.combat.grid[target.cell];
        if (!p || p.owner !== "enemy")
          return { ok: false, reason: "Pick an enemy O" };
      } else {
        const hasO = run.combat.grid.some((p) => p?.owner === "enemy");
        if (!hasO) return { ok: false, reason: "No enemy O on board" };
      }
      return { ok: true };
    },
    execute(ctx, target) {
      if (target?.cell === undefined)
        return { ok: false, error: "Select an enemy O" };
      const p = ctx.state.grid[target.cell];
      if (!p || p.owner !== "enemy")
        return { ok: false, error: "Target must be enemy O" };
      ctx.state.grid[target.cell] = null;
      ctx.events.push({
        type: "PIECE_CLEARED",
        cell: target.cell,
        pieceUid: p.uid,
        reason: "trick",
      });
      notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events);
      return { ok: true };
    },
  }),
  defineTrick({
    id: "clean_slate",
    name: "Clean Slate",
    category: "Trick · Utility",
    description:
      "Remove the installed Tile from {count:1} chosen board cell. Usable in Shop and Combat.",
    rarity: "common",
    cost: 2,
    trickGroup: "utility",
    targetMode: "TILE_CELL",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-cleaning-services",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-rokusyoh",
      iconColorClass: "text-np-rokusyoh",
    },
    canUse(run, target) {
      const tiles = run.combat ? run.combat.tiles : run.tiles;
      if (target && typeof target.cell === "number") {
        return tiles[target.cell]
          ? { ok: true }
          : { ok: false, reason: "Pick a cell with a Tile" };
      }
      return tiles.some((t) => t !== null)
        ? { ok: true }
        : { ok: false, reason: "No installed Tiles to remove" };
    },
    execute(ctx, target) {
      if (target?.cell === undefined)
        return { ok: false, error: "Select a cell with a Tile" };
      if (!ctx.state.tiles[target.cell])
        return { ok: false, error: "No Tile on that cell" };
      ctx.state.tiles[target.cell] = null;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Clean Slate",
        label: "Tile Removed",
        cell: target.cell,
        tone: "count",
      });
      return { ok: true };
    },
    executeInShop(run, target) {
      if (target?.cell === undefined)
        return { ok: false, error: "Select a cell with a Tile" };
      if (!run.tiles[target.cell])
        return { ok: false, error: "No Tile on that cell" };
      run.tiles[target.cell] = null;
      return { ok: true };
    },
  }),
  defineTrick({
    id: "shell_game",
    name: "Shell Game",
    category: "Trick · Spatial",
    description: "Swap any {count:2} occupied pieces on the grid.",
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "TWO_OCCUPIED_CELLS",
    visual: {
      icon: "i-material-symbols-swap-horiz",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-sora",
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      const swappable = run.combat.grid.filter((p) => p !== null).length;
      return swappable >= 2
        ? { ok: true }
        : { ok: false, reason: "Need 2 pieces on board" };
    },
    execute(ctx, target) {
      if (!target?.cells)
        return { ok: false, error: "Select 2 occupied cells" };
      const [a, b] = target.cells;
      const pa = ctx.state.grid[a];
      const pb = ctx.state.grid[b];
      if (!pa || !pb)
        return { ok: false, error: "Both cells must be occupied" };
      ctx.state.grid[a] = pb;
      ctx.state.grid[b] = pa;
      ctx.events.push({
        type: "PIECE_MOVED",
        from: a,
        to: b,
        pieceUid: pa.uid,
        reason: "Shell Game",
      });
      ctx.events.push({
        type: "PIECE_MOVED",
        from: b,
        to: a,
        pieceUid: pb.uid,
        reason: "Shell Game",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "hat_trick",
    name: "Hat Trick",
    category: "Trick · Bag/Gen",
    description:
      "Generate {count:2} random upgraded Volatile pieces in your Tray.",
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "NONE",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-auto-fix-high",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-usugaki",
    },
    canUse(run) {
      if (run.combat) return { ok: true };
      if (run.phase === "SHOP") return { ok: true };
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx) {
      for (let i = 0; i < 2; i++) {
        const trait =
          pickRandom(VOLATILE_IDS, ctx.rngState) ?? "smoldering";
        const mat = pickRandom(BASE_MATERIAL_IDS, ctx.rngState) ?? "steel";
        const piece = createVolatilePiece(ctx.run, ctx.config, {
          material: mat,
          volatileTrait: trait,
          rngState: ctx.rngState,
        });
        addVolatileToTray(
          ctx.state,
          piece,
          ctx.events,
          ctx.config,
          "Hat Trick",
        );
      }
      return { ok: true };
    },
    executeInShop(run) {
      const config = getEffectiveConfig(run.difficultyTier, run.setId);
      const cap = getVolatileTrayCap({ charms: run.charms }, config);
      for (let i = 0; i < 2; i++) {
        if (run.volatileTray.length >= cap) break;
        const trait =
          pickRandom(VOLATILE_IDS, run.rngState) ?? "smoldering";
        const mat = pickRandom(BASE_MATERIAL_IDS, run.rngState) ?? "steel";
        const piece = createVolatilePiece(run, config, {
          material: mat,
          volatileTrait: trait,
          rngState: run.rngState,
        });
        run.volatileTray.push(piece);
      }
      return { ok: true };
    },
  }),
  defineTrick({
    id: "misdirection",
    name: "Misdirection",
    category: "Trick · Tempo",
    description: "Skip the next enemy turn.",
    rarity: "rare",
    cost: 4,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-psychology",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-imayoh",
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      return { ok: true };
    },
    execute(ctx) {
      ctx.state.misdirectionStacks = (ctx.state.misdirectionStacks ?? 0) + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Misdirection",
        label: "Enemy Turn Skipped ×1",
        tone: "count",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "smoke_and_mirrors",
    name: "Smoke & Mirrors",
    category: "Trick · Survival",
    description:
      "Negate all HP damage you would take from the next Board Wipe.",
    rarity: "common",
    cost: 2,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-cloud",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-wakatake",
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: "Combat only" };
    },
    execute(ctx) {
      ctx.state.smokeActive = true;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Smoke & Mirrors",
        label: "Next Wipe Negated",
        tone: "hp",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "time_stop",
    name: "Time Stop",
    category: "Trick · Tempo",
    description: "Advance action {count:100%}.",
    rarity: "rare",
    cost: 4,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-pause-circle",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-sora",
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: "Combat only" };
    },
    execute(ctx) {
      advancePlayerGauge(
        ctx.state,
        ctx.config.actionGaugeGoal,
        ctx.config,
        ctx.events,
        "Time Stop",
      );
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Time Stop",
        label: "+100% Action!",
        tone: "count",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "mirror_palm",
    name: "Mirror Palm",
    category: "Trick · Bag/Copy",
    description:
      "Select a template piece in Hand (cannot select Slot 1). Overwrite Slot 1 as an exact copy of it. Usable in Shop and Combat.",
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "HAND_PIECE",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-content-copy",
      bgClass: "bg-np-kachi/90",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Hand Piece first" };
        const slot1 = run.combat.hand[0];
        if (!slot1) return { ok: false, reason: "Slot 1 is empty" };
        if (slot1.uid === target.pieceUid)
          return { ok: false, reason: "Cannot select Slot 1" };
        const found = run.combat.hand.find((p) => p?.uid === target.pieceUid);
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Hand" };
      }
      if (run.phase === "SHOP" && run.shop) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Sample Hand Piece first" };
        const slot1 = run.shop.previewHand[0];
        if (!slot1) return { ok: false, reason: "Slot 1 is empty" };
        if (slot1.uid === target.pieceUid)
          return { ok: false, reason: "Cannot select Slot 1" };
        const found = run.shop.previewHand.find(
          (p) => p.uid === target.pieceUid,
        );
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Sample Hand" };
      }
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx, target) {
      const slot1 = ctx.state.hand[0];
      const template = ctx.state.hand.find((p) => p?.uid === target?.pieceUid);
      if (!slot1 || !template || slot1.uid === template.uid) {
        return { ok: false, error: "Select a non-Slot-1 Piece in Hand" };
      }
      slot1.baseValue = template.baseValue;
      slot1.bonusBase = template.bonusBase;
      slot1.bonusMult = template.bonusMult;
      slot1.jadeMult = template.jadeMult;
      slot1.wanderingBase = template.wanderingBase;
      slot1.material = template.material;
      slot1.tempMaterial = template.tempMaterial;
      slot1.engraving = template.engraving;
      slot1.runtime = template.runtime ? { ...template.runtime } : undefined;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Mirror Palm",
        label: "Copied to Slot 1",
        tone: "count",
      });
      return { ok: true };
    },
    executeInShop(run, target) {
      const slot1 = run.shop?.previewHand[0];
      const template = run.shop?.previewHand.find(
        (p) => p.uid === target?.pieceUid,
      );
      if (!slot1 || !template || slot1.uid === template.uid) {
        return { ok: false, error: "Select a non-Slot-1 Piece in Sample Hand" };
      }
      const copyProps = (dst: typeof slot1) => {
        dst.baseValue = template.baseValue;
        dst.bonusBase = template.bonusBase;
        dst.bonusMult = template.bonusMult;
        dst.jadeMult = template.jadeMult;
        dst.wanderingBase = template.wanderingBase;
        dst.material = template.material;
        dst.engraving = template.engraving;
        dst.runtime = template.runtime ? { ...template.runtime } : undefined;
      };
      copyProps(slot1);
      const bagSlot1 = run.permanentBag.find((p) => p.uid === slot1.uid);
      if (bagSlot1 && bagSlot1 !== slot1) copyProps(bagSlot1);
      return { ok: true };
    },
  }),
  defineTrick({
    id: "flash_paper",
    name: "Flash Paper",
    category: "Trick · Bag/Destroy",
    description:
      "Permanently destroy the selected piece in Hand. Usable in Shop and Combat.",
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "HAND_PIECE",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-kuwazome/80",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Hand Piece first" };
        const found = run.combat.hand.find((p) => p?.uid === target.pieceUid);
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Hand" };
      }
      if (run.phase === "SHOP" && run.shop) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Sample Hand Piece first" };
        const found = run.shop.previewHand.find(
          (p) => p.uid === target.pieceUid,
        );
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Sample Hand" };
      }
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx, target) {
      const idx = ctx.state.hand.findIndex((p) => p?.uid === target?.pieceUid);
      if (idx < 0) return { ok: false, error: "Select a Piece in Hand first" };
      ctx.state.hand[idx] = null;
      ctx.run.piecesDestroyedOrVanishedThisRun =
        (ctx.run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Flash Paper",
        label: "Destroyed Piece",
        tone: "dmg",
      });
      return { ok: true };
    },
    executeInShop(run, target) {
      if (!run.shop || !target?.pieceUid)
        return { ok: false, error: "Select a Piece first" };
      const idx = run.shop.previewHand.findIndex(
        (p) => p.uid === target.pieceUid,
      );
      if (idx < 0) return { ok: false, error: "Select a Piece in Sample Hand" };
      const removed = run.shop.previewHand[idx];
      if (removed) {
        run.permanentBag = run.permanentBag.filter(
          (p) => p.uid !== removed.uid,
        );
        run.piecesDestroyedOrVanishedThisRun =
          (run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;
      }
      const inHand = new Set(run.shop.previewHand.map((p) => p.uid));
      const replacement = run.permanentBag.find(
        (piece) => !inHand.has(piece.uid),
      );
      if (replacement) {
        run.shop.previewHand[idx] = replacement;
      } else {
        run.shop.previewHand.splice(idx, 1);
      }
      return { ok: true };
    },
  }),
  defineTrick({
    id: "slow_motion",
    name: "Slow Motion",
    category: "Trick · Counterplay",
    description: "Halve Enemy Speed for the next {count:2} enemy actions.",
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-slow-motion-video",
      bgClass: "bg-np-sumi",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: "Combat only" };
    },
    execute(ctx) {
      ctx.state.enemySlowActionsRemaining += 2;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Slow Motion",
        label: "Enemy ½ Spd (2)",
        tone: "dmg",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "tonic_vial",
    name: "Tonic Vial",
    category: "Trick · Survival",
    description: "Heal {hp:+1 HP}.",
    rarity: "common",
    cost: 3,
    trickGroup: "utility",
    targetMode: "NONE",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-science",
      bgClass: "bg-np-chitose/80",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-wakatake",
    },
    canUse(run) {
      if (run.combat) {
        if (run.combat.fatigueActive)
          return { ok: false, reason: "Blocked during Fatigue" };
        if (run.combat.playerHp >= run.combat.playerMaxHp)
          return { ok: false, reason: "Already at full HP" };
        return { ok: true };
      }
      if (run.phase === "SHOP") {
        if (run.playerHp >= run.playerMaxHp)
          return { ok: false, reason: "Already at full HP" };
        return { ok: true };
      }
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx) {
      if (ctx.state.fatigueActive)
        return { ok: false, error: "Blocked during Fatigue" };
      if (ctx.state.playerHp >= ctx.state.playerMaxHp)
        return { ok: false, error: "Already at full HP" };
      ctx.state.playerHp = Math.min(
        ctx.state.playerMaxHp,
        ctx.state.playerHp + 1,
      );
      ctx.run.playerHp = ctx.state.playerHp;
      ctx.events.push({
        type: "PLAYER_HEALED",
        amount: 1,
        remainingHp: ctx.state.playerHp,
        source: "Tonic Vial",
      });
      return { ok: true };
    },
    executeInShop(run) {
      if (run.playerHp >= run.playerMaxHp)
        return { ok: false, error: "Already at full HP" };
      run.playerHp = Math.min(run.playerMaxHp, run.playerHp + 1);
      return { ok: true };
    },
  }),
  defineTrick({
    id: "paper_talisman",
    name: "Paper Talisman",
    category: "Trick · Survival",
    description: "Gain {count:1} Aegis.",
    rarity: "common",
    cost: 2,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-receipt",
      bgClass: "bg-np-chitose/80",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      const maxStacks =
        getEffectiveConfig(run.difficultyTier, run.setId).aegisMaxStacks ?? 2;
      if (run.combat.aegisStacks >= maxStacks)
        return { ok: false, reason: "Already at max Aegis" };
      return { ok: true };
    },
    execute(ctx) {
      const gained = addAegis(
        ctx.state,
        ctx.config,
        1,
        ctx.events,
        "Paper Talisman",
      );
      if (gained <= 0) return { ok: false, error: "Already at max Aegis" };
      return { ok: true };
    },
  }),
  defineTrick({
    id: "overclock",
    name: "Overclock",
    category: "Trick · Charge",
    description:
      "Spend all current Charge (up to cap) to advance action {count:25%} per Charge spent, then gain {charge:+2 Charge}.",
    rarity: "rare",
    cost: 5,
    trickGroup: "utility",
    targetMode: "NONE",
    usableInShop: false,
    visual: {
      icon: "i-material-symbols-electric-bolt",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-yamabuki",
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: "Combat only" };
    },
    execute(ctx) {
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        ctx.state.charge,
        ctx.events,
        "Overclock",
        {
          duringScoring: false,
          spendAllUpToCap: true,
        },
      );
      if (spent > 0) {
        advancePlayerGauge(
          ctx.state,
          spent * 25,
          ctx.config,
          ctx.events,
          "Overclock",
          { run: ctx.run },
        );
      }
      gainCharge(ctx.state, ctx.config, 2, ctx.events, "Overclock", {
        run: ctx.run,
      });
      return { ok: true };
    },
  }),
];

const MATERIAL_IMBUE_TRICKS = MATERIAL_IMBUE_SPECS.map((spec) =>
  defineTrick({
    id: `imbue_${spec.id}`,
    name: `Coat: ${spec.name}`,
    category: "Trick · Material Imbue",
    description: `Select a piece in hand, then use to permanently imbue it with ${spec.name}. Usable in Shop and Combat.`,
    rarity: "common",
    cost: 3, // TODO: Confirm final Imbue Trick pricing
    trickGroup: "material_imbue",
    targetMode: "HAND_PIECE",
    usableInShop: true,
    visual: spec.visual,
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Hand Piece first" };
        const found = run.combat.hand.find((p) => p?.uid === target.pieceUid);
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Hand" };
      }
      if (run.phase === "SHOP" && run.shop) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Sample Hand Piece first" };
        const found = run.shop.previewHand.find(
          (p) => p.uid === target.pieceUid,
        );
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Sample Hand" };
      }
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx, target) {
      const piece = ctx.state.hand.find((p) => p?.uid === target?.pieceUid);
      if (!piece) return { ok: false, error: "Select a Piece in Hand first" };
      applyMaterialToPiece(piece, spec.id);
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: `Coat: ${spec.name}`,
        label: `Imbued ${spec.name}`,
        tone: "base",
      });
      return { ok: true };
    },
    executeInShop(run, target) {
      const piece =
        run.shop?.previewHand.find((p) => p.uid === target?.pieceUid) ??
        run.permanentBag.find((p) => p.uid === target?.pieceUid);
      if (!piece) return { ok: false, error: "Select a Piece first" };
      applyMaterialToPiece(piece, spec.id);
      // Keep permanentBag entry synced with previewHand instance
      const bagPiece = run.permanentBag.find((p) => p.uid === piece.uid);
      if (bagPiece && bagPiece !== piece)
        applyMaterialToPiece(bagPiece, spec.id);
      return { ok: true };
    },
  }),
);

const ENGRAVING_IMBUE_TRICKS = ENGRAVING_IMBUE_SPECS.map((spec) =>
  defineTrick({
    id: `imbue_${spec.id}`,
    name: `Etch: ${spec.name}`,
    category: "Trick · Engraving Imbue",
    description: `Select a piece in hand, then use to permanently engrave it with ${spec.name}. Usable in Shop and Combat.`,
    rarity: "common",
    cost: 3, // TODO: Confirm final Imbue Trick pricing
    trickGroup: "engraving_imbue",
    targetMode: "HAND_PIECE",
    usableInShop: true,
    visual: spec.visual,
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Hand Piece first" };
        const found = run.combat.hand.find((p) => p?.uid === target.pieceUid);
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Hand" };
      }
      if (run.phase === "SHOP" && run.shop) {
        if (!target?.pieceUid)
          return { ok: false, reason: "Select a Sample Hand Piece first" };
        const found = run.shop.previewHand.find(
          (p) => p.uid === target.pieceUid,
        );
        return found
          ? { ok: true }
          : { ok: false, reason: "Select a Piece in Sample Hand" };
      }
      return { ok: false, reason: "Shop or Combat only" };
    },
    execute(ctx, target) {
      const piece = ctx.state.hand.find((p) => p?.uid === target?.pieceUid);
      if (!piece) return { ok: false, error: "Select a Piece in Hand first" };
      applyEngravingToPiece(piece, spec.id);
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: `Etch: ${spec.name}`,
        label: `Engraved ${spec.name}`,
        tone: "mult",
      });
      return { ok: true };
    },
    executeInShop(run, target) {
      const piece =
        run.shop?.previewHand.find((p) => p.uid === target?.pieceUid) ??
        run.permanentBag.find((p) => p.uid === target?.pieceUid);
      if (!piece) return { ok: false, error: "Select a Piece first" };
      applyEngravingToPiece(piece, spec.id);
      const bagPiece = run.permanentBag.find((p) => p.uid === piece.uid);
      if (bagPiece && bagPiece !== piece)
        applyEngravingToPiece(bagPiece, spec.id);
      return { ok: true };
    },
  }),
);

export const TRICKS = [
  ...UTILITY_TRICKS,
  ...MATERIAL_IMBUE_TRICKS,
  ...ENGRAVING_IMBUE_TRICKS,
];
