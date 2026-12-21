import { addCoins } from '../engine/effects'
import { definePieceUpgrade } from '../engine/factories'

// TODO: Confirm final Material Symbols icon choices for individual Materials.
export const MATERIALS = [
  definePieceUpgrade({
    id: 'iron',
    slot: 'material',
    name: 'Iron',
    category: 'Material · Additive',
    description: '{base:+25 Base} when scored.',
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-sky-700/45',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-200'
    },
    onScore(ctx) {
      ctx.addBase(25, 'Iron')
    }
  }),
  definePieceUpgrade({
    id: 'gold',
    slot: 'material',
    name: 'Gold',
    category: 'Material · Currency',
    description: '{coins:+3 Coins} when scored ({coins:+1 Coin} if cleared by Wipe).',
    visual: {
      icon: 'i-material-symbols-monetization-on',
      bgClass: 'bg-yellow-500/25',
      borderClass: 'border-yellow-400',
      iconColorClass: 'text-yellow-300'
    },
    onScore(ctx) {
      addCoins(ctx.state, 3, ctx.events, 'Gold')
    }
  }),
  definePieceUpgrade({
    id: 'glass',
    slot: 'material',
    name: 'Glass',
    category: 'Material · Mult / Hazard',
    description: '{mult:×2 Mult} on score. {chance:1-in-3} chance to shatter permanently after scoring.',
    visual: {
      icon: 'i-material-symbols-diamond',
      bgClass: 'bg-cyan-400/20',
      borderClass: 'border-cyan-200 border-dashed',
      iconColorClass: 'text-cyan-200'
    },
    onScore(ctx) {
      ctx.mulMult(2, 'Glass')
    }
  }),
  definePieceUpgrade({
    id: 'jade',
    slot: 'material',
    name: 'Jade',
    category: 'Material · Growth',
    description: 'Permanently gains {mult:+0.5 Mult} every time this piece scores.',
    visual: {
      icon: 'i-material-symbols-hexagon',
      bgClass: 'bg-emerald-600/30',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    },
    onScore(ctx) {
      if (!ctx.state.fatigueActive) {
        ctx.piece.bonusMult = Number((ctx.piece.bonusMult + 0.5).toFixed(2))
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Jade',
          label: 'Grew +0.5 Mult',
          cell: ctx.cell,
          value: 0.5,
          tone: 'mult'
        })
      }
    }
  }),
  definePieceUpgrade({
    id: 'obsidian',
    slot: 'material',
    name: 'Obsidian',
    category: 'Material · Survival',
    description: 'Survives {count:1} Board Wipe and deals {dmg:20} follow-up damage when wiped.',
    survivesFirstWipe: true,
    visual: {
      icon: 'i-material-symbols-security',
      bgClass: 'bg-purple-900/50',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-300'
    }
  }),
  definePieceUpgrade({
    id: 'neon',
    slot: 'material',
    name: 'Neon',
    category: 'Material · Wild',
    description: '{mult:+2 Mult}; counts as any Material for Beacon and Charm conditions.',
    isWildMaterial: true,
    visual: {
      icon: 'i-material-symbols-bolt',
      bgClass: 'bg-fuchsia-600/30',
      borderClass: 'border-fuchsia-400',
      iconColorClass: 'text-fuchsia-300'
    },
    onScore(ctx) {
      ctx.addMult(2, 'Neon')
    }
  }),
  definePieceUpgrade({
    id: 'clear_jade',
    slot: 'material',
    name: 'Clear Jade',
    category: 'Material · Volatile Variant',
    description: 'Fixed {mult:+5 Mult} when scored.',
    volatileOnly: true,
    visual: {
      icon: 'i-material-symbols-hexagon',
      bgClass: 'bg-emerald-600/30',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    },
    onScore(ctx) {
      ctx.addMult(5, 'Clear Jade')
    }
  }),
  definePieceUpgrade({
    id: 'fiberglass',
    slot: 'material',
    name: 'Fiberglass',
    category: 'Material · Volatile Variant',
    description: 'Fixed {mult:×2 Mult} on score (cannot shatter).',
    volatileOnly: true,
    cannotShatter: true,
    visual: {
      icon: 'i-material-symbols-diamond',
      bgClass: 'bg-cyan-400/20',
      borderClass: 'border-cyan-200 border-dashed',
      iconColorClass: 'text-cyan-200'
    },
    onScore(ctx) {
      ctx.mulMult(2, 'Fiberglass')
    }
  })
]
