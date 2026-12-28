<script setup lang="ts">
import { animate, spring } from 'animejs'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useGridKeyMap } from '~/composables/useGridKeyMap'
import { getRoundSpec } from '~/engine/combatResolver'
import { formatHp } from '~/engine/config'
import { getBossRuleDef } from '~/engine/factories'
import { useMetaStore } from '~/stores/useMetaStore'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const metaStore = useMetaStore()
const interaction = useBoardInteraction()
const { digitToCell } = useGridKeyMap()

const bagOpen = ref(false)
const runInfoOpen = ref(false)
const optionsOpen = ref(false)
const cheatPanelOpen = ref(false)
const bossDockHidden = ref(false)
const enemyHpBarRef = ref<HTMLElement | null>(null)
const coinsBoxRef = ref<HTMLElement | null>(null)
const combatFadeWrapRef = ref<HTMLElement | null>(null)
const gameViewportRef = ref<HTMLElement | null>(null)

watch(() => runStore.pendingBossIntro, (pending) => {
  bossDockHidden.value = pending
}, { immediate: true })

function getBossDockTargetRect(): DOMRect | null {
  return gameViewportRef.value?.querySelector('[data-boss-dock-anchor]')?.getBoundingClientRect() ?? null
}

function onBossIntroDockReveal() {
  bossDockHidden.value = false
}

async function onBossIntroComplete() {
  bossDockHidden.value = false
  await runStore.completeBossIntro()
}

const displayedCoins = computed(() => playbackStore.displayCoins ?? combat.value?.coins ?? runStore.run?.coins ?? 0)

watch(() => playbackStore.coinsPunchSeq, () => {
  if (!coinsBoxRef.value) return
  animate(coinsBoxRef.value, {
    scale: [1, 1.18, 1],
    duration: 340,
    ease: spring({ stiffness: 360, damping: 14 }),
    playbackRate: playbackStore.coinsPunchSpeedRate
  })
})

watch(() => runStore.sceneTransition, (mode) => {
  if (!combatFadeWrapRef.value) return
  if (mode === 'to_combat') {
    animate(combatFadeWrapRef.value, { opacity: [0, 1], duration: 360, ease: 'outCubic' })
  } else if (mode === 'to_shop') {
    animate(combatFadeWrapRef.value, { opacity: [1, 0], duration: 240, ease: 'inCubic' })
  }
})

const combat = computed(() => runStore.run?.combat ?? null)
const roundSpec = computed(() => getRoundSpec(runStore.run?.round ?? 1, runStore.effectiveConfig))
const activeBossDef = computed(() => getBossRuleDef(combat.value?.bossRule))

const statusPhaseLabel = computed(() => {
  const phase = runStore.run?.phase
  if (phase === 'ROUND_PREP') return 'Prep'
  if (phase === 'COMBAT') return activeBossDef.value ? activeBossDef.value.name : roundSpec.value.label
  if (phase === 'SHOP' || phase === 'PACK_OPEN') return 'Shop'
  return ''
})

const showCornerChrome = computed(() => {
  const phase = runStore.run?.phase
  return phase === 'ROUND_PREP' || phase === 'COMBAT' || phase === 'SHOP' || phase === 'PACK_OPEN'
})

const activeScreenKey = computed<'title' | 'prep' | 'combat' | 'shop' | 'end'>(() => {
  const phase = runStore.run?.phase
  if (!phase || phase === 'TITLE') return 'title'
  if (phase === 'ROUND_PREP') return 'prep'
  if (phase === 'COMBAT' || phase === 'ROUND_CLEAR' || (phase === 'RUN_DEFEAT' && playbackStore.isPlaying)) {
    return 'combat'
  }
  if (phase === 'SHOP' || phase === 'PACK_OPEN') return 'shop'
  return 'end'
})

const enemyHpPercent = computed(() => {
  if (!combat.value || combat.value.enemyMaxHp <= 0) return 0
  return Math.max(0, Math.min(100, (playbackStore.displayedEnemyHp / combat.value.enemyMaxHp) * 100))
})

watch(() => playbackStore.enemyHpImpactSeq, (seq) => {
  if (!seq || !enemyHpBarRef.value) return
  animate(enemyHpBarRef.value, {
    x: [-8, 8, -5, 5, 0],
    duration: 280,
    ease: 'outQuad',
    playbackRate: playbackStore.animationSpeedRate
  })
})

function onSpeedClick() {
  if (playbackStore.isPlaying) {
    playbackStore.skipCurrentPlayback()
    return
  }
  metaStore.cyclePlaybackSpeed()
}

function onKeyDown(ev: KeyboardEvent) {
  if (ev.key === 'Shift' || ev.shiftKey) {
    interaction.setShiftHeld(true)
  }
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return
  if (runStore.pendingBossIntro) return
  const run = runStore.run
  if (!run) return

  if (ev.key === 'Escape') {
    if (cheatPanelOpen.value) cheatPanelOpen.value = false
    else if (optionsOpen.value) optionsOpen.value = false
    else if (runInfoOpen.value) runInfoOpen.value = false
    else if (bagOpen.value) bagOpen.value = false
    else {
      interaction.clearSelection()
      interaction.cancelTrick()
    }
    return
  }

  if (cheatPanelOpen.value || optionsOpen.value || runInfoOpen.value || bagOpen.value) return

  if (ev.key === ' ') {
    if (run.phase === 'ROUND_PREP') {
      ev.preventDefault()
      void runStore.startCombat()
    } else if (run.phase === 'ROUND_CLEAR' && !playbackStore.isPlaying) {
      ev.preventDefault()
      runStore.proceedFromRoundClear()
    } else if (run.phase === 'SHOP' && !run.shop?.pendingTileDefId && !run.shop?.pendingBeaconDefId) {
      ev.preventDefault()
      runStore.shopNextRound()
    }
    return
  }

  if (run.phase === 'COMBAT' && run.combat?.subPhase === 'PLAYER_INPUT') {
    const digitMatch = /^Digit([1-9])$/.exec(ev.code)
    if (ev.shiftKey && digitMatch) {
      const digit = Number(digitMatch[1])
      const targetCell = digitToCell.value[digit]
      if (targetCell !== undefined && interaction.selectedPiece.value) {
        ev.preventDefault()
        void runStore.playPieceOnCell(targetCell)
      }
      return
    }

    if (!ev.shiftKey && digitMatch) {
      const digit = Number(digitMatch[1])
      if (digit >= 1 && digit <= 4) {
        const piece = run.combat.hand[digit - 1]
        if (piece) interaction.selectPiece('hand', piece.uid)
      } else if (digit >= 5 && digit <= 7) {
        const piece = run.combat.volatileTray[digit - 5]
        if (piece) interaction.selectPiece('volatile', piece.uid)
      }
    }
  }
}

function onKeyUp(ev: KeyboardEvent) {
  if (ev.key === 'Shift' || !ev.shiftKey) {
    interaction.setShiftHeld(false)
  }
}

function clearShiftOnBlur() {
  interaction.setShiftHeld(false)
}

function onVisibilityChange() {
  if (document.hidden) interaction.setShiftHeld(false)
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', clearShiftOnBlur)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', clearShiftOnBlur)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<template>
  <!-- Strict 16:9 Viewport Lock centered with dark letterboxing/pillarboxing -->
  <div class="h-screen w-screen overflow-hidden bg-black flex items-center justify-center">
    <div ref="gameViewportRef" class="relative aspect-video w-[min(100vw,177.7778vh)] h-[min(100vh,56.25vw)] overflow-hidden flex flex-col bg-slate-950 text-slate-100 shadow-2xl">
      <!-- Minimal Corner Status (Top-Left) & Options Gear (Top-Right) -->
      <div
        v-if="showCornerChrome"
        class="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between px-8 pt-6"
      >
      <div
        class="rounded-lg border border-slate-800/80 bg-slate-900/80 backdrop-blur-sm px-2.5 py-1 text-[11px] font-bold text-slate-300 shadow"
      >
        <span>R{{ runStore.run?.round ?? 1 }}/{{ runStore.effectiveConfig.totalRounds }}</span>
        <span class="mx-1.5 text-slate-600">·</span>
        <span :class="activeBossDef && runStore.run?.phase === 'COMBAT' ? 'font-bold text-red-400' : 'text-slate-100'">{{ statusPhaseLabel }}</span>
      </div>

      <div class="pointer-events-auto flex items-center gap-2">
        <ModalsDevModeBadgeMenu
          size="xs"
          @open-cheat-panel="cheatPanelOpen = true"
        />
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          icon="i-material-symbols-settings"
          class="ttr-bloom-btn ttr-bloom-neutral"
          aria-label="Options"
          @click="optionsOpen = true"
        />
      </div>
    </div>

    <Transition name="ttr-screen" mode="out-in">
      <!-- TITLE -->
      <div v-if="activeScreenKey === 'title'" key="title" class="h-full w-full flex flex-col min-h-0">
        <ModalsTitleScreen
          @open-options="optionsOpen = true"
          @open-cheat-panel="cheatPanelOpen = true"
        />
      </div>

      <!-- ROUND PREP -->
      <div v-else-if="activeScreenKey === 'prep'" key="prep" class="h-full w-full flex flex-col min-h-0">
        <ModalsRoundPrepView
          @open-bag="bagOpen = true"
          @open-run-info="runInfoOpen = true"
        />
      </div>

      <!-- COMBAT (+ deferred ROUND_CLEAR / RUN_DEFEAT overlays until scoring finishes) -->
      <div v-else-if="activeScreenKey === 'combat'" key="combat" class="h-full w-full flex flex-col min-h-0">
        <!-- Top Center: Charms centered, count on left, Coins on right -->
        <div class="shrink-0 w-full pt-6">
          <CombatCharmAndTrickBar>
            <template #right>
              <div
                ref="coinsBoxRef"
                class="rounded-full border border-amber-400/60 bg-amber-950/35 px-3 py-1 flex items-center gap-1.5 shadow"
              >
                <UIcon name="i-material-symbols-monetization-on" class="text-sm text-amber-400" />
                <span class="text-sm font-black text-amber-400 tabular-nums">${{ displayedCoins }}</span>
              </div>
            </template>
          </CombatCharmAndTrickBar>
        </div>

        <!-- Center 3-Column Stage -->
        <main ref="combatFadeWrapRef" class="flex-1 min-h-0 flex items-center justify-center gap-6 px-5 overflow-hidden">
          <!-- Left Flank (Vertically centered; shows persistent Boss Info Card during boss fights when idle) -->
          <aside class="w-56 shrink-0 flex flex-col justify-center self-center">
            <CommonHoverInspectorCard :boss-dock-hidden="bossDockHidden" />
          </aside>

          <!-- Center: Enemy HP + Board + Live Tally -->
          <div class="flex flex-col items-center justify-center">
            <div
              ref="enemyHpBarRef"
              class="w-full max-w-[340px] mb-2"
            >
              <div class="flex items-baseline justify-between text-xs mb-1">
                <span
                  class="uppercase tracking-wider truncate"
                  :class="activeBossDef ? 'text-red-400 font-bold' : 'font-extrabold text-slate-200'"
                >
                  {{ activeBossDef ? activeBossDef.name : roundSpec.label }}
                </span>
                <span class="text-lg font-black text-red-400 tabular-nums leading-none">
                  {{ formatHp(playbackStore.displayedEnemyHp) }}
                </span>
              </div>
              <div class="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden border border-slate-700/80">
                <div
                  class="h-full w-full bg-gradient-to-r from-red-800 to-red-400 transition-[clip-path] duration-300"
                  :style="{ clipPath: `inset(0 ${100 - enemyHpPercent}% 0 0)` }"
                />
              </div>
            </div>

            <BoardGameBoard mode="combat" />

            <CombatScoreTally />
          </div>

          <!-- Right Flank: HP + Aegis Barrier + Wipe Badge + Player/Boss Action Bars + Action Order -->
          <CombatRightHud />
        </main>

        <!-- Bottom Dock: Volatile (Left) · Hand + Stacked Discard/Bag (Center) · Run Info · Tricks (Right) -->
        <CombatHandAndTray
          @open-bag="bagOpen = true"
          @open-run-info="runInfoOpen = true"
        />

        <ModalsRoundClearModal v-if="runStore.run?.phase === 'ROUND_CLEAR' && !playbackStore.isPlaying" />
      </div>

      <!-- SHOP (non-blocking pack pop-up renders inside ShopView over Packs & Tricks row) -->
      <div v-else-if="activeScreenKey === 'shop'" key="shop" class="h-full w-full flex flex-col min-h-0">
        <ShopView
          @open-bag="bagOpen = true"
          @open-run-info="runInfoOpen = true"
        />
      </div>

      <!-- VICTORY / DEFEAT (after scoring/wipe playback finishes) -->
      <div v-else-if="activeScreenKey === 'end' && !playbackStore.isPlaying" key="end" class="h-full w-full flex flex-col min-h-0">
        <ModalsRunEndModal />
      </div>
    </Transition>

    <!-- Global Non-Layout-Shifting Instruction & Warning Overlays -->
    <div
      v-if="interaction.activeTrickUid.value"
      class="absolute top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border-2 border-dashed border-violet-400/85 bg-slate-950/95 px-4 py-1.5 text-xs font-bold text-violet-200 shadow-2xl backdrop-blur-md whitespace-nowrap"
    >
      <UIcon name="i-material-symbols-touch-app" class="text-base text-violet-300" />
      <span>Pick a target for this Trick</span>
      <button
        type="button"
        class="rounded border border-violet-400/60 bg-violet-950/80 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-violet-200 hover:bg-violet-900 cursor-pointer"
        @click="interaction.cancelTrick()"
      >
        Cancel
      </button>
    </div>

    <div
      v-if="runStore.lastError"
      class="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[70] flex items-center gap-2 rounded-xl border-2 border-dashed border-rose-400/85 bg-slate-950/95 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-rose-300 shadow-2xl backdrop-blur-md whitespace-nowrap"
    >
      <UIcon name="i-material-symbols-warning" class="text-base text-rose-400" />
      <span>{{ runStore.lastError }}</span>
    </div>

    <!-- Boss Entry Animation Overlay (blocks all player interaction inside 16:9 frame) -->
    <CombatBossIntroOverlay
      v-if="runStore.pendingBossIntro && activeBossDef"
      :boss-def="activeBossDef"
      :get-dock-target-rect="getBossDockTargetRect"
      @dock-reveal="onBossIntroDockReveal"
      @complete="onBossIntroComplete"
    />

    <!-- Shared Drawers / Modals -->
    <ModalsBagDrawer v-model:open="bagOpen" />
    <ModalsRunInfoModal v-model:open="runInfoOpen" />
    <ModalsOptionsModal v-model:open="optionsOpen" />
    <ModalsDevCheatPanelModal v-model:open="cheatPanelOpen" />
    </div>
  </div>
</template>

<style scoped>
.ttr-screen-enter-active {
  transition: opacity 220ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ttr-screen-leave-active {
  transition: opacity 180ms ease-in, transform 180ms ease-in;
}
.ttr-screen-enter-from {
  opacity: 0;
  transform: scale(0.94);
}
.ttr-screen-leave-to {
  opacity: 0;
  transform: translateY(-16px);
}
</style>
