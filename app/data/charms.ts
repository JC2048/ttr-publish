import {
  addVolatileToTray,
  createVolatilePiece,
  getEffectiveMaterial,
  getUniqueEngravingsInPermanentBag,
  isPlainPiece
} from '../engine/effects'
import { defineCharm } from '../engine/factories'
import { pickRandom } from '../engine/rng'
import type { VolatileId } from '../engine/types'

const ALL_VOLATILE_IDS: readonly VolatileId[] = [
  'smoldering',
  'surging',
  'echoing',
  'splintering',
  'hasting',
  'cleansing',
  'overloading',
  'shattering',
  'gilding',
  'rewinding'
] as const

// TODO: Confirm provisional Charm prices, rarities, and Material Symbols icons.
export const CHARMS = [
  defineCharm({
    id: 'wooden_cross',
    name: 'Wooden Cross',
    category: 'Charm · Additive',
    description: '{base:+15 Base} for every X currently on the board when scoring.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-add',
      bgClass: 'bg-sky-900/70',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScoreLine(ctx) {
      const xCount = ctx.state.grid.filter(p => p?.owner === 'player').length
      if (xCount > 0) ctx.addBase(15 * xCount, 'Wooden Cross')
    }
  }),
  defineCharm({
    id: 'gravity_core',
    name: 'Gravity Core',
    category: 'Charm · Additive',
    description: '{mult:+5 Mult} if the scored line passes through Center (4).',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-radio-button-checked',
      bgClass: 'bg-rose-900/70',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300'
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.includes(4)) {
        ctx.addMult(5, 'Gravity Core')
      }
    }
  }),
  defineCharm({
    id: 'twin_lens',
    name: 'Twin Lens',
    category: 'Charm · Mult',
    description: '{mult:×2 Mult} if the scored line contains X*.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-anchor',
      bgClass: 'bg-indigo-900/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      if (ctx.pieces.some(p => p.piece.isAnchor)) {
        ctx.mulMult(2, 'Twin Lens')
      }
    }
  }),
  defineCharm({
    id: 'minimalist_seal',
    name: 'Minimalist Seal',
    category: 'Charm · Mult',
    description: '{mult:×2.5 Mult} if none of the {count:3} scoring cells have Tiles.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-check-box-outline-blank',
      bgClass: 'bg-slate-800',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-slate-200'
    },
    onScoreLine(ctx) {
      if (ctx.line.cells.every(cell => ctx.state.tiles[cell] === null)) {
        ctx.mulMult(2.5, 'Minimalist Seal')
      }
    }
  }),
  defineCharm({
    id: 'hardened_shell',
    name: 'Hardened Shell',
    category: 'Charm · Survival',
    description: 'Damage Cap: never take more than {dmg:2} damage from a single Wipe or hit.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    damageCap: 2,
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-emerald-950/80',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    }
  }),
  defineCharm({
    id: 'aegis_generator',
    name: 'Aegis Generator',
    category: 'Charm · Survival',
    description: 'Start each round with {count:1} Aegis; regain {count:1} Aegis after scoring {count:2} lines.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ linesCount: 0 }),
    visual: {
      icon: 'i-material-symbols-verified-user',
      bgClass: 'bg-cyan-950/80',
      borderClass: 'border-cyan-400',
      iconColorClass: 'text-cyan-300'
    },
    onCombatStart(ctx, item) {
      item.runtime.linesCount = 0
      ctx.state.aegisStacks = Math.min(2, ctx.state.aegisStacks + 1)
      ctx.events.push({ type: 'AEGIS_GAINED', total: ctx.state.aegisStacks, source: 'Aegis Generator' })
    },
    onScoreLine(ctx, item) {
      const next = (typeof item.runtime.linesCount === 'number' ? item.runtime.linesCount : 0) + 1
      if (next >= 2) {
        item.runtime.linesCount = 0
        ctx.gainAegis(1, 'Aegis Generator')
      } else {
        item.runtime.linesCount = next
      }
    },
    getLiveBadge(item) {
      const c = typeof item.runtime.linesCount === 'number' ? item.runtime.linesCount : 0
      return `${c}/2`
    }
  }),
  defineCharm({
    id: 'phoenix_ash',
    name: 'Phoenix Ash',
    category: 'Charm · Growth',
    description: 'Permanently gains {mult:+0.3× Mult} every time a Board Wipe occurs.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-local-fire-department',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
    },
    onBoardWipe(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      item.runtime.bonusMult = Number((cur + 0.3).toFixed(2))
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Phoenix Ash',
        label: `+0.3× (${item.runtime.bonusMult}×)`,
        tone: 'mult'
      })
    },
    onScoreLine(ctx, item) {
      const bonus = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (bonus > 0) ctx.addMult(bonus, 'Phoenix Ash')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return b > 0 ? `+${b}×` : undefined
    }
  }),
  defineCharm({
    id: 'loaded_die',
    name: 'Loaded Die',
    category: 'Charm · Probability',
    description: 'Doubles ALL probability numerators (including hazards like Glass shatter).',
    rarity: 'rare',
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-purple-950/85',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-200'
    }
  }),
  defineCharm({
    id: 'weighted_coin',
    name: 'Weighted Coin',
    category: 'Charm · Probability',
    description: 'When a friendly chance roll fails, add {chance:+1} numerator to your next friendly roll.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-toll',
      bgClass: 'bg-purple-900/75',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineCharm({
    id: 'brass_metronome',
    name: 'Brass Metronome',
    category: 'Charm · Retrigger',
    description: 'Adds {count:+1} external retrigger cycle to the first (top-leftmost) scoring piece.',
    rarity: 'rare',
    cost: 8,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-speed',
      bgClass: 'bg-amber-950/85',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-200'
    },
    getExternalRetriggerCount(_line, _cell, pieceIndexInLine) {
      return pieceIndexInLine === 0 ? 1 : 0
    }
  }),
  defineCharm({
    id: 'blueprint_prism',
    name: 'Blueprint Prism',
    category: 'Charm · Retrigger',
    description: 'Copies the active scoring trigger of the Charm directly to its right (no cycles/passives).',
    rarity: 'rare',
    cost: 9,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-content-copy',
      bgClass: 'bg-sky-950/90',
      borderClass: 'border-sky-300',
      iconColorClass: 'text-sky-200'
    }
  }),
  defineCharm({
    id: 'volatile_foundry',
    name: 'Volatile Foundry',
    category: 'Charm · Bag/Gen',
    description: 'Adds {count:1} Volatile at round start; gains {mult:+0.15× Mult} per Volatile scored.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-precision-manufacturing',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
    },
    onCombatStart(ctx) {
      const trait = pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? 'smoldering'
      const piece = createVolatilePiece(ctx.run, ctx.config, { volatileTrait: trait })
      addVolatileToTray(ctx.state, piece, ctx.events, ctx.config, 'Volatile Foundry')
    },
    onVolatileScoredClear(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      item.runtime.bonusMult = Number((cur + 0.15).toFixed(2))
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Volatile Foundry',
        label: `+0.15× (${item.runtime.bonusMult}×)`,
        tone: 'mult'
      })
    },
    onScoreLine(ctx, item) {
      const bonus = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (bonus > 0) ctx.addMult(bonus, 'Volatile Foundry')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return b > 0 ? `+${b}×` : undefined
    }
  }),
  defineCharm({
    id: 'smugglers_pocket',
    name: "Smuggler's Pocket",
    category: 'Charm · Tray Cap',
    description: 'Volatile Tray cap {count:+3}; Volatile pieces give {base:+15 Base} when scored.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    trayCapBonus: 3,
    visual: {
      icon: 'i-material-symbols-inventory-2',
      bgClass: 'bg-amber-950/75',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-200'
    },
    onScoreLine(ctx) {
      const volCount = ctx.pieces.filter(p => p.piece.isVolatile).length
      if (volCount > 0) {
        ctx.addBase(volCount * 15, "Smuggler's Pocket")
      }
    }
  }),
  defineCharm({
    id: 'abyssal_kiln',
    name: 'Abyssal Kiln',
    category: 'Charm · Tradeoff',
    description: '{mult:×2.5 Mult}. End of round: destroys {count:1} Permanent Piece (floor: {count:5}; else {dmg:1} HP dmg).',
    rarity: 'rare',
    cost: 7,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-whatshot',
      bgClass: 'bg-rose-950/90',
      borderClass: 'border-rose-500',
      iconColorClass: 'text-rose-400'
    },
    onScoreLine(ctx) {
      ctx.mulMult(2.5, 'Abyssal Kiln')
    },
    onRoundEnd(ctx) {
      if (ctx.run.permanentBag.length <= ctx.config.minBagFloor) {
        ctx.run.playerHp = Math.max(0, ctx.run.playerHp - 1)
        ctx.messages.push('Abyssal Kiln: Bag at floor (5) — took 1 HP dmg')
        return
      }
      // Prefer destroying plain pieces first if any exist; otherwise any random piece
      const plain = ctx.run.permanentBag.filter(p => isPlainPiece(p))
      const pool = plain.length > 0 ? plain : ctx.run.permanentBag
      const victim = pickRandom(pool, ctx.rngState)
      if (!victim) return
      ctx.run.permanentBag = ctx.run.permanentBag.filter(p => p.uid !== victim.uid)
      const label = getEffectiveMaterial(victim) ?? victim.engraving ?? 'Plain X'
      ctx.messages.push(`Abyssal Kiln destroyed ${label}`)
    }
  }),
  defineCharm({
    id: 'torus_lens',
    name: 'Torus Lens',
    category: 'Charm · Mechanic',
    description: 'Opposite edges wrap around for your diagonal lines (AI is blind to this).',
    rarity: 'rare',
    cost: 8,
    copyable: false,
    blacklistedForCopy: true,
    enablesTorus: true,
    visual: {
      icon: 'i-material-symbols-all-inclusive',
      bgClass: 'bg-violet-950/85',
      borderClass: 'border-violet-400',
      iconColorClass: 'text-violet-200'
    }
  }),
  defineCharm({
    id: 'pocket_watch',
    name: 'Pocket Watch',
    category: 'Charm · Tempo',
    description: 'Start every combat with Player Gauge at {count:50%}.',
    rarity: 'common',
    cost: 3,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-schedule',
      bgClass: 'bg-sky-950/85',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-200'
    },
    onCombatStart(ctx) {
      ctx.state.playerGauge = Math.max(ctx.state.playerGauge, 50)
      ctx.events.push({ type: 'GAUGE_MODIFIED', target: 'player', delta: 50, value: ctx.state.playerGauge, source: 'Pocket Watch' })
    }
  }),
  defineCharm({
    id: 'broken_hourglass',
    name: 'Broken Hourglass',
    category: 'Charm · Tradeoff',
    description: 'Player gains {count:+25} Speed, but Enemy also gains {dmg:+15} Speed.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-hourglass-empty',
      bgClass: 'bg-amber-950/85',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-200'
    },
    getSpeedModifiers() {
      return { playerSpeed: 25, enemySpeed: 15 }
    }
  }),
  defineCharm({
    id: 'slipstream_boot',
    name: 'Slipstream Boot',
    category: 'Charm · Conditional',
    description: 'When acting {count:2+} times in a row without the Enemy acting, scored lines gain {mult:×1.5 Mult}.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-directions-run',
      bgClass: 'bg-sky-900/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-sky-200'
    },
    onScoreLine(ctx) {
      if (ctx.state.consecutivePlayerActions >= 2) {
        ctx.mulMult(1.5, 'Slipstream Boot')
      }
    }
  }),
  defineCharm({
    id: 'pendulum_weight',
    name: 'Pendulum Weight',
    category: 'Charm · Scaling',
    description: 'Every time the Enemy takes a turn, gain {base:+10 Base} for the rest of the round.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-fitness-center',
      bgClass: 'bg-slate-800',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onCombatStart(_ctx, item) {
      item.runtime.bonusBase = 0
    },
    onEnemyTurnTaken(ctx, item) {
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      item.runtime.bonusBase = cur + 10
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Pendulum Weight', label: `+${item.runtime.bonusBase} Base`, tone: 'base', value: 10 })
    },
    onScoreLine(ctx, item) {
      const bonus = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (bonus > 0) ctx.addBase(bonus, 'Pendulum Weight')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineCharm({
    id: 'brokers_abacus',
    name: "Broker's Abacus",
    category: 'Charm · Economy',
    description: 'Changes post-round interest rate to {coins:1c} per {coins:3c} held (up to the interest cap).',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    interestStepOverride: 3,
    visual: {
      icon: 'i-material-symbols-calculate',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineCharm({
    id: 'pawn_ticket',
    name: 'Pawn Ticket',
    category: 'Charm · Economy / Growth',
    description: 'Selling a Volatile or Trick permanently adds {base:+5 Base} to this Charm.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-receipt-long',
      bgClass: 'bg-amber-900/70',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-amber-200',
      badgeColorClass: 'text-sky-400'
    },
    onItemSold({ state, item, kind, events }) {
      if (kind !== 'volatile' && kind !== 'trick') return
      if (state?.fatigueActive) return
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      item.runtime.bonusBase = cur + 5
      events?.push({
        type: 'TRIGGER_BADGE',
        source: 'Pawn Ticket',
        label: `Grew +5 Base`,
        value: 5,
        tone: 'base'
      })
    },
    onScoreLine(ctx, item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (b > 0) ctx.addBase(b, 'Pawn Ticket')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineCharm({
    id: 'brass_piggybank',
    name: 'Brass Piggybank',
    category: 'Charm · Economy',
    description: 'Banks {coins:2c} after every round. Sell this Charm to receive {coins:3×} its banked Coins.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    initRuntime: () => ({ bankedCoins: 0 }),
    visual: {
      icon: 'i-material-symbols-savings',
      bgClass: 'bg-amber-950/85',
      borderClass: 'border-amber-300',
      iconColorClass: 'text-amber-300',
      badgeColorClass: 'text-amber-400'
    },
    onRoundEnd(ctx) {
      const cur = typeof ctx.item.runtime.bankedCoins === 'number' ? ctx.item.runtime.bankedCoins : 0
      const next = cur + 2
      ctx.item.runtime.bankedCoins = next
      ctx.messages.push(`Brass Piggybank banked +2c (Total: ${next}c · Sell: ${next * 3}c)`)
    },
    getSellValue(item, config) {
      const banked = typeof item.runtime.bankedCoins === 'number' ? item.runtime.bankedCoins : 0
      return Math.max(config.economy.minSellValue, banked * 3)
    },
    getLiveBadge(item) {
      const banked = typeof item.runtime.bankedCoins === 'number' ? item.runtime.bankedCoins : 0
      return `${banked}c`
    }
  }),
  defineCharm({
    id: 'solar_dial',
    name: 'Solar Dial',
    category: 'Charm · Conditional',
    description: 'Grants {mult:+0.5× Mult} per consecutive turn (incl. opponent) a single line goes scored; resets if you score a different line.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-wb-twilight',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300',
      badgeColorClass: 'text-rose-400'
    },
    onTurnElapsed(ctx) {
      if (ctx.state.solarDialLineId !== null) {
        ctx.state.solarDialTurns += 1
      }
    },
    onScoreLine(ctx) {
      if (ctx.state.solarDialLineId === ctx.line.id && ctx.state.solarDialTurns > 0) {
        const factor = Number((1 + 0.5 * ctx.state.solarDialTurns).toFixed(2))
        ctx.mulMult(factor, 'Solar Dial')
      }
    }
  }),
  defineCharm({
    id: 'collectors_tray',
    name: "Collector's Tray",
    category: 'Charm · Scaling',
    description: 'Grants {base:+10 Base} on every scored line for each unique Engraving in your Permanent Bag.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-view-module',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300',
      badgeColorClass: 'text-sky-400'
    },
    onScoreLine(ctx) {
      const uniqueCount = getUniqueEngravingsInPermanentBag(ctx.run).length
      if (uniqueCount > 0) {
        ctx.addBase(uniqueCount * 10, "Collector's Tray")
      }
    }
  }),
  defineCharm({
    id: 'amber_censer',
    name: 'Amber Censer',
    category: 'Charm · Growth',
    description: 'Permanently gains {mult:+1 Mult} every time you play a Trick.',
    rarity: 'uncommon',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-local-dining',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300',
      badgeColorClass: 'text-rose-400'
    },
    onTrickPlayed(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      item.runtime.bonusMult = cur + 1
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Amber Censer',
        label: `Grew +1 Mult`,
        value: 1,
        tone: 'mult'
      })
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (m > 0) ctx.addMult(m, 'Amber Censer')
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return m > 0 ? `+${m}` : undefined
    }
  })
]
