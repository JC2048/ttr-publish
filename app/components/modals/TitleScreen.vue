<script setup lang="ts">
import { computed, ref } from 'vue'
import { DIFFICULTY_TIERS, getDifficultyTierDef } from '~/data/difficultyTiers'
import { formatHp } from '~/engine/config'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  (e: 'open-options'): void
}>()

const runStore = useRunStore()
const metaStore = useMetaStore()

const statsOpen = ref(false)
const compendiumOpen = ref(false)

const currentTierDef = computed(() => getDifficultyTierDef(runStore.selectedDifficultyTier))
const currentTierUnlocked = computed(() => metaStore.isTierUnlocked(runStore.selectedDifficultyTier))

function selectTier(tier: number) {
  if (!metaStore.isTierUnlocked(tier)) return
  runStore.selectedDifficultyTier = tier
}

function stepTier(delta: number) {
  const next = Math.max(0, Math.min(DIFFICULTY_TIERS.length - 1, runStore.selectedDifficultyTier + delta))
  if (metaStore.isTierUnlocked(next)) {
    runStore.selectedDifficultyTier = next
  }
}
</script>

<template>
  <div class="h-full w-full flex flex-col items-center justify-center px-8 py-6 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%)]">
    <div class="max-w-4xl w-full flex flex-col items-center text-center gap-5">
      <div class="flex flex-col items-center gap-2">
        <div class="flex items-center gap-3">
          <div class="h-12 w-12 rounded-full border-2 border-sky-400 bg-sky-500/20 flex items-center justify-center">
            <UIcon name="i-material-symbols-close" class="text-3xl text-sky-300" />
          </div>
          <div class="h-12 w-12 rounded-full border-2 border-sky-400 bg-sky-500/15 flex items-center justify-center">
            <UIcon name="i-material-symbols-speed" class="text-3xl text-sky-300" />
          </div>
          <div class="h-12 w-12 rounded-full border-2 border-rose-500 bg-rose-500/20 flex items-center justify-center">
            <UIcon name="i-material-symbols-radio-button-unchecked" class="text-3xl text-rose-400" />
          </div>
        </div>
        <h1 class="text-5xl font-black tracking-tight text-slate-50 mt-1">
          TIC TAC <span class="text-sky-400">ROGUE</span>
        </h1>
        <p class="text-sm text-slate-400 max-w-md">
          12-round roguelike deckbuilder on a 3×3 grid. Outspeed enemies on the Action Gauge, chain Balatro-style synergies, and conquer the Boss ladder.
        </p>
      </div>

      <!-- 13-Tier Cumulative Difficulty Ladder -->
      <div class="w-full rounded-xl border border-slate-800 bg-slate-900/75 p-4">
        <div class="flex items-center justify-between mb-2.5">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-300">
            Difficulty Ladder (Cumulative)
          </span>
          <span class="text-xs font-bold text-amber-400">
            Unlocked: {{ metaStore.testing.unlockAllDifficultyTiers ? 'All 13 (Playtest)' : `${metaStore.meta.highestUnlockedTier + 1} / 13` }}
          </span>
        </div>

        <!-- Tier Strip -->
        <div class="flex flex-wrap justify-center gap-1.5 mb-3">
          <button
            v-for="t in DIFFICULTY_TIERS"
            :key="t.tier"
            type="button"
            :disabled="!metaStore.isTierUnlocked(t.tier)"
            class="h-8 min-w-[44px] px-2 rounded-lg border text-[11px] font-extrabold transition-all"
            :class="[
              runStore.selectedDifficultyTier === t.tier
                ? 'border-sky-400 bg-sky-500/25 text-sky-200 scale-105 shadow'
                : metaStore.isTierUnlocked(t.tier)
                  ? 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500 cursor-pointer'
                  : 'border-slate-800 bg-slate-950/40 text-slate-600 cursor-not-allowed'
            ]"
            @click="selectTier(t.tier)"
          >
            <span v-if="metaStore.isTierUnlocked(t.tier)">{{ t.label }}</span>
            <UIcon v-else name="i-material-symbols-lock" class="text-xs" />
          </button>
        </div>

        <!-- Selected Tier Card -->
        <div class="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-left">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-chevron-left"
            :disabled="runStore.selectedDifficultyTier <= 0"
            @click="stepTier(-1)"
          />
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-300">
                {{ currentTierDef.label }}
              </span>
              <span class="text-sm font-black text-slate-100">{{ currentTierDef.name }}</span>
              <span v-if="!currentTierUnlocked" class="text-[10px] font-bold text-rose-400">Locked</span>
            </div>
            <div class="mt-0.5 text-xs leading-snug">
              <CommonSemanticText :text="currentTierDef.description" />
            </div>
          </div>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-chevron-right"
            :disabled="!metaStore.isTierUnlocked(runStore.selectedDifficultyTier + 1) || runStore.selectedDifficultyTier >= 12"
            @click="stepTier(1)"
          />
        </div>
      </div>

      <!-- Primary Actions -->
      <div class="flex flex-wrap items-stretch justify-center gap-3">
        <UButton
          size="lg"
          color="primary"
          icon="i-material-symbols-play-arrow"
          class="min-h-11 ttr-bloom-btn ttr-bloom-primary"
          @click="runStore.startNewRun()"
        >
          New Run
        </UButton>
        <UButton
          v-if="runStore.hasSavedRun"
          size="lg"
          color="success"
          icon="i-material-symbols-resume"
          class="min-h-11 ttr-bloom-btn ttr-bloom-success"
          @click="runStore.resumeSavedRun()"
        >
          Resume (R{{ runStore.savedRun?.round }})
        </UButton>
        <UButton
          size="lg"
          color="warning"
          icon="i-material-symbols-bar-chart"
          class="min-h-11 ttr-bloom-btn ttr-bloom-warning"
          @click="statsOpen = true"
        >
          Stats
        </UButton>
        <UButton
          size="lg"
          color="info"
          icon="i-material-symbols-menu-book"
          class="min-h-11 ttr-bloom-btn ttr-bloom-info"
          @click="compendiumOpen = true"
        >
          Compendium
        </UButton>
        <UButton
          size="lg"
          color="secondary"
          icon="i-material-symbols-settings"
          class="min-h-11 ttr-bloom-btn ttr-bloom-secondary"
          @click="emit('open-options')"
        >
          Options
        </UButton>
      </div>

      <!-- Quick Meta Summary -->
      <div class="flex items-center gap-6 text-xs text-slate-400">
        <span>Max Round: <strong class="text-slate-100">R{{ metaStore.meta.stats.maxRoundAchieved }}</strong></span>
        <span>Best Hit: <strong class="text-sky-400">{{ formatHp(metaStore.meta.stats.bestHit) }}</strong></span>
        <span>Wins: <strong class="text-emerald-400">{{ metaStore.meta.stats.runsWon }}</strong></span>
      </div>
    </div>

    <ModalsStatsModal v-model:open="statsOpen" />
    <ModalsCompendiumModal v-model:open="compendiumOpen" />
  </div>
</template>
