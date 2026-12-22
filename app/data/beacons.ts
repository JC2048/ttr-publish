import { addEnemySpeedSlowPct, advancePlayerGauge } from '../engine/actionGauge'
import {
  addCoins,
  gainCharge,
  getEffectiveMaterial,
  getMaterialMatches,
  isFullCharge,
  notifyFortuneBeaconCoins,
  spendCharge,
  withPerRoundCap
} from '../engine/effects'
import { defineBeacon } from '../engine/factories'
import { STANDARD_LINES, type MaterialId } from '../engine/types'

function pickLevelValue<T>(table: readonly T[], level: number): T {
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(level) - 1))
  return table[idx]!
}

const RADIANT_STYLE = {
  bgClass: 'bg-np-kuwazome/90',
  borderClass: 'border-np-imayoh',
  iconColorClass: 'text-np-imayoh'
} as const

const VANGUARD_STYLE = {
  bgClass: 'bg-np-noshime/90',
  borderClass: 'border-np-sora',
  iconColorClass: 'text-np-sora'
} as const

const KINETIC_STYLE = {
  bgClass: 'bg-np-onando/90',
  borderClass: 'border-np-rokusyoh',
  iconColorClass: 'text-np-rokusyoh'
} as const

const FORTUNE_STYLE = {
  bgClass: 'bg-np-kyara/90',
  borderClass: 'border-np-yamabuki',
  iconColorClass: 'text-np-yamabuki'
} as const

const VOLTAIC_STYLE = {
  bgClass: 'bg-np-tetsukon/90',
  borderClass: 'border-np-fuji',
  iconColorClass: 'text-np-fuji'
} as const

const TYPELESS_STYLE = {
  bgClass: 'bg-np-sumi/90',
  borderClass: 'border-np-shironezumi',
  iconColorClass: 'text-np-shironezumi'
} as const

// TODO: Confirm provisional Beacon Material Symbols icons.
export const BEACONS = [
  // --- Typeless (1) ---
  defineBeacon({
    id: 'guiding_star',
    name: 'Guiding Star',
    beaconCategory: 'typeless',
    category: 'Typeless · Utility',
    description: 'Friendly chance rolls on this line roll {count:2 / 3 / 4 / 5} times and take the best outcome.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    grantsGuidingStar: true,
    visual: {
      icon: 'i-material-symbols-star',
      ...TYPELESS_STYLE
    }
  }),

  // --- Radiant (5 — Mult) ---
  defineBeacon({
    id: 'momentum_flare',
    name: 'Momentum Flare',
    beaconCategory: 'radiant',
    category: 'Radiant · Mult',
    description: 'On line trigger: {mult:+4 / +6 / +8 / +10 Mult}. If Charge ≥ {count:2}, spend {count:2} Charge to double this bonus.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-flare',
      ...RADIANT_STYLE
    },
    onScoreLine(ctx, _item, level) {
      let bonus = pickLevelValue([4, 6, 8, 10], level)
      if (ctx.state.charge >= 2) {
        const spent = spendCharge(ctx.run, ctx.state, ctx.config, 2, ctx.events, 'Momentum Flare', { duringScoring: true })
        if (spent >= 2) bonus *= 2
      }
      ctx.addMult(bonus, 'Momentum Flare')
    }
  }),
  defineBeacon({
    id: 'ember_sconce',
    name: 'Ember Sconce',
    beaconCategory: 'radiant',
    category: 'Radiant · Mult',
    description: 'On piece scored: {mult:+1 / +2 / +3 / +4 Mult}.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-local-fire-department',
      ...RADIANT_STYLE
    },
    onScorePiece(ctx, _lineId, _item, level) {
      ctx.addMult(pickLevelValue([1, 2, 3, 4], level), 'Ember Sconce')
    }
  }),
  defineBeacon({
    id: 'capacitor_beam',
    name: 'Capacitor Beam',
    beaconCategory: 'radiant',
    category: 'Radiant · Mult',
    description: 'On line trigger: {mult:+1 / +2 / +3 / +4 Mult} per Charge currently held (does not spend Charge).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-electric-bolt',
      ...RADIANT_STYLE
    },
    onScoreLine(ctx, _item, level) {
      const perCharge = pickLevelValue([1, 2, 3, 4], level)
      const total = perCharge * ctx.state.charge
      if (total > 0) ctx.addMult(total, 'Capacitor Beam')
    }
  }),
  defineBeacon({
    id: 'harmonic_lantern',
    name: 'Harmonic Lantern',
    beaconCategory: 'radiant',
    category: 'Radiant · Mult',
    description: 'On line trigger: If all {count:3} pieces have Material & Engraving: permanently gains {mult:+2 / +3 / +4 / +5 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusMult: 0 }),
    visual: {
      icon: 'i-material-symbols-graphic-eq',
      ...RADIANT_STYLE,
      badgeColorClass: 'text-rose-400'
    },
    onScoreLine(ctx, item, level) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (m > 0) ctx.addMult(m, 'Harmonic Lantern')
      if (
        !ctx.state.fatigueActive
        && ctx.pieces.length === 3
        && ctx.pieces.every(p => Boolean(getEffectiveMaterial(p.piece)) && Boolean(p.piece.engraving))
      ) {
        const gain = pickLevelValue([2, 3, 4, 5], level)
        item.runtime.bonusMult = m + gain
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Harmonic Lantern',
          label: `Grew +${gain} Mult`,
          value: gain,
          tone: 'mult'
        })
      }
    },
    getLiveBadge(item) {
      const m = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return m > 0 ? `+${m}` : undefined
    }
  }),
  defineBeacon({
    id: 'supernova_spire',
    name: 'Supernova Spire',
    beaconCategory: 'radiant',
    category: 'Radiant · Mult',
    description: 'On line trigger: Spend all Charge (up to cap): {mult:×(1 + 0.25 / 0.5 / 0.75 / 1.0 × Charge)} Mult.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-brightness-7',
      ...RADIANT_STYLE
    },
    onScoreLine(ctx, _item, level) {
      const spent = spendCharge(ctx.run, ctx.state, ctx.config, ctx.state.charge, ctx.events, 'Supernova Spire', {
        duringScoring: true,
        spendAllUpToCap: true
      })
      if (spent <= 0) return
      const step = pickLevelValue([0.25, 0.5, 0.75, 1.0], level)
      const mult = Number((1 + step * spent).toFixed(2))
      ctx.mulMult(mult, 'Supernova Spire')
    }
  }),

  // --- Vanguard (5 — Base) ---
  defineBeacon({
    id: 'power_beam',
    name: 'Power Beam',
    beaconCategory: 'vanguard',
    category: 'Vanguard · Base',
    description: 'On line trigger: {base:+30 / +60 / +90 / +120 Base}.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    visual: {
      icon: 'i-material-symbols-wb-sunny',
      ...VANGUARD_STYLE
    },
    onScoreLine(ctx, _item, level) {
      ctx.addBase(pickLevelValue([30, 60, 90, 120], level), 'Power Beam')
    }
  }),
  defineBeacon({
    id: 'anvil_beacon',
    name: 'Anvil Beacon',
    beaconCategory: 'vanguard',
    category: 'Vanguard · Base',
    description: 'On piece played: First piece on this line spends {count:1} Charge to permanently add {base:+5 / +10 / +15 / +20 Base} to that piece (resets on any player line trigger).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    usesCharge: true,
    initRuntime: () => ({ usedSinceScore: false }),
    visual: {
      icon: 'i-material-symbols-hardware',
      ...VANGUARD_STYLE
    },
    onPiecePlaced(ctx, _lineId, item, level) {
      if (item.runtime.usedSinceScore) return
      if (ctx.state.charge < 1) return
      const spent = spendCharge(ctx.run, ctx.state, ctx.config, 1, ctx.events, 'Anvil Beacon', {
        duringScoring: false,
        cell: ctx.cell
      })
      if (spent < 1) return
      item.runtime.usedSinceScore = true
      if (!ctx.state.fatigueActive) {
        const gain = pickLevelValue([5, 10, 15, 20], level)
        ctx.piece.bonusBase += gain
        ctx.events.push({
          type: 'PIECE_MUTATED',
          cell: ctx.cell,
          pieceUid: ctx.piece.uid,
          label: `+${gain} Base`,
          bonusBase: ctx.piece.bonusBase
        })
      }
    }
  }),
  defineBeacon({
    id: 'bastion_lamp',
    name: 'Bastion Lamp',
    beaconCategory: 'vanguard',
    category: 'Vanguard · Base',
    description: 'On Enemy piece played: {base:+15 / +30 / +45 / +60 Base} for the rest of the round.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    initRuntime: () => ({ roundBase: 0 }),
    visual: {
      icon: 'i-material-symbols-shield',
      ...VANGUARD_STYLE,
      badgeColorClass: 'text-sky-400'
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      const gain = pickLevelValue([15, 30, 45, 60], level)
      const cur = typeof item.runtime.roundBase === 'number' ? item.runtime.roundBase : 0
      item.runtime.roundBase = cur + gain
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Bastion Lamp',
        label: `+${gain} Base (${item.runtime.roundBase})`,
        cell: ctx.cell,
        value: gain,
        tone: 'base'
      })
    },
    onScoreLine(ctx, item) {
      const b = typeof item.runtime.roundBase === 'number' ? item.runtime.roundBase : 0
      if (b > 0) ctx.addBase(b, 'Bastion Lamp')
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.roundBase === 'number' ? item.runtime.roundBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineBeacon({
    id: 'prism_beam',
    name: 'Prism Beam',
    beaconCategory: 'vanguard',
    category: 'Vanguard · Base',
    description: 'On line trigger: Permanently gains {base:+8 / +16 / +24 / +32 Base} for {count:3} same-Material or {count:3} different-Material pieces.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-prism',
      ...VANGUARD_STYLE,
      badgeColorClass: 'text-sky-400'
    },
    onScoreLine(ctx, item, level) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (b > 0) ctx.addBase(b, 'Prism Beam')
      if (ctx.state.fatigueActive || ctx.pieces.length < 3) return
      const mats = ctx.pieces.map(p => getEffectiveMaterial(p.piece))
      if (mats.some(m => !m)) return
      const concrete = mats.filter((m): m is MaterialId => Boolean(m) && m !== 'neon')
      const uniqueConcrete = new Set(concrete)
      const allSame = concrete.length === 0 || uniqueConcrete.size === 1
      const allDiff = uniqueConcrete.size === concrete.length
      if (allSame || allDiff) {
        const gain = pickLevelValue([8, 16, 24, 32], level)
        item.runtime.bonusBase = b + gain
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Prism Beam',
          label: `Grew +${gain} Base`,
          value: gain,
          tone: 'base'
        })
      }
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineBeacon({
    id: 'monolith_spire',
    name: 'Monolith Spire',
    beaconCategory: 'vanguard',
    category: 'Vanguard · Base',
    description: 'On line trigger: Spend all Charge (up to cap): {base:+30 / +60 / +90 / +120 Base} per Charge spent.',
    rarity: 'rare',
    cost: 7,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-account-balance',
      ...VANGUARD_STYLE
    },
    onScoreLine(ctx, _item, level) {
      const spent = spendCharge(ctx.run, ctx.state, ctx.config, ctx.state.charge, ctx.events, 'Monolith Spire', {
        duringScoring: true,
        spendAllUpToCap: true
      })
      if (spent <= 0) return
      const perCharge = pickLevelValue([30, 60, 90, 120], level)
      ctx.addBase(perCharge * spent, 'Monolith Spire')
    }
  }),

  // --- Kinetic (5 — Action) ---
  defineBeacon({
    id: 'tailwind_beam',
    name: 'Tailwind Beam',
    beaconCategory: 'kinetic',
    category: 'Kinetic · Action',
    description: 'While ≥ {count:1} player piece sits on this line: increase Player Speed by {count:20 / 30 / 40 / 50}.',
    rarity: 'common',
    cost: 4,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-air',
      ...KINETIC_STYLE
    },
    getSpeedModifiers(state, lineId, _item, level) {
      const cells = STANDARD_LINES[lineId]
      const hasX = cells.some(c => state.grid[c]?.owner === 'player')
      return hasX ? { playerSpeed: pickLevelValue([20, 30, 40, 50], level) } : {}
    }
  }),
  defineBeacon({
    id: 'strobe_flare',
    name: 'Strobe Flare',
    beaconCategory: 'kinetic',
    category: 'Kinetic · Action',
    description: 'On line trigger: Slow Enemy Speed by {dmg:4% / 8% / 12% / 16%} per Charge held until Enemy\'s next move (no spend).',
    rarity: 'common',
    cost: 4,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-flash-on',
      ...KINETIC_STYLE
    },
    onScoreLine(ctx, _item, level) {
      const perCharge = pickLevelValue([0.04, 0.08, 0.12, 0.16], level)
      const totalPct = perCharge * ctx.state.charge
      if (totalPct > 0) {
        addEnemySpeedSlowPct(ctx.state, totalPct, ctx.events, 'Strobe Flare')
      }
    }
  }),
  defineBeacon({
    id: 'tripwire_lantern',
    name: 'Tripwire Lantern',
    beaconCategory: 'kinetic',
    category: 'Kinetic · Action',
    description: 'On Enemy piece played: Advance action {count:10% / 15% / 20% / 25%}.',
    rarity: 'common',
    cost: 4,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-bolt',
      ...KINETIC_STYLE
    },
    onEnemyPlaced(ctx, _lineId, _item, level) {
      const pct = pickLevelValue([10, 15, 20, 25], level)
      advancePlayerGauge(ctx.state, pct, ctx.config, ctx.events, 'Tripwire Lantern', {
        cell: ctx.cell,
        run: ctx.run
      })
    }
  }),
  defineBeacon({
    id: 'pulse_spire',
    name: 'Pulse Spire',
    beaconCategory: 'kinetic',
    category: 'Kinetic · Action',
    description: 'On line trigger: Advance action {count:25% / 50% / 75% / 100%}. If Charge ≥ {count:3}, spend {count:3} Charge to gain {count:+1} extra turn.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-replay',
      ...KINETIC_STYLE
    },
    onScoreLine(ctx, _item, level) {
      const pct = pickLevelValue([25, 50, 75, 100], level)
      advancePlayerGauge(ctx.state, pct, ctx.config, ctx.events, 'Pulse Spire', {
        fromLineScore: true,
        run: ctx.run
      })
      if (ctx.state.charge >= 3) {
        const spent = spendCharge(ctx.run, ctx.state, ctx.config, 3, ctx.events, 'Pulse Spire', { duringScoring: true })
        if (spent >= 3) {
          ctx.state.queuedPlayerTurns += 1
          ctx.events.push({
            type: 'TRIGGER_BADGE',
            source: 'Pulse Spire',
            label: '+1 Extra Turn!',
            tone: 'count',
            value: 1
          })
        }
      }
    }
  }),
  defineBeacon({
    id: 'chrono_lighthouse',
    name: 'Chrono Lighthouse',
    beaconCategory: 'kinetic',
    category: 'Kinetic · Action',
    description: 'On piece played: Once/round, when Full Charge, spend Full Charge to Advance action {count:40% / 80% / 120% / 160%} and {count:+10 / +20 / +30 / +40} Player Speed this round.',
    rarity: 'rare',
    cost: 7,
    copyable: false,
    usesCharge: true,
    initRuntime: () => ({ usedThisRound: false }),
    visual: {
      icon: 'i-material-symbols-hourglass-top',
      ...KINETIC_STYLE
    },
    onPiecePlaced(ctx, _lineId, item, level) {
      if (item.runtime.usedThisRound) return
      if (!isFullCharge(ctx.state, ctx.config)) return
      const spent = spendCharge(ctx.run, ctx.state, ctx.config, ctx.state.charge, ctx.events, 'Chrono Lighthouse', {
        duringScoring: false,
        spendAllUpToCap: true,
        cell: ctx.cell
      })
      if (spent <= 0) return
      item.runtime.usedThisRound = true
      const pct = pickLevelValue([40, 80, 120, 160], level)
      const spd = pickLevelValue([10, 20, 30, 40], level)
      ctx.state.playerBonusSpeedThisRound = (ctx.state.playerBonusSpeedThisRound ?? 0) + spd
      advancePlayerGauge(ctx.state, pct, ctx.config, ctx.events, 'Chrono Lighthouse', {
        cell: ctx.cell,
        run: ctx.run
      })
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Chrono Lighthouse',
        label: `+${spd} Speed`,
        cell: ctx.cell,
        tone: 'count'
      })
    }
  }),

  // --- Fortune (3 — Currency) ---
  defineBeacon({
    id: 'toll_lantern',
    name: 'Toll Lantern',
    beaconCategory: 'fortune',
    category: 'Fortune · Currency',
    description: 'On Enemy piece played: gain {coins:$1 / $2 / $3 / $3} (cap {coins:$3 / $6 / $9}/round; Lv 4 uncapped).',
    rarity: 'common',
    cost: 3,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-toll',
      ...FORTUNE_STYLE
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      if (ctx.state.fatigueActive) return
      const payout = pickLevelValue([1, 2, 3, 3], level)
      if (level >= 4) {
        const gained = addCoins(ctx.state, payout, ctx.events, 'Toll Lantern')
        notifyFortuneBeaconCoins(ctx.run, ctx.state, ctx.config, gained, ctx.events)
        return
      }
      const cap = pickLevelValue([3, 6, 9, Infinity], level)
      const key = `toll_${item.uid}`
      const used = ctx.state.capUsage[key] ?? 0
      const allowed = Math.min(payout, Math.max(0, cap - used))
      if (allowed <= 0) return
      ctx.state.capUsage[key] = used + allowed
      const gained = addCoins(ctx.state, allowed, ctx.events, 'Toll Lantern')
      notifyFortuneBeaconCoins(ctx.run, ctx.state, ctx.config, gained, ctx.events)
    }
  }),
  defineBeacon({
    id: 'salvage_flare',
    name: 'Salvage Flare',
    beaconCategory: 'fortune',
    category: 'Fortune · Currency',
    description: 'On Volatile cleared: gain {coins:$2 / $4 / $6 / $8} (max {count:1}/round).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    visual: {
      icon: 'i-material-symbols-recycling',
      ...FORTUNE_STYLE
    },
    onPostClear(ctx, _lineId, item, level) {
      if (!ctx.clearedPieces.some(cp => cp.piece.isVolatile)) return
      withPerRoundCap(ctx.state, `salvage_flare_${item.uid}`, 1, () => {
        const payout = pickLevelValue([2, 4, 6, 8], level)
        const gained = addCoins(ctx.state, payout, ctx.events, 'Salvage Flare')
        notifyFortuneBeaconCoins(ctx.run, ctx.state, ctx.config, gained, ctx.events)
      }, { respectFatigue: true })
    }
  }),
  defineBeacon({
    id: 'gilded_lantern',
    name: 'Gilded Lantern',
    beaconCategory: 'fortune',
    category: 'Fortune · Currency',
    description: 'On line trigger: Once/round, gain {coins:$2 / $4 / $6 / $6}. If Charge ≥ {count:3}, spend {count:2 / 2 / 2 / 1} Charge to double.',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-paid',
      ...FORTUNE_STYLE
    },
    onScoreLine(ctx, item, level) {
      withPerRoundCap(ctx.state, `gilded_lantern_${item.uid}`, 1, () => {
        let payout = pickLevelValue([2, 4, 6, 6], level)
        const spendCost = level >= 4 ? 1 : 2
        if (ctx.state.charge >= 3) {
          const spent = spendCharge(ctx.run, ctx.state, ctx.config, spendCost, ctx.events, 'Gilded Lantern', { duringScoring: true })
          if (spent >= spendCost) payout *= 2
        }
        const gained = addCoins(ctx.state, payout, ctx.events, 'Gilded Lantern')
        notifyFortuneBeaconCoins(ctx.run, ctx.state, ctx.config, gained, ctx.events)
      }, { respectFatigue: true })
    }
  }),

  // --- Voltaic (5 — Charge; Lv 1 / Lv 2, Lv 3 via Crowning) ---
  defineBeacon({
    id: 'dynamo_beam',
    name: 'Dynamo Beam',
    beaconCategory: 'voltaic',
    category: 'Voltaic · Charge',
    description: 'On line trigger: {chance:+1 / +2 / +3 Charge}.',
    rarity: 'common',
    cost: 4,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-battery-charging-full',
      ...VOLTAIC_STYLE
    },
    onScoreLine(ctx, _item, level) {
      gainCharge(ctx.state, ctx.config, pickLevelValue([1, 2, 3], level), ctx.events, 'Dynamo Beam')
    }
  }),
  defineBeacon({
    id: 'static_lantern',
    name: 'Static Lantern',
    beaconCategory: 'voltaic',
    category: 'Voltaic · Charge',
    description: 'On piece played: {chance:+1 Charge} (max {count:2 / 3 / 4} per round).',
    rarity: 'common',
    cost: 4,
    copyable: false,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-offline-bolt',
      ...VOLTAIC_STYLE
    },
    onPiecePlaced(ctx, _lineId, item, level) {
      const cap = pickLevelValue([2, 3, 4], level)
      withPerRoundCap(ctx.state, `static_lantern_${item.uid}`, cap, () => {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, 'Static Lantern', { cell: ctx.cell })
      })
    }
  }),
  defineBeacon({
    id: 'siphon_flare',
    name: 'Siphon Flare',
    beaconCategory: 'voltaic',
    category: 'Voltaic · Charge',
    description: 'On Enemy piece played: Lv 1 {chance:+1 Charge} (once until player scores) · Lv 2 {chance:+1 Charge} · Lv 3 {chance:+2 Charge}.',
    rarity: 'common',
    cost: 4,
    copyable: false,
    usesCharge: true,
    initRuntime: () => ({ usedSinceScore: false }),
    visual: {
      icon: 'i-material-symbols-bolt',
      ...VOLTAIC_STYLE
    },
    onEnemyPlaced(ctx, _lineId, item, level) {
      if (level <= 1 && item.runtime.usedSinceScore) return
      const amount = level >= 3 ? 2 : 1
      gainCharge(ctx.state, ctx.config, amount, ctx.events, 'Siphon Flare', { cell: ctx.cell })
      if (level <= 1) {
        item.runtime.usedSinceScore = true
      }
    }
  }),
  defineBeacon({
    id: 'arc_spire',
    name: 'Arc Spire',
    beaconCategory: 'voltaic',
    category: 'Voltaic · Charge',
    description: 'On piece scored: For each Copper piece, {chance:+1 Charge} (max {count:2 / 3 / 4} per line).',
    rarity: 'uncommon',
    cost: 5,
    copyable: true,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-cable',
      ...VOLTAIC_STYLE
    },
    onScorePiece(ctx, lineId, item, level) {
      if (!getMaterialMatches(ctx.piece, ['copper'])) return
      const cap = pickLevelValue([2, 3, 4], level)
      const key = `arc_spire_${item.uid}_${lineId}_s${ctx.state.scoringSessions}`
      withPerRoundCap(ctx.state, key, cap, () => {
        gainCharge(ctx.state, ctx.config, 1, ctx.events, 'Arc Spire', { cell: ctx.cell })
      })
    }
  }),
  defineBeacon({
    id: 'surge_conduit',
    name: 'Surge Conduit',
    beaconCategory: 'voltaic',
    category: 'Voltaic · Charge',
    description: 'On Board Wipe: Fill Charge to cap · Lv 2 {chance:+2} overcharge · Lv 3 {chance:+4} overcharge.',
    rarity: 'rare',
    cost: 6,
    copyable: false,
    usesCharge: true,
    visual: {
      icon: 'i-material-symbols-power',
      ...VOLTAIC_STYLE
    },
    onBoardWipe(ctx, _lineId, _item, level) {
      const overchargeBonus = pickLevelValue([0, 2, 4], level)
      gainCharge(ctx.state, ctx.config, 0, ctx.events, 'Surge Conduit', {
        fillToCap: true,
        overchargeBonus
      })
    }
  })
]
