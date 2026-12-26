import { isCharmActive } from '~/engine/effects'
import { LINE_ORDER, type CombatState, type LineId, type RunState } from '~/engine/types'

export interface LineHighlightEntry {
  sourceId: string
  label: string
  color: string
}

export interface LineHighlightSource {
  id: string
  label: string
  color: string
  getTargetLines: (run: RunState, combat: CombatState | null) => LineId[]
}

/**
 * Registry of Charms / Beacons that highlight perimeter LineId slots on the board.
 * Add new entries here so future Charms or Beacons automatically reuse single and
 * multi-target alternating perimeter rings.
 */
const LINE_HIGHLIGHT_SOURCES: readonly LineHighlightSource[] = [
  {
    id: 'solar_dial',
    label: 'Solar Dial',
    color: '#fef08a', // warm gold / white
    getTargetLines(run, combat) {
      const active = combat
        ? combat.charms.some(c => c.defId === 'solar_dial' && isCharmActive(combat, c.uid))
        : run.charms.some(c => c.defId === 'solar_dial')
      if (!active) return []
      const target = combat?.solarDialLineId ?? run.solarDialLineId
      return target && (LINE_ORDER as readonly string[]).includes(target) ? [target as LineId] : []
    }
  },
  {
    id: 'trident_crest',
    label: 'Trident Crest',
    color: '#22d3ee', // cyan / teal
    getTargetLines(run, combat) {
      const charm = combat
        ? combat.charms.find(c => c.defId === 'trident_crest' && isCharmActive(combat, c.uid))
        : run.charms.find(c => c.defId === 'trident_crest')
      if (!charm) return []
      const target = typeof charm.runtime.targetLineId === 'string'
        ? charm.runtime.targetLineId
        : combat?.tridentCrestLineId
      return target && (LINE_ORDER as readonly string[]).includes(target) ? [target as LineId] : []
    }
  }
]

export function computeLineHighlights(run: RunState | null | undefined): Partial<Record<LineId, LineHighlightEntry[]>> {
  const result: Partial<Record<LineId, LineHighlightEntry[]>> = {}
  if (!run) return result
  const combat = run.combat ?? null
  for (const source of LINE_HIGHLIGHT_SOURCES) {
    const lines = source.getTargetLines(run, combat)
    for (const lineId of lines) {
      const list = result[lineId] ?? (result[lineId] = [])
      list.push({ sourceId: source.id, label: source.label, color: source.color })
    }
  }
  return result
}

export function getLineHighlightStyle(entries: readonly LineHighlightEntry[] | undefined): Record<string, string> {
  if (!entries || entries.length === 0) return {}
  if (entries.length === 1) {
    const c = entries[0]!.color
    return {
      '--ttr-lh-a': c,
      boxShadow: `0 0 0 2px ${c}, 0 0 14px ${c}`
    }
  }
  const cA = entries[0]!.color
  const cB = entries[1]!.color
  return {
    '--ttr-lh-a': cA,
    '--ttr-lh-b': cB
  }
}

export function getLineHighlightClass(entries: readonly LineHighlightEntry[] | undefined): string {
  if (!entries || entries.length === 0) return ''
  return entries.length >= 2 ? 'ttr-perimeter-highlight-alt' : 'ttr-perimeter-highlight-single'
}
