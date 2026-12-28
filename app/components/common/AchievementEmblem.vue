<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AchievementEmblemVisual } from '~/composables/useAchievementDisplay'

const props = withDefaults(defineProps<{
  visual: AchievementEmblemVisual
  size?: 'sm' | 'md' | 'lg'
  locked?: boolean
  hoverScale?: boolean
}>(), {
  size: 'sm',
  locked: false,
  hoverScale: false
})

const isHovered = ref(false)

const sizeClass = computed(() => {
  switch (props.size) {
    case 'lg': return 'h-14 w-14'
    case 'md': return 'h-12 w-12'
    default: return 'h-11 w-11'
  }
})

const iconSizeClass = computed(() => {
  switch (props.size) {
    case 'lg': return 'text-2xl'
    case 'md': return 'text-xl'
    default: return 'text-lg'
  }
})

const glowStyle = computed<Record<string, string> | null>(() => {
  if (isHovered.value && props.hoverScale) {
    return {
      background: `radial-gradient(circle, color-mix(in srgb, ${props.visual.glowColor} 55%, transparent) 22%, transparent 72%)`
    }
  }
  if (!props.locked) {
    return {
      background: `radial-gradient(circle, color-mix(in srgb, ${props.visual.glowColor} 32%, transparent) 18%, transparent 70%)`
    }
  }
  return null
})
</script>

<template>
  <div
    class="relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-150 ease-out"
    :class="[
      sizeClass,
      hoverScale && isHovered ? 'scale-[1.12]' : '',
      locked ? 'opacity-75' : ''
    ]"
    @pointerenter="isHovered = true"
    @pointerleave="isHovered = false"
  >
    <span
      v-if="glowStyle"
      class="pointer-events-none absolute -inset-2 rounded-full"
      :style="glowStyle"
      aria-hidden="true"
    />
    <svg
      viewBox="0 0 100 100"
      class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      aria-hidden="true"
    >
      <path
        d="M50 4 L88 18 V50 C88 74 70 88 50 96 C30 88 12 74 12 50 V18 Z"
        :fill="visual.fill"
        :stroke="visual.stroke"
        stroke-width="3.5"
        stroke-linejoin="round"
      />
      <path
        d="M50 11 L81 22.5 V49.5 C81 69.5 66 81.5 50 88.5 C34 81.5 19 69.5 19 49.5 V22.5 Z"
        fill="none"
        :stroke="visual.innerStroke"
        stroke-width="1.5"
        stroke-linejoin="round"
        opacity="0.7"
      />
    </svg>
    <UIcon
      :name="visual.icon"
      class="relative z-10 -translate-y-[1px]"
      :class="[iconSizeClass, visual.iconClass]"
    />
  </div>
</template>
