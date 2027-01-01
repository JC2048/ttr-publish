import { advancePlayerGauge } from '../engine/actionGauge'
import {
  addCoins,
  getActiveCharmCountWithPrism,
  hasActiveCharm,
  notifyGamblersLedger
} from '../engine/effects'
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
    description: '{retrigger:Retriggers} this piece {count:+1} time.',
    keywords: ['engraving', 'retrigger'],
    tags: ['engraving', 'resonant', 'retrigger'],
    visual: {
      icon: 'i-material-symbols-waves',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-benimidori'
    }
  }),
  definePieceUpgrade({
    id: 'fated',
    slot: 'engraving',
    name: 'Fated',
    category: 'Engraving · Probability',
    description: '{chance:1/4} chance: {mult:+20 mult}. {chance:1/8} chance: {coins:+$5}.',
    keywords: ['engraving'],
    tags: ['mult', 'chance', 'coins', 'engraving', 'fated', 'probability'],
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-fuji'
    },
    onScore(ctx) {
      let multHit = rollChance(1, 4, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })
      let coinsHit = rollChance(1, 8, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })
      if ((multHit || coinsHit) && hasActiveCharm(ctx.state, 'destinys_thread')) {
        multHit = true
        coinsHit = true
      }
      if (multHit && coinsHit) {
        ctx.state.fatedBothSucceededThisCombat = true
      }
      if (multHit) {
        ctx.addMult(20, 'Fated')
        notifyGamblersLedger(ctx.state, ctx.events, 'base', ctx.cell)
      }
      if (coinsHit) {
        addCoins(ctx.state, 5, ctx.events, 'Fated')
        notifyGamblersLedger(ctx.state, ctx.events, 'coins', ctx.cell)
      }
    }
  }),
  definePieceUpgrade({
    id: 'swift',
    slot: 'engraving',
    name: 'Swift',
    category: 'Engraving · Tempo',
    description: '{trigger:On place:} {advance:advance} {count:15%}.',
    keywords: ['engraving', 'advance'],
    tags: ['advance', 'engraving', 'swift', 'tempo'],
    visual: {
      icon: 'i-material-symbols-bolt',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-yamabuki'
    },
    onPiecePlaced(ctx) {
      advancePlayerGauge(ctx.state, 15, ctx.config, ctx.events, 'Swift', { cell: ctx.cell, run: ctx.run })
    }
  }),
  definePieceUpgrade({
    id: 'destined',
    slot: 'engraving',
    name: 'Destined',
    category: 'Volatile Engraving',
    description: '{mult:+20 mult}. {chance:1/4} chance: {coins:+$5}.',
    keywords: ['engraving', 'volatile'],
    tags: ['mult', 'chance', 'coins', 'destined', 'engraving', 'probability', 'volatile'],
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-np-sumi',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-nadeshiko'
    },
    onScore(ctx) {
      ctx.addMult(20, 'Destined')
      notifyGamblersLedger(ctx.state, ctx.events, 'base', ctx.cell)
      if (rollChance(1, 4, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })) {
        addCoins(ctx.state, 5, ctx.events, 'Destined')
        notifyGamblersLedger(ctx.state, ctx.events, 'coins', ctx.cell)
      }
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
        const wasAtMax = ctx.state.aegisStacks >= (ctx.config.aegisMaxStacks ?? 3)
        ctx.gainAegis(1, 'Warding')
        if (wasAtMax) {
          const mendCount = getActiveCharmCountWithPrism(ctx.state, 'mending_ward')
          for (let i = 0; i < mendCount; i++) {
            if (rollChance(1, 3, ctx.state, ctx.rngState, {
              hasGuidingStar: ctx.hasGuidingStar,
              guidingStarRolls: ctx.guidingStarRolls,
              rabbitsFootMode: 'positive_reroll'
            })) {
              ctx.healPlayer(1, 'Mending Ward')
            }
          }
        }
      }
    }
  })
]
