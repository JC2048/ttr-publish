import { defineCircle } from '../engine/factories'

// TODO: Confirm final Material Symbols icons for individual Circles.
export const CIRCLES = [
  defineCircle({
    id: 'sharp_mind',
    level: 1,
    name: 'Sharp Mind',
    description: 'AI gains +1 Minimax depth from Round 4 onward.',
    implemented: true,
    visual: { icon: 'i-material-symbols-psychology', bgClass: 'bg-slate-800', borderClass: 'border-rose-500/60', iconColorClass: 'text-rose-300' }
  }),
  defineCircle({
    id: 'initiative_theft',
    level: 2,
    name: 'Initiative Theft',
    description: 'AI moves first on Turn 0.',
    implemented: true,
    visual: { icon: 'i-material-symbols-first-page', bgClass: 'bg-slate-800', borderClass: 'border-orange-500/60', iconColorClass: 'text-orange-300' }
  }),
  defineCircle({
    id: 'bluffing_demon',
    level: 3,
    name: 'Bluffing Demon',
    description: 'Telegraphed AI intent can lie once per round (preview placeholder).',
    implemented: false,
    visual: { icon: 'i-material-symbols-theater-comedy', bgClass: 'bg-slate-800', borderClass: 'border-slate-600', iconColorClass: 'text-slate-400' }
  }),
  defineCircle({
    id: 'drifting_anchor',
    level: 4,
    name: 'Drifting Anchor',
    description: 'X* spawns on a random edge instead of center.',
    implemented: true,
    visual: { icon: 'i-material-symbols-anchor', bgClass: 'bg-slate-800', borderClass: 'border-amber-500/60', iconColorClass: 'text-amber-300' }
  }),
  defineCircle({
    id: 'stale_line',
    level: 5,
    name: 'Stale Line',
    description: 'Scoring the exact same line twice in a row halves its damage.',
    implemented: true,
    visual: { icon: 'i-material-symbols-repeat', bgClass: 'bg-slate-800', borderClass: 'border-sky-500/60', iconColorClass: 'text-sky-300' }
  }),
  defineCircle({
    id: 'escalating_collapse',
    level: 6,
    name: 'Escalating Collapse',
    description: 'Board Wipe starts at 2 player dmg (2→4→8) and deals 7% to Bosses.',
    implemented: true,
    visual: { icon: 'i-material-symbols-warning', bgClass: 'bg-slate-800', borderClass: 'border-orange-500/60', iconColorClass: 'text-orange-300' }
  }),
  defineCircle({
    id: 'lean_purse',
    level: 7,
    name: 'Lean Purse',
    description: '-1 Coin per round reward; Shop items cost +1 Coin.',
    implemented: true,
    visual: { icon: 'i-material-symbols-money-off', bgClass: 'bg-slate-800', borderClass: 'border-amber-500/60', iconColorClass: 'text-amber-300' }
  }),
  defineCircle({
    id: 'tight_tray',
    level: 8,
    name: 'Tight Tray',
    description: 'Volatile Tray cap reduced from 4 to 3.',
    implemented: true,
    visual: { icon: 'i-material-symbols-inventory', bgClass: 'bg-slate-800', borderClass: 'border-orange-500/60', iconColorClass: 'text-orange-300' }
  }),
  defineCircle({
    id: 'locked_items',
    level: 9,
    name: 'Locked Items',
    description: 'Shop items can roll Locked (future expansion).',
    implemented: false,
    visual: { icon: 'i-material-symbols-lock', bgClass: 'bg-slate-800', borderClass: 'border-slate-600', iconColorClass: 'text-slate-400' }
  }),
  defineCircle({
    id: 'brittle_taxed',
    level: 10,
    name: 'Brittle / Taxed',
    description: 'Shop Charms can roll Brittle or Taxed (future expansion).',
    implemented: false,
    visual: { icon: 'i-material-symbols-gavel', bgClass: 'bg-slate-800', borderClass: 'border-slate-600', iconColorClass: 'text-slate-400' }
  })
]
