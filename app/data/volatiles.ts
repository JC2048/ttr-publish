import {
  addCoins,
  addVolatileToTray,
  applyMaterialToPiece,
  createVolatilePiece,
  getEffectiveMaterial,
  getOrthogonalNeighbors,
  notifyEnemyRemovedUnscored
} from '../engine/effects'
import { definePieceUpgrade } from '../engine/factories'
import { pickRandom } from '../engine/rng'
import { STANDARD_LINES, type CellIndex, type VolatileId } from '../engine/types'

const NON_SPLINTERING_VOLATILES: readonly VolatileId[] = [
  'smoldering',
  'surging',
  'echoing',
  'hasting',
  'cleansing',
  'overloading',
  'shattering',
  'gilding',
  'rewinding'
] as const

// TODO: Confirm final Material Symbols icon choices for individual Volatiles.
export const VOLATILES = [
  definePieceUpgrade({
    id: 'smoldering',
    slot: 'volatile',
    name: 'Smoldering',
    category: 'Volatile · Mult',
    description: '{mult:×3 Mult} on score.',
    visual: {
      icon: 'i-material-symbols-whatshot',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-orange-300'
    },
    onScore(ctx) {
      ctx.mulMult(3, 'Smoldering')
    }
  }),
  definePieceUpgrade({
    id: 'surging',
    slot: 'volatile',
    name: 'Surging',
    category: 'Volatile · Spatial',
    description: 'On place, copies its Material to {count:1} orthogonally adjacent X (prioritizes pieces with no Material).',
    visual: {
      icon: 'i-material-symbols-open-with',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-amber-200'
    },
    onPiecePlaced(ctx) {
      const mat = getEffectiveMaterial(ctx.piece)
      if (!mat) return
      const neighbors = getOrthogonalNeighbors(ctx.cell)
        .map(nCell => ({ cell: nCell, piece: ctx.state.grid[nCell] }))
        .filter((e): e is { cell: CellIndex; piece: NonNullable<typeof e.piece> } =>
          e.piece != null && e.piece.owner === 'player' && !e.piece.isAnchor
        )
      if (neighbors.length === 0) return
      const withoutMat = neighbors.filter(n => !getEffectiveMaterial(n.piece))
      const pool = withoutMat.length > 0 ? withoutMat : neighbors
      const chosen = pickRandom(pool, ctx.rngState)
      if (!chosen) return
      applyMaterialToPiece(chosen.piece, mat)
      ctx.events.push({
        type: 'PIECE_MUTATED',
        cell: chosen.cell,
        pieceUid: chosen.piece.uid,
        label: `Copied ${mat}`,
        material: chosen.piece.material,
        bonusBase: chosen.piece.bonusBase,
        bonusMult: chosen.piece.bonusMult
      })
    }
  }),
  definePieceUpgrade({
    id: 'echoing',
    slot: 'volatile',
    name: 'Echoing',
    category: 'Volatile · Retrigger',
    description: 'Retriggers itself {count:1} extra time per cycle.',
    visual: {
      icon: 'i-material-symbols-replay',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-sky-200'
    },
    onScore(ctx) {
      ctx.triggerInternalPieceRetrigger('echoing', 'Echoing')
    }
  }),
  definePieceUpgrade({
    id: 'splintering',
    slot: 'volatile',
    name: 'Splintering',
    category: 'Volatile · Bag/Gen',
    description: 'When cleared, adds {count:1} random Volatile piece to Volatile Tray (cannot spawn Splintering).',
    visual: {
      icon: 'i-material-symbols-auto-awesome',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-pink-200'
    },
    onPieceCleared(ctx) {
      // Self-exclusion guardrail: Splintering never spawns Splintering.
      const trait = pickRandom(NON_SPLINTERING_VOLATILES, ctx.rngState) ?? 'smoldering'
      const spawned = createVolatilePiece(ctx.run, ctx.config, { volatileTrait: trait })
      addVolatileToTray(ctx.state, spawned, ctx.events, ctx.config, 'Splintering')
    }
  }),
  definePieceUpgrade({
    id: 'hasting',
    slot: 'volatile',
    name: 'Hasting',
    category: 'Volatile · Tempo',
    description: 'Placing this piece does not consume your turn.',
    skipsTurnConsumption: true,
    visual: {
      icon: 'i-material-symbols-fast-forward',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-sky-200'
    }
  }),
  definePieceUpgrade({
    id: 'cleansing',
    slot: 'volatile',
    name: 'Cleansing',
    category: 'Volatile · Control',
    description: 'On placement, immediately destroy {count:1} orthogonally adjacent enemy O.',
    visual: {
      icon: 'i-material-symbols-cleaning-services',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-emerald-200'
    },
    onPiecePlaced(ctx) {
      const adjEnemies = getOrthogonalNeighbors(ctx.cell).filter(
        nc => ctx.state.grid[nc]?.owner === 'enemy'
      )
      if (adjEnemies.length === 0) return
      // Prefer an O blocking a Player 2-in-a-row line
      const lineValues = Object.values(STANDARD_LINES)
      const blocking = adjEnemies.filter(oCell =>
        lineValues.some(cells => {
          if (!cells.includes(oCell)) return false
          const xCount = cells.filter(c => c !== oCell && ctx.state.grid[c]?.owner === 'player').length
          return xCount === 2
        })
      )
      const targetCell = pickRandom(blocking.length > 0 ? blocking : adjEnemies, ctx.rngState)
      if (targetCell == null) return
      const enemyPiece = ctx.state.grid[targetCell]
      if (!enemyPiece) return
      ctx.state.grid[targetCell] = null
      ctx.events.push({
        type: 'ENEMY_PIECE_DESTROYED',
        cell: targetCell,
        pieceUid: enemyPiece.uid,
        source: 'Cleansing'
      })
      ctx.events.push({
        type: 'PIECE_CLEARED',
        cell: targetCell,
        pieceUid: enemyPiece.uid,
        reason: 'score'
      })
      notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events)
    }
  }),
  definePieceUpgrade({
    id: 'overloading',
    slot: 'volatile',
    name: 'Overloading',
    category: 'Volatile · Retrigger',
    description: 'When scored, trigger all other Beacons watching this piece at {count:100%} effectiveness.',
    triggersOverloadBeacons: true,
    visual: {
      icon: 'i-material-symbols-electric-meter',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-violet-200'
    }
  }),
  definePieceUpgrade({
    id: 'shattering',
    slot: 'volatile',
    name: 'Shattering',
    category: 'Volatile · Spatial',
    description: 'On place, randomly score {count:1} line through this cell and wipe all pieces on that line (including Os).',
    triggersShatterLineOnPlace: true,
    visual: {
      icon: 'i-material-symbols-explosion',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-rose-200'
    }
  }),
  definePieceUpgrade({
    id: 'gilding',
    slot: 'volatile',
    name: 'Gilding',
    category: 'Volatile · Currency',
    description: 'When scored, gain {coins:Coins} equal to half the cube root of the line score (max {coins:25c}).',
    visual: {
      icon: 'i-material-symbols-monetization-on',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-amber-300'
    },
    onLineScoreFinal(ctx, finalDamage) {
      const coins = Math.min(25, Math.floor(0.5 * Math.cbrt(Math.max(0, finalDamage))))
      if (coins > 0) {
        addCoins(ctx.state, coins, ctx.events, 'Gilding')
      }
    }
  }),
  definePieceUpgrade({
    id: 'rewinding',
    slot: 'volatile',
    name: 'Rewinding',
    category: 'Volatile · Tempo',
    description: 'When scored, clear the board (no Wipe dmg), set Enemy Gauge to {count:0%}, and refund {count:1} Discard All.',
    triggersBoardRewind: true,
    visual: {
      icon: 'i-material-symbols-history',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400 border-dashed',
      iconColorClass: 'text-cyan-200'
    }
  })
]
