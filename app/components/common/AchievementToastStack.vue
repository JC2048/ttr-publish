<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import {
  getAchievementEmblemVisual,
  getAchievementUnlockedReward,
  type AchievementDisplayInfo,
  type AchievementEmblemVisual
} from '~/composables/useAchievementDisplay'
import { getAchievementDef, type AchievementCategory } from '~/data/achievements'
import { useMetaStore } from '~/stores/useMetaStore'

interface ActiveAchievementToast {
  key: number
  id: string
  name: string
  description: string
  unlockedReward?: AchievementDisplayInfo['unlockedReward']
  category: AchievementCategory
  visual: AchievementEmblemVisual
}

const TOAST_DURATION_MS = 4500

const metaStore = useMetaStore()
const toasts = ref<ActiveAchievementToast[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextKey = 0

function dismissToast(key: number) {
  const timer = timers.get(key)
  if (timer) {
    clearTimeout(timer)
    timers.delete(key)
  }
  const idx = toasts.value.findIndex(t => t.key === key)
  if (idx >= 0) toasts.value.splice(idx, 1)
}

function drainQueue() {
  if (metaStore.recentAchievementUnlocks.length === 0) return
  const pendingIds = [...metaStore.recentAchievementUnlocks]
  for (const id of pendingIds) {
    metaStore.consumeAchievementToast(id)
    const def = getAchievementDef(id)
    if (!def) continue
    const key = ++nextKey
    toasts.value.push({
      key,
      id: def.id,
      name: def.name,
      description: def.description,
      unlockedReward: getAchievementUnlockedReward(def),
      category: def.category,
      visual: getAchievementEmblemVisual(def, true)
    })
    const timer = setTimeout(() => dismissToast(key), TOAST_DURATION_MS)
    timers.set(key, timer)
  }
}

watch(
  () => metaStore.recentAchievementUnlocks.length,
  () => drainQueue(),
  { immediate: true }
)

onBeforeUnmount(() => {
  for (const timer of timers.values()) clearTimeout(timer)
  timers.clear()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="pointer-events-none fixed top-4 right-4 z-[9990] flex w-80 flex-col gap-2 select-none"
      aria-live="polite"
      aria-atomic="false"
    >
      <TransitionGroup name="ach-toast">
        <div
          v-for="toast in toasts"
          :key="toast.key"
          class="flex items-center gap-3 rounded-xl border bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md"
          :class="toast.category === 'prestige'
            ? 'border-fuchsia-400/75 shadow-fuchsia-950/60'
            : 'border-amber-400/70 shadow-slate-950/70'"
        >
          <CommonAchievementEmblem size="sm" :visual="toast.visual" />
          <div class="min-w-0 flex-1">
            <div
              class="text-[10px] font-black uppercase tracking-wider leading-tight"
              :class="toast.category === 'prestige' ? 'text-fuchsia-300' : 'text-amber-300'"
            >
              {{ toast.category === 'prestige' ? 'Prestige Unlocked' : 'Achievement Unlocked' }}
            </div>
            <div class="mt-0.5 text-sm font-bold text-slate-50 leading-tight truncate">
              {{ toast.name }}
            </div>
            <div class="mt-0.5 text-[11px] leading-snug text-slate-300">
              <div>{{ toast.description }}</div>
              <div
                v-if="toast.unlockedReward"
                class="mt-0.5 font-semibold text-emerald-300"
              >
                Unlocked: {{ toast.unlockedReward.name }} ({{ toast.unlockedReward.kind }})
              </div>
            </div>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.ach-toast-enter-active,
.ach-toast-leave-active {
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
}
.ach-toast-enter-from {
  opacity: 0;
  transform: translateX(28px) scale(0.96);
}
.ach-toast-leave-to {
  opacity: 0;
  transform: translateX(24px) scale(0.96);
}
.ach-toast-move {
  transition: transform 220ms ease;
}
</style>
