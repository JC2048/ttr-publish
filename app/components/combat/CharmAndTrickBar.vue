<script setup lang="ts">
import { computed } from 'vue'
import { getCharmDynamicValueSuffix, isCharmGlowing } from '~/composables/useCharmLiveInfo'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { getItemGrowthBadges } from '~/composables/useGrowthBadges'
import { stripCharmPrefix } from '~/composables/useItemDisplay'
import { POLYGON_POINTS } from '~/composables/usePolygonShape'
import { canSellCharm, getSellValueForCharm } from '~/engine/effects'
import { getCharmDef } from '~/engine/factories'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'
import { formatCharmCategory, type OwnedItemState, type VisualToken } from '~/engine/types'

withDefaults(defineProps<{
  showSell?: boolean
}>(), {
  showSell: false
})

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()

const charms = computed<OwnedItemState[]>(() => runStore.run?.combat?.charms ?? runStore.run?.charms ?? [])
const lockedUids = computed<string[]>(() => runStore.run?.combat?.lockedCharmUids ?? [])

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-help',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-500',
  iconColorClass: 'text-slate-300'
}

function getCharmMeta(item: OwnedItemState) {
  const def = getCharmDef(item.defId)
  const baseDesc = def?.description ?? ''
  const liveSuffix = getCharmDynamicValueSuffix(
    item,
    runStore.run,
    runStore.run?.combat ?? null,
    runStore.effectiveConfig
  )
  return {
    name: def?.name ?? item.defId,
    category: def ? stripCharmPrefix(formatCharmCategory(def)) : 'Charm',
    rarity: def?.rarity,
    description: liveSuffix ? `${baseDesc}\n${liveSuffix}` : baseDesc,
    visual: def?.visual ?? fallbackVisual,
    liveValue: def?.getLiveBadge?.(item),
    growthBadges: getItemGrowthBadges(item),
    sellValue: getSellValueForCharm(item, runStore.effectiveConfig)
  }
}

function charmIsGlowing(idx: number): boolean {
  return isCharmGlowing(idx, runStore.run?.combat ?? null, runStore.run ?? null)
}

function charmPopSeq(idx: number): number {
  const t = playbackStore.activePopTarget
  if (t && t.kind === 'charm' && t.charmIndex === idx) return t.seq
  return 0
}

function charmPopups(idx: number) {
  return playbackStore.floatingPopups.filter(p => p.charmIndex === idx && p.cell === 'global')
}

function onCharmClick(item: OwnedItemState) {
  if (playbackStore.isPlaying) return
  if (item.locked || lockedUids.value.includes(item.uid) || !canSellCharm(item)) return
  interaction.selectCharm(item.uid)
}

function onCharmDragStart(index: number, item: OwnedItemState) {
  interaction.draggingCharmIndex.value = index
  if (canSellCharm(item)) {
    interaction.draggingCharmUid.value = item.uid
    interaction.draggingCharmPayout.value = getSellValueForCharm(item, runStore.effectiveConfig)
  } else {
    interaction.draggingCharmUid.value = null
    interaction.draggingCharmPayout.value = 0
  }
}

function onCharmDragEnd() {
  interaction.draggingCharmIndex.value = null
  interaction.draggingCharmUid.value = null
  interaction.draggingCharmPayout.value = 0
  interaction.setHoveredSellZone(null)
}

function onCharmDrop(targetIndex: number) {
  const from = interaction.draggingCharmIndex.value
  onCharmDragEnd()
  if (from !== null && from !== targetIndex) {
    runStore.reorderCharms(from, targetIndex)
  }
}

const activeSellCharm = computed<OwnedItemState | null>(() => {
  const uid = interaction.draggingCharmUid.value ?? interaction.selectedCharmUid.value
  if (!uid) return null
  const found = charms.value.find(c => c.uid === uid) ?? null
  if (!found || found.locked || lockedUids.value.includes(found.uid) || !canSellCharm(found)) return null
  return found
})

const activeSellPayout = computed(() =>
  activeSellCharm.value ? getSellValueForCharm(activeSellCharm.value, runStore.effectiveConfig) : 0
)

function sellActiveCharm() {
  const target = activeSellCharm.value
  onCharmDragEnd()
  interaction.selectedCharmUid.value = null
  if (target) {
    void runStore.shopSell('charm', target.uid)
  }
}
</script>

<template>
  <div class="relative shrink-0 flex items-center justify-center gap-3 px-4 py-1.5">
    <div class="flex flex-col items-end text-[10px] font-bold uppercase tracking-wider text-slate-400">
      <span>Charms</span>
      <span class="text-slate-100 text-xs">{{ charms.length }} / {{ runStore.effectiveConfig.charmCap }}</span>
    </div>

    <div class="flex items-center gap-2.5">
      <div
        v-for="(item, idx) in charms"
        :key="item.uid"
        :data-charm-uid="item.uid"
        class="relative flex flex-col items-center"
        @click="onCharmClick(item)"
        @dragstart="onCharmDragStart(idx, item)"
        @dragend="onCharmDragEnd"
        @dragover.prevent
        @drop.prevent="onCharmDrop(idx)"
      >
        <div
          v-if="charmIsGlowing(idx)"
          class="pointer-events-none absolute left-1/2 top-1/2 z-0 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full blur-md opacity-90 animate-pulse"
          :class="getCharmMeta(item).visual.bgClass"
          aria-hidden="true"
        />
        <CommonAppIcon
          kind="charm"
          class="relative z-10"
          :class="charmIsGlowing(idx) ? 'charm-active-hop ring-2 ring-amber-300/90 shadow-[0_0_16px_rgba(251,191,36,0.8)] rounded-xl' : ''"
          :visual="getCharmMeta(item).visual"
          :name="getCharmMeta(item).name"
          :category="getCharmMeta(item).category"
          :rarity="getCharmMeta(item).rarity"
          :description="getCharmMeta(item).description"
          :live-value="getCharmMeta(item).liveValue"
          :growth-badges="getCharmMeta(item).growthBadges"
          :active-glow="charmIsGlowing(idx)"
          :locked="item.locked || lockedUids.includes(item.uid)"
          :selected="interaction.selectedCharmUid.value === item.uid"
          :item-tag="item.charmTag"
          :draggable="true"
          :pop-seq="charmPopSeq(idx)"
          size="sm"
        >
          <template #overlay>
            <span
              v-if="item.defId === 'solar_dial' && getCharmMeta(item).liveValue"
              class="pointer-events-none absolute -bottom-1 -right-1 z-20 rounded bg-slate-950/95 border border-slate-600 px-1 py-0 text-[9px] font-black leading-tight text-slate-100 shadow"
            >
              {{ getCharmMeta(item).liveValue }}
            </span>
          </template>
        </CommonAppIcon>
        <div
          v-for="pop in charmPopups(idx)"
          :key="pop.id"
          class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
          :class="pop.className"
        >
          {{ pop.text }}
        </div>
      </div>

      <div
        v-for="emptyIdx in Math.max(0, runStore.effectiveConfig.charmCap - charms.length)"
        :key="`ec-${emptyIdx}`"
        data-charm-slot
        class="relative h-11 w-11 shrink-0"
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="h-full w-full overflow-visible" aria-hidden="true">
          <polygon
            :points="POLYGON_POINTS.charm"
            fill="color-mix(in srgb, var(--color-slate-950) 40%, transparent)"
            stroke="var(--color-slate-800)"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-dasharray="6 4"
            vector-effect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>

    <!-- Click-to-Sell or Drag-to-Sell Drop Zone directly below the Charm bar -->
    <button
      v-if="activeSellCharm"
      type="button"
      data-sell-zone="charm"
      class="absolute left-1/2 top-full -translate-x-1/2 mt-1 z-50 flex items-center gap-2 rounded-xl border-2 border-dashed px-5 py-1.5 text-xs font-black uppercase tracking-wider shadow-2xl backdrop-blur-md transition-all cursor-pointer"
      :class="interaction.hoveredSellZone.value === 'charm'
        ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
        : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'"
      @click="sellActiveCharm"
      @dragover.prevent="interaction.setHoveredSellZone('charm')"
      @dragleave="interaction.hoveredSellZone.value === 'charm' && interaction.setHoveredSellZone(null)"
      @drop.prevent="sellActiveCharm"
    >
      <UIcon name="i-material-symbols-sell" class="text-sm" />
      <span>Sell Charm · +${{ activeSellPayout }}</span>
    </button>
  </div>
</template>

<style scoped>
@keyframes charm-active-hop {
  0%,
  78% {
    transform: translateY(0);
  }
  86% {
    transform: translateY(-5px);
  }
  100% {
    transform: translateY(0);
  }
}

.charm-active-hop {
  animation: charm-active-hop 2.6s ease-in-out infinite;
}
</style>
