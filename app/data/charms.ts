import { advancePlayerGauge, getEffectiveSpeeds } from "../engine/actionGauge";
import {
  NON_VOLTAIC_BEACON_CATEGORIES,
  addAegis,
  addBeaconUpgradeStep,
  addCoins,
  addVolatileToTray,
  applyEngravingToPiece,
  areTilesDisabledByShroud,
  countPermanentBagPieces,
  countPermanentMaterial,
  createUid,
  createVolatilePiece,
  getBeaconMaxUpgradeLevel,
  getCombinedOwnedSellValue,
  getDiscardCap,
  getEffectiveBeaconLevel,
  getEffectiveMaterial,
  getEffectivePermanentBagSize,
  getMaterialMatches,
  getMaterialMatchesAt,
  getOrthogonalNeighbors,
  getPermanentPlayerPieces,
  getUniqueEngravingsInPermanentBag,
  getVolatileTrayCap,
  growWanderingPiece,
  hasActiveCharm,
  isBeaconMaxed,
  isPlainPiece,
  isTileDisabled,
  notifyEnemyRemovedUnscored,
  withPerRoundCap,
} from "../engine/effects";
import { defineCharm, getBeaconDef } from "../engine/factories";
import { pickRandom, rollChance } from "../engine/rng";
import { formatLineIdLabel, getEffectiveFormationsForLine } from "./formations";
import {
  CORNER_CELLS,
  EDGE_CELLS,
  LINE_ORDER,
  VOLATILE_IDS,
  formatMult,
  type CellIndex,
  type EngravingId,
} from "../engine/types";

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

// TODO: Confirm provisional Charm prices, rarities, and Material Symbols icons.
export const CHARMS = [
  defineCharm({
    id: "wooden_cross",
    name: "Wooden Cross",
    trigger: "enhancement",
    effect: "base",
    description:
      "{base:+10 base} for every {plain_piece:plain} piece in your bag.",
    keywords: ["plain"],
    tags: ["bag", "base", "charm", "common", "enhancement", "plain"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-add",
      charmShape: "cross",
      hideIcon: true,
      bgClass: "bg-np-kyara",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
    onScoreLine(ctx) {
      const plainCount = getPermanentPlayerPieces(ctx.run, ctx.state).filter(
        (p) => !p.material && !p.engraving,
      ).length;
      if (plainCount > 0) ctx.addBase(10 * plainCount, "Wooden Cross");
    },
  }),
  defineCharm({
    id: "gravity_core",
    name: "Gravity Core",
    trigger: "line",
    effect: "mult",
    description: "{mult:+6 mult} if the scored line passes through center.",
    keywords: [],
    tags: ["center", "charm", "common", "line", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-radio-button-checked",
      charmShape: "quatrefoil",
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.includes(4)) {
        ctx.addMult(6, "Gravity Core");
      }
    },
  }),
  defineCharm({
    id: "minimalist_seal",
    name: "Minimalist Seal",
    trigger: "line",
    effect: "mult",
    description:
      "{mult:×3.0 mult}; {mult:-0.5×} per tile installed (min {mult:×1.0}).",
    keywords: [],
    tags: ["charm", "line", "mult", "tile", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-check-box-outline-blank",
      charmShape: "seal",
    },
    onScoreLine(ctx) {
      const tileCount = ctx.state.tiles.filter((t) => t !== null).length;
      const mult = Math.max(1, Number((3 - 0.5 * tileCount).toFixed(2)));
      if (mult > 1) {
        ctx.mulMult(mult, "Minimalist Seal");
      }
    },
  }),
  defineCharm({
    id: "hardened_shell",
    name: "Hardened Shell",
    trigger: "passive",
    effect: "survival",
    description:
      "{trigger:Round start:} {shield:+1 shield}. Incoming hits are capped at {dmg:2} damage (before {shield:shield}).",
    keywords: ["shield"],
    tags: ["charm", "common", "passive", "shield", "survival"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    damageCap: 2,
    visual: {
      icon: "i-material-symbols-shield",
      charmShape: "crest",
    },
    onCombatStart(ctx) {
      addAegis(ctx.state, ctx.config, 1, ctx.events, "Hardened Shell");
    },
  }),
  defineCharm({
    id: "aegis_generator",
    name: "Shield Generator",
    trigger: "line",
    effect: "survival",
    description:
      "{trigger:Round start:} {shield:+1 shield}. {trigger:Every} {count:2} {trigger:lines scored:} {shield:+1 shield}.",
    keywords: ["shield"],
    tags: ["charm", "common", "line", "shield", "survival"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ linesCount: 0 }),
    visual: {
      icon: "i-material-symbols-verified-user",
      charmShape: "crest",
    },
    onCombatStart(ctx, item) {
      item.runtime.linesCount = 0;
      addAegis(ctx.state, ctx.config, 1, ctx.events, "Shield Generator");
    },
    onScoreLine(ctx, item) {
      const next =
        (typeof item.runtime.linesCount === "number"
          ? item.runtime.linesCount
          : 0) + 1;
      if (next >= 2) {
        item.runtime.linesCount = 0;
        ctx.gainAegis(1, "Shield Generator");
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
      "{trigger:On} {wipe:wipe}{trigger::} permanently {mult:+0.25× mult}.",
    keywords: ["wipe"],
    tags: ["charm", "combat", "growth", "mult", "rare", "wipe", "xmult"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-local-fire-department",
      charmShape: "quatrefoil",
    },
    onBoardWipe(ctx, item) {
      if (ctx.isPrismCopy) return;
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
    description: "Doubles all {chance:probability numerators}.",
    keywords: [],
    tags: [
      "chance",
      "charm",
      "glass",
      "passive",
      "probability",
      "uncommon",
      "utility",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    allowDuplicates: true,
    visual: {
      icon: "i-material-symbols-casino",
      charmShape: "die_cube",
    },
  }),
  defineCharm({
    id: "brass_metronome",
    name: "Brass Metronome",
    trigger: "line",
    effect: "retrigger",
    description: "First  scoring piece {retrigger:retriggers} {count:+1} time.",
    keywords: ["retrigger"],
    tags: ["charm", "line", "rare", "retrigger"],
    rarity: "rare",
    cost: 9,
    copyable: true,
    visual: {
      icon: "i-material-symbols-av-timer",
      charmShape: "weight",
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
    description: "Copies the {charm:charm} directly to its right.",
    keywords: ["charm"],
    tags: ["charm", "copy", "passive", "rare", "retrigger"],
    rarity: "rare",
    cost: 10,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-content-copy",
      iconColorClass: "text-np-sora",
      charmShape: "gem",
    },
  }),
  defineCharm({
    id: "volatile_foundry",
    name: "Alchemical Vat",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:Per} {volatile:volatile} {trigger:piece scored:} permanently {mult:+0.05× mult}.",
    keywords: ["volatile"],
    tags: [
      "charm",
      "enhancement",
      "growth",
      "mult",
      "uncommon",
      "volatile",
      "xmult",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-precision-manufacturing",
    },
    onScoringSession(ctx, item) {
      if (ctx.isPrismCopy) return;
      let volatileCount = 0;
      for (const cell of ctx.scoredCells) {
        const p = ctx.state.grid[cell];
        if (p && p.owner === "player" && p.isVolatile) {
          volatileCount += 1;
        }
      }
      if (volatileCount > 0) {
        const cur =
          typeof item.runtime.bonusMultX === "number"
            ? item.runtime.bonusMultX
            : 0;
        const delta = Number((0.05 * volatileCount).toFixed(2));
        item.runtime.bonusMultX = Number((cur + delta).toFixed(2));
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Alchemical Vat",
          label: `+${delta}× (${Number((1 + item.runtime.bonusMultX).toFixed(2))}×)`,
          tone: "mult",
        });
      }
    },
    onScoreLine(ctx, item) {
      const bonus =
        typeof item.runtime.bonusMultX === "number"
          ? item.runtime.bonusMultX
          : 0;
      if (bonus > 0)
        ctx.mulMult(Number((1 + bonus).toFixed(2)), "Alchemical Vat");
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
      "{count:+3} {volatile:volatile} tray cap. {volatile:Volatiles} give {base:+15 base} when scored.",
    keywords: ["volatile"],
    tags: ["base", "charm", "common", "enhancement", "tray", "volatile"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    trayCapBonus: 3,
    visual: {
      icon: "i-material-symbols-inventory-2",
      charmShape: "pouch",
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
      "{trigger:If your first piece of the round is a permanent piece in top-left:} mark it {vanishing:vanishing} and gain {mult:×2.5 mult} this round.",
    keywords: ["vanishing"],
    tags: [
      "charm",
      "corner",
      "mult",
      "place",
      "uncommon",
      "vanishing",
      "xmult",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false, activeThisRound: false }),
    visual: {
      icon: "i-material-symbols-whatshot",
      charmShape: "quatrefoil",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
      item.runtime.activeThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (
        ctx.state.playerPiecesPlacedThisRound !== 1 ||
        ctx.cell !== 0 ||
        ctx.piece.isVolatile ||
        ctx.piece.isAnchor ||
        item.runtime.usedThisRound
      )
        return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVanishing) return;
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
    effect: "mult",
    description:
      "Lines can wrap around diagonally. {trigger:On wrap-around} {diagonal:diagonal} {trigger:scored:} {mult:×2 mult}.",
    keywords: ["diagonal"],
    tags: ["charm", "diagonal", "mult", "passive", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    enablesTorus: true,
    visual: {
      icon: "i-material-symbols-all-inclusive",
      charmShape: "quatrefoil",
    },
    onScoreLine(ctx) {
      if (ctx.line.isTorus) {
        ctx.mulMult(2, "Torus Lens");
      }
    },
  }),
  defineCharm({
    id: "pocket_watch",
    name: "Pocket Watch",
    trigger: "line",
    effect: "action",
    description:
      "{trigger:On} {diagonal:diagonal} {formation:formation} {trigger:scored:} {advance:advance} {count:50%}.",
    keywords: ["advance", "diagonal"],
    tags: ["action", "advance", "charm", "common", "diagonal", "line"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-schedule",
      charmShape: "dial",
    },
    onScoreLine(ctx) {
      const formations = getEffectiveFormationsForLine(
        ctx.line,
        false,
        hasActiveCharm(ctx.state, "rotunda"),
      );
      if (!formations.includes("diagonal")) return;
      advancePlayerGauge(
        ctx.state,
        50,
        ctx.config,
        ctx.events,
        "Pocket Watch",
        { fromLineScore: true, run: ctx.run },
      );
    },
  }),
  defineCharm({
    id: "broken_hourglass",
    name: "Broken Hourglass",
    trigger: "line",
    effect: "action",
    description:
      "{dmg:-10%} final player speed; {mult:+1 mult} per speed reduced.",
    keywords: [],
    tags: ["action", "charm", "common", "line", "mult", "speed"],
    rarity: "common",
    cost: 4,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-double-arrow",
      charmShape: "hourglass",
    },
    onScoreLine(ctx) {
      const { brokenHourglassSpeedReduced } = getEffectiveSpeeds(ctx.state);
      if (brokenHourglassSpeedReduced > 0) {
        ctx.addMult(brokenHourglassSpeedReduced, "Broken Hourglass");
      }
    },
  }),
  defineCharm({
    id: "slipstream_boot",
    name: "Slipstream Boot",
    trigger: "tempo",
    effect: "mult",
    description:
      "{trigger:Acting} {count:2+} {trigger:times in a row:} {mult:×1.5 mult}.",
    keywords: [],
    tags: ["charm", "mult", "speed", "tempo", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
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
    description: "{trigger:On enemy turn:} {base:+10 base} this round.",
    keywords: [],
    tags: ["base", "charm", "combat", "common"],
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-fitness-center",
      charmShape: "weight",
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
      "Interest becomes {coins:$1} per {coins:$3} held (up to interest cap).",
    keywords: [],
    tags: ["charm", "coins", "common", "currency", "interest", "passive"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    interestStepOverride: 3,
    visual: {
      icon: "i-material-symbols-calculate",
      charmShape: "ingot",
    },
  }),
  defineCharm({
    id: "pawn_ticket",
    name: "Pawn Ticket",
    trigger: "currency",
    effect: "base",
    description:
      "{trigger:On selling a} {volatile:volatile} {trigger:or} {trick:trick}{trigger::} permanently {base:+5 base}.",
    keywords: ["volatile", "trick"],
    tags: [
      "base",
      "charm",
      "common",
      "currency",
      "growth",
      "trick",
      "volatile",
    ],
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-receipt-long",
      badgeColorClass: "text-sky-400",
      charmShape: "tag",
    },
    onItemSold({ item, kind, events }) {
      if (kind !== "volatile" && kind !== "trick") return;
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
      "{trigger:After round payouts:} bank {coins:$2} (if held) and increase sell value by $4.",
    keywords: [],
    tags: ["charm", "coins", "currency", "passive", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ bankedCoins: 0 }),
    visual: {
      icon: "i-material-symbols-savings",
      badgeColorClass: "text-amber-400",
      charmShape: "pouch",
    },
    onRoundEnd(ctx) {
      if (ctx.run.coins < 2) return;
      ctx.run.coins -= 2;
      const cur =
        typeof ctx.item.runtime.bankedCoins === "number"
          ? ctx.item.runtime.bankedCoins
          : 0;
      const next = cur + 2;
      ctx.item.runtime.bankedCoins = next;
      ctx.messages.push(
        `Brass Piggybank banked $2 (Total: $${next} · Sell: $${3 + next * 2})`,
      );
    },
    getSellValue(item) {
      const banked =
        typeof item.runtime.bankedCoins === "number"
          ? item.runtime.bankedCoins
          : 0;
      return 3 + banked * 2;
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
      "{trigger:Consecutive single-line scores on the same line:} {mult:+0.25× mult}. Scoring on other lines or {fork:fork} resets the bonus.",
    keywords: ["fork"],
    tags: ["charm", "fork", "line", "mult", "rare", "xmult"],
    rarity: "rare",
    cost: 10,
    copyable: true,
    initRuntime: () => ({ lineId: null, bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-wb-twilight",
      badgeColorClass: "text-rose-400",
      charmShape: "dial",
    },
    onCombatStart(ctx, item) {
      item.runtime.lineId = ctx.state.solarDialLineId;
      item.runtime.bonusMultX = Number(
        (0.25 * ctx.state.solarDialTurns).toFixed(2),
      );
    },
    onScoreLine(ctx) {
      if (
        ctx.state.solarDialLineId === ctx.line.id &&
        ctx.state.solarDialTurns > 0
      ) {
        const factor = Number((1 + 0.25 * ctx.state.solarDialTurns).toFixed(2));
        ctx.mulMult(factor, "Solar Dial");
      }
    },
    getLiveBadge(item) {
      return typeof item.runtime.lineId === "string"
        ? (formatLineIdLabel(item.runtime.lineId) ?? item.runtime.lineId)
        : undefined;
    },
  }),
  defineCharm({
    id: "collectors_tray",
    name: "Collector's Tray",
    trigger: "enhancement",
    effect: "base",
    description:
      "{base:+10 base} per unique {engraving:engraving} in your bag.",
    keywords: ["engraving"],
    tags: ["bag", "base", "charm", "common", "engraving", "enhancement"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-module",
      badgeColorClass: "text-sky-400",
      charmShape: "ingot",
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
      "{trigger:On} {trick:trick} {trigger:played:} permanently {mult:+2 mult}.",
    keywords: ["trick"],
    tags: ["charm", "combat", "common", "growth", "mult", "trick"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-local-dining",
      badgeColorClass: "text-rose-400",
      charmShape: "quatrefoil",
    },
    onTrickPlayed(ctx, item) {
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = cur + 2;
      ctx.events?.push({
        type: "TRIGGER_BADGE",
        source: "Amber Censer",
        label: `Grew +2 Mult`,
        value: 2,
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
    description: "{base:+25 base} per unused {discard:discard} remaining.",
    keywords: ["discard"],
    tags: ["base", "charm", "common", "discard", "line"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-edit",
      charmShape: "tag",
    },
    onScoreLine(ctx) {
      const bonus = Math.max(0, ctx.state.discardsRemaining) * 25;
      if (bonus > 0) ctx.addBase(bonus, "Chalk Slate");
    },
  }),
  defineCharm({
    id: "red_ribbon",
    name: "Red Ribbon",
    trigger: "line",
    effect: "mult",
    description: "{mult:+3 mult} on every scored line.",
    keywords: [],
    tags: ["charm", "common", "line", "mult"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-bookmark",
      charmShape: "banner",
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
    description: "{base:+15 base} per corner cell in the scored line.",
    keywords: [],
    tags: ["base", "charm", "common", "corner", "line"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-free",
      charmShape: "seal",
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
    description:
      "{mult:×1.5 mult} on {horizontal:Horizontal} or {vertical:Vertical} {formation:formations}.",
    keywords: ["horizontal", "vertical"],
    tags: ["charm", "common", "line", "mult", "xmult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-balance",
    },
    onScoreLine(ctx) {
      const formations = getEffectiveFormationsForLine(
        ctx.line,
        false,
        hasActiveCharm(ctx.state, "rotunda"),
      );
      if (
        formations.includes("horizontal") ||
        formations.includes("vertical")
      ) {
        ctx.mulMult(1.5, "Even Scale");
      }
    },
  }),
  // B. Currency & Economy (5)
  defineCharm({
    id: "bullion_bar",
    name: "Bullion Bar",
    trigger: "currency",
    effect: "base",
    description: "{base:+1 base} per {coins:$1} held.",
    keywords: [],
    tags: ["base", "charm", "coins", "common", "currency"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-money-bag",
      charmShape: "ingot",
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
    description: "{mult:+0.1× mult} per {coins:$6} held.",
    keywords: [],
    tags: ["charm", "coins", "currency", "mult", "rare", "xmult"],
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
    description: "{trigger:On shop reroll:} permanently {mult:+1 mult}.",
    keywords: [],
    tags: ["charm", "common", "currency", "growth", "mult", "shop"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-receipt",
      badgeColorClass: "text-rose-400",
      charmShape: "tag",
    },
    onShopReroll(ctx) {
      const cur =
        typeof ctx.item.runtime.bonusMult === "number"
          ? ctx.item.runtime.bonusMult
          : 0;
      ctx.item.runtime.bonusMult = Number((cur + 1).toFixed(2));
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
      "{trigger:On line scored with under} {coins:$10}{trigger::} {coins:+$2}.",
    keywords: [],
    tags: ["charm", "coins", "currency", "uncommon"],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wallet",
      charmShape: "pouch",
    },
    onScoreLine(ctx) {
      if (ctx.state.coins < 10) {
        addCoins(ctx.state, 2, ctx.events, "Coin Purse");
      }
    },
  }),
  defineCharm({
    id: "luxury_monogram",
    name: "Luxury Monogram",
    trigger: "currency",
    effect: "mult",
    description:
      "{trigger:On line scored:} pay {coins:$2} for {mult:×2.0 mult}.",
    keywords: [],
    tags: ["charm", "coins", "currency", "mult", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-workspace-premium",
      charmShape: "seal",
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
    description:
      "{trigger:After first line scored each round:} {count:+20} speed this round.",
    keywords: [],
    tags: ["action", "charm", "passive", "speed", "uncommon"],
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-sprint",
    },
    getSpeedModifiers(state) {
      return state.scoringSessions >= 1 || state.spurredHeelActiveThisRound
        ? { playerSpeed: 20 }
        : {};
    },
  }),
  defineCharm({
    id: "lead_anklet",
    name: "Lead Anklet",
    trigger: "line",
    effect: "mult",
    description:
      "{dmg:-10} player speed. {trigger:On line scored:} {mult:×2 mult}.",
    keywords: [],
    tags: ["charm", "common", "line", "mult", "speed", "xmult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-weight",
      charmShape: "weight",
    },
    getSpeedModifiers() {
      return { playerSpeed: -10 };
    },
    onScoreLine(ctx) {
      ctx.mulMult(2, "Lead Anklet");
    },
  }),
  defineCharm({
    id: "tachometer_dial",
    name: "Tachometer Dial",
    trigger: "tempo",
    effect: "mult",
    description:
      "{trigger:If your speed is at least} {count:2×} {trigger:enemy speed:} {mult:+1 mult} for every speed exceeding {count:2×} enemy speed.",
    keywords: [],
    tags: ["charm", "common", "mult", "speed", "tempo"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-speed",
      charmShape: "dial",
    },
    onScoreLine(ctx) {
      const { playerSpeed, enemySpeed } = getEffectiveSpeeds(ctx.state);
      const excess = Math.floor(playerSpeed - enemySpeed * 2);
      if (excess > 0) ctx.addMult(excess, "Tachometer Dial");
    },
  }),
  defineCharm({
    id: "stopwatch_chain",
    name: "Stopwatch Chain",
    trigger: "tempo",
    effect: "base",
    description: "{trigger:On consecutive turn:} permanently {base:+3 base}.",
    keywords: [],
    tags: ["base", "charm", "growth", "speed", "tempo", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-timer",
      badgeColorClass: "text-sky-400",
      charmShape: "dial",
    },
    onConsecutivePlayerTurns(ctx, item) {
      const gain = 3;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + gain;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Stopwatch Chain",
        label: `Grew +${gain} Base`,
        value: gain,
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
      "{dmg:-10%} enemy speed. {trigger:While enemy is} {stagger:staggered}{trigger::} {base:+20 base} and {mult:+5 mult}.",
    keywords: ["stagger"],
    tags: ["base", "charm", "common", "mult", "speed", "stagger", "tempo"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-grain",
      charmShape: "hourglass",
    },
    onScoreLine(ctx) {
      if ((ctx.state.enemyStaggerRemaining ?? 0) > 0) {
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
    description: "{mult:+1.0×} base {fork:fork} bonus.",
    keywords: ["fork"],
    tags: ["charm", "common", "fork", "mult", "xmult"],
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
      "{trigger:On finishing piece triggering} {fork:fork}{trigger::} {retrigger:retriggers} {count:+1} time each participated line.",
    keywords: ["fork", "retrigger"],
    tags: ["charm", "fork", "retrigger", "uncommon"],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-fork-right",
      charmShape: "tag",
    },
  }),
  defineCharm({
    id: "split_coin",
    name: "Split Coin",
    trigger: "fork",
    effect: "currency",
    description:
      "{trigger:On} {fork:fork}{trigger::} {coins:+$3} (max {count:2}/round).",
    keywords: ["fork"],
    tags: ["charm", "coins", "common", "currency", "fork"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-paid",
      charmShape: "seal",
    },
    onScoringSession(ctx, item) {
      if (ctx.lineCount < 2) return;
      const actor = ctx.actorUid ?? item.uid;
      withPerRoundCap(ctx.state, `split_coin_money_${actor}`, 2, () => {
        addCoins(ctx.state, 3, ctx.events, "Split Coin");
      });
    },
  }),
  defineCharm({
    id: "trident_crest",
    name: "Trident Crest",
    trigger: "fork",
    effect: "mult",
    description:
      "{trigger:On} {fork:fork} {trigger:containing} target line{trigger::} permanently {mult:+0.25× mult}. {trigger:Round clear without scoring it:} {mult:-0.5×} (min {mult:×1.0}). Rotates line.",
    keywords: ["fork"],
    tags: ["charm", "fork", "growth", "mult", "rare", "xmult"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ multBonus: 0, targetLineId: null }),
    visual: {
      icon: "i-material-symbols-merge",
      badgeColorClass: "text-cyan-300",
      charmShape: "crest",
    },
    onCombatStart(ctx, item) {
      if (!ctx.state.tridentCrestLineId) {
        ctx.state.tridentCrestLineId =
          pickRandom(LINE_ORDER, ctx.rngState) ?? "R0";
      }
      ctx.state.tridentCrestScoredThisRound = false;
      item.runtime.targetLineId = ctx.state.tridentCrestLineId;
    },
    onScoreLine(ctx, item) {
      const effective =
        typeof item.runtime.multBonus === "number" ? item.runtime.multBonus : 0;
      if (effective > 0)
        ctx.mulMult(Number((1 + effective).toFixed(2)), "Trident Crest");
    },
    onRoundEnd(ctx) {
      if (!ctx.run.combat?.tridentCrestScoredThisRound) {
        const cur =
          typeof ctx.item.runtime.multBonus === "number"
            ? ctx.item.runtime.multBonus
            : 0;
        if (cur > 0) {
          const next = Math.max(0, Number((cur - 0.5).toFixed(2)));
          ctx.item.runtime.multBonus = next;
          ctx.messages.push(
            `Trident Crest lost 0.5× Mult (now ×${(1 + next).toFixed(2)})`,
          );
        }
      }
    },
    getLiveBadge(item) {
      return typeof item.runtime.targetLineId === "string"
        ? item.runtime.targetLineId
        : undefined;
    },
  }),
  // E. Material Synergies (13)
  defineCharm({
    id: "crystal_goblet",
    name: "Crystal Goblet",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{mult:+1 mult} per {glass:glass} in bag; scored {glass:glass} gives {mult:+4 mult}.",
    keywords: ["glass"],
    tags: ["bag", "charm", "common", "enhancement", "glass", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wine-bar",
      charmShape: "quatrefoil",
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
      "{trigger:On} {glass:glass} {trigger:broken:} permanently {mult:+0.25× mult}.",
    keywords: ["glass", "break"],
    tags: [
      "break",
      "charm",
      "common",
      "enhancement",
      "glass",
      "growth",
      "mult",
      "xmult",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-broken-image",
      badgeColorClass: "text-rose-400",
      charmShape: "quatrefoil",
    },
    onGlassShattered(ctx, item) {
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
    description: "{mult:+3 mult} per {steel:steel} piece in hand when scoring.",
    keywords: ["steel"],
    tags: ["charm", "common", "enhancement", "hand", "mult", "steel"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-view-agenda",
      charmShape: "ingot",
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
    description: "Each scored {steel:steel} piece gives {mult:×1.25 mult}.",
    keywords: ["steel"],
    tags: ["charm", "enhancement", "mult", "steel", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-shield-lock",
      charmShape: "crest",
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
      "{trigger:On} {gold:gold} {trigger:scored:} {base:+10 base} and {coins:+$2} (max {count:2}/round).",
    keywords: ["gold"],
    tags: [
      "base",
      "charm",
      "coins",
      "common",
      "currency",
      "enhancement",
      "gold",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-ring-volume",
      charmShape: "dial",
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
      "{amber:Amber} pieces {retrigger:retrigger} their {engraving:engraving} {count:+1} time.",
    keywords: ["amber", "engraving", "retrigger"],
    tags: [
      "amber",
      "charm",
      "engraving",
      "enhancement",
      "retrigger",
      "uncommon",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    amberEngravingRetriggers: 1,
    visual: {
      icon: "i-material-symbols-spa",
      charmShape: "gem",
    },
  }),
  defineCharm({
    id: "resin_vial",
    name: "Resin Vial",
    trigger: "enhancement",
    effect: "base",
    description:
      "{trigger:Scored line with} {amber:amber} {trigger::} {base:+100 base}.",
    keywords: ["amber"],
    tags: ["amber", "base", "charm", "common", "enhancement"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-labs",
      badgeColorClass: "text-sky-400",
      charmShape: "quatrefoil",
    },
    onScoreLine(ctx) {
      if (
        ctx.pieces.some((p) =>
          getMaterialMatchesAt(ctx.state, p.cell, p.piece, ["amber"]),
        )
      ) {
        ctx.addBase(100, "Resin Vial");
      }
    },
  }),
  defineCharm({
    id: "copper_coil",
    name: "Copper Coil",
    trigger: "enhancement",
    effect: "action",
    description:
      "{trigger:On} {copper:copper} {trigger:scored:} {advance:advance} {count:10%}.",
    keywords: ["copper", "advance"],
    tags: ["action", "advance", "charm", "copper", "enhancement", "uncommon"],
    rarity: "uncommon",
    cost: 5,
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
      "Scored {copper:copper} gives {base:+12 base} per other {copper:copper} on board.",
    keywords: ["copper"],
    tags: ["base", "charm", "common", "copper", "enhancement"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-toll",
      charmShape: "seal",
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
      "Scored {obsidian:obsidian} gives {base:+25 base} and {mult:+2 mult}.",
    keywords: ["obsidian"],
    tags: ["base", "charm", "common", "enhancement", "mult", "obsidian"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-volcano",
      charmShape: "gem",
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
      "{trigger:On line of 3} {protected:protected} {trigger:pieces:} {remove:remove} {count:1} random enemy piece.",
    keywords: ["protected"],
    tags: [
      "charm",
      "enhancement",
      "mult",
      "obsidian",
      "protected",
      "rare",
      "remove",
    ],
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-security",
      charmShape: "gem",
    },
    onScoreLine(ctx) {
      if (
        ctx.pieces.length === 3 &&
        ctx.pieces.every((p) => Boolean(p.piece.protected))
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
      "{jade:Jade} grows {count:2×} faster; {jade:Clear Jade}'s per-round growth is {count:2×} stronger.",
    keywords: ["jade", "clear_jade"],
    tags: ["charm", "common", "enhancement", "growth", "jade", "mult"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    jadeGrowthMult: 2,
    clearJadeRoundMult: 2,
    visual: {
      icon: "i-material-symbols-hexagon",
      charmShape: "seal",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
  }),
  defineCharm({
    id: "imperial_pendant",
    name: "Imperial Pendant",
    trigger: "enhancement",
    effect: "mult",
    description: "{mult:+0.2× mult} per {jade:jade} in bag.",
    keywords: ["jade"],
    tags: ["bag", "charm", "enhancement", "jade", "mult", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-jewelry",
      charmShape: "gem",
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
      "{base:+10 base} per scored piece with an {engraving:engraving}.",
    keywords: ["engraving"],
    tags: ["base", "charm", "common", "engraving", "enhancement"],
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
    description: "{mult:+2 mult} per {engraving:engraving} in bag.",
    keywords: ["engraving"],
    tags: ["bag", "charm", "common", "engraving", "enhancement", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-search",
      badgeColorClass: "text-rose-400",
      charmShape: "dial",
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
      if (count > 0) ctx.addMult(count * 2, "Etcher's Loupe");
    },
  }),
  defineCharm({
    id: "runic_tablet",
    name: "Runic Tablet",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:On piece with} {engraving:engraving} {trigger:scored:} {mult:×2 mult}. Rotates after scoring or round.",
    keywords: ["engraving"],
    tags: ["charm", "engraving", "enhancement", "mult", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ activeEngraving: null }),
    visual: {
      icon: "i-material-symbols-auto-stories",
      charmShape: "tag",
    },
    onCombatStart(ctx, item) {
      const existing =
        ctx.state.runicTabletEngraving ??
        (typeof item.runtime.activeEngraving === "string"
          ? (item.runtime.activeEngraving as EngravingId)
          : null);
      const picked =
        existing && ALL_STANDARD_ENGRAVINGS.includes(existing)
          ? existing
          : (pickRandom(ALL_STANDARD_ENGRAVINGS, ctx.rngState) ?? "blazing");
      ctx.state.runicTabletEngraving = picked;
      item.runtime.activeEngraving = picked;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Runic Tablet",
        label: `Target: ${picked}`,
        tone: "mult",
      });
    },
    onRoundEnd(ctx) {
      const cur =
        typeof ctx.item.runtime.activeEngraving === "string"
          ? (ctx.item.runtime.activeEngraving as EngravingId)
          : null;
      const others = cur
        ? ALL_STANDARD_ENGRAVINGS.filter((e) => e !== cur)
        : ALL_STANDARD_ENGRAVINGS;
      const next = pickRandom(others, ctx.rngState) ?? others[0]!;
      ctx.item.runtime.activeEngraving = next;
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
      "First {engraving:engraving} triggered in each scored line {retrigger:retriggers} {count:+1} time.",
    keywords: ["engraving", "retrigger"],
    tags: ["charm", "engraving", "enhancement", "retrigger", "uncommon"],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    blacklistedForCopy: false,
    firstEngravingRetrigger: true,
    visual: {
      icon: "i-material-symbols-verified",
      charmShape: "seal",
    },
  }),
  // G. Boss & Enemy Interaction (2)
  defineCharm({
    id: "censors_seal",
    name: "Censor's Seal",
    trigger: "combat",
    effect: "survival",
    description:
      "{trigger:First Boss seal, crack, or lock each round:} block it for {coins:+$3} and {shield:+1 shield}.",
    keywords: ["shield"],
    tags: ["charm", "coins", "combat", "common", "shield", "survival"],
    rarity: "common",
    cost: 3,
    copyable: false,
    blacklistedForCopy: true,
    negatesBossSealCrackLock: true,
    visual: {
      icon: "i-material-symbols-gavel",
      charmShape: "seal",
    },
  }),
  defineCharm({
    id: "vulture_claw",
    name: "Vulture Claw",
    trigger: "combat",
    effect: "base",
    description:
      "{trigger:When an enemy piece is} {remove:removed} {trigger:unscored:} permanently {base:+6 base}.",
    keywords: [],
    tags: ["base", "charm", "combat", "common", "growth", "remove"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-pest-control",
      badgeColorClass: "text-sky-400",
    },
    onEnemyRemovedUnscored(ctx, item) {
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + 6;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Vulture Claw",
        label: "Grew +6 Base",
        value: 6,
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
      "{mult:×2.5 mult} if you have not placed any {volatile:volatiles} this round.",
    keywords: ["volatile"],
    tags: ["charm", "enhancement", "mult", "rare", "volatile", "xmult"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-inbox",
      charmShape: "ingot",
    },
    onScoreLine(ctx) {
      if ((ctx.state.volatilesPlacedThisRound ?? 0) === 0) {
        ctx.mulMult(2.5, "Empty Holster");
      }
    },
  }),
  defineCharm({
    id: "sleight_glove",
    name: "Sleight Glove",
    trigger: "passive",
    effect: "utility",
    description:
      "{discard:+2 discard} at round start and {count:+2} max {discard:discard}.",
    keywords: ["discard"],
    tags: ["charm", "common", "discard", "passive", "utility"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 2,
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
      "{base:+4 base} per {coins:$1} total sell value of your {charm:charms} and {beacon:beacons}.",
    keywords: ["charm", "beacon"],
    tags: ["base", "beacon", "charm", "coins", "common", "currency"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-scale",
    },
    onScoreLine(ctx) {
      const total = getCombinedOwnedSellValue(ctx.state, ctx.config);
      if (total > 0) ctx.addBase(total * 4, "Appraiser's Scale");
    },
  }),
  defineCharm({
    id: "minimalist_box",
    name: "Minimalist Box",
    trigger: "passive",
    effect: "mult",
    description:
      "{mult:+4 mult} per empty charm slot (counts itself as empty).",
    keywords: [],
    tags: ["charm", "mult", "passive", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-crop-square",
      charmShape: "ingot",
    },
    onScoreLine(ctx) {
      const empty =
        Math.max(0, ctx.config.charmCap - ctx.state.charms.length) + 1;
      if (empty > 0) ctx.addMult(empty * 4, "Minimalist Box");
    },
  }),
  // V7 New Charms (5)
  defineCharm({
    id: "corner_mirror",
    name: "Corner Mirror",
    trigger: "place",
    effect: "utility",
    description:
      "{trigger:First piece placed in bottom-right each round:} copy it to your discard pile.",
    keywords: [],
    tags: ["charm", "copy", "corner", "place", "rare", "utility"],
    rarity: "rare",
    cost: 10,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-flip",
      charmShape: "ingot",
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
      "{trigger:If your first piece of the round is a permanent piece in top-right:} mark it {vanishing:vanishing}, then {coins:$2} plus an extra {coins:$2} per upgrade on the piece.",
    keywords: ["vanishing"],
    tags: [
      "charm",
      "coins",
      "common",
      "corner",
      "currency",
      "engraving",
      "material",
      "place",
      "vanishing",
    ],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-move-to-inbox",
      charmShape: "ingot",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (
        ctx.state.playerPiecesPlacedThisRound !== 1 ||
        ctx.cell !== 2 ||
        ctx.piece.isVolatile ||
        ctx.piece.isAnchor ||
        item.runtime.usedThisRound
      )
        return;
      item.runtime.usedThisRound = true;
      if (ctx.piece.isVanishing) return;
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
      "{trigger:Scored piece without} {engraving:engraving}{trigger::} {retrigger:retrigger} it {count:+1} time.",
    keywords: ["engraving", "retrigger"],
    tags: ["charm", "engraving", "enhancement", "retrigger", "uncommon"],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-square",
      charmShape: "die_cube",
      hideIcon: true,
    },
    getExternalRetriggerCount(_line, cell, _idx, _item, state) {
      const p = state.grid[cell];
      if (p && p.owner === "player" && !p.engraving) return 1;
      return 0;
    },
  }),
  defineCharm({
    id: "scribes_nib",
    name: "Scribe's Nib",
    trigger: "place",
    effect: "utility",
    description:
      "{trigger:First piece placed each round:} if it is not {engraving:engraved}, etch a random {engraving:engraving}.",
    keywords: ["engraving"],
    tags: ["charm", "common", "engraving", "place", "utility"],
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
        type: "PIECE_MUTATED",
        cell: ctx.cell,
        pieceUid: ctx.piece.uid,
        label: `Etched ${picked}`,
        engraving: picked,
      });
    },
  }),
  defineCharm({
    id: "pumice_block",
    name: "Pumice Block",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:On score:} remove {engraving:engraving} from scored permanent pieces; Permanently gain {mult:+2 mult} per {engraving:engraving} removed.",
    keywords: ["engraving"],
    tags: ["charm", "engraving", "enhancement", "growth", "mult", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: "i-material-symbols-ink-eraser",
      badgeColorClass: "text-np-imayoh",
      charmShape: "ingot",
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
          if (
            p &&
            p.owner === "player" &&
            !p.isVolatile &&
            !p.isAnchor &&
            p.engraving
          ) {
            uniqueEngraved += 1;
          }
        }
        if (uniqueEngraved > 0) {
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
          if (
            p &&
            p.owner === "player" &&
            !p.isVolatile &&
            !p.isAnchor &&
            p.engraving
          ) {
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
    description: "{chance:You are luckier.}",
    keywords: [],
    tags: ["chance", "charm", "passive", "probability", "uncommon", "utility"],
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
      "{trigger:On line scored:} {chance:1/3} chance for {count:+1} upgrade step on a random non-maxed beacon.",
    keywords: [],
    tags: ["beacon", "chance", "charm", "common", "line", "utility"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-construction",
      charmShape: "dial",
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
    description: "Non-maxed owned beacons appear much more often in shops.",
    keywords: [],
    tags: ["beacon", "charm", "passive", "rare", "shop", "utility"],
    rarity: "rare",
    cost: 9,
    copyable: false,
    blacklistedForCopy: true,
    signalRegistryBoost: true,
    visual: {
      icon: "i-material-symbols-radar",
      charmShape: "tag",
    },
  }),
  defineCharm({
    id: "kaleidoscope",
    name: "Kaleidoscope",
    trigger: "beacon",
    effect: "mult",
    description:
      "{trigger:Per unique} {beacon:beacon} {trigger:type triggered each round:} permanently {mult:+1 mult}.",
    keywords: ["beacon"],
    tags: ["beacon", "charm", "common", "growth", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0, triggeredCategoriesThisRound: [] }),
    visual: {
      icon: "i-material-symbols-filter-vintage",
      badgeColorClass: "text-rose-400",
      charmShape: "gem",
    },
    onCombatStart(_ctx, item) {
      item.runtime.triggeredCategoriesThisRound = [];
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Kaleidoscope");
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, _effLvl, item) {
      if (ctx.isPrismCopy) return;
      const seen = Array.isArray(item.runtime.triggeredCategoriesThisRound)
        ? (item.runtime.triggeredCategoriesThisRound as string[])
        : [];
      if (seen.includes(beaconDef.beaconCategory)) return;
      seen.push(beaconDef.beaconCategory);
      item.runtime.triggeredCategoriesThisRound = seen;
      const cur =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      item.runtime.bonusMult = cur + 1;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Kaleidoscope",
        label: `Grew +1 Mult (${beaconDef.beaconCategory})`,
        value: 1,
        tone: "mult",
      });
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),

  // --- V8 Radiant Charms (3) ---
  defineCharm({
    id: "ruby_brooch",
    name: "Ruby Brooch",
    trigger: "beacon",
    effect: "retrigger",
    description:
      "{trigger:On} {radiant:Radiant} {beacon:beacon} {trigger:trigger:} {chance:1/3} chance to {retrigger:retrigger} it.",
    keywords: ["beacon", "retrigger"],
    tags: ["beacon", "chance", "charm", "common", "radiant", "retrigger"],
    rarity: "common",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-diamond",
      charmShape: "gem",
    },
  }),
  defineCharm({
    id: "scarlet_core",
    name: "Scarlet Core",
    trigger: "beacon",
    effect: "mult",
    description:
      "{mult:+0.1× mult} per total effective level across mounted {radiant:Radiant} {beacon:beacons}.",
    keywords: ["beacon"],
    tags: ["beacon", "charm", "mult", "radiant", "rare", "xmult"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-brightness-7",
      badgeColorClass: "text-rose-400",
      charmShape: "gem",
    },
    onScoreLine(ctx) {
      const astrolabeBonus = hasActiveCharm(ctx.state, "astrolabe") ? 1 : 0;
      let totalLevels = 0;
      for (const lineId of LINE_ORDER) {
        const b = ctx.state.beacons[lineId];
        if (!b) continue;
        const bDef = getBeaconDef(b.defId);
        if (!bDef || bDef.beaconCategory !== "radiant") continue;
        totalLevels += getEffectiveBeaconLevel(
          b,
          bDef,
          ctx.state.crowningActiveThisSession,
          astrolabeBonus,
        );
      }
      if (totalLevels > 0) {
        ctx.mulMult(Number((1 + 0.1 * totalLevels).toFixed(2)), "Scarlet Core");
      }
    },
  }),

  // --- V8 Vanguard Charms (3) ---
  defineCharm({
    id: "granite_lens",
    name: "Granite Lens",
    trigger: "beacon",
    effect: "base",
    description:
      "{trigger:On} {vanguard:Vanguard} {beacon:beacon} {trigger:trigger:} {base:+10 base} per mounted {vanguard:Vanguard} beacon.",
    keywords: ["beacon"],
    tags: ["base", "beacon", "charm", "common", "vanguard"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-filter-tilt-shift",
      charmShape: "quatrefoil",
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
    id: "pillar_pin",
    name: "Pillar Pin",
    trigger: "beacon",
    effect: "retrigger",
    description:
      "{trigger:First} {vanguard:Vanguard} {beacon:beacon} {trigger:trigger per score:} {retrigger:retrigger} the tile under that piece.",
    keywords: ["beacon", "retrigger"],
    tags: ["beacon", "charm", "retrigger", "tile", "uncommon", "vanguard"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-push-pin",
      charmShape: "banner",
    },
  }),

  // --- V8 Kinetic Charms ---
  defineCharm({
    id: "flywheel_ring",
    name: "Flywheel Ring",
    trigger: "beacon",
    effect: "utility",
    description:
      "{count:+1} max {discard:discard}. {trigger:First} {kinetic:Kinetic} {beacon:beacon} {trigger:trigger each round:} {discard:+1 discard}.",
    keywords: ["beacon", "discard"],
    tags: ["beacon", "charm", "common", "discard", "kinetic", "utility"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: "i-material-symbols-motion-photos-auto",
      charmShape: "dial",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, _effLvl, charmItem) {
      if (beaconDef.beaconCategory !== "kinetic") return;
      withPerRoundCap(ctx.state, `flywheel_ring_${charmItem.uid}`, 1, () => {
        const cap = getDiscardCap(ctx.state, ctx.config);
        if (ctx.state.discardsRemaining < cap) {
          ctx.state.discardsRemaining += 1;
        }
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Flywheel Ring",
          label: "+1 Discard",
          tone: "count",
          value: 1,
        });
      });
    },
  }),
  defineCharm({
    id: "jetstream_dial",
    name: "Jetstream Dial",
    trigger: "tempo",
    effect: "base",
    description: "{base:+1 base} per speed advantage over the enemy.",
    keywords: [],
    tags: ["base", "charm", "speed", "tempo", "uncommon"],
    rarity: "uncommon",
    cost: 7,
    copyable: true,
    visual: {
      icon: "i-material-symbols-airwave",
      badgeColorClass: "text-sky-400",
      charmShape: "dial",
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
      "{trigger:On} {fortune:Fortune} {beacon:beacon} {trigger:trigger:} {coins:+$1} per beacon level (max {count:3}/round).",
    keywords: ["beacon"],
    tags: ["beacon", "charm", "coins", "common", "currency", "fortune"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-approval",
      charmShape: "seal",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, effLvl, item) {
      if (beaconDef.beaconCategory !== "fortune") return;
      withPerRoundCap(
        ctx.state,
        `tariff_stamp_${ctx.actorUid ?? item.uid}`,
        3,
        () => {
          addCoins(ctx.state, effLvl, ctx.events, "Tariff Stamp");
        },
      );
    },
  }),
  defineCharm({
    id: "gilded_compass",
    name: "Gilded Compass",
    trigger: "beacon",
    effect: "currency",
    description:
      "{trigger:First} {fortune:Fortune} {beacon:beacon} {trigger:trigger each round:} bank {count:1} free shop reroll (max {count:3}).",
    keywords: ["beacon"],
    tags: ["beacon", "charm", "common", "currency", "fortune", "shop"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-explore",
      charmShape: "dial",
    },
    onBeaconTriggered(ctx, _beaconItem, beaconDef, _effLvl, charmItem) {
      if (beaconDef.beaconCategory !== "fortune") return;
      withPerRoundCap(
        ctx.state,
        `gilded_compass_${ctx.actorUid ?? charmItem.uid}`,
        1,
        () => {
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
      );
    },
  }),
  defineCharm({
    id: "assay_mark",
    name: "Assay Mark",
    trigger: "beacon",
    effect: "base",
    description:
      "{trigger:When a} {fortune:Fortune} {beacon:beacon} {trigger:triggered:} permanently {base:+4 base}.",
    keywords: ["beacon"],
    tags: ["base", "beacon", "charm", "coins", "common", "fortune", "growth"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-license",
      badgeColorClass: "text-sky-400",
      charmShape: "seal",
    },
    onFortuneBeaconCoins(ctx, _coinsGained, item) {
      const add = 4;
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

  defineCharm({
    id: "apothecarys_cauldron",
    name: "Apothecary's Cauldron",
    trigger: "combat",
    effect: "survival",
    description:
      "{trigger:First HP damage taken each round:} gain a {trick:Tonic Vial} (if slot open).",
    keywords: [],
    tags: ["charm", "combat", "common", "heal", "survival", "trick"],
    rarity: "common",
    cost: 4,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-stockpot",
      charmShape: "quatrefoil",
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
    description:
      "{trigger:First} {fork:fork} {trigger:each round:} heal {hp:2 HP}.",
    keywords: ["fork"],
    tags: ["charm", "common", "fork", "heal", "survival"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-favorite",
      charmShape: "dial",
    },
    onScoringSession(ctx, item) {
      if (ctx.lineCount <= 1) return;
      withPerRoundCap(
        ctx.state,
        `bloodstone_ring_${ctx.actorUid ?? item.uid}`,
        1,
        () => {
          ctx.healPlayer(2, "Bloodstone Ring");
        },
      );
    },
  }),
  defineCharm({
    id: "bounty_tag",
    name: "Bounty Tag",
    trigger: "combat",
    effect: "currency",
    description:
      "{trigger:On enemy piece} {remove:removed}{trigger::} {coins:+$2}.",
    keywords: [],
    tags: ["charm", "coins", "combat", "common", "currency", "remove"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-loyalty",
      charmShape: "tag",
    },
    onEnemyRemoved(ctx) {
      addCoins(ctx.state, 2, ctx.events, "Bounty Tag");
    },
  }),
  defineCharm({
    id: "recycle_bin",
    name: "Recycle Bin",
    trigger: "currency",
    effect: "utility",
    description:
      "Selling a {volatile:volatile} or trick will instead give {coins:$0} and a random replacement of the same kind (max {count:2}/round).",
    keywords: ["volatile"],
    tags: ["charm", "currency", "trick", "uncommon", "utility", "volatile"],
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: 0 }),
    visual: {
      icon: "i-material-symbols-recycling",
      charmShape: "ingot",
    },
    onShopEnter(ctx) {
      ctx.item.runtime.usedThisRound = 0;
    },
  }),
  defineCharm({
    id: "gilded_chisel",
    name: "Gilded Chisel",
    trigger: "enhancement",
    effect: "currency",
    description:
      "{trigger:Round end:} {coins:+$1}. {trigger:Score} {count:3+} {trigger:Gold in one scoring session:} permanently {coins:+$1} payout (max {count:1}/round).",
    keywords: [],
    tags: [
      "charm",
      "coins",
      "common",
      "currency",
      "enhancement",
      "gold",
      "growth",
    ],
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ roundPayout: 1, grewThisRound: false }),
    visual: {
      icon: "i-material-symbols-carpenter",
    },
    onCombatStart(_ctx, item) {
      item.runtime.grewThisRound = false;
    },
    onScoringSession(ctx, item) {
      if (item.runtime.grewThisRound || ctx.isPrismCopy) return;
      let goldCount = 0;
      for (const cell of ctx.scoredCells) {
        const p = ctx.state.grid[cell];
        if (
          p &&
          p.owner === "player" &&
          getMaterialMatchesAt(ctx.state, cell, p, ["gold"])
        ) {
          goldCount += 1;
        }
      }
      if (goldCount >= 3) {
        item.runtime.grewThisRound = true;
        const cur =
          typeof item.runtime.roundPayout === "number"
            ? item.runtime.roundPayout
            : 1;
        item.runtime.roundPayout = cur + 1;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Gilded Chisel",
          label: `Payout +$1 ($${item.runtime.roundPayout}/rd)`,
          value: 1,
          tone: "coins",
        });
      }
    },
    getLiveBadge(item) {
      const p =
        typeof item.runtime.roundPayout === "number"
          ? item.runtime.roundPayout
          : 1;
      return `+$${p}`;
    },
  }),
  defineCharm({
    id: "reserve_weight",
    name: "Reserve Weight",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{mult:+0.25× mult} per unique {material:material} or {engraving:engraving} held in hand.",
    keywords: [],
    tags: [
      "charm",
      "engraving",
      "enhancement",
      "hand",
      "material",
      "mult",
      "uncommon",
      "xmult",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-backpack",
      charmShape: "weight",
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
      "{trigger:Scored line with} {count:2+} {plain_piece:plain} {trigger:pieces:} permanently {count:+2} speed.",
    keywords: ["plain"],
    tags: [
      "action",
      "charm",
      "enhancement",
      "growth",
      "plain",
      "speed",
      "uncommon",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusSpeed: 0 }),
    visual: {
      icon: "i-material-symbols-filter-none",
      charmShape: "tag",
    },
    onScoreLine(ctx, item) {
      const plainCount = ctx.pieces.filter((p) => isPlainPiece(p.piece)).length;
      if (plainCount >= 2 && !ctx.isPrismCopy) {
        const cur =
          typeof item.runtime.bonusSpeed === "number"
            ? item.runtime.bonusSpeed
            : 0;
        item.runtime.bonusSpeed = cur + 2;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Plain Canvas",
          label: `Grew +2 Speed`,
          value: 2,
          tone: "count",
        });
      }
    },
    getSpeedModifiers(_state, item) {
      const s =
        typeof item.runtime.bonusSpeed === "number"
          ? item.runtime.bonusSpeed
          : 0;
      return s > 0 ? { playerSpeed: s } : {};
    },
    getLiveBadge(item) {
      const s =
        typeof item.runtime.bonusSpeed === "number"
          ? item.runtime.bonusSpeed
          : 0;
      return s > 0 ? `+${s}` : undefined;
    },
  }),
  defineCharm({
    id: "catalyst_core",
    name: "Catalyst Core",
    trigger: "beacon",
    effect: "mult",
    description:
      "{trigger:When 2+} {trigger:[type]} {beacon:beacon} {trigger:trigger in one score:} permanently {mult:+0.2× mult} (rotates type).",
    keywords: [],
    tags: ["beacon", "charm", "growth", "mult", "rare", "xmult"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0, targetCategory: "radiant" }),
    visual: {
      icon: "i-material-symbols-filter-center-focus",
      badgeColorClass: "text-rose-400",
      charmShape: "quatrefoil",
    },
    onSameTypeBeaconsTriggered(ctx, category, item) {
      const target =
        typeof item.runtime.targetCategory === "string"
          ? item.runtime.targetCategory
          : "radiant";
      if (category !== target) return;
      if (!ctx.isPrismCopy) {
        const cur =
          typeof item.runtime.bonusMultX === "number"
            ? item.runtime.bonusMultX
            : 0;
        const next = Number((cur + 0.2).toFixed(2));
        item.runtime.bonusMultX = next;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Catalyst Core",
          label: `Grew +0.2× (×${formatMult(1 + next)})`,
          tone: "mult",
        });
        const others = NON_VOLTAIC_BEACON_CATEGORIES.filter(
          (c) => c !== target,
        );
        item.runtime.targetCategory =
          pickRandom(others, ctx.rngState) ?? others[0]!;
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
      const cur =
        typeof ctx.item.runtime.targetCategory === "string"
          ? ctx.item.runtime.targetCategory
          : "radiant";
      const others = NON_VOLTAIC_BEACON_CATEGORIES.filter((c) => c !== cur);
      const next = pickRandom(others, ctx.rngState) ?? others[0]!;
      ctx.item.runtime.targetCategory = next;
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
      "{trigger:On piece scored:} {base:+10 base} per adjacent piece.",
    keywords: [],
    tags: ["base", "charm", "common", "line"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-grid-view",
      charmShape: "ingot",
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
      "{trigger:On piece scored:} {base:+8 base} per enemy piece on board.",
    keywords: [],
    tags: ["base", "charm", "combat", "common"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-monitor-weight",
      charmShape: "weight",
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
      "{wandering:Wandering} grows {count:3×} faster; {seasoned:Seasoned}'s per-round growth is {count:2×} stronger.",
    keywords: ["wandering", "seasoned"],
    tags: [
      "base",
      "charm",
      "engraving",
      "enhancement",
      "growth",
      "uncommon",
      "wandering",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-architecture",
      charmShape: "dial",
    },
  }),
  defineCharm({
    id: "tally_chalk",
    name: "Tally Chalk",
    trigger: "combat",
    effect: "base",
    description:
      "{trigger:On} {discard:discard} {trigger:used:} permanently {base:+6 base}.",
    keywords: ["discard"],
    tags: ["base", "charm", "combat", "discard", "growth", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-checklist",
      badgeColorClass: "text-sky-400",
      charmShape: "tag",
    },
    onDiscardAll(ctx, item) {
      const gain = 6;
      const cur =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      item.runtime.bonusBase = cur + gain;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Tally Chalk",
        label: `Grew +${gain} Base`,
        value: gain,
        tone: "base",
      });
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
    trigger: "line",
    effect: "utility",
    description:
      "{trigger:First line scored each round:} {count:+1} random {volatile:volatile}.",
    keywords: ["volatile"],
    tags: ["charm", "common", "line", "utility", "volatile"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-science",
      charmShape: "quatrefoil",
    },
    onScoreLine(ctx, item) {
      withPerRoundCap(ctx.state, `alchemists_flask_${item.uid}`, 1, () => {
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
      });
    },
  }),
  defineCharm({
    id: "ice_cube",
    name: "Ice Cube",
    trigger: "line",
    effect: "base",
    description:
      "{base:+60 base}. Loses {base:-10 base} each round end (melts at {base:0}).",
    keywords: [],
    tags: ["base", "charm", "common", "line"],
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ remainingBase: 60 }),
    visual: {
      icon: "i-material-symbols-ac-unit",
      badgeColorClass: "text-sky-400",
      charmShape: "ingot",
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
    id: "paper_lantern",
    name: "Paper Lantern",
    trigger: "line",
    effect: "mult",
    description:
      "{mult:×2.0 mult}. Loses {mult:-0.02×} per enemy placement ({break:burns} at {mult:×1.0}).",
    keywords: ["break"],
    tags: ["break", "charm", "common", "line", "mult", "xmult"],
    rarity: "common",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ currentMult: 2.0 }),
    visual: {
      icon: "i-material-symbols-lightbulb",
    },
    onScoreLine(ctx, item) {
      const m =
        typeof item.runtime.currentMult === "number"
          ? item.runtime.currentMult
          : 2.0;
      if (m > 1) ctx.mulMult(m, "Paper Lantern");
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.currentMult === "number"
          ? item.runtime.currentMult
          : 2.0;
      return `×${formatMult(m)}`;
    },
  }),
  defineCharm({
    id: "quicksilver_vial",
    name: "Quicksilver Vial",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:First} {glass:glass} {trigger:scored per score:} {chance:1/2} chance for {mult:×2.0 mult} and {break:breaks} the {glass:glass}.",
    keywords: ["break", "glass"],
    tags: [
      "break",
      "chance",
      "charm",
      "common",
      "enhancement",
      "glass",
      "mult",
      "xmult",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-experiment",
      charmShape: "quatrefoil",
    },
    onScorePiece(ctx, item) {
      if (!getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["glass"]))
        return;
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
    effect: "mult",
    description:
      "{trigger:On} {amber:amber} {trigger:scored:} {mult:+0.2× mult} per {amber:amber} on board (max {mult:×2.6}).",
    keywords: ["amber"],
    tags: ["amber", "charm", "common", "enhancement", "mult", "xmult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-hive",
      charmShape: "quatrefoil",
    },
    onScoreLine(ctx) {
      const hasAmberInLine = ctx.pieces.some(({ cell, piece }) =>
        getMaterialMatchesAt(ctx.state, cell, piece, ["amber"]),
      );
      if (!hasAmberInLine) return;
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
      if (count > 0) {
        const mult = Math.min(2.6, Number((1 + 0.2 * count).toFixed(2)));
        ctx.mulMult(mult, "Amber Matrix");
      }
    },
  }),
  defineCharm({
    id: "echo_chamber",
    name: "Echo Chamber",
    trigger: "place",
    effect: "retrigger",
    description:
      "{trigger:On piece scored:} randomly {retrigger:retrigger} its {material:material}, {engraving:engraving}, or {tile:tile} {count:+1} time.",
    keywords: ["retrigger"],
    tags: [
      "charm",
      "engraving",
      "material",
      "place",
      "rare",
      "retrigger",
      "tile",
    ],
    rarity: "rare",
    cost: 9,
    copyable: true,
    visual: {
      icon: "i-material-symbols-waves",
      charmShape: "quatrefoil",
    },
  }),
  defineCharm({
    id: "bent_prism",
    name: "Bent Prism",
    trigger: "passive",
    effect: "utility",
    description:
      "Lines can bend {count:90°} through center (can {fork:fork} with standard lines).",
    keywords: ["fork"],
    tags: ["center", "charm", "fork", "passive", "rare", "utility"],
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    enablesBentPrism: true,
    visual: {
      icon: "i-material-symbols-turn-right",
      charmShape: "gem",
    },
  }),
  defineCharm({
    id: "double_agent",
    name: "Double Agent",
    trigger: "passive",
    effect: "utility",
    description:
      "Enemy pieces on edges count as your piece with {base:0 base} (no tiles or beacons trigger).",
    keywords: [],
    tags: ["charm", "edge", "passive", "rare", "utility"],
    rarity: "rare",
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    enablesDoubleAgent: true,
    visual: {
      icon: "i-material-symbols-domino-mask",
      charmShape: "mask",
    },
  }),
  defineCharm({
    id: "scrap_compactor",
    name: "Scrap Compactor",
    trigger: "passive",
    effect: "mult",
    description:
      "{trigger:Leave shop with} {count:16+} {trigger:pieces:} permanently {break:destroy} {count:1} random piece in bag for {mult:+0.25×} permanent mult.",
    keywords: ["break"],
    tags: [
      "bag",
      "break",
      "charm",
      "growth",
      "mult",
      "passive",
      "rare",
      "shop",
      "xmult",
    ],
    rarity: "rare",
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMultX: 0 }),
    visual: {
      icon: "i-material-symbols-compress",
      badgeColorClass: "text-rose-400",
      charmShape: "ingot",
    },
    onShopExit(ctx) {
      if (ctx.run.permanentBag.length < 16) return;
      const target = pickRandom(ctx.run.permanentBag, ctx.rngState);
      if (!target) return;
      const idx = ctx.run.permanentBag.findIndex((p) => p.uid === target.uid);
      if (idx >= 0) ctx.run.permanentBag.splice(idx, 1);
      ctx.run.piecesDestroyedOrVanishedThisRun =
        (ctx.run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;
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
    description: "Balance {base:base} and {mult:mult} when scoring.",
    keywords: [],
    tags: ["base", "charm", "mult", "mythic", "passive"],
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-contrast",
      charmShape: "quatrefoil",
    },
  }),
  defineCharm({
    id: "trifurca",
    name: "Trifurca",
    trigger: "fork",
    effect: "mult",
    description:
      "Treat every line as {count:+3} {fork:forks}. Base {fork:fork} bonus becomes {mult:+0.5×} per line (does not increase {stagger:stagger}).",
    keywords: ["fork", "stagger"],
    tags: ["charm", "fork", "mult", "mythic", "stagger", "xmult"],
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-alt-route",
      charmShape: "crest",
    },
  }),
  defineCharm({
    id: "ossuary",
    name: "Ossuary",
    trigger: "combat",
    effect: "mult",
    description:
      "{trigger:Every} {count:6} {trigger:player pieces cleared,} {break:broken}{trigger:, or} {vanishing:vanished}{trigger::} permanently {mult:+0.1× mult}.",
    keywords: ["break", "vanishing"],
    tags: [
      "break",
      "charm",
      "combat",
      "growth",
      "mult",
      "mythic",
      "vanishing",
      "xmult",
    ],
    rarity: "mythic",
    cost: 15,
    copyable: true,
    initRuntime: () => ({ piecesRemoved: 0, bonusMultX: 1 }),
    visual: {
      icon: "i-material-symbols-skull",
      badgeColorClass: "text-rose-400",
      charmShape: "ingot",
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
      "{advance:Advance} is doubled and does not decay before {count:300%}. {trigger:Round start:} {advance:advance} {count:100%}.",
    keywords: ["advance"],
    tags: ["action", "advance", "charm", "mythic", "tempo"],
    rarity: "mythic",
    cost: 15,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-bolt-boost",
      charmShape: "gem",
    },
    onCombatStart(ctx) {
      advancePlayerGauge(ctx.state, 100, ctx.config, ctx.events, "Tachyon", {
        run: ctx.run,
      });
    },
  }),
  defineCharm({
    id: "astrolabe",
    name: "Astrolabe",
    trigger: "beacon",
    effect: "mult",
    description:
      "All mounted {beacon:beacons} act as {count:+1} level. Each crowned {beacon:beacon} gives {mult:+0.5× mult}.",
    keywords: ["beacon"],
    tags: ["beacon", "charm", "mult", "mythic", "xmult"],
    rarity: "mythic",
    cost: 15,
    copyable: true,
    blacklistedForCopy: false,
    visual: {
      icon: "i-material-symbols-orbit",
      charmShape: "dial",
    },
    onScoreLine(ctx) {
      const astrolabeBonus = hasActiveCharm(ctx.state, "astrolabe") ? 1 : 0;
      let crownedCount = 0;
      for (const lineId of LINE_ORDER) {
        const b = ctx.state.beacons[lineId];
        if (!b) continue;
        const bDef = getBeaconDef(b.defId);
        if (!bDef) continue;
        const effLevel = getEffectiveBeaconLevel(
          b,
          bDef,
          ctx.state.crowningActiveThisSession,
          astrolabeBonus,
        );
        if (effLevel > getBeaconMaxUpgradeLevel(bDef)) {
          crownedCount += 1;
        }
      }
      if (crownedCount > 0) {
        ctx.mulMult(Number((1 + 0.5 * crownedCount).toFixed(2)), "Astrolabe");
      }
    },
  }),
  // --- V16 Dilution Charms (15) ---
  defineCharm({
    id: "meridian",
    name: "Meridian",
    trigger: "line",
    effect: "mult",
    description: "{mult:×1.5 mult} on lines passing through center.",
    keywords: [],
    tags: ["center", "charm", "common", "line", "mult", "xmult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-adjust", charmShape: "dial" },
    onScoreLine(ctx) {
      if (ctx.line.cells.includes(4)) ctx.mulMult(1.5, "Meridian");
    },
  }),
  defineCharm({
    id: "diagonal_pin",
    name: "Diagonal Pin",
    trigger: "line",
    effect: "base",
    description:
      "{base:+50 base} on {diagonal:diagonal} {formation:formations}.",
    keywords: ["diagonal"],
    tags: ["base", "charm", "common", "diagonal", "line"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: { icon: "i-material-symbols-north-east", charmShape: "banner" },
    onScoreLine(ctx) {
      const formations = getEffectiveFormationsForLine(
        ctx.line,
        false,
        hasActiveCharm(ctx.state, "rotunda"),
      );
      if (formations.includes("diagonal")) ctx.addBase(50, "Diagonal Pin");
    },
  }),
  defineCharm({
    id: "border_patrol",
    name: "Border Patrol",
    trigger: "line",
    effect: "mult",
    description:
      "{mult:+6 mult} on {horizontal:Horizontal} or {vertical:Vertical} {formation:formations}.",
    keywords: ["horizontal", "vertical"],
    tags: ["charm", "common", "line", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-border-outer", charmShape: "crest" },
    onScoreLine(ctx) {
      const formations = getEffectiveFormationsForLine(
        ctx.line,
        false,
        hasActiveCharm(ctx.state, "rotunda"),
      );
      if (
        formations.includes("horizontal") ||
        formations.includes("vertical")
      ) {
        ctx.addMult(6, "Border Patrol");
      }
    },
  }),
  defineCharm({
    id: "crosshair",
    name: "Crosshair",
    trigger: "line",
    effect: "mult",
    description: "{mult:+8 mult} on {cross:Cross} {formation:formation}.",
    keywords: ["cross"],
    tags: ["charm", "common", "line", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-my-location", charmShape: "dial" },
    onScoreLine(ctx) {
      const formations = getEffectiveFormationsForLine(
        ctx.line,
        false,
        hasActiveCharm(ctx.state, "rotunda"),
      );
      if (formations.includes("cross")) {
        ctx.addMult(8, "Crosshair");
      }
    },
  }),
  defineCharm({
    id: "bookend",
    name: "Bookend",
    trigger: "line",
    effect: "base",
    description: "{base:+60 base} if finishing piece is in a corner.",
    keywords: [],
    tags: ["base", "charm", "common", "corner", "line"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-view-column", charmShape: "tag" },
    onScoreLine(ctx) {
      if (
        ctx.state.lastPlacedCell !== null &&
        CORNER_CELLS.includes(ctx.state.lastPlacedCell)
      ) {
        ctx.addBase(60, "Bookend");
      }
    },
  }),
  defineCharm({
    id: "anchor_bolt",
    name: "Anchor Bolt",
    trigger: "line",
    effect: "mult",
    description: "{mult:+6 mult} if finishing piece is on an edge.",
    keywords: [],
    tags: ["charm", "common", "edge", "line", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-anchor", charmShape: "weight" },
    onScoreLine(ctx) {
      if (
        ctx.state.lastPlacedCell !== null &&
        EDGE_CELLS.includes(ctx.state.lastPlacedCell)
      ) {
        ctx.addMult(6, "Anchor Bolt");
      }
    },
  }),
  defineCharm({
    id: "clean_sweep",
    name: "Clean Sweep",
    trigger: "combat",
    effect: "base",
    description:
      "{trigger:If 1 or fewer enemy pieces are on board:} {base:+80 base}",
    keywords: [],
    tags: ["base", "charm", "combat", "common"],
    rarity: "common",
    cost: 3,
    copyable: true,
    visual: { icon: "i-material-symbols-cleaning-services" },
    onScoreLine(ctx) {
      const enemyCount = ctx.state.grid.filter(
        (p) => p?.owner === "enemy",
      ).length;
      if (enemyCount <= 1) ctx.addBase(80, "Clean Sweep");
    },
  }),
  defineCharm({
    id: "against_the_wall",
    name: "Against the Wall",
    trigger: "combat",
    effect: "mult",
    description:
      "{mult:+2 / +4 / +8... mult} scaling exponentially with enemy pieces on board.",
    keywords: [],
    tags: ["charm", "combat", "common", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-brick", charmShape: "crest" },
    onScoreLine(ctx) {
      const enemyCount = ctx.state.grid.filter(
        (p) => p?.owner === "enemy",
      ).length;
      if (enemyCount >= 1) {
        ctx.addMult(2 * Math.pow(2, enemyCount - 1), "Against the Wall");
      }
    },
  }),
  defineCharm({
    id: "tight_quarters",
    name: "Tight Quarters",
    trigger: "combat",
    effect: "mult",
    description: "{trigger:On 7+ cells occupied:} {mult:+15 mult}.",
    keywords: [],
    tags: ["charm", "combat", "common", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-grid-on", charmShape: "ingot" },
    onScoreLine(ctx) {
      const occupied = ctx.state.grid.filter((p) => p !== null).length;
      if (occupied >= 7) ctx.addMult(15, "Tight Quarters");
    },
  }),
  defineCharm({
    id: "empty_hands",
    name: "Empty Hands",
    trigger: "combat",
    effect: "mult",
    description:
      "{trigger:On 0} {discard:discards} {trigger:remaining:} {mult:+8 mult}.",
    keywords: ["discard"],
    tags: ["charm", "combat", "common", "discard", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-front-hand" },
    onScoreLine(ctx) {
      if (ctx.state.discardsRemaining === 0) ctx.addMult(8, "Empty Hands");
    },
  }),
  defineCharm({
    id: "bottom_of_the_bag",
    name: "Bottom of the Bag",
    trigger: "passive",
    effect: "mult",
    description: "{mult:+2 mult} per permanent piece in bag above {count:16}.",
    keywords: [],
    tags: ["bag", "charm", "common", "mult", "passive"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: { icon: "i-material-symbols-work", charmShape: "pouch" },
    onScoreLine(ctx) {
      const extra = Math.max(0, countPermanentBagPieces(ctx.run) - 16);
      if (extra > 0) ctx.addMult(extra * 2, "Bottom of the Bag");
    },
  }),
  defineCharm({
    id: "coupon_book",
    name: "Coupon Book",
    trigger: "currency",
    effect: "utility",
    description: "Base shop reroll cost becomes {coins:$3}.",
    keywords: [],
    tags: ["charm", "coins", "common", "currency", "shop", "utility"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: "i-material-symbols-confirmation-number",
      charmShape: "tag",
    },
  }),
  defineCharm({
    id: "opening_gambit",
    name: "Opening Gambit",
    trigger: "tempo",
    effect: "action",
    description: "{trigger:Round start:} {advance:advance} {count:100%}.",
    keywords: ["advance"],
    tags: ["action", "advance", "charm", "tempo", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: { icon: "i-material-symbols-fast-forward", charmShape: "banner" },
    onCombatStart(ctx) {
      advancePlayerGauge(
        ctx.state,
        100,
        ctx.config,
        ctx.events,
        "Opening Gambit",
        {
          run: ctx.run,
        },
      );
    },
  }),
  defineCharm({
    id: "kindling_core",
    name: "Kindling Core",
    trigger: "line",
    effect: "mult",
    description:
      "Gains {mult:+0.5× mult} after each scoring session this round.",
    keywords: [],
    tags: ["charm", "line", "mult", "uncommon", "xmult"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ roundMultX: 0 }),
    visual: { icon: "i-material-symbols-fireplace", charmShape: "quatrefoil" },
    onCombatStart(_ctx, item) {
      item.runtime.roundMultX = 0;
    },
    onScoreLine(ctx, item) {
      const rmx =
        typeof item.runtime.roundMultX === "number"
          ? item.runtime.roundMultX
          : 0;
      if (rmx > 0) ctx.mulMult(Number((1 + rmx).toFixed(2)), "Kindling Core");
    },
    onScoringSession(ctx, item) {
      if (ctx.isPrismCopy) return;
      const cur =
        typeof item.runtime.roundMultX === "number"
          ? item.runtime.roundMultX
          : 0;
      item.runtime.roundMultX = Number((cur + 0.5).toFixed(2));
    },
    getLiveBadge(item) {
      const rmx =
        typeof item.runtime.roundMultX === "number"
          ? item.runtime.roundMultX
          : 0;
      return rmx > 0 ? `×${formatMult(1 + rmx)}` : undefined;
    },
  }),
  // --- v20 Plan B: 3 Protected Charms (Task 30a) ---
  defineCharm({
    id: "wax_seal",
    name: "Wax Seal",
    trigger: "place",
    effect: "survival",
    description:
      "First piece played in center each round becomes {protected:protected}.",
    keywords: ["protected"],
    tags: ["center", "charm", "common", "place", "protected", "survival"],
    rarity: "common",
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-bookmark-added",
      charmShape: "seal",
    },
    onCombatStart(_ctx, item) {
      item.runtime.usedThisRound = false;
    },
    onPiecePlaced(ctx, item) {
      if (!item.runtime.usedThisRound && ctx.cell === 4) {
        item.runtime.usedThisRound = true;
        ctx.piece.protected = true;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Wax Seal",
          label: "Protected",
          cell: ctx.cell,
          tone: "count",
        });
      }
    },
  }),
  defineCharm({
    id: "shatterguard",
    name: "Shatterguard",
    trigger: "combat",
    effect: "base",
    description:
      "{trigger:On piece loses} {protected:protected}{trigger::} Permanently gains {base:+4 base} ",
    keywords: ["protected"],
    tags: ["base", "charm", "combat", "protected", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-shield-with-house",
      charmShape: "crest",
    },
    onPieceLostProtected(ctx, item) {
      if (ctx.isPrismCopy) return;
      const next = Number(item.runtime.bonusBase ?? 0) + 4;
      item.runtime.bonusBase = next;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Shatterguard",
        label: "+4 Base",
        cell: ctx.cell,
        value: 4,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      if (b > 0) ctx.addBase(b, "Shatterguard");
    },
    getLiveBadge(item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineCharm({
    id: "reliquary",
    name: "Reliquary",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:On} {protected:protected} {trigger:piece scored:} {mult:+3 mult}.",
    keywords: ["protected"],
    tags: ["charm", "enhancement", "mult", "protected", "uncommon"],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-enhanced-encryption",
      charmShape: "gem",
    },
    onScorePiece(ctx) {
      if (ctx.piece.protected) {
        ctx.addMult(3, "Reliquary");
      }
    },
  }),
  // --- v20 Plan B: 19 Engraving Charms (Task 30b) ---
  // Blazing (3)
  defineCharm({
    id: "bellows",
    name: "Bellows",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{blazing:Blazing} piece gets {mult:+3 mult} per adjacent {blazing:blazing} piece.",
    keywords: ["blazing"],
    tags: ["blazing", "charm", "common", "engraving", "enhancement", "mult"],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-air",
      charmShape: "quatrefoil",
    },
    onScorePiece(ctx) {
      if (ctx.piece.engraving !== "blazing") return;
      let adj = 0;
      for (const n of getOrthogonalNeighbors(ctx.cell)) {
        const p = ctx.state.grid[n];
        if (p && p.owner === "player" && p.engraving === "blazing") adj += 1;
      }
      if (adj > 0) ctx.addMult(3 * adj, "Bellows");
    },
  }),
  defineCharm({
    id: "ember_ash",
    name: "Ember Ash",
    trigger: "enhancement",
    effect: "mult",
    description:
      "On {blazing:blazing} piece scored on any tile: gain {mult:×2 mult} and disable that {tile:tile} this round.",
    keywords: ["blazing", "tile", "disabled"],
    tags: [
      "blazing",
      "charm",
      "disabled",
      "engraving",
      "enhancement",
      "mult",
      "tile",
      "uncommon",
      "xmult",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-heat",
      charmShape: "gem",
    },
    onScorePiece(ctx) {
      if (ctx.piece.engraving !== "blazing") return;
      if (areTilesDisabledByShroud(ctx.state)) return;
      const tile = ctx.state.tiles[ctx.cell];
      if (!tile || isTileDisabled(tile)) return;
      ctx.mulMult(2, "Ember Ash");
      tile.runtime.disabledThisRound = true;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Ember Ash",
        label: "Tile Disabled",
        cell: ctx.cell,
        tone: "dmg",
      });
    },
  }),
  defineCharm({
    id: "wildfire",
    name: "Wildfire",
    trigger: "enhancement",
    effect: "utility",
    description:
      "Scoring a line with {count:2} {blazing:blazing} pieces permanently etches {blazing:blazing} onto the third permanent piece.",
    keywords: ["blazing", "engraving"],
    tags: ["blazing", "charm", "engraving", "enhancement", "rare", "utility"],
    rarity: "rare",
    cost: 8,
    copyable: false,
    visual: {
      icon: "i-material-symbols-mode-heat",
      charmShape: "crest",
    },
    onScoreLine(ctx) {
      if (ctx.pieces.length !== 3) return;
      const blazingCount = ctx.pieces.filter(
        (p) => p.piece.engraving === "blazing",
      ).length;
      if (blazingCount !== 2) return;
      const third = ctx.pieces.find((p) => p.piece.engraving !== "blazing");
      if (!third || third.piece.isVolatile || third.piece.isAnchor) return;
      applyEngravingToPiece(third.piece, "blazing");
      ctx.events.push({
        type: "PIECE_MUTATED",
        cell: third.cell,
        pieceUid: third.piece.uid,
        label: "Wildfire: Blazing",
        engraving: "blazing",
      });
    },
  }),
  // Wandering (3)
  defineCharm({
    id: "wayfinders_map",
    name: "Wayfinder's Map",
    trigger: "enhancement",
    effect: "base",
    description:
      "Line with {count:2+} {wandering:wandering} pieces: each {wandering:wandering} piece grows twice.",
    keywords: ["wandering"],
    tags: [
      "base",
      "charm",
      "common",
      "engraving",
      "enhancement",
      "growth",
      "wandering",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-map",
      charmShape: "tag",
    },
  }),
  defineCharm({
    id: "travelers_pack",
    name: "Traveler's Pack",
    trigger: "enhancement",
    effect: "base",
    description:
      "When you {discard:discard} a {wandering:wandering} piece from hand, it triggers its permanent {base:base} growth.",
    keywords: ["discard", "wandering"],
    tags: [
      "base",
      "charm",
      "discard",
      "engraving",
      "enhancement",
      "growth",
      "uncommon",
      "wandering",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-luggage",
      charmShape: "pouch",
    },
    onDiscardAll(ctx) {
      for (const p of ctx.discardedPieces) {
        if (p.engraving === "wandering") {
          growWanderingPiece(p, ctx.state, ctx.events);
        }
      }
    },
  }),
  defineCharm({
    id: "milestone",
    name: "Milestone",
    trigger: "enhancement",
    effect: "base",
    description:
      "On {wandering:wandering} piece with {base:+20} or more {wandering:wandering} base scored: reset its growth to {base:0} and permanently gain half of the removed {base:base}.",
    keywords: ["wandering"],
    tags: [
      "base",
      "charm",
      "engraving",
      "enhancement",
      "growth",
      "uncommon",
      "wandering",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-flag",
      charmShape: "banner",
    },
    onScoreLine(ctx, item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      if (b > 0) ctx.addBase(b, "Milestone");
    },
    onScoringSession(ctx, item) {
      if (ctx.isPrismCopy) return;
      for (const cell of ctx.scoredCells) {
        const p = ctx.state.grid[cell];
        if (!p || p.owner !== "player" || p.engraving !== "wandering") continue;
        const wb = p.wanderingBase ?? 0;
        if (wb >= 20) {
          const gained = Math.floor(wb / 2);
          p.wanderingBase = 0;
          item.runtime.bonusBase = Number(item.runtime.bonusBase ?? 0) + gained;
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Milestone",
            label: `+${gained} Base`,
            cell,
            value: gained,
            tone: "base",
          });
        }
      }
    },
    getLiveBadge(item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  // Resonant (1)
  defineCharm({
    id: "tuning_crystal",
    name: "Tuning Crystal",
    trigger: "enhancement",
    effect: "retrigger",
    description:
      "{resonant:Resonant} pieces on an empty cell copy {count:1} random installed {tile:tile} on the board.",
    keywords: ["resonant", "tile"],
    tags: [
      "charm",
      "common",
      "engraving",
      "enhancement",
      "resonant",
      "retrigger",
      "tile",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-graphic-eq",
      charmShape: "gem",
    },
  }),
  // Fated (2)
  defineCharm({
    id: "destinys_thread",
    name: "Destiny's Thread",
    trigger: "enhancement",
    effect: "utility",
    description: "On {fated:fated} roll success: trigger both effects.",
    keywords: ["fated"],
    tags: [
      "chance",
      "charm",
      "engraving",
      "enhancement",
      "fated",
      "probability",
      "uncommon",
      "utility",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    visual: {
      icon: "i-material-symbols-mediation",
      charmShape: "seal",
    },
  }),
  defineCharm({
    id: "gamblers_ledger",
    name: "Gambler's Ledger",
    trigger: "enhancement",
    effect: "mult",
    description:
      "{trigger:On} {fated:fated} {trigger:or} {destined:destined} {trigger:triggered:} Permanently gain {mult:+3 mult} if it gives {base:+25 base}, and {mult:-2 mult} when it gives {coins:+$4} (min {mult:0}).",
    keywords: ["fated", "destined"],
    tags: [
      "chance",
      "charm",
      "destined",
      "engraving",
      "enhancement",
      "fated",
      "mult",
      "rare",
    ],
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-menu-book",
      charmShape: "tag",
    },
    onScoreLine(ctx, item) {
      const m = Number(item.runtime.bonusMult ?? 0);
      if (m > 0) ctx.addMult(m, "Gambler's Ledger");
    },
    getLiveBadge(item) {
      const m = Number(item.runtime.bonusMult ?? 0);
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  // Swift (3)
  defineCharm({
    id: "slipstream_stone",
    name: "Slipstream Stone",
    trigger: "place",
    effect: "action",
    description:
      "On {swift:swift} piece played: {advance:advance} {count:10%}.",
    keywords: ["swift", "advance"],
    tags: [
      "action",
      "advance",
      "charm",
      "common",
      "engraving",
      "place",
      "swift",
      "tempo",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-keyboard-double-arrow-right",
      charmShape: "tag",
    },
    onPiecePlaced(ctx) {
      if (ctx.piece.engraving !== "swift") return;
      advancePlayerGauge(
        ctx.state,
        10,
        ctx.config,
        ctx.events,
        "Slipstream Stone",
        { cell: ctx.cell, run: ctx.run, fromSwift: true },
      );
    },
  }),
  defineCharm({
    id: "momentum_vault",
    name: "Momentum Vault",
    trigger: "tempo",
    effect: "action",
    description:
      "{advance:Advance} from {swift:swift} pieces is always {count:100%} efficient.",
    keywords: ["swift", "advance"],
    tags: [
      "action",
      "advance",
      "charm",
      "engraving",
      "swift",
      "tempo",
      "uncommon",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    visual: {
      icon: "i-material-symbols-shutter-speed",
      charmShape: "crest",
    },
  }),
  defineCharm({
    id: "afterimage",
    name: "Afterimage",
    trigger: "tempo",
    effect: "utility",
    description:
      "{trigger:On round start and after scoring:} guaranteed to draw {count:1} {swift:swift} piece from draw pile if available.",
    keywords: ["swift"],
    tags: ["charm", "draw", "engraving", "rare", "swift", "tempo", "utility"],
    rarity: "rare",
    cost: 8,
    copyable: false,
    visual: {
      icon: "i-material-symbols-blur-on",
      charmShape: "quatrefoil",
    },
  }),
  // Chilling (2)
  defineCharm({
    id: "frostbite",
    name: "Frostbite",
    trigger: "enhancement",
    effect: "mult",
    description:
      "On {chilling:chilling} piece scored while enemy is {stagger:staggered}: {base:+20 base} and {mult:+2 mult}.",
    keywords: ["chilling", "stagger"],
    tags: [
      "base",
      "charm",
      "chilling",
      "common",
      "engraving",
      "enhancement",
      "mult",
      "stagger",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-weather-snowy",
      charmShape: "gem",
    },
    onScorePiece(ctx) {
      if (
        ctx.piece.engraving === "chilling" &&
        (ctx.state.enemyStaggerRemaining ?? 0) > 0
      ) {
        ctx.addBase(20, "Frostbite");
        ctx.addMult(2, "Frostbite");
      }
    },
  }),
  defineCharm({
    id: "icicle_shard",
    name: "Icicle Shard",
    trigger: "enhancement",
    effect: "action",
    description:
      "{chilling:Chilling} pieces double their {stagger:stagger} when scored on a corner.",
    keywords: ["chilling", "stagger"],
    tags: [
      "action",
      "charm",
      "chilling",
      "corner",
      "engraving",
      "enhancement",
      "stagger",
      "uncommon",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-ice-skating",
      charmShape: "gem",
    },
  }),
  // Crowning (2)
  defineCharm({
    id: "royal_decree",
    name: "Royal Decree",
    trigger: "beacon",
    effect: "utility",
    description:
      "A line with a {crowning:crowning} piece always triggers the {crowning:crowning} effect.",
    keywords: ["crowning"],
    tags: ["beacon", "charm", "common", "crowning", "engraving", "utility"],
    rarity: "common",
    cost: 4,
    copyable: false,
    visual: {
      icon: "i-material-symbols-crown",
      charmShape: "crest",
    },
  }),
  defineCharm({
    id: "coronation",
    name: "Coronation",
    trigger: "beacon",
    effect: "utility",
    description:
      "On {crowning:crowning} triggered: {chance:1/3} chance to permanently add {count:+1} copy to {count:1} random triggered {beacon:beacon}.",
    keywords: ["beacon", "crowning"],
    tags: [
      "beacon",
      "chance",
      "charm",
      "crowning",
      "engraving",
      "uncommon",
      "utility",
    ],
    rarity: "uncommon",
    cost: 5,
    copyable: true,
    visual: {
      icon: "i-material-symbols-award-star",
      charmShape: "seal",
    },
  }),
  // Warding (3)
  defineCharm({
    id: "mending_ward",
    name: "Mending Ward",
    trigger: "enhancement",
    effect: "survival",
    description:
      "On {warding:warding} piece granting {shield:shield} at max {shield:shield}: {chance:1/3} chance to heal {hp:+1 HP}.",
    keywords: ["warding", "shield"],
    tags: [
      "chance",
      "charm",
      "common",
      "engraving",
      "enhancement",
      "heal",
      "shield",
      "survival",
      "warding",
    ],
    rarity: "common",
    cost: 4,
    copyable: true,
    visual: {
      icon: "i-material-symbols-healing",
      charmShape: "cross",
    },
  }),
  defineCharm({
    id: "bastion_anchor",
    name: "Bastion Anchor",
    trigger: "place",
    effect: "survival",
    description:
      "{warding:Warding} pieces become {protected:protected} when placed.",
    keywords: ["warding", "protected"],
    tags: [
      "charm",
      "engraving",
      "place",
      "protected",
      "survival",
      "uncommon",
      "warding",
    ],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    visual: {
      icon: "i-material-symbols-fence",
      charmShape: "crest",
    },
  }),
  defineCharm({
    id: "sanctuary_bell",
    name: "Sanctuary Bell",
    trigger: "combat",
    effect: "survival",
    description:
      "On losing {shield:shield}: {stagger:stagger} enemy {count:25%}. If you took damage this round, heal {hp:+1 HP} (1/round).",
    keywords: ["shield", "stagger"],
    tags: [
      "charm",
      "combat",
      "heal",
      "rare",
      "shield",
      "stagger",
      "survival",
      "warding",
    ],
    rarity: "rare",
    cost: 8,
    copyable: true,
    visual: {
      icon: "i-material-symbols-notifications-active",
      charmShape: "seal",
    },
  }),
  // --- v20 Plan B: 4 Formation Charms (Task 30c) ---
  defineCharm({
    id: "drafting_mastery",
    name: "Drafting Mastery",
    trigger: "passive",
    effect: "mult",
    description:
      "{trigger:On upgrading} {formation:formation}{trigger::} Permanently gains {mult:+1 mult}.",
    keywords: ["formation"],
    tags: ["charm", "common", "formation", "mult", "passive"],
    rarity: "common",
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-design-services",
      charmShape: "tag",
    },
    onScoreLine(ctx, item) {
      const m = Number(item.runtime.bonusMult ?? 0);
      if (m > 0) ctx.addMult(m, "Drafting Mastery");
    },
    getLiveBadge(item) {
      const m = Number(item.runtime.bonusMult ?? 0);
      return m > 0 ? `+${m}` : undefined;
    },
  }),
  defineCharm({
    id: "master_key",
    name: "Master Key",
    trigger: "passive",
    effect: "utility",
    description:
      "{formation:Blueprint packs} always include your most-played {formation:formation}.",
    keywords: ["formation"],
    tags: ["charm", "formation", "passive", "uncommon", "utility"],
    rarity: "uncommon",
    cost: 5,
    copyable: false,
    visual: {
      icon: "i-material-symbols-vpn-key",
      charmShape: "tag",
    },
  }),
  defineCharm({
    id: "rotunda",
    name: "Rotunda",
    trigger: "line",
    effect: "utility",
    description:
      "{horizontal:Horizontal} and {vertical:vertical} {formation:formations} are equivalent; {diagonal:diagonal} and {cross:cross} {formation:formations} are equivalent.",
    keywords: ["formation", "horizontal", "vertical", "diagonal", "cross"],
    tags: ["charm", "formation", "line", "uncommon", "utility"],
    rarity: "uncommon",
    cost: 6,
    copyable: false,
    visual: {
      icon: "i-material-symbols-rotate-90-degrees-ccw",
      charmShape: "quatrefoil",
    },
  }),
  defineCharm({
    id: "treasure_trove",
    name: "Treasure Trove",
    trigger: "line",
    effect: "base",
    description:
      "Permanently gains {base:+5 base} every scoring session that includes your most-played {formation:formation}; resets otherwise.",
    keywords: ["formation"],
    tags: ["base", "charm", "formation", "line", "rare"],
    rarity: "rare",
    cost: 8,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-redeem",
      charmShape: "gem",
    },
    onScoreLine(ctx, item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      if (b > 0) ctx.addBase(b, "Treasure Trove");
    },
    getLiveBadge(item) {
      const b = Number(item.runtime.bonusBase ?? 0);
      return b > 0 ? `+${b}` : undefined;
    },
  }),
];
