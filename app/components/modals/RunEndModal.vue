<script setup lang="ts">
import { computed } from 'vue'
import { getDifficultyTierDef } from '~/data/difficultyTiers'
import { formatHp } from '~/engine/config'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const isVictory = computed(() => runStore.run?.phase === 'RUN_VICTORY')
const tierDef = computed(() => getDifficultyTierDef(runStore.run?.difficultyTier ?? 0))
</script>

<template>
  <div class="h-full w-full flex items-center justify-center bg-slate-950/95 px-6">
    <div
      class="w-[460px] rounded-2xl border p-8 flex flex-col items-center text-center gap-5 shadow-2xl"
      :class="isVictory ? 'border-amber-400/70 bg-slate-900' : 'border-rose-500/60 bg-slate-900'"
    >
      <UIcon
        :name="isVictory ? 'i-material-symbols-emoji-events' : 'i-material-symbols-skull'"
        class="text-6xl"
        :class="isVictory ? 'text-amber-400' : 'text-rose-500'"
      />
      <div>
        <h2 class="text-3xl font-black text-slate-50">
          {{ isVictory ? 'RUN VICTORY' : 'RUN DEFEAT' }}
        </h2>
        <p class="text-sm text-slate-400 mt-1">
          {{ isVictory
            ? `Cleared Round 12 on ${tierDef.label} · ${tierDef.name}!`
            : `Fallen on Round ${runStore.run?.round ?? 1} (${tierDef.label} · ${tierDef.name}).` }}
        </p>
      </div>

      <div class="w-full grid grid-cols-2 gap-3 text-xs">
        <div class="rounded-lg bg-slate-950 border border-slate-800 p-3">
          <div class="text-slate-400">Round Reached</div>
          <div class="text-lg font-extrabold text-slate-100">
            {{ runStore.run?.round ?? 1 }} / {{ runStore.run?.isEndless ? '∞' : runStore.effectiveConfig.totalRounds }}
          </div>
        </div>
        <div class="rounded-lg bg-slate-950 border border-slate-800 p-3">
          <div class="text-slate-400">Best Single Hit</div>
          <div class="text-lg font-extrabold text-sky-400">{{ formatHp(runStore.run?.bestSingleHit ?? 0) }}</div>
        </div>
        <div class="rounded-lg bg-slate-950 border border-slate-800 p-3">
          <div class="text-slate-400">Total Damage</div>
          <div class="text-lg font-extrabold text-rose-400">{{ formatHp(runStore.run?.totalDamageDealt ?? 0) }}</div>
        </div>
        <div class="rounded-lg bg-slate-950 border border-slate-800 p-3">
          <div class="text-slate-400">Lines Scored</div>
          <div class="text-lg font-extrabold text-emerald-400">{{ runStore.run?.totalLinesScored ?? 0 }}</div>
        </div>
      </div>

      <div class="flex items-center gap-3 w-full">
        <UButton
          v-if="isVictory"
          color="warning"
          size="lg"
          class="flex-1 justify-center ttr-bloom-btn ttr-bloom-warning"
          @click="runStore.continueEndless()"
        >
          Continue Endless (R25+)
        </UButton>
        <UButton
          color="primary"
          size="lg"
          class="flex-1 justify-center ttr-bloom-btn ttr-bloom-primary"
          @click="runStore.startNewRun()"
        >
          New Run
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          size="lg"
          class="ttr-bloom-btn ttr-bloom-neutral"
          @click="runStore.returnToTitle()"
        >
          Title
        </UButton>
      </div>
    </div>
  </div>
</template>
