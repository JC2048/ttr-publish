<script setup lang="ts">
import { animate, createScope, spring, utils } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { formatLargeDamage, formatMult, formatScoreNumber } from '~/engine/types'
import { usePlaybackStore } from '~/stores/usePlaybackStore'

const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()

const activePreviewLine = computed(() => {
  if (playbackStore.isPlaying) return null
  const pr = interaction.placementPreview.value
  if (!pr || pr.lines.length === 0) return null
  const idx = interaction.activePreviewLineIndex.value % pr.lines.length
  const line = pr.lines[idx]
  if (!line) return null
  return {
    ...line,
    index: idx,
    totalLines: pr.lines.length,
    forkMult: pr.forkMult,
    isFork: pr.isFork,
  }
})
const rootRef = ref<HTMLElement | null>(null)
const baseBoxRef = ref<HTMLElement | null>(null)
const multBoxRef = ref<HTMLElement | null>(null)
const totalBoxRef = ref<HTMLElement | null>(null)
let scope: ReturnType<typeof createScope> | null = null

const displayBase = ref(0)
const displayMult = ref(2)
const displayTotal = ref(0)
const balanceProgress = ref(0)
let balanceTween: ReturnType<typeof animate> | null = null
let baseTween: ReturnType<typeof animate> | null = null
let multTween: ReturnType<typeof animate> | null = null
let totalTween: ReturnType<typeof animate> | null = null

const tally = computed(() => playbackStore.tally)

type Rgba = readonly [number, number, number, number]

function lerpRgba(from: Rgba, to: Rgba, t: number): string {
  const k = Math.max(0, Math.min(1, t))
  const r = Math.round(from[0] + (to[0] - from[0]) * k)
  const g = Math.round(from[1] + (to[1] - from[1]) * k)
  const b = Math.round(from[2] + (to[2] - from[2]) * k)
  const a = Number((from[3] + (to[3] - from[3]) * k).toFixed(3))
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

const PURPLE_BORDER: Rgba = [192, 132, 252, 0.8]
const PURPLE_BG: Rgba = [59, 7, 100, 0.82]
const PURPLE_VALUE: Rgba = [216, 180, 254, 1]
const PURPLE_LABEL: Rgba = [233, 213, 255, 0.88]

const baseBoxStyle = computed(() => {
  const t = balanceProgress.value
  return {
    borderColor: lerpRgba([14, 165, 233, 0.6], PURPLE_BORDER, t),
    backgroundColor: lerpRgba([8, 47, 73, 0.7], PURPLE_BG, t)
  }
})
const baseValueStyle = computed(() => ({
  color: lerpRgba([56, 189, 248, 1], PURPLE_VALUE, balanceProgress.value)
}))
const baseLabelStyle = computed(() => ({
  color: lerpRgba([125, 211, 252, 0.8], PURPLE_LABEL, balanceProgress.value)
}))

const multBoxStyle = computed(() => {
  const t = balanceProgress.value
  return {
    borderColor: lerpRgba([244, 63, 94, 0.6], PURPLE_BORDER, t),
    backgroundColor: lerpRgba([76, 5, 25, 0.7], PURPLE_BG, t)
  }
})
const multValueStyle = computed(() => ({
  color: lerpRgba([244, 63, 94, 1], PURPLE_VALUE, balanceProgress.value)
}))
const multLabelStyle = computed(() => ({
  color: lerpRgba([253, 164, 175, 0.8], PURPLE_LABEL, balanceProgress.value)
}))

function rollNumber(
  targetRef: typeof displayBase,
  slot: 'base' | 'mult' | 'total',
  nextVal: number,
  decimals = 0,
  duration = 240,
  ease = 'outQuart'
) {
  if (slot === 'base') baseTween?.pause()
  else if (slot === 'mult') multTween?.pause()
  else totalTween?.pause()

  const proxy = { value: targetRef.value }
  const tween = animate(proxy, {
    value: nextVal,
    duration,
    ease,
    playbackRate: playbackStore.scoringSpeedRate,
    modifier: decimals === 0 ? utils.round(0) : utils.round(decimals),
    onUpdate: () => {
      targetRef.value = proxy.value
    }
  })

  if (slot === 'base') baseTween = tween
  else if (slot === 'mult') multTween = tween
  else totalTween = tween
}

function animateBalanceProgress(to: number, duration = 560) {
  balanceTween?.pause()
  const proxy = { value: balanceProgress.value }
  balanceTween = animate(proxy, {
    value: to,
    duration,
    ease: 'outCubic',
    playbackRate: playbackStore.scoringSpeedRate,
    onUpdate: () => {
      balanceProgress.value = proxy.value
    }
  })
}

function punch(el: HTMLElement | null) {
  if (!el) return
  animate(el, {
    scale: [1, 1.2, 1],
    duration: 300,
    ease: spring({ stiffness: 360, damping: 16 }),
    playbackRate: playbackStore.scoringSpeedRate
  })
}

watch(() => tally.value.balanced, (isBalanced) => {
  if (!isBalanced && balanceProgress.value > 0) {
    balanceTween?.pause()
    balanceProgress.value = 0
  }
})

watch(() => tally.value.punchSeq, () => {
  if (tally.value.lastPunch === 'balance') {
    const baseDecimals = Number.isInteger(tally.value.base) ? 0 : 1
    const multDecimals = Number.isInteger(tally.value.mult) ? 0 : 2
    rollNumber(displayBase, 'base', tally.value.base, baseDecimals, 560, 'outCubic')
    rollNumber(displayMult, 'mult', tally.value.mult, multDecimals, 560, 'outCubic')
    rollNumber(displayTotal, 'total', tally.value.total, 0, 560, 'outCubic')
    animateBalanceProgress(1, 560)
    punch(baseBoxRef.value)
    punch(multBoxRef.value)
    return
  }

  if (!tally.value.balanced && balanceProgress.value > 0) {
    balanceTween?.pause()
    balanceProgress.value = 0
  }

  const baseDecimals = Number.isInteger(tally.value.base) ? 0 : 1
  rollNumber(displayBase, 'base', tally.value.base, baseDecimals)
  rollNumber(displayMult, 'mult', tally.value.mult, 2)
  rollNumber(displayTotal, 'total', tally.value.total, 0)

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
  balanceProgress.value = tally.value.balanced ? 1 : 0
})

onBeforeUnmount(() => {
  balanceTween?.pause()
  baseTween?.pause()
  multTween?.pause()
  totalTween?.pause()
  scope?.revert()
})
</script>

<template>
  <div
    ref="rootRef"
    class="mt-3 flex items-center justify-center min-h-[42px] transition-opacity duration-200"
    :class="tally.visible || activePreviewLine ? 'opacity-100' : 'opacity-40'"
  >
    <!-- Hover Preview Mode (Formation Base × Mult; label shown above board with Fork pill) -->
    <div v-if="activePreviewLine" class="flex items-center justify-center gap-2">
      <div class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-sky-400/75 bg-sky-950/60 px-3 py-1.5 leading-none">
        <span class="inline-grid place-items-center">
          <Transition name="ttr-preview-crossfade">
            <span :key="activePreviewLine.index" class="col-start-1 row-start-1 text-base font-extrabold text-sky-300 tabular-nums leading-none">{{ formatScoreNumber(activePreviewLine.base) }}</span>
          </Transition>
        </span>
        <span class="text-[10px] font-bold uppercase text-sky-300/80 leading-none">Base</span>
      </div>
      <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>
      <div class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-rose-400/75 bg-rose-950/60 px-3 py-1.5 leading-none">
        <span class="inline-grid place-items-center">
          <Transition name="ttr-preview-crossfade">
            <span :key="activePreviewLine.index" class="col-start-1 row-start-1 text-base font-extrabold text-rose-400 tabular-nums leading-none">{{ formatScoreNumber(activePreviewLine.mult) }}</span>
          </Transition>
        </span>
        <span class="text-[10px] font-bold uppercase text-rose-300/80 leading-none">Mult</span>
      </div>
      <template v-if="activePreviewLine.forkMult > 1">
        <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>
        <div class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-rose-400/60 bg-rose-900/50 px-3 py-1.5 leading-none">
          <span class="text-base font-extrabold text-rose-300 tabular-nums leading-none">{{ formatMult(activePreviewLine.forkMult) }}</span>
          <span class="text-[10px] font-bold uppercase text-rose-200/80 leading-none">Fork</span>
        </div>
      </template>
    </div>

    <!-- Live Scoring Tally Mode -->
    <div v-else class="flex items-center justify-center gap-2">
    <div
      ref="baseBoxRef"
      class="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 leading-none"
      :style="baseBoxStyle"
    >
      <span class="text-base font-extrabold tabular-nums leading-none" :style="baseValueStyle">{{ formatScoreNumber(displayBase) }}</span>
      <span class="text-[10px] font-bold uppercase leading-none" :style="baseLabelStyle">Base</span>
    </div>

    <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>

    <div
      ref="multBoxRef"
      class="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 leading-none"
      :style="multBoxStyle"
    >
      <span class="text-base font-extrabold tabular-nums leading-none" :style="multValueStyle">{{ formatScoreNumber(displayMult) }}</span>
      <span class="text-[10px] font-bold uppercase leading-none" :style="multLabelStyle">Mult</span>
    </div>

    <template v-if="tally.forkMult > 1">
      <span class="inline-flex items-center text-sm font-bold text-slate-500 leading-none">×</span>
      <div class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/60 bg-rose-900/50 px-3 py-1.5 leading-none">
        <span class="text-base font-extrabold text-rose-300 tabular-nums leading-none">{{ formatMult(tally.forkMult) }}</span>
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
  </div>
</template>
