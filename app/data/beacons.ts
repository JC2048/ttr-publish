import {
  addEnemySpeedSlowPct,
  advancePlayerGauge,
} from "../engine/actionGauge";
import {
  addCoins,
  gainCharge,
  getEffectiveMaterial,
  getMaterialMatches,
  getMaterialMatchesAt,
  getMirroredMaterialForCell,
  isFullCharge,
  notifyFortuneBeaconCoins,
  spendCharge,
  withPerRoundCap,
} from "../engine/effects";
import { defineBeacon } from "../engine/factories";
import { STANDARD_LINES, type MaterialId } from "../engine/types";

function pickLevelValue<T>(table: readonly T[], level: number): T {
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(level) - 1));
  return table[idx]!;
}

const RADIANT_STYLE = {
  bgClass: "bg-np-kuwazome/90",
  borderClass: "border-np-imayoh",
  iconColorClass: "text-np-imayoh",
} as const;

const VANGUARD_STYLE = {
  bgClass: "bg-np-noshime/90",
  borderClass: "border-np-sora",
  iconColorClass: "text-np-sora",
} as const;

const KINETIC_STYLE = {
  bgClass: "bg-np-onando/90",
  borderClass: "border-np-rokusyoh",
  iconColorClass: "text-np-rokusyoh",
} as const;

const FORTUNE_STYLE = {
  bgClass: "bg-np-kyara/90",
  borderClass: "border-np-yamabuki",
  iconColorClass: "text-np-yamabuki",
} as const;

const VOLTAIC_STYLE = {
  bgClass: "bg-np-tetsukon/90",
  borderClass: "border-np-fuji",
  iconColorClass: "text-np-fuji",
} as const;

const TYPELESS_STYLE = {
  bgClass: "bg-np-sumi/90",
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
      "On Neon piece scored on line: {mult:+4 / +6 / +8 / +10 Mult}.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-flare",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level, _cell, piece) {
      if (getEffectiveMaterial(piece) !== "neon") return;
      ctx.addMult(pickLevelValue([4, 6, 8, 10], level), "Momentum Flare");
    },
  }),
  defineBeacon({
    id: "ember_sconce",
    name: "Ember Sconce",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On piece scored: {mult:+1 / +1.5 / +2 / +2.5 Mult} per enhancement (Material or Engraving) on that piece.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onScorePiece(ctx, _lineId, _item, level) {
      const enhCount =
        (getEffectiveMaterial(ctx.piece) ? 1 : 0) +
        (ctx.piece.engraving ? 1 : 0);
      if (enhCount <= 0) return;
      const perEnh = pickLevelValue([1, 1.5, 2, 2.5], level);
      ctx.addMult(Number((perEnh * enhCount).toFixed(2)), "Ember Sconce");
    },
  }),
  defineBeacon({
    id: "capacitor_beam",
    name: "Capacitor Beam",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On piece scored on line: {mult:+0.5 / +1 / +1.5 / +2 Mult} per {count:2} Charge held (floored).",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-electric-bolt",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-fuji",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level) {
      const perCharge = pickLevelValue([0.5, 1, 1.5, 2], level);
      const total = Number(
        (perCharge * Math.floor(ctx.state.charge / 2)).toFixed(2),
      );
      if (total > 0) ctx.addMult(total, "Capacitor Beam");
    },
  }),
  defineBeacon({
    id: "harmonic_lantern",
    name: "Harmonic Lantern",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On piece scored: {mult:+X Mult} (from growth). On line trigger: If all {count:3} pieces have a Material OR all {count:3} pieces have an Engraving, permanently gain {mult:+1 / +1.5 / +2 / +2.5 Mult}.",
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
    onScorePiece(ctx, _lineId, item) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      if (m > 0) ctx.addMult(m, "Harmonic Lantern");
    },
    onScoreLine(ctx, item, level) {
      const m =
        typeof item.runtime.bonusMult === "number" ? item.runtime.bonusMult : 0;
      const allMat = ctx.pieces.every((p) =>
        Boolean(getEffectiveMaterial(p.piece)),
      );
      const allEng = ctx.pieces.every((p) => Boolean(p.piece.engraving));
      if (
        !ctx.state.fatigueActive &&
        ctx.pieces.length === 3 &&
        (allMat || allEng)
      ) {
        const gain = pickLevelValue([1, 1.5, 2, 2.5], level);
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
  defineBeacon({
    id: "supernova_spire",
    name: "Supernova Spire",
    beaconCategory: "radiant",
    category: "Radiant · Mult",
    description:
      "On line trigger: Spend all Charge and apply {mult:× 0.25 / 0.5 / 0.75 / 1.0} Mult per charge spent.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-brightness-7",
      bgClass: RADIANT_STYLE.bgClass,
      borderClass: RADIANT_STYLE.borderClass,
      iconColorClass: "text-np-imayoh",
    },
    onScoreLine(ctx, _item, level) {
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        ctx.state.charge,
        ctx.events,
        "Supernova Spire",
        {
          duringScoring: true,
          spendAllUpToCap: true,
        },
      );
      if (spent <= 0) return;
      const step = pickLevelValue([0.25, 0.5, 0.75, 1.0], level);
      const mult = Number((1 + step * spent).toFixed(2));
      ctx.mulMult(mult, "Supernova Spire");
    },
  }),

  // --- Vanguard (6 — Base; Vesper Beacon listed at end) ---
  defineBeacon({
    id: "power_beam",
    name: "Power Beam",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description: "On piece scored on line: {base:+15 / +30 / +45 / +60 Base}.",
    rarity: "common",
    cost: 2,
    copyable: true,
    visual: {
      icon: "i-material-symbols-wb-sunny",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level) {
      ctx.addBase(pickLevelValue([15, 30, 45, 60], level), "Power Beam");
    },
  }),
  defineBeacon({
    id: "anvil_beacon",
    name: "Anvil Beacon",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On piece scored: Spend {count:1} Charge (once per piece per line) to grant {base:+10 / +20 / +30 / +40 Base} on every trigger of that piece.",
    rarity: "common",
    cost: 2,
    copyable: false,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-hardware",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onScorePiece(ctx, lineId, item, level) {
      const paidKey = `anvil_paid_${item.uid}_${lineId}_c${ctx.cell}_s${ctx.state.scoringSessions}`;
      if (!ctx.state.capUsage[paidKey]) {
        if (ctx.state.charge < 1) return;
        const spent = spendCharge(
          ctx.run,
          ctx.state,
          ctx.config,
          1,
          ctx.events,
          "Anvil Beacon",
          {
            duringScoring: true,
            cell: ctx.cell,
          },
        );
        if (spent < 1) return;
        ctx.state.capUsage[paidKey] = 1;
      }
      ctx.addBase(pickLevelValue([10, 20, 30, 40], level), "Anvil Beacon");
    },
  }),
  defineBeacon({
    id: "bastion_lamp",
    name: "Bastion Lamp",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On Enemy piece played: {base:+15 / +30 / +45 / +60 Base} for the rest of the round.",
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
      const gain = pickLevelValue([15, 30, 45, 60], level);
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
      "On line trigger: Permanently gains {base:+8 / +16 / +24 / +32 Base} for {count:3} same-Material or {count:3} different-Material pieces.",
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
        const gain = pickLevelValue([8, 16, 24, 32], level);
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
  defineBeacon({
    id: "monolith_spire",
    name: "Monolith Spire",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On line trigger: Spend all Charge (up to cap): {base:+30 / +60 / +90 / +120 Base} per Charge spent.",
    rarity: "rare",
    cost: 6,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-account-balance",
      bgClass: VANGUARD_STYLE.bgClass,
      borderClass: VANGUARD_STYLE.borderClass,
      iconColorClass: "text-np-sora",
    },
    onScoreLine(ctx, _item, level) {
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        ctx.state.charge,
        ctx.events,
        "Monolith Spire",
        {
          duringScoring: true,
          spendAllUpToCap: true,
        },
      );
      if (spent <= 0) return;
      const perCharge = pickLevelValue([30, 60, 90, 120], level);
      ctx.addBase(perCharge * spent, "Monolith Spire");
    },
  }),

  // --- Kinetic (5 — Action) ---
  defineBeacon({
    id: "tailwind_beam",
    name: "Tailwind Beam",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "While ≥ {count:1} player piece sits on this line: increase Player Speed by {count:10 / 15 / 20 / 25}.",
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
        ? { playerSpeed: pickLevelValue([10, 15, 20, 25], level) }
        : {};
    },
  }),
  defineBeacon({
    id: "strobe_flare",
    name: "Strobe Flare",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "On piece scored on line: Slow Enemy Speed by {dmg:2% / 4% / 6% / 8%} per Charge held until Enemy's next move.",
    rarity: "common",
    cost: 2,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-flash-on",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, _item, level) {
      const perCharge = pickLevelValue([0.02, 0.04, 0.06, 0.08], level);
      const totalPct = perCharge * ctx.state.charge;
      if (totalPct > 0) {
        addEnemySpeedSlowPct(ctx.state, totalPct, ctx.events, "Strobe Flare");
      }
    },
  }),
  defineBeacon({
    id: "tripwire_lantern",
    name: "Tripwire Lantern",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "On Enemy piece played: Advance action {count:10% / 15% / 20% / 25%}.",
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
      const pct = pickLevelValue([10, 15, 20, 25], level);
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
  defineBeacon({
    id: "pulse_spire",
    name: "Pulse Spire",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "On line trigger: Advance action {count:25% / 50% / 75% / 100%}. If Charge ≥ {count:3}, spend {count:3} Charge to gain {count:+1} extra turn.",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-replay",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-mizu",
    },
    onScoreLine(ctx, _item, level) {
      const pct = pickLevelValue([25, 50, 75, 100], level);
      advancePlayerGauge(
        ctx.state,
        pct,
        ctx.config,
        ctx.events,
        "Pulse Spire",
        {
          fromLineScore: true,
          run: ctx.run,
        },
      );
      if (ctx.state.charge >= 3) {
        const spent = spendCharge(
          ctx.run,
          ctx.state,
          ctx.config,
          3,
          ctx.events,
          "Pulse Spire",
          { duringScoring: true },
        );
        if (spent >= 3) {
          ctx.state.queuedPlayerTurns += 1;
          ctx.events.push({
            type: "TRIGGER_BADGE",
            source: "Pulse Spire",
            label: "+1 Extra Turn!",
            tone: "count",
            value: 1,
          });
        }
      }
    },
  }),
  defineBeacon({
    id: "chrono_lighthouse",
    name: "Chrono Lighthouse",
    beaconCategory: "kinetic",
    category: "Kinetic · Action",
    description:
      "Once: On piece played at Full Charge: Spend Full Charge to Advance action {count:40% / 80% / 120% / 160%} and {count:+10 / +20 / +30 / +40} Player Speed this round. (Reset: Round)",
    rarity: "rare",
    cost: 6,
    copyable: false,
    usesCharge: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: "i-material-symbols-hourglass-top",
      bgClass: KINETIC_STYLE.bgClass,
      borderClass: KINETIC_STYLE.borderClass,
      iconColorClass: "text-np-rokusyoh",
    },
    onPiecePlaced(ctx, _lineId, item, level) {
      if (item.runtime.usedThisRound) return;
      if (!isFullCharge(ctx.state, ctx.config)) return;
      const spent = spendCharge(
        ctx.run,
        ctx.state,
        ctx.config,
        ctx.state.charge,
        ctx.events,
        "Chrono Lighthouse",
        {
          duringScoring: false,
          spendAllUpToCap: true,
          cell: ctx.cell,
        },
      );
      if (spent <= 0) return;
      item.runtime.usedThisRound = true;
      const pct = pickLevelValue([40, 80, 120, 160], level);
      const spd = pickLevelValue([10, 20, 30, 40], level);
      ctx.state.playerBonusSpeedThisRound =
        (ctx.state.playerBonusSpeedThisRound ?? 0) + spd;
      advancePlayerGauge(
        ctx.state,
        pct,
        ctx.config,
        ctx.events,
        "Chrono Lighthouse",
        {
          cell: ctx.cell,
          run: ctx.run,
        },
      );
      ctx.events.push({
        type: "TRIGGER_BADGE",
        source: "Chrono Lighthouse",
        label: `+${spd} Speed`,
        cell: ctx.cell,
        tone: "count",
      });
    },
  }),

  // --- Fortune (3 — Currency) ---
  defineBeacon({
    id: "toll_lantern",
    name: "Toll Lantern",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "Limit: {count:3}: On Enemy piece played: Gain {coins:$1 / $2 / $3 / $3}. (Reset: Round; Lv 4 uncapped)",
    rarity: "common",
    cost: 2,
    copyable: false,
    visual: {
      icon: "i-material-symbols-toll",
      bgClass: FORTUNE_STYLE.bgClass,
      borderClass: FORTUNE_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      if (ctx.state.fatigueActive) return;
      const payout = pickLevelValue([1, 2, 3, 3], level);
      if (level >= 4) {
        const gained = addCoins(ctx.state, payout, ctx.events, "Toll Lantern");
        notifyFortuneBeaconCoins(
          ctx.run,
          ctx.state,
          ctx.config,
          gained,
          ctx.events,
        );
        return;
      }
      const cap = pickLevelValue([3, 6, 9, Infinity], level);
      const key = `toll_${item.uid}`;
      const used = ctx.state.capUsage[key] ?? 0;
      const allowed = Math.min(payout, Math.max(0, cap - used));
      if (allowed <= 0) return;
      ctx.state.capUsage[key] = used + allowed;
      const gained = addCoins(ctx.state, allowed, ctx.events, "Toll Lantern");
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
      "Once: On Volatile cleared: Gain {coins:$2 / $4 / $6 / $8}. (Reset: Round)",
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
          const payout = pickLevelValue([2, 4, 6, 8], level);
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
    id: "gilded_lantern",
    name: "Gilded Lantern",
    beaconCategory: "fortune",
    category: "Fortune · Currency",
    description:
      "Once: On piece scored on line: Gain {coins:$2 / $4 / $6 / $6}. If Charge ≥ {count:3}, spend {count:2 / 2 / 2 / 1} Charge to double. (Reset: Round)",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-paid",
      bgClass: FORTUNE_STYLE.bgClass,
      borderClass: FORTUNE_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPieceScoredOnLine(ctx, _lineId, item, level) {
      withPerRoundCap(
        ctx.state,
        `gilded_lantern_${item.uid}`,
        1,
        () => {
          let payout = pickLevelValue([2, 4, 6, 6], level);
          const spendCost = level >= 4 ? 1 : 2;
          if (ctx.state.charge >= 3) {
            const spent = spendCharge(
              ctx.run,
              ctx.state,
              ctx.config,
              spendCost,
              ctx.events,
              "Gilded Lantern",
              { duringScoring: true },
            );
            if (spent >= spendCost) payout *= 2;
          }
          const gained = addCoins(
            ctx.state,
            payout,
            ctx.events,
            "Gilded Lantern",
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

  // --- Voltaic (4 — Charge; Lv 1 / Lv 2, Lv 3 via Crowning) ---
  defineBeacon({
    id: "dynamo_beam",
    name: "Dynamo Beam",
    beaconCategory: "voltaic",
    category: "Voltaic · Charge",
    description:
      "Limit: {count:1 / 2 / 3 / 4}: On piece scored on line: {charge:+1 Charge}. (Reset: Scoring)",
    rarity: "common",
    cost: 2,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-battery-charging-full",
      bgClass: VOLTAIC_STYLE.bgClass,
      borderClass: VOLTAIC_STYLE.borderClass,
      iconColorClass: "text-np-wakatake",
    },
    onPieceScoredOnLine(ctx, _lineId, item, level) {
      const cap = pickLevelValue([1, 2, 3, 4], level);
      const key = `dynamo_beam_${item.uid}_s${ctx.state.scoringSessions}`;
      withPerRoundCap(ctx.state, key, cap, () => {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, "Dynamo Beam", {
          run: ctx.run,
        });
      });
    },
  }),
  defineBeacon({
    id: "static_lantern",
    name: "Static Lantern",
    beaconCategory: "voltaic",
    category: "Voltaic · Charge",
    description:
      "Limit: {count:2 / 3 / 4}: On piece played: {charge:+1 Charge}. (Reset: Round)",
    rarity: "common",
    cost: 2,
    copyable: false,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-offline-bolt",
      bgClass: VOLTAIC_STYLE.bgClass,
      borderClass: VOLTAIC_STYLE.borderClass,
      iconColorClass: "text-np-yamabuki",
    },
    onPiecePlaced(ctx, _lineId, item, level) {
      const cap = pickLevelValue([2, 3, 4], level);
      withPerRoundCap(ctx.state, `static_lantern_${item.uid}`, cap, () => {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, "Static Lantern", {
          cell: ctx.cell,
          run: ctx.run,
        });
      });
    },
  }),
  defineBeacon({
    id: "siphon_flare",
    name: "Siphon Flare",
    beaconCategory: "voltaic",
    category: "Voltaic · Charge",
    description:
      "Once: On Enemy piece played: {charge:+1 / +1 / +2 Charge}. (Reset: Scoring; Lv 2+ uncapped)",
    rarity: "common",
    cost: 2,
    copyable: false,
    usesCharge: true,
    initRuntime: () => ({ usedSinceScore: false }),
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: VOLTAIC_STYLE.bgClass,
      borderClass: VOLTAIC_STYLE.borderClass,
      iconColorClass: "text-np-imayoh",
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      if (level <= 1 && item.runtime.usedSinceScore) return;
      const amount = level >= 3 ? 2 : 1;
      gainCharge(ctx.state, ctx.config, amount, ctx.events, "Siphon Flare", {
        cell: ctx.cell,
        run: ctx.run,
      });
      if (level <= 1) {
        item.runtime.usedSinceScore = true;
      }
    },
  }),
  defineBeacon({
    id: "arc_spire",
    name: "Arc Spire",
    beaconCategory: "voltaic",
    category: "Voltaic · Charge",
    description:
      "Limit: {count:2 / 3 / 4}: On Copper piece scored: {charge:+1 Charge}. (Reset: Line score)",
    rarity: "uncommon",
    cost: 3,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: "i-material-symbols-cable",
      bgClass: VOLTAIC_STYLE.bgClass,
      borderClass: VOLTAIC_STYLE.borderClass,
      iconColorClass: "text-np-usugaki",
    },
    onScorePiece(ctx, lineId, item, level) {
      if (!getMaterialMatchesAt(ctx.state, ctx.cell, ctx.piece, ["copper"]))
        return;
      const cap = pickLevelValue([2, 3, 4], level);
      const key = `arc_spire_${item.uid}_${lineId}_s${ctx.state.scoringSessions}`;
      withPerRoundCap(ctx.state, key, cap, () => {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, "Arc Spire", {
          cell: ctx.cell,
          run: ctx.run,
        });
      });
    },
  }),
  defineBeacon({
    id: "vesper_beacon",
    name: "Vesper Beacon",
    beaconCategory: "vanguard",
    category: "Vanguard · Base",
    description:
      "On piece scored on line: {base:+10 / +15 / +20 / +25 Base} for each piece in Hand sharing its Material.",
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
      const perMatch = pickLevelValue([10, 15, 20, 25], level);
      ctx.addBase(perMatch * matchingInHand, "Vesper Beacon");
    },
  }),
];
