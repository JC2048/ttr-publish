<script setup lang="ts">
import { computed, ref } from 'vue'
import { getDifficultyTierDef } from '~/data/difficultyTiers'
import { getEnemyMaxHpForRun } from '~/engine/combatResolver'
import { formatHp } from '~/engine/config'
import { getBossRuleDef } from '~/engine/factories'
import { ensureBossScheduleForRound, getNextBossRoundFrom } from '~/engine/stateMachine'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const open = defineModel<boolean>('open', { default: false })
const runStore = useRunStore()
const metaStore = useMetaStore()
const compendiumOpen = ref(false)

const currentTierDef = computed(() => getDifficultyTierDef(runStore.run?.difficultyTier ?? 0))

const upcomingBosses = computed(() => {
  const run = runStore.run
  if (!run) return []
  const config = runStore.effectiveConfig
  const list: { round: number; name: string; bossClass: string; hp: string; description: string; icon: string; color: string }[] = []
  let r = getNextBossRoundFrom(run.round, config)
  for (let i = 0; i < 3; i++) {
    if (r > config.totalRounds && !run.isEndless) break
    ensureBossScheduleForRound(run, r)
    const def = getBossRuleDef(run.bossSchedule[r])
    if (def) {
      list.push({
        round: r,
        name: def.name,
        bossClass: def.bossClass === 'major' ? 'Major' : 'Minor',
        hp: formatHp(getEnemyMaxHpForRun(r, run.difficultyTier)),
        description: def.description,
        icon: def.visual.icon,
        color: def.visual.iconColorClass
      })
    }
    r += config.bossCadence
  }
  return list
})
</script>

<template>
  <UModal v-model:open="open" title="Run Info">
    <template #body>
      <div class="flex flex-col gap-4">
        <div class="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
          <div>
            <span class="text-slate-400">Round</span>
            <span class="ml-2 font-extrabold text-slate-50">
              {{ runStore.run?.round ?? 1 }} / {{ runStore.run?.isEndless ? '∞' : runStore.effectiveConfig.totalRounds }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              icon="i-material-symbols-menu-book"
              @click="compendiumOpen = true"
            >
              Compendium
            </UButton>
            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              :icon="metaStore.meta.muted ? 'i-material-symbols-volume-off' : 'i-material-symbols-volume-up'"
              @click="metaStore.toggleMute()"
            >
              {{ metaStore.meta.muted ? 'Muted' : 'SFX On' }}
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="soft"
              icon="i-material-symbols-home"
              @click="open = false; runStore.returnToTitle()"
            >
              Title
            </UButton>
          </div>
        </div>

        <!-- Active Difficulty Tier -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Difficulty Tier
          </div>
          <div class="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
            <div class="flex items-center gap-2 text-xs">
              <span class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-black text-sky-300">
                {{ currentTierDef.label }}
              </span>
              <span class="font-bold text-slate-100">{{ currentTierDef.name }}</span>
            </div>
            <div class="mt-1 text-[11px] leading-snug">
              <CommonSemanticText :text="currentTierDef.description" />
            </div>
          </div>
        </div>

        <!-- Upcoming Bosses -->
        <div>
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Upcoming Bosses
          </div>
          <div class="space-y-2">
            <div
              v-for="b in upcomingBosses"
              :key="b.round"
              class="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 flex items-start gap-2.5"
            >
              <UIcon :name="b.icon" class="text-xl mt-0.5 shrink-0" :class="b.color" />
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="font-bold text-slate-100">
                    R{{ b.round }} · <span class="font-bold text-red-400">{{ b.name }}</span>
                    <span class="ml-1 text-[9px] uppercase text-amber-400/90">{{ b.bossClass }}</span>
                  </span>
                  <span class="font-extrabold text-red-400">{{ b.hp }} HP</span>
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  <CommonSemanticText :text="b.description" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>
  <ModalsCompendiumModal v-model:open="compendiumOpen" />
</template>
