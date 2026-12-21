import { computed } from 'vue'
import type { CellIndex, GridKeyLayout } from '~/engine/types'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const DEFAULT_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const NUMPAD_DIGITS = [7, 8, 9, 4, 5, 6, 1, 2, 3]
const MAGIC_SQUARE_DIGITS = [4, 9, 2, 3, 5, 7, 8, 1, 6]

export function buildGridKeyMappings(
  layout: GridKeyLayout,
  chaoticMap?: number[]
): {
  cellToDigit: Record<CellIndex, number>
  digitToCell: Record<number, CellIndex>
} {
  let digits: readonly number[] = DEFAULT_DIGITS
  if (layout === 'numpad') {
    digits = NUMPAD_DIGITS
  } else if (layout === 'magic_square') {
    digits = MAGIC_SQUARE_DIGITS
  } else if (layout === 'chaotic' && chaoticMap && chaoticMap.length === 9) {
    digits = chaoticMap
  }

  const cellToDigit = {} as Record<CellIndex, number>
  const digitToCell = {} as Record<number, CellIndex>
  for (let i = 0; i < 9; i++) {
    const cell = i as CellIndex
    const digit = digits[i] ?? (i + 1)
    cellToDigit[cell] = digit
    digitToCell[digit] = cell
  }
  return { cellToDigit, digitToCell }
}

export function useGridKeyMap() {
  const metaStore = useMetaStore()
  const runStore = useRunStore()

  const mappings = computed(() =>
    buildGridKeyMappings(metaStore.meta.gridKeyLayout, runStore.run?.chaoticGridKeyMap)
  )

  const cellToDigit = computed(() => mappings.value.cellToDigit)
  const digitToCell = computed(() => mappings.value.digitToCell)

  return {
    cellToDigit,
    digitToCell
  }
}
