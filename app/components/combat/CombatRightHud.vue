<script setup lang="ts">
import { animate, createScope, spring } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useHoverInspector } from '~/composables/useHoverInspector'
import type { TooltipSection } from '~/composables/usePieceTooltip'
import { getEffectiveSpeeds, predictNextActors } from '~/engine/actionGauge'
import { formatHp } from '~/engine/config'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const hoverInspector = useHoverInspector()

const rootRef = ref<HTMLElement | null>(null)
const hpBoxRef = ref<HTMLElement | null>(null)
const bossCardRef = ref<HTMLElement | null>(null)
const playerBarRef = ref<HTMLElement | null>(null)
const enemyBarRef = ref<HTMLElement | null>(null)
const firstBadgeRef = ref<HTMLElement | null>(null)
const scoreReceiptOpen = ref(false)
const enragedPopup = ref<{ seq: number; isFrenzied: boolean; text: string } | null>(null)
const isBossGaugeHovered = ref(false)
let enragedPopupTimer: ReturnType<typeof setTimeout> | null = null
let scope: ReturnType<typeof createScope> | null = null

const combat = computed(() => runStore.run?.combat ?? null)
const displayedPlayerHp = computed(() => playbackStore.displayPlayerHp ?? combat.value?.playerHp ?? runStore.run?.playerHp ?? 0)
const playerMaxHp = computed(() => combat.value?.playerMaxHp ?? runStore.run?.playerMaxHp ?? 10)
const hpPercent = computed(() => Math.max(0, Math.min(100, (displayedPlayerHp.value / Math.max(1, playerMaxHp.value)) * 100)))
const maxShield = computed(() => runStore.effectiveConfig.aegisMaxStacks ?? 3)
const displayedAegis = computed(() => Math.min(maxShield.value, playbackStore.displayAegis ?? combat.value?.aegisStacks ?? 0))

const playerGauge = computed(() => Math.round(playbackStore.displayPlayerGauge ?? combat.value?.playerGauge ?? 0))
const bankedAdvance = computed(() => Math.max(0, playerGauge.value - 100))
const hasBankedAdvance = computed(() => playerGauge.value > 100)
const enemyGauge = computed(() => Math.round(playbackStore.displayEnemyGauge ?? combat.value?.enemyGauge ?? 0))

const tension = computed(() => playbackStore.displayTension ?? combat.value?.tension ?? 0)
const tensionMax = computed(() => playbackStore.displayTensionMax ?? combat.value?.tensionMax ?? runStore.effectiveConfig.tensionBaseMax ?? 12)
const rageLevel = computed(() => playbackStore.displayRageLevel ?? combat.value?.rageLevel ?? 0)
const isFrenzied = computed(() => playbackStore.displayIsFrenzied ?? Boolean(combat.value?.isFrenzied))
const displayedEnemyStagger = computed(() => playbackStore.displayEnemyStagger ?? combat.value?.enemyStaggerRemaining ?? 0)

const visualCombat = computed(() => {
  const c = combat.value
  if (!c) return null
  return {
    ...c,
    rageLevel: rageLevel.value,
    isFrenzied: isFrenzied.value,
    enemyStaggerRemaining: displayedEnemyStagger.value,
    playerGauge: playbackStore.displayPlayerGauge ?? c.playerGauge,
    enemyGauge: playbackStore.displayEnemyGauge ?? c.enemyGauge
  }
})

const speeds = computed(() =>
  visualCombat.value ? getEffectiveSpeeds(visualCombat.value) : { playerSpeed: 100, enemySpeed: 50 }
)
const next5 = computed(() =>
  visualCombat.value ? predictNextActors(visualCombat.value, 5) : (['player', 'player', 'enemy', 'player', 'player'] as const)
)

const activePreview = computed(() => playbackStore.isPlaying ? null : interaction.placementPreview.value)
const hasTensionPreview = computed(() => Boolean(activePreview.value && activePreview.value.tensionAdded > 0))
const willEnragePreview = computed(() => Boolean(activePreview.value?.willEnrage))

const tensionBaseValue = computed(() =>
  hasTensionPreview.value && activePreview.value ? activePreview.value.tensionBefore : tension.value
)
const tensionDisplayMax = computed(() =>
  hasTensionPreview.value && activePreview.value ? activePreview.value.tensionMaxBefore : tensionMax.value
)
const tensionDisplayValue = computed(() =>
  hasTensionPreview.value && activePreview.value ? activePreview.value.tensionAfter : tension.value
)

function getLedClass(idx: number): string {
  if (hasTensionPreview.value && idx > tensionBaseValue.value && idx <= tensionDisplayValue.value) {
    return 'bg-white border-white shadow-[0_0_8px_rgba(255,255,255,0.95)] animate-pulse'
  }
  if (idx <= tensionBaseValue.value) {
    return 'bg-yellow-300 border-yellow-200 shadow-[0_0_7px_rgba(253,224,71,0.9)]'
  }
  return 'bg-slate-800/90 border-slate-700/80'
}

const displayedEnemySpeed = computed(() =>
  willEnragePreview.value && activePreview.value
    ? Math.round(activePreview.value.predictedEnemySpeed)
    : speeds.value.enemySpeed
)

const displayedNext5 = computed(() =>
  activePreview.value?.actionOrderChanged ? activePreview.value.nextQueueAfter : next5.value
)

const bossSpeedClass = computed(() => {
  if (willEnragePreview.value) {
    return activePreview.value?.predictedIsFrenzied
      ? 'text-rose-200 drop-shadow-[0_0_8px_rgba(244,63,94,0.95)] animate-pulse'
      : 'text-amber-200 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)] animate-pulse'
  }
  if (isFrenzied.value) {
    return 'text-rose-300 drop-shadow-[0_0_6px_rgba(244,63,94,0.7)]'
  }
  if (rageLevel.value >= 1) {
    return 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.6)]'
  }
  return 'text-red-300'
})

const bossSpeedIconClass = computed(() => {
  if (willEnragePreview.value) {
    return activePreview.value?.predictedIsFrenzied ? 'text-rose-400' : 'text-amber-400'
  }
  if (isFrenzied.value) return 'text-rose-400'
  if (rageLevel.value >= 1) return 'text-amber-400'
  return 'text-red-400'
})

interface StatusBadge {
  id: string
  icon: string
  colorClass: string
  bgClass: string
  title: string
  description: string
  count?: number
}

const playerStatuses = computed<StatusBadge[]>(() => {
  const c = combat.value
  if (!c) return []
  const list: StatusBadge[] = []
  if (c.smokeActive) {
    list.push({
      id: 'smoke',
      icon: 'i-material-symbols-cloud',
      colorClass: 'text-emerald-300',
      bgClass: 'bg-emerald-950/80 border-emerald-400/60',
      title: 'Smoke & Mirrors',
      description: 'Block the next {hp:HP} damage you take.'
    })
  }
  if (hasBankedAdvance.value) {
    list.push({
      id: 'advance',
      icon: 'i-material-symbols-fast-forward',
      colorClass: 'text-sky-200',
      bgClass: 'bg-sky-950/90 border-sky-300/80 shadow-[0_0_8px_rgba(56,189,248,0.65)]',
      title: 'Banked Advance',
      description: `Banked {advance:advance}: {count:${bankedAdvance.value}%}`
    })
  }
  return list
})

const enemyStatuses = computed<StatusBadge[]>(() => {
  const c = combat.value
  if (!c) return []
  const list: StatusBadge[] = []
  if ((c.misdirectionStacks ?? 0) > 0) {
    const stacks = c.misdirectionStacks
    list.push({
      id: 'misdirection',
      icon: 'i-material-symbols-psychology',
      colorClass: 'text-np-imayoh',
      bgClass: 'bg-rose-950/80 border-np-imayoh/70',
      title: stacks > 1 ? `Misdirection (×${stacks})` : 'Misdirection',
      description: stacks > 1
        ? `Skips the enemy's next {count:${stacks}} turns.`
        : 'Skip the enemy\'s next turn.',
      count: stacks > 1 ? stacks : undefined
    })
  }
  if (displayedEnemyStagger.value > 0) {
    const stag = Math.round(displayedEnemyStagger.value)
    list.push({
      id: 'stagger',
      icon: 'i-material-symbols-hourglass-top',
      colorClass: 'text-blue-300',
      bgClass: 'bg-blue-950/80 border-blue-400/70',
      title: `Staggered (${stag}%)`,
      description: `Enemy must wait through {stagger:stagger} ({count:${stag}%}) before its turn bar can fill.`
    })
  }
  return list
})

function inspectShield() {
  hoverInspector.inspectInfo(
    'Shield',
    `1 {shield:shield} blocks 1 HP damage ({count:${displayedAegis.value} / ${maxShield.value}}).`,
    'Player Defense',
    { keywords: ['shield'] }
  )
}

function inspectWipe() {
  const w = runStore.wipePreview
  if (!w) return
  const playerDmgText = w.negatedBySmoke
    ? '0 (Smoke & Mirrors)'
    : w.blockedByAegis
      ? (w.playerDamage > 0 ? `-${w.playerDamage} HP (Shield)` : '0 (Blocked by Shield)')
      : `-${w.playerDamage} HP`
  hoverInspector.inspectInfo(
    `Board Wipe #${w.nextWipeNumber}`,
    `When all 9 cells fill: deals {base:${formatHp(w.bossDamage)}} to Boss and {dmg:${playerDmgText}} to you.`,
    'Board Wipe Preview',
    { keywords: ['wipe'] }
  )
}

function inspectPlayerSpeed() {
  if (hasBankedAdvance.value) {
    hoverInspector.inspectInfo(
      'Player Speed (Advance Banked)',
      `Banked {advance:advance}: {count:${bankedAdvance.value}%}. Current Speed: {count:${speeds.value.playerSpeed}}.`,
      'Action Speed',
      { keywords: ['advance'] }
    )
  } else {
    hoverInspector.inspectInfo(
      'Player Speed',
      `Current effective Speed: {count:${speeds.value.playerSpeed}}.`,
      'Action Speed'
    )
  }
}

function inspectBossGauge() {
  const c = combat.value
  if (!c) return
  isBossGaugeHovered.value = true
  const ragePct = Math.round((runStore.effectiveConfig.rageSpeedBonusPct ?? 0.2) * 100)
  const lvl = rageLevel.value
  const frenzied = isFrenzied.value
  const curTension = tension.value
  const curMax = tensionMax.value

  const sections: TooltipSection[] = []

  if (lvl >= 1) {
    sections.push({
      title: frenzied ? `Frenzy Lv ${lvl}` : `Rage Lv ${lvl}`,
      headerClass: frenzied ? 'text-rose-300' : 'text-amber-300',
      description: frenzied
        ? `Boss is at minimum {tension:Tension} cap and fully enraged.`
        : `{tension:Tension} cap drops further on each fill until Frenzy.`
    })
  }

  sections.push({
    title: 'Speed',
    headerClass: frenzied ? 'text-rose-300' : 'text-amber-300',
    description: lvl >= 1
      ? `{dmg:+${ragePct * lvl}%} enemy speed ({count:${ragePct}%} per {rage:Rage} level)`
      : `On fill: {dmg:+${ragePct}%} speed`
  })

  if (frenzied) {
    sections.push({
      title: 'Earnings',
      headerClass: 'text-rose-300',
      description: 'In-combat earnings: Disabled ({coins:$0})'
    })
  } else if (lvl >= 1) {
    sections.push({
      title: 'Earnings',
      headerClass: 'text-amber-300',
      description: 'In-combat earnings: {coins:Halved} (floored)'
    })
  }

  sections.push({
    title: 'Damage',
    headerClass: frenzied ? 'text-rose-300' : 'text-orange-300',
    description: lvl === 0
      ? 'First fill: Warning ({count:0} HP damage)'
      : frenzied
        ? 'On fill: {dmg:2 HP} damage (bypasses {shield:shield})'
        : 'Next fill: {dmg:1 HP} damage (bypasses {shield:shield})'
  })

  if (frenzied) {
    sections.push({
      title: 'Frenzy Immunity',
      headerClass: 'text-rose-300',
      description: 'Immune to {stagger:stagger}'
    })
  }

  hoverInspector.inspectInfo(
    `Tension: ${curTension} / ${curMax}`,
    '{count:+1} per scored piece, {count:+1} on {fork:fork}',
    'Boss Gauge',
    { sections }
  )
}

function leaveBossGauge() {
  isBossGaugeHovered.value = false
  hoverInspector.clearInspected()
}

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

watch(() => playbackStore.hpPunchSeq, () => {
  if (!hpBoxRef.value) return
  animate(hpBoxRef.value, { scale: [1, 1.08, 1], x: [-3, 3, 0], duration: 320, ease: 'outQuart', playbackRate: playbackStore.activeEventSpeedRate })
})

watch(() => playbackStore.aegisPunchSeq, () => {
  if (!hpBoxRef.value) return
  animate(hpBoxRef.value, { scale: [1, 1.1, 1], duration: 320, ease: spring({ stiffness: 360, damping: 14 }), playbackRate: playbackStore.activeEventSpeedRate })
})

watch(() => playbackStore.enemyEnragedBanner, (banner) => {
  if (!banner) {
    enragedPopup.value = null
    return
  }
  if (enragedPopupTimer) clearTimeout(enragedPopupTimer)
  enragedPopup.value = {
    seq: banner.seq,
    isFrenzied: banner.isFrenzied,
    text: banner.isFrenzied ? 'Frenzied!' : 'Enraged!'
  }
  if (bossCardRef.value) {
    animate(bossCardRef.value, {
      scale: [1, 1.07, 1],
      x: [-4, 4, -2, 2, 0],
      duration: 420,
      ease: 'outQuart',
      playbackRate: playbackStore.activeEventSpeedRate
    })
  }
  if (isBossGaugeHovered.value) {
    inspectBossGauge()
  }
  enragedPopupTimer = setTimeout(() => {
    enragedPopup.value = null
  }, 1350)
})

onMounted(() => {
  if (rootRef.value) scope = createScope({ root: rootRef.value })
  animateBars()
})

onBeforeUnmount(() => {
  if (enragedPopupTimer) clearTimeout(enragedPopupTimer)
  scope?.revert()
})
</script>

<template>
  <aside ref="rootRef" class="w-56 shrink-0 flex flex-col gap-2.5 items-stretch">
    <!-- Player HP Gauge (with Shield Cyan Barrier & X / maxShield) -->
    <div
      ref="hpBoxRef"
      class="w-full rounded-xl border px-3 py-2 transition-all duration-300"
      :class="displayedAegis > 0
        ? 'border-cyan-400 bg-cyan-950/30 ring-2 ring-cyan-400/50 shadow-[0_0_16px_rgba(34,211,238,0.35)]'
        : 'border-emerald-500/40 bg-emerald-950/25'"
    >
      <div class="flex items-center justify-between mb-1">
        <div class="flex items-center gap-1.5">
          <button
            v-if="displayedAegis > 0"
            type="button"
            class="flex items-center gap-1 rounded bg-cyan-950/80 border border-cyan-400/70 px-1 py-0 text-[10px] font-black text-cyan-200 cursor-help tabular-nums"
            :title="`Shield: ${displayedAegis} / ${maxShield} (1 shield blocks 1 HP damage)`"
            @pointerenter="inspectShield"
            @pointerleave="hoverInspector.clearInspected()"
          >
            <UIcon name="i-material-symbols-shield" class="text-xs text-cyan-300" />
            <span>{{ displayedAegis }}/{{ maxShield }}</span>
          </button>
          <UIcon v-else name="i-material-symbols-favorite" class="text-rose-500 text-sm" />
          <span class="text-[10px] font-bold uppercase" :class="displayedAegis > 0 ? 'text-cyan-200' : 'text-emerald-300/80'">
            HP
          </span>
        </div>
        <span class="text-xs font-black tabular-nums" :class="displayedAegis > 0 ? 'text-cyan-200' : 'text-emerald-400'">
          {{ displayedPlayerHp }} / {{ playerMaxHp }}
        </span>
      </div>
      <div class="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-700/70">
        <div
          class="h-full rounded-full transition-all duration-300"
          :class="displayedAegis > 0 ? 'bg-gradient-to-r from-cyan-400 to-emerald-400' : 'bg-emerald-400'"
          :style="{ width: `${hpPercent}%` }"
        />
      </div>
    </div>

    <!-- Board Wipe Badge -->
    <div v-if="runStore.wipePreview" class="flex items-stretch gap-2">
      <div
        class="flex-1 rounded-xl border border-orange-500/50 bg-orange-950/30 flex items-center justify-center gap-1 py-1.5 px-3 cursor-help hover:border-orange-400 transition-colors"
        @pointerenter="inspectWipe"
        @pointerleave="hoverInspector.clearInspected()"
      >
        <UIcon name="i-material-symbols-warning" class="text-xs text-orange-400" />
        <span class="text-[10px] font-bold uppercase text-orange-300/80">Wipe</span>
        <span class="text-sm font-black text-orange-300 leading-none tabular-nums">
          {{ runStore.wipePreview.nextWipeNumber }}
        </span>
      </div>
    </div>

    <!-- Player Action Container (2 rows: speed/bar/% + status icons) -->
    <div class="rounded-xl border border-sky-500/30 bg-slate-900/80 px-3 py-2 flex flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span
          class="shrink-0 flex items-center gap-0.5 text-[10px] font-bold tabular-nums min-w-10 transition-colors cursor-help"
          :class="hasBankedAdvance ? 'text-cyan-200' : 'text-sky-300'"
          :title="hasBankedAdvance ? `Banked Advance: ${bankedAdvance}%` : undefined"
          @pointerenter="inspectPlayerSpeed"
          @pointerleave="hoverInspector.clearInspected()"
        >
          {{ speeds.playerSpeed }}<UIcon name="i-material-symbols-sprint" class="text-xs" :class="hasBankedAdvance ? 'text-cyan-300' : 'text-sky-400'" />
        </span>
        <div
          class="relative flex-1 h-2 rounded-full bg-slate-800 overflow-hidden transition-all"
          :class="hasBankedAdvance ? 'ring-1 ring-cyan-300/80 shadow-[0_0_12px_rgba(56,189,248,0.85)]' : ''"
        >
          <div
            ref="playerBarRef"
            class="h-full rounded-full transition-colors"
            :class="hasBankedAdvance
              ? 'bg-gradient-to-r from-sky-300 via-cyan-200 to-sky-400 shadow-[0_0_14px_rgba(103,232,249,0.95)] animate-pulse'
              : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.6)]'"
            style="width: 0%"
          />
        </div>
        <span class="min-w-8 text-right text-[10px] font-bold tabular-nums" :class="hasBankedAdvance ? 'text-cyan-200' : 'text-sky-300'">{{ playerGauge }}%</span>
      </div>
      <div class="flex items-center gap-1 min-h-[18px]">
        <span class="text-[9px] font-bold uppercase tracking-wider text-sky-400/70 mr-1">You</span>
        <div
          v-for="st in playerStatuses"
          :key="st.id"
          class="flex h-4 w-4 items-center justify-center rounded border cursor-help"
          :class="st.bgClass"
          @pointerenter="hoverInspector.inspectInfo(st.title, st.description, 'Player Status')"
          @pointerleave="hoverInspector.clearInspected()"
        >
          <UIcon :name="st.icon" class="text-[11px]" :class="st.colorClass" />
        </div>
      </div>
    </div>

    <!-- Boss / Enemy Action Container (speed/bar/% + tension bar + status icons) -->
    <div
      ref="bossCardRef"
      class="relative rounded-xl border bg-slate-900/80 px-3 py-2 flex flex-col gap-1.5 cursor-help transition-all duration-200"
      :class="isFrenzied
        ? 'border-rose-500/75 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
        : rageLevel >= 1
          ? 'border-amber-500/55 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
          : 'border-red-500/30'"
      @pointerenter="inspectBossGauge"
      @pointerleave="leaveBossGauge"
    >
      <!-- Floating Enraged! / Frenzied! Pop-Up Banner (centered over boss bar via flex wrapper) -->
      <div class="pointer-events-none absolute inset-x-0 -top-7 z-30 flex justify-center">
        <Transition name="ttr-enraged-pop">
          <div
            v-if="enragedPopup"
            :key="enragedPopup.seq"
            class="whitespace-nowrap rounded-full border px-3 py-0.5 text-xs font-black uppercase tracking-wider shadow-xl"
            :class="enragedPopup.isFrenzied
              ? 'bg-rose-950/95 border-rose-400 text-rose-200 shadow-[0_0_18px_rgba(244,63,94,0.9)]'
              : 'bg-amber-950/95 border-amber-400 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.85)]'"
          >
            {{ enragedPopup.text }}
          </div>
        </Transition>
      </div>

      <div class="flex items-center gap-2">
        <span
          class="shrink-0 flex items-center gap-0.5 text-[10px] font-bold tabular-nums w-10 transition-all duration-200"
          :class="bossSpeedClass"
        >
          {{ displayedEnemySpeed }}<UIcon name="i-material-symbols-sprint" class="text-xs" :class="bossSpeedIconClass" />
        </span>
        <div class="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            ref="enemyBarRef"
            class="h-full rounded-full transition-colors"
            :class="isFrenzied ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.8)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]'"
            style="width: 0%"
          />
        </div>
        <span class="w-8 text-right text-[10px] font-bold text-red-300 tabular-nums">{{ enemyGauge }}%</span>
      </div>

      <!-- Tension LED Display (dim = empty, yellow glow = filled, pulsating white = hover preview) -->
      <div class="flex items-center gap-2">
        <span
          class="shrink-0 text-[9px] font-bold uppercase tracking-wider w-10"
          :class="isFrenzied ? 'text-rose-300' : 'text-amber-300/90'"
        >
          Tension
        </span>
        <div class="flex-1 flex items-center gap-[3px] min-w-0">
          <span
            v-for="idx in tensionDisplayMax"
            :key="idx"
            class="h-[7px] w-[7px] shrink-0 rounded-full border transition-all duration-200"
            :class="getLedClass(idx)"
          />
        </div>
        <span
          class="w-7 text-right text-[9px] font-bold tabular-nums transition-colors"
          :class="willEnragePreview
            ? (activePreview?.predictedIsFrenzied ? 'text-rose-200 animate-pulse' : 'text-amber-200 animate-pulse')
            : hasTensionPreview
              ? 'text-white'
              : isFrenzied
                ? 'text-rose-300'
                : 'text-amber-300/90'"
        >
          {{ tensionDisplayValue }}/{{ tensionDisplayMax }}
        </span>
      </div>

      <div class="flex items-center gap-1 flex-wrap min-h-[18px]">
        <span class="text-[9px] font-bold uppercase tracking-wider text-red-400/70 mr-1">Boss</span>
        <button
          v-if="rageLevel >= 1 || willEnragePreview"
          type="button"
          class="inline-flex items-center gap-0.5 rounded border px-1.5 py-px text-[9px] font-black uppercase tracking-wider leading-none cursor-help transition-all"
          :class="willEnragePreview
            ? 'border-white bg-white/15 text-white shadow-[0_0_12px_rgba(255,255,255,0.95)] animate-pulse'
            : isFrenzied
              ? 'border-rose-400 bg-rose-950/90 text-rose-200 shadow-[0_0_8px_rgba(244,63,94,0.85)]'
              : 'border-amber-400/80 bg-amber-950/90 text-amber-200'"
          @click="inspectBossGauge"
        >
          <UIcon
            :name="(willEnragePreview ? activePreview?.predictedIsFrenzied : isFrenzied) ? 'i-material-symbols-local-fire-department' : 'i-material-symbols-whatshot'"
            class="text-[10px]"
            :class="willEnragePreview ? 'text-white' : isFrenzied ? 'text-rose-300' : 'text-amber-300'"
          />
          <span>{{
            willEnragePreview && activePreview
              ? (activePreview.predictedIsFrenzied ? 'Frenzy' : `Rage ${activePreview.predictedRageLevel}`)
              : (isFrenzied ? 'Frenzy' : `Rage ${rageLevel}`)
          }}</span>
        </button>
        <div
          v-for="st in enemyStatuses"
          :key="st.id"
          class="flex h-4 min-w-4 items-center justify-center gap-0.5 rounded border px-0.5 cursor-help"
          :class="st.bgClass"
          @pointerenter.stop="hoverInspector.inspectInfo(st.title, st.description, 'Boss Status')"
          @pointerleave.stop="inspectBossGauge()"
        >
          <UIcon :name="st.icon" class="text-[11px]" :class="st.colorClass" />
          <span v-if="st.count" class="text-[9px] font-black leading-none tabular-nums" :class="st.colorClass">{{ st.count }}</span>
        </div>
      </div>
    </div>

    <!-- Action Order Queue -->
    <div
      class="flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[10px] font-bold transition-all duration-200"
      :class="activePreview?.actionOrderChanged
        ? 'bg-white/10 border-white/90 ring-1 ring-white/80 shadow-[0_0_14px_rgba(255,255,255,0.75)]'
        : 'bg-slate-900/80 border-slate-800'"
    >
      <span
        class="tracking-wider mr-0.5"
        :class="activePreview?.actionOrderChanged ? 'text-white' : 'text-slate-500'"
      >NEXT</span>
      <span
        v-for="(actor, idx) in displayedNext5"
        :key="idx"
        :ref="(el) => { if (idx === 0) firstBadgeRef = (el as HTMLElement | null) }"
        class="inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-black transition-all"
        :class="[
          actor === 'player'
            ? 'bg-sky-500/20 border-sky-400 text-sky-300'
            : 'bg-red-500/20 border-red-500 text-red-300',
          activePreview?.actionOrderChanged && next5[idx] !== actor ? 'ring-1 ring-white shadow-[0_0_8px_rgba(255,255,255,0.8)] scale-105' : ''
        ]"
      >
        {{ actor === 'player' ? 'P' : 'E' }}
      </span>
    </div>

    <!-- Last Score Receipt & Skip (when playing) -->
    <div class="flex items-center gap-2">
      <UPopover
        v-model:open="scoreReceiptOpen"
        class="flex-1"
        :ui="{ content: 'rounded-xl border border-slate-700 bg-slate-950/95 ring-0 shadow-2xl overflow-hidden' }"
      >
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          block
          icon="i-material-symbols-receipt-long"
        >
          Scoring Log
        </UButton>
        <template #content>
          <div class="w-80 max-h-80 overflow-y-auto p-3">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Scoring Log
            </div>
            <div v-if="playbackStore.scoreLogSessions.length > 0" class="space-y-1.5">
              <CombatScoreLogItem
                v-for="session in playbackStore.scoreLogSessions"
                :key="session.id"
                :node="session"
              />
            </div>
            <div v-else class="text-xs text-slate-500 italic">No line scored yet.</div>
          </div>
        </template>
      </UPopover>

      <UButton
        v-if="playbackStore.isPlaying"
        size="xs"
        color="warning"
        variant="soft"
        icon="i-material-symbols-fast-forward"
        class="font-bold uppercase ttr-bloom-btn ttr-bloom-warning"
        @click="playbackStore.skipCurrentPlayback()"
      >
        Skip
      </UButton>
    </div>
  </aside>
</template>

<style scoped>
.ttr-enraged-pop-enter-active {
  animation: ttr-enraged-pop-in 0.28s cubic-bezier(0.22, 1.4, 0.36, 1) forwards;
}
.ttr-enraged-pop-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.ttr-enraged-pop-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.95);
}
@keyframes ttr-enraged-pop-in {
  0% {
    opacity: 0;
    transform: translateY(6px) scale(0.65);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
