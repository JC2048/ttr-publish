import { advancePlayerGauge, delayEnemyGauge } from '../engine/actionGauge'
import {
  addCoins,
  addVolatileToTray,
  createVolatilePiece,
  getCellCoords,
  getEffectiveMaterial,
  getMaterialMatches,
  withPerRoundCap
} from '../engine/effects'
import { defineTile } from '../engine/factories'
import { pickRandom, rollChance } from '../engine/rng'
import type { CellIndex, VolatileId } from '../engine/types'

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

// TODO: Confirm provisional Tile prices, rarities, and Material Symbols icons.
export const TILES = [
  defineTile({
    id: 'battery_tile',
    name: 'Battery Tile',
    category: 'Tile · Additive',
    description: '{base:+30 Base} to any piece scoring here.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-battery-charging-full',
      bgClass: 'bg-sky-500/15',
      borderClass: 'border-sky-400/50',
      iconColorClass: 'text-sky-400'
    },
    onScorePiece(ctx) {
      ctx.addBase(30, 'Battery Tile')
    }
  }),
  defineTile({
    id: 'forge_tile',
    name: 'Forge-Tile',
    category: 'Tile · Additive',
    description: '{mult:+2.5 Mult} to any piece scoring here.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-local-fire-department',
      bgClass: 'bg-rose-500/15',
      borderClass: 'border-rose-400/50',
      iconColorClass: 'text-rose-400'
    },
    onScorePiece(ctx) {
      ctx.addMult(2.5, 'Forge-Tile')
    }
  }),
  defineTile({
    id: 'alloy_tile',
    name: 'Alloy Tile',
    category: 'Tile · Mult',
    description: '{mult:×1.5 Mult} if the piece here has a Material upgrade.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-layers',
      bgClass: 'bg-amber-500/15',
      borderClass: 'border-amber-400/50',
      iconColorClass: 'text-amber-300'
    },
    onScorePiece(ctx) {
      if (getEffectiveMaterial(ctx.piece)) {
        ctx.mulMult(1.5, 'Alloy Tile')
      }
    }
  }),
  defineTile({
    id: 'mint_tile',
    name: 'Mint Tile',
    category: 'Tile · Currency',
    description: '{coins:+2 Coins} when you place a piece here (max {count:1}/round).',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-savings',
      bgClass: 'bg-amber-500/20',
      borderClass: 'border-amber-400/60',
      iconColorClass: 'text-amber-400'
    },
    onPiecePlaced(ctx, item) {
      withPerRoundCap(ctx.state, `mint_${item.uid}`, 1, () => {
        addCoins(ctx.state, 2, ctx.events, 'Mint Tile')
      }, { respectFatigue: true })
    },
    getLiveBadge(item) {
      return item.runtime.usedThisRound ? '0/1' : '1/1'
    }
  }),
  defineTile({
    id: 'spike_tile',
    name: 'Spike Tile',
    category: 'Tile · Counterplay',
    description: 'Whenever O is placed here, deal {dmg:25} damage and gain {coins:+1 Coin}.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-crisis-alert',
      bgClass: 'bg-orange-500/20',
      borderClass: 'border-orange-400/60',
      iconColorClass: 'text-orange-400'
    },
    onEnemyPlaced(ctx) {
      ctx.state.enemyHp -= 25
      ctx.events.push({
        type: 'ENEMY_DAMAGED',
        amount: 25,
        remainingHp: Math.max(0, ctx.state.enemyHp),
        source: 'Spike Tile',
        cell: ctx.cell
      })
      addCoins(ctx.state, 1, ctx.events, 'Spike Tile')
    }
  }),
  defineTile({
    id: 'aegis_tile',
    name: 'Aegis Tile',
    category: 'Tile · Survival',
    description: 'Grants {count:1} Aegis when a line scores through here (once/round).',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-cyan-500/15',
      borderClass: 'border-cyan-400/50',
      iconColorClass: 'text-cyan-300'
    },
    onScorePiece(ctx, item) {
      withPerRoundCap(ctx.state, `aegis_${item.uid}`, 1, () => {
        ctx.gainAegis(1, 'Aegis Tile')
      })
    }
  }),
  defineTile({
    id: 'amplifying_tile',
    name: 'Amplifying Tile',
    category: 'Tile · Retrigger',
    description: 'Any X scoring here retriggers its Piece & Upgrade steps {count:1} extra time per cycle.',
    rarity: 'rare',
    cost: 7,
    visual: {
      icon: 'i-material-symbols-double-arrow',
      bgClass: 'bg-indigo-500/20',
      borderClass: 'border-indigo-400/60',
      iconColorClass: 'text-indigo-300'
    },
    onScorePiece(ctx) {
      ctx.triggerInternalPieceRetrigger('amplifying_tile', 'Amplifying Tile')
    }
  }),
  defineTile({
    id: 'conveyor_tile',
    name: 'Conveyor Tile',
    category: 'Tile · Spatial',
    description: 'On place, if the cell to the right is empty, slides X there with {base:+8 Base} (max {count:1} slide/turn).',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-east',
      bgClass: 'bg-teal-500/15',
      borderClass: 'border-teal-400/50',
      iconColorClass: 'text-teal-300'
    },
    onPiecePlaced(ctx) {
      // Anti-ping-pong guardrail: max 1 slide per piece per turn.
      if (ctx.piece.movedThisTurn) return
      const { row, col } = getCellCoords(ctx.cell)
      if (col >= 2) return
      const destCell = (row * 3 + col + 1) as CellIndex
      if (ctx.state.grid[destCell] !== null) return
      if (ctx.state.sealedCells.includes(destCell) || ctx.state.crackedCells.includes(destCell)) return

      ctx.state.grid[destCell] = ctx.piece
      ctx.state.grid[ctx.cell] = null
      ctx.piece.movedThisTurn = true
      if (!ctx.state.fatigueActive) {
        ctx.piece.bonusBase += 8
      }
      ctx.events.push({
        type: 'PIECE_MOVED',
        from: ctx.cell,
        to: destCell,
        pieceUid: ctx.piece.uid,
        reason: 'Conveyor Tile (+8 Base)'
      })
    }
  }),
  defineTile({
    id: 'fabricator_tile',
    name: 'Fabricator Tile',
    category: 'Tile · Bag/Gen',
    description: 'First time this cell scores each round, generate {count:1} random Volatile piece in Tray.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-precision-manufacturing',
      bgClass: 'bg-orange-500/15',
      borderClass: 'border-orange-400/50',
      iconColorClass: 'text-orange-300'
    },
    onLineCleared(ctx, item) {
      withPerRoundCap(ctx.state, `fab_${item.uid}`, 1, () => {
        const trait = pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? 'smoldering'
        const piece = createVolatilePiece(ctx.run, ctx.config, { volatileTrait: trait })
        addVolatileToTray(ctx.state, piece, ctx.events, ctx.config, 'Fabricator Tile')
      })
    }
  }),
  defineTile({
    id: 'roulette_tile',
    name: 'Roulette Tile',
    category: 'Tile · Probability',
    description: 'On score, {chance:1-in-2} chance for {mult:×2.2 Mult}; otherwise {mult:×0.75 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-purple-500/20',
      borderClass: 'border-purple-400/60',
      iconColorClass: 'text-purple-300'
    },
    onScorePiece(ctx) {
      const won = rollChance(1, 2, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar })
      if (won) {
        ctx.mulMult(2.2, 'Roulette Win')
      } else {
        ctx.mulMult(0.75, 'Roulette Miss')
      }
    }
  }),
  defineTile({
    id: 'stasis_tile',
    name: 'Stasis Tile',
    category: 'Tile · Lock',
    description: 'Permanent X pieces sitting on this cell survive Board Wipes (does not prevent scored clears or protect Volatiles).',
    rarity: 'rare',
    cost: 7,
    preventsWipe: true,
    visual: {
      icon: 'i-material-symbols-hourglass-bottom',
      bgClass: 'bg-indigo-600/20',
      borderClass: 'border-cyan-300/70',
      iconColorClass: 'text-cyan-200'
    }
  }),
  defineTile({
    id: 'tempo_tile',
    name: 'Tempo Tile',
    category: 'Tile · Tempo',
    description: 'Placing an X here advances Player Gauge by {count:+15%} (max {count:1}/turn).',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-speed',
      bgClass: 'bg-sky-500/20',
      borderClass: 'border-sky-300/70',
      iconColorClass: 'text-sky-300'
    },
    onPiecePlaced(ctx, item) {
      withPerRoundCap(ctx.state, `tempo_${item.uid}_t${ctx.state.turn}`, 1, () => {
        advancePlayerGauge(ctx.state, 15, ctx.config, ctx.events, 'Tempo Tile', { cell: ctx.cell })
      })
    }
  }),
  defineTile({
    id: 'tar_tile',
    name: 'Tar Tile',
    category: 'Tile · Counterplay',
    description: 'Whenever O is placed here, delay Enemy Gauge by {dmg:-30%} and reduce Enemy Speed by {dmg:10} for {count:1} turn.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-slow-motion-video',
      bgClass: 'bg-slate-700/40',
      borderClass: 'border-red-400/60',
      iconColorClass: 'text-red-300'
    },
    onEnemyPlaced(ctx) {
      delayEnemyGauge(ctx.state, 30, ctx.events, 'Tar Tile', ctx.cell)
      ctx.state.enemySpeedPenaltyTurns = Math.max(ctx.state.enemySpeedPenaltyTurns, 1)
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Tar Tile', label: '-10 Enemy Spd', cell: ctx.cell, tone: 'dmg' })
    }
  }),
  defineTile({
    id: 'foundry_tile',
    name: 'Foundry Tile',
    category: 'Tile · Growth',
    description: 'Permanently gains {base:+4 Base} whenever a Steel piece scores on this cell.',
    rarity: 'uncommon',
    cost: 5,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-construction',
      bgClass: 'bg-slate-600/35',
      borderClass: 'border-sky-400/70',
      iconColorClass: 'text-sky-300',
      badgeColorClass: 'text-sky-400'
    },
    onScorePiece(ctx, item) {
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (cur > 0) ctx.addBase(cur, 'Foundry Tile')
      if (getMaterialMatches(ctx.piece, ['steel']) && !ctx.state.fatigueActive) {
        const next = cur + 4
        item.runtime.bonusBase = next
        ctx.events.push({
          type: 'TRIGGER_BADGE',
          source: 'Foundry Tile',
          label: `Grew +4 Base`,
          cell: ctx.cell,
          value: 4,
          tone: 'base'
        })
      }
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineTile({
    id: 'quarry_tile',
    name: 'Quarry Tile',
    category: 'Tile · Conditional',
    description: 'Grants {base:+30 Base} if the piece scored here has no Engraving.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-terrain',
      bgClass: 'bg-stone-600/30',
      borderClass: 'border-sky-400/60',
      iconColorClass: 'text-stone-300'
    },
    onScorePiece(ctx) {
      if (!ctx.piece.engraving) {
        ctx.addBase(30, 'Quarry Tile')
      }
    }
  }),
  defineTile({
    id: 'kiln_tile',
    name: 'Kiln Tile',
    category: 'Tile · Conditional',
    description: 'Adds {mult:+0.6 Mult} for Glass or Obsidian pieces here, or {mult:+1.2 Mult} for Volatiles.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-fireplace',
      bgClass: 'bg-rose-800/30',
      borderClass: 'border-rose-400/70',
      iconColorClass: 'text-rose-300'
    },
    onScorePiece(ctx) {
      if (ctx.piece.isVolatile) {
        ctx.addMult(1.2, 'Kiln Tile')
      } else if (getMaterialMatches(ctx.piece, ['glass', 'fiberglass', 'obsidian'])) {
        ctx.addMult(0.6, 'Kiln Tile')
      }
    }
  }),
  defineTile({
    id: 'annealing_tile',
    name: 'Annealing Tile',
    category: 'Tile · Protection',
    description: 'Glass pieces scored on this tile cannot shatter.',
    rarity: 'uncommon',
    cost: 5,
    preventsGlassShatter: true,
    visual: {
      icon: 'i-material-symbols-health-and-safety',
      bgClass: 'bg-cyan-700/25',
      borderClass: 'border-cyan-300/70',
      iconColorClass: 'text-cyan-200'
    }
  })
]
