<script setup lang="ts">
import { animate, createScope, spring } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { getEffectiveSpeeds, predictNextActors } from '~/engine/actionGauge'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const rootRef = ref<HTMLElement | null>(null)
const playerRowRef = ref<HTMLElement | null>(null)
const enemyRowRef = ref<HTMLElement | null>(null)
const playerBarRef = ref<HTMLElement | null>(null)
const enemyBarRef = ref<HTMLElement | null>(null)
const firstBadgeRef = ref<HTMLElement | null>(null)
let scope: ReturnType<typeof createScope> | null = null

const combat = computed(() => runStore.run?.combat ?? null)
const playerGauge = computed(() => Math.round(playbackStore.displayPlayerGauge ?? combat.value?.playerGauge ?? 0))
const hasBankedAdvance = computed(() => playerGauge.value > 100)
const bankedAdvance = computed(() => Math.max(0, playerGauge.value - 100))
const enemyGauge = computed(() => Math.round(playbackStore.displayEnemyGauge ?? combat.value?.enemyGauge ?? 0))
const enemyStagger = computed(() => Math.round(combat.value?.enemyStaggerRemaining ?? 0))
const speeds = computed(() =>
  combat.value ? getEffectiveSpeeds(combat.value) : { playerSpeed: 100, enemySpeed: 50 }
)
const next5 = computed(() =>
  combat.value ? predictNextActors(combat.value, 5) : (['player', 'player', 'enemy', 'player', 'player'] as const)
)

const orderShiftPreview = computed(() => {
  if (playbackStore.isPlaying) return null
  const pr = interaction.placementPreview.value
  if (!pr?.actionOrderChanged) return null
  return pr.nextQueueAfter
})

const displayedQueue = computed(() => orderShiftPreview.value ?? next5.value)

function animateBars() {
  const rate = playbackStore.activeEventSpeedRate
  if (playerBarRef.value) {
    animate(playerBarRef.value, {
      width: `${Math.min(100, Math.max(0, playerGauge.value))}%`,
      ease: 'outQuart',
      duration: 240,
      playbackRate: rate
    })
  }
  if (enemyBarRef.value) {
    animate(enemyBarRef.value, {
      width: `${Math.min(100, Math.max(0, enemyGauge.value))}%`,
      ease: 'outQuart',
      duration: 240,
      playbackRate: rate
    })
  }
  if (firstBadgeRef.value) {
    animate(firstBadgeRef.value, {
      scale: [1, 1.18, 1],
      duration: 240,
      ease: 'outQuart',
      playbackRate: rate
    })
  }
}

watch([playerGauge, enemyGauge, () => combat.value?.subPhase], () => {
  animateBars()
})

watch(() => playbackStore.playerGaugePunchSeq, () => {
  if (!playerRowRef.value) return
  animate(playerRowRef.value, {
    scale: [1, 1.03, 1],
    duration: 320,
    ease: spring({ stiffness: 360, damping: 14 }),
    playbackRate: playbackStore.activeEventSpeedRate
  })
})

watch(() => playbackStore.enemyGaugePunchSeq, () => {
  if (!enemyRowRef.value) return
  animate(enemyRowRef.value, {
    x: [-4, 4, -2, 2, 0],
    scale: [1, 1.03, 1],
    duration: 320,
    ease: 'outQuart',
    playbackRate: playbackStore.activeEventSpeedRate
  })
})

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value })
  }
  animateBars()
})

onBeforeUnmount(() => {
  scope?.revert()
})
</script>

<template>
  <div
    ref="rootRef"
    class="shrink-0 w-full bg-slate-950 border-b pl-36 pr-14 py-1.5 flex items-center gap-4 transition-all duration-200"
    :class="orderShiftPreview
      ? 'border-white/80 shadow-[0_2px_18px_rgba(255,255,255,0.4)]'
      : 'border-slate-800/70'"
  >
    <!-- Two thin progress bars -->
    <div class="flex-1 flex flex-col gap-1 min-w-0">
      <div ref="playerRowRef" class="flex items-center gap-2 origin-left">
        <span class="w-4 text-[10px] font-black text-sky-400">P</span>
        <div
          class="flex-1 h-[5px] rounded-full bg-slate-800/90 overflow-hidden transition-all"
          :class="hasBankedAdvance ? 'ring-1 ring-cyan-300/80 shadow-[0_0_10px_rgba(56,189,248,0.75)]' : ''"
        >
          <div
            ref="playerBarRef"
            class="h-full rounded-full transition-colors"
            :class="hasBankedAdvance
              ? 'bg-gradient-to-r from-sky-300 via-cyan-200 to-sky-400 shadow-[0_0_12px_rgba(103,232,249,0.95)] animate-pulse'
              : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.65)]'"
            style="width: 0%"
          />
        </div>
        <span
          class="w-10 text-right text-[10px] font-bold tabular-nums"
          :class="hasBankedAdvance ? 'text-cyan-200 cursor-help' : 'text-sky-300'"
          :title="hasBankedAdvance ? `Banked Advance: ${bankedAdvance}%` : undefined"
        >{{ playerGauge }}%</span>
        <span class="w-11 flex items-center justify-end gap-0.5 text-[9px] text-slate-400 tabular-nums">
          {{ speeds.playerSpeed }}<UIcon name="i-material-symbols-sprint" class="text-[11px] text-sky-400" />
        </span>
      </div>
      <div ref="enemyRowRef" class="flex items-center gap-2 origin-left">
        <span class="w-4 text-[10px] font-black" :class="enemyStagger > 0 ? 'text-blue-300' : 'text-red-400'">E</span>
        <div
          class="flex-1 h-[5px] rounded-full overflow-hidden transition-all"
          :class="enemyStagger > 0
            ? 'bg-blue-950/80 ring-1 ring-blue-400/60 shadow-[0_0_8px_rgba(147,197,253,0.45)]'
            : 'bg-slate-800/90'"
        >
          <div
            ref="enemyBarRef"
            class="h-full rounded-full transition-colors"
            :class="enemyStagger > 0
              ? 'bg-blue-300 shadow-[0_0_10px_rgba(147,197,253,0.85)] animate-pulse'
              : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.65)]'"
            style="width: 0%"
          />
        </div>
        <span class="w-10 text-right text-[10px] font-bold tabular-nums" :class="enemyStagger > 0 ? 'text-blue-300' : 'text-red-300'">{{ enemyGauge }}%</span>
        <span class="w-11 flex items-center justify-end gap-0.5 text-[9px] tabular-nums text-slate-400">
          {{ speeds.enemySpeed }}<UIcon name="i-material-symbols-sprint" class="text-[11px] text-red-400" />
        </span>
        <span
          v-if="enemyStagger > 0"
          :title="`Staggered: Enemy must wait through ${enemyStagger}% stagger before its turn bar can fill.`"
          class="inline-flex items-center gap-0.5 rounded bg-blue-950/90 border border-blue-400/70 px-1.5 text-[9px] font-bold text-blue-200 tabular-nums shadow-[0_0_6px_rgba(147,197,253,0.45)] cursor-help"
        >
          <UIcon name="i-material-symbols-hourglass-top" class="text-[10px] text-blue-300" />
          {{ enemyStagger }}%
        </span>
      </div>
    </div>

    <!-- Compact NEXT 5 Queue Pill -->
    <div
      class="shrink-0 flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold transition-all duration-200"
      :class="orderShiftPreview
        ? 'bg-white/10 border-white/90 ring-1 ring-white/80 shadow-[0_0_14px_rgba(255,255,255,0.75)] animate-pulse'
        : 'bg-slate-900 border-slate-800'"
    >
      <span
        class="tracking-wider mr-0.5"
        :class="orderShiftPreview ? 'text-white' : 'text-slate-500'"
      >NEXT</span>
      <span
        v-for="(actor, idx) in displayedQueue"
        :key="idx"
        :ref="(el) => { if (idx === 0) firstBadgeRef = (el as HTMLElement | null) }"
        class="inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-black transition-all"
        :class="[
          actor === 'player'
            ? 'bg-sky-500/20 border-sky-400 text-sky-300'
            : 'bg-red-500/20 border-red-500 text-red-300',
          orderShiftPreview && next5[idx] !== actor ? 'ring-1 ring-white shadow-[0_0_8px_rgba(255,255,255,0.8)] scale-105' : '',
        ]"
      >
        {{ actor === 'player' ? 'P' : 'E' }}
      </span>
    </div>
  </div>
</template>
