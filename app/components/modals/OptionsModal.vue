<script setup lang="ts">
import { useClipboard } from "@vueuse/core";
import { computed, ref, watch } from "vue";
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
  PLAYBACK_SPEED_OPTIONS,
  PROFILE_NAME_MAX_LENGTH,
  hydrateMetaSave,
  summarizeAchievementUnlocks,
  summarizeCompendiumUnlocks,
  useMetaStore,
  validateProfileName,
  type MetaSaveData,
} from "~/stores/useMetaStore";
import { useRunStore } from "~/stores/useRunStore";

type SavePanelMode = "idle" | "export" | "import";

interface SavePreviewStats {
  profileName: string;
  devModeEnabled: boolean;
  sourceVersion: 1 | 2;
  unlockedCount: number;
  totalCount: number;
  unlockPercent: number;
  achievementPercent: number;
  maxRound: number;
  runLabel: string;
  lastUpdatedLabel: string;
}

const open = defineModel<boolean>("open", { default: false });
const metaStore = useMetaStore();
const runStore = useRunStore();
const compendiumOpen = ref(false);
const profileSwitcherOpen = ref(false);

const renameInput = ref("");
const renameFeedback = ref<string | null>(null);
const renameError = ref<string | null>(null);
const deleteProfileConfirmOpen = ref(false);

const savePanelMode = ref<SavePanelMode>("idle");
const exportedSave = ref("");
const importSaveText = ref("");
const saveFeedback = ref<string | null>(null);
const saveError = ref<string | null>(null);
const importConfirmOpen = ref(false);
const clearConfirmOpen = ref(false);
const pendingImport = ref<SavePayload | null>(null);
const pendingImportSourceVersion = ref<1 | 2>(2);
const useIncomingProfileName = ref(true);
const exportPanelRef = ref<HTMLElement | null>(null);

const { copy, copied, isSupported: clipboardSupported } = useClipboard();

const isInRun = computed(() => runStore.run !== null);
const isLastProfile = computed(() => metaStore.profileSummaries.length <= 1);

watch(
  [open, () => metaStore.activeSlot, () => metaStore.activeProfile.name],
  ([isOpen]) => {
    if (isOpen) {
      renameInput.value = metaStore.activeProfile.name;
      renameFeedback.value = null;
      renameError.value = null;
    }
  },
  { immediate: true },
);

const renameValidation = computed(() => validateProfileName(renameInput.value));
const canSaveRename = computed(
  () =>
    renameValidation.value.ok
    && renameValidation.value.name !== metaStore.activeProfile.name,
);

function saveRename() {
  renameFeedback.value = null;
  renameError.value = null;
  const res = metaStore.renameProfile(metaStore.activeSlot, renameInput.value);
  if (!res.ok) {
    renameError.value = res.error ?? "Could not rename profile.";
    return;
  }
  renameInput.value = metaStore.activeProfile.name;
  renameFeedback.value = "Profile renamed.";
}

function openProfileSwitcher() {
  if (isInRun.value) return;
  profileSwitcherOpen.value = true;
}

function requestDeleteProfile() {
  if (isInRun.value) return;
  deleteProfileConfirmOpen.value = true;
}

function confirmDeleteProfile() {
  deleteProfileConfirmOpen.value = false;
  metaStore.deleteProfile(metaStore.activeSlot);
  runStore.returnToTitle();
  renameInput.value = metaStore.activeProfile.name;
  savePanelMode.value = "idle";
  exportedSave.value = "";
  importSaveText.value = "";
  clearSaveMessages();
}

const maxSpeedIndex = PLAYBACK_SPEED_OPTIONS.length - 1;

const scoringSpeedIndex = computed<number>({
  get: () => {
    const idx = PLAYBACK_SPEED_OPTIONS.indexOf(metaStore.meta.playbackSpeed);
    return idx >= 0 ? idx : 1;
  },
  set: (idx) => {
    const clamped = Math.max(0, Math.min(maxSpeedIndex, Math.round(idx)));
    metaStore.setPlaybackSpeed(PLAYBACK_SPEED_OPTIONS[clamped]!);
  },
});

const animationSpeedIndex = computed<number>({
  get: () => {
    const idx = PLAYBACK_SPEED_OPTIONS.indexOf(metaStore.meta.animationSpeed);
    return idx >= 0 ? idx : 1;
  },
  set: (idx) => {
    const clamped = Math.max(0, Math.min(maxSpeedIndex, Math.round(idx)));
    metaStore.setAnimationSpeed(PLAYBACK_SPEED_OPTIONS[clamped]!);
  },
});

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

function previewFromMeta(
  meta: MetaSaveData,
  runRound: number | null,
  extra: { profileName: string; devModeEnabled: boolean; sourceVersion: 1 | 2 },
): SavePreviewStats {
  const hydrated = hydrateMetaSave(meta);
  const unlocks = summarizeCompendiumUnlocks(hydrated);
  const ach = summarizeAchievementUnlocks(hydrated);
  return {
    profileName: extra.profileName,
    devModeEnabled: extra.devModeEnabled,
    sourceVersion: extra.sourceVersion,
    unlockedCount: unlocks.unlockedCount,
    totalCount: unlocks.totalCount,
    unlockPercent: unlocks.percent,
    achievementPercent: ach.percent,
    maxRound: hydrated.stats.maxRoundAchieved,
    runLabel: runRound === null ? "None" : `R${runRound}`,
    lastUpdatedLabel: formatLastUpdated(hydrated.lastUpdatedAt),
  };
}

const currentSavePreview = computed(() =>
  previewFromMeta(
    metaStore.snapshotMetaForExport(),
    runStore.getExportableRun()?.round ?? null,
    {
      profileName: metaStore.activeProfile.name,
      devModeEnabled: metaStore.devModeEnabled,
      sourceVersion: 2,
    },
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
  return previewFromMeta(
    decoded.payload.meta,
    decoded.payload.run?.round ?? null,
    {
      profileName: decoded.payload.profileName,
      devModeEnabled: decoded.payload.devModeEnabled,
      sourceVersion: decoded.sourceVersion,
    },
  );
});

const pendingImportPreview = computed(() => {
  if (!pendingImport.value) return null;
  return previewFromMeta(
    pendingImport.value.meta,
    pendingImport.value.run?.round ?? null,
    {
      profileName: pendingImport.value.profileName,
      devModeEnabled: pendingImport.value.devModeEnabled,
      sourceVersion: pendingImportSourceVersion.value,
    },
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
      profileName: metaStore.activeProfile.name,
      devModeEnabled: metaStore.devModeEnabled,
      testing: metaStore.snapshotTestingForExport(),
      meta: metaStore.snapshotMetaForExport(),
      run: runStore.getExportableRun(),
    });
  } catch {
    exportedSave.value = "";
    saveError.value = "Could not export the current profile.";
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
  pendingImportSourceVersion.value = decoded.sourceVersion;
  useIncomingProfileName.value =
    decoded.sourceVersion === 2 && Boolean(decoded.payload.profileName.trim());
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
  metaStore.importProfileIntoSlot(metaStore.activeSlot, payload, {
    sourceVersion: pendingImportSourceVersion.value,
    useIncomingName: useIncomingProfileName.value,
    switchToSlot: true,
  });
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
        <!-- Profile -->
        <div class="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-sky-400/60 bg-sky-500/20 text-[10px] font-black text-sky-200 tabular-nums">
                {{ metaStore.activeSlot }}
              </span>
              <span class="text-xs font-bold text-slate-100 truncate">
                {{ metaStore.activeProfile.name }}
              </span>
              <span
                v-if="metaStore.devModeEnabled"
                class="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950"
              >
                DEV
              </span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <UButton
                size="xs"
                color="neutral"
                variant="soft"
                icon="i-material-symbols-swap-horiz"
                :disabled="isInRun"
                @click="openProfileSwitcher"
              >
                Manage
              </UButton>
              <UButton
                size="xs"
                color="error"
                variant="soft"
                icon="i-material-symbols-delete"
                :disabled="isInRun"
                @click="requestDeleteProfile"
              >
                Delete
              </UButton>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <input
              v-model="renameInput"
              type="text"
              :maxlength="PROFILE_NAME_MAX_LENGTH"
              placeholder="Profile name"
              class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-sky-400 focus:outline-none"
              @keydown.enter.prevent="canSaveRename && saveRename()"
            >
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              :disabled="!canSaveRename"
              @click="saveRename"
            >
              Rename
            </UButton>
          </div>
          <div v-if="renameError" class="text-[10px] text-rose-400">
            {{ renameError }}
          </div>
          <div v-else-if="renameFeedback" class="text-[10px] text-emerald-400">
            {{ renameFeedback }}
          </div>
          <div v-else-if="isInRun" class="text-[10px] text-slate-400">
            Return to Title to switch or delete profiles.
          </div>
        </div>

        <!-- Profile Actions (Export / Import / Clear) -->
        <div class="flex flex-col gap-2 -mt-1.5">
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
              class="ml-auto"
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
                <div class="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-400 mb-1">
                  <span>Incoming Save</span>
                  <span
                    v-if="incomingSavePreview.sourceVersion === 2 && incomingSavePreview.devModeEnabled"
                    class="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black text-slate-950"
                  >
                    DEV
                  </span>
                  <span
                    v-if="incomingSavePreview.sourceVersion === 1"
                    class="rounded bg-slate-700 px-1 py-0.5 text-[8px] font-bold text-slate-200"
                  >
                    v1
                  </span>
                </div>
                <div v-if="incomingSavePreview.sourceVersion === 2 && incomingSavePreview.profileName">
                  Profile:
                  <strong class="text-slate-100">{{ incomingSavePreview.profileName }}</strong>
                </div>
                <div>
                  Unlocks:
                  <strong class="text-slate-100">
                    {{ incomingSavePreview.unlockedCount }} / {{ incomingSavePreview.totalCount }}
                    ({{ incomingSavePreview.unlockPercent }}%)
                  </strong>
                </div>
                <div>
                  Achievements:
                  <strong class="text-slate-100">{{ incomingSavePreview.achievementPercent }}%</strong>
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

        <!-- Gameplay & Audio Options (flat rows, no boxes) -->
        <div class="flex flex-col gap-3 border-t border-slate-800 pt-3">
          <!-- Scoring Speed -->
          <div class="flex items-center gap-3">
            <div class="w-32 shrink-0 text-xs font-bold text-slate-200">
              Scoring Speed
            </div>
            <USlider
              v-model="scoringSpeedIndex"
              :min="0"
              :max="maxSpeedIndex"
              :step="1"
              color="primary"
              size="sm"
              class="flex-1"
              aria-label="Scoring Speed"
            />
            <div class="w-10 shrink-0 text-right text-xs font-extrabold text-sky-300 tabular-nums">
              {{ metaStore.meta.playbackSpeed }}
            </div>
          </div>

          <!-- Animation Speed -->
          <div class="flex items-center gap-3">
            <div class="w-32 shrink-0 text-xs font-bold text-slate-200">
              Animation Speed
            </div>
            <USlider
              v-model="animationSpeedIndex"
              :min="0"
              :max="maxSpeedIndex"
              :step="1"
              color="primary"
              size="sm"
              class="flex-1"
              aria-label="Animation Speed"
            />
            <div class="w-10 shrink-0 text-right text-xs font-extrabold text-sky-300 tabular-nums">
              {{ metaStore.meta.animationSpeed }}
            </div>
          </div>

          <!-- Sound Effects -->
          <div class="flex items-center justify-between gap-3">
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

          <!-- Skip Boss Animation -->
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-slate-200">Skip Boss Animation</div>
              <div class="text-[10px] text-slate-400">
                Enter boss fights directly with the info card on the left
              </div>
            </div>
            <UButton
              size="xs"
              :color="metaStore.meta.skipBossAnimation ? 'primary' : 'neutral'"
              variant="soft"
              :icon="
                metaStore.meta.skipBossAnimation
                  ? 'i-material-symbols-fast-forward'
                  : 'i-material-symbols-movie'
              "
              @click="metaStore.toggleSkipBossAnimation()"
            >
              {{ metaStore.meta.skipBossAnimation ? "On" : "Off" }}
            </UButton>
          </div>

          <!-- Hide Basic Tooltips -->
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-slate-200">Hide Basic Tooltips</div>
              <div class="text-[10px] text-slate-400">
                Hide general keyword sub-cards (keeps upgrades, tags, and formations)
              </div>
            </div>
            <UButton
              size="xs"
              :color="metaStore.meta.hideBasicTooltips ? 'primary' : 'neutral'"
              variant="soft"
              :icon="
                metaStore.meta.hideBasicTooltips
                  ? 'i-material-symbols-visibility-off'
                  : 'i-material-symbols-visibility'
              "
              @click="metaStore.toggleHideBasicTooltips()"
            >
              {{ metaStore.meta.hideBasicTooltips ? "On" : "Off" }}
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
          Importing will overwrite <strong class="text-slate-100">{{ metaStore.activeProfile.name }}</strong> (Slot {{ metaStore.activeSlot }}). Compare the two profiles before continuing.
        </p>
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
            <div class="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              <span>Current</span>
              <span
                v-if="currentSavePreview.devModeEnabled"
                class="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black text-slate-950"
              >
                DEV
              </span>
            </div>
            <div>Name: <strong class="text-slate-100">{{ currentSavePreview.profileName }}</strong></div>
            <div>Unlocks: <strong class="text-slate-100">{{ currentSavePreview.unlockedCount }} / {{ currentSavePreview.totalCount }} ({{ currentSavePreview.unlockPercent }}%)</strong></div>
            <div>Achievements: <strong class="text-slate-100">{{ currentSavePreview.achievementPercent }}%</strong></div>
            <div>Max Round: <strong class="text-slate-100">R{{ currentSavePreview.maxRound }}</strong></div>
            <div>Run: <strong class="text-slate-100">{{ currentSavePreview.runLabel }}</strong></div>
            <div>Last Update: <strong class="text-slate-100">{{ currentSavePreview.lastUpdatedLabel }}</strong></div>
          </div>
          <div class="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5">
            <div class="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300 mb-1.5">
              <span>Incoming</span>
              <span
                v-if="pendingImportPreview?.sourceVersion === 2 && pendingImportPreview?.devModeEnabled"
                class="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black text-slate-950"
              >
                DEV
              </span>
            </div>
            <div v-if="pendingImportPreview?.sourceVersion === 2">
              Name: <strong class="text-slate-100">{{ pendingImportPreview.profileName }}</strong>
            </div>
            <div>Unlocks: <strong class="text-slate-100">{{ pendingImportPreview?.unlockedCount ?? 0 }} / {{ pendingImportPreview?.totalCount ?? 0 }} ({{ pendingImportPreview?.unlockPercent ?? 0 }}%)</strong></div>
            <div>Achievements: <strong class="text-slate-100">{{ pendingImportPreview?.achievementPercent ?? 0 }}%</strong></div>
            <div>Max Round: <strong class="text-slate-100">R{{ pendingImportPreview?.maxRound ?? 0 }}</strong></div>
            <div>Run: <strong class="text-slate-100">{{ pendingImportPreview?.runLabel ?? "None" }}</strong></div>
            <div>Last Update: <strong class="text-slate-100">{{ pendingImportPreview?.lastUpdatedLabel ?? "Unknown" }}</strong></div>
          </div>
        </div>
        <label
          v-if="pendingImportSourceVersion === 2 && pendingImportPreview?.profileName"
          class="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-xs text-slate-200 cursor-pointer"
        >
          <input
            v-model="useIncomingProfileName"
            type="checkbox"
            class="accent-amber-400"
          >
          <span>Use incoming profile name (<strong>{{ pendingImportPreview.profileName }}</strong>)</span>
        </label>
        <p v-else class="text-[10px] text-slate-400">
          Legacy v1 save detected: your current profile name, dev status, and testing flags will be kept.
        </p>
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
          This resets saved progress for <strong class="text-slate-100">{{ metaStore.activeProfile.name }}</strong> (Slot {{ metaStore.activeSlot }}), including unlocks, stats, settings, testing flags, and the active run. Its slot, name, and dev status are preserved.
        </p>
        <div class="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5 text-[11px]">
          <div>Unlocks: <strong class="text-slate-100">{{ currentSavePreview.unlockedCount }} / {{ currentSavePreview.totalCount }} ({{ currentSavePreview.unlockPercent }}%)</strong></div>
          <div>Achievements: <strong class="text-slate-100">{{ currentSavePreview.achievementPercent }}%</strong></div>
          <div>Max Round: <strong class="text-slate-100">R{{ currentSavePreview.maxRound }}</strong></div>
          <div>Run: <strong class="text-slate-100">{{ currentSavePreview.runLabel }}</strong></div>
          <div>Last Update: <strong class="text-slate-100">{{ currentSavePreview.lastUpdatedLabel }}</strong></div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <UButton size="sm" color="neutral" variant="soft" @click="cancelClearSave">
            Cancel
          </UButton>
          <UButton size="sm" color="error" @click="confirmClearSave">
            Clear Save
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <UModal v-model:open="deleteProfileConfirmOpen" title="Delete Profile">
    <template #body>
      <div class="flex flex-col gap-3">
        <p class="text-xs text-slate-300">
          Delete <strong class="text-slate-100">{{ metaStore.activeProfile.name }}</strong> (Slot {{ metaStore.activeSlot }})?
          This permanently removes its unlocks, stats, settings, dev status, testing flags, and active run.
        </p>
        <p v-if="isLastProfile" class="text-[11px] text-amber-300">
          Because this is your only profile, a fresh <strong>Profile 1</strong> will be created automatically at Slot 1.
        </p>
        <div class="flex items-center justify-end gap-2 pt-1">
          <UButton size="sm" color="neutral" variant="soft" @click="deleteProfileConfirmOpen = false">
            Cancel
          </UButton>
          <UButton size="sm" color="error" @click="confirmDeleteProfile">
            Delete Profile
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <ModalsProfileSwitcherModal v-model:open="profileSwitcherOpen" />
  <ModalsCompendiumModal v-model:open="compendiumOpen" />
</template>
