<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { computed, ref } from "vue";
import { buildGridKeyMappings } from "~/composables/useGridKeyMap";
import {
  SAVE_CODEC_VERSION,
  SAVE_FORMAT,
  decodeSavePayload,
  encodeSavePayload,
  type SavePayload,
} from "~/engine/saveCodec";
import type { CellIndex, GridKeyLayout } from "~/engine/types";
import {
  hydrateMetaSave,
  summarizeCompendiumUnlocks,
  useMetaStore,
  type MetaSaveData,
  type PlaybackSpeed,
} from "~/stores/useMetaStore";
import { useRunStore } from "~/stores/useRunStore";

type SavePanelMode = "idle" | "export" | "import";

interface SavePreviewStats {
  unlockedCount: number;
  totalCount: number;
  unlockPercent: number;
  maxRound: number;
  runLabel: string;
  lastUpdatedLabel: string;
}

const open = defineModel<boolean>("open", { default: false });
const metaStore = useMetaStore();
const runStore = useRunStore();
const compendiumOpen = ref(false);

const savePanelMode = ref<SavePanelMode>("idle");
const exportedSave = ref("");
const importSaveText = ref("");
const saveFeedback = ref<string | null>(null);
const saveError = ref<string | null>(null);
const importConfirmOpen = ref(false);
const clearConfirmOpen = ref(false);
const pendingImport = ref<SavePayload | null>(null);
const exportPanelRef = ref<HTMLElement | null>(null);

const { copy, copied, isSupported: clipboardSupported } = useClipboard();

const speedOptions: readonly PlaybackSpeed[] = ["1x", "2x", "4x"];

const layoutOptions: readonly {
  id: GridKeyLayout;
  label: string;
  desc: string;
}[] = [
  { id: "default", label: "Default", desc: "1-2-3 / 4-5-6 / 7-8-9" },
  { id: "numpad", label: "Numpad", desc: "7-8-9 / 4-5-6 / 1-2-3" },
  { id: "magic_square", label: "Magic Square", desc: "4-9-2 / 3-5-7 / 8-1-6" },
  { id: "chaotic", label: "Chaotic", desc: "Seeded random 1-9" },
];

const previewDigits = computed(() => {
  const { cellToDigit } = buildGridKeyMappings(
    metaStore.meta.gridKeyLayout,
    runStore.run?.chaoticGridKeyMap,
  );
  return Array.from({ length: 9 }, (_, i) => cellToDigit[i as CellIndex]);
});

function formatLastUpdated(value: string | null | undefined): string {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function previewFromMeta(meta: MetaSaveData, runRound: number | null): SavePreviewStats {
  const hydrated = hydrateMetaSave(meta);
  const unlocks = summarizeCompendiumUnlocks(hydrated);
  return {
    unlockedCount: unlocks.unlockedCount,
    totalCount: unlocks.totalCount,
    unlockPercent: unlocks.percent,
    maxRound: hydrated.stats.maxRoundAchieved,
    runLabel: runRound === null ? "None" : `R${runRound}`,
    lastUpdatedLabel: formatLastUpdated(hydrated.lastUpdatedAt),
  };
}

const currentSavePreview = computed(() =>
  previewFromMeta(
    metaStore.snapshotMetaForExport(),
    runStore.getExportableRun()?.round ?? null,
  ),
);

const importDecode = computed(() => {
  if (savePanelMode.value !== "import") return null;
  if (!importSaveText.value.trim()) return null;
  return decodeSavePayload(importSaveText.value);
});

const incomingSavePreview = computed(() => {
  const decoded = importDecode.value;
  if (!decoded?.ok) return null;
  return previewFromMeta(decoded.payload.meta, decoded.payload.run?.round ?? null);
});

const pendingImportPreview = computed(() => {
  if (!pendingImport.value) return null;
  return previewFromMeta(
    pendingImport.value.meta,
    pendingImport.value.run?.round ?? null,
  );
});

function clearSaveMessages() {
  saveFeedback.value = null;
  saveError.value = null;
}

function openExportPanel() {
  clearSaveMessages();
  importConfirmOpen.value = false;
  pendingImport.value = null;
  savePanelMode.value = "export";
  try {
    exportedSave.value = encodeSavePayload({
      format: SAVE_FORMAT,
      version: SAVE_CODEC_VERSION,
      exportedAt: new Date().toISOString(),
      meta: metaStore.snapshotMetaForExport(),
      run: runStore.getExportableRun(),
    });
  } catch {
    exportedSave.value = "";
    saveError.value = "Could not export the current save.";
  }
}

function openImportPanel() {
  clearSaveMessages();
  importConfirmOpen.value = false;
  pendingImport.value = null;
  savePanelMode.value = "import";
}

function selectAllExport() {
  const textarea = exportPanelRef.value?.querySelector("textarea");
  if (!textarea) return;
  textarea.focus();
  textarea.select();
}

async function copyExport() {
  if (!exportedSave.value) return;
  clearSaveMessages();
  try {
    if (clipboardSupported.value) {
      await copy(exportedSave.value);
    } else {
      await navigator.clipboard.writeText(exportedSave.value);
    }
    saveFeedback.value = "Save copied to clipboard.";
  } catch {
    selectAllExport();
    saveError.value = "Could not copy automatically. The string is selected.";
  }
}

function requestImport() {
  clearSaveMessages();
  const decoded = decodeSavePayload(importSaveText.value);
  if (!decoded.ok) {
    saveError.value = decoded.error;
    return;
  }
  pendingImport.value = decoded.payload;
  importConfirmOpen.value = true;
}

function cancelImport() {
  importConfirmOpen.value = false;
  pendingImport.value = null;
}

function cancelImportPanel() {
  importSaveText.value = "";
  pendingImport.value = null;
  importConfirmOpen.value = false;
  clearSaveMessages();
}

function confirmImport() {
  const payload = pendingImport.value;
  if (!payload) return;
  metaStore.applyImportedMeta(payload.meta);
  runStore.applyImportedRun(payload.run);
  runStore.returnToTitle();
  importConfirmOpen.value = false;
  pendingImport.value = null;
  importSaveText.value = "";
  exportedSave.value = "";
  savePanelMode.value = "idle";
  open.value = false;
}

function requestClearSave() {
  clearSaveMessages();
  importConfirmOpen.value = false;
  pendingImport.value = null;
  clearConfirmOpen.value = true;
}

function cancelClearSave() {
  clearConfirmOpen.value = false;
}

function confirmClearSave() {
  metaStore.resetAllSavedData();
  runStore.clearSavedRun();
  runStore.returnToTitle();
  clearConfirmOpen.value = false;
  importSaveText.value = "";
  exportedSave.value = "";
  savePanelMode.value = "idle";
  saveFeedback.value = null;
  saveError.value = null;
  open.value = false;
}
</script>

<template>
  <UModal v-model:open="open" title="Options">
    <template #body>
      <div class="flex flex-col gap-4">
        <!-- Playback Speed -->
        <div>
          <div
            class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2"
          >
            Playback Speed
          </div>
          <div class="grid grid-cols-3 gap-2">
            <UButton
              v-for="spd in speedOptions"
              :key="spd"
              size="sm"
              :color="
                metaStore.meta.playbackSpeed === spd ? 'primary' : 'neutral'
              "
              :variant="
                metaStore.meta.playbackSpeed === spd ? 'solid' : 'outline'
              "
              class="justify-center font-bold uppercase"
              @click="metaStore.setPlaybackSpeed(spd)"
            >
              {{ spd }}
            </UButton>
          </div>
        </div>

        <!-- Audio -->
        <div
          class="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
        >
          <div class="text-xs font-bold text-slate-200">Sound Effects</div>
          <UButton
            size="xs"
            :color="metaStore.meta.muted ? 'neutral' : 'primary'"
            variant="soft"
            :icon="
              metaStore.meta.muted
                ? 'i-material-symbols-volume-off'
                : 'i-material-symbols-volume-up'
            "
            @click="metaStore.toggleMute()"
          >
            {{ metaStore.meta.muted ? "Muted" : "SFX On" }}
          </UButton>
        </div>

        <!-- Save Data -->
        <div class="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 flex flex-col gap-2.5">
          <div>
            <div class="text-xs font-bold text-slate-200">Save Data</div>
            <div class="text-[10px] text-slate-400">
              Export or import meta progress and the in-progress run as a base64 string.
            </div>
          </div>
          <div class="flex items-center gap-2">
            <UButton
              size="xs"
              :color="savePanelMode === 'export' ? 'primary' : 'neutral'"
              :variant="savePanelMode === 'export' ? 'solid' : 'soft'"
              icon="i-material-symbols-upload"
              @click="openExportPanel"
            >
              Export Save
            </UButton>
            <UButton
              size="xs"
              :color="savePanelMode === 'import' ? 'primary' : 'neutral'"
              :variant="savePanelMode === 'import' ? 'solid' : 'soft'"
              icon="i-material-symbols-download"
              @click="openImportPanel"
            >
              Import Save
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="soft"
              icon="i-material-symbols-delete"
              @click="requestClearSave"
            >
              Clear Save
            </UButton>
          </div>

          <div v-if="savePanelMode === 'export'" ref="exportPanelRef" class="flex flex-col gap-2">
            <UTextarea
              :model-value="exportedSave"
              readonly
              :rows="5"
              :maxrows="5"
              class="w-full font-mono text-[10px]"
              :ui="{ base: 'resize-none overflow-y-auto' }"
            />
            <div class="flex items-center gap-2">
              <UButton
                size="xs"
                color="neutral"
                variant="soft"
                icon="i-material-symbols-select-all"
                @click="selectAllExport"
              >
                Select All
              </UButton>
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                icon="i-material-symbols-content-copy"
                @click="copyExport"
              >
                {{ copied ? "Copied" : "Copy" }}
              </UButton>
            </div>
          </div>

          <div v-if="savePanelMode === 'import'" class="flex flex-col gap-2">
            <UTextarea
              v-model="importSaveText"
              :rows="5"
              :maxrows="5"
              placeholder="Paste a save string to import"
              class="w-full font-mono text-[10px]"
              :ui="{ base: 'resize-none overflow-y-auto' }"
            />
            <div
              v-if="incomingSavePreview"
              class="flex items-stretch gap-2"
            >
              <div class="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-[10px] text-slate-300">
                <div class="font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Incoming Save
                </div>
                <div>
                  Unlocks:
                  <strong class="text-slate-100">
                    {{ incomingSavePreview.unlockedCount }} / {{ incomingSavePreview.totalCount }}
                    ({{ incomingSavePreview.unlockPercent }}%)
                  </strong>
                </div>
                <div>
                  Max Round:
                  <strong class="text-slate-100">R{{ incomingSavePreview.maxRound }}</strong>
                </div>
                <div>
                  Last Update:
                  <strong class="text-slate-100">{{ incomingSavePreview.lastUpdatedLabel }}</strong>
                </div>
              </div>
              <div class="flex shrink-0 flex-col gap-1.5">
                <UButton
                  size="xs"
                  color="warning"
                  variant="soft"
                  icon="i-material-symbols-download"
                  class="justify-center"
                  @click="requestImport"
                >
                  Import
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="soft"
                  class="justify-center"
                  @click="cancelImportPanel"
                >
                  Cancel
                </UButton>
              </div>
            </div>
            <div v-else-if="importDecode && !importDecode.ok" class="text-[10px] text-rose-400">
              {{ importDecode.error }}
            </div>
          </div>

          <div v-if="saveFeedback" class="text-[10px] text-emerald-400">
            {{ saveFeedback }}
          </div>
          <div v-if="saveError" class="text-[10px] text-rose-400">
            {{ saveError }}
          </div>
        </div>

        <!-- Testing Mode -->
        <div class="rounded-xl border border-amber-500/30 bg-amber-950/15 px-3 py-2.5 flex flex-col gap-2.5">
          <div>
            <div class="text-xs font-bold text-amber-200">Testing Mode</div>
            <div class="text-[10px] text-slate-400">
              Local overlays for this machine. These flags are excluded from exported saves.
            </div>
          </div>
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-amber-200">
                Unlock All Compendium Entries
              </div>
              <div class="text-[10px] text-slate-400">
                Reveal catalog items without writing unlocks
              </div>
            </div>
            <UButton
              size="xs"
              :color="
                metaStore.testing.unlockAllCompendiumEntries ? 'warning' : 'neutral'
              "
              variant="soft"
              @click="
                metaStore.setUnlockAllCompendiumEntries(
                  !metaStore.testing.unlockAllCompendiumEntries,
                )
              "
            >
              {{
                metaStore.testing.unlockAllCompendiumEntries ? "Unlocked" : "Locked"
              }}
            </UButton>
          </div>
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-amber-200">
                Unlock All Difficulty Tiers
              </div>
              <div class="text-[10px] text-slate-400">
                Play Base + Lv 1–12 without changing real unlocks
              </div>
            </div>
            <UButton
              size="xs"
              :color="
                metaStore.testing.unlockAllDifficultyTiers ? 'warning' : 'neutral'
              "
              variant="soft"
              @click="
                metaStore.setUnlockAllDifficultyTiers(
                  !metaStore.testing.unlockAllDifficultyTiers,
                )
              "
            >
              {{
                metaStore.testing.unlockAllDifficultyTiers ? "Unlocked" : "Locked"
              }}
            </UButton>
          </div>
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-amber-200">
                Unlock All Sets (Playtest)
              </div>
              <div class="text-[10px] text-slate-400">
                Play all 6 Sets without changing real unlocks
              </div>
            </div>
            <UButton
              size="xs"
              :color="
                metaStore.testing.unlockAllSetsForPlaytest ? 'warning' : 'neutral'
              "
              variant="soft"
              @click="
                metaStore.setUnlockAllSetsForPlaytest(
                  !metaStore.testing.unlockAllSetsForPlaytest,
                )
              "
            >
              {{
                metaStore.testing.unlockAllSetsForPlaytest ? "Unlocked" : "Locked"
              }}
            </UButton>
          </div>
        </div>

        <!-- Grid Key Layout (Shift + 1-9) -->
        <div>
          <div
            class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2"
          >
            Grid Key Layout (Shift + 1–9)
          </div>
          <div class="flex items-start gap-4">
            <div class="flex-1 grid grid-cols-2 gap-2">
              <button
                v-for="opt in layoutOptions"
                :key="opt.id"
                type="button"
                class="rounded-xl border px-3 py-2 text-left transition-colors"
                :class="
                  metaStore.meta.gridKeyLayout === opt.id
                    ? 'border-sky-400 bg-sky-950/40 text-slate-50'
                    : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                "
                @click="metaStore.setGridKeyLayout(opt.id)"
              >
                <div class="text-xs font-bold">{{ opt.label }}</div>
                <div class="text-[10px] text-slate-400 mt-0.5">
                  {{ opt.desc }}
                </div>
              </button>
            </div>

            <!-- 3x3 Preview -->
            <div
              class="shrink-0 grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950/70 p-2"
            >
              <div
                v-for="(digit, idx) in previewDigits"
                :key="idx"
                class="h-7 w-7 rounded bg-slate-900 border border-slate-700/80 flex items-center justify-center text-xs font-extrabold text-sky-300 tabular-nums"
              >
                {{ digit }}
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div
          class="pt-2 border-t border-slate-800 flex items-center justify-between"
        >
          <UButton
            size="sm"
            color="neutral"
            variant="soft"
            icon="i-material-symbols-menu-book"
            @click="compendiumOpen = true"
          >
            Compendium
          </UButton>
          <UButton
            size="sm"
            color="error"
            variant="soft"
            icon="i-material-symbols-home"
            @click="
              open = false;
              runStore.returnToTitle();
            "
          >
            Return to Title
          </UButton>
        </div>

        <div class="text-center text-[10px] text-slate-500">
          © 2026 By JC2048 · DEV version · Licensed under MITNC-1.0
        </div>
      </div>
    </template>
  </UModal>

  <UModal v-model:open="importConfirmOpen" title="Confirm Import">
    <template #body>
      <div class="flex flex-col gap-3">
        <p class="text-xs text-slate-300">
          Importing will overwrite the current save. Compare the two profiles before continuing.
        </p>
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
            <div class="font-bold uppercase tracking-wider text-slate-400 mb-1.5">Current Save</div>
            <div>Unlocks: <strong class="text-slate-100">{{ currentSavePreview.unlockedCount }} / {{ currentSavePreview.totalCount }} ({{ currentSavePreview.unlockPercent }}%)</strong></div>
            <div>Max Round: <strong class="text-slate-100">R{{ currentSavePreview.maxRound }}</strong></div>
            <div>Run: <strong class="text-slate-100">{{ currentSavePreview.runLabel }}</strong></div>
            <div>Last Update: <strong class="text-slate-100">{{ currentSavePreview.lastUpdatedLabel }}</strong></div>
          </div>
          <div class="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5">
            <div class="font-bold uppercase tracking-wider text-amber-300 mb-1.5">Incoming Save</div>
            <div>Unlocks: <strong class="text-slate-100">{{ pendingImportPreview?.unlockedCount ?? 0 }} / {{ pendingImportPreview?.totalCount ?? 0 }} ({{ pendingImportPreview?.unlockPercent ?? 0 }}%)</strong></div>
            <div>Max Round: <strong class="text-slate-100">R{{ pendingImportPreview?.maxRound ?? 0 }}</strong></div>
            <div>Run: <strong class="text-slate-100">{{ pendingImportPreview?.runLabel ?? "None" }}</strong></div>
            <div>Last Update: <strong class="text-slate-100">{{ pendingImportPreview?.lastUpdatedLabel ?? "Unknown" }}</strong></div>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <UButton size="sm" color="neutral" variant="soft" @click="cancelImport">
            Cancel
          </UButton>
          <UButton size="sm" color="warning" @click="confirmImport">
            Import Save
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <UModal v-model:open="clearConfirmOpen" title="Clear Save">
    <template #body>
      <div class="flex flex-col gap-3">
        <p class="text-xs text-slate-300">
          This deletes all saved progress on this machine, including unlocks, stats, settings, testing flags, and the in-progress run.
        </p>
        <div class="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5 text-[11px]">
          <div>Unlocks: <strong class="text-slate-100">{{ currentSavePreview.unlockedCount }} / {{ currentSavePreview.totalCount }} ({{ currentSavePreview.unlockPercent }}%)</strong></div>
          <div>Max Round: <strong class="text-slate-100">R{{ currentSavePreview.maxRound }}</strong></div>
          <div>Run: <strong class="text-slate-100">{{ currentSavePreview.runLabel }}</strong></div>
          <div>Last Update: <strong class="text-slate-100">{{ currentSavePreview.lastUpdatedLabel }}</strong></div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <UButton size="sm" color="neutral" variant="soft" @click="cancelClearSave">
            Cancel
          </UButton>
          <UButton size="sm" color="error" @click="confirmClearSave">
            Clear Everything
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <ModalsCompendiumModal v-model:open="compendiumOpen" />
</template>
