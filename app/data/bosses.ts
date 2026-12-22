import { tryNegateBossSealCrackLock } from "../engine/effects";
import { defineBossRule } from "../engine/factories";
import { pickRandom } from "../engine/rng";

// 12 Minor Bosses (non-multiples of 6) + 6 Major Bosses (multiples of 6).
export const BOSS_RULES = [
  // =========================================================================
  // MINOR BOSSES (12)
  // =========================================================================
  defineBossRule({
    id: "gatekeeper",
    name: "Gatekeeper",
    bossClass: "minor",
    description:
      "Center cell (4) is sealed until your first scored line clear.",
    visual: {
      icon: "i-material-symbols-lock",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    onCombatStart(ctx) {
      if (
        tryNegateBossSealCrackLock(
          ctx.run,
          ctx.state,
          ctx.config,
          ctx.events,
          "Seal",
        )
      )
        return;
      ctx.state.sealedCells = [4];
      ctx.events.push({
        type: "BOSS_EVENT",
        bossRule: "gatekeeper",
        message: "Center sealed until 1st clear!",
        cell: 4,
      });
    },
  }),
  defineBossRule({
    id: "dampener",
    name: "Dampener",
    bossClass: "minor",
    description: "Diagonal lines deal {mult:×0.5} total damage.",
    visual: {
      icon: "i-material-symbols-south-east",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    getLineGlobalMult(line) {
      return line.isDiagonal ? 0.5 : 1;
    },
  }),
  defineBossRule({
    id: "tollbooth",
    name: "Tollbooth",
    bossClass: "minor",
    description:
      "Tiles cost {coins:$1} to fire when scoring (suppressed if under {coins:$1}).",
    visual: {
      icon: "i-material-symbols-payments",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineBossRule({
    id: "silencer",
    name: "Silencer",
    bossClass: "minor",
    description: "All-plain X lines do not trigger Beacons.",
    blocksBeaconsOnPlainLine: true,
    visual: {
      icon: "i-material-symbols-volume-off",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "devourer",
    name: "Devourer",
    bossClass: "minor",
    description:
      "When O scores a line, destroys the last Volatile piece in your Tray.",
    visual: {
      icon: "i-material-symbols-pest-control",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    onEnemyLineScored(ctx) {
      if (ctx.state.volatileTray.length > 0) {
        const victim = ctx.state.volatileTray.pop();
        if (victim) {
          ctx.events.push({
            type: "BOSS_EVENT",
            bossRule: "devourer",
            message: "Devoured 1 Volatile piece!",
          });
        }
      }
    },
  }),
  defineBossRule({
    id: "jammer",
    name: "Jammer",
    bossClass: "minor",
    description:
      "Immune to Speed slows (Chilling, Tar Tile, Slow Motion) and Gauge delays.",
    immuneToSlowAndDelay: true,
    visual: {
      icon: "i-material-symbols-signal-wifi-off",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-sora",
      iconColorClass: "text-np-sora",
    },
  }),
  defineBossRule({
    id: "censor",
    name: "Censor",
    bossClass: "minor",
    description: "Fork bonus multiplier is disabled ({mult:×1.0}).",
    suppressesForkBonus: true,
    visual: {
      icon: "i-material-symbols-block",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "nullifier",
    name: "Nullifier",
    bossClass: "minor",
    description:
      "Playing a Trick costs {coins:$2} (disabled if under {coins:$2}).",
    trickCoinCost: 2,
    visual: {
      icon: "i-material-symbols-cancel",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
  }),
  defineBossRule({
    id: "rustmonger",
    name: "Rustmonger",
    bossClass: "minor",
    description:
      "Scoring pieces carrying a Material lose {base:-10 Base} (clamped at {base:0} per piece).",
    materialBasePenalty: 10,
    visual: {
      icon: "i-material-symbols-hardware",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-kohaku",
    },
  }),
  defineBossRule({
    id: "eraser",
    name: "Eraser",
    bossClass: "minor",
    description:
      "The first (top-leftmost) piece in any scored line has its Engraving disabled.",
    disablesFirstEngraving: true,
    visual: {
      icon: "i-material-symbols-ink-eraser",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "miser",
    name: "Miser",
    bossClass: "minor",
    description: "Discard All is disabled for this combat.",
    disablesDiscardAll: true,
    visual: {
      icon: "i-material-symbols-do-not-disturb-on",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineBossRule({
    id: "taxman",
    name: "Taxman",
    bossClass: "minor",
    description: "All in-combat Coin rewards are reduced to {coins:$0}.",
    zeroesCombatCoins: true,
    visual: {
      icon: "i-material-symbols-account-balance",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),

  // =========================================================================
  // MAJOR BOSSES (6 — Multiples of 6: R6, R12, R18, ...)
  // =========================================================================
  defineBossRule({
    id: "fracture",
    name: "Fracture",
    bossClass: "major",
    description:
      "{count:1} random cleared cell cracks after each line clear until the next Board Wipe.",
    visual: {
      icon: "i-material-symbols-broken-image",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    onLineCleared(ctx) {
      const candidates = ctx.clearedPieces
        .map((p) => p.cell)
        .filter(
          (c) =>
            ctx.state.grid[c] === null && !ctx.state.crackedCells.includes(c),
        );
      const picked = pickRandom(candidates, ctx.rngState);
      if (picked !== null) {
        if (
          tryNegateBossSealCrackLock(
            ctx.run,
            ctx.state,
            ctx.config,
            ctx.events,
            "Crack",
          )
        )
          return;
        ctx.state.crackedCells.push(picked);
        ctx.events.push({
          type: "BOSS_EVENT",
          bossRule: "fracture",
          message: `Cell ${picked} cracked until Wipe`,
          cell: picked,
        });
      }
    },
  }),
  defineBossRule({
    id: "sovereign",
    name: "Sovereign",
    bossClass: "major",
    description:
      "Single hits dealing {dmg:40%+} of Boss Max HP lock {count:1} random unlocked Charm until the next Board Wipe.",
    sovereignHpThresholdPct: 0.4,
    visual: {
      icon: "i-material-symbols-workspace-premium",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "auditor",
    name: "Auditor",
    bossClass: "major",
    description:
      "Board Wipes deal {dmg:0%} Boss damage and steal up to {coins:$3}.",
    wipeBossPctOverride: 0,
    visual: {
      icon: "i-material-symbols-receipt-long",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineBossRule({
    id: "rotator",
    name: "The Rotator",
    bossClass: "major",
    description:
      "After every scored line clear, remaining pieces rotate {count:90°} clockwise (Tiles & Beacons stay fixed).",
    rotatesBoardOnClear: true,
    visual: {
      icon: "i-material-symbols-rotate-right",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
  }),
  defineBossRule({
    id: "eclipse",
    name: "The Eclipse",
    bossClass: "major",
    description:
      "External retriggers (Beacons & Charms) are disabled; internal retriggers are capped at {count:1} total per scored line.",
    disablesExternalRetriggers: true,
    internalRetriggerCap: 1,
    visual: {
      icon: "i-material-symbols-dark-mode",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "chronophage",
    name: "Chronophage",
    bossClass: "major",
    description:
      "Increases Enemy speed by {count:+15%} after every scored line clear (resets on Wipe). Board Wipes deal {dmg:0%} Boss damage.",
    wipeBossPctOverride: 0,
    speedGainPerClear: 0.15,
    visual: {
      icon: "i-material-symbols-hourglass-bottom",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
  }),
];
