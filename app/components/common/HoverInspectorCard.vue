<script setup lang="ts">
import { computed } from 'vue'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { buildPieceTooltip } from '~/composables/usePieceTooltip'
import { resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import { getBeaconDef, getTileDef } from '~/engine/factories'

const { inspected } = useHoverInspector()

const pieceMeta = computed(() => {
  const item = inspected.value
  if (!item) return null
  if (item.kind === 'piece') return buildPieceTooltip(item.piece)
  if (item.kind === 'cell' && item.piece) return buildPieceTooltip(item.piece)
  return null
})

const tileMeta = computed(() => {
  const item = inspected.value
  if (!item || item.kind !== 'cell' || !item.tile) return null
  const def = getTileDef(item.tile.defId)
  if (!def) return null
  return {
    name: def.name,
    category: def.category,
    description: def.description,
    liveValue: def.getLiveBadge?.(item.tile),
    badgeColorClass: def.visual.badgeColorClass ?? 'text-sky-400',
    icon: def.visual.icon,
    iconColorClass: def.visual.iconColorClass
  }
})

const beaconMeta = computed(() => {
  const item = inspected.value
  if (!item || item.kind !== 'beacon') return null
  if (!item.beacon) {
    return {
      name: `Empty Beacon`,
      category: `Perimeter · ${item.lineId}`,
      description: 'No Beacon installed on this line.',
      liveValue: undefined,
      badgeColorClass: 'text-slate-200'
    }
  }
  const def = getBeaconDef(item.beacon.defId)
  if (!def) return null
  return {
    name: def.name,
    category: `${def.category} · ${item.lineId}`,
    description: def.description,
    beaconTag: item.beacon.beaconTag,
    liveValue: def.getLiveBadge?.(item.beacon),
    badgeColorClass: def.visual.badgeColorClass ?? 'text-sky-400'
  }
})

const isCellLocked = computed(() => inspected.value?.kind === 'cell' && Boolean(inspected.value.locked))
const isDualHover = computed(() => Boolean(pieceMeta.value && tileMeta.value))

const extraCards = computed<KeywordTooltipCard[]>(() => {
  const item = inspected.value
  if (!item) return []
  const texts: string[] = []
  const excludeTitles: string[] = []

  if (item.kind === 'info') {
    texts.push(item.description)
    excludeTitles.push(item.title)
  } else if (item.kind === 'beacon' && beaconMeta.value) {
    texts.push(beaconMeta.value.description)
    if (beaconMeta.value.beaconTag) texts.push(beaconMeta.value.beaconTag)
    excludeTitles.push(beaconMeta.value.name)
  } else {
    if (pieceMeta.value) {
      excludeTitles.push(pieceMeta.value.name, ...pieceMeta.value.sections.map(s => s.title))
      texts.push(...pieceMeta.value.sections.map(s => s.description))
    }
    if (tileMeta.value) {
      excludeTitles.push(tileMeta.value.name)
      texts.push(tileMeta.value.description)
    }
  }
  return resolveReferencedTooltips(texts, excludeTitles)
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 min-h-[168px] shadow-lg">
    <template v-if="!inspected">
      <!-- Intentionally empty when nothing is hovered -->
    </template>

    <template v-else-if="inspected.kind === 'info'">
      <div class="font-bold text-sm text-slate-50 leading-tight">{{ inspected.title }}</div>
      <div v-if="inspected.category" class="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {{ inspected.category }}
      </div>
      <div class="mt-2 pt-2 border-t border-slate-800/80 text-xs leading-snug">
        <CommonSemanticText :text="inspected.description" />
      </div>
    </template>

    <template v-else-if="inspected.kind === 'beacon' && beaconMeta">
      <div class="flex items-start justify-between gap-2">
        <div class="font-bold text-sm text-slate-50 leading-tight">{{ beaconMeta.name }}</div>
        <span
          v-if="beaconMeta.liveValue"
          class="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold"
          :class="beaconMeta.badgeColorClass"
        >
          {{ beaconMeta.liveValue }}
        </span>
      </div>
      <div class="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        <span>{{ beaconMeta.category }}</span>
        <span
          v-if="beaconMeta.beaconTag"
          class="rounded border px-1 py-0 text-[9px] font-bold normal-case"
          :class="beaconMeta.beaconTag === 'anchoring' ? 'border-cyan-400/80 bg-cyan-950/90 text-cyan-200' : 'border-rose-400/80 bg-rose-950/90 text-rose-200'"
        >
          {{ beaconMeta.beaconTag === 'anchoring' ? 'Anchoring' : 'Fragile' }}
        </span>
      </div>
      <div class="mt-2 pt-2 border-t border-slate-800/80 text-xs leading-snug">
        <CommonSemanticText :text="beaconMeta.description" />
      </div>
    </template>

    <template v-else>
      <!-- Boss Lock indicator if sealed/cracked -->
      <div
        v-if="isCellLocked"
        class="mb-2 flex items-center gap-1.5 rounded bg-red-950/70 border border-red-500/70 px-2 py-1 text-[10px] font-bold text-red-300"
      >
        <UIcon name="i-material-symbols-lock" class="text-xs text-red-400" />
        <span>Cell locked by Boss</span>
      </div>

      <!-- Piece section -->
      <div v-if="pieceMeta">
        <div class="flex items-start justify-between gap-2">
          <div class="font-bold text-sm text-slate-50 leading-tight">{{ pieceMeta.name }}</div>
          <span
            v-if="pieceMeta.liveValue"
            class="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold"
            :class="pieceMeta.visual.badgeColorClass ?? 'text-sky-400'"
          >
            {{ pieceMeta.liveValue }}
          </span>
        </div>
        <div class="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {{ pieceMeta.category }}
        </div>
        <div class="mt-2 space-y-1.5 border-t border-slate-800/80 pt-2">
          <div v-for="(sec, sIdx) in pieceMeta.sections" :key="sIdx">
            <div class="flex items-center gap-1.5 text-[11px] font-extrabold leading-tight" :class="sec.headerClass">
              <span>{{ sec.title }}</span>
              <span
                v-if="sec.tag"
                class="rounded bg-slate-800/90 px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-slate-300"
              >
                {{ sec.tag }}
              </span>
            </div>
            <div class="mt-0.5 text-[11px] leading-snug">
              <CommonSemanticText :text="sec.description" />
            </div>
          </div>
        </div>
      </div>

      <!-- Tile section (shown even on occupied cells so player can always inspect underlying Tile) -->
      <div
        v-if="tileMeta"
        :class="pieceMeta ? 'mt-2.5 pt-2.5 border-t border-slate-700/80' : ''"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-1.5 font-bold text-xs text-slate-100 leading-tight">
            <UIcon :name="tileMeta.icon" class="text-sm shrink-0" :class="tileMeta.iconColorClass" />
            <span>{{ tileMeta.name }}</span>
          </div>
          <span
            v-if="tileMeta.liveValue"
            class="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold"
            :class="tileMeta.badgeColorClass"
          >
            {{ tileMeta.liveValue }}
          </span>
        </div>
        <div class="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-400">
          {{ tileMeta.category }}
        </div>
        <div class="mt-1 text-[11px] leading-snug">
          <CommonSemanticText :text="tileMeta.description" />
        </div>
      </div>

      <div
        v-if="!pieceMeta && !tileMeta && inspected.kind === 'cell'"
        class="text-xs text-slate-500 italic"
      >
        Empty Board Cell
      </div>
    </template>
    </div>

    <!-- Separate Depth-1 Referenced Keyword / Upgrade Boxes (compacted when dual-hovering Piece + Tile) -->
    <div
      v-for="card in extraCards"
      :key="card.key"
      class="rounded-xl border border-slate-700/80 bg-slate-950/90 shadow-lg"
      :class="isDualHover ? 'p-1.5' : 'p-2.5'"
    >
      <div
        class="flex items-center gap-1.5 font-extrabold leading-tight"
        :class="[card.headerClass, isDualHover ? 'text-[10px]' : 'text-[11px]']"
      >
        <span>{{ card.title }}</span>
        <span
          class="rounded bg-slate-800/90 px-1 py-0 font-bold uppercase tracking-wider text-slate-300"
          :class="isDualHover ? 'text-[8px]' : 'text-[9px]'"
        >
          {{ card.tag }}
        </span>
      </div>
      <div
        class="mt-0.5 leading-snug"
        :class="isDualHover ? 'text-[10px]' : 'text-[11px]'"
      >
        <CommonSemanticText :text="card.description" :highlight-keywords="false" />
      </div>
    </div>
  </div>
</template>
