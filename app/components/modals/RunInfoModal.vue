<script setup lang="ts">
import { computed, ref } from 'vue'
import { getDifficultyTierDef } from '~/data/difficultyTiers'
import { FORMATIONS, ensureRunFormations, getFormationPreviewFrames, getFormationStats, getVisibleFormations } from '~/data/formations'
import { getEnemyMaxHpForRun } from '~/engine/combatResolver'
import { formatHp } from '~/engine/config'
import { getBossRuleDef } from '~/engine/factories'
import { ensureBossScheduleForRound, getNextBossRoundFrom } from '~/engine/stateMachine'
import { formatScoreNumber } from '~/engine/types'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const open = defineModel<boolean>('open', { default: false })
const runStore = useRunStore()
const metaStore = useMetaStore()
const compendiumOpen = ref(false)
const activeTab = ref<'overview' | 'formations'>('overview')

const formationRows = computed(() => {
  const run = runStore.run
  if (!run) return []
  const progMap = ensureRunFormations(run)
  return getVisibleFormations(run).map((id) => {
    const def = FORMATIONS[id]
    const prog = progMap[id] ?? { level: 1, playCount: 0 }
    const stats = getFormationStats(id, prog.level)
    return { id, def, level: prog.level, playCount: prog.playCount, base: stats.base, mult: stats.mult }
  })
})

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

        <!-- Tab Switcher -->
        <div class="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-1">
          <button
            type="button"
            class="flex-1 rounded-md px-3 py-1 text-xs font-bold transition-colors cursor-pointer"
            :class="activeTab === 'overview' ? 'bg-slate-800 text-slate-50' : 'text-slate-400 hover:text-slate-200'"
            @click="activeTab = 'overview'"
          >
            Overview
          </button>
          <button
            type="button"
            class="flex-1 rounded-md px-3 py-1 text-xs font-bold transition-colors cursor-pointer"
            :class="activeTab === 'formations' ? 'bg-indigo-600/80 text-white' : 'text-slate-400 hover:text-slate-200'"
            @click="activeTab = 'formations'"
          >
            Formations ({{ formationRows.length }})
          </button>
        </div>

        <!-- Tab Panels (Overview defines the fixed modal height; Formations overlays and scrolls) -->
        <div class="relative">
          <!-- Overview Tab -->
          <div
            class="flex flex-col gap-4"
            :class="activeTab === 'overview' ? '' : 'invisible pointer-events-none'"
            :aria-hidden="activeTab !== 'overview'"
          >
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

          <!-- Formations Tab -->
          <div
            v-if="activeTab === 'formations'"
            class="absolute inset-0 overflow-y-auto pr-1 space-y-1.5"
          >
            <UTooltip
              v-for="row in formationRows"
              :key="row.id"
              :delay-duration="60"
              :disable-hoverable-content="true"
              :content="{ side: 'right', align: 'center', sideOffset: 10, collisionPadding: 12 }"
              :ui="{ content: 'h-auto max-w-none p-0 bg-transparent ring-0 shadow-none z-[100] pointer-events-none' }"
            >
              <div
                class="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 flex items-center justify-between gap-3 transition-colors cursor-default hover:border-indigo-400/75 hover:bg-indigo-950/35"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <UIcon :name="row.def.icon" class="text-lg text-indigo-300 shrink-0" />
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 text-xs">
                      <span class="font-bold text-slate-100">{{ row.def.name }}</span>
                      <span class="rounded bg-indigo-500/20 border border-indigo-400/40 px-1.5 py-0 text-[10px] font-black text-indigo-200 tabular-nums">
                        Lv {{ row.level }}
                      </span>
                    </div>
                    <div class="text-[10px] text-slate-400 tabular-nums">
                      {{ row.playCount }} play{{ row.playCount === 1 ? '' : 's' }}
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 text-xs font-extrabold tabular-nums shrink-0">
                  <span class="text-sky-400">+{{ formatScoreNumber(row.base) }} Base</span>
                  <span class="text-slate-600">/</span>
                  <span class="text-rose-400">+{{ formatScoreNumber(row.mult) }} Mult</span>
                </div>
              </div>

              <template #content>
                <div class="w-64 rounded-xl border border-indigo-400/55 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md flex items-center gap-3">
                  <LineCyclePreview :frames="getFormationPreviewFrames(row.id, runStore.run)" size="md" class="shrink-0" />
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-indigo-200">{{ row.def.name }}</div>
                    <div class="text-[11px] text-slate-300 mt-0.5 leading-snug">
                      {{ row.def.description }}
                    </div>
                  </div>
                </div>
              </template>
            </UTooltip>
          </div>
        </div>
      </div>
    </template>
  </UModal>
  <ModalsCompendiumModal v-model:open="compendiumOpen" />
</template>
