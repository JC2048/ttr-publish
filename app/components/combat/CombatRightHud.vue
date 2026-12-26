<script setup lang="ts">
import { animate, createScope, spring } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { getEffectiveSpeeds, predictNextActors } from '~/engine/actionGauge'
import { formatHp } from '~/engine/config'
import { getBaseChargeCap, getMaxChargeCap, hasChargeRelatedGear } from '~/engine/effects'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const hoverInspector = useHoverInspector()

const rootRef = ref<HTMLElement | null>(null)
const hpBoxRef = ref<HTMLElement | null>(null)
const playerBarRef = ref<HTMLElement | null>(null)
const playerOverflowBarRef = ref<HTMLElement | null>(null)
const enemyBarRef = ref<HTMLElement | null>(null)
const firstBadgeRef = ref<HTMLElement | null>(null)
const scoreReceiptOpen = ref(false)
let scope: ReturnType<typeof createScope> | null = null

const combat = computed(() => runStore.run?.combat ?? null)
const displayedPlayerHp = computed(() => playbackStore.displayPlayerHp ?? combat.value?.playerHp ?? runStore.run?.playerHp ?? 0)
const playerMaxHp = computed(() => combat.value?.playerMaxHp ?? runStore.run?.playerMaxHp ?? 10)
const hpPercent = computed(() => Math.max(0, Math.min(100, (displayedPlayerHp.value / Math.max(1, playerMaxHp.value)) * 100)))
const displayedAegis = computed(() => Math.min(2, playbackStore.displayAegis ?? combat.value?.aegisStacks ?? 0))

const playerGauge = computed(() => Math.round(playbackStore.displayPlayerGauge ?? combat.value?.playerGauge ?? 0))
const playerOverflowGauge = computed(() => Math.min(100, Math.max(0, playerGauge.value - 100)))
const playerSurgeRemaining = computed(() => Math.round(combat.value?.playerSpeedSurgeRemaining ?? 0))
const isPlayerSurging = computed(() => playerSurgeRemaining.value > 0)
const enemyGauge = computed(() => Math.round(playbackStore.displayEnemyGauge ?? combat.value?.enemyGauge ?? 0))
const speeds = computed(() =>
  combat.value ? getEffectiveSpeeds(combat.value, runStore.effectiveConfig.globalEnemySlowCap) : { playerSpeed: 100, enemySpeed: 50, enemySlowPct: 0 }
)
const showChargeGauge = computed(() => hasChargeRelatedGear(runStore.run))
const chargeValue = computed(() => combat.value?.charge ?? 0)
const chargeBaseCap = computed(() => combat.value ? getBaseChargeCap(combat.value, runStore.effectiveConfig) : runStore.effectiveConfig.baseChargeCap)
const chargeMaxCap = computed(() => combat.value ? getMaxChargeCap(combat.value, runStore.effectiveConfig) : chargeBaseCap.value)
const chargePercent = computed(() => Math.max(0, Math.min(100, (chargeValue.value / Math.max(1, chargeBaseCap.value)) * 100)))
const isOvercharged = computed(() => chargeValue.value > chargeBaseCap.value)
const next5 = computed(() =>
  combat.value ? predictNextActors(combat.value, 5) : (['player', 'player', 'enemy', 'player', 'player'] as const)
)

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
      description: 'Negates all HP damage from the next Board Wipe.'
    })
  }
  if (c.fatigueActive) {
    list.push({
      id: 'fatigue',
      icon: 'i-material-symbols-warning',
      colorClass: 'text-amber-300',
      bgClass: 'bg-amber-950/80 border-amber-400/60',
      title: 'Fatigue Active',
      description: '$ gains and permanent run growth are disabled for the rest of this fight.'
    })
  }
  if ((c.playerSpeedSurgeRemaining ?? 0) > 0) {
    list.push({
      id: 'surge',
      icon: 'i-material-symbols-fast-forward',
      colorClass: 'text-purple-300',
      bgClass: 'bg-purple-950/80 border-purple-400/60',
      title: '2× Speed Surge',
      description: `Surging (2× Speed) · {count:${Math.round(c.playerSpeedSurgeRemaining)}%} remaining.`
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
        : 'Skip the next enemy turn.',
      count: stacks > 1 ? stacks : undefined
    })
  }
  if (c.enemyChillStacks > 0) {
    const pct = Math.min(80, c.enemyChillStacks * 10)
    list.push({
      id: 'chill',
      icon: 'i-material-symbols-ac-unit',
      colorClass: 'text-cyan-300',
      bgClass: 'bg-cyan-950/80 border-cyan-400/60',
      title: `Chilled (-${pct}%)`,
      description: `Enemy Speed reduced by {dmg:${pct}%} until its next action.`
    })
  }
  if ((c.enemySlowPctUntilNextMove ?? 0) > 0) {
    const pct = Math.round(c.enemySlowPctUntilNextMove * 100)
    list.push({
      id: 'pct_slow',
      icon: 'i-material-symbols-flash-on',
      colorClass: 'text-np-rokusyoh',
      bgClass: 'bg-np-onando/80 border-np-rokusyoh/70',
      title: `Slowed (-${pct}%)`,
      description: `Enemy Speed reduced by {dmg:${pct}%} until its next move (global cap {dmg:-80%}).`
    })
  }
  if (c.enemySlowActionsRemaining > 0) {
    list.push({
      id: 'slow',
      icon: 'i-material-symbols-slow-motion-video',
      colorClass: 'text-cyan-200',
      bgClass: 'bg-cyan-950/80 border-cyan-400/60',
      title: `Slow Motion (${c.enemySlowActionsRemaining})`,
      description: `Enemy Speed is halved for the next {count:${c.enemySlowActionsRemaining}} enemy action(s).`
    })
  }
  return list
})

function inspectCharge() {
  hoverInspector.inspectInfo(
    isOvercharged.value ? 'Charge (Overcharged)' : 'Charge',
    `Current global Charge: {charge:${chargeValue.value} / ${chargeBaseCap.value}}${chargeMaxCap.value > chargeBaseCap.value ? ` (overcharge max ${chargeMaxCap.value})` : ''}. Holds at cap and resets to {count:0} each combat.`,
    'Global Resource'
  )
}

function inspectWipe() {
  const w = runStore.wipePreview
  if (!w) return
  const playerDmgText = w.negatedBySmoke
    ? '0 (Smoke & Mirrors)'
    : w.blockedByAegis
      ? (w.playerDamage > 0 ? `-${w.playerDamage} HP (Aegis Cap)` : '0 (Blocked by Aegis)')
      : `-${w.playerDamage} HP`
  hoverInspector.inspectInfo(
    `Board Wipe #${w.nextWipeNumber}`,
    `When all 9 cells fill: deals {base:${formatHp(w.bossDamage)}} to Boss and {dmg:${playerDmgText}} to you.${w.fatigueWillTrigger ? ' Triggers Fatigue.' : ''}`,
    'Board Wipe Preview'
  )
}

function inspectPlayerSpeed() {
  if (isPlayerSurging.value) {
    hoverInspector.inspectInfo(
      'Player Speed (Surging)',
      `Surging (2× Speed) · ${playerSurgeRemaining.value}% remaining`,
      'Action Speed'
    )
  } else {
    hoverInspector.inspectInfo(
      'Player Speed',
      `Current effective Speed: {count:${speeds.value.playerSpeed}}.`,
      'Action Speed'
    )
  }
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
  if (playerOverflowBarRef.value) {
    animate(playerOverflowBarRef.value, {
      width: `${playerOverflowGauge.value}%`,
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

onMounted(() => {
  if (rootRef.value) scope = createScope({ root: rootRef.value })
  animateBars()
})

onBeforeUnmount(() => {
  scope?.revert()
})
</script>

<template>
  <aside ref="rootRef" class="w-56 shrink-0 flex flex-col gap-2.5 items-stretch">
    <!-- Player HP Gauge (with Aegis Cyan Barrier & Stacking Shields) -->
    <div
      ref="hpBoxRef"
      class="w-full rounded-xl border px-3 py-2 transition-all duration-300"
      :class="displayedAegis > 0
        ? 'border-cyan-400 bg-cyan-950/30 ring-2 ring-cyan-400/50 shadow-[0_0_16px_rgba(34,211,238,0.35)]'
        : 'border-emerald-500/40 bg-emerald-950/25'"
    >
      <div class="flex items-center justify-between mb-1">
        <div class="flex items-center gap-1.5">
          <div v-if="displayedAegis > 0" class="relative flex items-center h-4 w-5">
            <UIcon name="i-material-symbols-shield" class="text-base text-cyan-300 drop-shadow" />
            <UIcon
              v-if="displayedAegis >= 2"
              name="i-material-symbols-shield"
              class="absolute left-1.5 top-0 text-base text-cyan-200 drop-shadow"
            />
          </div>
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

    <!-- Charge Gauge (conditional) + Board Wipe Badge on the same row -->
    <div v-if="showChargeGauge || runStore.wipePreview" class="flex items-stretch gap-2">
      <div
        v-if="showChargeGauge"
        class="flex-1 rounded-xl border px-3 py-1.5 cursor-help transition-colors"
        :class="isOvercharged
          ? 'border-fuchsia-400 bg-np-tetsukon/90 shadow-[0_0_12px_rgba(232,121,249,0.35)]'
          : 'border-np-fuji/70 bg-np-tetsukon/60'"
        @pointerenter="inspectCharge"
        @pointerleave="hoverInspector.clearInspected()"
      >
        <div class="flex items-center justify-between mb-1">
          <div class="flex items-center gap-1">
            <UIcon name="i-material-symbols-bolt" class="text-xs text-np-fuji" />
            <span class="text-[10px] font-bold uppercase text-np-fuji">
              {{ isOvercharged ? 'Overcharge' : 'Charge' }}
            </span>
          </div>
          <span class="text-xs font-black tabular-nums" :class="isOvercharged ? 'text-fuchsia-300' : 'text-purple-200'">
            {{ chargeValue }} / {{ chargeBaseCap }}
          </span>
        </div>
        <div class="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-700/70">
          <div
            class="h-full rounded-full transition-all duration-300"
            :class="isOvercharged ? 'bg-gradient-to-r from-np-fuji to-fuchsia-400' : 'bg-np-fuji'"
            :style="{ width: `${chargePercent}%` }"
          />
        </div>
      </div>

      <!-- Compact Wipe Badge (same row as Charge Gauge) -->
      <div
        v-if="runStore.wipePreview"
        class="shrink-0 rounded-xl border border-orange-500/50 bg-orange-950/30 flex items-center justify-center gap-1 cursor-help hover:border-orange-400 transition-colors"
        :class="showChargeGauge ? 'w-12 flex-col' : 'flex-1 py-1.5 px-3'"
        @pointerenter="inspectWipe"
        @pointerleave="hoverInspector.clearInspected()"
      >
        <UIcon name="i-material-symbols-warning" class="text-xs text-orange-400" />
        <span v-if="!showChargeGauge" class="text-[10px] font-bold uppercase text-orange-300/80">Wipe</span>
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
          :class="isPlayerSurging ? 'text-purple-300 animate-pulse' : 'text-sky-300'"
          :title="isPlayerSurging ? `Surging (2× Speed) · ${playerSurgeRemaining}% remaining` : undefined"
          @pointerenter="inspectPlayerSpeed"
          @pointerleave="hoverInspector.clearInspected()"
        >
          {{ speeds.playerSpeed }}<UIcon name="i-material-symbols-sprint" class="text-xs" :class="isPlayerSurging ? 'text-purple-300' : 'text-sky-400'" />
        </span>
        <div class="relative flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            ref="playerBarRef"
            class="h-full rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.6)]"
            style="width: 0%"
          />
          <div
            ref="playerOverflowBarRef"
            class="pointer-events-none absolute inset-y-0 left-0 h-full rounded-full bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.85)]"
            style="width: 0%"
          />
        </div>
        <span class="min-w-8 text-right text-[10px] font-bold tabular-nums" :class="playerGauge > 100 ? 'text-purple-300' : 'text-sky-300'">{{ playerGauge }}%</span>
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

    <!-- Boss / Enemy Action Container (2 rows: speed/bar/% + status icons) -->
    <div class="rounded-xl border border-red-500/30 bg-slate-900/80 px-3 py-2 flex flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span class="shrink-0 flex items-center gap-0.5 text-[10px] font-bold tabular-nums w-10" :class="(combat?.enemyChillStacks ?? 0) > 0 ? 'text-cyan-300' : 'text-red-300'">
          {{ speeds.enemySpeed }}<UIcon name="i-material-symbols-sprint" class="text-xs" :class="(combat?.enemyChillStacks ?? 0) > 0 ? 'text-cyan-300' : 'text-red-400'" />
        </span>
        <div class="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            ref="enemyBarRef"
            class="h-full rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]"
            style="width: 0%"
          />
        </div>
        <span class="w-8 text-right text-[10px] font-bold text-red-300 tabular-nums">{{ enemyGauge }}%</span>
      </div>
      <div class="flex items-center gap-1 min-h-[18px]">
        <span class="text-[9px] font-bold uppercase tracking-wider text-red-400/70 mr-1">Boss</span>
        <div
          v-for="st in enemyStatuses"
          :key="st.id"
          class="flex h-4 min-w-4 items-center justify-center gap-0.5 rounded border px-0.5 cursor-help"
          :class="st.bgClass"
          @pointerenter="hoverInspector.inspectInfo(st.title, st.description, 'Boss Status')"
          @pointerleave="hoverInspector.clearInspected()"
        >
          <UIcon :name="st.icon" class="text-[11px]" :class="st.colorClass" />
          <span v-if="st.count" class="text-[9px] font-black leading-none tabular-nums" :class="st.colorClass">{{ st.count }}</span>
        </div>
      </div>
    </div>

    <!-- Action Order Queue -->
    <div class="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-1.5 text-[10px] font-bold">
      <span class="text-slate-500 tracking-wider mr-0.5">NEXT</span>
      <span
        v-for="(actor, idx) in next5"
        :key="idx"
        :ref="(el) => { if (idx === 0) firstBadgeRef = (el as HTMLElement | null) }"
        class="inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-black"
        :class="actor === 'player'
          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
          : 'bg-red-500/20 border-red-500 text-red-300'"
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
