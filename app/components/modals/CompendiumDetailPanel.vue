<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import type { AppIconKind } from '~/components/common/AppIcon.vue'
import type { AchievementDef } from '~/data/achievements'
import type { AchievementDisplayInfo } from '~/composables/useAchievementDisplay'
import { stripCharmPrefix } from '~/composables/useItemDisplay'
import { tailwindColorToCss } from '~/composables/usePolygonShape'
import { resolveKeywordTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import type { KeywordId } from '~/data/keywords'
import { getBossRuleDef } from '~/engine/factories'
import type { VisualToken } from '~/engine/types'

export interface CompendiumInspectedEntry {
  key: string
  title: string
  category: string
  description: string
  keywords?: readonly KeywordId[]
  unlocked: boolean
  visual: VisualToken
  iconKind: AppIconKind
  price?: number
  rarity?: string
  masteryTier?: number
}

export interface CompendiumHoveredAchievement {
  def: AchievementDef
  unlocked: boolean
  info: AchievementDisplayInfo
}

defineProps<{
  searchMode: boolean
  activeTabLabel: string
  activeTabSummary: string
}>()

const hoveredEntry = shallowRef<CompendiumInspectedEntry | null>(null)
const hoveredAchievement = shallowRef<CompendiumHoveredAchievement | null>(null)

let pendingRafId: number | null = null
let pendingState:
  | { kind: 'entry'; value: CompendiumInspectedEntry }
  | { kind: 'achievement'; value: CompendiumHoveredAchievement }
  | { kind: 'clear' }
  | null = null

function flushPending() {
  pendingRafId = null
  const next = pendingState
  pendingState = null
  if (!next) return
  if (next.kind === 'clear') {
    hoveredEntry.value = null
    hoveredAchievement.value = null
  } else if (next.kind === 'entry') {
    if (hoveredAchievement.value !== null) hoveredAchievement.value = null
    if (hoveredEntry.value?.key !== next.value.key || hoveredEntry.value?.unlocked !== next.value.unlocked) {
      hoveredEntry.value = next.value
    }
  } else {
    if (hoveredEntry.value !== null) hoveredEntry.value = null
    if (hoveredAchievement.value?.def.id !== next.value.def.id || hoveredAchievement.value?.unlocked !== next.value.unlocked) {
      hoveredAchievement.value = next.value
    }
  }
}

function scheduleFlush() {
  if (pendingRafId !== null) return
  pendingRafId = requestAnimationFrame(flushPending)
}

function setHoveredEntry(entry: CompendiumInspectedEntry) {
  pendingState = { kind: 'entry', value: entry }
  scheduleFlush()
}

function setHoveredAchievement(ach: CompendiumHoveredAchievement) {
  pendingState = { kind: 'achievement', value: ach }
  scheduleFlush()
}

function clearHover() {
  if (pendingRafId !== null) {
    cancelAnimationFrame(pendingRafId)
    pendingRafId = null
  }
  pendingState = null
  hoveredEntry.value = null
  hoveredAchievement.value = null
}

onBeforeUnmount(() => {
  if (pendingRafId !== null) {
    cancelAnimationFrame(pendingRafId)
    pendingRafId = null
  }
})

defineExpose({
  setHoveredEntry,
  setHoveredAchievement,
  clearHover
})

const referencedCards = computed<KeywordTooltipCard[]>(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked) return []
  return resolveKeywordTooltips(entry.keywords)
})

const hoveredBossDef = computed(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked || !entry.key.startsWith('bosses:')) return undefined
  return getBossRuleDef(entry.key.slice('bosses:'.length))
})

const hoveredUpgradeAccentColor = computed(() => {
  const entry = hoveredEntry.value
  if (!entry || !entry.unlocked) return undefined
  const isUpgrade =
    entry.key.startsWith('materials:')
    || entry.key.startsWith('engravings:')
    || entry.key.startsWith('volatiles:')
    || entry.key.startsWith('volatileVariants:')
    || entry.key.startsWith('tiles:')
  if (!isUpgrade) return undefined
  return tailwindColorToCss(entry.visual.iconColorClass, 'text', '') || undefined
})
</script>

<template>
  <aside class="w-64 shrink-0 h-full flex flex-col gap-2 overflow-y-auto [contain:layout_style]">
    <div
      v-if="hoveredAchievement"
      class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg flex flex-col gap-2"
    >
      <div class="flex items-center gap-2.5 min-h-[48px]">
        <CommonAchievementEmblem
          size="md"
          :visual="hoveredAchievement.info.visual"
          :locked="!hoveredAchievement.unlocked"
        />
        <div class="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
          <div class="font-bold text-sm text-slate-50 leading-tight truncate">
            {{ hoveredAchievement.info.title }}
          </div>
          <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider leading-tight">
            <span :class="hoveredAchievement.def.category === 'prestige' ? 'text-fuchsia-300' : 'text-sky-400'">
              {{ hoveredAchievement.info.categoryLabel }}
            </span>
            <span class="text-slate-600">·</span>
            <span :class="hoveredAchievement.unlocked ? 'text-emerald-400' : 'text-slate-400'">
              {{ hoveredAchievement.unlocked ? 'Unlocked' : 'Locked' }}
            </span>
          </div>
        </div>
      </div>
      <div class="pt-2 border-t border-slate-800/80 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
        <div>{{ hoveredAchievement.info.description }}</div>
        <div
          v-if="hoveredAchievement.info.unlockedReward"
          class="mt-1.5 text-[11px] font-semibold text-emerald-300"
        >
          Unlocked: {{ hoveredAchievement.info.unlockedReward.name }} ({{ hoveredAchievement.info.unlockedReward.kind }})
        </div>
      </div>
      <div
        v-if="hoveredAchievement.info.progress"
        class="pt-1 flex flex-col gap-1"
      >
        <div class="flex items-center justify-between text-[10px] font-bold tabular-nums text-slate-400">
          <span>Progress</span>
          <span class="text-sky-300">
            {{ hoveredAchievement.info.progress.current }} / {{ hoveredAchievement.info.progress.target }}
          </span>
        </div>
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            class="h-full rounded-full bg-sky-400 transition-all duration-300"
            :style="{ width: `${Math.min(100, (hoveredAchievement.info.progress.current / Math.max(1, hoveredAchievement.info.progress.target)) * 100)}%` }"
          />
        </div>
      </div>
    </div>
    <div v-else-if="hoveredBossDef" class="flex flex-col gap-2">
      <CombatBossInfoCard :boss-def="hoveredBossDef" variant="docked" />
      <div
        v-for="card in referencedCards"
        :key="card.key"
        class="rounded-xl border border-slate-700/80 bg-slate-950/90 p-2.5 shadow-lg"
      >
        <div class="flex items-center gap-2">
          <CommonFormationMiniGrid
            v-if="card.formationId"
            :formation-id="card.formationId"
            size="sm"
          />
          <div class="min-w-0 flex-1">
            <div
              class="flex items-center gap-1.5 text-[11px] font-extrabold leading-tight"
              :class="card.headerClass"
            >
              <span>{{ card.title }}</span>
              <span class="rounded bg-slate-800/90 px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-slate-300">
                {{ card.tag }}
              </span>
            </div>
            <div class="mt-0.5 text-[11px] leading-snug">
              <CommonSemanticText :text="card.description" :chance-context="null" :highlight-keywords="false" />
            </div>
          </div>
        </div>
      </div>
    </div>
    <CommonUpgradeDetailCard
      v-else-if="hoveredEntry"
      :title="hoveredEntry.title"
      :category="stripCharmPrefix(hoveredEntry.category)"
      :description="hoveredEntry.description"
      :rarity="hoveredEntry.unlocked ? hoveredEntry.rarity : undefined"
      :price="hoveredEntry.unlocked && hoveredEntry.price !== undefined && hoveredEntry.iconKind !== 'tile' ? hoveredEntry.price : undefined"
      :icon-visual="hoveredEntry.visual"
      :icon-kind="hoveredEntry.iconKind"
      :card-kind="hoveredEntry.unlocked ? hoveredEntry.iconKind : undefined"
      :accent-border-color="hoveredUpgradeAccentColor"
      :mastery-tier="hoveredEntry.masteryTier"
      :chance-context="null"
      :referenced-cards="referencedCards"
    />
    <div v-else class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg flex flex-col items-start justify-start text-left gap-2">
      <div class="text-[11px] font-black uppercase tracking-wider text-sky-400">
        {{ searchMode ? 'Search All Entries' : activeTabLabel }}
      </div>
      <p class="text-xs leading-relaxed text-slate-300">
        {{ searchMode ? 'Filter across all Pieces, Tiles, Beacons, Charms, Tricks, and Bosses by name, tag, or keyword.' : activeTabSummary }}
      </p>
      <span class="mt-2 text-[10px] text-slate-500">
        Hover an entry to inspect details.
      </span>
    </div>
  </aside>
</template>
