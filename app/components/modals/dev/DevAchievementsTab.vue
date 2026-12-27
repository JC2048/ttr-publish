<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  getAchievementEmblemVisual,
  getAchievementUnlockedReward
} from '~/composables/useAchievementDisplay'
import {
  ACHIEVEMENTS,
  MYTHIC_PRESTIGE_REQUIREMENT,
  type AchievementDef
} from '~/data/achievements'
import { useMetaStore } from '~/stores/useMetaStore'

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }]
}>()

const metaStore = useMetaStore()
const searchQuery = ref('')
const hoveredAchievement = ref<AchievementDef | null>(null)

const normalizedQuery = computed(() => searchQuery.value.trim().toLowerCase())

function matchesQuery(def: AchievementDef): boolean {
  const q = normalizedQuery.value
  if (!q) return true
  return (
    def.name.toLowerCase().includes(q)
    || def.description.toLowerCase().includes(q)
    || def.id.toLowerCase().includes(q)
    || (def.hiddenDescription?.toLowerCase().includes(q) ?? false)
  )
}

const unlockAchievements = computed(() =>
  ACHIEVEMENTS.filter(a => a.category !== 'prestige' && matchesQuery(a))
)
const prestigeAchievements = computed(() =>
  ACHIEVEMENTS.filter(a => a.category === 'prestige' && matchesQuery(a))
)

const totalUnlocks = computed(() => ACHIEVEMENTS.filter(a => a.category !== 'prestige'))
const totalPrestige = computed(() => ACHIEVEMENTS.filter(a => a.category === 'prestige'))
const savedUnlockCount = computed(() =>
  totalUnlocks.value.filter(a => metaStore.isAchievementUnlocked(a.id)).length
)
const savedPrestigeCount = computed(() =>
  totalPrestige.value.filter(a => metaStore.isAchievementUnlocked(a.id)).length
)

function isSavedUnlocked(id: string): boolean {
  return metaStore.isAchievementUnlocked(id)
}

function toggleAchievement(def: AchievementDef) {
  if (isSavedUnlocked(def.id)) {
    metaStore.lockAchievement(def.id)
    emit('feedback', { ok: true, message: `Locked achievement: ${def.name}` })
  } else {
    metaStore.unlockAchievement(def.id)
    emit('feedback', { ok: true, message: `Unlocked achievement: ${def.name}` })
  }
}

const hoveredVisual = computed(() => {
  if (!hoveredAchievement.value) return null
  return getAchievementEmblemVisual(hoveredAchievement.value, true)
})

const hoveredReward = computed(() => {
  if (!hoveredAchievement.value) return undefined
  return getAchievementUnlockedReward(hoveredAchievement.value)
})

const hoveredStatProgress = computed(() => {
  const def = hoveredAchievement.value
  if (!def?.statKey || typeof def.target !== 'number') return null
  const current = metaStore.meta.achievementStats[def.statKey] ?? 0
  return { current, target: def.target }
})
</script>

<template>
  <div class="flex flex-col gap-3 h-full min-h-0">
    <!-- Top Bar -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
      <div class="flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span class="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 tabular-nums">
          Unlocks: {{ savedUnlockCount }} / {{ totalUnlocks.length }}
        </span>
        <span class="rounded border border-fuchsia-500/40 bg-fuchsia-950/40 px-2 py-0.5 text-fuchsia-200 tabular-nums">
          Prestige: {{ savedPrestigeCount }} / {{ totalPrestige.length }}
        </span>
        <span
          class="rounded border px-2 py-0.5 tabular-nums"
          :class="metaStore.areMythicsUnlocked
            ? 'border-amber-400/50 bg-amber-950/40 text-amber-200'
            : 'border-slate-700 bg-slate-900 text-slate-400'"
        >
          Mythics: {{ metaStore.areMythicsUnlocked ? 'Unlocked' : `${metaStore.prestigeUnlockedCount} / ${MYTHIC_PRESTIGE_REQUIREMENT}` }}
        </span>
      </div>

      <div class="flex items-center gap-2">
        <UButton
          size="xs"
          :color="metaStore.testing.unlockAllAchievementsForPlaytest ? 'warning' : 'neutral'"
          variant="soft"
          @click="metaStore.setUnlockAllAchievementsForPlaytest(!metaStore.testing.unlockAllAchievementsForPlaytest)"
        >
          Dev Unlock All: {{ metaStore.testing.unlockAllAchievementsForPlaytest ? 'ON' : 'OFF' }}
        </UButton>
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Filter achievements..."
          class="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500"
        >
      </div>
    </div>

    <div
      v-if="metaStore.testing.unlockAllAchievementsForPlaytest"
      class="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-1.5 text-[11px] text-amber-200"
    >
      <strong>Dev Unlock All</strong> is ON — all achievements, Charms, Beacons, and Mythics act unlocked during playtest. Clicking below still updates your saved unlock list.
    </div>

    <!-- 2-Column Grid + Inspector -->
    <div class="flex-1 min-h-0 grid grid-cols-[1fr_290px] gap-3">
      <!-- Left: Scrollable Achievement Emblems -->
      <div class="overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-4">
        <section v-if="unlockAchievements.length > 0">
          <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Unlocks ({{ unlockAchievements.filter(a => isSavedUnlocked(a.id)).length }} / {{ unlockAchievements.length }})
          </h3>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="ach in unlockAchievements"
              :key="ach.id"
              type="button"
              class="h-12 w-12 shrink-0 rounded-lg p-0.5 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              :title="`${isSavedUnlocked(ach.id) ? 'Lock' : 'Unlock'} ${ach.name}`"
              @mouseenter="hoveredAchievement = ach"
              @click="toggleAchievement(ach)"
            >
              <CommonAchievementEmblem
                size="sm"
                hover-scale
                :locked="!isSavedUnlocked(ach.id)"
                :visual="getAchievementEmblemVisual(ach, isSavedUnlocked(ach.id))"
              />
            </button>
          </div>
        </section>

        <section v-if="prestigeAchievements.length > 0">
          <h3 class="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300/90 mb-2">
            Prestige ({{ prestigeAchievements.filter(a => isSavedUnlocked(a.id)).length }} / {{ prestigeAchievements.length }})
          </h3>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="ach in prestigeAchievements"
              :key="ach.id"
              type="button"
              class="h-12 w-12 shrink-0 rounded-lg p-0.5 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              :title="`${isSavedUnlocked(ach.id) ? 'Lock' : 'Unlock'} ${ach.name}`"
              @mouseenter="hoveredAchievement = ach"
              @click="toggleAchievement(ach)"
            >
              <CommonAchievementEmblem
                size="sm"
                hover-scale
                :locked="!isSavedUnlocked(ach.id)"
                :visual="getAchievementEmblemVisual(ach, isSavedUnlocked(ach.id))"
              />
            </button>
          </div>
        </section>

        <div
          v-if="unlockAchievements.length === 0 && prestigeAchievements.length === 0"
          class="py-8 text-center text-xs text-slate-500 italic"
        >
          No achievements match "{{ searchQuery }}".
        </div>
      </div>

      <!-- Right: Inspector (always reveals real icon/name/condition in Dev Mode) -->
      <div class="overflow-y-auto">
        <div
          v-if="hoveredAchievement && hoveredVisual"
          class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg flex flex-col gap-2"
        >
          <div class="flex items-center gap-2.5 min-h-[48px]">
            <CommonAchievementEmblem
              size="md"
              :visual="hoveredVisual"
              :locked="!isSavedUnlocked(hoveredAchievement.id)"
            />
            <div class="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
              <div class="font-bold text-sm text-slate-50 leading-tight truncate">
                {{ hoveredAchievement.name }}
              </div>
              <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider leading-tight">
                <span :class="hoveredAchievement.category === 'prestige' ? 'text-fuchsia-300' : 'text-sky-400'">
                  {{ hoveredAchievement.category === 'prestige' ? 'Prestige' : 'Unlock' }}
                </span>
                <span class="text-slate-600">·</span>
                <span :class="isSavedUnlocked(hoveredAchievement.id) ? 'text-emerald-400' : 'text-slate-400'">
                  {{ isSavedUnlocked(hoveredAchievement.id) ? 'Unlocked' : 'Locked' }}
                </span>
              </div>
            </div>
          </div>

          <div class="pt-2 border-t border-slate-800/80 text-xs leading-relaxed text-slate-200 flex flex-col gap-1.5">
            <div>{{ hoveredAchievement.description }}</div>
            <div v-if="hoveredReward" class="text-[11px] font-semibold text-emerald-300">
              Unlocks: {{ hoveredReward.name }} ({{ hoveredReward.kind }})
            </div>
            <div v-if="hoveredAchievement.hiddenDescription" class="text-[11px] text-purple-300/85">
              <span class="font-semibold">Hidden hint:</span> {{ hoveredAchievement.hiddenDescription }}
            </div>
            <div v-if="hoveredStatProgress" class="text-[11px] font-bold text-sky-300 tabular-nums">
              Stat: {{ hoveredStatProgress.current }} / {{ hoveredStatProgress.target }}
            </div>
            <div class="text-[10px] text-slate-500 font-mono">
              id: {{ hoveredAchievement.id }}
            </div>
          </div>

          <UButton
            size="xs"
            class="mt-1 justify-center font-bold"
            :color="isSavedUnlocked(hoveredAchievement.id) ? 'error' : 'success'"
            variant="soft"
            @click="toggleAchievement(hoveredAchievement)"
          >
            {{ isSavedUnlocked(hoveredAchievement.id) ? 'Lock Achievement' : 'Unlock Achievement' }}
          </UButton>
        </div>

        <div
          v-else
          class="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 flex flex-col items-center justify-center text-center text-xs text-slate-400 gap-1"
        >
          <UIcon name="i-material-symbols-emoji-events" class="text-2xl text-amber-400/70" />
          <div class="font-bold text-slate-200">Click any emblem to toggle</div>
          <div class="text-[11px]">Inspects full details including hidden Prestige hints.</div>
        </div>
      </div>
    </div>
  </div>
</template>
