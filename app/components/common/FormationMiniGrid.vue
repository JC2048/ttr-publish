<script setup lang="ts">
import { computed } from 'vue'
import { FORMATIONS } from '~/data/formations'
import type { CellIndex, FormationId } from '~/engine/types'

const props = withDefaults(
  defineProps<{
    formationId?: FormationId
    cells?: readonly CellIndex[]
    size?: 'inline' | 'xs' | 'sm' | 'md'
  }>(),
  {
    formationId: undefined,
    cells: undefined,
    size: 'inline',
  },
)

const activeCells = computed<Set<number>>(() => {
  if (props.cells) return new Set(props.cells)
  if (props.formationId) return new Set(FORMATIONS[props.formationId].staticCells)
  return new Set()
})

const ariaLabel = computed(() => {
  if (props.formationId) return `${FORMATIONS[props.formationId].name} formation`
  return 'Formation pattern'
})

const containerClass = computed(() => {
  switch (props.size) {
    case 'inline':
      return 'gap-[1px] rounded-[3px] p-[1.5px]'
    case 'xs':
      return 'gap-[1.5px] rounded-[4px] p-[2px]'
    case 'sm':
      return 'gap-0.5 rounded-md p-[3px]'
    case 'md':
      return 'gap-0.5 rounded-md p-1'
  }
})

const cellSizeClass = computed(() => {
  switch (props.size) {
    case 'inline':
      return 'h-[4px] w-[4px] rounded-[0.5px]'
    case 'xs':
      return 'h-1.5 w-1.5 rounded-[1px] border'
    case 'sm':
      return 'h-2.5 w-2.5 rounded-[1.5px] border'
    case 'md':
      return 'h-3.5 w-3.5 rounded-[2px] border'
  }
})

const activeCellClass = computed(() =>
  props.size === 'inline'
    ? 'bg-indigo-400 shadow-[0_0_3px_rgba(129,140,248,0.8)]'
    : 'bg-indigo-400/90 border-indigo-200 shadow-[0_0_5px_rgba(129,140,248,0.65)]',
)

const inactiveCellClass = computed(() =>
  props.size === 'inline'
    ? 'bg-slate-700/80'
    : 'bg-slate-800/70 border-slate-700/60',
)
</script>

<template>
  <span
    class="inline-grid grid-cols-3 align-middle border border-slate-700/80 bg-slate-950/90 shrink-0"
    :class="containerClass"
    role="img"
    :aria-label="ariaLabel"
  >
    <span
      v-for="idx in 9"
      :key="idx"
      :class="[
        cellSizeClass,
        activeCells.has(idx - 1) ? activeCellClass : inactiveCellClass,
      ]"
    />
  </span>
</template>
