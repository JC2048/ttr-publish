<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { decodeSavePayload, type SavePayload } from "~/engine/saveCodec";
import {
  PROFILE_SLOT_IDS,
  defaultProfileName,
  hydrateMetaSave,
  summarizeAchievementUnlocks,
  summarizeCompendiumUnlocks,
  useMetaStore,
  type ProfileSlotId,
  type ProfileSummary,
} from "~/stores/useMetaStore";

const open = defineModel<boolean>("open", { default: false });

const emit = defineEmits<{
  switched: [slot: ProfileSlotId];
}>();

const metaStore = useMetaStore();

const slotEntries = computed(() => {
  const bySlot = new Map<ProfileSlotId, ProfileSummary>();
  for (const summary of metaStore.profileSummaries) {
    bySlot.set(summary.slot, summary);
  }
  return PROFILE_SLOT_IDS.map((slot) => ({
    slot,
    summary: bySlot.get(slot) ?? null,
  }));
});

const isLastProfile = computed(() => metaStore.profileSummaries.length <= 1);

const errorMessage = ref<string | null>(null);
const importingSlot = ref<ProfileSlotId | null>(null);
const importText = ref("");
const deleteConfirmSlot = ref<ProfileSlotId | null>(null);

const deletingSummary = computed(() => {
  if (deleteConfirmSlot.value === null) return null;
  return (
    metaStore.profileSummaries.find((s) => s.slot === deleteConfirmSlot.value) ??
    null
  );
});

const importDecode = computed(() => {
  if (importingSlot.value === null) return null;
  if (!importText.value.trim()) return null;
  return decodeSavePayload(importText.value);
});

const importPreview = computed(() => {
  const decoded = importDecode.value;
  if (!decoded?.ok) return null;
  const hydrated = hydrateMetaSave(decoded.payload.meta);
  return {
    name:
      decoded.sourceVersion === 2 && decoded.payload.profileName.trim()
        ? decoded.payload.profileName.trim()
        : importingSlot.value
          ? defaultProfileName(importingSlot.value)
          : "Profile",
    devModeEnabled:
      decoded.sourceVersion === 2 ? decoded.payload.devModeEnabled : false,
    sourceVersion: decoded.sourceVersion,
    maxRound: hydrated.stats.maxRoundAchieved,
    activeRunRound: decoded.payload.run?.round ?? null,
    compendiumPercent: summarizeCompendiumUnlocks(hydrated).percent,
    achievementPercent: summarizeAchievementUnlocks(hydrated).percent,
  };
});

watch(open, (isOpen) => {
  if (!isOpen) {
    errorMessage.value = null;
    importingSlot.value = null;
    importText.value = "";
    deleteConfirmSlot.value = null;
  }
});

function onCreate(slot: ProfileSlotId) {
  errorMessage.value = null;
  const res = metaStore.createProfile(slot);
  if (!res.ok) {
    errorMessage.value = res.error ?? "Could not create profile.";
    return;
  }
  emit("switched", slot);
  open.value = false;
}

function onSwitch(slot: ProfileSlotId) {
  errorMessage.value = null;
  if (metaStore.switchProfile(slot)) {
    emit("switched", slot);
    open.value = false;
  }
}

function openImportForSlot(slot: ProfileSlotId) {
  errorMessage.value = null;
  importingSlot.value = slot;
  importText.value = "";
}

function cancelSlotImport() {
  importingSlot.value = null;
  importText.value = "";
  errorMessage.value = null;
}

function confirmSlotImport(slot: ProfileSlotId) {
  errorMessage.value = null;
  const decoded = decodeSavePayload(importText.value);
  if (!decoded.ok) {
    errorMessage.value = decoded.error;
    return;
  }
  const payload: SavePayload = decoded.payload;
  metaStore.importProfileIntoSlot(slot, payload, {
    sourceVersion: decoded.sourceVersion,
    useIncomingName: true,
    switchToSlot: true,
  });
  importingSlot.value = null;
  importText.value = "";
  emit("switched", slot);
  open.value = false;
}

function requestDelete(slot: ProfileSlotId) {
  errorMessage.value = null;
  importingSlot.value = null;
  importText.value = "";
  deleteConfirmSlot.value = slot;
}

function cancelDelete() {
  deleteConfirmSlot.value = null;
}

function confirmDelete() {
  const slot = deleteConfirmSlot.value;
  if (slot === null) return;
  const wasActive = metaStore.activeSlot === slot;
  const res = metaStore.deleteProfile(slot);
  deleteConfirmSlot.value = null;
  if (res.ok && (wasActive || res.recreatedSlot1)) {
    emit("switched", metaStore.activeSlot);
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Profiles">
    <template #body>
      <div class="flex flex-col gap-3">
        <div
          v-for="entry in slotEntries"
          :key="entry.slot"
          class="rounded-xl border px-3.5 py-3 transition-colors"
          :class="
            entry.summary?.isActive
              ? 'border-sky-400/70 bg-sky-950/25'
              : entry.summary
                ? 'border-slate-800 bg-slate-950/60'
                : 'border-dashed border-slate-800 bg-slate-950/35'
          "
        >
          <!-- Occupied Slot -->
          <div v-if="entry.summary" class="flex flex-col gap-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-black tabular-nums"
                  :class="
                    entry.summary.isActive
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  "
                >
                  {{ entry.slot }}
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-sm font-extrabold text-slate-100 truncate">
                      {{ entry.summary.name }}
                    </span>
                    <span
                      v-if="entry.summary.isActive"
                      class="rounded bg-sky-500/20 border border-sky-400/40 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-sky-300"
                    >
                      Active
                    </span>
                    <span
                      v-if="entry.summary.devModeEnabled"
                      class="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950"
                    >
                      DEV
                    </span>
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <UButton
                  v-if="!entry.summary.isActive"
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-material-symbols-login"
                  @click="onSwitch(entry.slot)"
                >
                  Switch
                </UButton>
                <UButton
                  size="xs"
                  color="error"
                  variant="soft"
                  icon="i-material-symbols-delete"
                  :aria-label="`Delete ${entry.summary.name}`"
                  @click="requestDelete(entry.slot)"
                >
                  Delete
                </UButton>
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div class="rounded-lg border border-slate-800/80 bg-slate-900/55 px-2 py-1.5">
                <div class="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Max Round
                </div>
                <div class="font-extrabold text-slate-100 tabular-nums">
                  R{{ entry.summary.maxRound }}
                </div>
              </div>
              <div class="rounded-lg border border-slate-800/80 bg-slate-900/55 px-2 py-1.5">
                <div class="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Active Run
                </div>
                <div
                  class="font-extrabold tabular-nums"
                  :class="entry.summary.activeRunRound !== null ? 'text-emerald-300' : 'text-slate-400'"
                >
                  {{ entry.summary.activeRunRound !== null ? `R${entry.summary.activeRunRound}` : "None" }}
                </div>
              </div>
              <div class="rounded-lg border border-slate-800/80 bg-slate-900/55 px-2 py-1.5">
                <div class="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Compendium
                </div>
                <div class="font-extrabold text-sky-300 tabular-nums">
                  {{ entry.summary.compendiumPercent }}%
                </div>
              </div>
              <div class="rounded-lg border border-slate-800/80 bg-slate-900/55 px-2 py-1.5">
                <div class="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  Achievements
                </div>
                <div class="font-extrabold text-amber-300 tabular-nums">
                  {{ entry.summary.achievementPercent }}%
                </div>
              </div>
            </div>
          </div>

          <!-- Empty Slot -->
          <div v-else class="flex flex-col gap-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span
                  class="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-800 bg-slate-900/70 text-xs font-black text-slate-500 tabular-nums"
                >
                  {{ entry.slot }}
                </span>
                <span class="text-xs font-bold text-slate-400">
                  Slot {{ entry.slot }} · Empty
                </span>
              </div>
              <div class="flex items-center gap-1.5">
                <UButton
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-material-symbols-add"
                  @click="onCreate(entry.slot)"
                >
                  Create Profile
                </UButton>
                <UButton
                  size="xs"
                  :color="importingSlot === entry.slot ? 'warning' : 'neutral'"
                  :variant="importingSlot === entry.slot ? 'solid' : 'soft'"
                  icon="i-material-symbols-download"
                  @click="openImportForSlot(entry.slot)"
                >
                  Import Save
                </UButton>
              </div>
            </div>

            <div v-if="importingSlot === entry.slot" class="flex flex-col gap-2 pt-1">
              <UTextarea
                v-model="importText"
                :rows="4"
                :maxrows="4"
                placeholder="Paste a save string to import into this slot"
                class="w-full font-mono text-[10px]"
                :ui="{ base: 'resize-none overflow-y-auto' }"
              />
              <div
                v-if="importPreview"
                class="rounded-lg border border-amber-500/30 bg-amber-950/20 px-2.5 py-2 text-[10px] text-slate-300 flex flex-wrap items-center justify-between gap-2"
              >
                <div class="flex flex-col gap-0.5">
                  <div class="flex items-center gap-1.5 font-bold text-slate-100">
                    <span>{{ importPreview.name }}</span>
                    <span
                      v-if="importPreview.devModeEnabled"
                      class="rounded bg-amber-400 px-1 py-0.5 text-[8px] font-black uppercase text-slate-950"
                    >
                      DEV
                    </span>
                    <span
                      v-if="importPreview.sourceVersion === 1"
                      class="rounded bg-slate-700 px-1 py-0.5 text-[8px] font-bold uppercase text-slate-200"
                    >
                      Legacy v1
                    </span>
                  </div>
                  <div class="text-slate-400">
                    R{{ importPreview.maxRound }} · Run: {{ importPreview.activeRunRound !== null ? `R${importPreview.activeRunRound}` : "None" }} · Comp {{ importPreview.compendiumPercent }}% · Ach {{ importPreview.achievementPercent }}%
                  </div>
                </div>
                <div class="flex items-center gap-1.5">
                  <UButton
                    size="xs"
                    color="warning"
                    icon="i-material-symbols-download"
                    @click="confirmSlotImport(entry.slot)"
                  >
                    Import
                  </UButton>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="soft"
                    @click="cancelSlotImport"
                  >
                    Cancel
                  </UButton>
                </div>
              </div>
              <div v-else-if="importDecode && !importDecode.ok" class="text-[10px] text-rose-400">
                {{ importDecode.error }}
              </div>
              <div v-else class="flex justify-end">
                <UButton
                  size="xs"
                  color="neutral"
                  variant="soft"
                  @click="cancelSlotImport"
                >
                  Cancel
                </UButton>
              </div>
            </div>
          </div>
        </div>

        <div v-if="errorMessage" class="text-[11px] text-rose-400">
          {{ errorMessage }}
        </div>
      </div>
    </template>
  </UModal>

  <UModal
    :open="deleteConfirmSlot !== null"
    title="Delete Profile"
    @update:open="(val) => { if (!val) cancelDelete() }"
  >
    <template #body>
      <div v-if="deletingSummary" class="flex flex-col gap-3">
        <p class="text-xs text-slate-300">
          Delete <strong class="text-slate-100">{{ deletingSummary.name }}</strong> (Slot {{ deletingSummary.slot }})?
          This permanently removes its unlocks, stats, settings, dev status, testing flags, and active run.
        </p>
        <p v-if="isLastProfile" class="text-[11px] text-amber-300">
          Because this is your only profile, a fresh <strong>Profile 1</strong> will be created automatically at Slot 1.
        </p>
        <div class="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5 text-[11px] grid grid-cols-2 gap-x-4 gap-y-1">
          <div>Max Round: <strong class="text-slate-100">R{{ deletingSummary.maxRound }}</strong></div>
          <div>Active Run: <strong class="text-slate-100">{{ deletingSummary.activeRunRound !== null ? `R${deletingSummary.activeRunRound}` : "None" }}</strong></div>
          <div>Compendium: <strong class="text-sky-300">{{ deletingSummary.compendiumPercent }}%</strong></div>
          <div>Achievements: <strong class="text-amber-300">{{ deletingSummary.achievementPercent }}%</strong></div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <UButton size="sm" color="neutral" variant="soft" @click="cancelDelete">
            Cancel
          </UButton>
          <UButton size="sm" color="error" @click="confirmDelete">
            Delete Profile
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
