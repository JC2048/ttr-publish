<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatLargeDamage, formatScoreNumber, type ScoreLogNode } from '~/engine/types'

const props = withDefaults(defineProps<{
  node: ScoreLogNode
  depth?: number
}>(), {
  depth: 0
})

const expanded = ref(props.node.defaultExpanded ?? false)
const hasChildren = computed(() => Boolean(props.node.children && props.node.children.length > 0))

const summaryParts = computed(() => {
  const parts: Array<{ text: string; className: string }> = []
  if (props.node.deltaBase) {
    const sign = props.node.deltaBase > 0 ? '+' : ''
    parts.push({ text: `${sign}${formatScoreNumber(props.node.deltaBase)}`, className: 'text-sky-400' })
  }
  if (props.node.deltaMult) {
    const sign = props.node.deltaMult > 0 ? '+' : ''
    parts.push({ text: `${sign}${formatScoreNumber(props.node.deltaMult)}`, className: 'text-rose-400' })
  }
  if (props.node.mulMult !== undefined && props.node.mulMult !== 1) {
    parts.push({ text: `×${formatScoreNumber(props.node.mulMult)}`, className: 'text-rose-300' })
  }
  if (props.node.followUp) {
    parts.push({ text: `+${formatLargeDamage(props.node.followUp)}D`, className: 'text-orange-400' })
  }
  if (props.node.sideEffects) {
    for (const fx of props.node.sideEffects) {
      parts.push({ text: fx, className: 'text-amber-300' })
    }
  }
  return parts
})

const labelClass = computed(() => {
  if (props.node.sourceId === 'gleichgewicht') {
    return 'font-semibold text-purple-400'
  }
  switch (props.node.category) {
    case 'session': return 'font-extrabold text-slate-100'
    case 'line': return 'font-bold text-sky-200'
    case 'group': return 'font-semibold text-slate-300'
    case 'fork': return 'font-bold text-rose-300'
    case 'boss': return 'font-semibold text-red-300'
    default: return 'text-slate-300'
  }
})
</script>

<template>
  <div class="select-none">
    <div
      class="flex items-center justify-between gap-1.5 rounded px-1 py-0.5 text-[11px] leading-snug"
      :class="hasChildren ? 'cursor-pointer hover:bg-slate-800/60' : ''"
      :style="{ paddingLeft: `${depth * 10 + 4}px` }"
      @click="hasChildren && (expanded = !expanded)"
    >
      <div class="flex items-center gap-1 min-w-0">
        <UIcon
          v-if="hasChildren"
          :name="expanded ? 'i-material-symbols-expand-more' : 'i-material-symbols-chevron-right'"
          class="shrink-0 text-xs text-slate-500"
        />
        <span v-else class="inline-block w-3 shrink-0" />
        <span class="truncate" :class="labelClass">{{ node.label }}</span>
      </div>

      <div class="flex items-center gap-1.5 shrink-0 font-bold tabular-nums">
        <template v-if="node.balancedFromBase !== undefined && node.balancedFromMult !== undefined">
          <span class="text-sky-400">{{ formatScoreNumber(node.balancedFromBase) }}</span>
          <span class="text-slate-500">×</span>
          <span class="text-rose-400">{{ formatScoreNumber(node.balancedFromMult) }}</span>
        </template>
        <template v-else-if="node.snapshotBase !== undefined && node.snapshotMult !== undefined">
          <span class="text-sky-400">{{ formatScoreNumber(node.snapshotBase) }}</span>
          <span class="text-slate-500">×</span>
          <span class="text-rose-400">{{ formatScoreNumber(node.snapshotMult) }}</span>
          <template v-if="node.snapshotForkMult !== undefined && node.snapshotForkMult !== 1">
            <span class="text-slate-500">×</span>
            <span class="text-rose-300">{{ formatScoreNumber(node.snapshotForkMult) }}</span>
          </template>
        </template>
        <template v-else-if="node.snapshotBase !== undefined">
          <span class="text-sky-400">{{ formatScoreNumber(node.snapshotBase) }}</span>
        </template>
        <template v-else-if="node.snapshotMult !== undefined">
          <span class="text-rose-400">{{ formatScoreNumber(node.snapshotMult) }}</span>
        </template>
        <template v-for="(part, idx) in summaryParts" :key="idx">
          <span :class="part.className">{{ part.text }}</span>
        </template>
        <span v-if="node.totalDamage !== undefined" class="text-sky-300 font-extrabold">
          = {{ formatLargeDamage(node.totalDamage) }}
        </span>
      </div>
    </div>

    <div v-if="hasChildren && expanded" class="space-y-0.5">
      <ScoreLogItem
        v-for="child in node.children"
        :key="child.id"
        :node="child"
        :depth="depth + 1"
      />
    </div>
  </div>
</template>
