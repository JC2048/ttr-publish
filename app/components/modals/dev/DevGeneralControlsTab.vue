<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getEffectiveSpeeds } from '~/engine/actionGauge'
import { useMetaStore } from '~/stores/useMetaStore'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }]
}>()

const metaStore = useMetaStore()
const runStore = useRunStore()

const hasRun = computed(() => Boolean(runStore.run))
const inCombat = computed(() => runStore.run?.phase === 'COMBAT' && Boolean(runStore.run.combat))
const combat = computed(() => runStore.run?.combat ?? null)

const effectiveSpeeds = computed(() => {
  if (!combat.value) return null
  return getEffectiveSpeeds(combat.value, runStore.effectiveConfig.globalEnemySlowCap)
})

const damageAmount = ref(100)
const playerSpeedInput = ref(100)
const bossSpeedInput = ref(100)
const coinsInput = ref(50)
const playerHpInput = ref(10)
const aegisInput = ref(1)
const chargeInput = ref(10)

watch(
  combat,
  (c) => {
    if (!c) return
    playerSpeedInput.value = c.playerBaseSpeed
    bossSpeedInput.value = c.enemyBaseSpeed
    coinsInput.value = c.coins
    playerHpInput.value = c.playerHp
    aegisInput.value = c.aegisStacks
    chargeInput.value = c.charge
  },
  { immediate: true }
)

function notify(res: { ok: boolean; message: string }) {
  emit('feedback', res)
}

async function onTriggerWipe() {
  const res = await runStore.devTriggerBoardWipe()
  notify(res)
}
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
    <!-- Column 1: Meta Cheats & Gameplay Cheats -->
    <div class="flex flex-col gap-3">
      <!-- Meta Cheats -->
      <div class="rounded-xl border border-amber-500/30 bg-slate-950/75 p-3 flex flex-col gap-2">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
          Meta Cheats
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Compendium Entries</div>
            <div class="text-[10px] text-slate-400">Reveal all catalog entries</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.unlockAllCompendiumEntries ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setUnlockAllCompendiumEntries(!metaStore.testing.unlockAllCompendiumEntries)"
          >
            {{ metaStore.testing.unlockAllCompendiumEntries ? 'Unlocked' : 'Locked' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Difficulty Tiers</div>
            <div class="text-[10px] text-slate-400">Unlock Base + Lv 1–12</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.unlockAllDifficultyTiers ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setUnlockAllDifficultyTiers(!metaStore.testing.unlockAllDifficultyTiers)"
          >
            {{ metaStore.testing.unlockAllDifficultyTiers ? 'Unlocked' : 'Locked' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">All Sets</div>
            <div class="text-[10px] text-slate-400">Unlock all 6 Sets</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.unlockAllSetsForPlaytest ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setUnlockAllSetsForPlaytest(!metaStore.testing.unlockAllSetsForPlaytest)"
          >
            {{ metaStore.testing.unlockAllSetsForPlaytest ? 'Unlocked' : 'Locked' }}
          </UButton>
        </div>
      </div>

      <!-- Gameplay Cheats -->
      <div class="rounded-xl border border-amber-500/30 bg-slate-950/75 p-3 flex flex-col gap-2">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
          Gameplay Cheats
        </div>
        <div class="text-[10px] text-slate-400 -mt-1">
          Persisted locally; inactive whenever <code class="text-amber-200">ttr_dev_mode !== 1</code>.
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Unlock Beacon Locking</div>
            <div class="text-[10px] text-slate-400">Move/merge beacons in combat &amp; bypass Anchoring</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.unlockBeaconLockingInCombat ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setUnlockBeaconLockingInCombat(!metaStore.testing.unlockBeaconLockingInCombat)"
          >
            {{ metaStore.testing.unlockBeaconLockingInCombat ? 'ON' : 'OFF' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Disable Beacon Shattering</div>
            <div class="text-[10px] text-slate-400">Fragile Beacons never break on trigger</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.disableBeaconShattering ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setDisableBeaconShattering(!metaStore.testing.disableBeaconShattering)"
          >
            {{ metaStore.testing.disableBeaconShattering ? 'ON' : 'OFF' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Disable Everlasting</div>
            <div class="text-[10px] text-slate-400">Prevent new spawns &amp; allow selling existing</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.disableEverlasting ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setDisableEverlasting(!metaStore.testing.disableEverlasting)"
          >
            {{ metaStore.testing.disableEverlasting ? 'ON' : 'OFF' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Lock Boss HP</div>
            <div class="text-[10px] text-slate-400">Boss takes no HP reduction from lines or wipes</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.lockBossHp ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setLockBossHp(!metaStore.testing.lockBossHp)"
          >
            {{ metaStore.testing.lockBossHp ? 'LOCKED' : 'OFF' }}
          </UButton>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-100">Lock Player HP</div>
            <div class="text-[10px] text-slate-400">Player takes no damage from enemies or wipes</div>
          </div>
          <UButton
            size="xs"
            :color="metaStore.testing.lockPlayerHp ? 'warning' : 'neutral'"
            variant="soft"
            @click="metaStore.setLockPlayerHp(!metaStore.testing.lockPlayerHp)"
          >
            {{ metaStore.testing.lockPlayerHp ? 'LOCKED' : 'OFF' }}
          </UButton>
        </div>
      </div>
    </div>

    <!-- Column 2: Combat Tempo & Damage -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
          Combat Controls
        </div>
        <span
          v-if="!inCombat"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400"
        >
          Combat Only
        </span>
      </div>

      <!-- Extra Turns -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
        <div class="flex items-center justify-between text-xs">
          <span class="font-bold text-slate-200">Extra Player Turns</span>
          <span class="text-[11px] text-sky-300 font-bold tabular-nums">
            Queued: {{ combat?.queuedPlayerTurns ?? 0 }}
          </span>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraTurn(1))"
          >
            +1 Extra Turn
          </UButton>
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraTurn(3))"
          >
            +3 Extra Turns
          </UButton>
        </div>
      </div>

      <!-- Speeds -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2.5">
        <div class="text-xs font-bold text-slate-200">Base Speeds (Stackable)</div>

        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between text-[10px] text-slate-400">
            <span>Player Base Speed</span>
            <span v-if="effectiveSpeeds" class="text-emerald-300 tabular-nums">
              Eff: {{ effectiveSpeeds.playerSpeed }}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <input
              v-model.number="playerSpeedInput"
              type="number"
              min="10"
              step="10"
              :disabled="!inCombat"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              :disabled="!inCombat"
              @click="notify(runStore.devSetPlayerBaseSpeed(playerSpeedInput))"
            >
              Set
            </UButton>
          </div>
        </div>

        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between text-[10px] text-slate-400">
            <span>Boss Base Speed</span>
            <span v-if="effectiveSpeeds" class="text-rose-300 tabular-nums">
              Eff: {{ effectiveSpeeds.enemySpeed }}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <input
              v-model.number="bossSpeedInput"
              type="number"
              min="1"
              step="10"
              :disabled="!inCombat"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
            <UButton
              size="xs"
              color="error"
              variant="soft"
              :disabled="!inCombat"
              @click="notify(runStore.devSetEnemyBaseSpeed(bossSpeedInput))"
            >
              Set
            </UButton>
          </div>
        </div>
      </div>

      <!-- Direct Damage -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
        <div class="flex items-center justify-between text-xs">
          <span class="font-bold text-slate-200">Deal Direct Damage</span>
          <span v-if="combat" class="text-[10px] text-slate-400 tabular-nums">
            Boss: {{ combat.enemyHp }} HP
          </span>
        </div>
        <input
          v-model.number="damageAmount"
          type="number"
          min="1"
          step="10"
          :disabled="!hasRun"
          class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
        >
        <div class="grid grid-cols-2 gap-2">
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devDealDamageToBoss(damageAmount))"
          >
            Hit Boss
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!hasRun"
            @click="notify(runStore.devDealDamageToPlayer(damageAmount))"
          >
            Hit Player
          </UButton>
        </div>
      </div>
    </div>

    <!-- Column 3: Resources, Flow & Board -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
          Resources &amp; Flow
        </div>
        <span
          v-if="!hasRun"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400"
        >
          Requires Run
        </span>
      </div>

      <!-- Coins -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
        <div class="flex items-center justify-between text-xs">
          <span class="font-bold text-slate-200">Coins</span>
          <span class="text-amber-300 font-bold tabular-nums">
            ${{ combat?.coins ?? runStore.run?.coins ?? 0 }}
          </span>
        </div>
        <div class="flex items-center gap-1.5">
          <input
            v-model.number="coinsInput"
            type="number"
            step="10"
            :disabled="!hasRun"
            class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
          >
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            :disabled="!hasRun"
            @click="notify(runStore.devSetCoins(coinsInput))"
          >
            Set
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="outline"
            :disabled="!hasRun"
            @click="notify(runStore.devAddCoins(50))"
          >
            +$50
          </UButton>
        </div>
      </div>

      <!-- HP / Aegis / Charge -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
        <div class="text-xs font-bold text-slate-200">Player Vitals</div>

        <div class="grid grid-cols-[1fr_auto] items-center gap-1.5">
          <div class="flex items-center gap-2">
            <span class="text-[10px] text-slate-400 w-12">HP</span>
            <input
              v-model.number="playerHpInput"
              type="number"
              min="1"
              :disabled="!hasRun"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
          </div>
          <UButton
            size="xs"
            color="success"
            variant="soft"
            :disabled="!hasRun"
            @click="notify(runStore.devSetPlayerHp(playerHpInput))"
          >
            Set
          </UButton>
        </div>

        <div class="grid grid-cols-[1fr_auto] items-center gap-1.5">
          <div class="flex items-center gap-2">
            <span class="text-[10px] text-slate-400 w-12">Aegis</span>
            <input
              v-model.number="aegisInput"
              type="number"
              min="0"
              :disabled="!inCombat"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
          </div>
          <UButton
            size="xs"
            color="info"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetAegis(aegisInput))"
          >
            Set
          </UButton>
        </div>

        <div class="grid grid-cols-[1fr_auto] items-center gap-1.5">
          <div class="flex items-center gap-2">
            <span class="text-[10px] text-slate-400 w-12">Charge</span>
            <input
              v-model.number="chargeInput"
              type="number"
              min="0"
              :disabled="!inCombat"
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
          </div>
          <UButton
            size="xs"
            color="secondary"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetCharge(chargeInput))"
          >
            Set
          </UButton>
        </div>
      </div>

      <!-- Flow & Board -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 flex flex-col gap-2">
        <div class="text-xs font-bold text-slate-200">Round Flow &amp; Board</div>
        <div class="grid grid-cols-2 gap-2">
          <UButton
            size="xs"
            color="success"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devSkipToRoundClear())"
          >
            Win Combat
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!hasRun"
            @click="notify(runStore.devSkipToShop())"
          >
            Skip to Shop
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devClearBoard())"
          >
            Clear Board
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="onTriggerWipe"
          >
            Board Wipe
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>
