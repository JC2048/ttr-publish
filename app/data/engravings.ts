import { advancePlayerGauge, staggerEnemyGauge } from '../engine/actionGauge'
import { addCoins, getSeasonedBaseValue, isCharmActive } from '../engine/effects'
import { definePieceUpgrade } from '../engine/factories'
import { rollChance } from '../engine/rng'

// TODO: Confirm final Material Symbols icon choices for individual Engravings.
export const ENGRAVINGS = [
  definePieceUpgrade({
    id: 'blazing',
    slot: 'engraving',
    name: 'Blazing',
    category: 'Engraving · Additive',
    description: '{mult:+3 mult}.',
    keywords: ['engraving'],
    tags: ['additive', 'blazing', 'engraving', 'mult'],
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
    description: '{trigger:On score:} permanently {base:+2 base}.',
    keywords: ['engraving'],
    tags: ['base', 'engraving', 'growth', 'wandering'],
    visual: {
      icon: 'i-material-symbols-explore',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-sora'
    },
    onScore(ctx) {
      const compassCount = ctx.state.charms.filter(
        c => c.defId === 'drafting_compass' && isCharmActive(ctx.state, c.uid)
      ).length
      const gain = 2 + 4 * compassCount
      ctx.piece.wanderingBase = (ctx.piece.wanderingBase ?? 0) + gain
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Wandering',
        label: `Grew +${gain} Base`,
        cell: ctx.cell,
        value: gain,
        tone: 'base'
      })
    }
  }),
  definePieceUpgrade({
    id: 'vampiric',
    slot: 'engraving',
    name: 'Vampiric',
    category: 'Volatile Engraving',
    description: '{trigger:On score:} heal {hp:1 HP}.',
    keywords: ['engraving', 'volatile'],
    tags: ['engraving', 'heal', 'survival', 'vampiric', 'volatile'],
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
    id: 'resonant',
    slot: 'engraving',
    name: 'Resonant',
    category: 'Engraving · Retrigger',
    description: '{retrigger:Retriggers} the tile beneath it {count:+1} time.',
    keywords: ['engraving', 'retrigger'],
    tags: ['engraving', 'resonant', 'retrigger', 'tile'],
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
    description: '{chance:1/3} chance: {base:+25 base}. {chance:1/5} chance: {coins:+$4}.',
    keywords: ['engraving'],
    tags: ['base', 'chance', 'coins', 'engraving', 'fated', 'probability'],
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
    description: '{trigger:On score:} {advance:advance} {count:25%}.',
    keywords: ['engraving', 'advance'],
    tags: ['advance', 'engraving', 'swift', 'tempo'],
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
    description: '{trigger:On score:} {stagger:stagger} enemy {count:10%}.',
    keywords: ['engraving', 'stagger'],
    tags: ['chilling', 'counterplay', 'engraving', 'stagger'],
    visual: {
      icon: 'i-material-symbols-ac-unit',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-mizu'
    },
    onScore(ctx) {
      staggerEnemyGauge(ctx.state, 10, ctx.events, 'Chilling', ctx.cell)
    }
  }),
  definePieceUpgrade({
    id: 'destined',
    slot: 'engraving',
    name: 'Destined',
    category: 'Volatile Engraving',
    description: '{base:+25 base}. {chance:1/2} chance: {coins:+$4}.',
    keywords: ['engraving', 'volatile'],
    tags: ['base', 'chance', 'coins', 'destined', 'engraving', 'probability', 'volatile'],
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
    description: '{base:+50 base} ({base:+4} per round).',
    keywords: ['engraving', 'volatile'],
    tags: ['base', 'engraving', 'growth', 'seasoned', 'volatile', 'wandering'],
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-explore',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-byakuroku'
    },
    onScore(ctx) {
      ctx.addBase(getSeasonedBaseValue(ctx.run, ctx.state), 'Seasoned')
    }
  }),
  definePieceUpgrade({
    id: 'crowning',
    slot: 'engraving',
    name: 'Crowning',
    category: 'Engraving · Beacon',
    description: '{trigger:If finishing piece:} triggered beacons act as {count:+1} level.',
    keywords: ['engraving'],
    tags: ['beacon', 'crowning', 'engraving', 'level'],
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
    description: '{trigger:On score:} {chance:1/2} chance for {shield:+1 shield}.',
    keywords: ['engraving', 'shield'],
    tags: ['chance', 'engraving', 'shield', 'survival', 'warding'],
    visual: {
      icon: 'i-material-symbols-health-and-safety',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-wakatake'
    },
    onScore(ctx) {
      if (rollChance(1, 2, ctx.state, ctx.rngState, {
        hasGuidingStar: ctx.hasGuidingStar,
        guidingStarRolls: ctx.guidingStarRolls
      })) {
        ctx.gainAegis(1, 'Warding')
      }
    }
  })
]
