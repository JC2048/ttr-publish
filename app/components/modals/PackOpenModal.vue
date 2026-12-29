<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { animateArriveFromTop, animateBagCountBump, animateFormationLevelUpPopup, animateLeaveUpFade } from '~/composables/useFlyAnimation'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { getPieceGrowthBadges } from '~/composables/useGrowthBadges'
import { formatBeaconCategory, stripCharmPrefix } from '~/composables/useItemDisplay'
import { tailwindColorToCss } from '~/composables/usePolygonShape'
import { buildPieceTooltip, buildTrickTooltip, type TooltipSection } from '~/composables/usePieceTooltip'
import { FORMATIONS, ensureRunFormations, getFormationStats } from '~/data/formations'
import type { KeywordId } from '~/data/keywords'
import { getBeaconDef, getCharmDef, getPieceUpgrade, getTileDef, getTrickDef } from '~/engine/factories'
import { getVolatileTrayCap } from '~/engine/effects'
import { formatCharmCategory, formatScoreNumber, type FormationId, type PackOption, type PieceInstance, type VisualToken } from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

const props = defineProps<{
  anchored?: boolean
}>()

const runStore = useRunStore()
const hoverInspector = useHoverInspector()
const openPack = computed(() => runStore.run?.shop?.openPack ?? null)
const pendingTileDefId = computed(() => runStore.run?.shop?.pendingTileDefId ?? null)
const isImbuePack = computed(() => {
  const pk = openPack.value?.packKind
  return pk === 'coating' || pk === 'mega_coating' || pk === 'chisel' || pk === 'mega_chisel'
})
const targetPieces = computed<PieceInstance[]>(() => openPack.value?.targetPieces ?? [])
const isAnySectionFull = computed(() => Boolean(openPack.value?.options.some(o => isOptionSlotFull(o))))

const selectedOptionUid = ref<string | null>(null)
const selectedPieceUid = ref<string | null>(null)

watch(() => openPack.value?.packUid, () => {
  selectedOptionUid.value = null
  selectedPieceUid.value = null
})

function isOptionSlotFull(opt: PackOption): boolean {
  const r = runStore.run
  if (!r) return false
  const cfg = runStore.effectiveConfig
  if (opt.kind === 'charm') return r.charms.length >= cfg.charmCap
  if (opt.kind === 'trick') return r.tricks.length >= cfg.trickCap
  if (opt.kind === 'volatile_piece') return r.volatileTray.length >= getVolatileTrayCap({ charms: r.charms }, cfg)
  return false
}

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-auto-awesome',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-400',
  iconColorClass: 'text-slate-200'
}

function optionMeta(opt: PackOption): {
  name: string
  category: string
  rarity?: string
  description: string
  keywords?: readonly KeywordId[]
  sections?: TooltipSection[]
  visual: VisualToken
  iconKind: 'piece' | 'volatile' | 'tile' | 'beacon' | 'charm' | 'trick'
  plainRect?: boolean
} {
  if (opt.kind === 'formation_upgrade') {
    const fId = opt.defId as FormationId
    const def = FORMATIONS[fId]
    const lvl = runStore.run ? (ensureRunFormations(runStore.run)[fId]?.level ?? 1) : 1
    const curStats = getFormationStats(fId, lvl)
    const incBase = def?.basePerLevel ?? 0
    const incMult = def?.multPerLevel ?? 0
    return {
      name: def?.name ?? opt.label,
      category: `Formation · Lv ${lvl} → Lv ${lvl + 1}`,
      description: `${def?.description ?? ''} Current: {base:+${formatScoreNumber(curStats.base)} Base} / {mult:+${formatScoreNumber(curStats.mult)} Mult}. Upgrade: {base:+${formatScoreNumber(incBase)} Base} / {mult:+${formatScoreNumber(incMult)} Mult}.`,
      keywords: ['formation'],
      visual: {
        icon: def?.icon ?? 'i-material-symbols-architecture',
        bgClass: 'bg-indigo-950/85',
        borderClass: 'border-indigo-400',
        iconColorClass: 'text-indigo-300',
      },
      iconKind: 'tile',
    }
  }
  if (opt.kind === 'material_imbue' || opt.kind === 'engraving_imbue') {
    const def = getPieceUpgrade(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: opt.kind === 'material_imbue' ? 'Material Coating' : 'Engraving Chisel',
      description: def?.description ?? '',
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'piece',
      plainRect: opt.kind === 'material_imbue'
    }
  }
  if (opt.kind === 'tile') {
    const def = getTileDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def?.category ?? 'Tile',
      description: def?.description ?? '',
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'tile'
    }
  }
  if (opt.kind === 'beacon') {
    const def = getBeaconDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def ? formatBeaconCategory(def) : 'Beacon',
      rarity: def?.rarity,
      description: def?.description ?? '',
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'beacon'
    }
  }
  if (opt.kind === 'charm') {
    const def = getCharmDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def ? stripCharmPrefix(formatCharmCategory(def)) : 'Charm',
      rarity: def?.rarity,
      description: def?.description ?? '',
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'charm'
    }
  }
  if (opt.kind === 'trick') {
    const def = getTrickDef(opt.defId)
    if (def) {
      const tip = buildTrickTooltip(def)
      return {
        ...tip,
        rarity: def.rarity,
        iconKind: 'trick'
      }
    }
    return {
      name: opt.label,
      category: 'Trick',
      description: '',
      visual: fallbackVisual,
      iconKind: 'trick'
    }
  }
  if (opt.piece) {
    const pm = buildPieceTooltip(opt.piece, null, runStore.run, runStore.run?.combat ?? null)
    return {
      ...pm,
      iconKind: opt.kind === 'volatile_piece' ? 'volatile' : 'piece'
    }
  }
  return {
    name: opt.label,
    category: 'Pack Option',
    description: '',
    visual: fallbackVisual,
    iconKind: 'piece'
  }
}

function pieceMeta(piece: PieceInstance) {
  return buildPieceTooltip(piece, null, runStore.run, runStore.run?.combat ?? null)
}

function onOptionEnter(opt: PackOption) {
  if (opt.picked) return
  if (opt.piece && !isOptionSlotFull(opt)) {
    hoverInspector.inspectPiece(opt.piece)
    return
  }
  const meta = optionMeta(opt)
  const desc = isOptionSlotFull(opt)
    ? `${meta.description} (Section full — sell an item or Skip)`
    : meta.description
  hoverInspector.inspectInfo(meta.name, desc, meta.category, {
    rarity: meta.rarity,
    sections: meta.sections,
    keywords: meta.keywords,
    itemTag: opt.charmTag ?? opt.beaconTag,
    cardKind: opt.kind === 'material_imbue' || opt.kind === 'engraving_imbue' ? 'piece' : opt.kind,
    accentBorderColor: opt.kind === 'tile'
      ? (tailwindColorToCss(meta.visual.iconColorClass, 'text', '') || undefined)
      : undefined
  })
}

function onOptionLeave() {
  hoverInspector.clearInspected()
}

function onSelectOption(opt: PackOption, ev: MouseEvent) {
  if (opt.picked || isOptionSlotFull(opt)) return
  if (isImbuePack.value) {
    selectedOptionUid.value = selectedOptionUid.value === opt.uid ? null : opt.uid
    return
  }
  hoverInspector.clearInspected()
  const srcEl = (ev.currentTarget as HTMLElement | null) ?? null

  if (opt.kind === 'formation_upgrade') {
    const fId = opt.defId as FormationId
    const def = FORMATIONS[fId]
    const run = runStore.run
    if (run && def) {
      const fromLevel = ensureRunFormations(run)[fId]?.level ?? 1
      const fromStats = getFormationStats(fId, fromLevel)
      const toStats = getFormationStats(fId, fromLevel + 1)
      animateFormationLevelUpPopup(srcEl, {
        name: def.name,
        fromLevel,
        toLevel: fromLevel + 1,
        fromBase: fromStats.base,
        toBase: toStats.base,
        fromMult: fromStats.mult,
        toMult: toStats.mult,
        baseDelta: def.basePerLevel,
        multDelta: def.multPerLevel,
      })
    }
    runStore.shopPickPackOption(opt.uid)
    return
  }

  if (opt.kind === 'tile') {
    animateLeaveUpFade(srcEl, () => {
      runStore.shopPickPackOption(opt.uid)
    })
    return
  }

  animateLeaveUpFade(srcEl, async () => {
    runStore.shopPickPackOption(opt.uid)
    await nextTick()
    if (opt.kind === 'new_permanent_piece') {
      animateBagCountBump(document.querySelector('[data-bag-button]') as HTMLElement | null)
      return
    }
    if (opt.kind !== 'charm') return
    const dests = document.querySelectorAll('[data-charm-uid]')
    animateArriveFromTop((dests[dests.length - 1] as HTMLElement | undefined) ?? null)
  })
}

function onSelectTargetPiece(piece: PieceInstance) {
  selectedPieceUid.value = selectedPieceUid.value === piece.uid ? null : piece.uid
}

const canApplyImbue = computed(() =>
  Boolean(isImbuePack.value && selectedOptionUid.value && selectedPieceUid.value)
)

function onApplyImbue() {
  if (!selectedOptionUid.value || !selectedPieceUid.value) return
  hoverInspector.clearInspected()
  runStore.shopPickPackOption(selectedOptionUid.value, { pieceUid: selectedPieceUid.value })
  selectedOptionUid.value = null
  selectedPieceUid.value = null
}
</script>

<template>
  <div
    v-if="openPack"
    :class="props.anchored
      ? 'absolute inset-0 z-40 flex items-center justify-center rounded-xl border-2 border-sky-400/75 bg-slate-950/95 px-3 py-2.5 shadow-2xl backdrop-blur-md'
      : 'absolute inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm'"
  >
    <div
      :class="props.anchored
        ? 'w-full h-full flex flex-col justify-between gap-2'
        : 'min-w-[560px] max-w-[820px] rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl flex flex-col gap-5'"
    >
      <div class="flex items-center justify-between gap-2 shrink-0">
        <div class="min-w-0">
          <div class="text-[10px] font-bold uppercase tracking-wider text-sky-400 capitalize truncate">
            {{ openPack.packKind.replace(/_/g, ' ') }} Pack · {{ isImbuePack ? 'Select 1 Upgrade + 1 Piece' : `Choose ${openPack.picksRemaining}` }}
          </div>
          <div v-if="isAnySectionFull" class="text-[10px] font-semibold text-rose-400">
            Section full — sell an item or Skip
          </div>
          <h2 v-if="!props.anchored" class="text-xl font-black text-slate-50">
            Choose {{ openPack.picksRemaining }} Option{{ openPack.picksRemaining === 1 ? '' : 's' }}
          </h2>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <UButton
            v-if="isImbuePack"
            size="xs"
            color="primary"
            variant="solid"
            :disabled="!canApplyImbue"
            @click="onApplyImbue"
          >
            Apply
          </UButton>
          <UButton size="xs" color="neutral" variant="soft" @click="hoverInspector.clearInspected(); runStore.shopSkipPack()">
            Skip
          </UButton>
        </div>
      </div>

      <!-- Coating / Chisel Pack: Upgrade Options + 5-Piece Bag Tray -->
      <template v-if="isImbuePack">
        <div class="flex-1 min-h-0 flex flex-col justify-center gap-3">
          <div class="flex flex-col items-center gap-1.5">
            <div class="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              1. Pick {{ openPack.packKind.includes('coating') ? 'Material' : 'Engraving' }}
            </div>
            <div class="flex justify-center flex-wrap items-center gap-3">
              <div
                v-for="opt in openPack.options"
                :key="opt.uid"
                :data-pack-opt-uid="opt.uid"
                class="relative flex flex-col items-center gap-1 transition-all rounded-xl p-1.5 cursor-pointer border"
                :class="selectedOptionUid === opt.uid
                  ? 'border-sky-400 ring-2 ring-sky-400/70 bg-sky-500/15 scale-105'
                  : 'border-transparent hover:border-slate-700 hover:bg-slate-900/60'"
                @pointerenter="onOptionEnter(opt)"
                @pointerleave="onOptionLeave"
                @click="onSelectOption(opt, $event)"
              >
                <CommonAppIcon
                  :kind="optionMeta(opt).iconKind"
                  :visual="optionMeta(opt).visual"
                  :name="optionMeta(opt).name"
                  :category="optionMeta(opt).category"
                  :description="optionMeta(opt).description"
                  :keywords="optionMeta(opt).keywords"
                  :plain-rect="optionMeta(opt).plainRect"
                  :suppress-floating-tooltip="true"
                  size="md"
                />
                <span class="font-bold text-slate-200 text-center truncate text-[10px] max-w-[78px]">{{ opt.label }}</span>
              </div>
            </div>
          </div>

          <div class="border-t border-slate-800/80 pt-2.5 flex flex-col items-center gap-1.5">
            <div class="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              2. Pick Target Bag Piece
            </div>
            <div class="flex justify-center flex-wrap items-center gap-3">
              <div
                v-for="piece in targetPieces"
                :key="piece.uid"
                :data-pack-target-uid="piece.uid"
                class="relative flex flex-col items-center gap-1 transition-all rounded-xl p-1.5 cursor-pointer border"
                :class="selectedPieceUid === piece.uid
                  ? 'border-amber-400 ring-2 ring-amber-400/70 bg-amber-500/15 scale-105'
                  : 'border-transparent hover:border-slate-700 hover:bg-slate-900/60'"
                @pointerenter="hoverInspector.inspectPiece(piece)"
                @pointerleave="onOptionLeave"
                @click="onSelectTargetPiece(piece)"
              >
                <CommonAppIcon
                  kind="piece"
                  :visual="pieceMeta(piece).visual"
                  :name="pieceMeta(piece).name"
                  :category="pieceMeta(piece).category"
                  :description="pieceMeta(piece).description"
                  :keywords="pieceMeta(piece).keywords"
                  :sections="pieceMeta(piece).sections"
                  :growth-badges="getPieceGrowthBadges(piece, runStore.run, null)"
                  :suppress-floating-tooltip="true"
                  size="md"
                />
                <span class="font-semibold text-slate-300 text-center truncate text-[10px] max-w-[78px]">{{ pieceMeta(piece).name }}</span>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- Standard Pack Option Selection -->
      <div
        v-else
        class="flex justify-center flex-wrap items-center"
        :class="props.anchored ? 'gap-3 py-0.5 flex-1 min-h-0' : 'gap-6 py-4'"
      >
        <div
          v-for="opt in openPack.options"
          :key="opt.uid"
          :data-pack-opt-uid="opt.uid"
          :data-pack-opt-active-tile="opt.kind === 'tile' && pendingTileDefId === opt.defId ? 'true' : undefined"
          class="relative flex flex-col items-center gap-1 transition-all rounded-xl p-1"
          :class="[
            opt.kind === 'tile' && pendingTileDefId === opt.defId ? 'ring-2 ring-amber-400 bg-amber-500/15 scale-105' : '',
            opt.picked
              ? 'pointer-events-none'
              : isOptionSlotFull(opt)
                ? 'opacity-45 cursor-not-allowed'
                : 'cursor-pointer'
          ]"
          @pointerenter="onOptionEnter(opt)"
          @pointerleave="onOptionLeave"
          @click="onSelectOption(opt, $event)"
        >
          <div
            v-if="opt.picked"
            class="pointer-events-none absolute inset-0 rounded-xl border border-dashed border-slate-800/60 bg-slate-950/25"
            aria-hidden="true"
          />
          <div
            class="flex flex-col items-center gap-1"
            :class="opt.picked ? 'invisible' : ''"
          >
            <LineCyclePreview
              v-if="opt.kind === 'formation_upgrade' && FORMATIONS[opt.defId as FormationId]"
              :frames="FORMATIONS[opt.defId as FormationId].previewFrames"
              size="sm"
            />
            <CommonAppIcon
              v-else
              :kind="optionMeta(opt).iconKind"
              :visual="optionMeta(opt).visual"
              :name="optionMeta(opt).name"
              :category="optionMeta(opt).category"
              :rarity="optionMeta(opt).rarity"
              :description="isOptionSlotFull(opt) ? `${optionMeta(opt).description} (Section full — sell an item or Skip)` : optionMeta(opt).description"
              :keywords="optionMeta(opt).keywords"
              :sections="optionMeta(opt).sections"
              :growth-badges="opt.piece ? getPieceGrowthBadges(opt.piece, runStore.run, runStore.run?.combat ?? null) : undefined"
              :volatile="opt.kind === 'volatile_piece'"
              :plain-rect="optionMeta(opt).plainRect"
              :item-tag="opt.charmTag ?? opt.beaconTag"
              :disabled="isOptionSlotFull(opt)"
              :suppress-floating-tooltip="true"
              :size="props.anchored ? 'md' : 'lg'"
            />
            <span
              class="font-bold text-slate-200 text-center truncate"
              :class="props.anchored ? 'text-[10px] max-w-[78px]' : 'text-xs max-w-[120px]'"
            >{{ opt.label }}</span>
            <span
              v-if="opt.kind === 'formation_upgrade' && runStore.run && FORMATIONS[opt.defId as FormationId]"
              class="text-[9px] font-bold text-indigo-300 tabular-nums"
            >
              Lv {{ ensureRunFormations(runStore.run)[opt.defId as FormationId].level }} → {{ ensureRunFormations(runStore.run)[opt.defId as FormationId].level + 1 }}
            </span>
            <span v-if="isOptionSlotFull(opt)" class="text-[9px] font-bold uppercase text-rose-400">Full</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
