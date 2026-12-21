import { addCoins, isCharmActive } from '../engine/effects'
import { definePieceUpgrade, getCharmDef } from '../engine/factories'

// TODO: Confirm final Material Symbols icon choices for individual Materials.
export const MATERIALS = [
  definePieceUpgrade({
    id: 'steel',
    slot: 'material',
    name: 'Steel',
    category: 'Material · Additive',
    description: '{base:+25 Base} when scored.',
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-sky-700/45',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-200'
    },
    onScore(ctx) {
      ctx.addBase(25, 'Steel')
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
        let growthMult = 1
        for (const c of ctx.state.charms) {
          if (!isCharmActive(ctx.state, c.uid)) continue
          const gm = getCharmDef(c.defId)?.jadeGrowthMult
          if (gm && gm > growthMult) growthMult = gm
        }
        const gain = Number((0.5 * growthMult).toFixed(2))
        ctx.piece.bonusMult = Number((ctx.piece.bonusMult + gain).toFixed(2))
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Jade',
          label: `Grew +${gain} Mult`,
          cell: ctx.cell,
          value: gain,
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
    description: 'Survives {count:1} line clear or Board Wipe (hourglass resets when redrawn).',
    survivesFirstClearOrWipe: true,
    visual: {
      icon: 'i-material-symbols-security',
      bgClass: 'bg-purple-900/50',
      borderClass: 'border-purple-400',
      iconColorClass: 'text-purple-300'
    }
  }),
  definePieceUpgrade({
    id: 'amber',
    slot: 'material',
    name: 'Amber',
    category: 'Material · Support',
    description: 'Cannot trigger a line score when placed. A {count:3}-Amber line stays dormant. Excluded from Volatiles.',
    cannotCompleteLine: true,
    excludeFromVolatile: true,
    visual: {
      icon: 'i-material-symbols-spa',
      bgClass: 'bg-amber-600/35',
      borderClass: 'border-amber-400',
      iconColorClass: 'text-amber-300'
    }
  }),
  definePieceUpgrade({
    id: 'copper',
    slot: 'material',
    name: 'Copper',
    category: 'Material · Spatial',
    description: 'When scored, triggers the Tile beneath every other orthogonally connected Copper piece.',
    triggersConnectedCopperTiles: true,
    visual: {
      icon: 'i-material-symbols-cable',
      bgClass: 'bg-orange-700/35',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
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
      let bonus = 0
      for (const c of ctx.state.charms) {
        if (!isCharmActive(ctx.state, c.uid)) continue
        const bm = getCharmDef(c.defId)?.clearJadeBonusMult
        if (bm) bonus += bm
      }
      ctx.addMult(5 + bonus, 'Clear Jade')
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
