<script setup lang="ts">
import { computed, ref } from 'vue'
import DevAchievementsTab from '~/components/modals/dev/DevAchievementsTab.vue'
import DevGeneralControlsTab from '~/components/modals/dev/DevGeneralControlsTab.vue'
import DevItemAccessTab from '~/components/modals/dev/DevItemAccessTab.vue'
import DevPieceGeneratorTab from '~/components/modals/dev/DevPieceGeneratorTab.vue'
import DevTileEditorTab from '~/components/modals/dev/DevTileEditorTab.vue'
import DevVolatileEditorTab from '~/components/modals/dev/DevVolatileEditorTab.vue'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

type CheatTabId = 'general' | 'items' | 'achievements' | 'pieces' | 'volatiles' | 'tiles'

const open = defineModel<boolean>('open', { default: false })
const metaStore = useMetaStore()
const runStore = useRunStore()

const activeTab = ref<CheatTabId>('general')
const feedback = ref<{ ok: boolean; message: string } | null>(null)
let feedbackTimer: ReturnType<typeof setTimeout> | null = null

const phaseSummary = computed(() => {
  const run = runStore.run
  if (!run) return 'No active run (Title)'
  return `R${run.round}/${runStore.effectiveConfig.totalRounds} · ${run.phase} · HP ${run.combat?.playerHp ?? run.playerHp}/${run.combat?.playerMaxHp ?? run.playerMaxHp} · $${run.combat?.coins ?? run.coins}`
})

function onFeedback(payload: { ok: boolean; message: string }) {
  feedback.value = payload
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    feedback.value = null
  }, 3200)
}
</script>

<template>
  <UModal
    v-if="metaStore.devModeEnabled"
    v-model:open="open"
    :ui="{ content: 'sm:max-w-5xl' }"
  >
    <template #header>
      <div class="flex items-center justify-between w-full gap-3">
        <div class="flex items-center gap-2.5">
          <span class="rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-slate-950">
            DEV MODE
          </span>
          <span class="text-sm font-extrabold text-slate-100">Cheat Panel</span>
        </div>
        <div class="text-[11px] font-semibold text-slate-400 tabular-nums">
          {{ phaseSummary }}
        </div>
      </div>
    </template>

    <template #body>
      <div class="flex flex-col gap-3 h-[min(72vh,600px)] min-h-0">
        <!-- Tabs + Feedback Banner -->
        <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
          <div class="flex flex-wrap items-center gap-1.5">
            <UButton
              size="xs"
              :color="activeTab === 'general' ? 'warning' : 'neutral'"
              :variant="activeTab === 'general' ? 'solid' : 'soft'"
              icon="i-material-symbols-tune"
              @click="activeTab = 'general'"
            >
              General Controls
            </UButton>
            <UButton
              size="xs"
              :color="activeTab === 'items' ? 'warning' : 'neutral'"
              :variant="activeTab === 'items' ? 'solid' : 'soft'"
              icon="i-material-symbols-inventory-2"
              @click="activeTab = 'items'"
            >
              Dev Item Access
            </UButton>
            <UButton
              size="xs"
              :color="activeTab === 'achievements' ? 'warning' : 'neutral'"
              :variant="activeTab === 'achievements' ? 'solid' : 'soft'"
              icon="i-material-symbols-emoji-events"
              @click="activeTab = 'achievements'"
            >
              Achievements
            </UButton>
            <UButton
              size="xs"
              :color="activeTab === 'pieces' ? 'warning' : 'neutral'"
              :variant="activeTab === 'pieces' ? 'solid' : 'soft'"
              icon="i-material-symbols-build"
              @click="activeTab = 'pieces'"
            >
              Piece Generator
            </UButton>
            <UButton
              size="xs"
              :color="activeTab === 'volatiles' ? 'warning' : 'neutral'"
              :variant="activeTab === 'volatiles' ? 'solid' : 'soft'"
              icon="i-material-symbols-local-fire-department"
              @click="activeTab = 'volatiles'"
            >
              Volatile Editor
            </UButton>
            <UButton
              size="xs"
              :color="activeTab === 'tiles' ? 'warning' : 'neutral'"
              :variant="activeTab === 'tiles' ? 'solid' : 'soft'"
              icon="i-material-symbols-grid-view"
              @click="activeTab = 'tiles'"
            >
              Tile Editor
            </UButton>
          </div>

          <div
            v-if="feedback"
            class="rounded-lg border px-2.5 py-1 text-[11px] font-bold"
            :class="feedback.ok
              ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300'
              : 'border-rose-500/50 bg-rose-950/40 text-rose-300'"
          >
            {{ feedback.message }}
          </div>
        </div>

        <!-- Active Tab Content -->
        <div class="flex-1 min-h-0 overflow-y-auto pr-1">
          <DevGeneralControlsTab v-if="activeTab === 'general'" @feedback="onFeedback" />
          <DevItemAccessTab v-else-if="activeTab === 'items'" @feedback="onFeedback" />
          <DevAchievementsTab v-else-if="activeTab === 'achievements'" @feedback="onFeedback" />
          <DevPieceGeneratorTab v-else-if="activeTab === 'pieces'" @feedback="onFeedback" />
          <DevVolatileEditorTab v-else-if="activeTab === 'volatiles'" @feedback="onFeedback" />
          <DevTileEditorTab v-else @feedback="onFeedback" />
        </div>
      </div>
    </template>
  </UModal>
</template>
