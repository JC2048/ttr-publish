<script setup lang="ts">
import { animate } from "animejs";
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import {
  PIECE_MODIFY_STAGGER_MS,
  playPieceModifyJump,
} from "~/composables/usePieceModifyAnimation";
import { getPieceGrowthBadges } from "~/composables/useGrowthBadges";
import type { PieceInstance } from "~/engine/types";
import { usePlaybackStore } from "~/stores/usePlaybackStore";
import { useRunStore } from "~/stores/useRunStore";
import { buildPieceTooltip } from "~/composables/usePieceTooltip";

const runStore = useRunStore();
const playbackStore = usePlaybackStore();

interface DisplayItem {
  key: string;
  before: PieceInstance;
  after: PieceInstance;
  swapped: boolean;
}

const trayRef = ref<HTMLElement | null>(null);
const slotRefs = ref<(HTMLElement | null)[]>([]);
const innerRefs = ref<(HTMLElement | null)[]>([]);
const activeItems = ref<DisplayItem[]>([]);
const visible = ref(false);
let activeRunToken = 0;

function pieceMeta(piece: PieceInstance) {
  return buildPieceTooltip(piece, null, runStore.run, null);
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runAnime(
  target: HTMLElement | null | undefined,
  params: Parameters<typeof animate>[1],
): Promise<void> {
  if (!target) return Promise.resolve();
  return new Promise<void>((resolve) => {
    animate(target, {
      ...params,
      onComplete: () => {
        if (typeof params.onComplete === "function") {
          (params.onComplete as () => void)();
        }
        resolve();
      },
    });
  });
}

watch(
  () => playbackStore.shuffleOfFateSequence,
  async (seq) => {
    if (!seq || seq.items.length === 0) return;
    const token = ++activeRunToken;
    const rate = Math.max(0.25, playbackStore.animationSpeedRate);
    const scale = (ms: number) => Math.max(40, Math.round(ms / rate));

    slotRefs.value = [];
    innerRefs.value = [];
    activeItems.value = seq.items.map((entry, idx) => ({
      key: `${seq.seq}-${idx}-${entry.before.uid}`,
      before: entry.before,
      after: entry.after,
      swapped: false,
    }));
    visible.value = true;

    await nextTick();
    if (token !== activeRunToken) return;

    // Pre-hide tray and all piece slots before animating in
    if (trayRef.value) {
      trayRef.value.style.opacity = "0";
      trayRef.value.style.transform = "translateY(-24px)";
    }
    for (const el of slotRefs.value) {
      if (el) {
        el.style.opacity = "0";
        el.style.transform = "translateY(-14px) scale(0.86)";
      }
    }

    // 1. Temporary tray fades in from upward direction
    await runAnime(trayRef.value, {
      opacity: [0, 1],
      y: [-24, 0],
      duration: scale(640),
      ease: "outCubic",
    });
    if (token !== activeRunToken) return;

    // 2. Randomly chosen bag pieces appear one by one
    const appearStagger = scale(160);
    await Promise.all(
      activeItems.value.map(
        (_, idx) =>
          new Promise<void>((resolve) => {
            const runAppear = () => {
              if (token !== activeRunToken) {
                resolve();
                return;
              }
              void runAnime(slotRefs.value[idx], {
                opacity: [0, 1],
                y: [-14, 0],
                scale: [0.86, 1],
                duration: scale(680),
                ease: "outCubic",
              }).then(resolve);
            };
            if (idx === 0) runAppear();
            else setTimeout(runAppear, idx * appearStagger);
          }),
      ),
    );
    if (token !== activeRunToken) return;

    await waitMs(scale(480));
    if (token !== activeRunToken) return;

    // 3. Play sequenced piece-modification animation (pop up → mid-air swap → linger → land)
    const modifyStagger = scale(PIECE_MODIFY_STAGGER_MS);
    await Promise.all(
      activeItems.value.map(
        (item, idx) =>
          new Promise<void>((resolve) => {
            const runModify = () => {
              if (token !== activeRunToken) {
                resolve();
                return;
              }
              void playPieceModifyJump(innerRefs.value[idx], {
                rate,
                onSwap: () => {
                  if (token !== activeRunToken) return;
                  item.swapped = true;
                },
              }).then(resolve);
            };
            if (idx === 0) runModify();
            else setTimeout(runModify, idx * modifyStagger);
          }),
      ),
    );
    if (token !== activeRunToken) return;

    await waitMs(scale(280));
    if (token !== activeRunToken) return;

    // 4. Pieces fade out
    const fadeStagger = scale(80);
    await Promise.all(
      activeItems.value.map(
        (_, idx) =>
          new Promise<void>((resolve) => {
            const runFade = () => {
              if (token !== activeRunToken) {
                resolve();
                return;
              }
              void runAnime(slotRefs.value[idx], {
                opacity: [1, 0],
                y: [0, 10],
                scale: [1, 0.9],
                duration: scale(680),
                ease: "inCubic",
              }).then(resolve);
            };
            if (idx === 0) runFade();
            else setTimeout(runFade, idx * fadeStagger);
          }),
      ),
    );
    if (token !== activeRunToken) return;

    // 5. Temporary tray fades down to bottom direction
    await runAnime(trayRef.value, {
      opacity: [1, 0],
      y: [0, 24],
      duration: scale(587),
      ease: "inCubic",
    });
    if (token !== activeRunToken) return;

    visible.value = false;
    activeItems.value = [];
    playbackStore.finishShuffleOfFate();
  },
);

onBeforeUnmount(() => {
  activeRunToken++;
  if (visible.value) {
    visible.value = false;
    playbackStore.finishShuffleOfFate();
  }
});
</script>

<template>
  <div
    v-if="visible && activeItems.length > 0"
    class="pointer-events-none absolute left-1/2 bottom-full -translate-x-1/2 mb-3 z-50"
  >
    <div
      ref="trayRef"
      class="ttr-chamfer-capsule flex flex-col items-center rounded-2xl border border-fuchsia-400/70 bg-slate-950/95 px-5 py-3 shadow-[0_0_28px_rgba(217,70,239,0.28)] backdrop-blur-md"
    >
      <div class="flex items-center justify-center gap-2.5 py-1">
        <div
          v-for="(item, idx) in activeItems"
          :key="item.key"
          :ref="
            (el) => {
              slotRefs[idx] = el as HTMLElement | null;
            }
          "
          class="relative h-14 w-14 xl:h-16 xl:w-16 shrink-0 flex items-center justify-center"
        >
          <div
            :ref="
              (el) => {
                innerRefs[idx] = el as HTMLElement | null;
              }
            "
            class="relative"
          >
            <CommonAppIcon
              kind="piece"
              :visual="
                pieceMeta(item.swapped ? item.after : item.before).visual
              "
              :name="pieceMeta(item.swapped ? item.after : item.before).name"
              :category="
                pieceMeta(item.swapped ? item.after : item.before).category
              "
              :description="
                pieceMeta(item.swapped ? item.after : item.before).description
              "
              :sections="
                pieceMeta(item.swapped ? item.after : item.before).sections
              "
              :live-value="
                pieceMeta(item.swapped ? item.after : item.before).liveValue
              "
              :growth-badges="
                getPieceGrowthBadges(
                  item.swapped ? item.after : item.before,
                  runStore.run,
                  null,
                )
              "
              :suppress-floating-tooltip="true"
              size="lg"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
