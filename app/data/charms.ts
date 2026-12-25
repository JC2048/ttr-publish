import { advancePlayerGauge, getEffectiveSpeeds } from "../engine/actionGauge";
import {
  NON_VOLTAIC_BEACON_CATEGORIES,
  addAegis,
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
  getMaterialMatchesAt,
  getOrthogonalNeighbors,
  getUniqueEngravingsInPermanentBag,
  getVolatileTrayCap,
  isBeaconMaxed,
  isFullCharge,
  isPlainPiece,
  notifyEnemyRemovedUnscored,
  spendCharge,
  withPerRoundCap,
} from "../engine/effects";
import { defineCharm, getBeaconDef } from "../engine/factories";
import { pickRandom, rollChance } from "../engine/rng";
import {
  CORNER_CELLS,
  LINE_ORDER,
  formatMult,
  type CellIndex,
  type EngravingId,
  type FocalCategory,
  type VolatileId,
} from "../engine/types";

const ALL_STANDARD_ENGRAVINGS: readonly EngravingId[] = [
  "blazing",
  "wandering",
  "resonant",
  "fated",
  "swift",
  "chilling",
  "empowering",
  "crowning",
  "warding",
] as const;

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

// TODO: Confirm provisional Charm prices, rarities, and Material Symbols icons.
export const CHARMS = [
  defineCharm({
    id: "wooden_cross",
    name: "Wooden Cross",
    trigger: "enhancement",
    effect: "base",
    description:
      "{base:+15 Base} for every plain X (no Material or Engraving) currently on the board when scoring.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-add",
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
    trigger: "line",
    effect: "mult",
    description: "{mult:+5 Mult} if the scored line passes through Center.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-radio-button-checked",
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
    trigger: "line",
    effect: "mult",
    description:
      "{mult:×2.0 Mult} if none of the {count:3} scoring cells have Tiles.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.every((cell) => ctx.state.tiles[cell] === null)) {
        ctx.mulMult(2.0, "Minimalist Seal");
      }
    },
  }),
  defineCharm({
    id: "hardened_shell",
    name: "Hardened Shell",
    trigger: "passive",
    effect: "survival",
    description:
      "Damage Cap: never take more than {dmg:2} damage from a single Wipe or hit.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    damageCap: 2,
    visual: {
      icon: "i-material-symbols-shield",
    },
  }),
  defineCharm({
    id: "aegis_generator",
    name: "Aegis Generator",
    trigger: "line",
    effect: "survival",
    description:
      "Start each round with {count:1} Aegis; regain {count:1} Aegis after scoring {count:2} lines.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ linesCount: 0 }),
    visual: {
      icon: "i-material-symbols-verified-user",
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
    trigger: "combat",
    effect: "mult",
    description:
      "Permanently gains {mult:+0.25× Mult} every time a Board Wipe occurs.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-local-fire-department",
    },
    onBoardWipe(ctx, item) {
      if (ctx.state.fatigueActive || ctx.isPrismCopy) return;
      const cur =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      const next = cur + 0.25;
      item.runtime.bonusMultX = next;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Phoenix Ash",
        label: `Grew +0.25× (×${formatMult(1 + next)})`,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (mx > 0) ctx.mulMult(1 + mx, "Phoenix Ash");
    },
    getLiveBadge(item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return mx > 0 ? `×${formatMult(1 + mx)}` : undefined;
    },
  }),
  defineCharm({
    id: "loaded_die",
    name: "Loaded Die",
    trigger: "passive",
    effect: "utility",
    description:
      "Doubles ALL probability numerators (including hazards like Glass shatter).",
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    allowDuplicates: true,
    visual: {
      icon: "i-material-symbols-casino",
    },
  }),
  defineCharm({
    id: "brass_metronome",
    name: "Brass Metronome",
    trigger: "line",
    effect: "retrigger",
    description:
      "Adds {count:+1} external retrigger cycle to the first (top-leftmost) scoring piece.",
    rarity: "rare",
    cost: 9,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
    },
    getExternalRetriggerCount(_line, _cell, pieceIndexInLine) {
      return pieceIndexInLine === 0 ? 1 : 0;
    },
  }),
  defineCharm({
    id: "blueprint_prism",
    name: "Blueprint Prism",
    trigger: "passive",
    effect: "retrigger",
    description:
      "Copies the active scoring trigger of the Charm directly to its right (no cycles/passives).",
    rarity: "rare",
    cost: 10,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-content-copy",
    },
  }),
  defineCharm({
    id: "volatile_foundry",
    name: "Volatile Foundry",
    trigger: "enhancement",
    effect: "mult",
    description:
      "Adds {count:1} Volatile at round start; permanently gains {mult:+0.1× Mult} per Volatile used.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-precision-manufacturing",
    },
    onCombatStart(ctx) {
      const trait = pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? "smoldering";
      const piece = createVolatilePiece(ctx.run, ctx.config, {
        volatileTrait: trait,
        rngState: ctx.rngState,
      });
      addVolatileToTray(
        ctx.state,
        piece,
        ctx.events,
        ctx.config,
        "Volatile Foundry",
      );
    },
    onPiecePlaced(ctx, item) {
      if (
        ctx.source !== "volatile" ||
        ctx.state.fatigueActive ||
        ctx.isPrismCopy
      )
        return;
      const cur =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      item.runtime.bonusMultX = Number((cur + 0.1).toFixed(2));
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Volatile Foundry",
        label: `+0.1× (${Number((1 + item.runtime.bonusMultX).toFixed(2))}×)`,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const bonus =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (bonus > 0)
        ctx.mulMult(Number((1 + bonus).toFixed(2)), "Volatile Foundry");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return b > 0 ? `×${Number((1 + b).toFixed(2))}` : undefined;
    },
  }),
  defineCharm({
    id: "smugglers_pocket",
    name: "Smuggler's Pocket",
    trigger: "enhancement",
    effect: "base",
    description:
      "Volatile Tray cap {count:+3}; Volatile pieces give {base:+15 Base} when scored.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    trayCapBonus: 3,
    visual: {
      icon: "i-material-symbols-inventory-2",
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
    trigger: "place",
    effect: "mult",
    description:
      "On first piece played each round (top-left corner): if Bag has {count:9+} pieces, mark it Vanishing and grant {mult:×2.5 Mult} for the rest of the round.",
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false, activeThisRound: false }),
    visual: {
      icon: "i-material-symbols-whatshot",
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
    trigger: "passive",
    effect: "utility",
    description: "Your grid can wrap around for diagonal lines.",
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    enablesTorus: true,
    visual: {
      icon: "i-material-symbols-all-inclusive",
    },
  }),
  defineCharm({
    id: "pocket_watch",
    name: "Pocket Watch",
    trigger: "line",
    effect: "action",
    description: "On line trigger: Advance action {count:20%}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-schedule",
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
    trigger: "passive",
    effect: "action",
    description:
      "Increase Player speed by {count:25} and Enemy speed by {dmg:15}.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-hourglass-empty",
    },
    getSpeedModifiers() {
      return { playerSpeed: 25, enemySpeed: 15 };
    },
  }),
  defineCharm({
    id: "slipstream_boot",
    name: "Slipstream Boot",
    trigger: "tempo",
    effect: "mult",
    description:
      "When acting {count:2+} times in a row without the Enemy acting, scored lines gain {mult:×1.5 Mult}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-directions-run",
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
    trigger: "combat",
    effect: "base",
    description:
      "Every time the Enemy takes a turn, gain {base:+10 Base} for the rest of the round.",
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-fitness-center",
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
    trigger: "passive",
    effect: "currency",
    description:
      "Changes post-round interest rate to {coins:$1} per {coins:$3} held (up to the interest cap).",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    interestStepOverride: 3,
    visual: {
      icon: "i-material-symbols-calculate",
    },
  }),
  defineCharm({
    id: "pawn_ticket",
    name: "Pawn Ticket",
    trigger: "currency",
    effect: "base",
    description:
      "Selling a Volatile or Trick permanently adds {base:+5 Base} to this Charm.",
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-receipt-long",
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
    trigger: "passive",
    effect: "currency",
    description:
      "Banks {coins:$2} after every round. Sell this Charm to receive {coins:3×} its banked {coins:$}.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ bankedCoins: 0 }),
    visual: {
      icon: "i-material-symbols-savings",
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
        `Brass Piggybank banked +$2 (Total: $${next} · Sell: $${next * 3})`,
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
      return `$${banked}`;
    },
  }),
  defineCharm({
    id: "solar_dial",
    name: "Solar Dial",
    trigger: "line",
    effect: "mult",
    description:
      "Gains {mult:+0.5× Mult} each time a scoring session includes the same line (grows once on Forks); resets if you score without that line. Persists across rounds.",
    rarity: "rare",
    cost: 9,
    copyable: true,
    initRuntime: () => ({ lineId: null, bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-wb-twilight",
      badgeColorClass: "text-rose-400",
    },
    onCombatStart(ctx, item) {
      item.runtime.lineId = ctx.state.solarDialLineId;
      item.runtime.bonusMultX = Number(
        (0.5 * ctx.state.solarDialTurns).toFixed(2),
      );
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
    getLiveBadge(item) {
      return typeof item.runtime.lineId === "string"
        ? item.runtime.lineId
        : undefined;
    },
  }),
  defineCharm({
    id: "collectors_tray",
    name: "Collector's Tray",
    trigger: "enhancement",
    effect: "base",
    description:
      "Grants {base:+10 Base} on every scored line for each unique Engraving in your Permanent Bag.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-module",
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
    trigger: "combat",
    effect: "mult",
    description:
      "Permanently gains {mult:+1 Mult} every time you play a Trick.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-local-dining",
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
    trigger: "line",
    effect: "base",
    description: "{base:+20 Base} on every scored line.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-edit",
    },
    onScoreLine(ctx) {
      ctx.addBase(20, "Chalk Slate");
    },
  }),
  defineCharm({
    id: "red_ribbon",
    name: "Red Ribbon",
    trigger: "line",
    effect: "mult",
    description: "{mult:+3 Mult} on every scored line.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-bookmark",
    },
    onScoreLine(ctx) {
      ctx.addMult(3, "Red Ribbon");
    },
  }),
  defineCharm({
    id: "corner_stamp",
    name: "Corner Stamp",
    trigger: "line",
    effect: "base",
    description: "{base:+15 Base} for each corner cell in the scored line.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-free",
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
    trigger: "line",
    effect: "mult",
    description: "{mult:×1.5 Mult} on horizontal rows and vertical columns.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-balance",
    },
    onScoreLine(ctx) {
      if (!ctx.line.isDiagonal) ctx.mulMult(1.5, "Even Scale");
    },
  }),
  // B. Currency & Economy (5)
  defineCharm({
    id: "bullion_bar",
    name: "Bullion Bar",
    trigger: "currency",
    effect: "base",
    description: "{base:+1 Base} for every {coins:$1} you currently hold.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-savings",
    },
    onScoreLine(ctx) {
      const bonus = Math.max(0, ctx.state.coins);
      if (bonus > 0) ctx.addBase(bonus, "Bullion Bar");
    },
  }),
  defineCharm({
    id: "gilded_boot",
    name: "Gilded Boot",
    trigger: "currency",
    effect: "mult",
    description: "{mult:×0.1 Mult} for every {coins:$6} you currently hold.",
    rarity: "rare",
    cost: 9,
    copyable: true,
    visual: {
      icon: "i-material-symbols-steps",
    },
    onScoreLine(ctx) {
      const steps = Math.floor(Math.max(0, ctx.state.coins) / 6);
      if (steps > 0)
        ctx.mulMult(Number((1 + steps * 0.1).toFixed(2)), "Gilded Boot");
    },
  }),
  defineCharm({
    id: "merchants_receipt",
    name: "Merchant's Receipt",
    trigger: "currency",
    effect: "mult",
    description:
      "Permanently gains {mult:+0.5 Mult} every time you reroll the Shop.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-receipt-long",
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
    trigger: "currency",
    effect: "currency",
    description:
      "On line trigger: Gain {coins:+$3} if you hold less than {coins:$10}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wallet",
    },
    onScoreLine(ctx) {
      if (ctx.state.coins < 10) {
        addCoins(ctx.state, 3, ctx.events, "Coin Purse");
      }
    },
  }),
  defineCharm({
    id: "luxury_monogram",
    name: "Luxury Monogram",
    trigger: "currency",
    effect: "mult",
    description:
      "On line trigger: Spends {coins:$2}; if paid, grants {mult:×2.0 Mult}.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-workspace-premium",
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
    trigger: "passive",
    effect: "action",
    description: "Increase Player speed by {count:15}.",
    rarity: "common",
    cost: 3,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-sprint",
    },
    getSpeedModifiers() {
      return { playerSpeed: 15 };
    },
  }),
  defineCharm({
    id: "lead_anklet",
    name: "Lead Anklet",
    trigger: "line",
    effect: "mult",
    description:
      "Decrease Player speed by {dmg:20}; on line trigger: grants {mult:×1.5 Mult}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-fitness-center",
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
    trigger: "tempo",
    effect: "mult",
    description:
      "{mult:+2 Mult} for every {count:15%} speed advantage you hold over the enemy (floored).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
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
    trigger: "tempo",
    effect: "base",
    description:
      "Permanently gains {base:+8 Base} whenever you take {count:2+} consecutive turns before the enemy acts.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-timer",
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
    trigger: "tempo",
    effect: "mult",
    description:
      "Decrease Enemy speed by {dmg:10}; while enemy is slowed by Chilling, on line trigger: {base:+20 Base} and {mult:+5 Mult}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-hourglass-bottom",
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
    trigger: "fork",
    effect: "mult",
    description: "Increase base fork bonus by {mult:×1.0}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    blacklistedForCopy: false,
    forkBonusAdd: 1,
    visual: {
      icon: "i-material-symbols-call-split",
    },
  }),
  defineCharm({
    id: "crossroad_sign",
    name: "Crossroad Sign",
    trigger: "fork",
    effect: "retrigger",
    description:
      "When scoring a Fork, the shared pivot piece retriggers {count:1} extra time in each completed line.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-fork-right",
    },
  }),
  defineCharm({
    id: "split_coin",
    name: "Split Coin",
    trigger: "fork",
    effect: "currency",
    description:
      "Limit: {count:2}: On Fork: Gain {coins:+$3} (and refund {count:1} Discard All, {count:1}/round). (Reset: Round)",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-paid",
    },
    onScoreLine(ctx, item) {
      if (ctx.lineCount <= 1) return;
      const actor = ctx.actorUid ?? item.uid;
      withPerRoundCap(
        ctx.state,
        `split_coin_money_${actor}`,
        2,
        () => {
          addCoins(ctx.state, 3, ctx.events, "Split Coin");
        },
        { respectFatigue: true },
      );
      withPerRoundCap(ctx.state, `split_coin_discard_${actor}`, 1, () => {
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
    trigger: "fork",
    effect: "mult",
    description:
      "On Fork: Permanently gains {mult:×0.25 Mult}. Clearing a round with {count:0} Forks resets to {mult:×1.0}.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-merge",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (ctx.lineCount > 1 && !ctx.state.fatigueActive && !ctx.isPrismCopy) {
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
    trigger: "enhancement",
    effect: "mult",
    description:
      "{mult:+1 Mult} for each Glass piece in your Permanent Bag; Glass pieces also grant {mult:+4 Mult} when scored.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wine-bar",
    },
    onScorePiece(ctx) {
      if (getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["glass"])) {
        ctx.addMult(4, "Crystal Goblet");
      }
    },
    onScoreLine(ctx) {
      const count = countPermanentMaterial(ctx.run, "glass");
      if (count > 0) ctx.addMult(count, "Crystal Goblet");
    },
  }),
  defineCharm({
    id: "shatter_jar",
    name: "Shatter Jar",
    trigger: "enhancement",
    effect: "mult",
    description:
      "On Glass piece shattered: Permanently gains {mult:+0.25× Mult}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-broken-image",
      badgeColorClass: "text-rose-400",
    },
    onGlassShattered(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      const next = Number((cur + 0.25).toFixed(2));
      item.runtime.bonusMultX = next;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Shatter Jar",
        label: "Grew +0.25×",
        value: 0.25,
        tone: "mult",
      });
    },
    onScoreLine(ctx, item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (mx > 0) ctx.mulMult(Number((1 + mx).toFixed(2)), "Shatter Jar");
    },
    getLiveBadge(item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return mx > 0 ? `×${formatMult(1 + mx)}` : undefined;
    },
  }),
  defineCharm({
    id: "iron_ingot",
    name: "Iron Ingot",
    trigger: "enhancement",
    effect: "mult",
    description:
      "Every Steel piece remaining in your Hand when you score adds {mult:+3 Mult} to that line.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-agenda",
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
    trigger: "enhancement",
    effect: "mult",
    description: "Each Steel piece in a scored line applies {mult:×1.25 Mult}.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-shield",
    },
    onScorePiece(ctx) {
      if (getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["steel"])) {
        ctx.mulMult(1.25, "Forged Shield");
      }
    },
  }),
  defineCharm({
    id: "midas_ring",
    name: "Midas Ring",
    trigger: "enhancement",
    effect: "currency",
    description:
      "Limit: {count:2}: On Gold piece scored: Gain {coins:+$2} extra and {base:+10 Base}. (Reset: Round)",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-ring-volume",
    },
    onScorePiece(ctx, item) {
      if (getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["gold"])) {
        ctx.addBase(10, "Midas Ring");
        withPerRoundCap(
          ctx.state,
          `midas_ring_${ctx.actorUid ?? item.uid}`,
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
    trigger: "enhancement",
    effect: "retrigger",
    description:
      "Amber pieces trigger their Engraving effect {count:1} extra time when scored.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    amberEngravingRetriggers: 1,
    visual: {
      icon: "i-material-symbols-spa",
    },
  }),
  defineCharm({
    id: "resin_vial",
    name: "Resin Vial",
    trigger: "enhancement",
    effect: "base",
    description:
      "On line trigger: {base:+30 Base} if the scored line contains an Amber piece.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-science",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx) {
      if (
        ctx.pieces.some((p) =>
          getMaterialMatchesAt(ctx.state, p.cell, p.piece, ["amber"]),
        )
      ) {
        ctx.addBase(30, "Resin Vial");
      }
    },
  }),
  defineCharm({
    id: "copper_coil",
    name: "Copper Coil",
    trigger: "enhancement",
    effect: "action",
    description: "On Copper piece scored: Advance action {count:10%}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-cable",
    },
    onScoreLine(ctx) {
      const copperCount = ctx.pieces.filter((p) =>
        getMaterialMatchesAt(ctx.state, p.cell, p.piece, ["copper"]),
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
    trigger: "enhancement",
    effect: "base",
    description:
      "Scored Copper pieces gain {base:+12 Base} for each other Copper piece currently on the board.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-toll",
    },
    onScorePiece(ctx) {
      if (!getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["copper"]))
        return;
      const others = ctx.state.grid.filter(
        (p, idx) =>
          idx !== ctx.cell &&
          p?.owner === "player" &&
          getMaterialMatchesAt(ctx.state, idx as CellIndex, p, ["copper"]),
      ).length;
      if (others > 0) ctx.addBase(others * 12, "Patina Coin");
    },
  }),
  defineCharm({
    id: "volcanic_shard",
    name: "Volcanic Shard",
    trigger: "enhancement",
    effect: "mult",
    description:
      "Obsidian pieces grant an extra {base:+25 Base} and {mult:+2 Mult} when scored.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-volcano",
    },
    onScorePiece(ctx) {
      if (getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["obsidian"])) {
        ctx.addBase(25, "Volcanic Shard");
        ctx.addMult(2, "Volcanic Shard");
      }
    },
  }),
  defineCharm({
    id: "obsidian_fang",
    name: "Obsidian Fang",
    trigger: "enhancement",
    effect: "mult",
    description:
      "On line scored by {count:3} Obsidian pieces with intact hourglass: destroys {count:1} random Enemy piece.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-security",
    },
    onScoreLine(ctx) {
      if (
        ctx.pieces.length === 3 &&
        ctx.pieces.every(
          (p) =>
            getMaterialMatchesAt(ctx.state, p.cell, p.piece, ["obsidian"]) &&
            !p.piece.obsidianSurviveUsed,
        )
      ) {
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
    trigger: "enhancement",
    effect: "mult",
    description:
      "Jade pieces grow {count:2×} as fast (+0.5 → +1.0); Clear Jade Volatiles gain {mult:+2.0} extra Mult.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    jadeGrowthMult: 2,
    clearJadeBonusMult: 2,
    visual: {
      icon: "i-material-symbols-hexagon",
    },
  }),
  defineCharm({
    id: "imperial_pendant",
    name: "Imperial Pendant",
    trigger: "enhancement",
    effect: "mult",
    description: "{mult:×0.2 Mult} for every Jade piece in your Permanent Bag.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-diamond",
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
    trigger: "enhancement",
    effect: "base",
    description:
      "{base:+10 Base} for every scored piece carrying any Engraving.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-build",
    },
    onScorePiece(ctx) {
      if (ctx.piece.engraving) ctx.addBase(10, "Chisel Kit");
    },
  }),
  defineCharm({
    id: "etchers_loupe",
    name: "Etcher's Loupe",
    trigger: "enhancement",
    effect: "mult",
    description: "{mult:+3 Mult} for every Engraving in your Permanent Bag.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-search",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx) {
      const permPieces = ctx.run.combat
        ? [
            ...ctx.state.drawPile,
            ...ctx.state.discardPile,
            ...ctx.state.hand.filter(
              (p): p is NonNullable<typeof p> => p !== null,
            ),
            ...ctx.state.grid.filter(
              (p): p is NonNullable<typeof p> =>
                p !== null &&
                p.owner === "player" &&
                !p.isAnchor &&
                !p.isVolatile,
            ),
          ]
        : ctx.run.permanentBag;
      const count = permPieces.filter((p) => Boolean(p.engraving)).length;
      if (count > 0) ctx.addMult(count * 3, "Etcher's Loupe");
    },
  }),
  defineCharm({
    id: "runic_tablet",
    name: "Runic Tablet",
    trigger: "enhancement",
    effect: "mult",
    description:
      "Selects 1 Engraving each round. Pieces with that Engraving grant {mult:×2 Mult} on piece scoring; switches to a different Engraving after a line scores.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ activeEngraving: null }),
    visual: {
      icon: "i-material-symbols-auto-stories",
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
    trigger: "enhancement",
    effect: "retrigger",
    description:
      "The first Engraving triggered in each scored line retriggers {count:1} additional time.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    firstEngravingRetrigger: true,
    visual: {
      icon: "i-material-symbols-verified",
    },
  }),
  // G. Boss & Enemy Interaction (3)
  defineCharm({
    id: "hecklers_mask",
    name: "Heckler's Mask",
    trigger: "passive",
    effect: "survival",
    description: "Disables the active Minor Boss rule.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    disablesMinorBoss: true,
    visual: {
      icon: "i-material-symbols-theater-comedy",
    },
  }),
  defineCharm({
    id: "censors_seal",
    name: "Censor's Seal",
    trigger: "combat",
    effect: "survival",
    description:
      "Once per round, negate a Boss effect that would seal, crack, or lock a cell or Charm. Gain {coins:+$3} and {count:+1} Aegis when the negation triggered.",
    rarity: "common",
    cost: 3,
    copyable: false,
    blacklistedForCopy: true,
    negatesBossSealCrackLock: true,
    visual: {
      icon: "i-material-symbols-gavel",
    },
  }),
  defineCharm({
    id: "vulture_claw",
    name: "Vulture Claw",
    trigger: "combat",
    effect: "base",
    description:
      "Permanently gains {base:+4 Base} whenever an Enemy piece is removed without being scored.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-pest-control",
      badgeColorClass: "text-sky-400",
    },
    onEnemyRemovedUnscored(ctx, item) {
      if (ctx.state.fatigueActive) return;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 4;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Vulture Claw",
        label: "Grew +4 Base",
        value: 4,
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
    trigger: "enhancement",
    effect: "mult",
    description:
      "{mult:×1.0 Mult} for each empty Volatile Tray slot after the first.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-inbox",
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
    trigger: "passive",
    effect: "utility",
    description:
      "{count:+1} Discard All at the start of each round and {count:+1} max Discard All.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: "i-material-symbols-pan-tool",
    },
  }),
  defineCharm({
    id: "appraisers_scale",
    name: "Appraiser's Scale",
    trigger: "currency",
    effect: "base",
    description:
      "{base:+1 Base} for every {coins:$1} of combined sell value across all your owned Charms and Beacons.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-scale",
    },
    onScoreLine(ctx) {
      const total = getCombinedOwnedSellValue(ctx.state, ctx.config);
      if (total > 0) ctx.addBase(total, "Appraiser's Scale");
    },
  }),
  defineCharm({
    id: "minimalist_box",
    name: "Minimalist Box",
    trigger: "passive",
    effect: "mult",
    description: "{mult:+8 Mult} for each empty Charm slot.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-square",
    },
    onScoreLine(ctx) {
      const empty = Math.max(0, ctx.config.charmCap - ctx.state.charms.length);
      if (empty > 0) ctx.addMult(empty * 8, "Minimalist Box");
    },
  }),
  // V7 New Charms (5)
  defineCharm({
    id: "corner_mirror",
    name: "Corner Mirror",
    trigger: "place",
    effect: "utility",
    description:
      "On first piece played each round (bottom-right corner): create a copy of it in your discard pile.",
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-flip",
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
    trigger: "place",
    effect: "currency",
    description:
      "On first piece played each round (top-right corner): if Bag has {count:9+} pieces, mark it Vanishing and grant {coins:$2}, plus {coins:$2} per Material or Engraving on it.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-savings",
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
    trigger: "enhancement",
    effect: "retrigger",
    description:
      "On piece with no Material scored: retrigger it {count:1} extra time.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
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
    trigger: "place",
    effect: "utility",
    description:
      "On first piece played each round: if it has no Engraving, etch a random Engraving onto it.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-ink-pen",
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
    trigger: "enhancement",
    effect: "mult",
    description:
      "On scoring: On each engraved piece triggered: permanently gain {mult:+2 Mult}. Remove all Engravings from triggered pieces.",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-cleaning-services",
      badgeColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx, item) {
      const totalM =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (totalM > 0) {
        ctx.addMult(totalM, "Pumice Block");
      }
    },
    onScoringSession(ctx, item) {
      if (!ctx.isPrismCopy) {
        let uniqueEngraved = 0;
        for (const cell of ctx.scoredCells) {
          const p = ctx.state.grid[cell];
          if (p && p.owner === "player" && p.engraving) {
            uniqueEngraved += 1;
          }
        }
        if (!ctx.state.fatigueActive && uniqueEngraved > 0) {
          const gained = uniqueEngraved * 2;
          const cur =
            typeof item.runtime.multBonus === "number"
              ? item.runtime.multBonus
              : 0;
          item.runtime.multBonus = cur + gained;
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Pumice Block",
            label: `+${gained} Mult`,
            value: gained,
            tone: "mult",
          });
        }
        for (const cell of ctx.scoredCells) {
          const p = ctx.state.grid[cell];
          if (p && p.owner === "player" && p.engraving) {
            if (p.engraving === "wandering") {
              p.wanderingBase = 0;
            }
            p.engraving = undefined;
          }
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
    trigger: "passive",
    effect: "utility",
    description: "You are luckier.",
    rarity: "uncommon",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-cruelty-free",
    },
  }),

  // --- V8 General Beacon Charms (3) ---
  defineCharm({
    id: "lens_grinder",
    name: "Lens Grinder",
    trigger: "line",
    effect: "utility",
    description:
      "On line trigger: {chance:1 / 3} chance to add {count:+1} upgrade step to {count:1} random non-maxed mounted Beacon (uncapped).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-construction",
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
    trigger: "passive",
    effect: "utility",
    description:
      "Non-maxed owned Beacons appear much more frequently in Shops.",
    rarity: "rare",
    cost: 9,
    copyable: false,
    blacklistedForCopy: true,
    signalRegistryBoost: true,
    visual: {
      icon: "i-material-symbols-radar",
    },
  }),
  defineCharm({
    id: "kaleidoscope",
    name: "Kaleidoscope",
    trigger: "beacon",
    effect: "mult",
    description:
      "On Scoring: On {type} Beacon triggered: Permanently gain {mult:+1 Mult}. (Beacon type changes after scoring)",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0, targetCategory: "radiant" }),
    visual: {
      icon: "i-material-symbols-filter-vintage",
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
      if (!ctx.state.fatigueActive && !ctx.isPrismCopy) {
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
    trigger: "beacon",
    effect: "mult",
    description: "On Radiant Beacon triggered: {mult:+2 Mult}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-diamond",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef) {
      if (beaconDef.beaconCategory === "radiant") ctx.addMult(2, "Ruby Brooch");
    },
  }),
  defineCharm({
    id: "garnet_sconce",
    name: "Garnet Sconce",
    trigger: "beacon",
    effect: "retrigger",
    description:
      "On line scored with Radiant Focal Tile triggered: retrigger the scoring line's Radiant Beacon {count:1} extra time.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-flare",
    },
  }),
  defineCharm({
    id: "scarlet_core",
    name: "Scarlet Core",
    trigger: "beacon",
    effect: "mult",
    description:
      "Once: On Lv {count:3+} Radiant Beacon triggered: Permanently gains {mult:×0.25 Mult}. (Reset: Line score)",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-brightness-7",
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
      if (
        beaconDef.beaconCategory !== "radiant" ||
        effLvl < 3 ||
        ctx.isPrismCopy
      )
        return;
      const key = `scarlet_core_${ctx.actorUid ?? item.uid}_${ctx.line.id}_s${ctx.state.scoringSessions}`;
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
    trigger: "beacon",
    effect: "base",
    description:
      "On Vanguard Beacon triggered: {base:+10 Base} for each Vanguard Beacon mounted.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-filter-tilt-shift",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef) {
      if (beaconDef.beaconCategory !== "vanguard") return;
      const count = LINE_ORDER.filter((id) => {
        const b = ctx.state.beacons[id];
        return b && getBeaconDef(b.defId)?.beaconCategory === "vanguard";
      }).length;
      if (count > 0) ctx.addBase(10 * count, "Granite Lens");
    },
  }),
  defineCharm({
    id: "plumb_bob",
    name: "Plumb Bob",
    trigger: "beacon",
    effect: "base",
    description:
      "On Vanguard Focal Tile triggered: all {count:3} pieces in the scored line permanently gain {base:+3 Base}.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-vertical-align-bottom",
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
    trigger: "beacon",
    effect: "retrigger",
    description:
      "Once: On Vanguard Beacon triggered: Retrigger the Tile beneath the triggered piece {count:1} extra time. (Reset: Scoring)",
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-push-pin",
    },
  }),

  // --- V8 Kinetic Charms ---
  defineCharm({
    id: "flywheel_ring",
    name: "Flywheel Ring",
    trigger: "beacon",
    effect: "utility",
    description:
      "Increase max Discard All cap by {count:+1}. On Kinetic Focal Tile triggered: refund {count:1} use of Discard All.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: "i-material-symbols-motion-photos-auto",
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
    trigger: "tempo",
    effect: "base",
    description:
      "Gain {base:+1 Base} per point of speed advantage you have over the enemy (includes enemy slows).",
    rarity: "uncommon",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx) {
      const { playerSpeed, enemySpeed } = getEffectiveSpeeds(ctx.state);
      const adv = Math.max(0, Math.floor(playerSpeed - enemySpeed));
      if (adv > 0) ctx.addBase(adv, "Jetstream Dial");
    },
  }),

  // --- V8 Fortune Charms (3) ---
  defineCharm({
    id: "tariff_stamp",
    name: "Tariff Stamp",
    trigger: "beacon",
    effect: "currency",
    description:
      "Limit: {count:3}: On Fortune Beacon triggered: Gain {coins:$1} per Beacon level. (Reset: Round)",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-receipt-long",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, effLvl, item) {
      if (beaconDef.beaconCategory !== "fortune" || ctx.state.fatigueActive)
        return;
      withPerRoundCap(
        ctx.state,
        `tariff_stamp_${ctx.actorUid ?? item.uid}`,
        3,
        () => {
          addCoins(ctx.state, effLvl, ctx.events, "Tariff Stamp");
        },
        { respectFatigue: true },
      );
    },
  }),
  defineCharm({
    id: "gilded_compass",
    name: "Gilded Compass",
    trigger: "beacon",
    effect: "currency",
    description:
      "On Fortune Focal Tile triggered: bank {count:1} free Shop Reroll (max {count:3} banked).",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-explore",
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
    trigger: "beacon",
    effect: "base",
    description:
      "Whenever a Fortune Beacon grants {coins:$}: permanently gains {base:+2 Base} per {coins:$1} gained.",
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-verified",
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
    trigger: "passive",
    effect: "charge",
    description:
      "Increase Max Charge cap by {count:+2}. At round start, gain {charge:+1 Charge}.",
    rarity: "common",
    cost: 3,
    copyable: false,
    blacklistedForCopy: true,
    chargeCapBonus: 2,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-battery-full",
    },
    onCombatStart(ctx) {
      gainCharge(ctx.state, ctx.config, 1, ctx.events, "Leyden Jar", {
        run: ctx.run,
      });
    },
  }),
  defineCharm({
    id: "arc_relay",
    name: "Arc Relay",
    trigger: "beacon",
    effect: "mult",
    description:
      "Whenever Charge is spent during scoring: permanently gains {mult:+1 Mult} (once per spending event).",
    rarity: "common",
    cost: 4,
    copyable: true,
    usesCharge: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-electric-meter",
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
    trigger: "passive",
    effect: "charge",
    description:
      "Allow overcharging up to {count:2×} your Max Charge cap; max Charge spent per use remains equal to your base cap.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    allowsOverchargeMult: 2,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-bolt",
    },
  }),
  defineCharm({
    id: "focal_battery",
    name: "Focal Battery",
    trigger: "beacon",
    effect: "charge",
    description:
      "Once: On Focal Tile triggered: {charge:+1 Charge}. (Reset: Scoring)",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-filter-center-focus",
    },
    onFocalTriggered(ctx) {
      if (ctx.state.focalBatteryUsedThisSession) return;
      ctx.state.focalBatteryUsedThisSession = true;
      gainCharge(ctx.state, ctx.config, 1, ctx.events, "Focal Battery", {
        run: ctx.run,
      });
    },
  }),
  defineCharm({
    id: "apothecarys_cauldron",
    name: "Apothecary's Cauldron",
    trigger: "combat",
    effect: "survival",
    description:
      "Once: On taking HP damage: Add a Tonic Vial to your Trick slots if space is available. (Reset: Round)",
    rarity: "common",
    cost: 4,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-science",
    },
    onPlayerDamaged(ctx) {
      if (ctx.damageTaken <= 0) return;
      const actor = ctx.actorUid ?? ctx.item.uid;
      withPerRoundCap(ctx.state, `apothecarys_cauldron_${actor}`, 1, () => {
        if (ctx.state.tricks.length < ctx.config.trickCap) {
          ctx.state.tricks.push({
            uid: `trick_cauldron_${actor}_${ctx.state.round}_${ctx.state.turn}`,
            defId: "tonic_vial",
            paidCost: 3,
            runtime: {},
          });
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Apothecary's Cauldron",
            label: "+Tonic Vial",
            tone: "hp",
          });
        }
      });
    },
  }),
  defineCharm({
    id: "bloodstone_ring",
    name: "Bloodstone Ring",
    trigger: "fork",
    effect: "survival",
    description: "Once: On Fork: Recover {hp:+2 HP}. (Reset: Round)",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-favorite",
    },
    onScoringSession(ctx, item) {
      if (ctx.lineCount <= 1 || ctx.state.fatigueActive) return;
      withPerRoundCap(
        ctx.state,
        `bloodstone_ring_${ctx.actorUid ?? item.uid}`,
        1,
        () => {
          ctx.healPlayer(2, "Bloodstone Ring");
        },
        { respectFatigue: true },
      );
    },
  }),
  defineCharm({
    id: "static_ward",
    name: "Static Ward",
    trigger: "beacon",
    effect: "survival",
    description:
      "Once: On reaching Full Charge: Gain {count:2} Aegis. (Reset: Round)",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-shield-with-heart",
    },
    onFullChargeReached(ctx) {
      withPerRoundCap(ctx.state, `static_ward_${ctx.item.uid}`, 1, () => {
        addAegis(ctx.state, ctx.config, 2, ctx.events, "Static Ward");
      });
    },
  }),
  defineCharm({
    id: "static_coin",
    name: "Static Coin",
    trigger: "passive",
    effect: "currency",
    description:
      "On round end: Gain {coins:+$1} for every {count:1} unspent Charge remaining.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-monetization-on",
    },
  }),
  defineCharm({
    id: "tempo_spur",
    name: "Tempo Spur",
    trigger: "tempo",
    effect: "charge",
    description:
      "Once: When you take {count:2+} consecutive turns, gain {charge:+1 Charge}. (Reset: Scoring)",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-bolt",
    },
    onConsecutivePlayerTurns(ctx, item) {
      withPerRoundCap(
        ctx.state,
        `tempo_spur_${item.uid}_s${ctx.state.scoringSessions}`,
        1,
        () => {
          gainCharge(ctx.state, ctx.config, 1, ctx.events, "Tempo Spur", {
            run: ctx.run,
          });
        },
      );
    },
  }),
  defineCharm({
    id: "overclock_relay",
    name: "Overclock Relay",
    trigger: "passive",
    effect: "action",
    description:
      "Increase Player speed by {count:+6} for each Charge currently held.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-speed",
    },
    getSpeedModifiers(state) {
      return state.charge > 0 ? { playerSpeed: state.charge * 6 } : {};
    },
  }),
  defineCharm({
    id: "volatile_fuse",
    name: "Volatile Fuse",
    trigger: "enhancement",
    effect: "charge",
    description:
      "Limit: {count:2}: On Volatile piece scored: Spend {count:2} Charge to create an exact copy in your Tray (if space is available). (Reset: Round)",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-content-copy",
    },
    onVolatileScoredClear(ctx, item) {
      if (ctx.state.charge < 2) return;
      if (
        ctx.state.volatileTray.length >=
        getVolatileTrayCap(ctx.state, ctx.config)
      ) {
        return;
      }
      withPerRoundCap(
        ctx.state,
        `volatile_fuse_${ctx.actorUid ?? item.uid}`,
        2,
        () => {
          const spent = spendCharge(
            ctx.run,
            ctx.state,
            ctx.config,
            2,
            ctx.events,
            "Volatile Fuse",
            { duringScoring: true, cell: ctx.cell },
          );
          if (spent < 2) return;
          const copy = {
            ...ctx.piece,
            uid: createUid(ctx.run, "vpiece"),
            obsidianSurviveUsed: false,
            runtime: { ...(ctx.piece.runtime ?? {}) },
          };
          addVolatileToTray(
            ctx.state,
            copy,
            ctx.events,
            ctx.config,
            "Volatile Fuse",
          );
        },
      );
    },
  }),
  defineCharm({
    id: "arc_welder",
    name: "Arc Welder",
    trigger: "enhancement",
    effect: "base",
    description: "On piece scored: {base:+3 Base} per Charge currently held.",
    rarity: "common",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-electric-bolt",
    },
    onScorePiece(ctx) {
      if (ctx.state.charge > 0) {
        ctx.addBase(ctx.state.charge * 3, "Arc Welder");
      }
    },
  }),
  defineCharm({
    id: "spark_plug",
    name: "Spark Plug",
    trigger: "place",
    effect: "charge",
    description:
      "On Copper piece played: {charge:+1 Charge}. If already at Full Charge, Advance action {count:15%} instead.",
    rarity: "common",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-cable",
    },
    onPiecePlaced(ctx) {
      if (!getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["copper"])) {
        return;
      }
      if (isFullCharge(ctx.state, ctx.config)) {
        advancePlayerGauge(
          ctx.state,
          15,
          ctx.config,
          ctx.events,
          "Spark Plug",
          { cell: ctx.cell, run: ctx.run },
        );
      } else {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, "Spark Plug", {
          cell: ctx.cell,
          run: ctx.run,
        });
      }
    },
  }),
  defineCharm({
    id: "fuse_box",
    name: "Fuse Box",
    trigger: "combat",
    effect: "base",
    description:
      "On Discard All: Spend up to {count:2} Charge; permanently gain {base:+6 Base} per Charge spent (doubled if a Copper piece was discarded).",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    usesCharge: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-electrical-services",
      badgeColorClass: "text-sky-400",
    },
    onDiscardAll(ctx, item) {
      if (ctx.state.fatigueActive || ctx.state.charge <= 0) return;
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        Math.min(2, ctx.state.charge),
        ctx.events,
        "Fuse Box",
        { duringScoring: false },
      );
      if (spent <= 0) return;
      const hasCopper = ctx.discardedPieces.some((p) =>
        getMaterialMatches(p, ["copper"]),
      );
      const gain = spent * (hasCopper ? 12 : 6);
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + gain;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Fuse Box",
        label: `Grew +${gain} Base`,
        value: gain,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Fuse Box");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "magnetic_rail",
    name: "Magnetic Rail",
    trigger: "beacon",
    effect: "utility",
    description:
      "Once: On reaching Full Charge, destroy {count:1} random Enemy piece on the board. (Reset: 2 Scorings)",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    initRuntime: () => ({ cooldownScorings: 0 }),
    visual: {
      icon: "i-material-symbols-radar",
    },
    onCombatStart(_ctx, item) {
      item.runtime.cooldownScorings = 0;
    },
    onFullChargeReached(ctx) {
      if (Number(ctx.item.runtime.cooldownScorings ?? 0) > 0) return;
      const enemyCells: CellIndex[] = [];
      for (let i = 0; i < 9; i++) {
        if (ctx.state.grid[i]?.owner === "enemy") {
          enemyCells.push(i as CellIndex);
        }
      }
      if (enemyCells.length === 0) return;
      const victim = ctx.run
        ? (pickRandom(enemyCells, ctx.run.rngState) ?? enemyCells[0]!)
        : enemyCells[0]!;
      const ep = ctx.state.grid[victim];
      if (!ep) return;
      ctx.state.grid[victim] = null;
      ctx.events.push({
        type: "ENEMY_PIECE_DESTROYED",
        cell: victim,
        pieceUid: ep.uid,
        source: "Magnetic Rail",
      });
      ctx.events.push({
        type: "PIECE_CLEARED",
        cell: victim,
        pieceUid: ep.uid,
        reason: "score",
      });
      if (ctx.run) {
        notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events);
      }
      ctx.item.runtime.cooldownScorings = 2;
    },
    onScoringSession(_ctx, item) {
      const cd = Number(item.runtime.cooldownScorings ?? 0);
      if (cd > 0) item.runtime.cooldownScorings = Math.max(0, cd - 1);
    },
  }),
  defineCharm({
    id: "inductor_coil",
    name: "Inductor Coil",
    trigger: "beacon",
    effect: "currency",
    description:
      "Limit: {count:4}: Whenever Charge is spent, gain {coins:+$1} per {count:2} Charge spent. (Reset: Round)",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-toll",
    },
    onChargeSpent(ctx, amount, _duringScoring, item) {
      const payout = Math.floor(amount / 2);
      if (payout <= 0) return;
      withPerRoundCap(
        ctx.state,
        `inductor_coil_${item.uid}`,
        4,
        () => {
          addCoins(ctx.state, payout, ctx.events, "Inductor Coil");
        },
        { respectFatigue: true },
      );
    },
  }),
  defineCharm({
    id: "grounding_rod",
    name: "Grounding Rod",
    trigger: "combat",
    effect: "survival",
    description:
      "Limit: {count:2}: Before taking HP damage, spend {count:2} Charge to negate {hp:1} damage. (Reset: Round)",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-shield",
    },
  }),
  defineCharm({
    id: "bounty_tag",
    name: "Bounty Tag",
    trigger: "combat",
    effect: "currency",
    description:
      "Whenever an Enemy piece is destroyed without scoring, gain {coins:+$1}.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-paid",
    },
    onEnemyRemovedUnscored(ctx) {
      addCoins(ctx.state, 1, ctx.events, "Bounty Tag");
    },
  }),
  defineCharm({
    id: "recycle_bin",
    name: "Recycle Bin",
    trigger: "currency",
    effect: "utility",
    description:
      "Limit: {count:2}: On selling a Volatile or Trick: Gain {coins:$0} and receive {count:1} random item of the same kind instead. (Reset: Round)",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: 0 }),
    visual: {
      icon: "i-material-symbols-recycling",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = 0;
    },
  }),
  defineCharm({
    id: "gilded_chisel",
    name: "Gilded Chisel",
    trigger: "enhancement",
    effect: "currency",
    description: "On Engraved Gold piece scored: Gain an extra {coins:+$1}.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-build",
    },
    onScorePiece(ctx) {
      if (
        ctx.piece.engraving &&
        getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["gold"])
      ) {
        addCoins(ctx.state, 1, ctx.events, "Gilded Chisel");
      }
    },
  }),
  defineCharm({
    id: "reserve_weight",
    name: "Reserve Weight",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{mult:+×0.25 Mult} for each unique Material or Engraving held in your Hand.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-inventory-2",
    },
    onScoreLine(ctx) {
      const unique = new Set<string>();
      for (const p of ctx.state.hand) {
        if (!p) continue;
        const mat = getEffectiveMaterial(p);
        if (mat) unique.add(`m:${mat}`);
        if (p.engraving) unique.add(`e:${p.engraving}`);
      }
      if (unique.size > 0) {
        ctx.mulMult(
          Number((1 + unique.size * 0.25).toFixed(2)),
          "Reserve Weight",
        );
      }
    },
  }),
  defineCharm({
    id: "plain_canvas",
    name: "Plain Canvas",
    trigger: "enhancement",
    effect: "action",
    description:
      "On Plain X scored: Increase Player speed by {count:+3} for the rest of the round.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
    },
    onScorePiece(ctx) {
      if (isPlainPiece(ctx.piece)) {
        ctx.state.playerBonusSpeedThisRound += 3;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Plain Canvas",
          label: "+3 Speed",
          cell: ctx.cell,
          value: 3,
          tone: "count",
        });
      }
    },
  }),
  defineCharm({
    id: "catalyst_core",
    name: "Catalyst Core",
    trigger: "beacon",
    effect: "mult",
    description:
      "On Focal Tile triggered: Permanently gain {mult:×0.25 Mult}. Resets on triggering {count:0} Focal Tiles in a round.",
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-filter-center-focus",
      badgeColorClass: "text-rose-400",
    },
    onFocalTriggered(ctx, _focal, item) {
      if (!ctx.state.fatigueActive && !ctx.isPrismCopy) {
        const cur =
          typeof item.runtime.bonusMultX === "number"
            ? item.runtime.bonusMultX
            : 0;
        const next = Number((cur + 0.25).toFixed(2));
        item.runtime.bonusMultX = next;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Catalyst Core",
          label: `Grew +0.25× (×${formatMult(1 + next)})`,
          tone: "mult",
        });
      }
    },
    onScoreLine(ctx, item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (mx > 0) ctx.mulMult(Number((1 + mx).toFixed(2)), "Catalyst Core");
    },
    onRoundEnd(ctx) {
      const mx =
        typeof ctx.item.runtime.bonusMultX === "number"
          ? ctx.item.runtime.bonusMultX
          : 0;
      if ((ctx.run.combat?.focalTriggersThisRound ?? 0) === 0 && mx > 0) {
        ctx.item.runtime.bonusMultX = 0;
        ctx.messages.push(
          "Catalyst Core reset to ×1.0 Mult (0 Focal triggers).",
        );
      }
    },
    getLiveBadge(item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return `×${formatMult(1 + mx)}`;
    },
  }),
  defineCharm({
    id: "keystone",
    name: "Keystone",
    trigger: "line",
    effect: "base",
    description:
      "On piece scored: {base:+10 Base} for each orthogonally adjacent piece on the board.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-grid-view",
    },
    onScorePiece(ctx) {
      const count = getOrthogonalNeighbors(ctx.cell).filter(
        (c) => ctx.state.grid[c] !== null,
      ).length;
      if (count > 0) ctx.addBase(count * 10, "Keystone");
    },
  }),
  defineCharm({
    id: "counterweight",
    name: "Counterweight",
    trigger: "combat",
    effect: "base",
    description:
      "On piece scored: {base:+8 Base} for every Enemy piece currently on the board.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-balance",
    },
    onScorePiece(ctx) {
      const count = ctx.state.grid.filter((p) => p?.owner === "enemy").length;
      if (count > 0) ctx.addBase(count * 8, "Counterweight");
    },
  }),
  defineCharm({
    id: "drafting_compass",
    name: "Drafting Compass",
    trigger: "enhancement",
    effect: "base",
    description:
      "Retriggers the Wandering Engraving growth step {count:1} extra time.",
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-explore",
    },
  }),
  defineCharm({
    id: "tally_chalk",
    name: "Tally Chalk",
    trigger: "combat",
    effect: "base",
    description:
      "Permanently gains {base:+3 Base} for every piece discarded via Discard All.",
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-edit",
      badgeColorClass: "text-sky-400",
    },
    onDiscardAll(ctx, item) {
      if (!ctx.state.fatigueActive && ctx.discardedPieces.length > 0) {
        const gain = ctx.discardedPieces.length * 3;
        const cur =
          typeof item.runtime.bonusBase === "number"
            ? item.runtime.bonusBase
            : 0;
        item.runtime.bonusBase = cur + gain;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Tally Chalk",
          label: `Grew +${gain} Base`,
          value: gain,
          tone: "base",
        });
      }
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Tally Chalk");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return `+${b}`;
    },
  }),
  defineCharm({
    id: "alchemists_flask",
    name: "Alchemist's Flask",
    trigger: "combat",
    effect: "utility",
    description:
      "On Enemy line scored: Add {count:1} random Volatile piece to your Tray.",
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-science",
    },
    onEnemyLineScored(ctx) {
      const piece = createVolatilePiece(ctx.run, ctx.config, {
        rngState: ctx.rngState,
      });
      addVolatileToTray(
        ctx.state,
        piece,
        ctx.events,
        ctx.config,
        "Alchemist's Flask",
      );
    },
  }),
  defineCharm({
    id: "ice_cube",
    name: "Ice Cube",
    trigger: "line",
    effect: "base",
    description:
      "{base:+60 Base} on every scored line. Loses {base:-10 Base} at the end of each round (melts at {base:0}).",
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ remainingBase: 60 }),
    visual: {
      icon: "i-material-symbols-ac-unit",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx, item) {
      const rem =
        typeof item.runtime.remainingBase === "number"
          ? item.runtime.remainingBase
          : 0;
      if (rem > 0) ctx.addBase(rem, "Ice Cube");
    },
    onRoundEnd(ctx) {
      const cur =
        typeof ctx.item.runtime.remainingBase === "number"
          ? ctx.item.runtime.remainingBase
          : 0;
      const next = cur - 10;
      ctx.item.runtime.remainingBase = Math.max(0, next);
      if (next <= 0) {
        const idx = ctx.run.charms.findIndex((c) => c.uid === ctx.item.uid);
        if (idx >= 0) ctx.run.charms.splice(idx, 1);
        ctx.messages.push("Ice Cube melted!");
      }
    },
    getLiveBadge(item) {
      const rem =
        typeof item.runtime.remainingBase === "number"
          ? item.runtime.remainingBase
          : 0;
      return `+${rem}`;
    },
  }),
  defineCharm({
    id: "wax_candle",
    name: "Wax Candle",
    trigger: "combat",
    effect: "charge",
    description:
      "Start each round with {charge:+4 Charge}. Loses {charge:-1} starting Charge whenever you take HP damage (burns out at {charge:0}).",
    rarity: "common",
    cost: 3,
    copyable: true,
    usesCharge: true,
    initRuntime: () => ({ remainingCharge: 4 }),
    visual: {
      icon: "i-material-symbols-local-fire-department",
      badgeColorClass: "text-purple-400",
    },
    onCombatStart(ctx, item) {
      const rem =
        typeof item.runtime.remainingCharge === "number"
          ? item.runtime.remainingCharge
          : 0;
      if (rem > 0) {
        gainCharge(ctx.state, ctx.config, rem, ctx.events, "Wax Candle", {
          run: ctx.run,
        });
      }
    },
    onPlayerDamaged(ctx) {
      if (ctx.damageTaken > 0 && !ctx.isPrismCopy) {
        const cur =
          typeof ctx.item.runtime.remainingCharge === "number"
            ? ctx.item.runtime.remainingCharge
            : 0;
        const next = cur - 1;
        ctx.item.runtime.remainingCharge = Math.max(0, next);
        if (next <= 0) {
          const idx = ctx.state.charms.findIndex((c) => c.uid === ctx.item.uid);
          if (idx >= 0) ctx.state.charms.splice(idx, 1);
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Wax Candle",
            label: "Wax Candle burned out!",
            tone: "dmg",
          });
        }
      }
    },
    getLiveBadge(item) {
      const rem =
        typeof item.runtime.remainingCharge === "number"
          ? item.runtime.remainingCharge
          : 0;
      return `+${rem}`;
    },
  }),
  defineCharm({
    id: "paper_lantern",
    name: "Paper Lantern",
    trigger: "line",
    effect: "mult",
    description:
      "{mult:×2.0 Mult} on every scored line. {chance:1 / 6} chance to burn up after each scored line.",
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-lightbulb",
    },
    onScoreLine(ctx, item) {
      ctx.mulMult(2, "Paper Lantern");
      if (
        !ctx.isPrismCopy &&
        rollChance(1, 6, ctx.state, ctx.rngState, {
          isHazard: true,
          rabbitsFootMode: "prevent_hazard",
        })
      ) {
        const idx = ctx.state.charms.findIndex((c) => c.uid === item.uid);
        if (idx >= 0) ctx.state.charms.splice(idx, 1);
        ctx.state.paperLanternBurnedThisSession = true;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Paper Lantern",
          label: "Paper Lantern burned up!",
          tone: "dmg",
        });
      }
    },
  }),
  defineCharm({
    id: "quicksilver_vial",
    name: "Quicksilver Vial",
    trigger: "enhancement",
    effect: "mult",
    description:
      "Once: On Glass piece scored: {chance:1 / 2} chance for extra {mult:×2.0 Mult}, forcing the Glass to shatter. (Reset: Scoring)",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-science",
    },
    onScorePiece(ctx, item) {
      if (!getMaterialMatches(ctx.piece, ["glass"])) return;
      withPerRoundCap(
        ctx.state,
        `quicksilver_${ctx.actorUid ?? item.uid}_s${ctx.state.scoringSessions}`,
        1,
        () => {
          if (
            rollChance(1, 2, ctx.state, ctx.rngState, {
              hasGuidingStar: ctx.hasGuidingStar,
              guidingStarRolls: ctx.guidingStarRolls,
              rabbitsFootMode: "positive_reroll",
            })
          ) {
            ctx.mulMult(2, "Quicksilver Vial");
            ctx.piece.runtime = {
              ...(ctx.piece.runtime ?? {}),
              forceShatterByQuicksilver: true,
            };
          }
        },
      );
    },
  }),
  defineCharm({
    id: "amber_matrix",
    name: "Amber Matrix",
    trigger: "enhancement",
    effect: "base",
    description:
      "On Amber piece scored: {base:+10 Base} for every Amber piece on the board.",
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-spa",
    },
    onScorePiece(ctx) {
      if (!getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["amber"])) {
        return;
      }
      let count = 0;
      for (let i = 0; i < ctx.state.grid.length; i++) {
        const p = ctx.state.grid[i];
        if (
          p &&
          p.owner === "player" &&
          getMaterialMatchesAt(ctx.state, i as CellIndex, p, ["amber"])
        ) {
          count += 1;
        }
      }
      if (count > 0) ctx.addBase(count * 10, "Amber Matrix");
    },
  }),
  defineCharm({
    id: "echo_chamber",
    name: "Echo Chamber",
    trigger: "place",
    effect: "retrigger",
    description:
      "On piece scored: Randomly trigger its Material, Engraving, or the Tile beneath it {count:1} extra time (cannot trigger other retriggers).",
    rarity: "rare",
    cost: 9,
    copyable: true,
    visual: {
      icon: "i-material-symbols-waves",
    },
  }),
  defineCharm({
    id: "bent_prism",
    name: "Bent Prism",
    trigger: "passive",
    effect: "utility",
    description:
      "Lines can bend {count:90°} through the Center cell (can Fork with standard lines).",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    enablesBentPrism: true,
    visual: {
      icon: "i-material-symbols-turn-right",
    },
  }),
  defineCharm({
    id: "double_agent",
    name: "Double Agent",
    trigger: "passive",
    effect: "utility",
    description:
      "An Enemy piece on an Edge cell counts as a piece with {base:-15 Base} for completing lines (cannot trigger Beacons or Tiles).",
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    enablesDoubleAgent: true,
    visual: {
      icon: "i-material-symbols-domino-mask",
    },
  }),
  defineCharm({
    id: "scrap_compactor",
    name: "Scrap Compactor",
    trigger: "passive",
    effect: "mult",
    description:
      "On leaving Shop: If your Bag has {count:12+} pieces, destroy {count:1} piece (prioritizing Material with no Engraving). Permanently gain {mult:×0.25 Mult}.",
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-compress",
      badgeColorClass: "text-rose-400",
    },
    onShopExit(ctx) {
      if (ctx.run.permanentBag.length < 12) return;
      const matOnly = ctx.run.permanentBag.filter(
        (p) => p.material && !p.engraving,
      );
      const noEngraving = ctx.run.permanentBag.filter((p) => !p.engraving);
      const pool =
        matOnly.length > 0
          ? matOnly
          : noEngraving.length > 0
            ? noEngraving
            : ctx.run.permanentBag;
      const target = pickRandom(pool, ctx.rngState);
      if (!target) return;
      const idx = ctx.run.permanentBag.findIndex((p) => p.uid === target.uid);
      if (idx >= 0) ctx.run.permanentBag.splice(idx, 1);
      const cur =
        typeof ctx.item.runtime.bonusMultX === "number"
          ? ctx.item.runtime.bonusMultX
          : 0;
      ctx.item.runtime.bonusMultX = Number((cur + 0.25).toFixed(2));
    },
    onScoreLine(ctx, item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (mx > 0) ctx.mulMult(Number((1 + mx).toFixed(2)), "Scrap Compactor");
    },
    getLiveBadge(item) {
      const mx =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      return `×${formatMult(1 + mx)}`;
    },
  }),
  // Mythic (6)
  defineCharm({
    id: "gleichgewicht",
    name: "Gleichgewicht",
    trigger: "passive",
    effect: "mult",
    description: "Balance {base:Base} and {mult:Mult} when scoring.",
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-balance",
    },
  }),
  defineCharm({
    id: "trifurca",
    name: "Trifurca",
    trigger: "fork",
    effect: "mult",
    description:
      "On scoring: Treat every line as {count:+3} Forks. Base Fork bonus increases from {mult:×0.5} to {mult:×0.75} per line.",
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-alt-route",
    },
  }),
  defineCharm({
    id: "perpetuum",
    name: "Perpetuum",
    trigger: "passive",
    effect: "charge",
    description:
      "Whenever you spend Charge, immediately regain the same amount of Charge.",
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-all-inclusive",
    },
    onChargeSpent(ctx, amountSpent) {
      if (amountSpent <= 0) return;
      gainCharge(ctx.state, ctx.config, amountSpent, ctx.events, "Perpetuum", {
        run: ctx.run,
      });
    },
  }),
  defineCharm({
    id: "ossuary",
    name: "Ossuary",
    trigger: "combat",
    effect: "mult",
    description:
      "Permanently gains {mult:×0.1 Mult} for every {count:6} Player pieces removed from the board (clears, destruction, Vanishing, or Wipes; excludes Rewinding & Enemy O's).",
    rarity: "mythic",
    cost: 15,
    copyable: true,
    initRuntime: () => ({ piecesRemoved: 0, bonusMultX: 1 }),
    visual: {
      icon: "i-material-symbols-skull",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item) {
      const mx = Number(item.runtime.bonusMultX ?? 1);
      if (mx > 1) ctx.mulMult(mx, "Ossuary");
    },
    getLiveBadge(item) {
      const mx = Number(item.runtime.bonusMultX ?? 1);
      return `×${formatMult(mx)}`;
    },
  }),
  defineCharm({
    id: "tachyon",
    name: "Tachyon",
    trigger: "tempo",
    effect: "action",
    description:
      "Doubles Advance action efficiency ({count:+100%}). Increases max instant turns from Advance action from {count:1} to {count:2}. Start each round with {count:+1} additional turn.",
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-bolt",
    },
    onCombatStart(ctx) {
      ctx.state.queuedPlayerTurns += 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Tachyon",
        label: "+1 Turn",
        value: 1,
        tone: "count",
      });
    },
  }),
  defineCharm({
    id: "astrolabe",
    name: "Astrolabe",
    trigger: "beacon",
    effect: "utility",
    description:
      "All mounted Beacons act as {count:+1} Level (stacks with Crowning, up to each Beacon's max level).",
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-explore",
    },
  }),
];
