<script setup lang="ts">
import { animate, createScope, spring, utils } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatLargeDamage, formatMult, formatScoreNumber } from '~/engine/types'
import { usePlaybackStore } from '~/stores/usePlaybackStore'

const playbackStore = usePlaybackStore()
const rootRef = ref<HTMLElement | null>(null)
const baseBoxRef = ref<HTMLElement | null>(null)
const multBoxRef = ref<HTMLElement | null>(null)
const totalBoxRef = ref<HTMLElement | null>(null)
let scope: ReturnType<typeof createScope> | null = null

const displayBase = ref(0)
const displayMult = ref(2)
const displayTotal = ref(0)

const tally = computed(() => playbackStore.tally)

function rollNumber(targetRef: typeof displayBase, nextVal: number, decimals = 0) {
  const proxy = { value: targetRef.value }
  animate(proxy, {
    value: nextVal,
    duration: 240,
    ease: 'outQuart',
    modifier: decimals === 0 ? utils.round(0) : utils.round(decimals),
    onUpdate: () => {
      targetRef.value = proxy.value
    }
  })
}

function punch(el: HTMLElement | null) {
  if (!el) return
  animate(el, {
    scale: [1, 1.2, 1],
    duration: 300,
    ease: spring({ stiffness: 360, damping: 16 })
  })
}

watch(() => tally.value.punchSeq, () => {
  rollNumber(displayBase, tally.value.base, 0)
  rollNumber(displayMult, tally.value.mult, 2)
  rollNumber(displayTotal, tally.value.total, 0)

  if (tally.value.lastPunch === 'base') punch(baseBoxRef.value)
  else if (tally.value.lastPunch === 'mult') punch(multBoxRef.value)
  else if (tally.value.lastPunch === 'total') punch(totalBoxRef.value)
})

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value })
  }
  displayBase.value = tally.value.base
  displayMult.value = tally.value.mult
  displayTotal.value = tally.value.total
})

onBeforeUnmount(() => {
  scope?.revert()
})
</script>

<template>
  <div
    ref="rootRef"
    class="mt-3 flex items-center justify-center gap-2 min-h-[42px] transition-opacity duration-200"
    :class="tally.visible ? 'opacity-100' : 'opacity-40'"
  >
    <div
      ref="baseBoxRef"
      class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-950/70 px-3 py-1.5 leading-none"
    >
      <span class="text-base font-extrabold text-sky-400 tabular-nums leading-none">{{ formatScoreNumber(displayBase) }}</span>
      <span class="text-[10px] font-bold uppercase text-sky-300/80 leading-none">Base</span>
    </div>

    <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>

    <div
      ref="multBoxRef"
      class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/60 bg-rose-950/70 px-3 py-1.5 leading-none"
    >
      <span class="text-base font-extrabold text-rose-500 tabular-nums leading-none">{{ formatScoreNumber(displayMult) }}</span>
      <span class="text-[10px] font-bold uppercase text-rose-300/80 leading-none">Mult</span>
    </div>

    <template v-if="tally.forkMult > 1">
      <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>
      <div class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/60 bg-rose-900/50 px-2.5 py-1.5 leading-none">
        <span class="text-sm font-extrabold text-rose-300 tabular-nums leading-none">{{ formatMult(tally.forkMult) }}</span>
        <span class="text-[10px] font-bold uppercase text-rose-200/80 leading-none">Fork</span>
      </div>
    </template>

    <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">=</span>

    <div
      ref="totalBoxRef"
      class="inline-flex items-center justify-center rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-lg font-black text-slate-50 tabular-nums min-w-[60px] text-center leading-none"
    >
      {{ formatLargeDamage(displayTotal) }}
    </div>
  </div>
</template>
