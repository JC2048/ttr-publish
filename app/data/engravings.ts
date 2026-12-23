import { advancePlayerGauge } from '../engine/actionGauge'
import { addCoins, gainCharge } from '../engine/effects'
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
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-imayoh'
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
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-sora'
    },
    onScore(ctx) {
      if (!ctx.state.fatigueActive) {
        ctx.piece.wanderingBase = (ctx.piece.wanderingBase ?? 0) + 5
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
    category: 'Volatile Engraving',
    description: 'On piece scored: Heal {hp:+1 HP}.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-favorite',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-wakatake'
    },
    onScore(ctx) {
      ctx.healPlayer(1, 'Vampiric')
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
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-kohaku'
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
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-benimidori'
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
    description: '{chance:1 / 3} chance for {base:+25 Base} and {chance:1 / 5} chance for {coins:+4 Coins}.',
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-fuji'
    },
    onScore(ctx) {
      if (rollChance(1, 3, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })) {
        ctx.addBase(25, 'Fated')
      }
      if (rollChance(1, 5, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })) {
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
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-yamabuki'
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
    description: 'On piece scored: slow Enemy speed by {dmg:10%} (stackable up to {dmg:80%}) until the enemy acts.',
    visual: {
      icon: 'i-material-symbols-ac-unit',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-mizu'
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
    category: 'Volatile Engraving',
    description: 'Guaranteed {base:+25 Base} and {chance:1 / 2} chance for {coins:+4 Coins}.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-nadeshiko'
    },
    onScore(ctx) {
      ctx.addBase(25, 'Destined')
      if (rollChance(1, 2, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })) {
        addCoins(ctx.state, 4, ctx.events, 'Destined')
      }
    }
  }),
  definePieceUpgrade({
    id: 'seasoned',
    slot: 'engraving',
    name: 'Seasoned',
    category: 'Volatile Engraving',
    description: 'Fixed {base:+50 Base} when scored.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-explore',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-byakuroku'
    },
    onScore(ctx) {
      ctx.addBase(50, 'Seasoned')
    }
  }),
  definePieceUpgrade({
    id: 'focusing',
    slot: 'engraving',
    name: 'Focusing',
    category: 'Volatile Engraving',
    description: 'On piece scored: triggers the Focal Tile on this cell regardless of placement order.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-filter-center-focus',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-sora'
    }
  }),
  definePieceUpgrade({
    id: 'empowering',
    slot: 'engraving',
    name: 'Empowering',
    category: 'Engraving · Charge',
    description: 'On score (before Beacons): {charge:+1 Charge}.',
    visual: {
      icon: 'i-material-symbols-bolt',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-fuji'
    },
    onScore(ctx) {
      gainCharge(ctx.state, ctx.config, 1, ctx.events, 'Empowering', { cell: ctx.cell })
    }
  }),
  definePieceUpgrade({
    id: 'crowning',
    slot: 'engraving',
    name: 'Crowning',
    category: 'Engraving · Beacon',
    description: 'On finishing piece: all Beacons triggered during this scoring instance act as {count:+1} Level (does not stack).',
    visual: {
      icon: 'i-material-symbols-crown',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-yamabuki'
    }
  }),
  definePieceUpgrade({
    id: 'warding',
    slot: 'engraving',
    name: 'Warding',
    category: 'Engraving · Survival',
    description: 'On piece scored: {chance:1 / 2} chance to gain {count:1} Aegis.',
    visual: {
      icon: 'i-material-symbols-verified-user',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-wakatake'
    },
    onScore(ctx) {
      if (ctx.state.fatigueActive) return
      if (rollChance(1, 2, ctx.state, ctx.rngState, {
        hasGuidingStar: ctx.hasGuidingStar,
        guidingStarRolls: ctx.guidingStarRolls
      })) {
        ctx.gainAegis(1, 'Warding')
      }
    }
  })
]
