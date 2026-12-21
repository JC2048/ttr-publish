import { advancePlayerGauge } from '../engine/actionGauge'
import { addCoins } from '../engine/effects'
import { definePieceUpgrade } from '../engine/factories'
import { rollChance } from '../engine/rng'

// TODO: Confirm final Material Symbols icon choices for individual Engravings.
export const ENGRAVINGS = [
  definePieceUpgrade({
    id: 'blazing',
    slot: 'engraving',
    name: 'Blazing',
    category: 'Engraving · Additive',
    description: '{mult:+3 Mult} when scored.',
    visual: {
      icon: 'i-material-symbols-local-fire-department',
      bgClass: 'bg-rose-600/25',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-400'
    },
    onScore(ctx) {
      ctx.addMult(3, 'Blazing')
    }
  }),
  definePieceUpgrade({
    id: 'wandering',
    slot: 'engraving',
    name: 'Wandering',
    category: 'Engraving · Growth',
    description: 'Permanently gains {base:+5 Base} every time this piece scores.',
    visual: {
      icon: 'i-material-symbols-explore',
      bgClass: 'bg-sky-600/25',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-400'
    },
    onScore(ctx) {
      if (!ctx.state.fatigueActive) {
        ctx.piece.bonusBase += 5
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Wandering',
          label: 'Grew +5 Base',
          cell: ctx.cell,
          value: 5,
          tone: 'base'
        })
      }
    }
  }),
  definePieceUpgrade({
    id: 'vampiric',
    slot: 'engraving',
    name: 'Vampiric',
    category: 'Engraving · Survival',
    description: 'Heal {hp:+1 HP} if this piece scores.',
    visual: {
      icon: 'i-material-symbols-favorite',
      bgClass: 'bg-emerald-700/25',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-400'
    },
    onScore(ctx) {
      // Simplified for vertical slice: heals on score (spec: finishing blow)
      if (ctx.state.enemyHp <= ctx.state.enemyMaxHp * 0.4 || ctx.isCompletingPiece) {
        ctx.healPlayer(1, 'Vampiric')
      }
    }
  }),
  definePieceUpgrade({
    id: 'jagged',
    slot: 'engraving',
    name: 'Jagged',
    category: 'Engraving · Follow-up',
    description: 'Deals {dmg:25} flat follow-up damage when cleared (score or Wipe).',
    visual: {
      icon: 'i-material-symbols-electric-bolt',
      bgClass: 'bg-orange-600/25',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-400'
    },
    onPieceCleared(ctx) {
      ctx.state.enemyHp -= 25
      ctx.events.push({
        type: 'ENEMY_DAMAGED',
        amount: 25,
        remainingHp: Math.max(0, ctx.state.enemyHp),
        source: 'Jagged',
        cell: ctx.cell
      })
    }
  }),
  definePieceUpgrade({
    id: 'resonant',
    slot: 'engraving',
    name: 'Resonant',
    category: 'Engraving · Retrigger',
    description: 'Retriggers the Tile directly beneath it {count:1} extra time per cycle.',
    visual: {
      icon: 'i-material-symbols-waves',
      bgClass: 'bg-indigo-600/30',
      borderClass: 'border-indigo-400',
      iconColorClass: 'text-indigo-300'
    },
    onScore(ctx) {
      ctx.triggerInternalTileRetrigger('resonant', 'Resonant')
    }
  }),
  definePieceUpgrade({
    id: 'fated',
    slot: 'engraving',
    name: 'Fated',
    category: 'Engraving · Probability',
    description: '{chance:1-in-3} chance for {base:+25 Base} and {chance:1-in-5} chance for {coins:+4 Coins}.',
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-purple-600/30',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-400'
    },
    onScore(ctx) {
      if (rollChance(1, 3, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar })) {
        ctx.addBase(25, 'Fated')
      }
      if (rollChance(1, 5, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar })) {
        addCoins(ctx.state, 4, ctx.events, 'Fated')
      }
    }
  }),
  definePieceUpgrade({
    id: 'swift',
    slot: 'engraving',
    name: 'Swift',
    category: 'Engraving · Tempo',
    description: 'On score, advance Player Gauge by {count:+25%}.',
    visual: {
      icon: 'i-material-symbols-bolt',
      bgClass: 'bg-sky-700/30',
      borderClass: 'border-sky-300',
      iconColorClass: 'text-yellow-300'
    },
    onScore(ctx) {
      advancePlayerGauge(ctx.state, 25, ctx.config, ctx.events, 'Swift', { cell: ctx.cell, fromLineScore: true })
    }
  }),
  definePieceUpgrade({
    id: 'chilling',
    slot: 'engraving',
    name: 'Chilling',
    category: 'Engraving · Counterplay',
    description: 'On score, slow Enemy Speed by {dmg:10%} (stackable up to {dmg:80%}) until the enemy acts.',
    visual: {
      icon: 'i-material-symbols-ac-unit',
      bgClass: 'bg-cyan-700/30',
      borderClass: 'border-cyan-300',
      iconColorClass: 'text-cyan-300'
    },
    onScore(ctx) {
      ctx.state.enemyChillStacks += 1
      ctx.events.push({
        type: 'ENEMY_CHILLED',
        stacks: ctx.state.enemyChillStacks,
        source: 'Chilling',
        cell: ctx.cell
      })
      const totalSlow = Math.min(80, ctx.state.enemyChillStacks * 10)
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Chilling',
        label: `Slow -${totalSlow}%`,
        cell: ctx.cell,
        tone: 'dmg'
      })
    }
  }),
  definePieceUpgrade({
    id: 'destined',
    slot: 'engraving',
    name: 'Destined',
    category: 'Engraving · Volatile Variant',
    description: 'Guaranteed {base:+25 Base} and {chance:1-in-2} chance for {coins:+4 Coins}.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-purple-600/30',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-300'
    },
    onScore(ctx) {
      ctx.addBase(25, 'Destined')
      if (rollChance(1, 2, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar })) {
        addCoins(ctx.state, 4, ctx.events, 'Destined')
      }
    }
  }),
  definePieceUpgrade({
    id: 'seasoned',
    slot: 'engraving',
    name: 'Seasoned',
    category: 'Engraving · Volatile Variant',
    description: 'Fixed {base:+50 Base} when scored.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-explore',
      bgClass: 'bg-sky-600/25',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    onScore(ctx) {
      ctx.addBase(50, 'Seasoned')
    }
  })
]
