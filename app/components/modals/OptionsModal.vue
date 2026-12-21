<script setup lang="ts">
import { computed, ref } from "vue";
import { buildGridKeyMappings } from "~/composables/useGridKeyMap";
import type { CellIndex, GridKeyLayout } from "~/engine/types";
import { useMetaStore, type PlaybackSpeed } from "~/stores/useMetaStore";
import { useRunStore } from "~/stores/useRunStore";

const open = defineModel<boolean>("open", { default: false });
const metaStore = useMetaStore();
const runStore = useRunStore();
const compendiumOpen = ref(false);
const compendiumUnlockedFeedback = ref(false);

function onUnlockAllCompendium() {
  metaStore.unlockAllCompendiumEntries();
  compendiumUnlockedFeedback.value = true;
}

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

        <!-- Playtest Unlock All Tiers Toggle -->
        <div
          class="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/15 px-3 py-2.5"
        >
          <div>
            <div class="text-xs font-bold text-amber-200">
              Unlock All Difficulty Tiers
            </div>
            <div class="text-[10px] text-slate-400">
              Playtest bypass for Base + Lv 1–12
            </div>
          </div>
          <UButton
            size="xs"
            :color="
              metaStore.meta.unlockAllTiersForPlaytest ? 'warning' : 'neutral'
            "
            variant="soft"
            @click="
              metaStore.setUnlockAllTiersForPlaytest(
                !metaStore.meta.unlockAllTiersForPlaytest,
              )
            "
          >
            {{
              metaStore.meta.unlockAllTiersForPlaytest ? "Unlocked" : "Locked"
            }}
          </UButton>
        </div>

        <!-- Dev Unlock All Compendium Entries -->
        <div
          class="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/15 px-3 py-2.5"
        >
          <div>
            <div class="text-xs font-bold text-amber-200">
              Unlock All Compendium Entries
            </div>
            <div class="text-[10px] text-slate-400">
              Dev bypass to reveal all catalog items
            </div>
          </div>
          <UButton
            size="xs"
            :color="compendiumUnlockedFeedback ? 'warning' : 'neutral'"
            variant="soft"
            @click="onUnlockAllCompendium"
          >
            {{ compendiumUnlockedFeedback ? "Unlocked" : "Unlock All" }}
          </UButton>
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
  <ModalsCompendiumModal v-model:open="compendiumOpen" />
</template>
