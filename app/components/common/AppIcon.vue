<script setup lang="ts">
import { animate, createScope, spring } from 'animejs'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  isDashedBorder,
  POLYGON_POINTS,
  tailwindColorToCss,
  type PolygonShapeKind
} from '~/composables/usePolygonShape'
import type { GrowthBadgeSegment } from '~/composables/useGrowthBadges'
import { ITEM_TAG_META, type DetailIconKind, type ItemTag } from '~/composables/useItemDisplay'
import type { TooltipSection } from '~/composables/usePieceTooltip'
import { resolveReferencedTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import type { VisualToken } from '~/engine/types'

export type AppIconKind = DetailIconKind
export type { ItemTag }

const props = withDefaults(defineProps<{
  visual: VisualToken
  name: string
  category?: string
  description: string
  sections?: TooltipSection[]
  liveValue?: string
  growthBadges?: GrowthBadgeSegment[]
  kind?: AppIconKind
  size?: 'xs' | 'sm' | 'md' | 'lg'
  selected?: boolean
  volatile?: boolean
  disabled?: boolean
  draggable?: boolean
  locked?: boolean
  price?: number
  popSeq?: number
  activeGlow?: boolean
  plainRect?: boolean
  suppressFloatingTooltip?: boolean
  hoverScale?: boolean
  hoverEnlarge?: boolean
  hoverHighlight?: boolean
  itemTag?: ItemTag
  rarity?: string
  masteryTier?: number
  activeLevel?: number
}>(), {
  size: 'md',
  selected: false,
  volatile: false,
  disabled: false,
  draggable: false,
  locked: false,
  popSeq: 0,
  activeGlow: false,
  plainRect: false,
  suppressFloatingTooltip: false,
  hoverScale: false,
  hoverEnlarge: true,
  hoverHighlight: false
})

const tagInfo = computed(() => (props.itemTag ? ITEM_TAG_META[props.itemTag] : null))

// Depth-1 referenced keyword/upgrade cards rendered as separate boxes
const extraCards = computed<KeywordTooltipCard[]>(() => {
  const texts = props.sections && props.sections.length > 0
    ? props.sections.map(s => s.description)
    : [props.description]
  if (tagInfo.value) {
    texts.push(tagInfo.value.label)
  }
  const excludeTitles = [
    props.name,
    ...(props.sections?.map(s => s.title) ?? [])
  ]
  return resolveReferencedTooltips(texts, excludeTitles)
})

const effectiveKind = computed<AppIconKind>(() => {
  if (props.kind) return props.kind
  if (props.volatile) return 'volatile'
  return 'charm'
})

const rootRef = ref<HTMLElement | null>(null)
const buttonRef = ref<HTMLElement | null>(null)
const tooltipRef = ref<HTMLElement | null>(null)
let scope: ReturnType<typeof createScope> | null = null

const tooltipVisible = ref(false)
const isHovered = ref(false)
const tooltipStyle = ref<Record<string, string>>({})

const shouldEnlarge = computed(() =>
  props.hoverEnlarge && !props.disabled && (props.hoverScale || effectiveKind.value === 'beacon' || effectiveKind.value === 'charm')
)

const sizeClasses = computed(() => {
  if (effectiveKind.value === 'trick') {
    switch (props.size) {
      case 'xs': return 'h-9 w-7'
      case 'sm': return 'h-12 w-9'
      case 'lg': return 'h-16 w-12'
      default: return 'h-14 w-11'
    }
  }
  switch (props.size) {
    case 'xs': return 'h-8 w-8'
    case 'sm': return 'h-11 w-11'
    case 'lg': return 'h-16 w-16'
    default: return 'h-14 w-14'
  }
})

const iconSizeClass = computed(() => {
  switch (props.size) {
    case 'xs': return 'text-base'
    case 'sm': return 'text-xl'
    case 'lg': return 'text-3xl'
    default: return 'text-2xl'
  }
})

const isPolygonKind = computed(() =>
  effectiveKind.value === 'tile' || effectiveKind.value === 'beacon' || effectiveKind.value === 'charm'
)

const polygonPoints = computed(() => {
  if (!isPolygonKind.value) return ''
  return POLYGON_POINTS[effectiveKind.value as PolygonShapeKind]
})

const polygonFill = computed(() =>
  tailwindColorToCss(props.visual.bgClass, 'bg', 'var(--color-slate-900)')
)

const polygonStroke = computed(() => {
  if (props.selected) return 'var(--color-sky-400)'
  if (props.activeGlow) return 'var(--color-amber-300)'
  if (props.locked) return 'var(--color-red-500)'
  return tailwindColorToCss(props.visual.borderClass, 'border', 'var(--color-slate-500)')
})

const polygonDasharray = computed(() =>
  isDashedBorder(props.visual.borderClass) ? '6 4' : undefined
)

const itemBloomColor = computed(() => {
  const border = tailwindColorToCss(props.visual.borderClass, 'border', '')
  if (border && border !== 'transparent') return border
  const icon = tailwindColorToCss(props.visual.iconColorClass.replace(/(?:^|\s)text-/, 'border-'), 'border', '')
  if (icon && icon !== 'transparent') return icon
  return tailwindColorToCss(props.visual.bgClass, 'bg', 'var(--color-slate-300)')
})

const hoverBloomActive = computed(() => isHovered.value && !props.locked)

const polygonFilterStyle = computed<Record<string, string>>(() => {
  if (props.selected) {
    return { filter: 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.65))' }
  }
  if (props.activeGlow) {
    return { filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.65))' }
  }
  if (hoverBloomActive.value) {
    return { filter: `drop-shadow(0 0 10px ${itemBloomColor.value}) brightness(1.08)` }
  }
  if (props.locked) {
    return { filter: 'drop-shadow(0 0 6px rgba(239, 68, 68, 0.55))' }
  }
  return {} as Record<string, string>
})

const hoverBloomStyle = computed<Record<string, string>>(() => {
  if (hoverBloomActive.value) {
    return {
      boxShadow: `0 0 12px 3px color-mix(in srgb, ${itemBloomColor.value} 70%, transparent)`
    }
  }
  if (effectiveKind.value === 'volatile') {
    return {
      boxShadow: `0 0 12px color-mix(in srgb, ${itemBloomColor.value} 38%, transparent)`
    }
  }
  return {}
})

const silhouetteClass = computed(() => {
  if (isPolygonKind.value) return 'bg-transparent border-0'
  switch (effectiveKind.value) {
    case 'piece':
      return 'rounded-full border-2 border-solid'
    case 'volatile':
      return 'rounded-full border-2 border-dashed'
    case 'trick':
      return 'rounded-md border-2'
    case 'pack':
      return 'rounded-xl border-2'
    case 'circle':
      return 'rounded-full border-2'
    default:
      return props.plainRect ? 'rounded-none border-2' : 'rounded-xl border-2'
  }
})

function updateTooltipPosition() {
  if (!buttonRef.value) return
  const rect = buttonRef.value.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const tipWidth = 240
  const gap = 8
  const pad = 8
  const tipHeight = tooltipRef.value?.getBoundingClientRect().height ?? 140

  const spaceAbove = rect.top - gap - pad
  const spaceBelow = vh - rect.bottom - gap - pad
  const canFitAbove = tipHeight <= spaceAbove
  const canFitBelow = tipHeight <= spaceBelow

  if (canFitAbove || canFitBelow) {
    const placeBelow = rect.top < 150 ? canFitBelow : !canFitAbove
    let left = rect.left + rect.width / 2 - tipWidth / 2
    left = Math.max(pad, Math.min(vw - tipWidth - pad, left))
    const top = placeBelow ? rect.bottom + gap : rect.top - gap
    tooltipStyle.value = {
      left: `${left}px`,
      top: `${top}px`,
      width: `${tipWidth}px`,
      transform: placeBelow ? 'translateY(0)' : 'translateY(-100%)'
    }
    return
  }

  // Too tall for above or below — place on the right or left side of the icon.
  const spaceRight = vw - rect.right - gap - pad
  const spaceLeft = rect.left - gap - pad
  const placeRight = spaceRight >= tipWidth || spaceRight >= spaceLeft
  let left = placeRight ? rect.right + gap : rect.left - gap - tipWidth
  left = Math.max(pad, Math.min(vw - tipWidth - pad, left))

  let top = rect.top + rect.height / 2 - tipHeight / 2
  top = Math.max(pad, Math.min(vh - tipHeight - pad, top))
  tooltipStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${tipWidth}px`,
    transform: 'translateY(0)'
  }
}

async function onPointerEnter() {
  isHovered.value = true
  if (props.suppressFloatingTooltip) return
  tooltipVisible.value = true
  updateTooltipPosition()
  await nextTick()
  if (tooltipVisible.value) {
    updateTooltipPosition()
  }
}

function onPointerLeave() {
  isHovered.value = false
  tooltipVisible.value = false
}

function onPointerDown() {
  tooltipVisible.value = false
}

function runPop() {
  if (!rootRef.value) return
  animate(rootRef.value, {
    y: [0, -14, 0],
    scale: [1, 1.18, 1],
    rotate: [0, -5, 4, 0],
    ease: spring({ stiffness: 340, damping: 14 })
  })
}

watch(() => props.popSeq, (seq, prev) => {
  if (seq && seq !== prev) {
    runPop()
  }
})

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value })
  }
})

onBeforeUnmount(() => {
  tooltipVisible.value = false
  scope?.revert()
})
</script>

<template>
  <div ref="rootRef" class="relative inline-flex items-center align-middle shrink-0">
    <button
      ref="buttonRef"
      type="button"
      :draggable="draggable"
      :disabled="disabled"
      class="relative flex items-center justify-center select-none shrink-0"
      :class="[
        sizeClasses,
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
        !isPolygonKind && locked ? 'opacity-65' : '',
        isPolygonKind && locked ? 'opacity-65' : ''
      ]"
      @pointerenter="onPointerEnter"
      @pointerleave="onPointerLeave"
      @pointerdown="onPointerDown"
      @dragstart="onPointerLeave"
    >
      <span
        class="pointer-events-none relative flex h-full w-full items-center justify-center transition-[transform,colors,opacity,box-shadow] duration-200 ease-out"
        :class="[
          silhouetteClass,
          !isPolygonKind ? visual.bgClass : '',
          !isPolygonKind ? visual.borderClass : '',
          !isPolygonKind && selected ? 'ring-2 ring-sky-400 scale-105 shadow-lg shadow-sky-500/40' : '',
          !isPolygonKind && !selected && shouldEnlarge && isHovered ? 'scale-[1.12]' : '',
          !isPolygonKind && hoverBloomActive ? 'brightness-110' : '',
          isPolygonKind && shouldEnlarge && isHovered ? 'scale-[1.12]' : '',
          isPolygonKind && selected && !(shouldEnlarge && isHovered) ? 'scale-105' : '',
          !isPolygonKind && activeGlow ? 'ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]' : '',
          !isPolygonKind && locked ? 'ring-1 ring-red-500/70' : ''
        ]"
        :style="isPolygonKind ? polygonFilterStyle : hoverBloomStyle"
      >
        <svg
          v-if="isPolygonKind"
          viewBox="0 0 100 100"
          :preserveAspectRatio="effectiveKind === 'beacon' ? 'xMidYMid meet' : 'none'"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <polygon
            class="ttr-svg-fade"
            :points="polygonPoints"
            :fill="polygonFill"
            :stroke="polygonStroke"
            stroke-width="2"
            stroke-linejoin="round"
            :stroke-dasharray="polygonDasharray"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <UIcon
          v-if="!plainRect"
          :name="visual.icon"
          class="relative z-10"
          :class="[
            iconSizeClass,
            visual.iconColorClass,
            effectiveKind === 'charm' ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]' : ''
          ]"
        />
      </span>
    </button>

    <!-- Top-Left: Locked indicator (strict non-overlapping corner anchor) -->
    <UIcon
      v-if="locked"
      name="i-material-symbols-lock"
      class="pointer-events-none absolute -top-1.5 -left-1.5 z-20 text-xs text-red-400 bg-slate-950 rounded-full p-0.5"
    />

    <!-- Top-Right: Permanent growth pill badge (Base / Mult / ×Mult) -->
    <span
      v-if="growthBadges && growthBadges.length > 0"
      class="pointer-events-none absolute -top-1.5 -right-1.5 z-20 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-md"
    >
      <span
        v-for="seg in growthBadges"
        :key="seg.kind"
        class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
        :class="seg.kind === 'base' ? 'bg-sky-500' : seg.kind === 'mult' ? 'bg-rose-500' : 'bg-red-800'"
      >{{ seg.label }}</span>
    </span>
    <!-- Fallback Top-Right: Non-growth live scaled stat badge -->
    <span
      v-else-if="liveValue || visual.badgeText"
      class="pointer-events-none absolute -top-1.5 -right-1 z-20 px-1 py-0 text-[10px] font-bold leading-tight rounded bg-slate-950/95 border border-slate-700"
      :class="visual.badgeColorClass ?? 'text-slate-100'"
    >
      {{ liveValue ?? visual.badgeText }}
    </span>

    <!-- Bottom-Left: Difficulty Tag pip (Everlasting / Rental / Anchoring / Fragile) -->
    <span
      v-if="tagInfo"
      class="pointer-events-none absolute -bottom-1 -left-1 z-20 flex h-4 w-4 items-center justify-center rounded-full border shadow"
      :class="tagInfo.badgeClass"
      :title="tagInfo.label"
    >
      <UIcon :name="tagInfo.icon" class="text-[10px]" />
    </span>

    <!-- Bottom-Right: Mastery Tier pip (Compendium) -->
    <span
      v-if="typeof masteryTier === 'number'"
      class="pointer-events-none absolute -bottom-1 -right-1 z-20 rounded-full border border-amber-400/80 bg-amber-950/95 px-1 py-0 text-[9px] font-black leading-tight text-amber-300 shadow"
      :title="`Cleared Tier ${masteryTier}`"
    >
      T{{ masteryTier }}
    </span>

    <!-- Shop price pip -->
    <span
      v-if="typeof price === 'number'"
      class="pointer-events-none absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0 text-[10px] font-bold rounded-full bg-slate-950 border border-amber-400/70 text-amber-400 whitespace-nowrap"
    >
      ${{ price }}
    </span>

    <!-- Optional parent overlay slot (moves together with icon & badges on animation) -->
    <slot name="overlay" />

    <!-- Strict non-sticky tooltip (pointer-events-none, teleported to body) -->
    <Teleport to="body">
      <div
        v-if="tooltipVisible"
        ref="tooltipRef"
        class="pointer-events-none fixed z-[9999]"
        :style="tooltipStyle"
      >
        <CommonUpgradeDetailCard
          :title="name"
          :category="category"
          :description="description"
          :sections="sections"
          :rarity="rarity"
          :item-tag="itemTag"
          :live-value="liveValue"
          :live-value-color-class="visual.badgeColorClass"
          :growth-badges="growthBadges"
          :active-level="activeLevel"
          :referenced-cards="extraCards"
          card-class="border-slate-700/90 bg-slate-950/95 shadow-2xl backdrop-blur-md"
        />
      </div>
    </Teleport>
  </div>
</template>
