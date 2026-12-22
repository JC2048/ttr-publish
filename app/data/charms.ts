import {
  addEnemySpeedSlowPct,
  advancePlayerGauge,
  getEffectiveSpeeds,
} from "../engine/actionGauge";
import {
  NON_VOLTAIC_BEACON_CATEGORIES,
  addBeaconUpgradeStep,
  addCoins,
  addVolatileToTray,
  countPermanentMaterial,
  createUid,
  createVolatilePiece,
  gainCharge,
  getCombinedOwnedSellValue,
  getEffectiveMaterial,
  getEffectivePermanentBagSize,
  getMaterialMatches,
  getUniqueEngravingsInPermanentBag,
  getVolatileTrayCap,
  isBeaconMaxed,
  isPlainPiece,
  notifyEnemyRemovedUnscored,
  withPerRoundCap,
} from "../engine/effects";
import { defineCharm, getBeaconDef } from "../engine/factories";
import { pickRandom, rollChance } from "../engine/rng";
import {
  CORNER_CELLS,
  LINE_ORDER,
  type CellIndex,
  type EngravingId,
  type FocalCategory,
  type VolatileId,
} from "../engine/types";

const ALL_STANDARD_ENGRAVINGS: readonly EngravingId[] = [
  "blazing",
  "wandering",
  "jagged",
  "resonant",
  "fated",
  "swift",
  "chilling",
  "empowering",
  "crowning",
] as const;

const ALL_VOLATILE_IDS: readonly VolatileId[] = [
  "smoldering",
  "surging",
  "echoing",
  "splintering",
  "hasting",
  "cleansing",
  "overloading",
  "shattering",
  "gilding",
  "rewinding",
] as const;

// TODO: Confirm provisional Charm prices, rarities, and Material Symbols icons.
export const CHARMS = [
  defineCharm({
    id: "wooden_cross",
    name: "Wooden Cross",
    category: "Charm · Additive",
    description:
      "{base:+15 Base} for every plain X (no Material or Engraving) currently on the board when scoring.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-add",
      bgClass: "bg-np-kyara/75",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
    onScoreLine(ctx) {
      const plainXCount = ctx.state.grid.filter(
        (p) => p?.owner === "player" && isPlainPiece(p),
      ).length;
      if (plainXCount > 0) ctx.addBase(15 * plainXCount, "Wooden Cross");
    },
  }),
  defineCharm({
    id: "gravity_core",
    name: "Gravity Core",
    category: "Charm · Additive",
    description: "{mult:+5 Mult} if the scored line passes through Center (4).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-radio-button-checked",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-nadeshiko",
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.includes(4)) {
        ctx.addMult(5, "Gravity Core");
      }
    },
  }),
  defineCharm({
    id: "minimalist_seal",
    name: "Minimalist Seal",
    category: "Charm · Mult",
    description:
      "{mult:×2.5 Mult} if none of the {count:3} scoring cells have Tiles.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-shironezumi",
      iconColorClass: "text-np-byakuroku",
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.every((cell) => ctx.state.tiles[cell] === null)) {
        ctx.mulMult(2.5, "Minimalist Seal");
      }
    },
  }),
  defineCharm({
    id: "hardened_shell",
    name: "Hardened Shell",
    category: "Charm · Survival",
    description:
      "Damage Cap: never take more than {dmg:2} damage from a single Wipe or hit.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    damageCap: 2,
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-chitose/85",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
  }),
  defineCharm({
    id: "aegis_generator",
    name: "Aegis Generator",
    category: "Charm · Survival",
    description:
      "Start each round with {count:1} Aegis; regain {count:1} Aegis after scoring {count:2} lines.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ linesCount: 0 }),
    visual: {
      icon: "i-material-symbols-verified-user",
      bgClass: "bg-np-onando/90",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
    onCombatStart(ctx, item) {
      item.runtime.linesCount = 0;
      ctx.state.aegisStacks = Math.min(2, ctx.state.aegisStacks + 1);
      ctx.events.push({
        type: "AEGIS_GAINED",
        total: ctx.state.aegisStacks,
        source: "Aegis Generator",
      });
    },
    onScoreLine(ctx, item) {
      const next =
        (typeof item.runtime.linesCount === "number"
          ? item.runtime.linesCount
          : 0) + 1;
      if (next >= 2) {
        item.runtime.linesCount = 0;
        ctx.gainAegis(1, "Aegis Generator");
      } else {
        item.runtime.linesCount = next;
      }
    },
    getLiveBadge(item) {
      const c =
        typeof item.runtime.linesCount === "number"
          ? item.runtime.linesCount
          : 0;
      return `${c}/2`;
    },
  }),
  defineCharm({
    id: "phoenix_ash",
    name: "Phoenix Ash",
    category: "Charm · Growth",
    description:
      "Permanently gains {mult:+0.3× Mult} every time a Board Wipe occurs.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-usugaki",
    },
    onBoardWipe(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = Number((cur + 0.3).toFixed(2));
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Phoenix Ash",
        label: `+0.3× (${item.runtime.bonusMult}×)`,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const bonus =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (bonus > 0) ctx.addMult(bonus, "Phoenix Ash");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return b > 0 ? `+${b}×` : undefined;
    },
  }),
  defineCharm({
    id: "loaded_die",
    name: "Loaded Die",
    category: "Charm · Probability",
    description:
      "Doubles ALL probability numerators (including hazards like Glass shatter).",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-casino",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineCharm({
    id: "weighted_coin",
    name: "Weighted Coin",
    category: "Charm · Probability",
    description:
      "When a friendly chance roll fails, add {chance:+1} numerator to your next friendly roll.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-toll",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineCharm({
    id: "brass_metronome",
    name: "Brass Metronome",
    category: "Charm · Retrigger",
    description:
      "Adds {count:+1} external retrigger cycle to the first (top-leftmost) scoring piece.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-yamabuki",
    },
    getExternalRetriggerCount(_line, _cell, pieceIndexInLine) {
      return pieceIndexInLine === 0 ? 1 : 0;
    },
  }),
  defineCharm({
    id: "blueprint_prism",
    name: "Blueprint Prism",
    category: "Charm · Retrigger",
    description:
      "Copies the active scoring trigger of the Charm directly to its right (no cycles/passives).",
    rarity: "rare",
    cost: 9,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-content-copy",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-mizu",
    },
  }),
  defineCharm({
    id: "volatile_foundry",
    name: "Volatile Foundry",
    category: "Charm · Bag/Gen",
    description:
      "Adds {count:1} Volatile at round start; grants {mult:+0.15× Mult} per Volatile scored.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-precision-manufacturing",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-imayoh",
    },
    onCombatStart(ctx) {
      const trait = pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? "smoldering";
      const piece = createVolatilePiece(ctx.run, ctx.config, {
        volatileTrait: trait,
      });
      addVolatileToTray(
        ctx.state,
        piece,
        ctx.events,
        ctx.config,
        "Volatile Foundry",
      );
    },
    onVolatileScoredClear(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = Number((cur + 0.15).toFixed(2));
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Volatile Foundry",
        label: `+0.15× (${item.runtime.bonusMult}×)`,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const bonus =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (bonus > 0) ctx.addMult(bonus, "Volatile Foundry");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return b > 0 ? `+${b}×` : undefined;
    },
  }),
  defineCharm({
    id: "smugglers_pocket",
    name: "Smuggler's Pocket",
    category: "Charm · Tray Cap",
    description:
      "Volatile Tray cap {count:+3}; Volatile pieces give {base:+15 Base} when scored.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    trayCapBonus: 3,
    visual: {
      icon: "i-material-symbols-inventory-2",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      const volCount = ctx.pieces.filter((p) => p.piece.isVolatile).length;
      if (volCount > 0) {
        ctx.addBase(volCount * 15, "Smuggler's Pocket");
      }
    },
  }),
  defineCharm({
    id: "abyssal_kiln",
    name: "Abyssal Kiln",
    category: "Charm · Tradeoff",
    description:
      "On first piece played each round (top-left corner): if Bag has {count:9+} pieces, mark it Vanishing and grant {mult:×2.5 Mult} for the rest of the round.",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false, activeThisRound: false }),
    visual: {
      icon: "i-material-symbols-whatshot",
      bgClass: "bg-np-kuwazome/95",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-imayoh",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
      item.runtime.activeThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (ctx.cell !== 0 || item.runtime.usedThisRound) return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVanishing) return;
      const canVanish =
        ctx.piece.isVolatile || getEffectivePermanentBagSize(ctx.run) >= 9;
      if (!canVanish) return;
      ctx.piece.isVanishing = true;
      item.runtime.activeThisRound = true;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Abyssal Kiln",
        label: "Vanishing + ×2.5!",
        cell: ctx.cell,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      if (item.runtime.activeThisRound) {
        ctx.mulMult(2.5, "Abyssal Kiln");
      }
    },
    getLiveBadge(item) {
      return item.runtime.activeThisRound ? "×2.5" : undefined;
    },
  }),
  defineCharm({
    id: "torus_lens",
    name: "Torus Lens",
    category: "Charm · Mechanic",
    description: "Your grid can wrap around for diagonal lines.",
    rarity: "rare",
    cost: 8,
    copyable: false,
    blacklistedForCopy: true,
    enablesTorus: true,
    visual: {
      icon: "i-material-symbols-all-inclusive",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-fuji",
    },
  }),
  defineCharm({
    id: "pocket_watch",
    name: "Pocket Watch",
    category: "Charm · Tempo",
    description: "On line trigger: Advance action {count:20%}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-schedule",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      advancePlayerGauge(
        ctx.state,
        20,
        ctx.config,
        ctx.events,
        "Pocket Watch",
        { fromLineScore: true },
      );
    },
  }),
  defineCharm({
    id: "broken_hourglass",
    name: "Broken Hourglass",
    category: "Charm · Tradeoff",
    description:
      "Increase Player speed by {count:25} and Enemy speed by {dmg:15}.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-hourglass-empty",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-usugaki",
    },
    getSpeedModifiers() {
      return { playerSpeed: 25, enemySpeed: 15 };
    },
  }),
  defineCharm({
    id: "slipstream_boot",
    name: "Slipstream Boot",
    category: "Charm · Conditional",
    description:
      "When acting {count:2+} times in a row without the Enemy acting, scored lines gain {mult:×1.5 Mult}.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-directions-run",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      if (ctx.state.consecutivePlayerActions >= 2) {
        ctx.mulMult(1.5, "Slipstream Boot");
      }
    },
  }),
  defineCharm({
    id: "pendulum_weight",
    name: "Pendulum Weight",
    category: "Charm · Scaling",
    description:
      "Every time the Enemy takes a turn, gain {base:+10 Base} for the rest of the round.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-fitness-center",
      bgClass: "bg-np-keshizumi/85",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-masuhana",
    },
    onCombatStart(_ctx, item) {
      item.runtime.bonusBase = 0;
    },
    onEnemyTurnTaken(ctx, item) {
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 10;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Pendulum Weight",
        label: `+${item.runtime.bonusBase} Base`,
        tone: "base",
        value: 10,
      });
    },
    onScoreLine(ctx, item) {
      const bonus =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (bonus > 0) ctx.addBase(bonus, "Pendulum Weight");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "brokers_abacus",
    name: "Broker's Abacus",
    category: "Charm · Economy",
    description:
      "Changes post-round interest rate to {coins:$1} per {coins:$3} held (up to the interest cap).",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    interestStepOverride: 3,
    visual: {
      icon: "i-material-symbols-calculate",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineCharm({
    id: "pawn_ticket",
    name: "Pawn Ticket",
    category: "Charm · Economy / Growth",
    description:
      "Selling a Volatile or Trick permanently adds {base:+5 Base} to this Charm.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-receipt-long",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
      badgeColorClass: "text-sky-400",
    },
    onItemSold({ state, item, kind, events }) {
      if (kind !== "volatile" && kind !== "trick") return;
      if (state?.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 5;
      events?.push({
        type: "TRIGGER_BADGE",
        source: "Pawn Ticket",
        label: `Grew +5 Base`,
        value: 5,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Pawn Ticket");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "brass_piggybank",
    name: "Brass Piggybank",
    category: "Charm · Economy",
    description:
      "Banks {coins:$2} after every round. Sell this Charm to receive {coins:3×} its banked Coins.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ bankedCoins: 0 }),
    visual: {
      icon: "i-material-symbols-savings",
      bgClass: "bg-np-kyara/90",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-usugaki",
      badgeColorClass: "text-amber-400",
    },
    onRoundEnd(ctx) {
      const cur =
        typeof ctx.item.runtime.bankedCoins === "number"
          ? ctx.item.runtime.bankedCoins
          : 0;
      const next = cur + 2;
      ctx.item.runtime.bankedCoins = next;
      ctx.messages.push(
        `Brass Piggybank banked +2c (Total: ${next}c · Sell: ${next * 3}c)`,
      );
    },
    getSellValue(item, config) {
      const banked =
        typeof item.runtime.bankedCoins === "number"
          ? item.runtime.bankedCoins
          : 0;
      return Math.max(config.economy.minSellValue, banked * 3);
    },
    getLiveBadge(item) {
      const banked =
        typeof item.runtime.bankedCoins === "number"
          ? item.runtime.bankedCoins
          : 0;
      return `${banked}c`;
    },
  }),
  defineCharm({
    id: "solar_dial",
    name: "Solar Dial",
    category: "Charm · Conditional",
    description:
      "Grants {mult:+0.5× Mult} per consecutive turn (incl. opponent) a single line goes scored; resets if you score a different line.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wb-twilight",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-imayoh",
      badgeColorClass: "text-rose-400",
    },
    onTurnElapsed(ctx) {
      if (ctx.state.solarDialLineId !== null) {
        ctx.state.solarDialTurns += 1;
      }
    },
    onScoreLine(ctx) {
      if (
        ctx.state.solarDialLineId === ctx.line.id &&
        ctx.state.solarDialTurns > 0
      ) {
        const factor = Number((1 + 0.5 * ctx.state.solarDialTurns).toFixed(2));
        ctx.mulMult(factor, "Solar Dial");
      }
    },
  }),
  defineCharm({
    id: "collectors_tray",
    name: "Collector's Tray",
    category: "Charm · Scaling",
    description:
      "Grants {base:+10 Base} on every scored line for each unique Engraving in your Permanent Bag.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-module",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-sora",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx) {
      const uniqueCount = getUniqueEngravingsInPermanentBag(ctx.run).length;
      if (uniqueCount > 0) {
        ctx.addBase(uniqueCount * 10, "Collector's Tray");
      }
    },
  }),
  defineCharm({
    id: "amber_censer",
    name: "Amber Censer",
    category: "Charm · Growth",
    description:
      "Permanently gains {mult:+1 Mult} every time you play a Trick.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-local-dining",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-kohaku",
      badgeColorClass: "text-rose-400",
    },
    onTrickPlayed(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = cur + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Amber Censer",
        label: `Grew +1 Mult`,
        value: 1,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Amber Censer");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  // =========================================================================
  // V6 CHARM EXPANSION (42 net new Charms; Gravity Core kept for Center Pin)
  // =========================================================================
  // A. Basic & Positional (4 new)
  defineCharm({
    id: "chalk_slate",
    name: "Chalk Slate",
    category: "Charm · Additive",
    description: "{base:+20 Base} on every scored line.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-edit",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      ctx.addBase(20, "Chalk Slate");
    },
  }),
  defineCharm({
    id: "red_ribbon",
    name: "Red Ribbon",
    category: "Charm · Additive",
    description: "{mult:+3 Mult} on every scored line.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-bookmark",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      ctx.addMult(3, "Red Ribbon");
    },
  }),
  defineCharm({
    id: "corner_stamp",
    name: "Corner Stamp",
    category: "Charm · Positional",
    description: "{base:+15 Base} for each corner cell in the scored line.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-free",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-byakuroku",
    },
    onScoreLine(ctx) {
      const count = ctx.line.cells.filter((c) =>
        CORNER_CELLS.includes(c),
      ).length;
      if (count > 0) ctx.addBase(15 * count, "Corner Stamp");
    },
  }),
  defineCharm({
    id: "even_scale",
    name: "Even Scale",
    category: "Charm · Mult",
    description: "{mult:×1.5 Mult} on horizontal rows and vertical columns.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-balance",
      bgClass: "bg-np-keshizumi/85",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-nadeshiko",
    },
    onScoreLine(ctx) {
      if (!ctx.line.isDiagonal) ctx.mulMult(1.5, "Even Scale");
    },
  }),
  // B. Currency & Economy (5)
  defineCharm({
    id: "bullion_bar",
    name: "Bullion Bar",
    category: "Charm · Economy",
    description: "{base:+1 Base} for every {coins:$1} you currently hold.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-savings",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx) {
      const bonus = Math.max(0, ctx.state.coins);
      if (bonus > 0) ctx.addBase(bonus, "Bullion Bar");
    },
  }),
  defineCharm({
    id: "gilded_boot",
    name: "Gilded Boot",
    category: "Charm · Economy",
    description: "{mult:+×0.1 Mult} for every {coins:$3} you currently hold.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-steps",
      bgClass: "bg-np-kyara/90",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx) {
      const steps = Math.floor(Math.max(0, ctx.state.coins) / 3);
      if (steps > 0)
        ctx.mulMult(Number((1 + steps * 0.1).toFixed(2)), "Gilded Boot");
    },
  }),
  defineCharm({
    id: "merchants_receipt",
    name: "Merchant's Receipt",
    category: "Charm · Growth",
    description:
      "Permanently gains {mult:+0.5 Mult} every time you reroll the Shop.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-receipt-long",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-usugaki",
      badgeColorClass: "text-rose-400",
    },
    onShopReroll(ctx) {
      const cur =
        typeof ctx.item.runtime.bonusMult === "number"
          ? ctx.item.runtime.bonusMult
          : 0;
      ctx.item.runtime.bonusMult = Number((cur + 0.5).toFixed(2));
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Merchant's Receipt");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "coin_purse",
    name: "Coin Purse",
    category: "Charm · Economy",
    description:
      "Earn {coins:+$1} when scoring a line if you hold {coins:$15} or less (max {coins:$3}/round).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wallet",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx) {
      if (ctx.state.coins <= 15) {
        withPerRoundCap(
          ctx.state,
          "coin_purse",
          3,
          () => {
            addCoins(ctx.state, 1, ctx.events, "Coin Purse");
          },
          { respectFatigue: true },
        );
      }
    },
  }),
  defineCharm({
    id: "luxury_monogram",
    name: "Luxury Monogram",
    category: "Charm · Economy",
    description:
      "On line trigger: Spends {coins:$2}; if paid, grants {mult:×2.0 Mult}.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-workspace-premium",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      if (ctx.state.coins >= 2) {
        addCoins(ctx.state, -2, ctx.events, "Luxury Monogram", true);
        ctx.mulMult(2, "Luxury Monogram");
      }
    },
  }),
  // C. Speed & Action Gauge (5)
  defineCharm({
    id: "spurred_heel",
    name: "Spurred Heel",
    category: "Charm · Tempo",
    description: "Increase Player speed by {count:15}.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-sprint",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-yamabuki",
    },
    getSpeedModifiers() {
      return { playerSpeed: 15 };
    },
  }),
  defineCharm({
    id: "lead_anklet",
    name: "Lead Anklet",
    category: "Charm · Tradeoff",
    description:
      "Decrease Player speed by {dmg:20}; on line trigger: grants {mult:×1.5 Mult}.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-fitness-center",
      bgClass: "bg-np-keshizumi/90",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-ainezumi",
    },
    getSpeedModifiers() {
      return { playerSpeed: -20 };
    },
    onScoreLine(ctx) {
      ctx.mulMult(1.5, "Lead Anklet");
    },
  }),
  defineCharm({
    id: "tachometer_dial",
    name: "Tachometer Dial",
    category: "Charm · Tempo",
    description:
      "{mult:+2 Mult} for every {count:15%} speed advantage you hold over the enemy (floored).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      const { playerSpeed, enemySpeed } = getEffectiveSpeeds(ctx.state);
      const diff = playerSpeed - enemySpeed;
      const steps = Math.floor(Math.max(0, diff) / 15);
      if (steps > 0) ctx.addMult(steps * 2, "Tachometer Dial");
    },
  }),
  defineCharm({
    id: "stopwatch_chain",
    name: "Stopwatch Chain",
    category: "Charm · Growth",
    description:
      "Permanently gains {base:+8 Base} whenever you take {count:2+} consecutive turns before the enemy acts.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-timer",
      bgClass: "bg-np-noshime/90",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-mizu",
      badgeColorClass: "text-sky-400",
    },
    onConsecutivePlayerTurns(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 8;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Stopwatch Chain",
        label: "Grew +8 Base",
        value: 8,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Stopwatch Chain");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "sandglass_pendant",
    name: "Sandglass Pendant",
    category: "Charm · Counterplay",
    description:
      "Decrease Enemy speed by {dmg:10}; while enemy is slowed by Chilling, on line trigger: {base:+20 Base} and {mult:+5 Mult}.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-hourglass-bottom",
      bgClass: "bg-np-onando/85",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-sora",
    },
    getSpeedModifiers() {
      return { enemySpeed: -10 };
    },
    onScoreLine(ctx) {
      if (ctx.state.enemyChillStacks > 0) {
        ctx.addBase(20, "Sandglass Pendant");
        ctx.addMult(5, "Sandglass Pendant");
      }
    },
  }),
  // D. Fork (4)
  defineCharm({
    id: "tuning_fork",
    name: "Tuning Fork",
    category: "Charm · Fork",
    description:
      "Adds {mult:×1.0 Mult} to the base Fork bonus.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    forkBonusAdd: 1,
    visual: {
      icon: "i-material-symbols-call-split",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-benimidori",
    },
  }),
  defineCharm({
    id: "crossroad_sign",
    name: "Crossroad Sign",
    category: "Charm · Fork",
    description:
      "When scoring a Fork, the shared pivot piece retriggers {count:1} extra time in each completed line.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-fork-right",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-sora",
    },
  }),
  defineCharm({
    id: "split_coin",
    name: "Split Coin",
    category: "Charm · Fork",
    description:
      "Scoring a Fork grants {coins:+$3} (max {coins:$6}/round) and refunds {count:1} Discard All (max {count:1}/round).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-paid",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx) {
      if (ctx.lineCount <= 1) return;
      withPerRoundCap(
        ctx.state,
        "split_coin_money",
        2,
        () => {
          addCoins(ctx.state, 3, ctx.events, "Split Coin");
        },
        { respectFatigue: true },
      );
      withPerRoundCap(ctx.state, "split_coin_discard", 1, () => {
        ctx.state.discardsRemaining += 1;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Split Coin",
          label: "+1 Discard All",
          tone: "count",
        });
      });
    },
  }),
  defineCharm({
    id: "trident_crest",
    name: "Trident Crest",
    category: "Charm · Fork",
    description:
      "On Fork: Permanently gains {mult:×0.25 Mult}. Clearing a round with {count:0} Forks resets to {mult:×1.0}.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-merge",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-benimidori",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (ctx.lineCount > 1 && !ctx.state.fatigueActive) {
        // Guard against firing multiple times for the same Fork session
        const key = `trident_fork_s${ctx.state.scoringSessions}`;
        if (!ctx.state.capUsage[key]) {
          ctx.state.capUsage[key] = 1;
          item.runtime.multBonus = Number((m + 0.25).toFixed(2));
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Trident Crest",
            label: "Grew +0.25×",
            value: 0.25,
            tone: "mult",
          });
        }
      }
      const effective =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (effective > 0)
        ctx.mulMult(Number((1 + effective).toFixed(2)), "Trident Crest");
    },
    onRoundEnd(ctx) {
      const forks = ctx.run.combat?.forksThisRound ?? 0;
      if (forks === 0) {
        const cur =
          typeof ctx.item.runtime.multBonus === "number"
            ? ctx.item.runtime.multBonus
            : 0;
        if (cur > 0) {
          ctx.item.runtime.multBonus = 0;
          ctx.messages.push("Trident Crest reset to ×1.0 (0 Forks)");
        }
      }
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      return m > 0 ? `×${(1 + m).toFixed(2)}` : undefined;
    },
  }),
  // E. Material Synergies (13)
  defineCharm({
    id: "crystal_goblet",
    name: "Crystal Goblet",
    category: "Charm · Material",
    description:
      "{mult:+1 Mult} for each Glass piece currently in your Permanent Bag.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wine-bar",
      bgClass: "bg-np-onando/85",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      const count = countPermanentMaterial(ctx.run, "glass");
      if (count > 0) ctx.addMult(count, "Crystal Goblet");
    },
  }),
  defineCharm({
    id: "shatter_jar",
    name: "Shatter Jar",
    category: "Charm · Material",
    description: "On Glass piece shattered: Permanently gains {mult:+1 Mult}.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-broken-image",
      bgClass: "bg-np-onando/85",
      borderClass: "border-np-rokusyoh",
      iconColorClass: "text-np-mizu",
      badgeColorClass: "text-rose-400",
    },
    onGlassShattered(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      item.runtime.multBonus = cur + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Shatter Jar",
        label: "Grew +1 Mult",
        value: 1,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (m > 0) ctx.addMult(m, "Shatter Jar");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "iron_ingot",
    name: "Iron Ingot",
    category: "Charm · Material",
    description:
      "Every Steel piece remaining in your Hand when you score adds {mult:+3 Mult} to that line.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-agenda",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      const steelInHand = ctx.state.hand.filter(
        (p) => p && getMaterialMatches(p, ["steel"]),
      ).length;
      if (steelInHand > 0) ctx.addMult(steelInHand * 3, "Iron Ingot");
    },
  }),
  defineCharm({
    id: "forged_shield",
    name: "Forged Shield",
    category: "Charm · Material",
    description: "Each Steel piece in a scored line applies {mult:×1.25 Mult}.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-noshime/90",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-masuhana",
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ["steel"])) {
        ctx.mulMult(1.25, "Forged Shield");
      }
    },
  }),
  defineCharm({
    id: "midas_ring",
    name: "Midas Ring",
    category: "Charm · Material",
    description:
      "Gold pieces scored in a line grant {coins:+$2} extra (max {coins:$4}/round) and {base:+10 Base}.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-ring-volume",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-sora",
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ["gold"])) {
        ctx.addBase(10, "Midas Ring");
        withPerRoundCap(
          ctx.state,
          "midas_ring",
          2,
          () => {
            addCoins(ctx.state, 2, ctx.events, "Midas Ring");
          },
          { respectFatigue: true },
        );
      }
    },
  }),
  defineCharm({
    id: "fossil_locket",
    name: "Fossil Locket",
    category: "Charm · Material",
    description:
      "Amber pieces trigger their Engraving effect {count:2} extra times when scored.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    amberEngravingRetriggers: 2,
    visual: {
      icon: "i-material-symbols-spa",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-fuji",
    },
  }),
  defineCharm({
    id: "resin_vial",
    name: "Resin Vial",
    category: "Charm · Material",
    description:
      "Permanently gains {base:+4 Base} whenever a scored line contains at least {count:2} Amber pieces.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-science",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-sora",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx, item) {
      const amberCount = ctx.pieces.filter((p) =>
        getMaterialMatches(p.piece, ["amber"]),
      ).length;
      if (amberCount >= 2 && !ctx.state.fatigueActive) {
        const cur =
          typeof item.runtime.bonusBase === "number"
            ? item.runtime.bonusBase
            : 0;
        item.runtime.bonusBase = cur + 4;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Resin Vial",
          label: "Grew +4 Base",
          value: 4,
          tone: "base",
        });
      }
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Resin Vial");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "copper_coil",
    name: "Copper Coil",
    category: "Charm · Material",
    description: "On Copper piece scored: Advance action {count:10%}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-cable",
      bgClass: "bg-np-kyara/80",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx) {
      const copperCount = ctx.pieces.filter((p) =>
        getMaterialMatches(p.piece, ["copper"]),
      ).length;
      const adv = copperCount * 10;
      if (adv > 0) {
        advancePlayerGauge(
          ctx.state,
          adv,
          ctx.config,
          ctx.events,
          "Copper Coil",
          { fromLineScore: true },
        );
      }
    },
  }),
  defineCharm({
    id: "patina_coin",
    name: "Patina Coin",
    category: "Charm · Material",
    description:
      "Scored Copper pieces gain {base:+12 Base} for each other Copper piece currently on the board.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-toll",
      bgClass: "bg-np-onando/85",
      borderClass: "border-np-rokusyoh",
      iconColorClass: "text-np-usugaki",
    },
    onScorePiece(ctx) {
      if (!getMaterialMatches(ctx.piece, ["copper"])) return;
      const others = ctx.state.grid.filter(
        (p, idx) =>
          idx !== ctx.cell &&
          p?.owner === "player" &&
          getMaterialMatches(p, ["copper"]),
      ).length;
      if (others > 0) ctx.addBase(others * 12, "Patina Coin");
    },
  }),
  defineCharm({
    id: "volcanic_shard",
    name: "Volcanic Shard",
    category: "Charm · Material",
    description:
      "Obsidian pieces grant an extra {base:+25 Base} and {mult:+2 Mult} when scored.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-volcano",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-sora",
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ["obsidian"])) {
        ctx.addBase(25, "Volcanic Shard");
        ctx.addMult(2, "Volcanic Shard");
      }
    },
  }),
  defineCharm({
    id: "obsidian_fang",
    name: "Obsidian Fang",
    category: "Charm · Material",
    description:
      "On line scored by 3 Obsidian pieces: grants {mult:×2.5 Mult} and destroys {count:1} random Enemy piece.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-security",
      bgClass: "bg-np-tetsukon/95",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
    onScoreLine(ctx) {
      if (
        ctx.pieces.length === 3 &&
        ctx.pieces.every((p) => getMaterialMatches(p.piece, ["obsidian"]))
      ) {
        ctx.mulMult(2.5, "Obsidian Fang");
        const enemyCells: CellIndex[] = [];
        for (let i = 0; i < 9; i++) {
          if (ctx.state.grid[i]?.owner === "enemy")
            enemyCells.push(i as CellIndex);
        }
        const victim = pickRandom(enemyCells, ctx.rngState);
        if (victim !== null) {
          const ep = ctx.state.grid[victim];
          if (ep) {
            ctx.state.grid[victim] = null;
            ctx.events.push({
              type: "ENEMY_PIECE_DESTROYED",
              cell: victim,
              pieceUid: ep.uid,
              source: "Obsidian Fang",
            });
            ctx.events.push({
              type: "PIECE_CLEARED",
              cell: victim,
              pieceUid: ep.uid,
              reason: "score",
            });
            notifyEnemyRemovedUnscored(
              ctx.run,
              ctx.state,
              ctx.config,
              ctx.events,
            );
          }
        }
      }
    },
  }),
  defineCharm({
    id: "jade_seal",
    name: "Jade Seal",
    category: "Charm · Material",
    description:
      "Jade pieces grow {count:2×} as fast (+0.5 → +1.0); Clear Jade Volatiles gain {mult:+2.0} extra Mult.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    jadeGrowthMult: 2,
    clearJadeBonusMult: 2,
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose/85",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-moegi",
    },
  }),
  defineCharm({
    id: "imperial_pendant",
    name: "Imperial Pendant",
    category: "Charm · Material",
    description:
      "{mult:+×0.2 Mult} for every Jade piece in your Permanent Bag.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-diamond",
      bgClass: "bg-np-chitose/90",
      borderClass: "border-np-moegi",
      iconColorClass: "text-np-wakatake",
    },
    onScoreLine(ctx) {
      const count = countPermanentMaterial(ctx.run, "jade");
      if (count > 0)
        ctx.mulMult(Number((1 + count * 0.2).toFixed(2)), "Imperial Pendant");
    },
  }),
  // F. Engraving Synergies (4)
  defineCharm({
    id: "chisel_kit",
    name: "Chisel Kit",
    category: "Charm · Engraving",
    description:
      "{base:+10 Base} for every scored piece carrying any Engraving.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-build",
      bgClass: "bg-np-noshime/80",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-byakuroku",
    },
    onScorePiece(ctx) {
      if (ctx.piece.engraving) ctx.addBase(10, "Chisel Kit");
    },
  }),
  defineCharm({
    id: "etchers_loupe",
    name: "Etcher's Loupe",
    category: "Charm · Engraving",
    description:
      "Permanently gains {mult:+0.2 Mult} every time you apply an Engraving Imbue Trick or pick an engraved piece from a Pack.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-search",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-imayoh",
      badgeColorClass: "text-rose-400",
    },
    onEngravingApplied(ctx) {
      if (ctx.state?.fatigueActive) return;
      const cur =
        typeof ctx.item.runtime.bonusMult === "number"
          ? ctx.item.runtime.bonusMult
          : 0;
      ctx.item.runtime.bonusMult = Number((cur + 0.2).toFixed(2));
      ctx.events?.push({
        type: "TRIGGER_BADGE",
        source: "Etcher's Loupe",
        label: "Grew +0.2 Mult",
        value: 0.2,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Etcher's Loupe");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "runic_tablet",
    name: "Runic Tablet",
    category: "Charm · Engraving",
    description:
      "Selects 1 Engraving each round. Pieces with that Engraving grant {mult:×2 Mult} on piece scoring; switches to a different Engraving after a line scores.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ activeEngraving: null }),
    visual: {
      icon: "i-material-symbols-auto-stories",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-nadeshiko",
    },
    onCombatStart(ctx, item) {
      const picked =
        pickRandom(ALL_STANDARD_ENGRAVINGS, ctx.rngState) ?? "blazing";
      ctx.state.runicTabletEngraving = picked;
      item.runtime.activeEngraving = picked;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Runic Tablet",
        label: `Target: ${picked}`,
        tone: "mult",
      });
    },
    onScorePiece(ctx) {
      if (
        ctx.state.runicTabletEngraving &&
        ctx.piece.engraving === ctx.state.runicTabletEngraving
      ) {
        ctx.mulMult(2, "Runic Tablet");
      }
    },
    getLiveBadge(item) {
      const eng =
        typeof item.runtime.activeEngraving === "string"
          ? item.runtime.activeEngraving
          : null;
      return eng ? eng.slice(0, 4).toUpperCase() : undefined;
    },
  }),
  defineCharm({
    id: "wax_stamp",
    name: "Wax Stamp",
    category: "Charm · Engraving",
    description:
      "The first Engraving triggered in each scored line retriggers {count:1} additional time.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    firstEngravingRetrigger: true,
    visual: {
      icon: "i-material-symbols-verified",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-imayoh",
    },
  }),
  // G. Boss & Enemy Interaction (3)
  defineCharm({
    id: "hecklers_mask",
    name: "Heckler's Mask",
    category: "Charm · Counterplay",
    description:
      "Disables the active Minor Boss rule (Major Bosses on multiples of 6 remain active).",
    rarity: "rare",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    disablesMinorBoss: true,
    visual: {
      icon: "i-material-symbols-theater-comedy",
      bgClass: "bg-np-kuwazome/90",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineCharm({
    id: "censors_seal",
    name: "Censor's Seal",
    category: "Charm · Counterplay",
    description:
      "Once per round, negate a Boss effect that would seal, crack, or lock a cell or Charm. Gain {coins:+$3} when the negation triggered.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    negatesBossSealCrackLock: true,
    visual: {
      icon: "i-material-symbols-gavel",
      bgClass: "bg-np-chitose/85",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineCharm({
    id: "vulture_claw",
    name: "Vulture Claw",
    category: "Charm · Growth",
    description:
      "Permanently gains {base:+3 Base} whenever an Enemy piece is removed without being scored.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-pest-control",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-sora",
      badgeColorClass: "text-sky-400",
    },
    onEnemyRemovedUnscored(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 3;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Vulture Claw",
        label: "Grew +3 Base",
        value: 3,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Vulture Claw");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  // H. System-Bridge & Wildcard (4)
  defineCharm({
    id: "empty_holster",
    name: "Empty Holster",
    category: "Charm · Wildcard",
    description:
      "{mult:+×1.0 Mult} for each empty Volatile Tray slot after the first (1 empty = ×1, 2 empty = ×2, 3 empty = ×3).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-inbox",
      bgClass: "bg-np-keshizumi/85",
      borderClass: "border-np-shironezumi",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      const cap = getVolatileTrayCap(ctx.state, ctx.config);
      const empty = Math.max(0, cap - ctx.state.volatileTray.length);
      const mult = Math.max(1, empty);
      if (mult > 1) ctx.mulMult(mult, "Empty Holster");
    },
  }),
  defineCharm({
    id: "sleight_glove",
    name: "Sleight Glove",
    category: "Charm · Utility",
    description:
      "{count:+1} Discard All at the start of each round and {count:+1} max Discard All.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: "i-material-symbols-pan-tool",
      bgClass: "bg-np-noshime/85",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-byakuroku",
    },
  }),
  defineCharm({
    id: "appraisers_scale",
    name: "Appraiser's Scale",
    category: "Charm · Wildcard",
    description:
      "{base:+1 Base} for every {coins:$1} of combined sell value across all your owned Charms and Beacons.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-scale",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx) {
      const total = getCombinedOwnedSellValue(ctx.state, ctx.config);
      if (total > 0) ctx.addBase(total, "Appraiser's Scale");
    },
  }),
  defineCharm({
    id: "minimalist_box",
    name: "Minimalist Box",
    category: "Charm · Wildcard",
    description: "{mult:+5 Mult} for each empty Charm slot.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-square",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-shironezumi",
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx) {
      const empty = Math.max(0, ctx.config.charmCap - ctx.state.charms.length);
      if (empty > 0) ctx.addMult(empty * 5, "Minimalist Box");
    },
  }),
  // V7 New Charms (5)
  defineCharm({
    id: "corner_mirror",
    name: "Corner Mirror",
    category: "Charm · Bag",
    description:
      "On first piece played each round (bottom-right corner): create a copy of it in your discard pile.",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-flip",
      bgClass: "bg-np-kachi/90",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-sora",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (ctx.cell !== 8 || item.runtime.usedThisRound) return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVolatile || ctx.piece.isAnchor) return;
      const copy = {
        ...ctx.piece,
        uid: createUid(ctx.run, "copy"),
        isVanishing: false,
        placedThisTurn: false,
        movedThisTurn: false,
        obsidianSurviveUsed: false,
        tempMaterial: undefined,
        runtime: ctx.piece.runtime ? { ...ctx.piece.runtime } : undefined,
      };
      ctx.state.discardPile.push(copy);
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Corner Mirror",
        label: "Copied to Discard",
        cell: ctx.cell,
        tone: "count",
      });
    },
  }),
  defineCharm({
    id: "tribute_chute",
    name: "Tribute Chute",
    category: "Charm · Economy",
    description:
      "On first piece played each round (top-right corner): if Bag has {count:9+} pieces, mark it Vanishing and grant {coins:$2}, plus {coins:$2} per Material or Engraving on it.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-savings",
      bgClass: "bg-np-kyara/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-yamabuki",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (ctx.cell !== 2 || item.runtime.usedThisRound) return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVanishing) return;
      const canVanish =
        ctx.piece.isVolatile || getEffectivePermanentBagSize(ctx.run) >= 9;
      if (!canVanish) return;
      ctx.piece.isVanishing = true;
      const upgrades =
        (getEffectiveMaterial(ctx.piece) ? 1 : 0) +
        (ctx.piece.engraving ? 1 : 0);
      const reward = 2 + upgrades * 2;
      addCoins(ctx.state, reward, ctx.events, "Tribute Chute");
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Tribute Chute",
        label: `Vanishing + $${reward}`,
        cell: ctx.cell,
        tone: "coins",
      });
    },
  }),
  defineCharm({
    id: "blank_die",
    name: "Blank Die",
    category: "Charm · Retrigger",
    description:
      "On piece with no Material scored: retrigger it {count:1} extra time.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-shironezumi",
      iconColorClass: "text-np-byakuroku",
    },
    getExternalRetriggerCount(_line, cell, _idx, _item, state) {
      const p = state.grid[cell];
      if (p && p.owner === "player" && !getEffectiveMaterial(p)) return 1;
      return 0;
    },
  }),
  defineCharm({
    id: "scribes_nib",
    name: "Scribe's Nib",
    category: "Charm · Growth",
    description:
      "On first piece played each round: if it has no Engraving, etch a random Engraving onto it.",
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-ink-pen",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-moegi",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (item.runtime.usedThisRound) return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVolatile || ctx.piece.isAnchor || ctx.piece.engraving)
        return;
      const picked = pickRandom(ALL_STANDARD_ENGRAVINGS, ctx.rngState);
      if (!picked) return;
      ctx.piece.engraving = picked;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Scribe's Nib",
        label: `Etched ${picked}`,
        cell: ctx.cell,
        tone: "count",
      });
    },
  }),
  defineCharm({
    id: "pumice_block",
    name: "Pumice Block",
    category: "Charm · Growth",
    description:
      "On scoring: Permanently gains {mult:+0.5 Mult} per Engraving triggered; remove all Engravings from all scored pieces afterward.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-cleaning-services",
      bgClass: "bg-np-keshizumi/90",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-nadeshiko",
      badgeColorClass: "text-np-imayoh",
    },
    onScoringSession(ctx, item) {
      if (!ctx.state.fatigueActive && ctx.engravingTriggersCount > 0) {
        const gained = Number((ctx.engravingTriggersCount * 0.5).toFixed(2));
        const cur =
          typeof item.runtime.multBonus === "number"
            ? item.runtime.multBonus
            : 0;
        item.runtime.multBonus = Number((cur + gained).toFixed(2));
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Pumice Block",
          label: `+${gained} Mult`,
          value: gained,
          tone: "mult",
        });
      }
      const totalM =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (totalM > 0) {
        ctx.addMult(totalM, "Pumice Block");
      }
      for (const cell of ctx.scoredCells) {
        const p = ctx.state.grid[cell];
        if (p && p.owner === "player" && p.engraving) {
          if (p.engraving === "wandering") p.bonusBase = 0;
          p.engraving = undefined;
        }
      }
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "rabbits_foot",
    name: "Rabbit's Foot",
    category: "Charm · Probability",
    description: "You are luckier.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-cruelty-free",
      bgClass: "bg-np-tetsukon/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-mizu",
    },
  }),

  // --- V8 General Beacon Charms (3) ---
  defineCharm({
    id: "lens_grinder",
    name: "Lens Grinder",
    category: "Charm · Beacon",
    description:
      "On line trigger: {chance:1-in-3} chance to add {count:+1} upgrade step to {count:1} random non-maxed mounted Beacon (uncapped).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-construction",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-shironezumi",
      iconColorClass: "text-np-shironezumi",
    },
    onScoreLine(ctx) {
      const nonMaxed = LINE_ORDER.map((lineId) => {
        const item = ctx.state.beacons[lineId];
        const def = item ? getBeaconDef(item.defId) : undefined;
        return item && def && !isBeaconMaxed(item, def)
          ? { lineId, item, def }
          : null;
      }).filter((e): e is NonNullable<typeof e> => e !== null);
      if (nonMaxed.length === 0) return;
      if (!rollChance(1, 3, ctx.state, ctx.rngState)) return;
      const target = pickRandom(nonMaxed, ctx.rngState);
      if (!target) return;
      const res = addBeaconUpgradeStep(target.item, target.def);
      ctx.events.push({
        type: "BEACON_UPGRADED",
        lineId: target.lineId,
        defId: target.item.defId,
        level: res.newLevel,
        progress: res.progress,
        required: res.required,
      });
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Lens Grinder",
        label: res.upgraded
          ? `${target.def.name} Lv${res.newLevel}!`
          : `${target.def.name} +1`,
        tone: "count",
      });
    },
  }),
  defineCharm({
    id: "signal_registry",
    name: "Signal Registry",
    category: "Charm · Beacon",
    description:
      "Non-maxed owned Beacons appear much more frequently in Shops and Beacon Packs.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    signalRegistryBoost: true,
    visual: {
      icon: "i-material-symbols-radar",
      bgClass: "bg-np-sumi/90",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-shironezumi",
    },
  }),
  defineCharm({
    id: "kaleidoscope",
    name: "Kaleidoscope",
    category: "Charm · Beacon",
    description:
      "On scoring with a matching Beacon category triggered: permanently gains {mult:+1 Mult}. Rotates to another random non-Voltaic category after every scoring instance.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0, targetCategory: "radiant" }),
    visual: {
      icon: "i-material-symbols-filter-vintage",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-nadeshiko",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Kaleidoscope");
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, _effLvl, item) {
      const target = (
        typeof item.runtime.targetCategory === "string"
          ? item.runtime.targetCategory
          : "radiant"
      ) as FocalCategory;
      if (beaconDef.beaconCategory !== target) return;
      if (!ctx.state.fatigueActive) {
        const cur =
          typeof item.runtime.bonusMult === "number"
            ? item.runtime.bonusMult
            : 0;
        item.runtime.bonusMult = cur + 1;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Kaleidoscope",
          label: `Grew +1 Mult (${target})`,
          value: 1,
          tone: "mult",
        });
      }
      ctx.state.kaleidoscopePendingRotate = true;
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      const cat =
        typeof item.runtime.targetCategory === "string"
          ? item.runtime.targetCategory
          : "radiant";
      const abbr = cat.slice(0, 3).toUpperCase();
      return m > 0 ? `+${m}·${abbr}` : abbr;
    },
  }),

  // --- V8 Radiant Charms (3) ---
  defineCharm({
    id: "ruby_brooch",
    name: "Ruby Brooch",
    category: "Charm · Radiant",
    description:
      "On Radiant Beacon triggered: {mult:+2 Mult} for each Radiant Beacon currently mounted.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-diamond",
      bgClass: "bg-np-kuwazome/90",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-nadeshiko",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef) {
      if (beaconDef.beaconCategory !== "radiant") return;
      const count = LINE_ORDER.filter((id) => {
        const b = ctx.state.beacons[id];
        return b && getBeaconDef(b.defId)?.beaconCategory === "radiant";
      }).length;
      if (count > 0) ctx.addMult(2 * count, "Ruby Brooch");
    },
  }),
  defineCharm({
    id: "garnet_sconce",
    name: "Garnet Sconce",
    category: "Charm · Radiant",
    description:
      "On Radiant Focal Tile triggered: retrigger the scoring line's Radiant Beacon {count:1} extra time.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-flare",
      bgClass: "bg-np-kuwazome/90",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-imayoh",
    },
  }),
  defineCharm({
    id: "scarlet_core",
    name: "Scarlet Core",
    category: "Charm · Radiant",
    description:
      "On Lv {count:3+} Radiant Beacon triggered: permanently gains {mult:+×0.25 Mult} (once per line scored; Lv 4 also triggers).",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-brightness-7",
      bgClass: "bg-np-kuwazome/95",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-nadeshiko",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (mx > 0) ctx.mulMult(Number((1 + mx).toFixed(2)), "Scarlet Core");
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, effLvl, item) {
      if (beaconDef.beaconCategory !== "radiant" || effLvl < 3) return;
      const key = `scarlet_core_${item.uid}_${ctx.line.id}_s${ctx.state.scoringSessions}`;
      withPerRoundCap(
        ctx.state,
        key,
        1,
        () => {
          const cur =
            typeof item.runtime.bonusMultX === "number"
              ? item.runtime.bonusMultX
              : 0;
          const next = Number((cur + 0.25).toFixed(2));
          item.runtime.bonusMultX = next;
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Scarlet Core",
            label: `Grew +×0.25 (×${(1 + next).toFixed(2)})`,
            value: 0.25,
            tone: "mult",
          });
        },
        { respectFatigue: true },
      );
    },
    getLiveBadge(item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return mx > 0 ? `×${(1 + mx).toFixed(2)}` : undefined;
    },
  }),

  // --- V8 Vanguard Charms (3) ---
  defineCharm({
    id: "granite_lens",
    name: "Granite Lens",
    category: "Charm · Vanguard",
    description:
      "On Vanguard Beacon triggered: {base:+25 Base} for each Vanguard Beacon currently mounted.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-filter-tilt-shift",
      bgClass: "bg-np-noshime/90",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-mizu",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef) {
      if (beaconDef.beaconCategory !== "vanguard") return;
      const count = LINE_ORDER.filter((id) => {
        const b = ctx.state.beacons[id];
        return b && getBeaconDef(b.defId)?.beaconCategory === "vanguard";
      }).length;
      if (count > 0) ctx.addBase(25 * count, "Granite Lens");
    },
  }),
  defineCharm({
    id: "plumb_bob",
    name: "Plumb Bob",
    category: "Charm · Vanguard",
    description:
      "On Vanguard Focal Tile triggered: all {count:3} pieces in the scored line permanently gain {base:+3 Base}.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-vertical-align-bottom",
      bgClass: "bg-np-noshime/90",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onFocalTriggered(ctx, focal) {
      if (focal.category !== "vanguard" || ctx.state.fatigueActive) return;
      for (const lp of ctx.pieces) {
        lp.piece.bonusBase += 3;
        ctx.events.push({
          type: "PIECE_MUTATED",
          cell: lp.cell,
          pieceUid: lp.piece.uid,
          label: "+3 Base",
          bonusBase: lp.piece.bonusBase,
        });
      }
    },
  }),
  defineCharm({
    id: "pillar_pin",
    name: "Pillar Pin",
    category: "Charm · Vanguard",
    description:
      "On Vanguard Beacon triggered: retrigger the Tiles beneath all {count:3} pieces in this line {count:1} extra time.",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-push-pin",
      bgClass: "bg-np-noshime/95",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-mizu",
    },
  }),

  // --- V8 Kinetic Charms (3) ---
  defineCharm({
    id: "wind_vane",
    name: "Wind Vane",
    category: "Charm · Kinetic",
    description:
      "On Kinetic Beacon triggered: Advance action {count:10%} and slow Enemy Speed by {dmg:5%} until Enemy's next move.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-air",
      bgClass: "bg-np-onando/90",
      borderClass: "border-np-rokusyoh",
      iconColorClass: "text-np-byakuroku",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef) {
      if (beaconDef.beaconCategory !== "kinetic") return;
      advancePlayerGauge(ctx.state, 10, ctx.config, ctx.events, "Wind Vane", {
        fromLineScore: true,
        run: ctx.run,
      });
      addEnemySpeedSlowPct(ctx.state, 0.05, ctx.events, "Wind Vane");
    },
  }),
  defineCharm({
    id: "flywheel_ring",
    name: "Flywheel Ring",
    category: "Charm · Kinetic",
    description:
      "Increase max Discard All cap by {count:+1}. On Kinetic Focal Tile triggered: refund {count:1} use of Discard All.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: "i-material-symbols-motion-photos-auto",
      bgClass: "bg-np-onando/90",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-byakuroku",
    },
    onFocalTriggered(ctx, focal) {
      if (focal.category !== "kinetic") return;
      const cap =
        ctx.config.baseDiscardsPerRound +
        ctx.state.charms.reduce(
          (s, c) => s + (c.defId === "flywheel_ring" ? 1 : 0),
          0,
        );
      if (ctx.state.discardsRemaining < cap) {
        ctx.state.discardsRemaining += 1;
      } else {
        ctx.state.discardsRemaining = cap;
      }
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Flywheel Ring",
        label: "+1 Discard All",
        tone: "count",
        value: 1,
      });
    },
  }),
  defineCharm({
    id: "jetstream_dial",
    name: "Jetstream Dial",
    category: "Charm · Kinetic",
    description:
      "On action advance event: permanently gains {base:+2 Base} (each advance event counts as {count:1} trigger regardless of %).",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-np-onando/95",
      borderClass: "border-np-rokusyoh",
      iconColorClass: "text-np-mizu",
      badgeColorClass: "text-sky-400",
    },
    onActionAdvance(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 2;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Jetstream Dial",
        label: `Grew +2 Base (${cur + 2})`,
        value: 2,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Jetstream Dial");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),

  // --- V8 Fortune Charms (3) ---
  defineCharm({
    id: "tariff_stamp",
    name: "Tariff Stamp",
    category: "Charm · Fortune",
    description:
      "On Fortune Beacon triggered: gain {coins:$1} per Beacon level (max {coins:$6} per round).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-receipt-long",
      bgClass: "bg-np-kyara/90",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-usugaki",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, effLvl, item) {
      if (beaconDef.beaconCategory !== "fortune" || ctx.state.fatigueActive)
        return;
      const key = `tariff_stamp_${item.uid}`;
      const used = ctx.state.capUsage[key] ?? 0;
      const allowed = Math.min(effLvl, Math.max(0, 6 - used));
      if (allowed <= 0) return;
      ctx.state.capUsage[key] = used + allowed;
      addCoins(ctx.state, allowed, ctx.events, "Tariff Stamp");
    },
  }),
  defineCharm({
    id: "gilded_compass",
    name: "Gilded Compass",
    category: "Charm · Fortune",
    description:
      "On Fortune Focal Tile triggered: bank {count:1} free Shop Reroll (max {count:3} banked).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-explore",
      bgClass: "bg-np-kyara/90",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-yamabuki",
    },
    onFocalTriggered(ctx, focal) {
      if (focal.category !== "fortune") return;
      if (ctx.run.bankedFreeRerolls >= 3) return;
      ctx.run.bankedFreeRerolls += 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Gilded Compass",
        label: `Free Reroll (${ctx.run.bankedFreeRerolls}/3)`,
        tone: "coins",
        value: 1,
      });
    },
  }),
  defineCharm({
    id: "assay_mark",
    name: "Assay Mark",
    category: "Charm · Fortune",
    description:
      "Whenever a Fortune Beacon grants Coins: permanently gains {base:+2 Base} per {coins:$1} gained.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-verified",
      bgClass: "bg-np-kyara/95",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-usugaki",
      badgeColorClass: "text-sky-400",
    },
    onFortuneBeaconCoins(ctx, coinsGained, item) {
      if (ctx.state.fatigueActive || coinsGained <= 0) return;
      const add = coinsGained * 2;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + add;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Assay Mark",
        label: `Grew +${add} Base (${cur + add})`,
        value: add,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Assay Mark");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),

  // --- V8 Voltaic / Charge Charms (4) ---
  defineCharm({
    id: "leyden_jar",
    name: "Leyden Jar",
    category: "Charm · Charge",
    description:
      "Increase Max Charge cap by {count:+2}. At round start, gain {chance:+1 Charge}.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    chargeCapBonus: 2,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-battery-full",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-benimidori",
    },
    onCombatStart(ctx) {
      gainCharge(ctx.state, ctx.config, 1, ctx.events, "Leyden Jar");
    },
  }),
  defineCharm({
    id: "arc_relay",
    name: "Arc Relay",
    category: "Charm · Charge",
    description:
      "Whenever Charge is spent during scoring: permanently gains {mult:+1 Mult} (once per spending event).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    usesCharge: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-electric-meter",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-benimidori",
      iconColorClass: "text-np-fuji",
      badgeColorClass: "text-rose-400",
    },
    onChargeSpent(ctx, _amount, duringScoring, item) {
      if (!duringScoring || ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = cur + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Arc Relay",
        label: `Grew +1 Mult (${cur + 1})`,
        value: 1,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Arc Relay");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "overload_fuse",
    name: "Overload Fuse",
    category: "Charm · Charge",
    description:
      "Allow overcharging up to {count:2×} your Max Charge cap; max Charge spent per use remains equal to your base cap.",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    allowsOverchargeMult: 2,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-tetsukon/95",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-benimidori",
    },
  }),
  defineCharm({
    id: "focal_battery",
    name: "Focal Battery",
    category: "Charm · Charge",
    description:
      "On Focal Tile triggered: {chance:+1 Charge} (max {count:1} Charge per scoring session, not per line).",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-filter-center-focus",
      bgClass: "bg-np-tetsukon/90",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
    onFocalTriggered(ctx) {
      if (ctx.state.focalBatteryUsedThisSession) return;
      ctx.state.focalBatteryUsedThisSession = true;
      gainCharge(ctx.state, ctx.config, 1, ctx.events, "Focal Battery");
    },
  }),
];
