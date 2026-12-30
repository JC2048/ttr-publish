<script setup lang="ts">
import { animate, spring } from 'animejs'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  CHARM_SHAPE_DEFS,
  isDashedBorder,
  POLYGON_POINTS,
  tailwindColorToCss,
  type PolygonShapeKind
} from '~/composables/usePolygonShape'
import type { GrowthBadgeSegment } from '~/composables/useGrowthBadges'
import { isXMultBadge } from '~/composables/useGrowthBadges'
import { ITEM_TAG_META, type DetailIconKind, type ItemTag } from '~/composables/useItemDisplay'
import type { TooltipSection } from '~/composables/usePieceTooltip'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { getSetDef } from '~/data/sets'
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'
import { resolveKeywordTooltips, type KeywordTooltipCard } from '~/composables/useTooltipKeywords'
import type { KeywordId } from '~/data/keywords'
import type { SetPieceShape, VisualToken } from '~/engine/types'

export type AppIconKind = DetailIconKind
export type { ItemTag }

const props = withDefaults(defineProps<{
  visual: VisualToken
  name: string
  category?: string
  description: string
  keywords?: readonly KeywordId[]
  sections?: TooltipSection[]
  liveValue?: string
  growthBadges?: GrowthBadgeSegment[]
  kind?: AppIconKind
  pieceShape?: SetPieceShape
  size?: 'xs' | 'sm' | 'md' | 'lg'
  selected?: boolean
  volatile?: boolean
  disabled?: boolean
  disabledPiece?: boolean
  mirrorGlowColor?: string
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
  instantVisual?: boolean
}>(), {
  size: 'md',
  selected: false,
  volatile: false,
  disabled: false,
  disabledPiece: false,
  draggable: false,
  locked: false,
  popSeq: 0,
  activeGlow: false,
  plainRect: false,
  suppressFloatingTooltip: false,
  hoverScale: false,
  hoverEnlarge: true,
  hoverHighlight: false,
  instantVisual: false
})

const tagInfo = computed(() => (props.itemTag ? ITEM_TAG_META[props.itemTag] : null))

// Explicit keyword sub-cards (O(1) lookup, zero regex)
const extraCards = computed<KeywordTooltipCard[]>(() =>
  resolveKeywordTooltips(props.keywords, props.itemTag)
)

const effectiveKind = computed<AppIconKind>(() => {
  if (props.kind) return props.kind
  if (props.volatile) return 'volatile'
  return 'charm'
})

const runStore = useRunStore()
const playbackStore = usePlaybackStore()
const interaction = useBoardInteraction()
const rootRef = ref<HTMLElement | null>(null)
const buttonRef = ref<HTMLElement | null>(null)
const tooltipRef = ref<HTMLElement | null>(null)

const isGlobalDragging = interaction.isDraggingAny

const tooltipVisible = ref(false)
const isHovered = ref(false)
const tooltipStyle = ref<Record<string, string>>({})

const tooltipAccentBorderColor = computed(() => {
  if (effectiveKind.value !== 'piece' && effectiveKind.value !== 'volatile' && effectiveKind.value !== 'tile') return undefined
  return tailwindColorToCss(props.visual.iconColorClass, 'text', '') || undefined
})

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

const isCharmKind = computed(() => effectiveKind.value === 'charm')

const charmShapeDef = computed(() =>
  CHARM_SHAPE_DEFS[props.visual.charmShape ?? 'omamori']
)

const isMythicCharm = computed(() =>
  isCharmKind.value && Boolean(props.visual.mythicGlow || props.rarity === 'mythic')
)

const isPieceKind = computed(() =>
  effectiveKind.value === 'piece' || effectiveKind.value === 'volatile'
)

const activePieceShape = computed<SetPieceShape>(() => {
  if (props.pieceShape) return props.pieceShape
  const setId = runStore.run?.setId
  return setId ? getSetDef(setId).pieceShape : 'circle'
})

const isSvgPieceShape = computed(() =>
  isPieceKind.value && (activePieceShape.value === 'octagon' || activePieceShape.value === 'reuleaux_triangle')
)

const isSvgSilhouette = computed(() => isPolygonKind.value || isSvgPieceShape.value)

const showClockHands = computed(() =>
  isPieceKind.value
  && activePieceShape.value === 'clockface'
  && props.visual.icon === 'i-material-symbols-close'
)

const polygonPoints = computed(() => {
  if (!isPolygonKind.value || isCharmKind.value) return ''
  return POLYGON_POINTS[effectiveKind.value as PolygonShapeKind]
})

const polygonFill = computed(() =>
  tailwindColorToCss(props.visual.bgClass, 'bg', isPieceKind.value ? 'var(--color-slate-800)' : 'var(--color-slate-900)')
)

const isShapeGlowKind = computed(() =>
  effectiveKind.value === 'charm' || effectiveKind.value === 'beacon'
)

const isShapePulseGlow = computed(() =>
  isShapeGlowKind.value && props.activeGlow && !props.selected
)

const polygonStroke = computed(() => {
  if (props.selected) return 'var(--color-sky-400)'
  if (props.activeGlow && !isShapeGlowKind.value) return 'var(--color-amber-300)'
  if (props.locked) return 'var(--color-red-500)'
  return tailwindColorToCss(props.visual.borderClass, 'border', isPieceKind.value ? 'var(--color-slate-300)' : 'var(--color-slate-500)')
})

const polygonDasharray = computed(() => {
  if (activePieceShape.value === 'reuleaux_triangle' && isPieceKind.value) {
    if (props.selected || props.activeGlow || props.locked) return undefined
    return effectiveKind.value === 'volatile' ? '5 4' : undefined
  }
  if (isDashedBorder(props.visual.borderClass) || (isSvgPieceShape.value && effectiveKind.value === 'volatile')) {
    return '6 4'
  }
  return undefined
})

const svgStrokeWidth = computed(() => {
  if (activePieceShape.value === 'reuleaux_triangle' && isPieceKind.value) {
    if (props.selected || props.activeGlow || props.locked) return 2.5
    return 2
  }
  return 2
})

const itemBloomColor = computed(() => {
  const border = tailwindColorToCss(props.visual.borderClass, 'border', '')
  if (border && border !== 'transparent') return border
  const icon = tailwindColorToCss(props.visual.iconColorClass.replace(/(?:^|\s)text-/, 'border-'), 'border', '')
  if (icon && icon !== 'transparent') return icon
  return tailwindColorToCss(props.visual.bgClass, 'bg', 'var(--color-slate-300)')
})

const hoverBloomActive = computed(() => isHovered.value && !props.locked && !isGlobalDragging.value)

const polygonFilterStyle = computed<Record<string, string>>(() => {
  if (props.selected) {
    return { filter: 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.65))' }
  }
  if (props.mirrorGlowColor) {
    return { filter: `drop-shadow(0 0 7px ${props.mirrorGlowColor})` }
  }
  if (isShapePulseGlow.value) {
    return {
      '--ttr-glow-color': isMythicCharm.value ? 'var(--color-purple-400)' : itemBloomColor.value,
      '--ttr-glow-brightness': hoverBloomActive.value ? '1.08' : '1'
    }
  }
  if (props.activeGlow) {
    return { filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.65))' }
  }
  if (props.locked) {
    return { filter: 'drop-shadow(0 0 6px rgba(239, 68, 68, 0.55))' }
  }
  return {} as Record<string, string>
})

const svgGlowStyle = computed<Record<string, string> | null>(() => {
  if (!isSvgSilhouette.value) return null
  if (hoverBloomActive.value) {
    const bloom = isMythicCharm.value ? 'rgba(192, 132, 252, 0.9)' : itemBloomColor.value
    return {
      background: `radial-gradient(circle, color-mix(in srgb, ${bloom} 55%, transparent) 22%, transparent 72%)`
    }
  }
  if (isMythicCharm.value && !props.locked) {
    return {
      background: 'radial-gradient(circle, rgba(192, 132, 252, 0.42) 20%, transparent 72%)'
    }
  }
  return null
})

const hoverBloomStyle = computed<Record<string, string>>(() => {
  if (props.mirrorGlowColor) {
    return {
      filter: `drop-shadow(0 0 7px ${props.mirrorGlowColor})`
    }
  }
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
  if (isSvgSilhouette.value) return 'bg-transparent border-0'
  if (isPieceKind.value) {
    const dashed = effectiveKind.value === 'volatile' ? 'border-dashed' : 'border-solid'
    switch (activePieceShape.value) {
      case 'rounded_square':
        return `rounded-xl border ${dashed}`
      case 'clockface':
        return `rounded-full border-2 ${dashed}`
      case 'checker_square':
        return `rounded-md border-2 ${dashed}`
      case 'circle':
      default:
        return `rounded-full border-2 ${dashed}`
    }
  }
  switch (effectiveKind.value) {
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

const shimmerClipClass = computed(() => {
  if (isPieceKind.value) {
    switch (activePieceShape.value) {
      case 'rounded_square':
        return 'rounded-xl'
      case 'checker_square':
        return 'rounded-md'
      case 'clockface':
      case 'circle':
      default:
        return 'rounded-full'
    }
  }
  switch (effectiveKind.value) {
    case 'trick':
      return 'rounded-md'
    case 'pack':
      return 'rounded-xl'
    case 'circle':
      return 'rounded-full'
    default:
      return props.plainRect ? 'rounded-none' : 'rounded-xl'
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
  if (isGlobalDragging.value) return
  isHovered.value = true
  if (props.suppressFloatingTooltip) return
  tooltipVisible.value = true
  updateTooltipPosition()
  await nextTick()
  if (tooltipVisible.value) {
    updateTooltipPosition()
  }
}

watch(isGlobalDragging, (dragging) => {
  if (dragging) {
    isHovered.value = false
    tooltipVisible.value = false
  }
})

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
    ease: spring({ stiffness: 340, damping: 14 }),
    playbackRate: playbackStore.activeEventSpeedRate
  })
}

watch(() => props.popSeq, (seq, prev) => {
  if (seq && seq !== prev) {
    runPop()
  }
})

onBeforeUnmount(() => {
  tooltipVisible.value = false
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
        locked ? 'opacity-65' : ''
      ]"
      @pointerenter="onPointerEnter"
      @pointerleave="onPointerLeave"
      @pointerdown="onPointerDown"
      @dragstart="onPointerLeave"
    >
      <span
        class="pointer-events-none relative flex h-full w-full items-center justify-center transition-transform duration-150 ease-out"
        :class="[
          silhouetteClass,
          disabledPiece ? 'opacity-50 grayscale' : '',
          !isSvgSilhouette ? visual.bgClass : '',
          !isSvgSilhouette ? visual.borderClass : '',
          !isSvgSilhouette && selected ? 'ring-2 ring-sky-400 scale-105 shadow-lg shadow-sky-500/40' : '',
          !isSvgSilhouette && !selected && shouldEnlarge && isHovered && !isGlobalDragging ? 'scale-[1.12]' : '',
          !isSvgSilhouette && hoverBloomActive ? 'brightness-110' : '',
          isSvgSilhouette && shouldEnlarge && isHovered && !isGlobalDragging ? 'scale-[1.12]' : '',
          isSvgSilhouette && selected && !(shouldEnlarge && isHovered && !isGlobalDragging) ? 'scale-105' : '',
          isShapePulseGlow ? 'ttr-shape-glow-pulse' : '',
          !isSvgSilhouette && activeGlow ? 'ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]' : '',
          !isSvgSilhouette && locked ? 'ring-1 ring-red-500/70' : ''
        ]"
        :style="isSvgSilhouette ? polygonFilterStyle : hoverBloomStyle"
      >
        <span
          v-if="svgGlowStyle"
          class="pointer-events-none absolute -inset-2 rounded-full"
          :style="svgGlowStyle"
          aria-hidden="true"
        />
        <span
          v-if="visual.shimmer && !disabledPiece"
          class="pointer-events-none absolute inset-0 overflow-hidden"
          :class="shimmerClipClass"
          aria-hidden="true"
        >
          <span class="ttr-gold-sheen" />
        </span>
        <svg
          v-if="isCharmKind"
          viewBox="0 0 100 100"
          preserveAspectRatio="xMidYMid meet"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <path
            :class="instantVisual ? undefined : 'ttr-svg-fade'"
            :d="charmShapeDef.path"
            :fill="polygonFill"
            :stroke="polygonStroke"
            :stroke-width="hoverBloomActive ? 2.6 : 2"
            stroke-linejoin="round"
            :stroke-dasharray="polygonDasharray"
            vector-effect="non-scaling-stroke"
          />
          <path
            v-if="charmShapeDef.accentPath"
            :d="charmShapeDef.accentPath"
            fill="none"
            :stroke="polygonStroke"
            stroke-opacity="0.28"
            stroke-width="1.2"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
          <circle
            v-if="charmShapeDef.eyelet"
            :cx="charmShapeDef.eyelet.cx"
            :cy="charmShapeDef.eyelet.cy"
            :r="charmShapeDef.eyelet.r"
            fill="none"
            :stroke="polygonStroke"
            stroke-opacity="0.55"
            stroke-width="1.6"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <svg
          v-else-if="isPolygonKind"
          viewBox="0 0 100 100"
          :preserveAspectRatio="effectiveKind === 'beacon' ? 'xMidYMid meet' : 'none'"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <polygon
            :class="instantVisual ? undefined : 'ttr-svg-fade'"
            :points="polygonPoints"
            :fill="polygonFill"
            :stroke="polygonStroke"
            :stroke-width="hoverBloomActive ? 2.6 : 2"
            stroke-linejoin="round"
            :stroke-dasharray="polygonDasharray"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <!-- Gilded Set: Octagon SVG frame -->
        <svg
          v-else-if="isPieceKind && activePieceShape === 'octagon'"
          viewBox="0 0 100 100"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <polygon
            :class="instantVisual ? undefined : 'ttr-svg-fade'"
            points="30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30"
            :fill="polygonFill"
            :stroke="polygonStroke"
            :stroke-width="hoverBloomActive ? 2.6 : 2"
            stroke-linejoin="round"
            :stroke-dasharray="polygonDasharray"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <!-- Alchemist Set: Reuleaux triangle SVG frame -->
        <svg
          v-else-if="isPieceKind && activePieceShape === 'reuleaux_triangle'"
          viewBox="0 0 100 100"
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <path
            :class="instantVisual ? undefined : 'ttr-svg-fade'"
            d="M 50 6 A 88 88 0 0 1 92 80 A 88 88 0 0 1 8 80 A 88 88 0 0 1 50 6 Z"
            :fill="polygonFill"
            :stroke="polygonStroke"
            :stroke-width="hoverBloomActive ? svgStrokeWidth + 0.6 : svgStrokeWidth"
            stroke-linejoin="round"
            :stroke-dasharray="polygonDasharray"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <!-- Artisan Set: Double thin inner border -->
        <span
          v-else-if="isPieceKind && activePieceShape === 'rounded_square'"
          class="pointer-events-none absolute inset-[3px] rounded-[9px] border opacity-60"
          :style="{ borderColor: polygonStroke }"
          aria-hidden="true"
        />
        <!-- Mosaic Set: Subtle 3x3 checkerboard dimming overlay -->
        <span
          v-else-if="isPieceKind && activePieceShape === 'checker_square'"
          class="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 rounded-[4px] overflow-hidden opacity-15"
          aria-hidden="true"
        >
          <span
            v-for="n in 9"
            :key="n"
            :class="n % 2 === 1 ? 'bg-black' : 'bg-transparent'"
          />
        </span>
        <!-- Clockwork Set: 12/3/6/9 dial ticks -->
        <svg
          v-if="isPieceKind && activePieceShape === 'clockface'"
          viewBox="0 0 100 100"
          class="pointer-events-none absolute inset-0 h-full w-full opacity-75"
          :class="visual.iconColorClass"
          aria-hidden="true"
        >
          <line x1="50" y1="7" x2="50" y2="17" stroke="currentColor" stroke-width="5" stroke-linecap="round" />
          <line x1="93" y1="50" x2="83" y2="50" stroke="currentColor" stroke-width="5" stroke-linecap="round" />
          <line x1="50" y1="93" x2="50" y2="83" stroke="currentColor" stroke-width="5" stroke-linecap="round" />
          <line x1="7" y1="50" x2="17" y2="50" stroke="currentColor" stroke-width="5" stroke-linecap="round" />
        </svg>
        <!-- Clockwork plain piece center: 10:10 clock hands (Engravings / Volatiles keep their normal icon) -->
        <svg
          v-if="!plainRect && showClockHands"
          viewBox="0 0 100 100"
          class="relative z-10 h-full w-full"
          :class="visual.iconColorClass"
          aria-hidden="true"
        >
          <line x1="50" y1="50" x2="31" y2="39" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" />
          <line x1="50" y1="50" x2="73" y2="34" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" />
          <circle cx="50" cy="50" r="4.5" fill="currentColor" />
        </svg>
        <UIcon
          v-else-if="!plainRect && !visual.hideIcon"
          :name="visual.icon"
          class="relative z-10"
          :class="[
            iconSizeClass,
            visual.iconColorClass,
            isCharmKind && charmShapeDef.iconOffsetClass ? charmShapeDef.iconOffsetClass : '',
            isPieceKind && activePieceShape === 'reuleaux_triangle' ? 'translate-y-[8%]' : ''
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

    <!-- Disabled piece overlay (subtle diagonal slash + block icon) -->
    <span
      v-if="disabledPiece"
      class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <span class="absolute h-[2px] w-[125%] -rotate-45 bg-rose-400/80 shadow-[0_0_4px_rgba(244,63,94,0.8)]" />
      <UIcon name="i-material-symbols-block" class="relative text-lg text-rose-300/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]" />
    </span>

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
      class="pointer-events-none absolute -top-1.5 -right-1 z-20"
      :class="isXMultBadge(liveValue ?? visual.badgeText)
        ? 'rounded-full bg-red-800 px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums shadow-md'
        : ['px-1 py-0 text-[10px] font-bold leading-tight rounded bg-slate-950/95 border border-slate-700', visual.badgeColorClass ?? 'text-slate-100']"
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
          :card-kind="effectiveKind"
          :accent-border-color="tooltipAccentBorderColor"
          :floating="true"
          :referenced-cards="extraCards"
          card-class="border-slate-700/90 bg-slate-950/95 shadow-2xl backdrop-blur-md"
        />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
@keyframes ttr-shape-glow-pulse {
  0%,
  100% {
    filter:
      drop-shadow(0 0 3px color-mix(in srgb, var(--ttr-glow-color) 75%, transparent))
      drop-shadow(0 0 8px color-mix(in srgb, var(--ttr-glow-color) 45%, transparent))
      brightness(var(--ttr-glow-brightness, 1));
  }
  50% {
    filter:
      drop-shadow(0 0 5px color-mix(in srgb, var(--ttr-glow-color) 100%, transparent))
      drop-shadow(0 0 14px color-mix(in srgb, var(--ttr-glow-color) 75%, transparent))
      brightness(var(--ttr-glow-brightness, 1));
  }
}

.ttr-shape-glow-pulse {
  animation: ttr-shape-glow-pulse 1.8s ease-in-out infinite;
}
</style>
