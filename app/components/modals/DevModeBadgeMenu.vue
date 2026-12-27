<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useMetaStore } from '~/stores/useMetaStore'

withDefaults(defineProps<{
  size?: 'xs' | 'md'
}>(), {
  size: 'xs'
})

const emit = defineEmits<{
  openCheatPanel: []
}>()

const metaStore = useMetaStore()
const menuOpen = ref(false)
const rootRef = ref<HTMLElement | null>(null)

function onDocClick(ev: MouseEvent) {
  if (!menuOpen.value || !rootRef.value) return
  if (!rootRef.value.contains(ev.target as Node)) {
    menuOpen.value = false
  }
}

function onKeyDown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && menuOpen.value) {
    menuOpen.value = false
  }
}

function openCheatPanel() {
  menuOpen.value = false
  emit('openCheatPanel')
}

function openTierList() {
  menuOpen.value = false
  void navigateTo('/tierlist')
}

onMounted(() => {
  document.addEventListener('mousedown', onDocClick)
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocClick)
  window.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <div v-if="metaStore.devModeEnabled" ref="rootRef" class="relative inline-flex pointer-events-auto">
    <button
      type="button"
      class="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-slate-950 font-black uppercase tracking-wider border border-amber-200/90 shadow-md shadow-amber-500/25 transition-colors cursor-pointer"
      :class="size === 'md' ? 'min-h-10 px-4 text-xs' : 'px-2.5 py-1 text-[11px]'"
      aria-haspopup="menu"
      :aria-expanded="menuOpen"
      @click="menuOpen = !menuOpen"
    >
      <UIcon name="i-material-symbols-developer-mode" :class="size === 'md' ? 'text-base' : 'text-sm'" />
      <span>DEV MODE</span>
      <UIcon
        :name="menuOpen ? 'i-material-symbols-expand-less' : 'i-material-symbols-expand-more'"
        class="text-sm -mr-0.5"
      />
    </button>

    <div
      v-if="menuOpen"
      role="menu"
      class="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-amber-400/50 bg-slate-950/95 backdrop-blur-md p-2 shadow-2xl shadow-black/70 flex flex-col gap-1.5 text-left"
    >
      <div class="px-2 pt-0.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300/90">
        Quick Dev Toggles
      </div>

      <button
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-800/80 transition-colors cursor-pointer"
        @click="metaStore.setUnlockAllCompendiumEntries(!metaStore.testing.unlockAllCompendiumEntries)"
      >
        <span class="font-semibold text-slate-200">Compendium</span>
        <span
          class="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
          :class="metaStore.testing.unlockAllCompendiumEntries
            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
            : 'bg-slate-800 text-slate-400 border border-slate-700'"
        >
          {{ metaStore.testing.unlockAllCompendiumEntries ? 'Unlocked' : 'Locked' }}
        </span>
      </button>

      <button
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-800/80 transition-colors cursor-pointer"
        @click="metaStore.setUnlockAllDifficultyTiers(!metaStore.testing.unlockAllDifficultyTiers)"
      >
        <span class="font-semibold text-slate-200">Difficulty Tiers</span>
        <span
          class="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
          :class="metaStore.testing.unlockAllDifficultyTiers
            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
            : 'bg-slate-800 text-slate-400 border border-slate-700'"
        >
          {{ metaStore.testing.unlockAllDifficultyTiers ? 'Unlocked' : 'Locked' }}
        </span>
      </button>

      <button
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-800/80 transition-colors cursor-pointer"
        @click="metaStore.setUnlockAllSetsForPlaytest(!metaStore.testing.unlockAllSetsForPlaytest)"
      >
        <span class="font-semibold text-slate-200">Sets Selection</span>
        <span
          class="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
          :class="metaStore.testing.unlockAllSetsForPlaytest
            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
            : 'bg-slate-800 text-slate-400 border border-slate-700'"
        >
          {{ metaStore.testing.unlockAllSetsForPlaytest ? 'Unlocked' : 'Locked' }}
        </span>
      </button>

      <button
        type="button"
        class="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-800/80 transition-colors cursor-pointer"
        @click="metaStore.setUnlockAllAchievementsForPlaytest(!metaStore.testing.unlockAllAchievementsForPlaytest)"
      >
        <span class="font-semibold text-slate-200">Achievements</span>
        <span
          class="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
          :class="metaStore.testing.unlockAllAchievementsForPlaytest
            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
            : 'bg-slate-800 text-slate-400 border border-slate-700'"
        >
          {{ metaStore.testing.unlockAllAchievementsForPlaytest ? 'Unlocked' : 'Locked' }}
        </span>
      </button>

      <div class="my-0.5 border-t border-slate-800" />

      <button
        type="button"
        class="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-slate-900 hover:bg-slate-800 text-amber-200 font-bold text-xs px-3 py-2 transition-colors cursor-pointer"
        @click="openTierList"
      >
        <UIcon name="i-material-symbols-leaderboard" class="text-sm" />
        <span>Tier List</span>
      </button>

      <button
        type="button"
        class="flex items-center justify-center gap-1.5 rounded-lg bg-amber-400/90 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-2 transition-colors cursor-pointer"
        @click="openCheatPanel"
      >
        <UIcon name="i-material-symbols-tune" class="text-sm" />
        <span>Open Cheat Panel</span>
      </button>
    </div>
  </div>
</template>
