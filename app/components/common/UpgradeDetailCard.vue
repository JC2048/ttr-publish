<script setup lang="ts">
import { computed } from 'vue'
import { isXMultBadge, type GrowthBadgeSegment } from '~/composables/useGrowthBadges'
import {
  getDetailCardClasses,
  ITEM_TAG_META,
  RARITY_LABEL,
  RARITY_TEXT_CLASS,
  stripCharmPrefix,
  type DetailIconKind,
  type ItemTag
} from '~/composables/useItemDisplay'
import type { TooltipSection } from '~/composables/usePieceTooltip'
import type { ChanceModifierContext } from '~/composables/useTooltipFormatter'
import type { KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import type { VisualToken } from '~/engine/types'

const props = withDefaults(defineProps<{
  title: string
  category?: string
  description: string
  sections?: TooltipSection[]
  rarity?: string
  price?: number
  itemTag?: ItemTag
  liveValue?: string
  liveValueColorClass?: string
  growthBadges?: GrowthBadgeSegment[]
  iconVisual?: VisualToken
  iconKind?: DetailIconKind
  cardKind?: DetailIconKind
  accentBorderColor?: string
  floating?: boolean
  masteryTier?: number
  activeLevel?: number
  chanceContext?: ChanceModifierContext | null
  referencedCards?: KeywordTooltipCard[]
  compactKeywords?: boolean
  cardClass?: string
}>(), {
  compactKeywords: false,
  floating: false,
  cardClass: 'border-slate-800/80 bg-slate-950/85 shadow-lg'
})

const displayCategory = computed(() => (props.category ? stripCharmPrefix(props.category) : ''))
const tagInfo = computed(() => (props.itemTag ? ITEM_TAG_META[props.itemTag] : null))
const rarityLabel = computed(() => (props.rarity ? (RARITY_LABEL[props.rarity] ?? props.rarity) : ''))
const rarityClass = computed(() => (props.rarity ? (RARITY_TEXT_CLASS[props.rarity] ?? 'text-slate-300') : ''))
const computedCardClass = computed(() =>
  getDetailCardClasses({
    rarity: props.rarity,
    cardKind: props.cardKind ?? props.iconKind,
    floating: props.floating,
    hasAccentBorder: Boolean(props.accentBorderColor),
    fallback: props.cardClass
  })
)
const computedCardStyle = computed(() =>
  props.accentBorderColor ? { borderColor: props.accentBorderColor } : undefined
)
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="rounded-xl border p-3" :class="computedCardClass" :style="computedCardStyle">
      <!-- Header WITH icon (Compendium + Boss hover) -->
      <div v-if="iconVisual" class="flex items-center gap-2.5 min-h-[48px]">
        <CommonAppIcon
          :kind="iconKind ?? 'circle'"
          size="sm"
          :visual="iconVisual"
          :name="title"
          :description="description"
          :mastery-tier="masteryTier"
          suppress-floating-tooltip
          instant-visual
        />
        <div class="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
          <div class="flex items-start justify-between gap-2">
            <div class="font-bold text-sm text-slate-50 leading-tight truncate">{{ title }}</div>
            <span
              v-if="growthBadges && growthBadges.length > 0"
              class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
            >
              <span
                v-for="seg in growthBadges"
                :key="seg.kind"
                class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
                :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
              >{{ seg.label }}</span>
            </span>
            <span
              v-else-if="liveValue"
              class="shrink-0"
              :class="isXMultBadge(liveValue)
                ? 'rounded-full bg-red-800 px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums shadow-sm'
                : ['rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold', liveValueColorClass ?? 'text-sky-400']"
            >
              {{ liveValue }}
            </span>
          </div>
          <div v-if="displayCategory || typeof price === 'number' || tagInfo" class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 leading-tight">
            <span v-if="displayCategory" class="truncate">{{ displayCategory }}</span>
            <span v-if="typeof price === 'number'" class="shrink-0 text-amber-400 font-black tabular-nums">${{ price }}</span>
            <span
              v-if="tagInfo"
              class="shrink-0 rounded border px-1 py-0 text-[9px] font-bold normal-case"
              :class="tagInfo.badgeClass"
            >
              {{ tagInfo.label }}
            </span>
          </div>
          <div v-if="rarityLabel" class="text-[10px] font-bold uppercase tracking-wider leading-tight" :class="rarityClass">
            {{ rarityLabel }}
          </div>
        </div>
      </div>

      <!-- Header WITHOUT icon (Shop / Encounter / floating tooltips) -->
      <template v-else>
        <div class="flex items-start justify-between gap-2">
          <div class="font-bold text-sm text-slate-50 leading-tight">{{ title }}</div>
          <span
            v-if="growthBadges && growthBadges.length > 0"
            class="shrink-0 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-sm"
          >
            <span
              v-for="seg in growthBadges"
              :key="seg.kind"
              class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
              :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
            >{{ seg.label }}</span>
          </span>
          <span
            v-else-if="liveValue"
            class="shrink-0"
            :class="isXMultBadge(liveValue)
              ? 'rounded-full bg-red-800 px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums shadow-sm'
              : ['rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold', liveValueColorClass ?? 'text-sky-400']"
          >
            {{ liveValue }}
          </span>
        </div>
        <div v-if="displayCategory || typeof price === 'number' || tagInfo" class="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 leading-tight">
          <span v-if="displayCategory">{{ displayCategory }}</span>
          <span v-if="typeof price === 'number'" class="shrink-0 text-amber-400 font-black tabular-nums">${{ price }}</span>
          <span
            v-if="tagInfo"
            class="shrink-0 rounded border px-1 py-0 text-[9px] font-bold normal-case"
            :class="tagInfo.badgeClass"
          >
            {{ tagInfo.label }}
          </span>
        </div>
        <div v-if="rarityLabel" class="mt-0.5 text-[10px] font-bold uppercase tracking-wider leading-tight" :class="rarityClass">
          {{ rarityLabel }}
        </div>
      </template>

      <!-- Divider + Description / Sections -->
      <div v-if="sections && sections.length > 0" class="mt-2 space-y-1.5 border-t border-slate-800/80 pt-2">
        <div v-for="(sec, sIdx) in sections" :key="sIdx">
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
            <CommonSemanticText :text="sec.description" :chance-context="chanceContext" :active-level="activeLevel" />
          </div>
        </div>
      </div>
      <div v-else class="mt-2 pt-2 border-t border-slate-800/80 text-xs leading-relaxed whitespace-pre-line">
        <CommonSemanticText :text="description" :chance-context="chanceContext" :active-level="activeLevel" />
      </div>
    </div>

    <!-- Separate Depth-1 Referenced Keyword / Upgrade Boxes -->
    <div
      v-for="card in referencedCards"
      :key="card.key"
      class="rounded-xl border border-slate-700/80 bg-slate-950/90 shadow-lg"
      :class="compactKeywords ? 'p-1.5' : 'p-2.5'"
    >
      <div class="flex items-center gap-2">
        <CommonFormationMiniGrid
          v-if="card.formationId"
          :formation-id="card.formationId"
          :size="compactKeywords ? 'xs' : 'sm'"
        />
        <div class="min-w-0 flex-1">
          <div
            class="flex items-center gap-1.5 font-extrabold leading-tight"
            :class="[card.headerClass, compactKeywords ? 'text-[10px]' : 'text-[11px]']"
          >
            <span>{{ card.title }}</span>
            <span
              class="rounded bg-slate-800/90 px-1 py-0 font-bold uppercase tracking-wider text-slate-300"
              :class="compactKeywords ? 'text-[8px]' : 'text-[9px]'"
            >
              {{ card.tag }}
            </span>
          </div>
          <div
            class="mt-0.5 leading-snug"
            :class="compactKeywords ? 'text-[10px]' : 'text-[11px]'"
          >
            <CommonSemanticText :text="card.description" :chance-context="chanceContext" :highlight-keywords="false" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
