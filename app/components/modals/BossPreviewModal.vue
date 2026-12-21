<script setup lang="ts">
import { computed } from 'vue'
import { getEnemyMaxHpForRun } from '~/engine/combatResolver'
import { formatHp } from '~/engine/config'
import { getBossRuleDef } from '~/engine/factories'
import { useRunStore } from '~/stores/useRunStore'

const open = defineModel<boolean>('open', { default: false })
const runStore = useRunStore()

const bossRound = computed(() => runStore.upcomingBoss?.round ?? runStore.effectiveConfig.bossCadence)
const bossDef = computed(() => getBossRuleDef(runStore.upcomingBoss?.ruleId))
const bossHp = computed(() =>
  runStore.run
    ? formatHp(getEnemyMaxHpForRun(bossRound.value, runStore.run.difficultyTier))
    : '250'
)
</script>

<template>
  <UModal v-model:open="open" title="Upcoming Boss Preview">
    <template #body>
      <div v-if="bossDef" class="flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <div
            class="h-14 w-14 rounded-xl border-2 flex items-center justify-center"
            :class="[bossDef.visual.bgClass, bossDef.visual.borderClass]"
          >
            <UIcon :name="bossDef.visual.icon" class="text-3xl" :class="bossDef.visual.iconColorClass" />
          </div>
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-red-400">
              Round {{ bossRound }} · {{ bossDef.bossClass === 'major' ? 'Major' : 'Minor' }} Boss
            </div>
            <div class="text-xl font-black text-slate-50">{{ bossDef.name }}</div>
            <div class="text-xs font-bold text-sky-400">{{ bossHp }} HP</div>
          </div>
        </div>
        <p class="text-sm text-slate-300 leading-relaxed">
          <CommonSemanticText :text="bossDef.description" />
        </p>
      </div>
      <div v-else class="text-sm text-slate-400">No boss scheduled.</div>
    </template>
  </UModal>
</template>
