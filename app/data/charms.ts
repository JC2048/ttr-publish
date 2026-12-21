import { advancePlayerGauge, getEffectiveSpeeds } from '../engine/actionGauge'
import {
  addCoins,
  addVolatileToTray,
  countPermanentMaterial,
  createVolatilePiece,
  getCombinedOwnedSellValue,
  getEffectiveMaterial,
  getMaterialMatches,
  getUniqueEngravingsInPermanentBag,
  getVolatileTrayCap,
  isPlainPiece,
  notifyEnemyRemovedUnscored,
  withPerRoundCap
} from '../engine/effects'
import { defineCharm } from '../engine/factories'
import { pickRandom } from '../engine/rng'
import { CORNER_CELLS, type CellIndex, type EngravingId, type VolatileId } from '../engine/types'

const ALL_STANDARD_ENGRAVINGS: readonly EngravingId[] = [
  'blazing',
  'wandering',
  'vampiric',
  'jagged',
  'resonant',
  'fated',
  'swift',
  'chilling'
] as const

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
    description: '{base:+15 Base} for every plain X (no Material or Engraving) currently on the board when scoring.',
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
      const plainXCount = ctx.state.grid.filter(p => p?.owner === 'player' && isPlainPiece(p)).length
      if (plainXCount > 0) ctx.addBase(15 * plainXCount, 'Wooden Cross')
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
    description: 'Advance Player Action Gauge by {count:+20%} whenever a line is scored.',
    rarity: 'common',
    cost: 3,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-schedule',
      bgClass: 'bg-sky-950/85',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-200'
    },
    onScoreLine(ctx) {
      advancePlayerGauge(ctx.state, 20, ctx.config, ctx.events, 'Pocket Watch', { fromLineScore: true })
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
  }),
  // =========================================================================
  // V6 CHARM EXPANSION (42 net new Charms; Gravity Core kept for Center Pin)
  // =========================================================================
  // A. Basic & Positional (4 new)
  defineCharm({
    id: 'chalk_slate',
    name: 'Chalk Slate',
    category: 'Charm · Additive',
    description: '{base:+20 Base} on every scored line.',
    rarity: 'common',
    cost: 3,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-edit',
      bgClass: 'bg-slate-800',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScoreLine(ctx) {
      ctx.addBase(20, 'Chalk Slate')
    }
  }),
  defineCharm({
    id: 'red_ribbon',
    name: 'Red Ribbon',
    category: 'Charm · Additive',
    description: '{mult:+3 Mult} on every scored line (fixed, does not grow).',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-bookmark',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300'
    },
    onScoreLine(ctx) {
      ctx.addMult(3, 'Red Ribbon')
    }
  }),
  defineCharm({
    id: 'corner_stamp',
    name: 'Corner Stamp',
    category: 'Charm · Positional',
    description: '{base:+15 Base} for each corner cell (0, 2, 6, 8) in the scored line.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-crop-free',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScoreLine(ctx) {
      const count = ctx.line.cells.filter(c => CORNER_CELLS.includes(c)).length
      if (count > 0) ctx.addBase(15 * count, 'Corner Stamp')
    }
  }),
  defineCharm({
    id: 'even_scale',
    name: 'Even Scale',
    category: 'Charm · Mult',
    description: '{mult:×1.5 Mult} on horizontal rows and vertical columns (non-diagonals).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-balance',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300'
    },
    onScoreLine(ctx) {
      if (!ctx.line.isDiagonal) ctx.mulMult(1.5, 'Even Scale')
    }
  }),
  // B. Currency & Economy (5)
  defineCharm({
    id: 'bullion_bar',
    name: 'Bullion Bar',
    category: 'Charm · Economy',
    description: '{base:+1 Base} for every {coins:$1} you currently hold.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-savings',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      const bonus = Math.max(0, ctx.state.coins)
      if (bonus > 0) ctx.addBase(bonus, 'Bullion Bar')
    }
  }),
  defineCharm({
    id: 'gilded_boot',
    name: 'Gilded Boot',
    category: 'Charm · Economy',
    description: '{mult:+×0.1 Mult} for every {coins:$3} you currently hold (starts at ×1.0).',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-steps',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      const steps = Math.floor(Math.max(0, ctx.state.coins) / 3)
      if (steps > 0) ctx.mulMult(Number((1 + steps * 0.1).toFixed(2)), 'Gilded Boot')
    }
  }),
  defineCharm({
    id: 'merchants_receipt',
    name: "Merchant's Receipt",
    category: 'Charm · Growth',
    description: 'Permanently gains {mult:+0.5 Mult} every time you reroll the Shop.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-receipt-long',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300',
      badgeColorClass: 'text-rose-400'
    },
    onShopReroll(ctx) {
      const cur = typeof ctx.item.runtime.bonusMult === 'number' ? ctx.item.runtime.bonusMult : 0
      ctx.item.runtime.bonusMult = Number((cur + 0.5).toFixed(2))
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (m > 0) ctx.addMult(m, "Merchant's Receipt")
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return m > 0 ? `+${m}` : undefined
    }
  }),
  defineCharm({
    id: 'coin_purse',
    name: 'Coin Purse',
    category: 'Charm · Economy',
    description: 'Earn {coins:+$1} when scoring a line if you hold {coins:$15} or less (max {coins:$3}/round).',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-wallet',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      if (ctx.state.coins <= 15) {
        withPerRoundCap(ctx.state, 'coin_purse', 3, () => {
          addCoins(ctx.state, 1, ctx.events, 'Coin Purse')
        }, { respectFatigue: true })
      }
    }
  }),
  defineCharm({
    id: 'luxury_monogram',
    name: 'Luxury Monogram',
    category: 'Charm · Economy',
    description: 'Spends {coins:$2} when you score a line; if paid, that line gains {mult:×2.0 Mult}.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-workspace-premium',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      if (ctx.state.coins >= 2) {
        addCoins(ctx.state, -2, ctx.events, 'Luxury Monogram', true)
        ctx.mulMult(2, 'Luxury Monogram')
      }
    }
  }),
  // C. Speed & Action Gauge (5)
  defineCharm({
    id: 'spurred_heel',
    name: 'Spurred Heel',
    category: 'Charm · Tempo',
    description: 'Player Base Speed {count:+15%} (100% → 115%).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-sprint',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    getSpeedModifiers() {
      return { playerSpeed: 15 }
    }
  }),
  defineCharm({
    id: 'lead_anklet',
    name: 'Lead Anklet',
    category: 'Charm · Tradeoff',
    description: 'Player Base Speed {dmg:-20%} (100% → 80%), but all scored lines gain {mult:×1.5 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-fitness-center',
      bgClass: 'bg-slate-800',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-slate-300'
    },
    getSpeedModifiers() {
      return { playerSpeed: -20 }
    },
    onScoreLine(ctx) {
      ctx.mulMult(1.5, 'Lead Anklet')
    }
  }),
  defineCharm({
    id: 'tachometer_dial',
    name: 'Tachometer Dial',
    category: 'Charm · Tempo',
    description: '{mult:+2 Mult} for every {count:15%} speed advantage you hold over the enemy (floored).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-speed',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScoreLine(ctx) {
      const { playerSpeed, enemySpeed } = getEffectiveSpeeds(ctx.state)
      const diff = playerSpeed - enemySpeed
      const steps = Math.floor(Math.max(0, diff) / 15)
      if (steps > 0) ctx.addMult(steps * 2, 'Tachometer Dial')
    }
  }),
  defineCharm({
    id: 'stopwatch_chain',
    name: 'Stopwatch Chain',
    category: 'Charm · Growth',
    description: 'Permanently gains {base:+8 Base} whenever you take {count:2+} consecutive turns before the enemy acts.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-timer',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300',
      badgeColorClass: 'text-sky-400'
    },
    onConsecutivePlayerTurns(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      item.runtime.bonusBase = cur + 8
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Stopwatch Chain', label: 'Grew +8 Base', value: 8, tone: 'base' })
    },
    onScoreLine(ctx, item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (b > 0) ctx.addBase(b, 'Stopwatch Chain')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineCharm({
    id: 'sandglass_pendant',
    name: 'Sandglass Pendant',
    category: 'Charm · Counterplay',
    description: 'Enemy Base Speed {dmg:-10%}; while enemy is slowed by Chilling, scored lines gain {base:+20 Base} and {mult:+5 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-hourglass-bottom',
      bgClass: 'bg-cyan-950/80',
      borderClass: 'border-cyan-400',
      iconColorClass: 'text-cyan-300'
    },
    getSpeedModifiers() {
      return { enemySpeed: -10 }
    },
    onScoreLine(ctx) {
      if (ctx.state.enemyChillStacks > 0) {
        ctx.addBase(20, 'Sandglass Pendant')
        ctx.addMult(5, 'Sandglass Pendant')
      }
    }
  }),
  // D. Fork (4)
  defineCharm({
    id: 'tuning_fork',
    name: 'Tuning Fork',
    category: 'Charm · Fork',
    description: 'Adds {mult:+×1.0 Mult} to the Fork bonus (2 lines = ×2.5, 3 lines = ×3.0).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    blacklistedForCopy: true,
    forkBonusAdd: 1,
    visual: {
      icon: 'i-material-symbols-call-split',
      bgClass: 'bg-indigo-950/80',
      borderClass: 'border-indigo-400',
      iconColorClass: 'text-indigo-300'
    }
  }),
  defineCharm({
    id: 'crossroad_sign',
    name: 'Crossroad Sign',
    category: 'Charm · Fork',
    description: 'When scoring a Fork, the shared pivot piece retriggers {count:1} extra time in each completed line.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    visual: {
      icon: 'i-material-symbols-fork-right',
      bgClass: 'bg-indigo-950/80',
      borderClass: 'border-indigo-400',
      iconColorClass: 'text-indigo-300'
    }
  }),
  defineCharm({
    id: 'split_coin',
    name: 'Split Coin',
    category: 'Charm · Fork',
    description: 'Scoring a Fork grants {coins:+$3} (max {coins:$6}/round) and refunds {count:1} Discard All (max {count:1}/round).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-paid',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-indigo-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      if (ctx.lineCount <= 1) return
      withPerRoundCap(ctx.state, 'split_coin_money', 2, () => {
        addCoins(ctx.state, 3, ctx.events, 'Split Coin')
      }, { respectFatigue: true })
      withPerRoundCap(ctx.state, 'split_coin_discard', 1, () => {
        ctx.state.discardsRemaining += 1
        ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Split Coin', label: '+1 Discard All', tone: 'count' })
      })
    }
  }),
  defineCharm({
    id: 'trident_crest',
    name: 'Trident Crest',
    category: 'Charm · Fork',
    description: 'Permanently gains {mult:+×0.25 Mult} per Fork scored; clearing a round with 0 Forks reduces it by {dmg:-×0.25} (floor ×1.0).',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: 'i-material-symbols-merge',
      bgClass: 'bg-indigo-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-indigo-200',
      badgeColorClass: 'text-rose-400'
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      if (ctx.lineCount > 1 && !ctx.state.fatigueActive) {
        // Guard against firing multiple times for the same Fork session
        const key = `trident_fork_s${ctx.state.scoringSessions}`
        if (!ctx.state.capUsage[key]) {
          ctx.state.capUsage[key] = 1
          item.runtime.multBonus = Number((m + 0.25).toFixed(2))
          ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Trident Crest', label: 'Grew +0.25×', value: 0.25, tone: 'mult' })
        }
      }
      const effective = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      if (effective > 0) ctx.mulMult(Number((1 + effective).toFixed(2)), 'Trident Crest')
    },
    onRoundEnd(ctx) {
      const forks = ctx.run.combat?.forksThisRound ?? 0
      if (forks === 0) {
        const cur = typeof ctx.item.runtime.multBonus === 'number' ? ctx.item.runtime.multBonus : 0
        if (cur > 0) {
          ctx.item.runtime.multBonus = Math.max(0, Number((cur - 0.25).toFixed(2)))
          ctx.messages.push('Trident Crest lost -×0.25 (0 Forks)')
        }
      }
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      return m > 0 ? `×${(1 + m).toFixed(2)}` : undefined
    }
  }),
  // E. Material Synergies (13)
  defineCharm({
    id: 'crystal_goblet',
    name: 'Crystal Goblet',
    category: 'Charm · Material',
    description: '{mult:+0.2 Mult} for every Glass piece currently in your Permanent Bag.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-wine-bar',
      bgClass: 'bg-cyan-950/80',
      borderClass: 'border-cyan-300',
      iconColorClass: 'text-cyan-200'
    },
    onScoreLine(ctx) {
      const count = countPermanentMaterial(ctx.run, 'glass')
      if (count > 0) ctx.addMult(Number((count * 0.2).toFixed(2)), 'Crystal Goblet')
    }
  }),
  defineCharm({
    id: 'shatter_jar',
    name: 'Shatter Jar',
    category: 'Charm · Material',
    description: 'Permanently gains {mult:+×0.25 Mult} whenever a Glass piece shatters.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ multBonus: 0 }),
    visual: {
      icon: 'i-material-symbols-broken-image',
      bgClass: 'bg-cyan-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-cyan-200',
      badgeColorClass: 'text-rose-400'
    },
    onGlassShattered(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      item.runtime.multBonus = Number((cur + 0.25).toFixed(2))
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Shatter Jar', label: 'Grew +0.25×', value: 0.25, tone: 'mult' })
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      if (m > 0) ctx.mulMult(Number((1 + m).toFixed(2)), 'Shatter Jar')
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.multBonus === 'number' ? item.runtime.multBonus : 0
      return m > 0 ? `×${(1 + m).toFixed(2)}` : undefined
    }
  }),
  defineCharm({
    id: 'iron_ingot',
    name: 'Iron Ingot',
    category: 'Charm · Material',
    description: 'Every Steel piece remaining in your Hand when you score adds {mult:+3 Mult} to that line.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-view-agenda',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-200'
    },
    onScoreLine(ctx) {
      const steelInHand = ctx.state.hand.filter(p => p && getMaterialMatches(p, ['steel'])).length
      if (steelInHand > 0) ctx.addMult(steelInHand * 3, 'Iron Ingot')
    }
  }),
  defineCharm({
    id: 'forged_shield',
    name: 'Forged Shield',
    category: 'Charm · Material',
    description: 'Each Steel piece in a scored line applies {mult:×1.25 Mult}.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-sky-200'
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ['steel'])) {
        ctx.mulMult(1.25, 'Forged Shield')
      }
    }
  }),
  defineCharm({
    id: 'midas_ring',
    name: 'Midas Ring',
    category: 'Charm · Material',
    description: 'Gold pieces scored in a line grant {coins:+$2} extra (max {coins:$4}/round) and {base:+10 Base}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-ring-volume',
      bgClass: 'bg-yellow-950/80',
      borderClass: 'border-yellow-400',
      iconColorClass: 'text-yellow-300'
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ['gold'])) {
        ctx.addBase(10, 'Midas Ring')
        withPerRoundCap(ctx.state, 'midas_ring', 2, () => {
          addCoins(ctx.state, 2, ctx.events, 'Midas Ring')
        }, { respectFatigue: true })
      }
    }
  }),
  defineCharm({
    id: 'fossil_locket',
    name: 'Fossil Locket',
    category: 'Charm · Material',
    description: 'Amber pieces trigger their Engraving effect {count:2} extra times when scored.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    amberEngravingRetriggers: 2,
    visual: {
      icon: 'i-material-symbols-spa',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineCharm({
    id: 'resin_vial',
    name: 'Resin Vial',
    category: 'Charm · Material',
    description: 'Permanently gains {base:+4 Base} whenever a scored line contains at least {count:2} Amber pieces.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-science',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300',
      badgeColorClass: 'text-sky-400'
    },
    onScoreLine(ctx, item) {
      const amberCount = ctx.pieces.filter(p => getMaterialMatches(p.piece, ['amber'])).length
      if (amberCount >= 2 && !ctx.state.fatigueActive) {
        const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
        item.runtime.bonusBase = cur + 4
        ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Resin Vial', label: 'Grew +4 Base', value: 4, tone: 'base' })
      }
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (b > 0) ctx.addBase(b, 'Resin Vial')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineCharm({
    id: 'copper_coil',
    name: 'Copper Coil',
    category: 'Charm · Material',
    description: 'Each Copper piece scored advances your Action Gauge by {count:+10%} (cap {count:+30%}/line).',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-cable',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
    },
    onScoreLine(ctx) {
      const copperCount = ctx.pieces.filter(p => getMaterialMatches(p.piece, ['copper'])).length
      const adv = Math.min(30, copperCount * 10)
      if (adv > 0) {
        advancePlayerGauge(ctx.state, adv, ctx.config, ctx.events, 'Copper Coil', { fromLineScore: true })
      }
    }
  }),
  defineCharm({
    id: 'patina_coin',
    name: 'Patina Coin',
    category: 'Charm · Material',
    description: 'Scored Copper pieces gain {base:+12 Base} for each other Copper piece currently on the board.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-toll',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-teal-400',
      iconColorClass: 'text-teal-300'
    },
    onScorePiece(ctx) {
      if (!getMaterialMatches(ctx.piece, ['copper'])) return
      const others = ctx.state.grid.filter((p, idx) =>
        idx !== ctx.cell && p?.owner === 'player' && getMaterialMatches(p, ['copper'])
      ).length
      if (others > 0) ctx.addBase(others * 12, 'Patina Coin')
    }
  }),
  defineCharm({
    id: 'volcanic_shard',
    name: 'Volcanic Shard',
    category: 'Charm · Material',
    description: 'Obsidian pieces grant an extra {base:+25 Base} and {mult:+2 Mult} when scored.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-volcano',
      bgClass: 'bg-purple-950/80',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-300'
    },
    onScorePiece(ctx) {
      if (getMaterialMatches(ctx.piece, ['obsidian'])) {
        ctx.addBase(25, 'Volcanic Shard')
        ctx.addMult(2, 'Volcanic Shard')
      }
    }
  }),
  defineCharm({
    id: 'obsidian_fang',
    name: 'Obsidian Fang',
    category: 'Charm · Material',
    description: 'If all {count:3} pieces in a scored line are Obsidian, gain {mult:×2.5 Mult} and destroy {count:1} random enemy O.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-security',
      bgClass: 'bg-purple-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-purple-200'
    },
    onScoreLine(ctx) {
      if (ctx.pieces.length === 3 && ctx.pieces.every(p => getMaterialMatches(p.piece, ['obsidian']))) {
        ctx.mulMult(2.5, 'Obsidian Fang')
        const enemyCells: CellIndex[] = []
        for (let i = 0; i < 9; i++) {
          if (ctx.state.grid[i]?.owner === 'enemy') enemyCells.push(i as CellIndex)
        }
        const victim = pickRandom(enemyCells, ctx.rngState)
        if (victim !== null) {
          const ep = ctx.state.grid[victim]
          if (ep) {
            ctx.state.grid[victim] = null
            ctx.events.push({ type: 'ENEMY_PIECE_DESTROYED', cell: victim, pieceUid: ep.uid, source: 'Obsidian Fang' })
            ctx.events.push({ type: 'PIECE_CLEARED', cell: victim, pieceUid: ep.uid, reason: 'score' })
            notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events)
          }
        }
      }
    }
  }),
  defineCharm({
    id: 'jade_seal',
    name: 'Jade Seal',
    category: 'Charm · Material',
    description: 'Jade pieces grow {count:2×} as fast (+0.5 → +1.0); Clear Jade Volatiles gain {mult:+2.0} extra Mult.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    jadeGrowthMult: 2,
    clearJadeBonusMult: 2,
    visual: {
      icon: 'i-material-symbols-hexagon',
      bgClass: 'bg-emerald-950/80',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    }
  }),
  defineCharm({
    id: 'imperial_pendant',
    name: 'Imperial Pendant',
    category: 'Charm · Material',
    description: '{mult:+×0.2 Mult} for every Jade piece in your Permanent Bag (starts at ×1.0).',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-diamond',
      bgClass: 'bg-emerald-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-emerald-200'
    },
    onScoreLine(ctx) {
      const count = countPermanentMaterial(ctx.run, 'jade')
      if (count > 0) ctx.mulMult(Number((1 + count * 0.2).toFixed(2)), 'Imperial Pendant')
    }
  }),
  // F. Engraving Synergies (4)
  defineCharm({
    id: 'chisel_kit',
    name: 'Chisel Kit',
    category: 'Charm · Engraving',
    description: '{base:+10 Base} for every scored piece carrying any Engraving.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-build',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScorePiece(ctx) {
      if (ctx.piece.engraving) ctx.addBase(10, 'Chisel Kit')
    }
  }),
  defineCharm({
    id: 'etchers_loupe',
    name: "Etcher's Loupe",
    category: 'Charm · Engraving',
    description: 'Permanently gains {mult:+0.2 Mult} every time you apply an Engraving Imbue Trick or pick an engraved piece from a Pack.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-search',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300',
      badgeColorClass: 'text-rose-400'
    },
    onEngravingApplied(ctx) {
      if (ctx.state?.fatigueActive) return
      const cur = typeof ctx.item.runtime.bonusMult === 'number' ? ctx.item.runtime.bonusMult : 0
      ctx.item.runtime.bonusMult = Number((cur + 0.2).toFixed(2))
      ctx.events?.push({ type: 'TRIGGER_BADGE', source: "Etcher's Loupe", label: 'Grew +0.2 Mult', value: 0.2, tone: 'mult' })
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (m > 0) ctx.addMult(m, "Etcher's Loupe")
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return m > 0 ? `+${m}` : undefined
    }
  }),
  defineCharm({
    id: 'runic_tablet',
    name: 'Runic Tablet',
    category: 'Charm · Engraving',
    description: 'Selects 1 Engraving each round. Pieces with that Engraving grant {mult:×2 Mult} on piece scoring; switches to a different Engraving after a line scores.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    initRuntime: () => ({ activeEngraving: null }),
    visual: {
      icon: 'i-material-symbols-auto-stories',
      bgClass: 'bg-violet-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-violet-200'
    },
    onCombatStart(ctx, item) {
      const picked = pickRandom(ALL_STANDARD_ENGRAVINGS, ctx.rngState) ?? 'blazing'
      ctx.state.runicTabletEngraving = picked
      item.runtime.activeEngraving = picked
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Runic Tablet', label: `Target: ${picked}`, tone: 'mult' })
    },
    onScorePiece(ctx) {
      if (ctx.state.runicTabletEngraving && ctx.piece.engraving === ctx.state.runicTabletEngraving) {
        ctx.mulMult(2, 'Runic Tablet')
      }
    },
    getLiveBadge(item) {
      const eng = typeof item.runtime.activeEngraving === 'string' ? item.runtime.activeEngraving : null
      return eng ? eng.slice(0, 4).toUpperCase() : undefined
    }
  }),
  defineCharm({
    id: 'wax_stamp',
    name: 'Wax Stamp',
    category: 'Charm · Engraving',
    description: 'The first Engraving triggered in each scored line retriggers {count:1} additional time.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    firstEngravingRetrigger: true,
    visual: {
      icon: 'i-material-symbols-verified',
      bgClass: 'bg-rose-950/80',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300'
    }
  }),
  // G. Boss & Enemy Interaction (3)
  defineCharm({
    id: 'hecklers_mask',
    name: "Heckler's Mask",
    category: 'Charm · Counterplay',
    description: 'Disables the active Minor Boss rule (Major Bosses on multiples of 6 remain active).',
    rarity: 'rare',
    cost: 6,
    copyable: false,
    blacklistedForCopy: true,
    disablesMinorBoss: true,
    visual: {
      icon: 'i-material-symbols-theater-comedy',
      bgClass: 'bg-red-950/80',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  defineCharm({
    id: 'censors_seal',
    name: "Censor's Seal",
    category: 'Charm · Counterplay',
    description: 'Once per round, negate a Boss effect that would seal, crack, or lock a cell or Charm. Gain {coins:+$3} only when triggered.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    negatesBossSealCrackLock: true,
    visual: {
      icon: 'i-material-symbols-gavel',
      bgClass: 'bg-emerald-950/80',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    }
  }),
  defineCharm({
    id: 'vulture_claw',
    name: 'Vulture Claw',
    category: 'Charm · Growth',
    description: 'Permanently gains {base:+3 Base} whenever an enemy O is removed without being scored.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-pest-control',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300',
      badgeColorClass: 'text-sky-400'
    },
    onEnemyRemovedUnscored(ctx, item) {
      if (ctx.state.fatigueActive) return
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      item.runtime.bonusBase = cur + 3
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Vulture Claw', label: 'Grew +3 Base', value: 3, tone: 'base' })
    },
    onScoreLine(ctx, item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (b > 0) ctx.addBase(b, 'Vulture Claw')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  // H. System-Bridge & Wildcard (4)
  defineCharm({
    id: 'empty_holster',
    name: 'Empty Holster',
    category: 'Charm · Wildcard',
    description: '{mult:+×1.0 Mult} for each empty Volatile Tray slot after the first (1 empty = ×1, 2 empty = ×2, 3 empty = ×3).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-inbox',
      bgClass: 'bg-orange-950/80',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
    },
    onScoreLine(ctx) {
      const cap = getVolatileTrayCap(ctx.state, ctx.config)
      const empty = Math.max(0, cap - ctx.state.volatileTray.length)
      const mult = Math.max(1, empty)
      if (mult > 1) ctx.mulMult(mult, 'Empty Holster')
    }
  }),
  defineCharm({
    id: 'sleight_glove',
    name: 'Sleight Glove',
    category: 'Charm · Utility',
    description: '{count:+1} Discard All at the start of each round and {count:+1} max Discard All.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    blacklistedForCopy: true,
    discardBonus: 1,
    visual: {
      icon: 'i-material-symbols-pan-tool',
      bgClass: 'bg-sky-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    }
  }),
  defineCharm({
    id: 'appraisers_scale',
    name: "Appraiser's Scale",
    category: 'Charm · Wildcard',
    description: '{base:+1 Base} for every {coins:$1} of combined sell value across all your owned Charms and Beacons.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-scale',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-amber-300'
    },
    onScoreLine(ctx) {
      const total = getCombinedOwnedSellValue(ctx.state, ctx.config)
      if (total > 0) ctx.addBase(total, "Appraiser's Scale")
    }
  }),
  defineCharm({
    id: 'minimalist_box',
    name: 'Minimalist Box',
    category: 'Charm · Wildcard',
    description: '{mult:+5 Mult} for each empty Charm slot.',
    rarity: 'rare',
    cost: 6,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-crop-square',
      bgClass: 'bg-slate-800',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-slate-200'
    },
    onScoreLine(ctx) {
      const empty = Math.max(0, ctx.config.charmCap - ctx.state.charms.length)
      if (empty > 0) ctx.addMult(empty * 5, 'Minimalist Box')
    }
  })
]
