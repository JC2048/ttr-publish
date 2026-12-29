import { tryNegateBossSealCrackLock } from "../engine/effects";
import { defineBossRule } from "../engine/factories";
import { pickRandom } from "../engine/rng";

// 18 Minor Bosses (non-multiples of 12) + 7 Major Bosses (multiples of 12).
export const BOSS_RULES = [
  // =========================================================================
  // MINOR BOSSES (18)
  // =========================================================================
  defineBossRule({
    id: "gatekeeper",
    name: "Gatekeeper",
    bossClass: "minor",
    description:
      "Seals {count:1} random non-center cell until your first scored line clear.",
    keywords: [],
    tags: ["boss", "center", "minor"],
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
      const NON_CENTER = [0, 1, 2, 3, 5, 6, 7, 8] as const;
      const cell = pickRandom(NON_CENTER, ctx.rngState) ?? 0;
      ctx.state.sealedCells = [cell];
      ctx.events.push({
        type: "BOSS_EVENT",
        bossRule: "gatekeeper",
        message: `Cell ${cell} sealed until 1st clear!`,
        cell,
      });
    },
  }),
  defineBossRule({
    id: "dampener",
    name: "Dampener",
    bossClass: "minor",
    description: "Horizontal and vertical lines deal {mult:25%} damage.",
    keywords: [],
    tags: ["boss", "minor"],
    visual: {
      icon: "i-material-symbols-south-east",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    getLineGlobalMult(line) {
      return line.isDiagonal ? 1 : 0.25;
    },
  }),
  defineBossRule({
    id: "tollbooth",
    name: "Tollbooth",
    bossClass: "minor",
    description:
      "Tiles cost {coins:$1} to fire when scoring (suppressed if under {coins:$1}).",
    keywords: [],
    tags: ["boss", "coins", "minor", "tile"],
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
    description: "{plain_piece:Plain} pieces cannot trigger beacons.",
    keywords: ["plain"],
    tags: ["beacon", "boss", "minor", "plain"],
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
      "When enemy scores a line, destroys the last {volatile:volatile} piece in your tray.",
    keywords: ["volatile"],
    tags: ["boss", "minor", "tray", "volatile"],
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
      "{advance:Advance} and {stagger:stagger} are {count:50%} effective.",
    keywords: ["advance", "stagger"],
    tags: ["advance", "boss", "minor", "stagger"],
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
    description:
      "You can only trigger {count:1} line per piece placement and cannot {fork:fork}.",
    keywords: ["fork"],
    tags: ["boss", "fork", "minor"],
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
      "Playing a trick costs {coins:$2} (disabled if under {coins:$2}).",
    keywords: [],
    tags: ["boss", "coins", "minor", "trick"],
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
      "After scoring, if the finishing piece carries a material or engraving, both are permanently removed.",
    keywords: [],
    tags: ["boss", "engraving", "material", "minor"],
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
      "The first (top-leftmost) piece in any scored line has its engraving {disabled:disabled}.",
    keywords: ["disabled"],
    tags: ["boss", "disabled", "engraving", "minor"],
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
    description: "{discard:Discard} is disabled for this combat.",
    keywords: ["discard"],
    tags: ["boss", "discard", "minor"],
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
    description: "All in-combat rewards are reduced to {coins:$0}.",
    keywords: [],
    tags: ["boss", "coins", "minor"],
    zeroesCombatCoins: true,
    visual: {
      icon: "i-material-symbols-account-balance",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),

  defineBossRule({
    id: "sovereign",
    name: "Sovereign",
    bossClass: "minor",
    description:
      "{trigger:Once:} hits dealing more than {count:10×} Boss HP are negated and lock {count:1} random charm until {wipe:wipe}.",
    keywords: ["wipe"],
    tags: ["boss", "charm", "minor", "wipe"],
    sovereignNegateOverkillMult: 10,
    visual: {
      icon: "i-material-symbols-workspace-premium",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "auditor",
    name: "Auditor",
    bossClass: "minor",
    description:
      "{wipe:Wipes} deal {dmg:0%} Boss damage and steal up to {coins:$3}.",
    keywords: ["wipe"],
    tags: ["boss", "coins", "minor", "wipe"],
    wipeBossPctOverride: 0,
    visual: {
      icon: "i-material-symbols-receipt-long",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-yamabuki",
    },
  }),
  defineBossRule({
    id: "rotator",
    name: "The Rotator",
    bossClass: "minor",
    description:
      "After every scored line clear, remaining pieces rotate {count:90°} clockwise (tiles and beacons stay fixed).",
    keywords: [],
    tags: ["beacon", "boss", "minor", "tile"],
    rotatesBoardOnClear: true,
    visual: {
      icon: "i-material-symbols-rotate-right",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
  }),
  defineBossRule({
    id: "bastion",
    name: "The Bastion",
    bossClass: "minor",
    description: "Boss max HP is {dmg:2×} normal.",
    keywords: [],
    tags: ["boss", "minor"],
    hpMult: 2,
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "pacemaker",
    name: "The Pacemaker",
    bossClass: "minor",
    description:
      "Enemy speed {dmg:+20%} and starts combat at {count:50%} action gauge.",
    keywords: [],
    tags: ["boss", "minor", "speed"],
    enemySpeedPctBonus: 0.2,
    enemyStartGauge: 50,
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
  }),
  defineBossRule({
    id: "shroud",
    name: "The Shroud",
    bossClass: "minor",
    description: "All installed tiles are {disabled:disabled} until a {wipe:wipe} occurs.",
    keywords: ["disabled", "wipe"],
    tags: ["boss", "disabled", "minor", "tile", "wipe"],
    disablesTilesUntilWipe: true,
    visual: {
      icon: "i-material-symbols-visibility-off",
      bgClass: "bg-np-kuwazome/85",
      borderClass: "border-np-ainezumi",
      iconColorClass: "text-np-shironezumi",
    },
  }),

  // =========================================================================
  // MAJOR BOSSES (7 — Multiples of 12: R12, R24, R36, ...)
  // =========================================================================
  defineBossRule({
    id: "fracture",
    name: "Fracture",
    bossClass: "major",
    description:
      "{count:1} random cleared cell locks after each line clear until the next {wipe:wipe} (max {count:2}).",
    keywords: ["wipe"],
    tags: ["boss", "major", "wipe"],
    visual: {
      icon: "i-material-symbols-broken-image",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
    onLineCleared(ctx) {
      if (ctx.state.crackedCells.length >= 2) return;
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
            "Lock",
          )
        )
          return;
        ctx.state.crackedCells.push(picked);
        ctx.events.push({
          type: "BOSS_EVENT",
          bossRule: "fracture",
          message: `Cell ${picked} locked until Wipe`,
          cell: picked,
        });
      }
    },
  }),
  defineBossRule({
    id: "eclipse",
    name: "The Eclipse",
    bossClass: "major",
    description:
      "Each {retrigger:retrigger} reduces final line damage by {dmg:5%} (min {dmg:1%} damage).",
    keywords: ["retrigger"],
    tags: ["boss", "major", "retrigger"],
    retriggerDamagePenaltyPct: 0.05,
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
      "Enemy speed {count:+15%} after every scored line clear (resets on {wipe:wipe}). {wipe:Wipes} deal {dmg:0%} Boss damage.",
    keywords: ["wipe"],
    tags: ["boss", "major", "speed", "wipe"],
    wipeBossPctOverride: 0,
    speedGainPerClear: 0.15,
    visual: {
      icon: "i-material-symbols-hourglass-bottom",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-mizu",
      iconColorClass: "text-np-mizu",
    },
  }),
  defineBossRule({
    id: "monolith",
    name: "The Monolith",
    bossClass: "major",
    description: "Boss max HP is {dmg:4×} normal.",
    keywords: [],
    tags: ["boss", "major"],
    hpMult: 4,
    visual: {
      icon: "i-material-symbols-account-balance",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-enji",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  defineBossRule({
    id: "crucible",
    name: "The Crucible",
    bossClass: "major",
    description:
      "{trigger:Hits dealing more than} {count:10×} {trigger:Boss max HP:} cap damage to {dmg:25%} of Boss max HP and take {dmg:1 HP} damage.",
    keywords: [],
    tags: ["boss", "major"],
    overkillCapThresholdMult: 10,
    overkillCapDamagePct: 0.25,
    overkillCapPlayerDmg: 1,
    visual: {
      icon: "i-material-symbols-local-fire-department",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-kohaku",
    },
  }),
  defineBossRule({
    id: "saboteur",
    name: "The Saboteur",
    bossClass: "major",
    description:
      "After scoring, {disabled:disables} {count:1} piece from each scored line for the rest of the round.",
    keywords: ["disabled"],
    tags: ["boss", "disabled", "major"],
    disablesOnePiecePerScoredLine: true,
    visual: {
      icon: "i-material-symbols-block",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-imayoh",
      iconColorClass: "text-np-imayoh",
    },
  }),
  defineBossRule({
    id: "tithe",
    name: "The Tithe",
    bossClass: "major",
    description:
      "{disabled:Disables} {count:1} random charm at combat start; changes after each scored line.",
    keywords: ["disabled"],
    tags: ["boss", "charm", "disabled", "major"],
    titheRotatesDisabledCharm: true,
    visual: {
      icon: "i-material-symbols-lock",
      bgClass: "bg-np-kachi/95",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
  }),
];
