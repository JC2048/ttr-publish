<script setup lang="ts">
import { computed } from 'vue'
import { getRoundSpec } from '~/engine/combatResolver'
import { getBossRuleDef } from '~/engine/factories'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  openBag: []
  openRunInfo: []
}>()

const runStore = useRunStore()

const round = computed(() => runStore.run?.round ?? 1)
const spec = computed(() => getRoundSpec(round.value))
const bossDef = computed(() => getBossRuleDef(runStore.run?.bossSchedule[round.value]))
</script>

<template>
  <div class="flex flex-col h-full w-full overflow-hidden">
    <!-- Top Center: Charms -->
    <CombatCharmAndTrickBar class="pt-6" />

    <main class="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 px-8">
      <div class="text-center">
        <div class="text-xs font-bold uppercase tracking-widest text-slate-400">
          Round {{ round }}
        </div>
        <h2
          class="text-3xl mt-0.5"
          :class="bossDef ? 'font-bold text-red-400' : 'font-black text-slate-50'"
        >
          {{ bossDef ? bossDef.name : spec.label }}
        </h2>
        <div
          v-if="bossDef"
          class="mt-2 inline-block rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1 text-xs text-red-200 max-w-md"
        >
          <CommonSemanticText :text="bossDef.description" />
        </div>
      </div>

      <!-- Compact Run Stats & Controls pulled near center -->
      <div class="flex items-center gap-3 text-xs font-bold">
        <span class="rounded-lg border border-amber-300/80 bg-np-yamabuki px-2.5 py-1 font-bold text-amber-950 shadow">
          ${{ runStore.run?.coins ?? 0 }}
        </span>
        <span class="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-emerald-400">
          ♥ {{ runStore.run?.playerHp ?? 0 }} / {{ runStore.run?.playerMaxHp ?? 10 }}
        </span>
        <UButton
          size="xs"
          :color="(runStore.run?.permanentBag.length ?? 0) <= 8 ? 'error' : 'neutral'"
          :variant="(runStore.run?.permanentBag.length ?? 0) <= 8 ? 'outline' : 'soft'"
          icon="i-material-symbols-inventory-2"
          :class="(runStore.run?.permanentBag.length ?? 0) <= 8 ? 'border-rose-500/80 text-amber-400 ring-1 ring-amber-500/40' : ''"
          @click="emit('openBag')"
        >
          {{ runStore.run?.permanentBag.length ?? 0 }}
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" icon="i-material-symbols-info" @click="emit('openRunInfo')">
          Run Info
        </UButton>
      </div>

      <!-- Board with Drag-Swappable Beacons -->
      <div class="flex flex-col items-center">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
          Drag Beacons to Swap · Charms Reorder Anytime
        </div>
        <BoardGameBoard mode="prep" :compact="true" />
      </div>

      <!-- Prominent Centered Start Fight CTA -->
      <UButton
        size="xl"
        color="primary"
        icon="i-material-symbols-swords"
        class="px-10 py-3 text-base font-extrabold ttr-bloom-btn ttr-bloom-primary"
        @click="runStore.startCombat()"
      >
        Start Fight
      </UButton>
    </main>
  </div>
</template>
