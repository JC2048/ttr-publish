<script setup lang="ts">
import { computed, ref } from 'vue'
import { ENGRAVINGS } from '~/data/engravings'
import { MATERIALS } from '~/data/materials'
import { VOLATILES } from '~/data/volatiles'
import { getPieceUpgrade } from '~/engine/factories'
import type { EngravingId, MaterialId, PieceInstance, VolatileId } from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }]
}>()

const runStore = useRunStore()

const mode = ref<'piece' | 'volatile'>('piece')
const editingHandIndex = ref<number | null>(null)

const baseValue = ref(10)
const bonusBase = ref(0)
const bonusMult = ref(0)
const jadeMult = ref(0)
const wanderingBase = ref(0)
const material = ref<'' | MaterialId>('')
const engraving = ref<'' | EngravingId>('')
const volatileTrait = ref<VolatileId>('smoldering')
const isAnchor = ref(false)
const isVanishing = ref(false)

const hasRun = computed(() => Boolean(runStore.run))
const inCombat = computed(() => runStore.run?.phase === 'COMBAT' && Boolean(runStore.run.combat))
const hand = computed(() => runStore.run?.combat?.hand ?? [])
const volatileTrayCount = computed(() => {
  if (!runStore.run) return 0
  return inCombat.value ? runStore.run.combat!.volatileTray.length : runStore.run.volatileTray.length
})
const trayCap = computed(() => runStore.trayCap)

const availableMaterials = computed(() => {
  if (mode.value === 'volatile') {
    return MATERIALS.filter(m => !getPieceUpgrade(m.id)?.excludeFromVolatile)
  }
  return MATERIALS.filter(m => !getPieceUpgrade(m.id)?.volatileOnly)
})

const availableEngravings = computed(() => {
  if (mode.value === 'volatile') {
    return ENGRAVINGS
  }
  return ENGRAVINGS.filter(e => !getPieceUpgrade(e.id)?.volatileOnly)
})

const selectedMaterialDef = computed(() => (material.value ? getPieceUpgrade(material.value) : null))
const selectedEngravingDef = computed(() => (engraving.value ? getPieceUpgrade(engraving.value) : null))
const selectedVolatileDef = computed(() => (mode.value === 'volatile' ? getPieceUpgrade(volatileTrait.value) : null))

function switchMode(next: 'piece' | 'volatile') {
  mode.value = next
  editingHandIndex.value = null
  if (next === 'piece') {
    if (material.value && getPieceUpgrade(material.value)?.volatileOnly) material.value = ''
    if (engraving.value && getPieceUpgrade(engraving.value)?.volatileOnly) engraving.value = ''
  } else {
    if (material.value && getPieceUpgrade(material.value)?.excludeFromVolatile) material.value = ''
  }
}

function loadHandPiece(index: number, piece: PieceInstance) {
  mode.value = 'piece'
  editingHandIndex.value = index
  baseValue.value = piece.baseValue
  bonusBase.value = piece.bonusBase
  bonusMult.value = piece.bonusMult
  jadeMult.value = piece.jadeMult ?? 0
  wanderingBase.value = piece.wanderingBase ?? 0
  material.value = piece.material ?? ''
  engraving.value = piece.engraving ?? ''
  isAnchor.value = Boolean(piece.isAnchor)
  isVanishing.value = Boolean(piece.isVanishing)
}

function resetToNewPiece() {
  editingHandIndex.value = null
  baseValue.value = runStore.effectiveConfig.basePieceValue
  bonusBase.value = 0
  bonusMult.value = 0
  jadeMult.value = 0
  wanderingBase.value = 0
  material.value = ''
  engraving.value = ''
  isAnchor.value = false
  isVanishing.value = false
}

function buildConfig() {
  return {
    isVolatile: mode.value === 'volatile',
    baseValue: Number(baseValue.value) || 0,
    bonusBase: Number(bonusBase.value) || 0,
    bonusMult: Number(bonusMult.value) || 0,
    jadeMult: Number(jadeMult.value) || 0,
    wanderingBase: Number(wanderingBase.value) || 0,
    material: material.value || undefined,
    engraving: engraving.value || undefined,
    volatileTrait: mode.value === 'volatile' ? volatileTrait.value : undefined,
    isAnchor: isAnchor.value,
    isVanishing: isVanishing.value
  }
}

function onSubmit() {
  const cfg = buildConfig()
  if (mode.value === 'volatile') {
    emit('feedback', runStore.devAddVolatileToTray(cfg))
    return
  }
  if (editingHandIndex.value !== null) {
    emit('feedback', runStore.devUpdateHandPiece(editingHandIndex.value, cfg))
    return
  }
  emit('feedback', runStore.devAddPieceToBag(cfg))
}

function formatPieceLabel(p: PieceInstance): string {
  const parts: string[] = [`B${p.baseValue + p.bonusBase + (p.wanderingBase ?? 0)}`]
  if (p.material) parts.push(p.material)
  if (p.engraving) parts.push(p.engraving)
  return parts.join(' · ')
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- Mode & Hand Strip -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
      <div class="flex items-center gap-2">
        <UButton
          size="xs"
          :color="mode === 'piece' ? 'warning' : 'neutral'"
          :variant="mode === 'piece' ? 'solid' : 'soft'"
          @click="switchMode('piece')"
        >
          Standard Piece
        </UButton>
        <UButton
          size="xs"
          :color="mode === 'volatile' ? 'warning' : 'neutral'"
          :variant="mode === 'volatile' ? 'solid' : 'soft'"
          @click="switchMode('volatile')"
        >
          Volatile ({{ volatileTrayCount }}/{{ trayCap }})
        </UButton>
      </div>

      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-material-symbols-restart-alt"
        @click="resetToNewPiece"
      >
        Reset Form
      </UButton>
    </div>

    <!-- Clickable Hand Strip (Edit Hand Piece directly in combat) -->
    <div
      v-if="inCombat && mode === 'piece'"
      class="rounded-xl border border-sky-500/30 bg-sky-950/15 px-3 py-2 flex flex-col gap-1.5"
    >
      <div class="flex items-center justify-between text-[11px]">
        <span class="font-extrabold uppercase tracking-wider text-sky-300">
          Click a Hand Piece to Edit Directly
        </span>
        <UButton
          v-if="editingHandIndex !== null"
          size="xs"
          color="neutral"
          variant="soft"
          @click="editingHandIndex = null"
        >
          Switch back to Add to Bag
        </UButton>
      </div>
      <div class="grid grid-cols-4 gap-2">
        <button
          v-for="(piece, idx) in hand"
          :key="idx"
          type="button"
          :disabled="!piece"
          class="rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          :class="editingHandIndex === idx
            ? 'border-amber-400 bg-amber-950/40 text-amber-100'
            : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-sky-400/60'"
          @click="piece && loadHandPiece(idx, piece)"
        >
          <div class="text-[10px] font-extrabold uppercase text-slate-400">Hand #{{ idx + 1 }}</div>
          <div class="text-[11px] font-bold truncate">
            {{ piece ? formatPieceLabel(piece) : 'Empty' }}
          </div>
        </button>
      </div>
    </div>

    <!-- Main Configurator Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <!-- Left: Stats & Growth -->
      <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2.5">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
          Stats &amp; Growth
        </div>

        <div class="grid grid-cols-3 gap-2">
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Base Score</span>
            <input
              v-model.number="baseValue"
              type="number"
              min="0"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            >
          </label>
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Bonus Base</span>
            <input
              v-model.number="bonusBase"
              type="number"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            >
          </label>
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Bonus Mult</span>
            <input
              v-model.number="bonusMult"
              type="number"
              step="0.5"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            >
          </label>
        </div>

        <!-- Jade Growth Stage -->
        <div
          class="rounded-lg border p-2 flex flex-col gap-1.5"
          :class="material === 'jade' || material === 'clear_jade'
            ? 'border-emerald-500/50 bg-emerald-950/20'
            : 'border-slate-800 bg-slate-900/50'"
        >
          <div class="flex items-center justify-between text-[11px]">
            <span class="font-bold text-emerald-300">Jade Growth (+Mult)</span>
            <span class="text-[10px] text-slate-400 tabular-nums">
              Stage: {{ Math.round(jadeMult / 0.5) }} (+{{ jadeMult }} Mult)
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <input
              v-model.number="jadeMult"
              type="number"
              min="0"
              step="0.5"
              class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            >
            <button
              v-for="preset in [0, 0.5, 1, 2.5, 5]"
              :key="preset"
              type="button"
              class="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 cursor-pointer"
              @click="jadeMult = preset"
            >
              +{{ preset }}
            </button>
          </div>
        </div>

        <!-- Wandering Growth -->
        <div
          class="rounded-lg border p-2 flex items-center justify-between gap-2"
          :class="engraving === 'wandering'
            ? 'border-sky-500/50 bg-sky-950/20'
            : 'border-slate-800 bg-slate-900/50'"
        >
          <span class="text-[11px] font-bold text-sky-300">Wandering Growth (+Base)</span>
          <input
            v-model.number="wanderingBase"
            type="number"
            min="0"
            step="5"
            class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
          >
        </div>

        <!-- Flags -->
        <div class="flex items-center gap-4 pt-1 text-xs text-slate-300">
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input v-model="isAnchor" type="checkbox" class="accent-amber-400">
            <span>Anchor Piece</span>
          </label>
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input v-model="isVanishing" type="checkbox" class="accent-amber-400">
            <span>Vanishing</span>
          </label>
        </div>
      </div>

      <!-- Right: Upgrades & Preview -->
      <div class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2.5">
        <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
          Upgrades &amp; Traits
        </div>

        <label class="flex flex-col gap-1 text-[10px] text-slate-400">
          <span>Material</span>
          <select
            v-model="material"
            class="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-100"
          >
            <option value="">None</option>
            <option v-for="m in availableMaterials" :key="m.id" :value="m.id">
              {{ m.name }} — {{ m.category }}
            </option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-[10px] text-slate-400">
          <span>Engraving</span>
          <select
            v-model="engraving"
            class="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-100"
          >
            <option value="">None</option>
            <option v-for="e in availableEngravings" :key="e.id" :value="e.id">
              {{ e.name }} — {{ e.category }}
            </option>
          </select>
        </label>

        <label v-if="mode === 'volatile'" class="flex flex-col gap-1 text-[10px] text-slate-400">
          <span>Volatile Trait</span>
          <select
            v-model="volatileTrait"
            class="rounded-lg border border-amber-500/50 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-200"
          >
            <option v-for="v in VOLATILES" :key="v.id" :value="v.id">
              {{ v.name }}
            </option>
          </select>
        </label>

        <!-- Summary Preview -->
        <div class="mt-auto rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-[11px] text-slate-300 flex flex-col gap-1">
          <div class="font-bold text-slate-100 flex items-center justify-between">
            <span>
              {{ mode === 'volatile' ? `Volatile (${selectedVolatileDef?.name ?? volatileTrait})` : (editingHandIndex !== null ? `Editing Hand #${editingHandIndex + 1}` : 'New Bag Piece') }}
            </span>
            <span class="text-sky-300 tabular-nums">
              Base {{ baseValue + bonusBase + wanderingBase }}
              <template v-if="bonusMult + jadeMult !== 0"> · +{{ Number((bonusMult + jadeMult).toFixed(2)) }} Mult</template>
            </span>
          </div>
          <div class="text-[10px] text-slate-400">
            Material: <strong class="text-slate-200">{{ selectedMaterialDef?.name ?? 'None' }}</strong>
            · Engraving: <strong class="text-slate-200">{{ selectedEngravingDef?.name ?? 'None' }}</strong>
          </div>
        </div>

        <UButton
          size="sm"
          color="warning"
          variant="solid"
          class="justify-center font-extrabold"
          :disabled="!hasRun || (mode === 'volatile' && volatileTrayCount >= trayCap)"
          @click="onSubmit"
        >
          <template v-if="mode === 'volatile'">
            Add Volatile to Tray ({{ volatileTrayCount }}/{{ trayCap }})
          </template>
          <template v-else-if="editingHandIndex !== null">
            Apply Edits to Hand #{{ editingHandIndex + 1 }}
          </template>
          <template v-else>
            Add Piece to Bag{{ inCombat ? ' & Draw Pile' : '' }}
          </template>
        </UButton>
      </div>
    </div>
  </div>
</template>
