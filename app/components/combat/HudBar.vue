<script setup lang="ts">
import { computed } from 'vue'
import { getRoundSpec } from '~/engine/combatResolver'
import { getBossRuleDef } from '~/engine/factories'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  openBossPreview: []
}>()

const runStore = useRunStore()
const metaStore = useMetaStore()
const hoverInspector = useHoverInspector()

const combat = computed(() => runStore.run?.combat ?? null)
const roundSpec = computed(() => getRoundSpec(runStore.run?.round ?? 1))
const hpPercent = computed(() => {
  if (!combat.value || combat.value.enemyMaxHp <= 0) return 0
  return Math.max(0, Math.min(100, (combat.value.enemyHp / combat.value.enemyMaxHp) * 100))
})
const upcomingBossDef = computed(() => getBossRuleDef(runStore.upcomingBoss?.ruleId))
const activeBossDef = computed(() => getBossRuleDef(combat.value?.bossRule))

function inspectActiveBoss() {
  const bossDef = activeBossDef.value
  if (!bossDef) return
  hoverInspector.inspectInfo(
    bossDef.name,
    bossDef.description,
    bossDef.bossClass === 'major' ? 'Major Boss' : 'Minor Boss',
    { keywords: bossDef.keywords }
  )
}
</script>

<template>
  <header class="shrink-0 border-b border-slate-800 bg-slate-900/90 px-4 py-2 backdrop-blur">
    <div class="flex items-center justify-between gap-4">
      <!-- Left: Round / Circles / Player HP / Aegis -->
      <div class="flex items-center gap-3 min-w-0">
        <div class="flex items-center gap-2 rounded-lg bg-slate-950/90 border border-slate-800 px-2.5 py-1 text-xs font-bold">
          <span class="text-slate-400">RND</span>
          <span class="text-slate-50">{{ runStore.run?.round ?? 1 }} / {{ runStore.effectiveConfig.totalRounds }}</span>
        </div>

        <div class="flex items-center gap-1 rounded-lg bg-slate-950/90 border border-slate-800 px-2 py-1 text-xs font-bold">
          <span class="text-slate-400">T</span>
          <span class="text-rose-400">{{ runStore.run?.difficultyTier ?? 0 }}</span>
        </div>

        <div class="flex items-center gap-1.5 rounded-lg bg-slate-950/90 border border-emerald-500/40 px-2.5 py-1 text-xs font-bold">
          <UIcon name="i-material-symbols-favorite" class="text-rose-500 text-sm" />
          <span class="text-emerald-400">
            {{ (combat?.playerHp ?? runStore.run?.playerHp ?? 0) }} / {{ (combat?.playerMaxHp ?? runStore.run?.playerMaxHp ?? 10) }}
          </span>
        </div>

        <div
          v-if="(combat?.aegisStacks ?? 0) > 0"
          class="flex items-center gap-1 rounded-lg bg-cyan-950/80 border border-cyan-400/60 px-2 py-1 text-xs font-bold text-cyan-300"
          :title="`Shield: ${combat?.aegisStacks} / ${runStore.effectiveConfig.aegisMaxStacks}`"
        >
          <UIcon name="i-material-symbols-shield" class="text-sm" />
          <span>{{ combat?.aegisStacks }}/{{ runStore.effectiveConfig.aegisMaxStacks }}</span>
        </div>

        <div class="flex items-center gap-1 rounded-lg bg-np-yamabuki border border-amber-300/80 px-2.5 py-1 text-xs font-bold text-amber-950 shadow">
          <UIcon name="i-material-symbols-monetization-on" class="text-sm text-amber-950" />
          <span>${{ combat?.coins ?? runStore.run?.coins ?? 0 }}</span>
        </div>
      </div>

      <!-- Center: Enemy HP (current ONLY — no /max, no %) + Next Wipe Preview -->
      <div class="flex flex-col items-center flex-1 max-w-lg">
        <div class="flex items-center justify-between w-full text-xs mb-1 gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <span
              class="uppercase tracking-wide truncate"
              :class="activeBossDef ? 'text-rose-500 font-bold cursor-help' : 'font-bold text-slate-200'"
              @mouseenter="inspectActiveBoss"
              @mouseleave="hoverInspector.clearInspected()"
            >
              {{ activeBossDef ? activeBossDef.name : roundSpec.label }}
            </span>
          </div>
          <span class="text-base font-extrabold text-sky-400 leading-none">
            {{ Math.max(0, combat?.enemyHp ?? 0) }} HP
          </span>
        </div>
        <div class="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden border border-slate-700/80">
          <div
            class="h-full bg-gradient-to-r from-rose-500 via-orange-400 to-amber-400 transition-all duration-300"
            :style="{ width: `${hpPercent}%` }"
          />
        </div>
        <div v-if="runStore.wipePreview" class="mt-1 flex items-center gap-2 text-[11px] font-semibold">
          <UIcon name="i-material-symbols-warning" class="text-orange-400 text-xs" />
          <span class="text-slate-400">Next Wipe:</span>
          <span class="text-sky-400">{{ runStore.wipePreview.bossDamage }} Boss</span>
          <span class="text-slate-600">·</span>
          <span class="text-orange-400">
            {{ runStore.wipePreview.negatedBySmoke ? '0 (Smoke)' : runStore.wipePreview.blockedByAegis ? (runStore.wipePreview.playerDamage > 0 ? `-${runStore.wipePreview.playerDamage} (Shield)` : '0 (Shield)') : `-${runStore.wipePreview.playerDamage} You` }}
          </span>
        </div>
      </div>

      <!-- Right: Boss Preview / Speed / Menu -->
      <div class="flex items-center gap-2 shrink-0">
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          icon="i-material-symbols-skull"
          class="ttr-bloom-btn ttr-bloom-neutral"
          @click="emit('openBossPreview')"
        >
          R{{ runStore.upcomingBoss?.round ?? 3 }}: {{ upcomingBossDef?.name ?? '?' }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          class="uppercase font-bold w-14 justify-center ttr-bloom-btn ttr-bloom-neutral"
          @click="metaStore.cyclePlaybackSpeed()"
        >
          {{ metaStore.meta.playbackSpeed }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-material-symbols-home"
          class="ttr-bloom-btn ttr-bloom-neutral"
          @click="runStore.returnToTitle()"
        />
      </div>
    </div>
  </header>
</template>
