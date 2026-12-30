<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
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
import { STANDARD_LINES, formatCharmCategory, type LineId, type OwnedItemState, type VisualToken } from '~/engine/types'

withDefaults(defineProps<{
  showSell?: boolean
}>(), {
  showSell: false
})

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const isDraggingAny = interaction.isDraggingAny

const charms = computed<OwnedItemState[]>(() => runStore.run?.combat?.charms ?? runStore.run?.charms ?? [])
const lockedUids = computed<string[]>(() => {
  const c = runStore.run?.combat
  if (!c) return []
  const list = [...c.lockedCharmUids]
  if (c.titheDisabledCharmUid && !list.includes(c.titheDisabledCharmUid)) {
    list.push(c.titheDisabledCharmUid)
  }
  return list
})

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-help',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-500',
  iconColorClass: 'text-slate-300'
}

function getSolarDialCells(item: OwnedItemState) {
  const lineId = typeof item.runtime.lineId === 'string' ? item.runtime.lineId : null
  if (lineId && lineId in STANDARD_LINES) {
    return STANDARD_LINES[lineId as LineId]
  }
  return null
}

function getCharmMeta(item: OwnedItemState) {
  const def = getCharmDef(item.defId)
  let baseDesc = def?.description ?? ''
  if (item.defId === 'trident_crest') {
    const lineId = typeof item.runtime.targetLineId === 'string'
      ? item.runtime.targetLineId
      : runStore.run?.combat?.tridentCrestLineId
    if (lineId) {
      baseDesc = baseDesc.replace('target line', `line {count:${lineId}}`)
    }
  } else if (item.defId === 'runic_tablet') {
    const eng = runStore.run?.combat?.runicTabletEngraving
      ?? (typeof item.runtime.activeEngraving === 'string' ? item.runtime.activeEngraving : null)
    if (eng) {
      baseDesc = baseDesc.replace('{engraving:engraving}', `{${eng}:${eng}}`)
    }
  }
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
    keywords: def?.keywords,
    visual: def?.visual ?? fallbackVisual,
    liveValue: def?.getLiveBadge?.(item),
    growthBadges: getItemGrowthBadges(item, runStore.run, runStore.run?.combat ?? null, runStore.effectiveConfig),
    sellValue: getSellValueForCharm(item, runStore.effectiveConfig)
  }
}

const gleichGlowSeqByUid = ref<Record<string, number>>({})
const gleichGlowTimers = new Map<string, ReturnType<typeof setTimeout>>()

function isGleichGlowing(item: OwnedItemState): boolean {
  return Boolean(gleichGlowSeqByUid.value[item.uid])
}

watch(() => playbackStore.activePopTarget?.seq, () => {
  const t = playbackStore.activePopTarget
  if (!t || t.kind !== 'charm' || t.charmIndex === undefined) return
  const item = charms.value[t.charmIndex]
  if (!item || item.defId !== 'gleichgewicht') return
  const prevTimer = gleichGlowTimers.get(item.uid)
  if (prevTimer) clearTimeout(prevTimer)
  gleichGlowSeqByUid.value = {
    ...gleichGlowSeqByUid.value,
    [item.uid]: (gleichGlowSeqByUid.value[item.uid] ?? 0) + 1
  }
  const timer = setTimeout(() => {
    const next = { ...gleichGlowSeqByUid.value }
    delete next[item.uid]
    gleichGlowSeqByUid.value = next
    gleichGlowTimers.delete(item.uid)
  }, 1000)
  gleichGlowTimers.set(item.uid, timer)
})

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
  if (runStore.run?.phase !== 'SHOP') {
    if (item.locked || lockedUids.value.includes(item.uid) || !canSellCharm(item)) return
  }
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
  interaction.isDraggingCharm.value = false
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
    interaction.isDraggingCharm.value = true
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
  for (const timer of gleichGlowTimers.values()) clearTimeout(timer)
  gleichGlowTimers.clear()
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
  <div class="relative shrink-0 grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3.5">
    <div aria-hidden="true" />

    <div class="relative shrink-0" :style="charmAreaStyle">
      <!-- Capsule backdrop anchored to slots so the charms stay dead-center while wrapping the label tightly on the left -->
      <div class="pointer-events-none absolute -inset-y-2 -right-3">
        <div class="ttr-chamfer-capsule flex h-full items-center px-3">
          <div class="relative z-10 mr-3 flex shrink-0 flex-col items-end text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <span>Charms</span>
            <span class="text-slate-100 text-xs">{{ charms.length }} / {{ runStore.effectiveConfig.charmCap }}</span>
          </div>
          <div class="shrink-0" :style="charmAreaStyle" />
        </div>
      </div>

      <div class="relative z-10 shrink-0" :style="charmAreaStyle">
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
            :class="isDraggingAny ? 'pointer-events-none' : ''"
            @pointerdown="onCharmPointerDown(item, $event)"
          >
            <div
              class="relative transition-transform duration-150 ease-out"
              :class="[
                draggingCharm?.active && draggingCharm.uid === item.uid ? 'opacity-0' : '',
                !isDraggingAny && interaction.selectedCharmUid.value === item.uid
                  ? '-translate-y-3.5'
                  : (isDraggingAny ? '' : 'hover:-translate-y-2')
              ]"
            >
              <CommonAppIcon
                kind="charm"
                class="relative z-10 transition-[filter] duration-200"
                :class="[
                  !isDraggingAny && charmIsGlowing(idx) ? 'charm-active-wave' : '',
                  !isDraggingAny && isGleichGlowing(item) ? 'gleich-trigger-glow' : ''
                ]"
                :style="!isDraggingAny && charmIsGlowing(idx) ? { animationDelay: `${idx * 220}ms` } : undefined"
                :visual="getCharmMeta(item).visual"
                :name="getCharmMeta(item).name"
                :category="getCharmMeta(item).category"
                :rarity="getCharmMeta(item).rarity"
                :description="getCharmMeta(item).description"
                :keywords="getCharmMeta(item).keywords"
                :live-value="item.defId === 'solar_dial' ? undefined : getCharmMeta(item).liveValue"
                :growth-badges="getCharmMeta(item).growthBadges"
                :active-glow="!isDraggingAny && charmIsGlowing(idx)"
                :locked="item.locked || lockedUids.includes(item.uid)"
                :selected="!isDraggingAny && interaction.selectedCharmUid.value === item.uid"
                :item-tag="item.charmTag"
                :suppress-floating-tooltip="isDraggingAny"
                :pop-seq="charmPopSeq(idx)"
                size="md"
              >
                <template #overlay>
                  <span
                    v-if="item.defId === 'solar_dial' && getSolarDialCells(item)"
                    class="pointer-events-none absolute -bottom-1 -right-1 z-20 inline-flex rounded border border-amber-300/60 bg-slate-950/95 shadow"
                  >
                    <CommonFormationMiniGrid :cells="getSolarDialCells(item)!" size="inline" />
                  </span>
                  <span
                    v-else-if="item.defId === 'solar_dial' && getCharmMeta(item).liveValue"
                    class="pointer-events-none absolute -bottom-1 -right-1 z-20 rounded bg-slate-950/95 border border-amber-300/60 px-1 py-0 text-[9px] font-black leading-tight text-amber-200 shadow"
                  >
                    {{ item.runtime.lineId }}
                  </span>
                  <span
                    v-else-if="item.defId === 'trident_crest' && getCharmMeta(item).liveValue"
                    class="pointer-events-none absolute -bottom-1 -right-1 z-20 rounded bg-slate-950/95 border border-cyan-400/60 px-1 py-0 text-[9px] font-black leading-tight text-cyan-300 shadow"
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
      </div>

      <!-- Click-to-Sell or Drag-to-Sell Drop Zone matching exact charm placement area width -->
      <button
        v-if="activeSellCharm"
        type="button"
        data-sell-zone="charm"
        class="absolute inset-x-0 top-full mt-3 z-50 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-1.5 text-xs font-black uppercase tracking-wider shadow-2xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
        :class="interaction.hoveredSellZone.value === 'charm'
          ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
          : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'"
        @click="sellActiveCharm"
      >
        <UIcon name="i-material-symbols-sell" class="text-sm" />
        <span>Sell Charm · +${{ activeSellPayout }}</span>
      </button>
    </div>

    <div class="flex items-center justify-self-start pl-3">
      <slot name="right" />
    </div>

    <!-- Floating Cursor Ghost while dragging Charm -->
    <Teleport to="body">
      <div
        v-if="draggingCharm?.active && draggedCharmItem"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110"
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
          :selected="true"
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

@keyframes gleich-trigger-glow {
  0% {
    filter: drop-shadow(0 0 0 rgba(192, 132, 252, 0)) brightness(1);
  }
  20% {
    filter: drop-shadow(0 0 12px rgba(192, 132, 252, 0.95)) drop-shadow(0 0 22px rgba(168, 85, 247, 0.85)) brightness(1.3);
  }
  75% {
    filter: drop-shadow(0 0 10px rgba(192, 132, 252, 0.8)) drop-shadow(0 0 18px rgba(168, 85, 247, 0.6)) brightness(1.2);
  }
  100% {
    filter: drop-shadow(0 0 0 rgba(192, 132, 252, 0)) brightness(1);
  }
}

.gleich-trigger-glow {
  animation: gleich-trigger-glow 1s ease-out forwards;
}
</style>
