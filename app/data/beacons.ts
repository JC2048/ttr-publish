import { advancePlayerGauge, staggerEnemyGauge } from "../engine/actionGauge";
import {
  addCoins,
  getEffectiveMaterial,
  getMaterialMatches,
  getMaterialMatchesAt,
  getMirroredMaterialForCell,
  isPlainPiece,
  notifyFortuneBeaconCoins,
  withPerRoundCap,
} from "../engine/effects";
import { defineBeacon, getBeaconDef } from "../engine/factories";
import { LINE_ORDER, STANDARD_LINES, type MaterialId } from "../engine/types";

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
      "Positive chance rolls on this line roll {count:2 / 3 / 4 / 5}× (keep best).",
    keywords: [],
    tags: ["beacon", "chance", "typeless", "uncommon", "utility"],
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

  // --- Radiant (3 — Mult) ---
  defineBeacon({
    id: "momentum_flare",
    name: "Momentum Flare",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "{neon:Neon} {trigger:scored on this line:} {mult:+2 / +3 / +4 / +5 mult}.",
    keywords: ["neon"],
    tags: ["beacon", "common", "mult", "neon", "radiant"],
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
      "{trigger:Piece scored on this line:} {mult:+1 / +1.5 / +2 / +2.5 mult} per {material:material} or {engraving:engraving} on it.",
    keywords: ["material", "engraving"],
    tags: ["beacon", "common", "engraving", "material", "mult", "radiant"],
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
        (getEffectiveMaterial(piece) ? 1 : 0) + (piece.engraving ? 1 : 0);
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
      "{trigger:Line scored:} {mult:+ this beacon's mult}. If all {count:3} have {material:materials} or all {count:3} have {engraving:engravings}, permanently {mult:+0.5 / +1 / +1.5 / +2 mult}.",
    keywords: ["material", "engraving"],
    tags: [
      "beacon",
      "engraving",
      "growth",
      "material",
      "mult",
      "radiant",
      "uncommon",
    ],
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
      if (ctx.pieces.length === 3 && (allMat || allEng)) {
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

  // --- Vanguard (4 — Base) ---
  defineBeacon({
    id: "power_beam",
    name: "Power Beam",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "{trigger:Piece scored on this line:} {base:+8 / +12 / +16 / +20 base} ({count:2×} if finishing piece).",
    keywords: [],
    tags: ["base", "beacon", "common", "vanguard"],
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
      "{trigger:Enemy piece placed here:} this beacon gains {base:+10 / +15 / +20 / +25 base} this round.",
    keywords: [],
    tags: ["base", "beacon", "common", "vanguard"],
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
      "{trigger:Line scored:} {base:+X base}. If {count:3} same or {count:3} different {material:materials}, permanently {base:+6 / +12 / +18 / +24 base}.",
    keywords: ["material"],
    tags: ["base", "beacon", "growth", "material", "uncommon", "vanguard"],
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
      if (ctx.pieces.length < 3) return;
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

  // --- Kinetic (2 — Action) ---
  defineBeacon({
    id: "tailwind_beam",
    name: "Tailwind Beam",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "{trigger:While your piece is on this line:} {count:+3 / +6 / +9 / +12} speed.",
    keywords: [],
    tags: ["action", "beacon", "common", "kinetic", "speed"],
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
      return hasX ? { playerSpeed: pickLevelValue([3, 6, 9, 12], level) } : {};
    },
  }),
  defineBeacon({
    id: "tripwire_lantern",
    name: "Tripwire Lantern",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "{trigger:Enemy piece placed here:} {advance:advance} {count:8 / 16 / 24 / 32}%.",
    keywords: ["advance"],
    tags: ["action", "advance", "beacon", "common", "kinetic"],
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
      const pct = pickLevelValue([8, 16, 24, 32], level);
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

  // --- Fortune (2 — Currency) ---
  defineBeacon({
    id: "toll_lantern",
    name: "Toll Lantern",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "{trigger:Enemy piece placed here:} {coins:+$1 / $1 / $2 / $3} (resets on enemy line).",
    keywords: [],
    tags: ["beacon", "coins", "common", "currency", "fortune"],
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
      "{trigger:First} {volatile:volatile} {trigger:cleared on this line each round:} {coins:+$2 / $3 / $4 / $5}.",
    keywords: ["volatile"],
    tags: ["beacon", "coins", "common", "currency", "fortune", "volatile"],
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
      withPerRoundCap(ctx.state, `salvage_flare_${item.uid}`, 1, () => {
        const payout = pickLevelValue([2, 3, 4, 5], level);
        const gained = addCoins(ctx.state, payout, ctx.events, "Salvage Flare");
        notifyFortuneBeaconCoins(
          ctx.run,
          ctx.state,
          ctx.config,
          gained,
          ctx.events,
        );
      });
    },
  }),

  defineBeacon({
    id: "vesper_beacon",
    name: "Vesper Beacon",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "{trigger:Piece scored on this line:} {base:+4 / +6 / +8 / +10 base} per matching {material:material} in hand.",
    keywords: ["material"],
    tags: ["base", "beacon", "hand", "material", "uncommon", "vanguard"],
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

  // --- v20 Plan B: 8 New Beacons (Task 30b) ---
  defineBeacon({
    id: "solstice_spire",
    name: "Solstice Spire",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "Line scored: {mult:×1.25 / ×1.5 / ×1.75 / ×2.0 mult} if this line is part of a {fork:fork}.",
    keywords: ["fork"],
    tags: ["beacon", "fork", "mult", "radiant", "rare", "xmult"],
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wb-sunny",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx, _item, level) {
      if (ctx.lineCount <= 1) return;
      ctx.mulMult(
        pickLevelValue([1.25, 1.5, 1.75, 2.0], level),
        "Solstice Spire",
      );
    },
  }),
  defineBeacon({
    id: "cinder_lantern",
    name: "Cinder Lantern",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "Piece scored on this line: {mult:+2 / +3 / +4 / +5 mult} if it is a {plain_piece:plain} piece or {volatile:volatile}.",
    keywords: ["plain", "volatile"],
    tags: ["beacon", "common", "mult", "plain", "radiant", "volatile"],
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-lightbulb",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, _cell, piece) {
      if (!isPlainPiece(piece) && !piece.isVolatile) return;
      ctx.addMult(pickLevelValue([2, 3, 4, 5], level), "Cinder Lantern");
    },
  }),
  // ON HOLD — may receive changes later: sentinel_beam
  // defineBeacon({
  //   id: "sentinel_beam",
  //   name: "Sentinel Beam",
  //   beaconCategory: "vanguard",
  //   category: "Vanguard · Base",
  //   description:
  //     "Piece scored on this line: {base:+10 / +20 / +30 / +40 base} if it is {protected:protected}.",
  //   keywords: ["protected"],
  //   tags: ["base", "beacon", "common", "protected", "vanguard"],
  //   rarity: "common",
  //   cost: 2,
  //   copyable: true,
  //   visual: {
  //     icon: "i-material-symbols-shield",
  //     bgClass: VANGUARD_STYLE.bgClass,
  //     borderClass: VANGUARD_STYLE.borderClass,
  //     iconColorClass: "text-np-fuji",
  //   },
  //   onPieceScoredOnLine(ctx, _lineId, _item, level, _cell, piece) {
  //     if (!piece.protected) return;
  //     ctx.addBase(pickLevelValue([10, 20, 30, 40], level), "Sentinel Beam");
  //   },
  // }),
  defineBeacon({
    id: "citadel_spire",
    name: "Citadel Spire",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "Line scored: {base:+15 / +30 / +45 / +60 base} per empty cell on the board.",
    keywords: [],
    tags: ["base", "beacon", "board", "rare", "vanguard"],
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-castle",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx, _item, level) {
      const empty = ctx.state.grid.filter((p) => p === null).length;
      if (empty <= 0) return;
      ctx.addBase(
        empty * pickLevelValue([15, 30, 45, 60], level),
        "Citadel Spire",
      );
    },
  }),
  defineBeacon({
    id: "snare_flare",
    name: "Snare Flare",
    beaconCategory: "kinetic",
    category: "Kinetic · Tempo",
    description:
      "Piece scored on this line: {stagger:stagger} enemy {count:2.5% / 5% / 7.5% / 10%}.",
    keywords: ["stagger"],
    tags: ["beacon", "common", "kinetic", "stagger", "tempo"],
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-electric-bolt",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-mizu",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, cell) {
      staggerEnemyGauge(
        ctx.state,
        pickLevelValue([2.5, 5, 7.5, 10], level),
        ctx.events,
        "Snare Flare",
        cell,
      );
    },
  }),
  defineBeacon({
    id: "chrono_lighthouse",
    name: "Chrono Lighthouse",
    beaconCategory: "kinetic",
    category: "Kinetic · Tempo",
    description:
      "First line scored here each round: {advance:advance} {count:40% / 70% / 100% / 130%} and gain {count:+10 / +15 / +20 / +25} speed this round.",
    keywords: ["advance"],
    tags: ["advance", "beacon", "kinetic", "rare", "speed", "tempo"],
    rarity: "rare",
    cost: 6,
    copyable: false,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-hourglass-bottom",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx, item, level) {
      if (item.runtime.usedThisRound) return;
      item.runtime.usedThisRound = true;
      const aa = pickLevelValue([40, 70, 100, 130], level);
      const spd = pickLevelValue([10, 15, 20, 25], level);
      advancePlayerGauge(
        ctx.state,
        aa,
        ctx.config,
        ctx.events,
        "Chrono Lighthouse",
        { fromLineScore: true, run: ctx.run },
      );
      ctx.state.playerBonusSpeedThisRound =
        (ctx.state.playerBonusSpeedThisRound ?? 0) + spd;
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Chrono Lighthouse",
        label: `+${spd} Speed`,
        value: spd,
        tone: "count",
      });
    },
  }),
  defineBeacon({
    id: "gilded_spire",
    name: "Gilded Spire",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "Line scored: gain {coins:+$1 / +$2 / +$3 / +$4} per {gold:gold} piece in the line or {fortune:fortune} beacon active (1/round, max {coins:$8}).",
    keywords: ["gold"],
    tags: ["beacon", "coins", "currency", "fortune", "gold", "rare"],
    rarity: "rare",
    cost: 6,
    copyable: true,
    visual: {
      icon: "i-material-symbols-account-balance",
      bgClass: FORTUNE_STYLE.bgClass,
      borderClass: FORTUNE_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onScoreLine(ctx, item, level) {
      withPerRoundCap(ctx.state, `gilded_spire_${item.uid}`, 1, () => {
        const goldInLine = ctx.pieces.filter((p) =>
          getMaterialMatchesAt(ctx.state, p.cell, p.piece, ["gold"]),
        ).length;
        const fortuneBeacons = LINE_ORDER.filter((lineId) => {
          const b = ctx.state.beacons[lineId];
          return b && getBeaconDef(b.defId)?.beaconCategory === "fortune";
        }).length;
        const perCount = pickLevelValue([1, 2, 3, 4], level);
        const payout = Math.min(8, (goldInLine + fortuneBeacons) * perCount);
        if (payout <= 0) return;
        const gained = addCoins(ctx.state, payout, ctx.events, "Gilded Spire");
        notifyFortuneBeaconCoins(
          ctx.run,
          ctx.state,
          ctx.config,
          gained,
          ctx.events,
        );
      });
    },
  }),
  // ON HOLD — may receive changes later: warding_light
  // defineBeacon({
  //   id: "warding_light",
  //   name: "Warding Light",
  //   beaconCategory: "typeless",
  //   category: "Typeless · Survival",
  //   description:
  //     "First {count:1 / 1 / 2 / 3} pieces placed on this line each round become {protected:protected}.",
  //   keywords: ["protected"],
  //   tags: ["beacon", "protected", "survival", "typeless", "uncommon"],
  //   rarity: "uncommon",
  //   cost: 3,
  //   copyable: false,
  //   visual: {
  //     icon: "i-material-symbols-verified-user",
  //     bgClass: TYPELESS_STYLE.bgClass,
  //     borderClass: TYPELESS_STYLE.borderClass,
  //     iconColorClass: "text-np-fuji",
  //   },
  //   onPiecePlaced(ctx, _lineId, item, level) {
  //     const cap = pickLevelValue([1, 1, 2, 3], level);
  //     withPerRoundCap(ctx.state, `warding_light_${item.uid}`, cap, () => {
  //       ctx.piece.protected = true;
  //       ctx.events.push({
  //         type: "TRIGGER_BADGE",
  //         source: "Warding Light",
  //         label: "Protected",
  //         cell: ctx.cell,
  //         tone: "count",
  //       });
  //     });
  //   },
  // }),
];
