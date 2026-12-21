<script setup lang="ts">
import { usePlaybackStore } from '~/stores/usePlaybackStore'
import { useRunStore } from '~/stores/useRunStore'

const playbackStore = usePlaybackStore()
const runStore = useRunStore()
</script>

<template>
  <aside class="w-72 shrink-0 flex flex-col gap-3">
    <!-- Last Line Live Score Box -->
    <div class="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
        Last Line Score
      </div>
      <template v-if="playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine">
        <div class="flex items-center justify-between text-xs mb-1">
          <span class="font-bold text-slate-100">
            {{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.lineLabel }}
          </span>
          <span
            v-if="(playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.forkMult > 1"
            class="rounded bg-rose-500/20 border border-rose-500/50 px-1.5 py-0 text-[10px] font-bold text-rose-400"
          >
            FORK ×{{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.forkMult }}
          </span>
        </div>
        <div class="flex items-baseline gap-1.5 text-sm font-bold">
          <span class="text-sky-400">{{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.base }}</span>
          <span class="text-slate-500">×</span>
          <span class="text-rose-500">{{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.mult }}</span>
          <template v-if="(playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.forkMult > 1">
            <span class="text-slate-500">×</span>
            <span class="text-rose-400">{{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.forkMult }}</span>
          </template>
        </div>
        <div class="mt-1 text-xl font-extrabold text-sky-300">
          = {{ (playbackStore.lastLineSummary ?? runStore.run?.combat?.lastLine)!.totalDamage }} DMG
        </div>
      </template>
      <div v-else class="text-xs text-slate-500 italic">
        Complete a 3-in-a-row line to deal damage.
      </div>
    </div>

    <!-- Combat Log -->
    <div class="flex-1 min-h-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex flex-col">
      <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
        <span>Combat Log</span>
        <span>Turn {{ runStore.run?.combat?.turn ?? 1 }}</span>
      </div>
      <div class="flex-1 overflow-y-auto space-y-1 text-[11px] leading-snug pr-1">
        <div
          v-for="entry in playbackStore.combatLog"
          :key="entry.id"
          :class="entry.className"
        >
          {{ entry.text }}
        </div>
        <div v-if="playbackStore.combatLog.length === 0" class="text-slate-600 italic">
          Awaiting moves...
        </div>
      </div>
    </div>
  </aside>
</template>
