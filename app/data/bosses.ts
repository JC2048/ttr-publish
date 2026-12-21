import { tryNegateBossSealCrackLock } from '../engine/effects'
import { defineBossRule } from '../engine/factories'
import { pickRandom } from '../engine/rng'

// 12 Minor Bosses (non-multiples of 6) + 6 Major Bosses (multiples of 6).
export const BOSS_RULES = [
  // =========================================================================
  // MINOR BOSSES (12)
  // =========================================================================
  defineBossRule({
    id: 'gatekeeper',
    name: 'Gatekeeper',
    bossClass: 'minor',
    description: 'Center cell (4) is sealed until your first scored line clear.',
    visual: {
      icon: 'i-material-symbols-lock',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-red-500',
      iconColorClass: 'text-red-300'
    },
    onCombatStart(ctx) {
      if (tryNegateBossSealCrackLock(ctx.run, ctx.state, ctx.config, ctx.events, 'Seal')) return
      ctx.state.sealedCells = [4]
      ctx.events.push({ type: 'BOSS_EVENT', bossRule: 'gatekeeper', message: 'Center (4) sealed until 1st clear!', cell: 4 })
    }
  }),
  defineBossRule({
    id: 'dampener',
    name: 'Dampener',
    bossClass: 'minor',
    description: 'Diagonal lines deal {mult:×0.5} total damage.',
    visual: {
      icon: 'i-material-symbols-south-east',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-red-500',
      iconColorClass: 'text-red-300'
    },
    getLineGlobalMult(line) {
      return line.isDiagonal ? 0.5 : 1
    }
  }),
  defineBossRule({
    id: 'tollbooth',
    name: 'Tollbooth',
    bossClass: 'minor',
    description: 'Tiles cost {coins:$1} to fire when scoring (suppressed if under {coins:$1}).',
    visual: {
      icon: 'i-material-symbols-payments',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-amber-500',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineBossRule({
    id: 'silencer',
    name: 'Silencer',
    bossClass: 'minor',
    description: 'All-plain X lines do not trigger Beacons.',
    blocksBeaconsOnPlainLine: true,
    visual: {
      icon: 'i-material-symbols-volume-off',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-rose-500',
      iconColorClass: 'text-rose-300'
    }
  }),
  defineBossRule({
    id: 'devourer',
    name: 'Devourer',
    bossClass: 'minor',
    description: 'When O scores a line, destroys the last Volatile piece in your Tray.',
    visual: {
      icon: 'i-material-symbols-pest-control',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-red-500',
      iconColorClass: 'text-red-300'
    },
    onEnemyLineScored(ctx) {
      if (ctx.state.volatileTray.length > 0) {
        const victim = ctx.state.volatileTray.pop()
        if (victim) {
          ctx.events.push({ type: 'BOSS_EVENT', bossRule: 'devourer', message: 'Devoured 1 Volatile piece!' })
        }
      }
    }
  }),
  defineBossRule({
    id: 'jammer',
    name: 'Jammer',
    bossClass: 'minor',
    description: 'Immune to Speed slows (Chilling, Tar Tile, Slow Motion) and Gauge delays.',
    immuneToSlowAndDelay: true,
    visual: {
      icon: 'i-material-symbols-signal-wifi-off',
      bgClass: 'bg-slate-900',
      borderClass: 'border-sky-500',
      iconColorClass: 'text-sky-300'
    }
  }),
  defineBossRule({
    id: 'censor',
    name: 'Censor',
    bossClass: 'minor',
    description: 'Fork bonus multiplier is disabled ({mult:×1.0}).',
    suppressesForkBonus: true,
    visual: {
      icon: 'i-material-symbols-block',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-pink-500',
      iconColorClass: 'text-pink-300'
    }
  }),
  defineBossRule({
    id: 'nullifier',
    name: 'Nullifier',
    bossClass: 'minor',
    description: 'Playing a Trick costs {coins:$2} (disabled if under {coins:$2}).',
    trickCoinCost: 2,
    visual: {
      icon: 'i-material-symbols-cancel',
      bgClass: 'bg-indigo-950/80',
      borderClass: 'border-indigo-400',
      iconColorClass: 'text-indigo-300'
    }
  }),
  defineBossRule({
    id: 'rustmonger',
    name: 'Rustmonger',
    bossClass: 'minor',
    description: 'Scoring pieces carrying a Material lose {base:-10 Base} (clamped at {base:0} per piece).',
    materialBasePenalty: 10,
    visual: {
      icon: 'i-material-symbols-hardware',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-500',
      iconColorClass: 'text-orange-300'
    }
  }),
  defineBossRule({
    id: 'eraser',
    name: 'Eraser',
    bossClass: 'minor',
    description: 'The first (top-leftmost) piece in any scored line has its Engraving disabled.',
    disablesFirstEngraving: true,
    visual: {
      icon: 'i-material-symbols-ink-eraser',
      bgClass: 'bg-zinc-900',
      borderClass: 'border-slate-400',
      iconColorClass: 'text-slate-200'
    }
  }),
  defineBossRule({
    id: 'miser',
    name: 'Miser',
    bossClass: 'minor',
    description: 'Discard All is disabled for this combat.',
    disablesDiscardAll: true,
    visual: {
      icon: 'i-material-symbols-do-not-disturb-on',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-600',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineBossRule({
    id: 'taxman',
    name: 'Taxman',
    bossClass: 'minor',
    description: 'All in-combat Coin gains are reduced to {coins:$0}.',
    zeroesCombatCoins: true,
    visual: {
      icon: 'i-material-symbols-account-balance',
      bgClass: 'bg-amber-950/90',
      borderClass: 'border-yellow-500',
      iconColorClass: 'text-yellow-300'
    }
  }),

  // =========================================================================
  // MAJOR BOSSES (6 — Multiples of 6: R6, R12, R18, ...)
  // =========================================================================
  defineBossRule({
    id: 'fracture',
    name: 'Fracture',
    bossClass: 'major',
    description: '{count:1} random cleared cell cracks after each line clear until the next Board Wipe.',
    visual: {
      icon: 'i-material-symbols-broken-image',
      bgClass: 'bg-red-950/90',
      borderClass: 'border-orange-500',
      iconColorClass: 'text-orange-300'
    },
    onLineCleared(ctx) {
      const candidates = ctx.clearedPieces
        .map(p => p.cell)
        .filter(c => ctx.state.grid[c] === null && !ctx.state.crackedCells.includes(c))
      const picked = pickRandom(candidates, ctx.rngState)
      if (picked !== null) {
        if (tryNegateBossSealCrackLock(ctx.run, ctx.state, ctx.config, ctx.events, 'Crack')) return
        ctx.state.crackedCells.push(picked)
        ctx.events.push({ type: 'BOSS_EVENT', bossRule: 'fracture', message: `Cell ${picked} cracked until Wipe`, cell: picked })
      }
    }
  }),
  defineBossRule({
    id: 'sovereign',
    name: 'Sovereign',
    bossClass: 'major',
    description: 'Single hits dealing {dmg:40%+} of Boss Max HP lock {count:1} random unlocked Charm until the next Board Wipe.',
    sovereignHpThresholdPct: 0.4,
    visual: {
      icon: 'i-material-symbols-workspace-premium',
      bgClass: 'bg-amber-950/90',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineBossRule({
    id: 'auditor',
    name: 'Auditor',
    bossClass: 'major',
    description: 'Board Wipes deal {dmg:0%} Boss damage and steal up to {coins:$3}.',
    wipeBossPctOverride: 0,
    visual: {
      icon: 'i-material-symbols-receipt-long',
      bgClass: 'bg-red-950/90',
      borderClass: 'border-orange-500',
      iconColorClass: 'text-orange-300'
    }
  }),
  defineBossRule({
    id: 'rotator',
    name: 'The Rotator',
    bossClass: 'major',
    description: 'After every scored line clear, remaining pieces rotate {count:90°} clockwise (Tiles & Beacons stay fixed).',
    rotatesBoardOnClear: true,
    visual: {
      icon: 'i-material-symbols-rotate-right',
      bgClass: 'bg-purple-950/90',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-300'
    }
  }),
  defineBossRule({
    id: 'eclipse',
    name: 'The Eclipse',
    bossClass: 'major',
    description: 'External retriggers (Beacons & Charms) are disabled; internal retriggers are capped at {count:1} total per scored line.',
    disablesExternalRetriggers: true,
    internalRetriggerCap: 1,
    visual: {
      icon: 'i-material-symbols-dark-mode',
      bgClass: 'bg-purple-950/90',
      borderClass: 'border-fuchsia-400',
      iconColorClass: 'text-fuchsia-300'
    }
  }),
  defineBossRule({
    id: 'chronophage',
    name: 'Chronophage',
    bossClass: 'major',
    description: 'Gains {count:+15%} Enemy Speed after every scored line clear (resets on Wipe). Board Wipes deal {dmg:0%} Boss damage.',
    wipeBossPctOverride: 0,
    speedGainPerClear: 0.15,
    visual: {
      icon: 'i-material-symbols-hourglass-bottom',
      bgClass: 'bg-cyan-950/90',
      borderClass: 'border-cyan-400',
      iconColorClass: 'text-cyan-300'
    }
  })
]
