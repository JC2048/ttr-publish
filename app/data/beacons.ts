import { delayEnemyGauge } from '../engine/actionGauge'
import {
  addCoins,
  getEffectiveMaterial,
  getOrthogonalNeighbors,
  withPerRoundCap
} from '../engine/effects'
import { defineBeacon } from '../engine/factories'
import { STANDARD_LINES, type CellIndex, type MaterialId } from '../engine/types'

// TODO: Confirm provisional Beacon prices, rarities, and Material Symbols icons.
export const BEACONS = [
  defineBeacon({
    id: 'power_beam',
    name: 'Power Beam',
    category: 'Beacon · Additive',
    description: '{base:+45 Base} when this line scores.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-wb-sunny',
      bgClass: 'bg-np-noshime/85',
      borderClass: 'border-np-sora',
      iconColorClass: 'text-np-sora'
    },
    onScoreLine(ctx) {
      ctx.addBase(45, 'Power Beam')
    }
  }),
  defineBeacon({
    id: 'momentum_flare',
    name: 'Momentum Flare',
    category: 'Beacon · Additive',
    description: '{mult:+4 Mult} when this line scores.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-flare',
      bgClass: 'bg-np-kuwazome/85',
      borderClass: 'border-np-imayoh',
      iconColorClass: 'text-np-imayoh'
    },
    onScoreLine(ctx) {
      ctx.addMult(4, 'Momentum Flare')
    }
  }),
  defineBeacon({
    id: 'overclock_beam',
    name: 'Overclock Beam',
    category: 'Beacon · Mult',
    description: '{mult:×1.5 Mult} when this line scores.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-bolt',
      bgClass: 'bg-np-kuwazome/95',
      borderClass: 'border-np-enji',
      iconColorClass: 'text-np-nadeshiko'
    },
    onScoreLine(ctx) {
      ctx.mulMult(1.5, 'Overclock Beam')
    }
  }),
  defineBeacon({
    id: 'pure_alloy_beam',
    name: 'Pure-Alloy Beam',
    category: 'Beacon · Conditional',
    description: '{mult:×2.5 Mult} if all {count:3} pieces share the same Material (Neon is wild).',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-auto-awesome',
      bgClass: 'bg-np-tetsukon/90',
      borderClass: 'border-np-nadeshiko',
      iconColorClass: 'text-np-nadeshiko'
    },
    onScoreLine(ctx) {
      if (ctx.pieces.length < 3) return
      const mats = ctx.pieces.map(p => getEffectiveMaterial(p.piece))
      if (mats.some(m => !m)) return
      const concrete = mats.filter((m): m is MaterialId => Boolean(m) && m !== 'neon')
      if (concrete.length === 0 || concrete.every(m => m === concrete[0])) {
        ctx.mulMult(2.5, 'Pure-Alloy Beam')
      }
    }
  }),
  defineBeacon({
    id: 'cornerstone_lantern',
    name: 'Cornerstone Lantern',
    category: 'Beacon · Conditional',
    description: '{mult:×2 Mult} if mounted on a Diagonal line.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-change-history',
      bgClass: 'bg-np-kyara/85',
      borderClass: 'border-np-imayoh',
      iconColorClass: 'text-np-yamabuki'
    },
    onScoreLine(ctx) {
      if (ctx.line.isDiagonal) {
        ctx.mulMult(2, 'Cornerstone Lantern')
      }
    }
  }),
  defineBeacon({
    id: 'toll_lantern',
    name: 'Toll Lantern',
    category: 'Beacon · Counterplay',
    description: '{coins:+1 Coin} whenever O is placed on this line (max {count:3} Coins/round).',
    rarity: 'common',
    cost: 3,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-toll',
      bgClass: 'bg-np-kyara/80',
      borderClass: 'border-np-yamabuki',
      iconColorClass: 'text-np-usugaki'
    },
    onEnemyPlaced(ctx, _lineId, item) {
      withPerRoundCap(ctx.state, `toll_${item.uid}`, 3, () => {
        addCoins(ctx.state, 1, ctx.events, 'Toll Lantern')
      }, { respectFatigue: true })
    }
  }),
  defineBeacon({
    id: 'cooling_spire',
    name: 'Cooling Spire',
    category: 'Beacon · Survival',
    description: 'Resets the Board Wipe doubling counter back to {dmg:1} dmg when this line scores.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-ac-unit',
      bgClass: 'bg-np-onando/90',
      borderClass: 'border-np-mizu',
      iconColorClass: 'text-np-byakuroku'
    },
    onScoreLine(ctx) {
      if (ctx.state.wipeCountThisFight > 0) {
        ctx.state.wipeCountThisFight = 0
        ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Cooling Spire', label: 'Wipe Reset!', tone: 'hp' })
      }
    }
  }),
  defineBeacon({
    id: 'passing_torch',
    name: 'Passing Torch',
    category: 'Beacon · Retrigger',
    description: 'When this line scores, also triggers {count:1} adjacent Beacon clockwise (no cycles).',
    rarity: 'rare',
    cost: 7,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-content-copy',
      bgClass: 'bg-np-tetsukon/90',
      borderClass: 'border-np-benimidori',
      iconColorClass: 'text-np-sora'
    }
  }),
  defineBeacon({
    id: 'pulse_spire',
    name: 'Pulse Spire',
    category: 'Beacon · Retrigger',
    description: 'Adds {count:+1} external retrigger cycle to the middle piece of this scored line.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-replay',
      bgClass: 'bg-np-tetsukon/85',
      borderClass: 'border-np-fuji',
      iconColorClass: 'text-np-benimidori'
    },
    getExternalRetriggerCount(_line, _cell, pieceIndexInLine) {
      return pieceIndexInLine === 1 ? 1 : 0
    }
  }),
  defineBeacon({
    id: 'tractor_beam',
    name: 'Tractor Beam',
    category: 'Beacon · Spatial',
    description: 'After clear, pulls {count:1} surviving adjacent X into this line (no cascade).',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-north-west',
      bgClass: 'bg-np-onando/85',
      borderClass: 'border-np-rokusyoh',
      iconColorClass: 'text-np-byakuroku'
    },
    onPostClear(ctx, lineId) {
      const targetLineCells = STANDARD_LINES[lineId]
      const emptySlot = targetLineCells.find(c => ctx.state.grid[c] === null && !ctx.state.sealedCells.includes(c) && !ctx.state.crackedCells.includes(c))
      if (emptySlot === undefined) return
      const neighbors = getOrthogonalNeighbors(emptySlot)
      const donorCell = neighbors.find(nc => {
        if (targetLineCells.includes(nc)) return false
        const p = ctx.state.grid[nc]
        return p != null && p.owner === 'player'
      })
      if (donorCell === undefined) return
      const mover = ctx.state.grid[donorCell]
      if (!mover) return
      ctx.state.grid[emptySlot] = mover
      ctx.state.grid[donorCell] = null
      ctx.events.push({
        type: 'PIECE_MOVED',
        from: donorCell,
        to: emptySlot as CellIndex,
        pieceUid: mover.uid,
        reason: 'Tractor Beam'
      })
    }
  }),
  defineBeacon({
    id: 'guiding_star',
    name: 'Guiding Star',
    category: 'Beacon · Probability',
    description: 'Friendly chance rolls on this line roll {count:2} times and take the best outcome.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    grantsGuidingStar: true,
    visual: {
      icon: 'i-material-symbols-star',
      bgClass: 'bg-np-tetsukon/90',
      borderClass: 'border-np-fuji',
      iconColorClass: 'text-np-yamabuki'
    }
  }),
  defineBeacon({
    id: 'strobe_flare',
    name: 'Strobe Flare',
    category: 'Beacon · Counterplay',
    description: 'Scoring this line delays Enemy Gauge by {dmg:-35%}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-flash-on',
      bgClass: 'bg-np-kyara/85',
      borderClass: 'border-np-kohaku',
      iconColorClass: 'text-np-usugaki'
    },
    onScoreLine(ctx) {
      delayEnemyGauge(ctx.state, 35, ctx.events, 'Strobe Flare')
    }
  }),
  defineBeacon({
    id: 'tailwind_beam',
    name: 'Tailwind Beam',
    category: 'Beacon · Tempo',
    description: 'While at least {count:1} of your pieces sits on this line, increase Player speed by {count:15}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-air',
      bgClass: 'bg-np-noshime/85',
      borderClass: 'border-np-mizu',
      iconColorClass: 'text-np-sora'
    },
    getSpeedModifiers(state, lineId) {
      const cells = STANDARD_LINES[lineId]
      const hasX = cells.some(c => state.grid[c]?.owner === 'player')
      return hasX ? { playerSpeed: 15 } : {}
    }
  }),
  defineBeacon({
    id: 'gilded_lantern',
    name: 'Gilded Lantern',
    category: 'Beacon · Economy',
    description: 'Scoring this line grants {coins:+1 Coin} per distinct Material in the line (max {coins:3c}/round).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-paid',
      bgClass: 'bg-np-kyara/85',
      borderClass: 'border-np-yamabuki',
      iconColorClass: 'text-np-yamabuki'
    },
    onScoreLine(ctx, item) {
      const key = `gilded_lantern_${item.uid}`
      const used = ctx.state.capUsage[key] ?? 0
      const remaining = Math.max(0, 3 - used)
      if (remaining <= 0 || ctx.state.fatigueActive) return
      const distinctMats = new Set<MaterialId>()
      for (const lp of ctx.pieces) {
        const m = getEffectiveMaterial(lp.piece)
        if (m) distinctMats.add(m)
      }
      const payout = Math.min(remaining, distinctMats.size)
      if (payout > 0) {
        ctx.state.capUsage[key] = used + payout
        addCoins(ctx.state, payout, ctx.events, 'Gilded Lantern')
      }
    }
  }),
  defineBeacon({
    id: 'salvage_flare',
    name: 'Salvage Flare',
    category: 'Beacon · Economy',
    description: 'Whenever a Volatile clears on this line, gain {coins:+3 Coins} (max {count:1}/round).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-recycling',
      bgClass: 'bg-np-kyara/80',
      borderClass: 'border-np-usugaki',
      iconColorClass: 'text-np-yamabuki'
    },
    onPostClear(ctx, _lineId, item) {
      if (!ctx.clearedPieces.some(cp => cp.piece.isVolatile)) return
      withPerRoundCap(ctx.state, `salvage_flare_${item.uid}`, 1, () => {
        addCoins(ctx.state, 3, ctx.events, 'Salvage Flare')
      }, { respectFatigue: true })
    }
  }),
  defineBeacon({
    id: 'prism_beam',
    name: 'Prism Beam',
    category: 'Beacon · Growth',
    description: 'Gains {base:+10 Base} for {count:3} same-Material pieces here, or {mult:+0.2× Mult} for {count:3} different Materials.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0, bonusMultX: 1 }),
    visual: {
      icon: 'i-material-symbols-prism',
      bgClass: 'bg-np-tetsukon/85',
      borderClass: 'border-np-nadeshiko',
      iconColorClass: 'text-np-sora',
      badgeColorClass: 'text-sky-400'
    },
    onScoreLine(ctx, item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      const mx = typeof item.runtime.bonusMultX === 'number' ? item.runtime.bonusMultX : 1
      if (b > 0) ctx.addBase(b, 'Prism Beam')
      if (mx > 1) ctx.mulMult(mx, 'Prism Beam')

      // Guardrail (omitted from UI description): plain pieces with no Material do not count.
      if (ctx.state.fatigueActive || ctx.pieces.length < 3) return
      const mats = ctx.pieces.map(p => getEffectiveMaterial(p.piece))
      if (mats.some(m => !m)) return
      const concrete = mats.filter((m): m is MaterialId => Boolean(m) && m !== 'neon')
      const uniqueConcrete = new Set(concrete)

      if (concrete.length === 0 || uniqueConcrete.size === 1) {
        item.runtime.bonusBase = b + 10
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Prism Beam',
          label: `Grew +10 Base`,
          value: 10,
          tone: 'base'
        })
      } else if (uniqueConcrete.size === concrete.length) {
        const nextMx = Number((mx + 0.2).toFixed(2))
        item.runtime.bonusMultX = nextMx
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Prism Beam',
          label: `Grew +0.2× Mult`,
          value: 0.2,
          tone: 'mult'
        })
      }
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      const mx = typeof item.runtime.bonusMultX === 'number' ? item.runtime.bonusMultX : 1
      if (mx > 1 && b > 0) return `+${b}/×${mx}`
      if (mx > 1) return `×${mx}`
      if (b > 0) return `+${b}`
      return undefined
    }
  }),
  defineBeacon({
    id: 'harmonic_lantern',
    name: 'Harmonic Lantern',
    category: 'Beacon · Growth',
    description: 'Permanently gains {mult:+1 Mult} when this line scores if all {count:3} pieces have both a Material and an Engraving.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-graphic-eq',
      bgClass: 'bg-np-kuwazome/85',
      borderClass: 'border-np-fuji',
      iconColorClass: 'text-np-imayoh',
      badgeColorClass: 'text-rose-400'
    },
    onScoreLine(ctx, item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (m > 0) ctx.addMult(m, 'Harmonic Lantern')
      if (
        !ctx.state.fatigueActive
        && ctx.pieces.length === 3
        && ctx.pieces.every(p => Boolean(getEffectiveMaterial(p.piece)) && Boolean(p.piece.engraving))
      ) {
        item.runtime.bonusMult = m + 1
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Harmonic Lantern',
          label: `Grew +1 Mult`,
          value: 1,
          tone: 'mult'
        })
      }
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return m > 0 ? `+${m}` : undefined
    }
  })
]
