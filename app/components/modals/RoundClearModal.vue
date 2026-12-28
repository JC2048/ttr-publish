<script setup lang="ts">
import { computed } from 'vue'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const summary = computed(() => runStore.run?.lastRoundClear ?? null)
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm">
    <div class="w-96 rounded-2xl border border-emerald-500/50 bg-slate-900 p-6 shadow-2xl flex flex-col gap-4">
      <div class="text-center">
        <div class="text-xs font-bold uppercase tracking-wider text-emerald-400">
          {{ summary?.isBossRound ? 'Boss Defeated!' : 'Victory!' }}
        </div>
        <h2 class="text-2xl font-black text-slate-50 mt-0.5">
          Round {{ summary?.round ?? runStore.run?.round }} Cleared
        </h2>
        <div
          v-if="summary?.isBossRound"
          class="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300"
        >
          <UIcon name="i-material-symbols-save" class="text-xs" />
          <span>Progress auto-saved</span>
        </div>
      </div>

      <div v-if="summary" class="space-y-2 rounded-xl bg-slate-950/80 border border-slate-800 p-4 text-sm">
        <div v-if="summary.rentalUpkeep > 0" class="flex justify-between">
          <span class="text-rose-300">Rental Charm Upkeep</span>
          <span class="font-bold text-rose-400">-${{ summary.rentalUpkeep }}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Base Clear Reward</span>
          <span class="font-bold text-amber-400">+${{ summary.baseReward }}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Interest ($1 per $5, max {{ runStore.effectiveConfig.economy.interestEnabled ? '$5' : '$0' }})</span>
          <span class="font-bold text-amber-400">+${{ summary.interestReward }}</span>
        </div>
        <div v-if="summary.sessionBonusReward > 0" class="flex justify-between">
          <span class="text-slate-400">Speed Bonus (Scoring Sessions)</span>
          <span class="font-bold text-amber-400">+${{ summary.sessionBonusReward }}</span>
        </div>
        <div v-if="(summary.noDamageBonus ?? 0) > 0" class="flex justify-between">
          <span class="text-emerald-300">No-Damage Bonus</span>
          <span class="font-bold text-amber-400">+${{ summary.noDamageBonus }}</span>
        </div>
        <div v-if="summary.bonusReward > 0" class="flex justify-between">
          <span class="text-slate-400">Boss Bonus</span>
          <span class="font-bold text-amber-400">+${{ summary.bonusReward }}</span>
        </div>
        <div v-if="(summary.gildedChiselReward ?? 0) > 0" class="flex justify-between">
          <span class="text-slate-400">Gilded Chisel</span>
          <span class="font-bold text-amber-400">+${{ summary.gildedChiselReward }}</span>
        </div>
        <div class="border-t border-slate-800 pt-2 flex justify-between text-base">
          <span class="font-bold text-slate-100">Total Earned</span>
          <span class="font-extrabold text-amber-400">+${{ summary.totalReward }}</span>
        </div>
      </div>

      <UButton
        size="lg"
        color="primary"
        block
        trailing-icon="i-material-symbols-storefront"
        class="ttr-bloom-btn ttr-bloom-primary"
        @click="runStore.proceedFromRoundClear()"
      >
        {{ (runStore.run?.round ?? 1) >= runStore.effectiveConfig.totalRounds && !runStore.run?.isEndless ? 'Claim Victory' : 'Enter Shop' }}
      </UButton>
    </div>
  </div>
</template>
