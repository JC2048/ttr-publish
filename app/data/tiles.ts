import { advancePlayerGauge, delayEnemyGauge } from '../engine/actionGauge'
import {
  addCoins,
  addVolatileToTray,
  createVolatilePiece,
  gainCharge,
  getCellCoords,
  getEffectiveMaterial,
  getMaterialMatches,
  notifyEnemyRemovedUnscored,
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
  'guarding',
  'shattering',
  'gilding',
  'rewinding'
] as const

// TODO: Confirm provisional Tile prices, rarities, and Material Symbols icons.
export const TILES = [
  defineTile({
    id: 'battery_tile',
    name: 'Battery Tile',
    category: 'Tile · Charge',
    description: 'On piece scored here: {charge:+1 Charge}.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-battery-charging-full',
      bgClass: 'bg-np-tetsukon/45',
      borderClass: 'border-np-fuji/70',
      iconColorClass: 'text-np-fuji'
    },
    onScorePiece(ctx) {
      gainCharge(ctx.state, ctx.config, 1, ctx.events, 'Battery Tile', { cell: ctx.cell })
    }
  }),
  defineTile({
    id: 'forge_tile',
    name: 'Forge-Tile',
    category: 'Tile · Additive',
    description: 'On piece scored here: {mult:+2.5 Mult}.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-local-fire-department',
      bgClass: 'bg-np-kuwazome/35',
      borderClass: 'border-np-imayoh/60',
      iconColorClass: 'text-np-imayoh'
    },
    onScorePiece(ctx) {
      ctx.addMult(2.5, 'Forge-Tile')
    }
  }),
  defineTile({
    id: 'alloy_tile',
    name: 'Alloy Tile',
    category: 'Tile · Mult',
    description: 'On piece scored here: If piece has a Material, {mult:×1.5 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-layers',
      bgClass: 'bg-np-kyara/35',
      borderClass: 'border-np-kohaku/65',
      iconColorClass: 'text-np-usugaki'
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
    description: 'Once: On piece played here: Gain {coins:+$2}. (Reset: Round)',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-savings',
      bgClass: 'bg-np-kyara/40',
      borderClass: 'border-np-yamabuki/65',
      iconColorClass: 'text-np-yamabuki'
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
    description: 'On Enemy piece played here: Deal {dmg:25} damage and gain {coins:+$1}.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-crisis-alert',
      bgClass: 'bg-np-kuwazome/40',
      borderClass: 'border-np-kohaku/70',
      iconColorClass: 'text-np-kohaku'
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
    description: 'Once: On piece scored here: Gain {count:1} Aegis. (Reset: Round)',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-shield',
      bgClass: 'bg-np-onando/40',
      borderClass: 'border-np-mizu/65',
      iconColorClass: 'text-np-mizu'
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
    description: 'On piece scored here: Retrigger its Piece & Upgrade steps {count:1} extra time per cycle.',
    rarity: 'rare',
    cost: 7,
    visual: {
      icon: 'i-material-symbols-double-arrow',
      bgClass: 'bg-np-tetsukon/45',
      borderClass: 'border-np-benimidori/70',
      iconColorClass: 'text-np-benimidori'
    },
    onScorePiece(ctx) {
      ctx.triggerInternalPieceRetrigger('amplifying_tile', 'Amplifying Tile')
    }
  }),
  defineTile({
    id: 'conveyor_tile',
    name: 'Conveyor Tile',
    category: 'Tile · Spatial',
    description: 'Once: On piece played here: Push piece in the arrow direction (destroys Enemy pieces; enters locked cells). Direction randomizes each round. (Reset: Turn)',
    rarity: 'common',
    cost: 4,
    initRuntime: () => ({ direction: 'right' }),
    visual: {
      icon: 'i-material-symbols-east',
      bgClass: 'bg-np-onando/35',
      borderClass: 'border-np-rokusyoh/65',
      iconColorClass: 'text-np-rokusyoh'
    },
    onPiecePlaced(ctx, item) {
      if (ctx.piece.movedThisTurn) return
      const { row, col } = getCellCoords(ctx.cell)
      const dir = typeof item.runtime.direction === 'string' ? item.runtime.direction : 'right'
      const dRow = dir === 'up' ? -1 : dir === 'down' ? 1 : 0
      const dCol = dir === 'left' ? -1 : dir === 'right' ? 1 : 0
      const nRow = row + dRow
      const nCol = col + dCol
      if (nRow < 0 || nRow > 2 || nCol < 0 || nCol > 2) return

      const destCell = (nRow * 3 + nCol) as CellIndex
      const occupant = ctx.state.grid[destCell]
      // Cannot push onto a player-owned piece; CAN push onto enemy O or locked/cracked cells.
      if (occupant?.owner === 'player') return
      if (occupant?.owner === 'enemy') {
        ctx.events.push({
          type: 'ENEMY_PIECE_DESTROYED',
          cell: destCell,
          pieceUid: occupant.uid,
          source: 'Conveyor Tile'
        })
        ctx.events.push({
          type: 'PIECE_CLEARED',
          cell: destCell,
          pieceUid: occupant.uid,
          reason: 'score'
        })
        notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events)
      }

      ctx.state.grid[destCell] = ctx.piece
      ctx.state.grid[ctx.cell] = null
      ctx.piece.movedThisTurn = true
      ctx.events.push({
        type: 'PIECE_MOVED',
        from: ctx.cell,
        to: destCell,
        pieceUid: ctx.piece.uid,
        reason: 'Conveyor Tile'
      })
    }
  }),
  defineTile({
    id: 'fabricator_tile',
    name: 'Fabricator Tile',
    category: 'Tile · Bag/Gen',
    description: 'Once: On line cleared through here: Generate {count:1} random Volatile piece in Tray. (Reset: Round)',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-precision-manufacturing',
      bgClass: 'bg-np-kyara/35',
      borderClass: 'border-np-usugaki/65',
      iconColorClass: 'text-np-usugaki'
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
    description: 'On piece scored here: {chance:1 / 2} chance for {mult:×2.2 Mult}; otherwise {mult:×0.75 Mult}.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-casino',
      bgClass: 'bg-np-tetsukon/45',
      borderClass: 'border-np-fuji/70',
      iconColorClass: 'text-np-fuji'
    },
    onScorePiece(ctx) {
      const won = rollChance(1, 2, ctx.state, ctx.rngState, { hasGuidingStar: ctx.hasGuidingStar, guidingStarRolls: ctx.guidingStarRolls, rabbitsFootMode: 'positive_reroll' })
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
    description: 'Passive: Permanent pieces here survive Board Wipes.',
    rarity: 'rare',
    cost: 7,
    preventsWipe: true,
    visual: {
      icon: 'i-material-symbols-hourglass-bottom',
      bgClass: 'bg-np-kachi/70', borderClass: 'border-np-mizu/75', iconColorClass: 'text-np-mizu'
    }
  }),
  defineTile({
    id: 'tempo_tile',
    name: 'Tempo Tile',
    category: 'Tile · Tempo',
    description: 'Once: On piece played here: Advance action {count:15%}. (Reset: Turn)',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-speed',
      bgClass: 'bg-np-noshime/40',
      borderClass: 'border-np-sora/70',
      iconColorClass: 'text-np-sora'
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
    description: 'On Enemy piece played here: Delay Enemy action {dmg:30%} and reduce Enemy speed by {dmg:10} for {count:1} turn.',
    rarity: 'uncommon',
    cost: 5,
    visual: {
      icon: 'i-material-symbols-slow-motion-video',
      bgClass: 'bg-np-keshizumi/55',
      borderClass: 'border-np-enji/70',
      iconColorClass: 'text-np-imayoh'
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
    description: 'On Steel or Copper piece scored here: Permanently gain {base:+4 Base} on this Tile.',
    rarity: 'uncommon',
    cost: 5,
    initRuntime: () => ({ bonusBase: 0 }),
    visual: {
      icon: 'i-material-symbols-construction',
      bgClass: 'bg-np-noshime/45',
      borderClass: 'border-np-masuhana',
      iconColorClass: 'text-np-sora',
      badgeColorClass: 'text-sky-400'
    },
    onScorePiece(ctx, item) {
      const cur = typeof item.runtime.bonusBase === 'number' ? item.runtime.bonusBase : 0
      if (cur > 0) ctx.addBase(cur, 'Foundry Tile')
      if (getMaterialMatches(ctx.piece, ['steel', 'copper']) && !ctx.state.fatigueActive) {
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
    description: 'On piece scored here: If piece has no Engraving, {base:+30 Base}.',
    rarity: 'common',
    cost: 4,
    visual: {
      icon: 'i-material-symbols-terrain',
      bgClass: 'bg-np-keshizumi/45',
      borderClass: 'border-np-ainezumi',
      iconColorClass: 'text-np-byakuroku'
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
    description: 'Limit: {count:2}: On Obsidian or Volatile placed here: Permanently gain {mult:+0.5 Mult} on this Tile. (Reset: Score)',
    rarity: 'uncommon',
    cost: 5,
    initRuntime: () => ({ bonusMult: 0, placeGrows: 0 }),
    visual: {
      icon: 'i-material-symbols-fireplace',
      bgClass: 'bg-np-kuwazome/45',
      borderClass: 'border-np-imayoh/75',
      iconColorClass: 'text-np-nadeshiko',
      badgeColorClass: 'text-np-nadeshiko'
    },
    onPiecePlaced(ctx, item) {
      const qualifies = Boolean(ctx.piece.isVolatile) || getMaterialMatches(ctx.piece, ['obsidian'])
      if (!qualifies) return
      if (ctx.state.fatigueActive) return
      const grows = typeof item.runtime.placeGrows === 'number' ? item.runtime.placeGrows : 0
      if (grows >= 2) return
      const cur = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      item.runtime.bonusMult = Number((cur + 0.5).toFixed(2))
      item.runtime.placeGrows = grows + 1
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: 'Kiln Tile',
        label: 'Grew +0.5 Mult',
        cell: ctx.cell,
        tone: 'mult'
      })
    },
    onScorePiece(ctx, item) {
      const bonusMult = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      if (bonusMult > 0) ctx.addMult(bonusMult, 'Kiln Tile')
      item.runtime.placeGrows = 0
    },
    getLiveBadge(item) {
      const b = typeof item.runtime.bonusMult === 'number' ? item.runtime.bonusMult : 0
      return b > 0 ? `+${b}` : undefined
    }
  }),
  defineTile({
    id: 'annealing_tile',
    name: 'Annealing Tile',
    category: 'Tile · Protection',
    description: 'Passive: Glass pieces scored here cannot shatter.',
    rarity: 'uncommon',
    cost: 5,
    preventsGlassShatter: true,
    visual: {
      icon: 'i-material-symbols-health-and-safety',
      bgClass: 'bg-np-onando/45', borderClass: 'border-np-mizu/70', iconColorClass: 'text-np-byakuroku'
    }
  })
]
