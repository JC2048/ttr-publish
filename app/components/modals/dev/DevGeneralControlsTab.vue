<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BOSS_RULES } from '~/data/bosses'
import { getEffectiveSpeeds } from '~/engine/actionGauge'
import { ALL_PACK_KINDS, FORGE_SECTION_META, GREAT_MAGICIAN_SPELL_META } from '~/engine/shopGenerator'
import type { ForgeSectionKind, GreatMagicianSpellId, PackKind } from '~/engine/types'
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

const minorBossRules = computed(() => BOSS_RULES.filter(b => b.bossClass === 'minor'))
const majorBossRules = computed(() => BOSS_RULES.filter(b => b.bossClass === 'major'))

// Player inputs
const playerSpeedInput = ref(100)
const actionAdvanceInput = ref(50)
const playerDamageInput = ref(1)
const chargeInput = ref('0')

// Boss inputs
const bossSpeedInput = ref(100)
const bossMaxHpInput = ref(100)
const bossHpInput = ref(100)
const bossDamageInput = ref(100)
const bossRuleInput = ref('')

// Resource inputs
const coinsInput = ref(50)

// Shop Forge inputs
const inShop = computed(() => runStore.run?.phase === 'SHOP' && Boolean(runStore.run.shop))
const forgeKindOptions = Object.entries(FORGE_SECTION_META).map(([id, meta]) => ({
  id: id as ForgeSectionKind,
  label: meta.name
}))
const forgeSpellOptions = Object.entries(GREAT_MAGICIAN_SPELL_META).map(([id, meta]) => ({
  id: id as GreatMagicianSpellId,
  label: meta.name
}))
const forgeKindInputs = ref<[ForgeSectionKind, ForgeSectionKind]>(['piece_tempering', 'great_magician'])
const forgePackInputs = ref<[PackKind | 'random', PackKind | 'random']>(['random', 'random'])
const forgeSpellInputs = ref<[GreatMagicianSpellId | 'random', GreatMagicianSpellId | 'random']>(['random', 'random'])

watch(
  () => runStore.run?.shop?.forgeSlots,
  (slots) => {
    if (!slots) return
    for (const idx of [0, 1] as const) {
      const slot = slots[idx]
      if (!slot) continue
      forgeKindInputs.value[idx] = slot.kind
      if (slot.kind === 'great_magician' && slot.spellId) {
        forgeSpellInputs.value[idx] = slot.spellId
      }
      if (slot.kind === 'pack_discount' && slot.packKind) {
        forgePackInputs.value[idx] = slot.packKind
      }
    }
  },
  { immediate: true, deep: true }
)

watch(
  combat,
  (c) => {
    if (!c) {
      bossRuleInput.value = ''
      return
    }
    playerSpeedInput.value = c.playerBaseSpeed
    bossSpeedInput.value = c.enemyBaseSpeed
    bossMaxHpInput.value = c.enemyMaxHp
    bossHpInput.value = c.enemyHp
    bossRuleInput.value = c.bossRule ?? ''
    coinsInput.value = c.coins
    chargeInput.value = String(c.charge)
  },
  { immediate: true }
)

watch(
  () => combat.value?.bossRule,
  (rule) => {
    bossRuleInput.value = rule ?? ''
  }
)

watch(
  () => combat.value?.enemyMaxHp,
  (maxHp) => {
    if (typeof maxHp === 'number') bossMaxHpInput.value = maxHp
  }
)

watch(
  () => combat.value?.enemyHp,
  (hp) => {
    if (typeof hp === 'number') bossHpInput.value = hp
  }
)

watch(
  () => combat.value?.charge,
  (charge) => {
    if (typeof charge === 'number') chargeInput.value = String(charge)
  }
)

function onChargeBlur() {
  const c = combat.value
  if (!c) return
  const raw = String(chargeInput.value).trim()
  const parsed = Number(raw)
  if (raw === '' || !Number.isFinite(parsed) || parsed < 0) {
    chargeInput.value = String(c.charge)
    return
  }
  const rounded = Math.round(parsed)
  if (rounded === c.charge) {
    chargeInput.value = String(c.charge)
    return
  }
  notify(runStore.devSetCharge(rounded))
  chargeInput.value = String(combat.value?.charge ?? c.charge)
}

function notify(res: { ok: boolean; message: string }) {
  emit('feedback', res)
}

function onBossRuleChange() {
  notify(runStore.devSetBossRule(bossRuleInput.value || null))
}

async function onTriggerWipe() {
  const res = await runStore.devTriggerBoardWipe()
  notify(res)
}
</script>

<template>
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[225px_1fr_1fr_180px] gap-2.5 items-start">
    <!-- Column 1: Gameplay Cheats + Shop Forge Controls -->
    <div class="flex flex-col gap-2.5">
    <div class="rounded-xl border border-amber-500/30 bg-slate-950/75 p-2.5 flex flex-col gap-1.5">
      <div class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 mb-0.5">
        Gameplay Cheats
      </div>

      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span class="text-[11px] font-bold text-slate-100 leading-tight">Unlock Beacon Locking</span>
        <UButton
          size="xs"
          :color="metaStore.testing.unlockBeaconLockingInCombat ? 'warning' : 'neutral'"
          variant="soft"
          class="shrink-0"
          @click="metaStore.setUnlockBeaconLockingInCombat(!metaStore.testing.unlockBeaconLockingInCombat)"
        >
          {{ metaStore.testing.unlockBeaconLockingInCombat ? 'ON' : 'OFF' }}
        </UButton>
      </div>

      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span class="text-[11px] font-bold text-slate-100 leading-tight">Disable Beacon Shattering</span>
        <UButton
          size="xs"
          :color="metaStore.testing.disableBeaconShattering ? 'warning' : 'neutral'"
          variant="soft"
          class="shrink-0"
          @click="metaStore.setDisableBeaconShattering(!metaStore.testing.disableBeaconShattering)"
        >
          {{ metaStore.testing.disableBeaconShattering ? 'ON' : 'OFF' }}
        </UButton>
      </div>

      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span class="text-[11px] font-bold text-slate-100 leading-tight">Disable Everlasting</span>
        <UButton
          size="xs"
          :color="metaStore.testing.disableEverlasting ? 'warning' : 'neutral'"
          variant="soft"
          class="shrink-0"
          @click="metaStore.setDisableEverlasting(!metaStore.testing.disableEverlasting)"
        >
          {{ metaStore.testing.disableEverlasting ? 'ON' : 'OFF' }}
        </UButton>
      </div>

      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span class="text-[11px] font-bold text-slate-100 leading-tight">Lock Boss HP</span>
        <UButton
          size="xs"
          :color="metaStore.testing.lockBossHp ? 'warning' : 'neutral'"
          variant="soft"
          class="shrink-0"
          @click="metaStore.setLockBossHp(!metaStore.testing.lockBossHp)"
        >
          {{ metaStore.testing.lockBossHp ? 'LOCK' : 'OFF' }}
        </UButton>
      </div>

      <div class="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span class="text-[11px] font-bold text-slate-100 leading-tight">Lock Player HP</span>
        <UButton
          size="xs"
          :color="metaStore.testing.lockPlayerHp ? 'warning' : 'neutral'"
          variant="soft"
          class="shrink-0"
          @click="metaStore.setLockPlayerHp(!metaStore.testing.lockPlayerHp)"
        >
          {{ metaStore.testing.lockPlayerHp ? 'LOCK' : 'OFF' }}
        </UButton>
      </div>
    </div>

    <!-- Shop Forge Controls (below Gameplay Cheats) -->
    <div class="rounded-xl border border-purple-500/30 bg-slate-950/75 p-2.5 flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-1.5 mb-0.5">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
          Shop Forge
        </span>
        <span
          v-if="!inShop"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-400"
        >
          Shop
        </span>
      </div>

      <div
        v-for="sIdx in ([0, 1] as const)"
        :key="sIdx"
        class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1"
      >
        <div class="flex items-center gap-1">
          <span class="text-[10px] font-black uppercase text-slate-400 shrink-0">
            F{{ sIdx + 1 }}
          </span>
          <select
            v-model="forgeKindInputs[sIdx]"
            :disabled="!inShop"
            class="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] font-semibold text-slate-100 disabled:opacity-50"
          >
            <option v-for="opt in forgeKindOptions" :key="opt.id" :value="opt.id">
              {{ opt.label }}
            </option>
          </select>
          <UButton
            size="xs"
            color="warning"
            variant="solid"
            class="shrink-0"
            :disabled="!inShop"
            @click="notify(runStore.devSetForgeSlot(sIdx, forgeKindInputs[sIdx], { packKind: forgePackInputs[sIdx], spellId: forgeSpellInputs[sIdx] }))"
          >
            Set
          </UButton>
        </div>
        <select
          v-if="forgeKindInputs[sIdx] === 'pack_discount'"
          v-model="forgePackInputs[sIdx]"
          :disabled="!inShop"
          class="w-full rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200 disabled:opacity-50"
        >
          <option value="random">Random Pack</option>
          <option v-for="pk in ALL_PACK_KINDS" :key="pk" :value="pk">
            {{ pk.replace(/_/g, ' ') }}
          </option>
        </select>
        <select
          v-else-if="forgeKindInputs[sIdx] === 'great_magician'"
          v-model="forgeSpellInputs[sIdx]"
          :disabled="!inShop"
          class="w-full rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] font-semibold text-purple-200 disabled:opacity-50"
        >
          <option value="random">Random Spell</option>
          <option v-for="sp in forgeSpellOptions" :key="sp.id" :value="sp.id">
            {{ sp.label }}
          </option>
        </select>
      </div>

      <UButton
        size="xs"
        color="neutral"
        variant="soft"
        icon="i-material-symbols-refresh"
        class="w-full justify-center font-bold"
        :disabled="!inShop"
        @click="notify(runStore.devResetForgeReroll())"
      >
        Reset Reroll
      </UButton>
    </div>
    </div>

    <!-- Column 2: Combat — Player Manipulation -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 flex flex-col gap-1.5">
      <div class="flex items-center justify-between mb-0.5">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
          Player Manipulation
        </div>
        <span
          v-if="!inCombat"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-400"
        >
          Combat
        </span>
      </div>

      <!-- Set Base Speed -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Speed</span>
          <span v-if="effectiveSpeeds" class="text-[9px] text-emerald-300 font-bold tabular-nums whitespace-nowrap">
            ({{ effectiveSpeeds.playerSpeed }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="playerSpeedInput"
            type="number"
            min="10"
            step="10"
            :disabled="!inCombat"
            class="w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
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

      <!-- Queue Player Turns -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Queue Turns</span>
          <span class="text-[10px] text-sky-300 font-bold tabular-nums">
            ({{ combat?.queuedPlayerTurns ?? 0 }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat || (combat?.queuedPlayerTurns ?? 0) <= 0"
            @click="notify(runStore.devRemoveExtraTurn(1))"
          >
            -1
          </UButton>
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraTurn(1))"
          >
            +1
          </UButton>
          <UButton
            size="xs"
            color="primary"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraTurn(3))"
          >
            +3
          </UButton>
        </div>
      </div>

      <!-- Action Advancing -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1">
        <div class="flex items-center justify-between gap-1.5">
          <div class="flex items-center gap-1 min-w-0">
            <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Advance</span>
            <span class="text-[10px] font-bold tabular-nums text-sky-300 truncate">
              ({{ Math.round(combat?.playerGauge ?? 0) }}%<template v-if="(combat?.playerSpeedSurgeRemaining ?? 0) > 0">
                <span class="text-purple-300"> +{{ Math.round(combat!.playerSpeedSurgeRemaining) }}%</span>
              </template>)
            </span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <input
              v-model.number="actionAdvanceInput"
              type="number"
              min="1"
              step="10"
              :disabled="!inCombat"
              class="w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            >
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-7 justify-center px-0 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devAdvancePlayerGauge(actionAdvanceInput))"
            >
              +
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-7 justify-center px-0 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devRemovePlayerGauge(actionAdvanceInput))"
            >
              -
            </UButton>
          </div>
        </div>
        <div class="grid grid-cols-4 gap-1">
          <UButton
            size="xs"
            color="error"
            variant="outline"
            class="justify-center font-bold px-1"
            :disabled="!inCombat"
            @click="notify(runStore.devRemovePlayerGauge(50))"
          >
            -50%
          </UButton>
          <UButton
            size="xs"
            color="info"
            variant="outline"
            class="justify-center font-bold px-1"
            :disabled="!inCombat"
            @click="notify(runStore.devAdvancePlayerGauge(25))"
          >
            +25%
          </UButton>
          <UButton
            size="xs"
            color="info"
            variant="outline"
            class="justify-center font-bold px-1"
            :disabled="!inCombat"
            @click="notify(runStore.devAdvancePlayerGauge(50))"
          >
            +50%
          </UButton>
          <UButton
            size="xs"
            color="info"
            variant="outline"
            class="justify-center font-bold px-1"
            :disabled="!inCombat"
            @click="notify(runStore.devAdvancePlayerGauge(100))"
          >
            +100%
          </UButton>
        </div>
      </div>

      <!-- Deal HP Damage -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Deal Damage</span>
          <span v-if="hasRun" class="text-[9px] text-slate-400 font-bold tabular-nums whitespace-nowrap">
            ({{ combat?.playerHp ?? runStore.run?.playerHp }}/{{ combat?.playerMaxHp ?? runStore.run?.playerMaxHp }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="playerDamageInput"
            type="number"
            min="1"
            step="1"
            :disabled="!hasRun"
            class="w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
          >
          <UButton
            size="xs"
            color="error"
            variant="soft"
            :disabled="!hasRun"
            @click="notify(runStore.devDealDamageToPlayer(playerDamageInput))"
          >
            Hit
          </UButton>
        </div>
      </div>

      <!-- Aegis -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Aegis</span>
          <span class="text-[10px] text-cyan-300 font-bold tabular-nums">
            ({{ combat?.aegisStacks ?? 0 }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <UButton
            size="xs"
            color="success"
            variant="soft"
            class="w-7 justify-center px-0 font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devGrantAegis(1))"
          >
            +
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="w-7 justify-center px-0 font-bold"
            :disabled="!inCombat || (combat?.aegisStacks ?? 0) <= 0"
            @click="notify(runStore.devGrantAegis(-1))"
          >
            -
          </UButton>
        </div>
      </div>

      <!-- Set Charge -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Charge</span>
          <span class="text-[10px] text-purple-300 font-bold tabular-nums">
            ({{ combat?.charge ?? 0 }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model="chargeInput"
            type="text"
            inputmode="numeric"
            :disabled="!inCombat"
            class="w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
            @blur="onChargeBlur"
            @keydown.enter="($event.target as HTMLInputElement)?.blur()"
          >
          <UButton
            size="xs"
            color="success"
            variant="soft"
            class="w-7 justify-center px-0 font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devSetCharge((combat?.charge ?? 0) + 1))"
          >
            +
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="w-7 justify-center px-0 font-bold"
            :disabled="!inCombat || (combat?.charge ?? 0) <= 0"
            @click="notify(runStore.devSetCharge(Math.max(0, (combat?.charge ?? 0) - 1)))"
          >
            -
          </UButton>
        </div>
      </div>

      <!-- Buffs / Debuffs -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1">
        <div class="text-[11px] font-bold text-slate-200">Buffs / Debuffs</div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-emerald-300 font-semibold">Smoke &amp; Mirrors</span>
          <UButton
            size="xs"
            :color="combat?.smokeActive ? 'success' : 'neutral'"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetPlayerStatus('smoke', !combat?.smokeActive))"
          >
            {{ combat?.smokeActive ? 'ON' : 'OFF' }}
          </UButton>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-purple-300 font-semibold tabular-nums">
            2× Surge ({{ Math.round(combat?.playerSpeedSurgeRemaining ?? 0) }}%)
          </span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.playerSpeedSurgeRemaining ?? 0) <= 0"
              @click="notify(runStore.devSetPlayerStatus('surge', Math.max(0, (combat?.playerSpeedSurgeRemaining ?? 0) - 50)))"
            >
              -
            </UButton>
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devSetPlayerStatus('surge', (combat?.playerSpeedSurgeRemaining ?? 0) + 50))"
            >
              +50
            </UButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-amber-300 font-semibold">Fatigue</span>
          <UButton
            size="xs"
            :color="combat?.fatigueActive ? 'warning' : 'neutral'"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetPlayerStatus('fatigue', !combat?.fatigueActive))"
          >
            {{ combat?.fatigueActive ? 'ON' : 'OFF' }}
          </UButton>
        </div>
      </div>
    </div>

    <!-- Column 3: Combat — Boss Manipulation -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 flex flex-col gap-1.5">
      <div class="flex items-center justify-between mb-0.5">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
          Boss Manipulation
        </div>
        <span
          v-if="!inCombat"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-400"
        >
          Combat
        </span>
      </div>

      <!-- Set Base Speed -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Speed</span>
          <span v-if="effectiveSpeeds" class="text-[9px] text-rose-300 font-bold tabular-nums whitespace-nowrap">
            ({{ effectiveSpeeds.enemySpeed }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="bossSpeedInput"
            type="number"
            min="1"
            step="10"
            :disabled="!inCombat"
            class="w-16 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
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

      <!-- Queue Boss Turns -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <div class="flex items-center gap-1 min-w-0">
          <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Queue Turns</span>
          <span class="text-[10px] text-rose-300 font-bold tabular-nums">
            ({{ combat?.queuedEnemyTurns ?? 0 }})
          </span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat || (combat?.queuedEnemyTurns ?? 0) <= 0"
            @click="notify(runStore.devRemoveExtraBossTurn(1))"
          >
            -1
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraBossTurn(1))"
          >
            +1
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devInsertExtraBossTurn(3))"
          >
            +3
          </UButton>
        </div>
      </div>

      <!-- Set Boss Max HP -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Max HP</span>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="bossMaxHpInput"
            type="number"
            min="1"
            step="100"
            :disabled="!inCombat"
            class="w-20 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
          >
          <UButton
            size="xs"
            color="error"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetBossMaxHp(bossMaxHpInput))"
          >
            Set
          </UButton>
        </div>
      </div>

      <!-- Set Boss Current HP -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Current HP</span>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="bossHpInput"
            type="number"
            min="1"
            step="100"
            :disabled="!inCombat"
            class="w-20 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
          >
          <UButton
            size="xs"
            color="error"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devSetBossHp(bossHpInput))"
          >
            Set
          </UButton>
        </div>
      </div>

      <!-- Deal HP Damage to Boss -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1 flex items-center justify-between gap-1.5">
        <span class="text-[11px] font-bold text-slate-200 whitespace-nowrap">Deal Damage</span>
        <div class="flex items-center gap-1 shrink-0">
          <input
            v-model.number="bossDamageInput"
            type="number"
            min="1"
            step="10"
            :disabled="!inCombat"
            class="w-20 rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
          >
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            :disabled="!inCombat"
            @click="notify(runStore.devDealDamageToBoss(bossDamageInput))"
          >
            Hit
          </UButton>
        </div>
      </div>

      <!-- Boss Debuffs -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1">
        <div class="text-[11px] font-bold text-slate-200">Debuffs</div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-rose-300 font-semibold tabular-nums">
            Misdirection ({{ combat?.misdirectionStacks ?? 0 }})
          </span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.misdirectionStacks ?? 0) <= 0"
              @click="notify(runStore.devSetEnemyDebuff('misdirection', (combat?.misdirectionStacks ?? 0) - 1))"
            >
              -
            </UButton>
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devSetEnemyDebuff('misdirection', (combat?.misdirectionStacks ?? 0) + 1))"
            >
              +
            </UButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-cyan-300 font-semibold tabular-nums">
            Chill ({{ combat?.enemyChillStacks ?? 0 }})
          </span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.enemyChillStacks ?? 0) <= 0"
              @click="notify(runStore.devSetEnemyDebuff('chill', (combat?.enemyChillStacks ?? 0) - 1))"
            >
              -
            </UButton>
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devSetEnemyDebuff('chill', (combat?.enemyChillStacks ?? 0) + 1))"
            >
              +
            </UButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-emerald-300 font-semibold tabular-nums">
            Slow ({{ Math.round((combat?.enemySlowPctUntilNextMove ?? 0) * 100) }}%)
          </span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.enemySlowPctUntilNextMove ?? 0) <= 0"
              @click="notify(runStore.devSetEnemyDebuff('slowPct', (combat?.enemySlowPctUntilNextMove ?? 0) - 0.1))"
            >
              -10%
            </UButton>
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.enemySlowPctUntilNextMove ?? 0) >= 0.8"
              @click="notify(runStore.devSetEnemyDebuff('slowPct', (combat?.enemySlowPctUntilNextMove ?? 0) + 0.1))"
            >
              +10%
            </UButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="text-cyan-200 font-semibold tabular-nums">
            Slow Motion ({{ combat?.enemySlowActionsRemaining ?? 0 }})
          </span>
          <div class="flex items-center gap-1">
            <UButton
              size="xs"
              color="error"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat || (combat?.enemySlowActionsRemaining ?? 0) <= 0"
              @click="notify(runStore.devSetEnemyDebuff('slowActions', (combat?.enemySlowActionsRemaining ?? 0) - 1))"
            >
              -
            </UButton>
            <UButton
              size="xs"
              color="success"
              variant="soft"
              class="w-11 justify-center px-1 font-bold"
              :disabled="!inCombat"
              @click="notify(runStore.devSetEnemyDebuff('slowActions', (combat?.enemySlowActionsRemaining ?? 0) + 1))"
            >
              +
            </UButton>
          </div>
        </div>
      </div>

      <!-- Select Ability -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1">
        <div class="text-[11px] font-bold text-slate-200">Select Ability</div>
        <select
          v-model="bossRuleInput"
          :disabled="!inCombat"
          class="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-semibold text-slate-100 disabled:opacity-50"
          @change="onBossRuleChange"
        >
          <option value="">None (No Rule)</option>
          <optgroup label="Minor Bosses">
            <option v-for="rule in minorBossRules" :key="rule.id" :value="rule.id">
              {{ rule.name }}
            </option>
          </optgroup>
          <optgroup label="Major Bosses">
            <option v-for="rule in majorBossRules" :key="rule.id" :value="rule.id">
              {{ rule.name }}
            </option>
          </optgroup>
        </select>
      </div>
    </div>

    <!-- Column 4: Resources & Flow -->
    <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 flex flex-col gap-2">
      <div class="flex items-center justify-between">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
          Resources &amp; Flow
        </div>
        <span
          v-if="!hasRun"
          class="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-400"
        >
          Run
        </span>
      </div>

      <!-- Coins -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1.5">
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-bold text-slate-200">Coins</span>
          <span class="text-amber-300 font-bold tabular-nums">
            ${{ combat?.coins ?? runStore.run?.coins ?? 0 }}
          </span>
        </div>
        <input
          v-model.number="coinsInput"
          type="number"
          step="10"
          :disabled="!hasRun"
          class="w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs font-bold text-slate-100 tabular-nums disabled:opacity-50"
        >
        <div class="grid grid-cols-2 gap-1">
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            class="justify-center font-bold"
            :disabled="!hasRun"
            @click="notify(runStore.devSetCoins(coinsInput))"
          >
            Set
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="outline"
            class="justify-center font-bold"
            :disabled="!hasRun"
            @click="notify(runStore.devAddCoins(50))"
          >
            +$50
          </UButton>
        </div>
      </div>

      <!-- Flow & Board (1 button per row) -->
      <div class="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1.5 flex flex-col gap-1.5">
        <div class="text-[11px] font-bold text-slate-200">Round Flow &amp; Board</div>
        <div class="flex flex-col gap-1.5">
          <UButton
            size="xs"
            color="success"
            variant="soft"
            class="w-full justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devSkipToRoundClear())"
          >
            Win Combat
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="soft"
            class="w-full justify-center font-bold"
            :disabled="!hasRun"
            @click="notify(runStore.devSkipToShop())"
          >
            Skip to Shop
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            class="w-full justify-center font-bold"
            :disabled="!inCombat"
            @click="notify(runStore.devClearBoard())"
          >
            Clear Board
          </UButton>
          <UButton
            size="xs"
            color="error"
            variant="soft"
            class="w-full justify-center font-bold"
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
