import { getEffectiveConfig } from '../engine/config'
import { addVolatileToTray, applyMaterialToPiece, createVolatilePiece, getVolatileTrayCap, notifyEnemyRemovedUnscored } from '../engine/effects'
import { defineTrick } from '../engine/factories'
import { pickRandom } from '../engine/rng'
import type { EngravingId, MaterialId, VisualToken, VolatileId } from '../engine/types'

// Amber is excluded from Volatile material rolls (V6 Rule 3A). Copper IS included.
const BASE_MATERIAL_IDS: readonly MaterialId[] = ['steel', 'gold', 'glass', 'jade', 'obsidian', 'neon', 'copper'] as const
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

const MATERIAL_IMBUE_SPECS: readonly { id: MaterialId; name: string; visual: VisualToken }[] = [
  { id: 'steel', name: 'Steel', visual: { icon: 'i-material-symbols-shield', bgClass: 'bg-sky-700/65', borderClass: 'border-sky-400', iconColorClass: 'text-sky-200' } },
  { id: 'gold', name: 'Gold', visual: { icon: 'i-material-symbols-monetization-on', bgClass: 'bg-yellow-500/70', borderClass: 'border-yellow-300', iconColorClass: 'text-yellow-200' } },
  { id: 'glass', name: 'Glass', visual: { icon: 'i-material-symbols-diamond', bgClass: 'bg-cyan-400/60', borderClass: 'border-cyan-200 border-dashed', iconColorClass: 'text-cyan-100' } },
  { id: 'jade', name: 'Jade', visual: { icon: 'i-material-symbols-hexagon', bgClass: 'bg-emerald-600/70', borderClass: 'border-emerald-300', iconColorClass: 'text-emerald-200' } },
  { id: 'obsidian', name: 'Obsidian', visual: { icon: 'i-material-symbols-security', bgClass: 'bg-purple-800/80', borderClass: 'border-purple-400', iconColorClass: 'text-purple-200' } },
  { id: 'neon', name: 'Neon', visual: { icon: 'i-material-symbols-bolt', bgClass: 'bg-fuchsia-600/75', borderClass: 'border-fuchsia-300', iconColorClass: 'text-fuchsia-200' } },
  { id: 'amber', name: 'Amber', visual: { icon: 'i-material-symbols-spa', bgClass: 'bg-amber-600/70', borderClass: 'border-amber-300', iconColorClass: 'text-amber-200' } },
  { id: 'copper', name: 'Copper', visual: { icon: 'i-material-symbols-cable', bgClass: 'bg-orange-700/70', borderClass: 'border-orange-300', iconColorClass: 'text-orange-200' } }
]

const ENGRAVING_IMBUE_SPECS: readonly { id: EngravingId; name: string; visual: VisualToken }[] = [
  { id: 'blazing', name: 'Blazing', visual: { icon: 'i-material-symbols-local-fire-department', bgClass: 'bg-slate-800', borderClass: 'border-rose-400', iconColorClass: 'text-rose-400' } },
  { id: 'wandering', name: 'Wandering', visual: { icon: 'i-material-symbols-explore', bgClass: 'bg-slate-800', borderClass: 'border-sky-400', iconColorClass: 'text-sky-400' } },
  { id: 'vampiric', name: 'Vampiric', visual: { icon: 'i-material-symbols-favorite', bgClass: 'bg-slate-800', borderClass: 'border-emerald-400', iconColorClass: 'text-emerald-400' } },
  { id: 'jagged', name: 'Jagged', visual: { icon: 'i-material-symbols-electric-bolt', bgClass: 'bg-slate-800', borderClass: 'border-orange-400', iconColorClass: 'text-orange-400' } },
  { id: 'resonant', name: 'Resonant', visual: { icon: 'i-material-symbols-waves', bgClass: 'bg-slate-800', borderClass: 'border-indigo-400', iconColorClass: 'text-indigo-300' } },
  { id: 'fated', name: 'Fated', visual: { icon: 'i-material-symbols-casino', bgClass: 'bg-slate-800', borderClass: 'border-purple-400', iconColorClass: 'text-purple-400' } },
  { id: 'swift', name: 'Swift', visual: { icon: 'i-material-symbols-bolt', bgClass: 'bg-slate-800', borderClass: 'border-yellow-300', iconColorClass: 'text-yellow-300' } },
  { id: 'chilling', name: 'Chilling', visual: { icon: 'i-material-symbols-ac-unit', bgClass: 'bg-slate-800', borderClass: 'border-cyan-300', iconColorClass: 'text-cyan-300' } }
]

// TODO: Confirm provisional Trick prices, rarities, and Material Symbols icons.
const UTILITY_TRICKS = [
  defineTrick({
    id: 'vanishing_act',
    name: 'Vanishing Act',
    category: 'Trick · Control',
    description: 'Remove {count:1} enemy O from the board this turn.',
    rarity: 'common',
    cost: 2,
    trickGroup: 'utility',
    targetMode: 'ENEMY_CELL',
    visual: {
      icon: 'i-material-symbols-visibility-off',
      bgClass: 'bg-slate-800',
      borderClass: 'border-violet-400',
      iconColorClass: 'text-violet-300'
    },
    canUse(run, target) {
      if (!run.combat) return { ok: false, reason: 'Combat only' }
      if (target && typeof target.cell === 'number') {
        const p = run.combat.grid[target.cell]
        if (!p || p.owner !== 'enemy') return { ok: false, reason: 'Pick an enemy O' }
      } else {
        const hasO = run.combat.grid.some(p => p?.owner === 'enemy')
        if (!hasO) return { ok: false, reason: 'No enemy O on board' }
      }
      return { ok: true }
    },
    execute(ctx, target) {
      if (target?.cell === undefined) return { ok: false, error: 'Select an enemy O' }
      const p = ctx.state.grid[target.cell]
      if (!p || p.owner !== 'enemy') return { ok: false, error: 'Target must be enemy O' }
      ctx.state.grid[target.cell] = null
      ctx.events.push({ type: 'PIECE_CLEARED', cell: target.cell, pieceUid: p.uid, reason: 'trick' })
      notifyEnemyRemovedUnscored(ctx.run, ctx.state, ctx.config, ctx.events)
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'clean_slate',
    name: 'Clean Slate',
    category: 'Trick · Utility',
    description: 'Remove the installed Tile from {count:1} chosen board cell. Usable in Shop and Combat.',
    rarity: 'common',
    cost: 2,
    trickGroup: 'utility',
    targetMode: 'TILE_CELL',
    usableInShop: true,
    visual: {
      icon: 'i-material-symbols-cleaning-services',
      bgClass: 'bg-slate-800',
      borderClass: 'border-teal-400',
      iconColorClass: 'text-teal-300'
    },
    canUse(run, target) {
      const tiles = run.combat ? run.combat.tiles : run.tiles
      if (target && typeof target.cell === 'number') {
        return tiles[target.cell] ? { ok: true } : { ok: false, reason: 'Pick a cell with a Tile' }
      }
      return tiles.some(t => t !== null) ? { ok: true } : { ok: false, reason: 'No installed Tiles to remove' }
    },
    execute(ctx, target) {
      if (target?.cell === undefined) return { ok: false, error: 'Select a cell with a Tile' }
      if (!ctx.state.tiles[target.cell]) return { ok: false, error: 'No Tile on that cell' }
      ctx.state.tiles[target.cell] = null
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Clean Slate', label: 'Tile Removed', cell: target.cell, tone: 'count' })
      return { ok: true }
    },
    executeInShop(run, target) {
      if (target?.cell === undefined) return { ok: false, error: 'Select a cell with a Tile' }
      if (!run.tiles[target.cell]) return { ok: false, error: 'No Tile on that cell' }
      run.tiles[target.cell] = null
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'shell_game',
    name: 'Shell Game',
    category: 'Trick · Spatial',
    description: 'Swap any {count:2} occupied pieces on the grid (except X*).',
    rarity: 'uncommon',
    cost: 3,
    trickGroup: 'utility',
    targetMode: 'TWO_OCCUPIED_CELLS',
    visual: {
      icon: 'i-material-symbols-swap-horiz',
      bgClass: 'bg-slate-800',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: 'Combat only' }
      const swappable = run.combat.grid.filter(p => p !== null && !p.isAnchor).length
      return swappable >= 2 ? { ok: true } : { ok: false, reason: 'Need 2 non-anchor pieces on board' }
    },
    execute(ctx, target) {
      if (!target?.cells) return { ok: false, error: 'Select 2 occupied cells' }
      const [a, b] = target.cells
      const pa = ctx.state.grid[a]
      const pb = ctx.state.grid[b]
      if (!pa || !pb) return { ok: false, error: 'Both cells must be occupied' }
      if (pa.isAnchor || pb.isAnchor) return { ok: false, error: 'Cannot swap X*' }
      ctx.state.grid[a] = pb
      ctx.state.grid[b] = pa
      ctx.events.push({ type: 'PIECE_MOVED', from: a, to: b, pieceUid: pa.uid, reason: 'Shell Game' })
      ctx.events.push({ type: 'PIECE_MOVED', from: b, to: a, pieceUid: pb.uid, reason: 'Shell Game' })
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'hat_trick',
    name: 'Hat Trick',
    category: 'Trick · Bag/Gen',
    description: 'Generate {count:2} random upgraded Volatile pieces in your Tray.',
    rarity: 'uncommon',
    cost: 3,
    trickGroup: 'utility',
    targetMode: 'NONE',
    usableInShop: true,
    visual: {
      icon: 'i-material-symbols-auto-fix-high',
      bgClass: 'bg-slate-800',
      borderClass: 'border-orange-400',
      iconColorClass: 'text-orange-300'
    },
    canUse(run) {
      if (run.combat) return { ok: true }
      if (run.phase === 'SHOP') return { ok: true }
      return { ok: false, reason: 'Shop or Combat only' }
    },
    execute(ctx) {
      for (let i = 0; i < 2; i++) {
        const trait = pickRandom(ALL_VOLATILE_IDS, ctx.rngState) ?? 'smoldering'
        const mat = pickRandom(BASE_MATERIAL_IDS, ctx.rngState) ?? 'steel'
        const piece = createVolatilePiece(ctx.run, ctx.config, {
          material: mat,
          volatileTrait: trait
        })
        addVolatileToTray(ctx.state, piece, ctx.events, ctx.config, 'Hat Trick')
      }
      return { ok: true }
    },
    executeInShop(run) {
      const config = getEffectiveConfig(run.difficultyTier)
      const cap = getVolatileTrayCap({ charms: run.charms }, config)
      for (let i = 0; i < 2; i++) {
        if (run.volatileTray.length >= cap) break
        const trait = pickRandom(ALL_VOLATILE_IDS, run.rngState) ?? 'smoldering'
        const mat = pickRandom(BASE_MATERIAL_IDS, run.rngState) ?? 'steel'
        const piece = createVolatilePiece(run, config, {
          material: mat,
          volatileTrait: trait
        })
        run.volatileTray.push(piece)
      }
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'misdirection',
    name: 'Misdirection',
    category: 'Trick · Tempo',
    description: 'After your next placement, the AI skips its turn (cannot be used back-to-back).',
    rarity: 'rare',
    cost: 4,
    trickGroup: 'utility',
    targetMode: 'NONE',
    visual: {
      icon: 'i-material-symbols-psychology',
      bgClass: 'bg-slate-800',
      borderClass: 'border-rose-400',
      iconColorClass: 'text-rose-300'
    },
    canUse(run) {
      if (!run.combat) return { ok: false, reason: 'Combat only' }
      if (run.combat.misdirectionActive || run.combat.misdirectionUsedLastTurn) {
        return { ok: false, reason: 'Cannot use Misdirection back-to-back' }
      }
      return { ok: true }
    },
    execute(ctx) {
      ctx.state.misdirectionActive = true
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Misdirection', label: 'AI Skips Next Turn', tone: 'count' })
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'smoke_and_mirrors',
    name: 'Smoke & Mirrors',
    category: 'Trick · Survival',
    description: 'Negate all HP damage you would take from the next Board Wipe.',
    rarity: 'common',
    cost: 2,
    trickGroup: 'utility',
    targetMode: 'NONE',
    visual: {
      icon: 'i-material-symbols-cloud',
      bgClass: 'bg-slate-800',
      borderClass: 'border-emerald-400',
      iconColorClass: 'text-emerald-300'
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: 'Combat only' }
    },
    execute(ctx) {
      ctx.state.smokeActive = true
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Smoke & Mirrors', label: 'Next Wipe Negated', tone: 'hp' })
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'time_stop',
    name: 'Time Stop',
    category: 'Trick · Tempo',
    description: 'Immediately set Player Gauge to {count:100%} (grants an extra turn right after placement).',
    rarity: 'rare',
    cost: 4,
    trickGroup: 'utility',
    targetMode: 'NONE',
    visual: {
      icon: 'i-material-symbols-pause-circle',
      bgClass: 'bg-slate-800',
      borderClass: 'border-sky-400',
      iconColorClass: 'text-sky-300'
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: 'Combat only' }
    },
    execute(ctx) {
      const before = ctx.state.playerGauge
      ctx.state.playerGauge = ctx.config.actionGaugeGoal
      ctx.events.push({
        type: 'GAUGE_MODIFIED',
        target: 'player',
        delta: Number((ctx.state.playerGauge - before).toFixed(2)),
        value: ctx.state.playerGauge,
        source: 'Time Stop'
      })
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Time Stop', label: 'Gauge 100%!', tone: 'count' })
      return { ok: true }
    }
  }),
  defineTrick({
    id: 'slow_motion',
    name: 'Slow Motion',
    category: 'Trick · Counterplay',
    description: 'Halve Enemy Speed for the next {count:2} enemy actions.',
    rarity: 'uncommon',
    cost: 3,
    trickGroup: 'utility',
    targetMode: 'NONE',
    visual: {
      icon: 'i-material-symbols-slow-motion-video',
      bgClass: 'bg-slate-800',
      borderClass: 'border-cyan-400',
      iconColorClass: 'text-cyan-300'
    },
    canUse(run) {
      return run.combat ? { ok: true } : { ok: false, reason: 'Combat only' }
    },
    execute(ctx) {
      ctx.state.enemySlowActionsRemaining += 2
      ctx.events.push({ type: 'TRIGGER_BADGE', source: 'Slow Motion', label: 'Enemy ½ Spd (2)', tone: 'dmg' })
      return { ok: true }
    }
  })
]

const MATERIAL_IMBUE_TRICKS = MATERIAL_IMBUE_SPECS.map(spec =>
  defineTrick({
    id: `imbue_${spec.id}`,
    name: `Coat: ${spec.name}`,
    category: 'Trick · Material Imbue',
    description: `Select a Piece in Hand, then play to permanently imbue it with ${spec.name} (resets previous Material growth). Usable in Shop and Combat.`,
    rarity: 'common',
    cost: 3, // TODO: Confirm final Imbue Trick pricing
    trickGroup: 'material_imbue',
    targetMode: 'HAND_PIECE',
    usableInShop: true,
    visual: spec.visual,
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid) return { ok: false, reason: 'Select a Hand Piece first' }
        const found = run.combat.hand.find(p => p?.uid === target.pieceUid)
        return found ? { ok: true } : { ok: false, reason: 'Select a Piece in Hand' }
      }
      if (run.phase === 'SHOP' && run.shop) {
        if (!target?.pieceUid) return { ok: false, reason: 'Select a Sample Hand Piece first' }
        const found = run.shop.previewHand.find(p => p.uid === target.pieceUid)
        return found ? { ok: true } : { ok: false, reason: 'Select a Piece in Sample Hand' }
      }
      return { ok: false, reason: 'Shop or Combat only' }
    },
    execute(ctx, target) {
      const piece = ctx.state.hand.find(p => p?.uid === target?.pieceUid)
      if (!piece) return { ok: false, error: 'Select a Piece in Hand first' }
      applyMaterialToPiece(piece, spec.id)
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: `Coat: ${spec.name}`,
        label: `Imbued ${spec.name}`,
        tone: 'base'
      })
      return { ok: true }
    },
    executeInShop(run, target) {
      const piece = run.shop?.previewHand.find(p => p.uid === target?.pieceUid)
        ?? run.permanentBag.find(p => p.uid === target?.pieceUid)
      if (!piece) return { ok: false, error: 'Select a Piece first' }
      applyMaterialToPiece(piece, spec.id)
      // Keep permanentBag entry synced with previewHand instance
      const bagPiece = run.permanentBag.find(p => p.uid === piece.uid)
      if (bagPiece && bagPiece !== piece) applyMaterialToPiece(bagPiece, spec.id)
      return { ok: true }
    }
  })
)

const ENGRAVING_IMBUE_TRICKS = ENGRAVING_IMBUE_SPECS.map(spec =>
  defineTrick({
    id: `imbue_${spec.id}`,
    name: `Etch: ${spec.name}`,
    category: 'Trick · Engraving Imbue',
    description: `Select a Piece in Hand, then play to permanently engrave it with ${spec.name}. Usable in Shop and Combat.`,
    rarity: 'common',
    cost: 3, // TODO: Confirm final Imbue Trick pricing
    trickGroup: 'engraving_imbue',
    targetMode: 'HAND_PIECE',
    usableInShop: true,
    visual: spec.visual,
    canUse(run, target) {
      if (run.combat) {
        if (!target?.pieceUid) return { ok: false, reason: 'Select a Hand Piece first' }
        const found = run.combat.hand.find(p => p?.uid === target.pieceUid)
        return found ? { ok: true } : { ok: false, reason: 'Select a Piece in Hand' }
      }
      if (run.phase === 'SHOP' && run.shop) {
        if (!target?.pieceUid) return { ok: false, reason: 'Select a Sample Hand Piece first' }
        const found = run.shop.previewHand.find(p => p.uid === target.pieceUid)
        return found ? { ok: true } : { ok: false, reason: 'Select a Piece in Sample Hand' }
      }
      return { ok: false, reason: 'Shop or Combat only' }
    },
    execute(ctx, target) {
      const piece = ctx.state.hand.find(p => p?.uid === target?.pieceUid)
      if (!piece) return { ok: false, error: 'Select a Piece in Hand first' }
      piece.engraving = spec.id
      ctx.events.push({
        type: 'TRIGGER_BADGE',
        source: `Etch: ${spec.name}`,
        label: `Engraved ${spec.name}`,
        tone: 'mult'
      })
      return { ok: true }
    },
    executeInShop(run, target) {
      const piece = run.shop?.previewHand.find(p => p.uid === target?.pieceUid)
        ?? run.permanentBag.find(p => p.uid === target?.pieceUid)
      if (!piece) return { ok: false, error: 'Select a Piece first' }
      piece.engraving = spec.id
      const bagPiece = run.permanentBag.find(p => p.uid === piece.uid)
      if (bagPiece && bagPiece !== piece) bagPiece.engraving = spec.id
      return { ok: true }
    }
  })
)

export const TRICKS = [...UTILITY_TRICKS, ...MATERIAL_IMBUE_TRICKS, ...ENGRAVING_IMBUE_TRICKS]
