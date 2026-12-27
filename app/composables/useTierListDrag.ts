import { onBeforeUnmount, ref, type Ref } from 'vue'
import { TIERS, type TierId } from '~/composables/useTierListState'

export interface TierListDragState {
  key: string
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  overLeftPool: boolean
}

interface UseTierListDragOptions {
  tierContainerEls: Ref<Partial<Record<TierId, HTMLElement | null>>>
  tierRowEls: Ref<Partial<Record<TierId, HTMLElement | null>>>
  leftPanelEl: Ref<HTMLElement | null>
  getItemTier: (key: string) => TierId | null
  getTierItems: (tier: TierId) => readonly string[]
  placeItem: (key: string, tier: TierId, index?: number) => void
  unrankItem: (key: string) => void
}

/**
 * Finds the target insertion index inside a flex-wrapped tier container using
 * layout offsets (`offsetLeft` / `offsetTop`) so active FLIP `transform` animations
 * from `<TransitionGroup name="ttr-reorder">` never cause swap oscillation mid-drag.
 */
export function findWrapReorderIndexByPointer(
  container: HTMLElement | null,
  itemSelector: string,
  clientX: number,
  clientY: number,
  itemAlreadyInContainer: boolean,
  padX = 24,
  padY = 16
): number | null {
  if (!container) return null
  const rect = container.getBoundingClientRect()
  if (
    clientX < rect.left - padX
    || clientX > rect.right + padX
    || clientY < rect.top - padY
    || clientY > rect.bottom + padY
  ) {
    return null
  }

  const items = Array.from(container.querySelectorAll<HTMLElement>(itemSelector))
  if (items.length === 0) return 0

  const localX = clientX - rect.left - container.clientLeft + container.scrollLeft
  const localY = clientY - rect.top - container.clientTop + container.scrollTop

  // Group items into visual rows by offsetTop
  interface RowEntry {
    index: number
    el: HTMLElement
  }
  interface VisualRow {
    top: number
    centerY: number
    entries: RowEntry[]
  }

  const rows: VisualRow[] = []
  for (let i = 0; i < items.length; i++) {
    const el = items[i]!
    const top = el.offsetTop
    const centerY = top + el.offsetHeight / 2
    const existing = rows.find(r => Math.abs(r.top - top) <= 8)
    if (existing) {
      existing.entries.push({ index: i, el })
    } else {
      rows.push({ top, centerY, entries: [{ index: i, el }] })
    }
  }

  // Pick closest visual row to localY
  let closestRow = rows[0]!
  let bestRowDist = Math.abs(localY - closestRow.centerY)
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!
    const dist = Math.abs(localY - row.centerY)
    if (dist < bestRowDist) {
      bestRowDist = dist
      closestRow = row
    }
  }

  const rowEntries = closestRow.entries
  const lastRow = rows[rows.length - 1]!
  const lastEntry = rowEntries[rowEntries.length - 1]!
  const lastMidX = lastEntry.el.offsetLeft + lastEntry.el.offsetWidth / 2

  // When dragging an item from outside this tier row past the end of the last row, append.
  if (!itemAlreadyInContainer && closestRow === lastRow && localX > lastMidX) {
    return items.length
  }

  // Otherwise pick the nearest item center in the chosen row.
  let bestIdx = rowEntries[0]!.index
  let bestDistX = Infinity
  for (const entry of rowEntries) {
    const midX = entry.el.offsetLeft + entry.el.offsetWidth / 2
    const dist = Math.abs(localX - midX)
    if (dist < bestDistX) {
      bestDistX = dist
      bestIdx = entry.index
    }
  }
  return bestIdx
}

function isPointInsideRect(rect: DOMRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

export function useTierListDrag(options: UseTierListDragOptions) {
  const dragging = ref<TierListDragState | null>(null)

  function setBodyDragging(active: boolean) {
    if (typeof document === 'undefined') return
    document.body.classList.toggle('ttr-dragging', active)
  }

  function cleanupListeners() {
    if (typeof window === 'undefined') return
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }

  function clearDrag() {
    cleanupListeners()
    setBodyDragging(false)
    dragging.value = null
  }

  function onPointerMove(ev: PointerEvent) {
    const d = dragging.value
    if (!d) return
    d.x = ev.clientX
    d.y = ev.clientY

    if (!d.active) {
      if (Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < 6) return
      d.active = true
      setBodyDragging(true)
    }

    // 1. Check left pool panel first — dragging into it unranks the item smoothly.
    const leftEl = options.leftPanelEl.value
    if (leftEl && isPointInsideRect(leftEl.getBoundingClientRect(), ev.clientX, ev.clientY)) {
      d.overLeftPool = true
      if (options.getItemTier(d.key) !== null) {
        options.unrankItem(d.key)
      }
      return
    }
    d.overLeftPool = false

    // 2. Hit-test stacked tier rows tightly (0 vertical pad) so adjacent rows never fight.
    let targetTier: TierId | null = null
    for (const tier of TIERS) {
      const rowEl = options.tierRowEls.value[tier] ?? options.tierContainerEls.value[tier]
      if (!rowEl) continue
      if (isPointInsideRect(rowEl.getBoundingClientRect(), ev.clientX, ev.clientY)) {
        targetTier = tier
        break
      }
    }
    if (!targetTier) return

    const container = options.tierContainerEls.value[targetTier] ?? null
    const currentTier = options.getItemTier(d.key)
    const alreadyInTarget = currentTier === targetTier
    const targetItems = options.getTierItems(targetTier)

    // Use generous container pad here because targetTier was already selected by strict row rect.
    const targetIdx = findWrapReorderIndexByPointer(
      container,
      ':scope > [data-tier-item-key]',
      ev.clientX,
      ev.clientY,
      alreadyInTarget,
      2000,
      2000
    ) ?? targetItems.length

    const currentIdx = alreadyInTarget ? targetItems.indexOf(d.key) : -1
    if (!alreadyInTarget || targetIdx !== currentIdx) {
      options.placeItem(d.key, targetTier, targetIdx)
    }
  }

  function onPointerUp() {
    clearDrag()
  }

  function onItemPointerDown(key: string, ev: PointerEvent) {
    if (ev.button !== 0) return
    ev.preventDefault()
    clearDrag()
    dragging.value = {
      key,
      startX: ev.clientX,
      startY: ev.clientY,
      x: ev.clientX,
      y: ev.clientY,
      active: false,
      overLeftPool: false
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  onBeforeUnmount(() => {
    clearDrag()
  })

  return {
    dragging,
    onItemPointerDown,
    clearDrag
  }
}
