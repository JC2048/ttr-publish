<script setup lang="ts">
import { computed } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useHoverInspector, type InspectedTarget } from '~/composables/useHoverInspector'
import { getItemGrowthBadges, getPieceGrowthBadges } from '~/composables/useGrowthBadges'
import { buildPieceTooltip } from '~/composables/usePieceTooltip'
import { resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import { getBeaconLevel, getBeaconStepsToNextLevel } from '~/engine/effects'
import { getBeaconDef, getTileDef } from '~/engine/factories'
import { useRunStore } from '~/stores/useRunStore'

const { inspected } = useHoverInspector()
const interaction = useBoardInteraction()
const runStore = useRunStore()

const selectedPieceFallback = computed<InspectedTarget | null>(() => {
  const sel = interaction.selectedPiece.value
  const run = runStore.run
  if (!sel || !run) return null
  if (sel.source === 'hand') {
    const piece = run.combat?.hand.find(p => p?.uid === sel.uid)
      ?? run.shop?.previewHand.find(p => p.uid === sel.uid)
      ?? null
    return piece ? { kind: 'piece', piece } : null
  }
  const piece = run.combat?.volatileTray.find(p => p.uid === sel.uid)
    ?? run.volatileTray.find(p => p.uid === sel.uid)
    ?? null
  return piece ? { kind: 'piece', piece } : null
})

const effectiveTarget = computed<InspectedTarget | null>(() =>
  inspected.value ?? selectedPieceFallback.value
)

const pieceMeta = computed(() => {
  const item = effectiveTarget.value
  if (!item) return null
  if (item.kind === 'piece') return buildPieceTooltip(item.piece)
  if (item.kind === 'cell' && item.piece) return buildPieceTooltip(item.piece)
  return null
})

const tileMeta = computed(() => {
  const item = effectiveTarget.value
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
  const item = effectiveTarget.value
  if (!item || item.kind !== 'beacon') return null
  if (!item.beacon) {
    return {
      name: `Empty Beacon`,
      category: 'Perimeter Slot',
      description: 'No Beacon installed on this line.',
      level: undefined,
      liveValue: undefined,
      badgeColorClass: 'text-slate-200'
    }
  }
  const def = getBeaconDef(item.beacon.defId)
  if (!def) return null
  const lvl = getBeaconLevel(item.beacon)
  const req = getBeaconStepsToNextLevel(def, lvl)
  const prog = item.beacon.upgradeProgress ?? 0
  const levelLabel = req > 0 && prog > 0 ? `Lv ${lvl} (${prog}/${req})` : `Lv ${lvl}`
  return {
    name: def.name,
    category: `${def.category} · ${levelLabel}`,
    description: def.description,
    level: lvl,
    beaconTag: item.beacon.beaconTag,
    liveValue: def.getLiveBadge?.(item.beacon),
    badgeColorClass: def.visual.badgeColorClass ?? 'text-sky-400'
  }
})

const beaconGrowthBadges = computed(() => {
  const item = effectiveTarget.value
  if (!item || item.kind !== 'beacon' || !item.beacon) return []
  return getItemGrowthBadges(item.beacon)
})

const pieceGrowthBadges = computed(() => {
  const item = effectiveTarget.value
  if (!item) return []
  if (item.kind === 'piece') return getPieceGrowthBadges(item.piece)
  if (item.kind === 'cell' && item.piece) return getPieceGrowthBadges(item.piece)
  return []
})

const isCellLocked = computed(() => effectiveTarget.value?.kind === 'cell' && Boolean(effectiveTarget.value.locked))
const isDualHover = computed(() => Boolean(pieceMeta.value && tileMeta.value))

const extraCards = computed<KeywordTooltipCard[]>(() => {
  const item = effectiveTarget.value
  if (!item) return []
  const texts: string[] = []
  const excludeTitles: string[] = []

  if (item.kind === 'info') {
    if (item.sections && item.sections.length > 0) {
      excludeTitles.push(item.title, ...item.sections.map(s => s.title))
      texts.push(...item.sections.map(s => s.description))
    } else {
      texts.push(item.description)
      excludeTitles.push(item.title)
    }
    if (item.itemTag) texts.push(item.itemTag)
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
  <div v-if="effectiveTarget" class="flex flex-col gap-2">
    <div class="rounded-xl border border-slate-800/80 bg-slate-950/85 p-3 shadow-lg">
    <template v-if="effectiveTarget.kind === 'info'">
      <div class="flex items-start justify-between gap-2">
        <div class="font-bold text-sm text-slate-50 leading-tight">{{ effectiveTarget.title }}</div>
        <span
          v-if="effectiveTarget.growthBadges && effectiveTarget.growthBadges.length > 0"
          class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
        >
          <span
            v-for="seg in effectiveTarget.growthBadges"
            :key="seg.kind"
            class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
            :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
          >{{ seg.label }}</span>
        </span>
      </div>
      <div v-if="effectiveTarget.category || effectiveTarget.itemTag" class="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        <span v-if="effectiveTarget.category">{{ effectiveTarget.category }}</span>
        <span
          v-if="effectiveTarget.itemTag"
          class="rounded border px-1 py-0 text-[9px] font-bold normal-case"
          :class="effectiveTarget.itemTag === 'everlasting'
            ? 'border-purple-400/80 bg-purple-950/90 text-purple-200'
            : effectiveTarget.itemTag === 'rental'
              ? 'border-amber-400/80 bg-amber-950/90 text-amber-200'
              : effectiveTarget.itemTag === 'anchoring'
                ? 'border-cyan-400/80 bg-cyan-950/90 text-cyan-200'
                : 'border-rose-400/80 bg-rose-950/90 text-rose-200'"
        >
          {{ effectiveTarget.itemTag === 'everlasting' ? 'Everlasting' : effectiveTarget.itemTag === 'rental' ? 'Rental' : effectiveTarget.itemTag === 'anchoring' ? 'Anchoring' : 'Fragile' }}
        </span>
      </div>
      <div v-if="effectiveTarget.sections && effectiveTarget.sections.length > 0" class="mt-2 space-y-1.5 border-t border-slate-800/80 pt-2">
        <div v-for="(sec, sIdx) in effectiveTarget.sections" :key="sIdx">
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
      <div v-else class="mt-2 pt-2 border-t border-slate-800/80 text-xs leading-snug whitespace-pre-line">
        <CommonSemanticText :text="effectiveTarget.description" />
      </div>
    </template>

    <template v-else-if="effectiveTarget.kind === 'beacon' && beaconMeta">
      <div class="flex items-start justify-between gap-2">
        <div class="font-bold text-sm text-slate-50 leading-tight">{{ beaconMeta.name }}</div>
        <span
          v-if="beaconGrowthBadges.length > 0"
          class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
        >
          <span
            v-for="seg in beaconGrowthBadges"
            :key="seg.kind"
            class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
            :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
          >{{ seg.label }}</span>
        </span>
        <span
          v-else-if="beaconMeta.liveValue"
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
        <CommonSemanticText :text="beaconMeta.description" :active-level="beaconMeta.level" />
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
            v-if="pieceGrowthBadges.length > 0"
            class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
          >
            <span
              v-for="seg in pieceGrowthBadges"
              :key="seg.kind"
              class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
              :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
            >{{ seg.label }}</span>
          </span>
          <span
            v-else-if="pieceMeta.liveValue"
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
        v-if="effectiveTarget.kind === 'cell' && effectiveTarget.focal"
        class="rounded-lg border px-2 py-1.5"
        :class="{
          'border-np-imayoh/60 bg-np-kuwazome/30': effectiveTarget.focal.category === 'radiant',
          'border-np-sora/60 bg-np-noshime/30': effectiveTarget.focal.category === 'vanguard',
          'border-np-rokusyoh/60 bg-np-onando/30': effectiveTarget.focal.category === 'kinetic',
          'border-np-yamabuki/60 bg-np-kyara/30': effectiveTarget.focal.category === 'fortune'
        }"
      >
        <div class="flex items-center justify-between text-[11px] font-bold">
          <span class="capitalize text-slate-100">{{ effectiveTarget.focal.category }} Focal Tile</span>
          <span class="text-[10px] text-slate-300">Lv {{ effectiveTarget.focal.level }}</span>
        </div>
        <div class="mt-0.5 text-[11px] leading-snug text-slate-200">
          <CommonSemanticText
            :text="
              effectiveTarget.focal.category === 'radiant'
                ? `Multiply line Mult by {mult:×${([1.5, 1.75, 2.0][effectiveTarget.focal.level - 1] ?? 1.5)}}.`
                : effectiveTarget.focal.category === 'vanguard'
                  ? `Add {base:+${([40, 80, 160][effectiveTarget.focal.level - 1] ?? 40)} Base} to line.`
                  : effectiveTarget.focal.category === 'kinetic'
                    ? `Advance action {count:${([30, 60, 100][effectiveTarget.focal.level - 1] ?? 30)}%} (once/scoring).`
                    : `Gain {coins:+$${([1, 3, 6][effectiveTarget.focal.level - 1] ?? 1)}} (once/scoring).`
            "
          />
        </div>
      </div>

      <div
        v-if="!pieceMeta && !tileMeta && effectiveTarget.kind === 'cell' && !effectiveTarget.focal"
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
