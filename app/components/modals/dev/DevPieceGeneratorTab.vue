<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ENGRAVINGS } from "~/data/engravings";
import { MATERIALS } from "~/data/materials";
import { getPieceUpgrade } from "~/engine/factories";
import type { EngravingId, MaterialId, PieceInstance } from "~/engine/types";
import { useRunStore } from "~/stores/useRunStore";

type DevPieceZone = "hand" | "draw" | "discard" | "board" | "bag";

interface PieceEntry {
  zone: DevPieceZone;
  label: string;
  piece: PieceInstance;
}

const emit = defineEmits<{
  feedback: [payload: { ok: boolean; message: string }];
}>();

const runStore = useRunStore();

const activeZone = ref<DevPieceZone>("hand");
const editingTarget = ref<{
  zone: DevPieceZone;
  uid: string;
  label: string;
} | null>(null);

const baseValue = ref(10);
const bonusBase = ref(0);
const bonusMult = ref(0);
const jadeMult = ref(0);
const wanderingBase = ref(0);
const material = ref<"" | MaterialId>("");
const engraving = ref<"" | EngravingId>("");
const isVanishing = ref(false);
const obsidianSurviveUsed = ref(false);

const isJadeMaterial = computed(
  () => material.value === "jade" || material.value === "clear_jade",
);
const isWanderingEngraving = computed(() => engraving.value === "wandering");

const hasRun = computed(() => Boolean(runStore.run));
const inCombat = computed(
  () => runStore.run?.phase === "COMBAT" && Boolean(runStore.run.combat),
);
const inShop = computed(
  () => runStore.run?.phase === "SHOP" && Boolean(runStore.run.shop),
);

watch(
  [inCombat, inShop],
  ([combatNow, shopNow]) => {
    if (combatNow) {
      if (activeZone.value === "bag") activeZone.value = "hand";
    } else if (shopNow) {
      if (activeZone.value !== "hand" && activeZone.value !== "bag") {
        activeZone.value = "hand";
      }
      if (
        editingTarget.value &&
        editingTarget.value.zone !== "hand" &&
        editingTarget.value.zone !== "bag"
      ) {
        editingTarget.value = null;
      }
    } else {
      activeZone.value = "bag";
      if (editingTarget.value && editingTarget.value.zone !== "bag") {
        editingTarget.value = null;
      }
    }
  },
  { immediate: true },
);

const availableMaterials = computed(() =>
  MATERIALS.filter((m) => !getPieceUpgrade(m.id)?.volatileOnly),
);

const availableEngravings = computed(() =>
  ENGRAVINGS.filter((e) => !getPieceUpgrade(e.id)?.volatileOnly),
);

const selectedMaterialDef = computed(() =>
  material.value ? getPieceUpgrade(material.value) : null,
);
const selectedEngravingDef = computed(() =>
  engraving.value ? getPieceUpgrade(engraving.value) : null,
);

function sortPiecesShallow(list: PieceInstance[]): PieceInstance[] {
  return [...list].sort((a, b) => {
    const aMat = a.material ?? "";
    const bMat = b.material ?? "";
    const aEng = a.engraving ?? "";
    const bEng = b.engraving ?? "";
    const aUp = Boolean(aMat || aEng);
    const bUp = Boolean(bMat || bEng);
    if (aUp !== bUp) return aUp ? -1 : 1;
    const matCmp = aMat.localeCompare(bMat);
    if (matCmp !== 0) return matCmp;
    const engCmp = aEng.localeCompare(bEng);
    if (engCmp !== 0) return engCmp;
    return a.uid.localeCompare(b.uid);
  });
}

const zoneCounts = computed(() => {
  const run = runStore.run;
  if (!run) {
    return { hand: 0, draw: 0, board: 0, discard: 0, bag: 0 };
  }
  if (inCombat.value && run.combat) {
    const c = run.combat;
    return {
      hand: c.hand.filter((p): p is PieceInstance => p !== null).length,
      draw: c.drawPile.length,
      board: c.grid.filter(
        (p): p is PieceInstance => p !== null && p.owner === "player",
      ).length,
      discard: c.discardPile.length,
      bag: run.permanentBag.length,
    };
  }
  if (inShop.value && run.shop) {
    const onHandUids = new Set(run.shop.previewHand.map((p) => p.uid));
    return {
      hand: run.shop.previewHand.length,
      draw: 0,
      board: 0,
      discard: 0,
      bag: run.permanentBag.filter((p) => !onHandUids.has(p.uid)).length,
    };
  }
  return {
    hand: 0,
    draw: 0,
    board: 0,
    discard: 0,
    bag: run.permanentBag.length,
  };
});

const zoneEntries = computed<PieceEntry[]>(() => {
  const run = runStore.run;
  if (!run) return [];

  if (inCombat.value && run.combat) {
    const c = run.combat;
    if (activeZone.value === "hand") {
      const list: PieceEntry[] = [];
      c.hand.forEach((p, idx) => {
        if (p) list.push({ zone: "hand", label: `Hand #${idx + 1}`, piece: p });
      });
      return list;
    }
    if (activeZone.value === "draw") {
      return sortPiecesShallow(c.drawPile).map((p, idx) => ({
        zone: "draw",
        label: `Bag #${idx + 1}`,
        piece: p,
      }));
    }
    if (activeZone.value === "board") {
      const list: PieceEntry[] = [];
      c.grid.forEach((p, idx) => {
        if (p && p.owner === "player") {
          list.push({ zone: "board", label: `Cell #${idx}`, piece: p });
        }
      });
      return list;
    }
    if (activeZone.value === "discard") {
      return sortPiecesShallow(c.discardPile).map((p, idx) => ({
        zone: "discard",
        label: `Disc #${idx + 1}`,
        piece: p,
      }));
    }
  }

  if (inShop.value && run.shop) {
    if (activeZone.value === "hand") {
      return run.shop.previewHand.map((p, idx) => ({
        zone: "hand" as const,
        label: `Hand #${idx + 1}`,
        piece: p,
      }));
    }
    const onHandUids = new Set(run.shop.previewHand.map((p) => p.uid));
    return sortPiecesShallow(
      run.permanentBag.filter((p) => !onHandUids.has(p.uid)),
    ).map((p, idx) => ({
      zone: "bag" as const,
      label: `Piece #${idx + 1}`,
      piece: p,
    }));
  }

  return sortPiecesShallow(run.permanentBag).map((p, idx) => ({
    zone: "bag",
    label: `Piece #${idx + 1}`,
    piece: p,
  }));
});

function loadPieceForEdit(entry: PieceEntry) {
  editingTarget.value = {
    zone: entry.zone,
    uid: entry.piece.uid,
    label: entry.label,
  };
  baseValue.value = entry.piece.baseValue;
  bonusBase.value = entry.piece.bonusBase;
  bonusMult.value = entry.piece.bonusMult;
  jadeMult.value = entry.piece.jadeMult ?? 0;
  wanderingBase.value = entry.piece.wanderingBase ?? 0;
  material.value = entry.piece.material ?? "";
  engraving.value = entry.piece.engraving ?? "";
  isVanishing.value = Boolean(entry.piece.isVanishing);
  obsidianSurviveUsed.value = Boolean(entry.piece.obsidianSurviveUsed);
}

function resetToNewPiece() {
  editingTarget.value = null;
  baseValue.value = runStore.effectiveConfig.basePieceValue;
  bonusBase.value = 0;
  bonusMult.value = 0;
  jadeMult.value = 0;
  wanderingBase.value = 0;
  material.value = "";
  engraving.value = "";
  isVanishing.value = false;
  obsidianSurviveUsed.value = false;
}

function buildConfig() {
  return {
    isVolatile: false,
    baseValue: Number(baseValue.value) || 0,
    bonusBase: Number(bonusBase.value) || 0,
    bonusMult: Number(bonusMult.value) || 0,
    jadeMult: isJadeMaterial.value ? Number(jadeMult.value) || 0 : 0,
    wanderingBase: isWanderingEngraving.value
      ? Number(wanderingBase.value) || 0
      : 0,
    material: material.value || undefined,
    engraving: engraving.value || undefined,
    isVanishing: isVanishing.value,
    obsidianSurviveUsed: obsidianSurviveUsed.value,
  };
}

function onSubmit() {
  const cfg = buildConfig();
  if (editingTarget.value) {
    const res = runStore.devUpdatePiece(
      editingTarget.value.zone,
      editingTarget.value.uid,
      cfg,
    );
    emit("feedback", res);
    return;
  }
  emit("feedback", runStore.devAddPieceToBag(cfg));
}

function onDuplicate(entry: PieceEntry) {
  emit("feedback", runStore.devDuplicatePiece(entry.zone, entry.piece.uid));
}

function onDelete(entry: PieceEntry) {
  const res = runStore.devDeletePiece(entry.zone, entry.piece.uid);
  if (res.ok && editingTarget.value?.uid === entry.piece.uid) {
    editingTarget.value = null;
  }
  emit("feedback", res);
}

function formatPieceSummary(p: PieceInstance): string {
  const totalBase = p.baseValue + p.bonusBase + (p.wanderingBase ?? 0);
  const totalMult = Number((p.bonusMult + (p.jadeMult ?? 0)).toFixed(2));
  const parts: string[] = [`B${totalBase}`];
  if (totalMult !== 0) parts.push(`${totalMult > 0 ? "+" : ""}${totalMult}M`);
  if (p.material) parts.push(getPieceUpgrade(p.material)?.name ?? p.material);
  if (p.engraving)
    parts.push(getPieceUpgrade(p.engraving)?.name ?? p.engraving);
  return parts.join(" · ");
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- Top Bar -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2"
    >
      <div class="flex items-center gap-2 text-xs">
        <span class="font-extrabold uppercase tracking-wider text-slate-300">
          Standard Piece Generator &amp; Edit Bag
        </span>
        <span
          v-if="editingTarget"
          class="rounded border border-amber-400/50 bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-200"
        >
          Editing {{ editingTarget.label }}
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <UButton
          v-if="editingTarget"
          size="xs"
          color="neutral"
          variant="soft"
          @click="editingTarget = null"
        >
          Switch back to Add New Piece
        </UButton>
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
    </div>

    <!-- Edit Bag Section -->
    <div
      v-if="hasRun"
      class="rounded-xl border border-sky-500/30 bg-sky-950/15 px-3 py-2 flex flex-col gap-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <template v-if="inCombat">
            <UButton
              size="xs"
              :color="activeZone === 'hand' ? 'info' : 'neutral'"
              :variant="activeZone === 'hand' ? 'solid' : 'soft'"
              @click="activeZone = 'hand'"
            >
              Hand ({{ zoneCounts.hand }})
            </UButton>
            <UButton
              size="xs"
              :color="activeZone === 'draw' ? 'info' : 'neutral'"
              :variant="activeZone === 'draw' ? 'solid' : 'soft'"
              @click="activeZone = 'draw'"
            >
              In Bag ({{ zoneCounts.draw }})
            </UButton>
            <UButton
              size="xs"
              :color="activeZone === 'board' ? 'info' : 'neutral'"
              :variant="activeZone === 'board' ? 'solid' : 'soft'"
              @click="activeZone = 'board'"
            >
              On Board ({{ zoneCounts.board }})
            </UButton>
            <UButton
              size="xs"
              :color="activeZone === 'discard' ? 'info' : 'neutral'"
              :variant="activeZone === 'discard' ? 'solid' : 'soft'"
              @click="activeZone = 'discard'"
            >
              Discard ({{ zoneCounts.discard }})
            </UButton>
          </template>
          <template v-else-if="inShop">
            <UButton
              size="xs"
              :color="activeZone === 'hand' ? 'info' : 'neutral'"
              :variant="activeZone === 'hand' ? 'solid' : 'soft'"
              @click="activeZone = 'hand'"
            >
              On Hand ({{ zoneCounts.hand }})
            </UButton>
            <UButton
              size="xs"
              :color="activeZone === 'bag' ? 'info' : 'neutral'"
              :variant="activeZone === 'bag' ? 'solid' : 'soft'"
              @click="activeZone = 'bag'"
            >
              In Bag ({{ zoneCounts.bag }})
            </UButton>
          </template>
          <span
            v-else
            class="text-[11px] font-extrabold uppercase tracking-wider text-sky-300"
          >
            Permanent Bag ({{ zoneCounts.bag }})
          </span>
        </div>

        <span class="text-[10px] text-slate-400">
          Click to edit · Delete bypasses bag floor ({{
            runStore.effectiveConfig.minBagFloor
          }})
        </span>
      </div>

      <div
        v-if="zoneEntries.length > 0"
        class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1"
      >
        <div
          v-for="entry in zoneEntries"
          :key="`${entry.zone}-${entry.piece.uid}`"
          class="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors cursor-pointer"
          :class="
            editingTarget?.uid === entry.piece.uid
              ? 'border-amber-400 bg-amber-950/40 text-amber-100'
              : 'border-slate-700 bg-slate-900/75 text-slate-200 hover:border-sky-400/60'
          "
          @click="loadPieceForEdit(entry)"
        >
          <div class="min-w-0 flex-1">
            <div
              class="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-slate-400"
            >
              <span>{{ entry.label }}</span>
              <span v-if="entry.piece.isVolatile" class="text-orange-300"
                >Volatile</span
              >
              <span v-if="entry.piece.isAnchor" class="text-amber-300"
                >Anchor</span
              >
              <span v-if="entry.piece.isVanishing" class="text-fuchsia-300"
                >Vanishing</span
              >
              <span v-if="entry.piece.obsidianSurviveUsed" class="text-slate-300"
                >HG Used</span
              >
            </div>
            <div class="text-[11px] font-bold truncate">
              {{ formatPieceSummary(entry.piece) }}
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0" @click.stop>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-content-copy"
              title="Duplicate piece to Bag"
              @click="onDuplicate(entry)"
            />
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-material-symbols-delete"
              title="Delete piece"
              @click="onDelete(entry)"
            />
          </div>
        </div>
      </div>

      <div v-else class="text-[11px] text-slate-500 italic py-1">
        No pieces in this zone.
      </div>
    </div>

    <!-- Main Configurator Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <!-- Left: Stats & Growth -->
      <div
        class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2.5"
      >
        <div
          class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400"
        >
          Stats &amp; Growth
        </div>

        <div class="grid grid-cols-3 gap-2">
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Base Damage</span>
            <input
              v-model.number="baseValue"
              type="number"
              min="0"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            />
          </label>
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Bonus Base</span>
            <input
              v-model.number="bonusBase"
              type="number"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            />
          </label>
          <label class="flex flex-col gap-1 text-[10px] text-slate-400">
            <span>Bonus Mult</span>
            <input
              v-model.number="bonusMult"
              type="number"
              step="0.5"
              class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums"
            />
          </label>
        </div>

        <!-- Jade Growth Stage -->
        <div
          class="rounded-lg border p-2 flex flex-col gap-1.5 transition-opacity"
          :class="
            isJadeMaterial
              ? 'border-emerald-500/50 bg-emerald-950/20'
              : 'border-slate-800 bg-slate-900/50 opacity-50'
          "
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
              :disabled="!isJadeMaterial"
              class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:cursor-not-allowed"
            />
            <button
              v-for="preset in [0, 0.5, 1, 2.5, 5]"
              :key="preset"
              type="button"
              :disabled="!isJadeMaterial"
              class="rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 cursor-pointer disabled:cursor-not-allowed disabled:hover:bg-slate-900"
              @click="jadeMult = preset"
            >
              +{{ preset }}
            </button>
          </div>
        </div>

        <!-- Wandering Growth -->
        <div
          class="rounded-lg border p-2 flex items-center justify-between gap-2 transition-opacity"
          :class="
            isWanderingEngraving
              ? 'border-sky-500/50 bg-sky-950/20'
              : 'border-slate-800 bg-slate-900/50 opacity-50'
          "
        >
          <span class="text-[11px] font-bold text-sky-300"
            >Wandering Growth (+Base)</span
          >
          <input
            v-model.number="wanderingBase"
            type="number"
            min="0"
            step="5"
            :disabled="!isWanderingEngraving"
            class="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100 tabular-nums disabled:cursor-not-allowed"
          />
        </div>

        <!-- Flags -->
        <div class="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input
              v-model="isVanishing"
              type="checkbox"
              class="accent-amber-400"
            />
            <span>Vanishing</span>
          </label>
          <label class="flex items-center gap-1.5 cursor-pointer">
            <input
              v-model="obsidianSurviveUsed"
              type="checkbox"
              class="accent-amber-400"
            />
            <span>Obsidian Hourglass Used</span>
            <span
              class="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
              :class="
                obsidianSurviveUsed
                  ? 'bg-slate-800 text-slate-400'
                  : 'bg-cyan-950/70 text-cyan-300'
              "
            >
              {{ obsidianSurviveUsed ? "Spent" : "Intact" }}
            </span>
          </label>
        </div>
      </div>

      <!-- Right: Upgrades & Preview -->
      <div
        class="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2.5"
      >
        <div
          class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400"
        >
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

        <!-- Summary Preview -->
        <div
          class="mt-auto rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-[11px] text-slate-300 flex flex-col gap-1"
        >
          <div
            class="font-bold text-slate-100 flex items-center justify-between"
          >
            <span>
              {{
                editingTarget
                  ? `Editing ${editingTarget.label}`
                  : "New Bag Piece"
              }}
            </span>
            <span class="text-sky-300 tabular-nums">
              Base
              {{ baseValue + bonusBase + (isWanderingEngraving ? wanderingBase : 0) }}
              <template
                v-if="bonusMult + (isJadeMaterial ? jadeMult : 0) !== 0"
              >
                · +{{
                  Number(
                    (bonusMult + (isJadeMaterial ? jadeMult : 0)).toFixed(2),
                  )
                }}
                Mult</template
              >
            </span>
          </div>
          <div class="text-[10px] text-slate-400">
            Material:
            <strong class="text-slate-200">{{
              selectedMaterialDef?.name ?? "None"
            }}</strong>
            · Engraving:
            <strong class="text-slate-200">{{
              selectedEngravingDef?.name ?? "None"
            }}</strong>
          </div>
        </div>

        <UButton
          size="sm"
          color="warning"
          variant="solid"
          class="justify-center font-extrabold"
          :disabled="!hasRun"
          @click="onSubmit"
        >
          <template v-if="editingTarget">
            Apply Edits to {{ editingTarget.label }}
          </template>
          <template v-else>
            Add Piece to Bag{{ inCombat ? " & Draw Pile" : "" }}
          </template>
        </UButton>
      </div>
    </div>
  </div>
</template>
