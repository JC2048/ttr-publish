<script setup lang="ts">
import { computed } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useHoverInspector, type InspectedTarget } from '~/composables/useHoverInspector'
import { getItemGrowthBadges, getPieceGrowthBadges, getTileGrowthBadges, isXMultBadge } from '~/composables/useGrowthBadges'
import { formatBeaconCategory, RARITY_BORDER_CLASS, RARITY_LABEL, RARITY_TEXT_CLASS } from '~/composables/useItemDisplay'
import { tailwindColorToCss } from '~/composables/usePolygonShape'
import { buildPieceTooltip } from '~/composables/usePieceTooltip'
import { resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import { computeAllFocalTiles, getBeaconLevel, getBeaconStepsToNextLevel, getMirroredMaterialForCell } from '~/engine/effects'
import { getBeaconDef, getBossRuleDef, getPieceUpgrade, getTileDef } from '~/engine/factories'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const props = withDefaults(defineProps<{
  bossDockHidden?: boolean
}>(), {
  bossDockHidden: false
})

const { inspected } = useHoverInspector()
const interaction = useBoardInteraction()
const playbackStore = usePlaybackStore()
const runStore = useRunStore()

const activeBossDef = computed(() =>
  runStore.run?.phase === 'COMBAT'
    ? getBossRuleDef(runStore.run.combat?.bossRule)
    : undefined
)

const bossExtraCards = computed<KeywordTooltipCard[]>(() => {
  const boss = activeBossDef.value
  if (!boss) return []
  return resolveReferencedTooltips([boss.description], [boss.name])
})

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

const effectiveTarget = computed<InspectedTarget | null>(() => {
  const raw = inspected.value ?? selectedPieceFallback.value
  const run = runStore.run
  if (!raw || !run) return raw
  if (raw.kind === 'cell') {
    const combat = run.combat
    const grid = playbackStore.displayGrid ?? combat?.grid ?? null
    const tiles = combat?.tiles ?? run.tiles
    const beacons = combat?.beacons ?? run.beacons
    const locked = Boolean(
      combat && (combat.sealedCells.includes(raw.cell) || combat.crackedCells.includes(raw.cell))
    )
    const focal = computeAllFocalTiles(beacons)[raw.cell] ?? null
    return {
      kind: 'cell',
      cell: raw.cell,
      piece: grid ? (grid[raw.cell] ?? null) : null,
      tile: tiles[raw.cell] ?? null,
      locked,
      focal
    }
  }
  if (raw.kind === 'beacon') {
    const beacons = run.combat?.beacons ?? run.beacons
    return {
      kind: 'beacon',
      lineId: raw.lineId,
      beacon: beacons[raw.lineId] ?? null
    }
  }
  return raw
})

const pieceMeta = computed(() => {
  const item = effectiveTarget.value
  if (!item) return null
  if (item.kind === 'piece') return buildPieceTooltip(item.piece)
  if (item.kind === 'cell' && item.piece) {
    const combat = runStore.run?.combat
    const mirrored = combat
      ? getMirroredMaterialForCell(
          playbackStore.displayGrid !== null
            ? { ...combat, grid: playbackStore.displayGrid }
            : combat,
          item.cell
        )
      : null
    return buildPieceTooltip(item.piece, mirrored)
  }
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
    rarity: def.rarity,
    description: def.description,
    growthBadges: getTileGrowthBadges(item.tile),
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
    category: `${formatBeaconCategory(def)} · ${levelLabel}`,
    rarity: def.rarity,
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

const cellCardBorder = computed<{ borderClass: string; borderStyle?: Record<string, string> }>(() => {
  const item = effectiveTarget.value
  const piece = item?.kind === 'piece' ? item.piece : (item?.kind === 'cell' ? item.piece : null)
  if (piece) {
    if (piece.owner === 'enemy') {
      return { borderClass: 'border-red-500/80' }
    }
    if (piece.isAnchor) {
      return { borderClass: 'border-amber-400/80' }
    }
    const upgradeId = piece.tempMaterial ?? piece.material ?? piece.volatileTrait ?? piece.engraving
    const upgradeDef = upgradeId ? getPieceUpgrade(upgradeId) : undefined
    if (upgradeDef) {
      const color = tailwindColorToCss(upgradeDef.visual.iconColorClass, 'text', '')
      if (color) {
        return { borderClass: '', borderStyle: { borderColor: color } }
      }
    }
  }
  if (tileMeta.value?.rarity && RARITY_BORDER_CLASS[tileMeta.value.rarity]) {
    return { borderClass: RARITY_BORDER_CLASS[tileMeta.value.rarity]! }
  }
  return { borderClass: 'border-slate-800/80' }
})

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
  <template v-if="effectiveTarget">
    <CommonUpgradeDetailCard
      v-if="effectiveTarget.kind === 'info'"
      :title="effectiveTarget.title"
      :category="effectiveTarget.category"
      :description="effectiveTarget.description"
      :sections="effectiveTarget.sections"
      :rarity="effectiveTarget.rarity"
      :item-tag="effectiveTarget.itemTag"
      :growth-badges="effectiveTarget.growthBadges"
      :icon-visual="effectiveTarget.iconVisual"
      :icon-kind="effectiveTarget.iconKind"
      :card-kind="effectiveTarget.cardKind"
      :accent-border-color="effectiveTarget.accentBorderColor"
      :referenced-cards="extraCards"
    />

    <CommonUpgradeDetailCard
      v-else-if="effectiveTarget.kind === 'beacon' && beaconMeta"
      :title="beaconMeta.name"
      :category="beaconMeta.category"
      :description="beaconMeta.description"
      :rarity="beaconMeta.rarity"
      :item-tag="beaconMeta.beaconTag"
      :live-value="beaconMeta.liveValue"
      :live-value-color-class="beaconMeta.badgeColorClass"
      :growth-badges="beaconGrowthBadges"
      :active-level="beaconMeta.level"
      card-kind="beacon"
      :referenced-cards="extraCards"
    />

    <div v-else class="flex flex-col gap-2">
      <div
        v-if="isCellLocked || pieceMeta || tileMeta || (effectiveTarget.kind === 'cell' && !effectiveTarget.focal)"
        class="rounded-xl border bg-slate-950/85 p-3 shadow-lg"
        :class="cellCardBorder.borderClass"
        :style="cellCardBorder.borderStyle"
      >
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
            class="shrink-0"
            :class="isXMultBadge(pieceMeta.liveValue)
              ? 'rounded-full bg-red-800 px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums shadow-sm'
              : ['rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold', pieceMeta.visual.badgeColorClass ?? 'text-sky-400']"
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
            v-if="tileMeta.growthBadges.length > 0"
            class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
          >
            <span
              v-for="seg in tileMeta.growthBadges"
              :key="seg.kind"
              class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
              :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
            >{{ seg.label }}</span>
          </span>
        </div>
        <div class="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-400">
          {{ tileMeta.category }}
        </div>
        <div
          v-if="tileMeta.rarity"
          class="mt-0.5 text-[10px] font-bold uppercase tracking-wider leading-tight"
          :class="RARITY_TEXT_CLASS[tileMeta.rarity] ?? 'text-slate-300'"
        >
          {{ RARITY_LABEL[tileMeta.rarity] ?? tileMeta.rarity }}
        </div>
        <div class="mt-2 pt-2 border-t border-slate-800/80 text-[11px] leading-snug">
          <CommonSemanticText :text="tileMeta.description" />
        </div>
      </div>

      <div
        v-if="!pieceMeta && !tileMeta && effectiveTarget.kind === 'cell' && !effectiveTarget.focal"
        class="text-xs text-slate-500 italic"
      >
        Empty Board Cell
      </div>
      </div>

      <div
        v-if="effectiveTarget.kind === 'cell' && effectiveTarget.focal"
        class="rounded-xl border p-3 shadow-lg"
        :class="{
          'border-np-imayoh/60 bg-np-kuwazome/30': effectiveTarget.focal.category === 'radiant',
          'border-np-sora/60 bg-np-noshime/30': effectiveTarget.focal.category === 'vanguard',
          'border-np-rokusyoh/60 bg-np-onando/30': effectiveTarget.focal.category === 'kinetic',
          'border-np-yamabuki/60 bg-np-kyara/30': effectiveTarget.focal.category === 'fortune'
        }"
      >
        <div class="flex items-center justify-between text-sm font-bold leading-tight">
          <span class="capitalize text-slate-100">{{ effectiveTarget.focal.category }} Focal Tile</span>
          <span class="text-[10px] font-semibold uppercase tracking-wider text-slate-300">Lv {{ effectiveTarget.focal.level }}</span>
        </div>
        <div class="mt-2 pt-2 border-t border-slate-800/60 text-xs leading-snug text-slate-200">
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

  <!-- Persistent Boss Info Card when nothing else is hovered/selected during a boss fight -->
  <div
    v-else-if="activeBossDef"
    class="flex flex-col gap-2 transition-opacity duration-200"
    :class="props.bossDockHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'"
  >
    <div data-boss-dock-anchor>
      <CombatBossInfoCard :boss-def="activeBossDef" variant="docked" />
    </div>

    <div
      v-for="card in bossExtraCards"
      :key="card.key"
      class="rounded-xl border border-slate-700/80 bg-slate-950/90 p-2.5 shadow-lg"
    >
      <div
        class="flex items-center gap-1.5 text-[11px] font-extrabold leading-tight"
        :class="card.headerClass"
      >
        <span>{{ card.title }}</span>
        <span
          class="rounded bg-slate-800/90 px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-slate-300"
        >
          {{ card.tag }}
        </span>
      </div>
      <div class="mt-0.5 text-[11px] leading-snug">
        <CommonSemanticText :text="card.description" :highlight-keywords="false" />
      </div>
    </div>
  </div>
</template>
