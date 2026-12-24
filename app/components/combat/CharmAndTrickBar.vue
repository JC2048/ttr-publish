<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { getCharmDynamicValueSuffix, isCharmGlowing } from '~/composables/useCharmLiveInfo'
import {
  findReorderIndexByPointer,
  unwrapComponentEl,
  useBoardInteraction
} from '~/composables/useBoardInteraction'
import { getItemGrowthBadges } from '~/composables/useGrowthBadges'
import { stripCharmPrefix } from '~/composables/useItemDisplay'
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

const charmsListRef = ref<unknown>(null)

interface DraggingCharmState {
  uid: string
  sellable: boolean
  payout: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  reordered: boolean
}

const draggingCharm = ref<DraggingCharmState | null>(null)

const draggedCharmItem = computed<OwnedItemState | null>(() => {
  const d = draggingCharm.value
  if (!d || !d.active) return null
  return charms.value.find(c => c.uid === d.uid) ?? null
})

function clearCharmDrag() {
  draggingCharm.value = null
  interaction.draggingCharmIndex.value = null
  interaction.draggingCharmUid.value = null
  interaction.draggingCharmPayout.value = 0
  interaction.setHoveredSellZone(null)
}

function onCharmPointerMove(ev: PointerEvent) {
  const d = draggingCharm.value
  if (!d) return
  d.x = ev.clientX
  d.y = ev.clientY
  if (!d.active) {
    if (Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < 6) return
    d.active = true
    if (d.sellable) {
      interaction.draggingCharmUid.value = d.uid
      interaction.draggingCharmPayout.value = d.payout
    }
  }
  const sellHit = d.sellable ? interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY) : null
  interaction.setHoveredSellZone(sellHit)
  if (sellHit === 'charm') return

  const targetIdx = findReorderIndexByPointer(
    unwrapComponentEl(charmsListRef.value),
    ':scope > [data-charm-uid]',
    ev.clientX,
    ev.clientY
  )
  const fromIdx = charms.value.findIndex(c => c.uid === d.uid)
  if (targetIdx !== null && fromIdx >= 0 && targetIdx !== fromIdx) {
    runStore.reorderCharms(fromIdx, targetIdx, false)
    d.reordered = true
  }
}

function onCharmPointerUp(ev: PointerEvent) {
  window.removeEventListener('pointermove', onCharmPointerMove)
  window.removeEventListener('pointerup', onCharmPointerUp)
  const snap = draggingCharm.value
  const sellHit = snap?.sellable ? interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY) : null
  clearCharmDrag()
  if (!snap) return

  if (snap.active) {
    if (snap.sellable && sellHit === 'charm' && !playbackStore.isPlaying) {
      interaction.selectedCharmUid.value = null
      void runStore.shopSell('charm', snap.uid)
      return
    }
    if (snap.reordered) {
      runStore.checkpointIfStable()
    }
    return
  }

  // Short click selects/deselects charm for Sell button
  const item = charms.value.find(c => c.uid === snap.uid)
  if (item) onCharmClick(item)
}

function onCharmPointerDown(item: OwnedItemState, ev: PointerEvent) {
  if (ev.button !== 0) return
  const sellable = !item.locked && !lockedUids.value.includes(item.uid) && canSellCharm(item)
  draggingCharm.value = {
    uid: item.uid,
    sellable,
    payout: sellable ? getSellValueForCharm(item, runStore.effectiveConfig) : 0,
    startX: ev.clientX,
    startY: ev.clientY,
    x: ev.clientX,
    y: ev.clientY,
    active: false,
    reordered: false
  }
  window.addEventListener('pointermove', onCharmPointerMove)
  window.addEventListener('pointerup', onCharmPointerUp)
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onCharmPointerMove)
  window.removeEventListener('pointerup', onCharmPointerUp)
  clearCharmDrag()
})

const activeSellCharm = computed<OwnedItemState | null>(() => {
  const uid = interaction.draggingCharmUid.value ?? interaction.selectedCharmUid.value
  if (!uid) return null
  const found = charms.value.find(c => c.uid === uid) ?? null
  if (!found || found.locked || lockedUids.value.includes(found.uid) || !canSellCharm(found)) return null
  return found
})

const charmAreaStyle = computed(() => {
  const cap = Math.max(1, runStore.effectiveConfig.charmCap)
  // Matches md charm slots: w-14 (3.5rem) with gap-2.5 (0.625rem)
  return { width: `calc(${cap} * 3.5rem + ${cap - 1} * 0.625rem)` }
})

const activeSellPayout = computed(() =>
  activeSellCharm.value ? getSellValueForCharm(activeSellCharm.value, runStore.effectiveConfig) : 0
)

function sellActiveCharm() {
  const target = activeSellCharm.value
  clearCharmDrag()
  interaction.selectedCharmUid.value = null
  if (target) {
    void runStore.shopSell('charm', target.uid)
  }
}
</script>

<template>
  <div class="relative shrink-0 grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-1.5">
    <div class="flex flex-col items-end justify-self-end text-[10px] font-bold uppercase tracking-wider text-slate-400">
      <span>Charms</span>
      <span class="text-slate-100 text-xs">{{ charms.length }} / {{ runStore.effectiveConfig.charmCap }}</span>
    </div>

    <div class="relative shrink-0" :style="charmAreaStyle">
      <TransitionGroup
        ref="charmsListRef"
        name="ttr-reorder"
        tag="div"
        class="relative flex min-h-14 w-full items-center justify-center gap-2.5"
      >
        <div
          v-for="(item, idx) in charms"
          :key="item.uid"
          :data-charm-uid="item.uid"
          class="relative flex flex-col items-center touch-none select-none"
          @pointerdown="onCharmPointerDown(item, $event)"
        >
          <div
            class="relative transition-opacity duration-150"
            :class="draggingCharm?.active && draggingCharm.uid === item.uid ? 'opacity-0' : ''"
          >
            <CommonAppIcon
              kind="charm"
              class="relative z-10"
              :class="charmIsGlowing(idx) ? 'charm-active-wave' : ''"
              :style="charmIsGlowing(idx) ? { animationDelay: `${idx * 220}ms` } : undefined"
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
              :suppress-floating-tooltip="Boolean(draggingCharm?.active)"
              :pop-seq="charmPopSeq(idx)"
              size="md"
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
          </div>
          <div
            v-for="pop in charmPopups(idx)"
            :key="pop.id"
            class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
            :class="pop.className"
          >
            {{ pop.text }}
          </div>
        </div>
      </TransitionGroup>

      <!-- Click-to-Sell or Drag-to-Sell Drop Zone matching exact charm placement area width -->
      <button
        v-if="activeSellCharm"
        type="button"
        data-sell-zone="charm"
        class="absolute inset-x-0 top-full mt-1 z-50 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-1.5 text-xs font-black uppercase tracking-wider shadow-2xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
        :class="interaction.hoveredSellZone.value === 'charm'
          ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
          : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'"
        @click="sellActiveCharm"
      >
        <UIcon name="i-material-symbols-sell" class="text-sm" />
        <span>Sell Charm · +${{ activeSellPayout }}</span>
      </button>
    </div>

    <div class="flex items-center justify-self-start">
      <slot name="right" />
    </div>

    <!-- Floating Cursor Ghost while dragging Charm -->
    <Teleport to="body">
      <div
        v-if="draggingCharm?.active && draggedCharmItem"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110 opacity-95"
        :style="{ left: `${draggingCharm.x}px`, top: `${draggingCharm.y}px` }"
      >
        <CommonAppIcon
          kind="charm"
          :visual="getCharmMeta(draggedCharmItem).visual"
          :name="getCharmMeta(draggedCharmItem).name"
          :description="getCharmMeta(draggedCharmItem).description"
          :live-value="getCharmMeta(draggedCharmItem).liveValue"
          :growth-badges="getCharmMeta(draggedCharmItem).growthBadges"
          :item-tag="draggedCharmItem.charmTag"
          :suppress-floating-tooltip="true"
          size="md"
        />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
@keyframes charm-active-wave {
  0%,
  100% {
    transform: translateY(0);
  }
  12.5% {
    transform: translateY(-2.12px);
  }
  25% {
    transform: translateY(-3px);
  }
  37.5% {
    transform: translateY(-2.12px);
  }
  50% {
    transform: translateY(0);
  }
  62.5% {
    transform: translateY(2.12px);
  }
  75% {
    transform: translateY(3px);
  }
  87.5% {
    transform: translateY(2.12px);
  }
}

.charm-active-wave {
  animation: charm-active-wave 1.8s linear infinite;
  will-change: transform;
}
</style>
