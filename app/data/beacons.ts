import {
  addEnemySpeedSlowPct,
  advancePlayerGauge,
} from "../engine/actionGauge";
import {
  addCoins,
  getEffectiveMaterial,
  getMaterialMatches,
  getMaterialMatchesAt,
  getMirroredMaterialForCell,
  notifyFortuneBeaconCoins,
  withPerRoundCap,
} from "../engine/effects";
import { defineBeacon } from "../engine/factories";
import { STANDARD_LINES, type MaterialId } from "../engine/types";

function pickLevelValue<T>(table: readonly T[], level: number): T {
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(level) - 1));
  return table[idx]!;
}

const RADIANT_STYLE = {
  bgClass: "bg-np-kuwazome",
  borderClass: "border-np-imayoh",
  iconColorClass: "text-np-imayoh",
} as const;

const VANGUARD_STYLE = {
  bgClass: "bg-np-noshime",
  borderClass: "border-np-sora",
  iconColorClass: "text-np-sora",
} as const;

const KINETIC_STYLE = {
  bgClass: "bg-np-onando",
  borderClass: "border-np-rokusyoh",
  iconColorClass: "text-np-rokusyoh",
} as const;

const FORTUNE_STYLE = {
  bgClass: "bg-np-kyara",
  borderClass: "border-np-yamabuki",
  iconColorClass: "text-np-yamabuki",
} as const;


const TYPELESS_STYLE = {
  bgClass: "bg-np-sumi",
  borderClass: "border-np-shironezumi",
  iconColorClass: "text-np-shironezumi",
} as const;

// TODO: Confirm provisional Beacon Material Symbols icons.
export const BEACONS = [
  // --- Typeless (1) ---
  defineBeacon({
    id: "guiding_star",
    name: "Guiding Star",
    beaconCategory: "typeless",
    category: "Typeless · Utility",
    description:
      "Friendly chance rolls on any cell in this line (including intersecting lines) roll {count:2 / 3 / 4 / 5} times and take the best outcome.",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    grantsGuidingStar: true,
    visual: {
      icon: "i-material-symbols-star",
      bgClass: TYPELESS_STYLE.bgClass,
      borderClass: TYPELESS_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
  }),

  // --- Radiant (5 — Mult) ---
  defineBeacon({
    id: "momentum_flare",
    name: "Momentum Flare",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On Neon piece in a scored line: {mult:+2 / +3 / +4 / +5 Mult}.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-flare",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, cell, piece) {
      if (!getMaterialMatchesAt(ctx.state, cell, piece, ["neon"])) return;
      ctx.addMult(pickLevelValue([2, 3, 4, 5], level), "Momentum Flare");
    },
  }),
  defineBeacon({
    id: "ember_sconce",
    name: "Ember Sconce",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On piece in a scored line: {mult:+1 / +1.5 / +2 / +2.5 Mult} per enhancement (Material or Engraving) on that piece.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, _cell, piece) {
      const enhCount =
        (getEffectiveMaterial(piece) ? 1 : 0) +
        (piece.engraving ? 1 : 0);
      if (enhCount <= 0) return;
      const perEnh = pickLevelValue([1, 1.5, 2, 2.5], level);
      ctx.addMult(Number((perEnh * enhCount).toFixed(2)), "Ember Sconce");
    },
  }),
  defineBeacon({
    id: "harmonic_lantern",
    name: "Harmonic Lantern",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On line scored: {mult:+X Mult} (from growth). If all {count:3} pieces have a Material OR all {count:3} pieces have an Engraving, permanently gain {mult:+0.5 / +1 / +1.5 / +2 Mult}.",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: "i-material-symbols-graphic-eq",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-nadeshiko",
      badgeColorClass: "text-rose-400",
    },
    onScoreLine(ctx, item, level) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Harmonic Lantern");
      const allMat = ctx.pieces.every((p) =>
        Boolean(getEffectiveMaterial(p.piece)),
      );
      const allEng = ctx.pieces.every((p) => Boolean(p.piece.engraving));
      if (
        !ctx.state.fatigueActive &&
        ctx.pieces.length === 3 &&
        (allMat || allEng)
      ) {
        const gain = pickLevelValue([0.5, 1, 1.5, 2], level);
        item.runtime.bonusMult = Number((m + gain).toFixed(2));
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Harmonic Lantern",
          label: `Grew +${gain} Mult`,
          value: gain,
          tone: "mult",
        });
      }
    },
    getLiveBadge(item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      return m > 0 ? `+${m}` : undefined;
    },
  }),

  // --- Vanguard (6 — Base; Vesper Beacon listed at end) ---
  defineBeacon({
    id: "power_beam",
    name: "Power Beam",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On piece in a scored line: {base:+8 / +12 / +16 / +20 Base}; doubles for the finishing piece.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wb-sunny",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, cell) {
      const base = pickLevelValue([8, 12, 16, 20], level);
      const amount = cell === ctx.state.lastPlacedCell ? base * 2 : base;
      ctx.addBase(amount, "Power Beam");
    },
  }),
  defineBeacon({
    id: "bastion_lamp",
    name: "Bastion Lamp",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On Enemy piece played: {base:+10 / +15 / +20 / +25 Base} for the rest of the round.",
    rarity: "common",
    cost: 2,
    copyable: true,
    initRuntime: () => ({ roundBase: 0 }),
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-wakatake",
      badgeColorClass: "text-sky-400",
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      const gain = pickLevelValue([10, 15, 20, 25], level);
      const cur =
        typeof item.runtime.roundBase === "number" ? item.runtime.roundBase : 0;
      item.runtime.roundBase = cur + gain;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Bastion Lamp",
        label: `+${gain} Base (${item.runtime.roundBase})`,
        cell: ctx.cell,
        value: gain,
        tone: "base",
      });
    },
    onScoreLine(ctx, item) {
      const b =
        typeof item.runtime.roundBase === "number" ? item.runtime.roundBase : 0;
      if (b > 0) ctx.addBase(b, "Bastion Lamp");
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.roundBase === "number" ? item.runtime.roundBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),
  defineBeacon({
    id: "prism_beam",
    name: "Prism Beam",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On line scored: Permanently gains {base:+6 / +12 / +18 / +24 Base} for {count:3} same-Material or {count:3} different-Material pieces.",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: "i-material-symbols-prism",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-mizu",
      badgeColorClass: "text-sky-400",
    },
    onScoreLine(ctx, item, level) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      if (b > 0) ctx.addBase(b, "Prism Beam");
      if (ctx.state.fatigueActive || ctx.pieces.length < 3) return;
      const mats = ctx.pieces.map((p) => getEffectiveMaterial(p.piece));
      if (mats.some((m) => !m)) return;
      const concrete = mats.filter(
        (m): m is MaterialId => Boolean(m) && m !== "neon",
      );
      const uniqueConcrete = new Set(concrete);
      const allSame = concrete.length === 0 || uniqueConcrete.size === 1;
      const allDiff = uniqueConcrete.size === concrete.length;
      if (allSame || allDiff) {
        const gain = pickLevelValue([6, 12, 18, 24], level);
        item.runtime.bonusBase = b + gain;
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Prism Beam",
          label: `Grew +${gain} Base`,
          value: gain,
          tone: "base",
        });
      }
    },
    getLiveBadge(item) {
      const b =
        typeof item.runtime.bonusBase === "number" ? item.runtime.bonusBase : 0;
      return b > 0 ? `+${b}` : undefined;
    },
  }),

  // --- Kinetic (5 — Action) ---
  defineBeacon({
    id: "tailwind_beam",
    name: "Tailwind Beam",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "While ≥ {count:1} player piece sits on this line: increase Player Speed by {count:5 / 10 / 15 / 20}.",
    rarity: "common",
    cost: 2,
    copyable: false,
    visual: {
      icon: "i-material-symbols-air",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-byakuroku",
    },
    getSpeedModifiers(state, lineId, _item, level) {
      const cells = STANDARD_LINES[lineId];
      const hasX = cells.some((c) => state.grid[c]?.owner === "player");
      return hasX
        ? { playerSpeed: pickLevelValue([5, 10, 15, 20], level) }
        : {};
    },
  }),
  defineBeacon({
    id: "tripwire_lantern",
    name: "Tripwire Lantern",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "On Enemy piece played: Advance action {count:20% / 30% / 40% / 50%}.",
    rarity: "common",
    cost: 2,
    copyable: false,
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onEnemyPlaced(ctx, _lineId, _item, level) {
      const pct = pickLevelValue([20, 30, 40, 50], level);
      advancePlayerGauge(
        ctx.state,
        pct,
        ctx.config,
        ctx.events,
        "Tripwire Lantern",
        {
          cell: ctx.cell,
          run: ctx.run,
        },
      );
    },
  }),

  // --- Fortune (3 — Currency) ---
  defineBeacon({
    id: "toll_lantern",
    name: "Toll Lantern",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "Once: On Enemy piece played: Gain {coins:$1 / $1 / $2 / $3}. (Reset: Enemy line)",
    rarity: "common",
    cost: 2,
    copyable: false,
    initRuntime: () => ({ usedSinceEnemyLine: false }),
    visual: {
      icon: "i-material-symbols-toll",
      bgClass: FORTUNE_STYLE.bgClass,
      borderClass: FORTUNE_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      if (ctx.state.fatigueActive) return;
      if (item.runtime.usedSinceEnemyLine) return;
      const payout = pickLevelValue([1, 1, 2, 3], level);
      item.runtime.usedSinceEnemyLine = true;
      const gained = addCoins(ctx.state, payout, ctx.events, "Toll Lantern");
      notifyFortuneBeaconCoins(
        ctx.run,
        ctx.state,
        ctx.config,
        gained,
        ctx.events,
      );
    },
  }),
  defineBeacon({
    id: "salvage_flare",
    name: "Salvage Flare",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "Once: On Volatile cleared: Gain {coins:$2 / $3 / $4 / $5}. (Reset: Round)",
    rarity: "common",
    cost: 2,
    copyable: false,
    visual: {
      icon: "i-material-symbols-recycling",
      bgClass: FORTUNE_STYLE.bgClass,
      borderClass: FORTUNE_STYLE.borderClass,
      iconColorClass: "text-np-wakatake",
    },
    onPostClear(ctx, _lineId, item, level) {
      if (!ctx.clearedPieces.some((cp) => cp.piece.isVolatile)) return;
      withPerRoundCap(
        ctx.state,
        `salvage_flare_${item.uid}`,
        1,
        () => {
          const payout = pickLevelValue([2, 3, 4, 5], level);
          const gained = addCoins(
            ctx.state,
            payout,
            ctx.events,
            "Salvage Flare",
          );
          notifyFortuneBeaconCoins(
            ctx.run,
            ctx.state,
            ctx.config,
            gained,
            ctx.events,
          );
        },
        { respectFatigue: true },
      );
    },
  }),

  defineBeacon({
    id: "vesper_beacon",
    name: "Vesper Beacon",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On piece in a scored line: {base:+4 / +6 / +8 / +10 Base} for each piece in Hand sharing its Material.",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    visual: {
      icon: "i-material-symbols-nightlight",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-mizu",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, cell, piece) {
      const mats: MaterialId[] = [];
      const mat = getEffectiveMaterial(piece);
      if (mat) mats.push(mat);
      const mirrored = getMirroredMaterialForCell(ctx.state, cell);
      if (mirrored && !mats.includes(mirrored)) mats.push(mirrored);
      if (mats.length === 0) return;
      const matchingInHand = ctx.state.hand.filter(
        (h) => h !== null && getMaterialMatches(h, mats),
      ).length;
      if (matchingInHand <= 0) return;
      const perMatch = pickLevelValue([4, 6, 8, 10], level);
      ctx.addBase(perMatch * matchingInHand, "Vesper Beacon");
    },
  }),
];
