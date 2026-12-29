import { advancePlayerGauge, staggerEnemyGauge } from "../engine/actionGauge";
import { getEffectiveConfig } from "../engine/config";
import {
  addAegis,
  addVolatileToTray,
  createVolatilePiece,
  getVolatileTrayCap,
  notifyEnemyRemovedUnscored,
} from "../engine/effects";
import { defineTrick } from "../engine/factories";
import { pickRandom } from "../engine/rng";
import { VOLATILE_IDS, type MaterialId } from "../engine/types";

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

// TODO: Confirm provisional Trick prices, rarities, and Material Symbols icons.
export const TRICKS = [
  defineTrick({
    id: "vanishing_act",
    name: "Vanishing Act",
    category: "Trick · Control",
    description: "{remove:Remove} {count:1} enemy piece.",
    keywords: ["trick"],
    tags: ["common", "control", "remove", "trick", "utility"],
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
          return { ok: false, reason: "Pick an enemy piece" };
      } else {
        const hasO = run.combat.grid.some((p) => p?.owner === "enemy");
        if (!hasO) return { ok: false, reason: "No enemy piece on board" };
      }
      return { ok: true };
    },
    execute(ctx, target) {
      if (target?.cell === undefined)
        return { ok: false, error: "Select an enemy piece" };
      const p = ctx.state.grid[target.cell];
      if (!p || p.owner !== "enemy")
        return { ok: false, error: "Target must be enemy piece" };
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
    id: "shell_game",
    name: "Shell Game",
    category: "Trick · Spatial",
    description: "Swap any {count:2} pieces on the board.",
    keywords: ["trick"],
    tags: ["spatial", "trick", "uncommon", "utility"],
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
      "{count:+2} random {volatile:volatiles} to tray. Usable in shop.",
    keywords: ["trick", "volatile"],
    tags: ["bag", "tray", "trick", "uncommon", "utility", "volatile"],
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
        const trait = pickRandom(VOLATILE_IDS, ctx.rngState) ?? "smoldering";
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
        const trait = pickRandom(VOLATILE_IDS, run.rngState) ?? "smoldering";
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
    description: "Skip the enemy's next turn.",
    keywords: ["trick"],
    tags: ["rare", "tempo", "trick", "utility"],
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
    description: "Block the next {hp:HP} damage you take.",
    keywords: ["trick"],
    tags: ["common", "survival", "trick", "utility"],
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
        label: "Next Hit Negated",
        tone: "hp",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "time_stop",
    name: "Time Stop",
    category: "Trick · Tempo",
    description: "{advance:Advance} {count:150%}.",
    keywords: ["trick", "advance"],
    tags: ["advance", "rare", "tempo", "trick", "utility"],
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
        Math.round(ctx.config.actionGaugeGoal * 1.5),
        ctx.config,
        ctx.events,
        "Time Stop",
      );
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Time Stop",
        label: "+150% Action!",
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
      "Overwrite hand slot 1 as a copy of another selected piece in hand.",
    keywords: ["trick"],
    tags: ["bag", "copy", "hand", "trick", "uncommon", "utility"],
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "HAND_PIECE",
    usableInShop: false,
    visual: {
      icon: "i-material-symbols-content-copy",
      bgClass: "bg-np-kachi",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    canUse(run, target) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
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
  }),
  defineTrick({
    id: "flash_paper",
    name: "Flash Paper",
    category: "Trick · Bag/Destroy",
    description: "Permanently {break:destroy} {count:1} piece in hand.",
    keywords: ["trick", "break"],
    tags: ["bag", "break", "hand", "trick", "uncommon", "utility"],
    rarity: "uncommon",
    cost: 3,
    trickGroup: "utility",
    targetMode: "HAND_PIECE",
    usableInShop: false,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-kuwazome",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
    canUse(run, target) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      if (!target?.pieceUid)
        return { ok: false, reason: "Select a Hand Piece first" };
      const found = run.combat.hand.find((p) => p?.uid === target.pieceUid);
      return found
        ? { ok: true }
        : { ok: false, reason: "Select a Piece in Hand" };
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
        label: "Broken Piece",
        tone: "dmg",
      });
      return { ok: true };
    },
  }),
  defineTrick({
    id: "slow_motion",
    name: "Slow Motion",
    category: "Trick · Counterplay",
    description: "{stagger:Stagger} enemy {count:100%}.",
    keywords: ["trick", "stagger"],
    tags: ["counterplay", "stagger", "trick", "uncommon", "utility"],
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
      staggerEnemyGauge(ctx.state, 100, ctx.events, "Slow Motion");
      return { ok: true };
    },
  }),
  defineTrick({
    id: "tonic_vial",
    name: "Tonic Vial",
    category: "Trick · Survival",
    description: "Heal {hp:1 HP}. Usable in shop.",
    keywords: ["trick"],
    tags: ["common", "heal", "survival", "trick", "utility"],
    rarity: "common",
    cost: 3,
    trickGroup: "utility",
    targetMode: "NONE",
    usableInShop: true,
    visual: {
      icon: "i-material-symbols-science",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-wakatake",
    },
    canUse(run) {
      if (run.combat) {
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
    description: "{shield:+2 shield}.",
    keywords: ["trick", "shield"],
    tags: ["common", "shield", "survival", "trick", "utility"],
    rarity: "common",
    cost: 2,
    trickGroup: "utility",
    targetMode: "NONE",
    visual: {
      icon: "i-material-symbols-receipt",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: "Combat only" };
      const maxStacks =
        getEffectiveConfig(run.difficultyTier, run.setId).aegisMaxStacks ?? 3;
      if (run.combat.aegisStacks >= maxStacks)
        return { ok: false, reason: "Already at max Shield" };
      return { ok: true };
    },
    execute(ctx) {
      const gained = addAegis(
        ctx.state,
        ctx.config,
        2,
        ctx.events,
        "Paper Talisman",
      );
      if (gained <= 0) return { ok: false, error: "Already at max Shield" };
      return { ok: true };
    },
  }),
];
