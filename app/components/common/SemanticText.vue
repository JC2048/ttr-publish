<script setup lang="ts">
import { computed } from 'vue'
import { useTooltipFormatter, type ChanceModifierContext } from '~/composables/useTooltipFormatter'

const props = withDefaults(defineProps<{
  text: string
  highlightKeywords?: boolean
  chanceContext?: ChanceModifierContext | null
  activeLevel?: number
}>(), {
  highlightKeywords: true,
  chanceContext: undefined,
  activeLevel: undefined
})

const { parseSemanticTooltip } = useTooltipFormatter()
const segments = computed(() => parseSemanticTooltip(props.text, props.highlightKeywords, props.chanceContext, props.activeLevel))
</script>

<template>
  <template v-for="(seg, idx) in segments" :key="idx">
    <span v-if="seg.wave" :class="seg.className" class="inline-block whitespace-nowrap">
      <span
        v-for="(ch, ci) in seg.text.split('')"
        :key="ci"
        class="ttr-chance-wave-char"
        :style="{ animationDelay: `${ci * 75}ms` }"
      >{{ ch === ' ' ? '\u00A0' : ch }}</span>
    </span>
    <span v-else :class="seg.className">{{ seg.text }}</span>
  </template>
</template>
