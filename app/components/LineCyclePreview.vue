<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CellIndex } from '~/engine/types'

const props = withDefaults(
  defineProps<{
    frames: readonly (readonly CellIndex[])[]
    intervalMs?: number
    size?: 'sm' | 'md'
  }>(),
  {
    intervalMs: 900,
    size: 'md',
  },
)

const currentIndex = ref(0)
let timer: ReturnType<typeof setInterval> | null = null

const activeCells = computed<Set<number>>(() => {
  if (!props.frames.length) return new Set()
  const idx = currentIndex.value % props.frames.length
  return new Set(props.frames[idx] ?? [])
})

function startTimer() {
  stopTimer()
  if (props.frames.length <= 1) return
  timer = setInterval(() => {
    currentIndex.value = (currentIndex.value + 1) % props.frames.length
  }, props.intervalMs)
}

function stopTimer() {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

watch(
  () => [props.frames, props.intervalMs] as const,
  () => {
    currentIndex.value = 0
    startTimer()
  },
)

onMounted(() => {
  startTimer()
})

onBeforeUnmount(() => {
  stopTimer()
})

const cellSizeClass = computed(() => (props.size === 'sm' ? 'h-3 w-3 rounded-[2px]' : 'h-4 w-4 rounded-[3px]'))
</script>

<template>
  <div class="inline-grid grid-cols-3 gap-0.5 rounded-md border border-slate-700/80 bg-slate-950/90 p-1">
    <span
      v-for="idx in 9"
      :key="idx"
      class="transition-colors duration-200 border"
      :class="[
        cellSizeClass,
        activeCells.has(idx - 1)
          ? 'bg-indigo-400/90 border-indigo-200 shadow-[0_0_6px_rgba(129,140,248,0.65)]'
          : 'bg-slate-800/70 border-slate-700/60',
      ]"
    />
  </div>
</template>
