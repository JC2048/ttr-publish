<script setup lang="ts">
import { animate, createScope, spring } from "animejs";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  PIECE_MODIFY_STAGGER_MS,
  playPieceModifyJump,
} from "~/composables/usePieceModifyAnimation";
import {
  findReorderIndexByPointer,
  unwrapComponentEl,
  useBoardInteraction,
} from "~/composables/useBoardInteraction";
import { getPieceGrowthBadges } from "~/composables/useGrowthBadges";
import { useHoverInspector } from "~/composables/useHoverInspector";
import {
  buildPieceTooltip,
  buildTrickTooltip,
} from "~/composables/usePieceTooltip";
import {
  applyEngravingToPiece,
  applyMaterialToPiece,
  countPermanentBagPieces,
  getDiscardCap,
  getEffectiveBossRuleId,
  getSellValueForTrick,
  getSellValueForVolatile,
  isPieceDisabled,
} from "~/engine/effects";
import { getTrickDef } from "~/engine/factories";
import { usePlaybackStore } from "~/stores/usePlaybackStore";
import { useRunStore } from "~/stores/useRunStore";
import type {
  CellIndex,
  EngravingId,
  MaterialId,
  OwnedItemState,
  PieceInstance,
  VisualToken,
} from "~/engine/types";

const props = withDefaults(
  defineProps<{
    mode?: "combat" | "shop";
  }>(),
  {
    mode: "combat",
  },
);

const emit = defineEmits<{
  openBag: [];
  openRunInfo: [];
}>();

const runStore = useRunStore();
const playbackStore = usePlaybackStore();
const interaction = useBoardInteraction();
const hoverInspector = useHoverInspector();

const rootRef = ref<HTMLElement | null>(null);
const handListRef = ref<unknown>(null);
const volatileListRef = ref<unknown>(null);
const trickListRef = ref<unknown>(null);
const handSlotRefs = ref<(HTMLElement | null)[]>([]);
const volatileSlotRefs = ref<(HTMLElement | null)[]>([]);
const volatileTrayRef = ref<HTMLElement | null>(null);
let scope: ReturnType<typeof createScope> | null = null;
let volatileReorderedDuringDrag = false;
let trickReorderedDuringDrag = false;

const openImbuePack = computed(() => {
  const p = runStore.run?.shop?.openPack;
  if (!p) return null;
  return p.packKind === "coating" ||
    p.packKind === "mega_coating" ||
    p.packKind === "chisel" ||
    p.packKind === "mega_chisel"
    ? p
    : null;
});

interface ShuffleDisplayItem {
  key: string;
  before: PieceInstance;
  after: PieceInstance;
  swapped: boolean;
}

const shuffleDisplayItems = ref<ShuffleDisplayItem[]>([]);
let shuffleRunToken = 0;
const isApplyingImbue = ref(false);

const selectedImbueOption = computed(() => {
  const pack = openImbuePack.value;
  const uid = interaction.selectedPackOptionUid.value;
  if (!pack || !uid) return null;
  return pack.options.find((o) => o.uid === uid) ?? null;
});

const selectedImbuePiece = computed(() => {
  const pack = openImbuePack.value;
  const sel = interaction.selectedPiece.value;
  if (!pack || !sel || sel.source !== "hand") return null;
  return pack.targetPieces?.find((p) => p.uid === sel.uid) ?? null;
});

const canApplyImbue = computed(() =>
  Boolean(
    openImbuePack.value &&
    selectedImbueOption.value &&
    selectedImbuePiece.value &&
    !isApplyingImbue.value,
  ),
);

const applyImbueLabel = computed(() =>
  openImbuePack.value?.packKind.includes("coating")
    ? "Apply coating"
    : "Engrave piece",
);

const activeHandPieceForgeSlot = computed(() => {
  if (props.mode !== "shop") return null;
  const idx = interaction.activeForgeSlotIndex.value;
  if (idx === null) return null;
  const slot = runStore.run?.shop?.forgeSlots[idx];
  if (!slot) return null;
  if (
    slot.kind === "piece_tempering" ||
    slot.kind === "incinerator" ||
    slot.kind === "duplicator"
  ) {
    return slot;
  }
  return null;
});

const showHandInCenter = computed(
  () =>
    props.mode === "combat" ||
    Boolean(openImbuePack.value) ||
    Boolean(activeHandPieceForgeSlot.value) ||
    shuffleDisplayItems.value.length > 0,
);

const handSlots = computed<(PieceInstance | null)[]>(() => {
  if (props.mode === "shop") {
    if (shuffleDisplayItems.value.length > 0) {
      return shuffleDisplayItems.value.map((item) =>
        item.swapped ? item.after : item.before,
      );
    }
    if (openImbuePack.value) {
      return openImbuePack.value.targetPieces ?? [];
    }
    if (activeHandPieceForgeSlot.value) {
      return runStore.run?.shop?.previewHand ?? [];
    }
    return [];
  }
  const size = runStore.effectiveConfig.handSize;
  const raw = playbackStore.displayHand ?? runStore.run?.combat?.hand ?? [];
  return Array.from({ length: size }, (_, idx) => raw[idx] ?? null);
});

const volatileTray = computed<PieceInstance[]>(
  () => runStore.run?.combat?.volatileTray ?? runStore.run?.volatileTray ?? [],
);
const tricks = computed<OwnedItemState[]>(
  () => runStore.run?.combat?.tricks ?? runStore.run?.tricks ?? [],
);
const discardsRemaining = computed(
  () => runStore.run?.combat?.discardsRemaining ?? 0,
);
const discardCap = computed(() => {
  const c = runStore.run?.combat;
  if (c) return getDiscardCap(c, runStore.effectiveConfig);
  return getDiscardCap(
    { charms: runStore.run?.charms ?? [] },
    runStore.effectiveConfig,
  );
});
const miserActive = computed(() => {
  const c = runStore.run?.combat;
  return c ? getEffectiveBossRuleId(c) === "miser" : false;
});
const bagCount = computed(() => {
  const c = runStore.run?.combat;
  if (c) return c.drawPile.length + c.discardPile.length;
  const run = runStore.run;
  if (!run) return 0;
  if (run.shop) {
    const onHandUids = new Set(run.shop.previewHand.map((p) => p.uid));
    return run.permanentBag.filter((p) => !onHandUids.has(p.uid)).length;
  }
  return run.permanentBag.length;
});
const permanentBagSize = computed(() =>
  runStore.run ? countPermanentBagPieces(runStore.run) : 0,
);
const isLowBag = computed(() => permanentBagSize.value <= 8);

const volatileAreaStyle = computed(() => {
  const slots = Math.max(1, volatileTray.value.length);
  return {
    width: `calc(${slots} * 3.5rem + ${slots - 1} * 0.5rem + 0.5rem)`,
  };
});

const trickAreaStyle = computed(() => {
  const slots = Math.max(1, tricks.value.length);
  return {
    width: `calc(${slots} * 2.75rem + ${slots - 1} * 0.625rem + 0.625rem)`,
  };
});

const isDraggingAny = interaction.isDraggingAny;

const fallbackVisual: VisualToken = {
  icon: "i-material-symbols-help",
  bgClass: "bg-slate-800",
  borderClass: "border-slate-500",
  iconColorClass: "text-slate-300",
};

const displayedVolatileCount = computed(
  () => playbackStore.displayVolatileCount ?? volatileTray.value.length,
);

const isReorderingHand = ref(false);

function animateEnterFromTop(
  el: HTMLElement | null | undefined,
  staggerIdx = 0,
) {
  if (!el) return;
  animate(el, {
    opacity: [0, 1],
    y: [-14, 0],
    duration: 240,
    delay: staggerIdx * 45,
    ease: "outCubic",
  });
}

watch(
  () => handSlots.value.map((p) => p?.uid ?? null),
  async (nextUids, prevUids = []) => {
    if (isReorderingHand.value) return;
    if (props.mode !== "combat" && props.mode !== "shop") return;
    await nextTick();
    let addStagger = 0;
    for (let i = 0; i < nextUids.length; i++) {
      const nextUid = nextUids[i] ?? null;
      const prevUid = prevUids[i] ?? null;
      if (!nextUid || nextUid === prevUid) continue;
      const el = handSlotRefs.value[i];
      if (!el) continue;
      animateEnterFromTop(el, addStagger);
      addStagger += 1;
    }
  },
  { flush: "post" },
);

watch(
  () => volatileTray.value.map((p) => p.uid),
  async (nextUids, prevUids = []) => {
    const prevSet = new Set(prevUids);
    const added = nextUids.filter((uid) => !prevSet.has(uid));
    if (added.length === 0) return;
    await nextTick();
    added.forEach((uid, idx) => {
      animateEnterFromTop(
        rootRef.value?.querySelector<HTMLElement>(
          `[data-volatile-uid="${uid}"]`,
        ),
        idx,
      );
    });
  },
  { flush: "post" },
);

watch(
  () => tricks.value.map((t) => t.uid),
  async (nextUids, prevUids = []) => {
    const prevSet = new Set(prevUids);
    const added = nextUids.filter((uid) => !prevSet.has(uid));
    if (added.length === 0) return;
    await nextTick();
    added.forEach((uid, idx) => {
      animateEnterFromTop(
        rootRef.value?.querySelector<HTMLElement>(`[data-trick-uid="${uid}"]`),
        idx,
      );
    });
  },
  { flush: "post" },
);

watch(
  () => playbackStore.handDiscardSeq,
  async () => {
    await nextTick();
    handSlotRefs.value.forEach((el, idx) => {
      if (!el) return;
      animate(el, {
        opacity: [1, 0],
        y: [0, 16],
        duration: 160,
        delay: idx * 40,
        ease: "inCubic",
        onComplete: () => {
          animate(el, {
            opacity: [0, 1],
            y: [-14, 0],
            duration: 240,
            delay: idx * 45,
            ease: "outCubic",
          });
        },
      });
    });
  },
);

function isHandPieceVisuallySelected(uid: string): boolean {
  if (playbackStore.heldSelectedHandUids.includes(uid)) return true;
  return (
    !isDraggingAny.value &&
    interaction.selectedPiece.value?.source === "hand" &&
    interaction.selectedPiece.value?.uid === uid
  );
}

watch(
  [
    () => interaction.selectedPiece.value,
    () => playbackStore.heldSelectedHandUids,
  ],
  async ([sel, held]) => {
    await nextTick();
    handSlots.value.forEach((piece, idx) => {
      const el = handSlotRefs.value[idx];
      if (!el || !piece) return;
      const isSelected =
        held.includes(piece.uid) ||
        (sel?.source === "hand" && sel.uid === piece.uid);
      animate(el, {
        y: isSelected ? -8 : 0,
        scale: isSelected ? 1.06 : 1,
        ease: spring({ stiffness: 360, damping: 18 }),
      });
    });
    volatileTray.value.forEach((piece, idx) => {
      const el = volatileSlotRefs.value[idx];
      if (!el) return;
      const isSelected = sel?.source === "volatile" && sel.uid === piece.uid;
      animate(el, {
        y: isSelected ? -8 : 0,
        scale: isSelected ? 1.06 : 1,
        ease: spring({ stiffness: 360, damping: 18 }),
      });
    });
  },
  { deep: true },
);

watch(
  () => playbackStore.volatileTrayPunchSeq,
  () => {
    if (!volatileTrayRef.value) return;
    animate(volatileTrayRef.value, {
      scale: [1, 1.1, 1],
      duration: 360,
      ease: spring({ stiffness: 320, damping: 14 }),
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

function pieceMeta(piece: PieceInstance) {
  return buildPieceTooltip(
    piece,
    null,
    runStore.run,
    runStore.run?.combat ?? null,
  );
}

function displayedHandPiece(piece: PieceInstance): PieceInstance {
  return playbackStore.handPieceOverrides[piece.uid] ?? piece;
}

function trickMeta(item: OwnedItemState) {
  const def = getTrickDef(item.defId);
  const isImbue = def?.targetMode === "HAND_PIECE";
  const selectedHandUid =
    interaction.selectedPiece.value?.source === "hand"
      ? interaction.selectedPiece.value.uid
      : undefined;
  const allowedInCurrentMode =
    props.mode === "combat" ||
    (props.mode === "shop" && Boolean(def?.usableInShop));
  const canUse =
    allowedInCurrentMode && runStore.run
      ? isImbue
        ? selectedHandUid
          ? def?.canUse(runStore.run, { pieceUid: selectedHandUid })
          : { ok: false }
        : def?.canUse(runStore.run)
      : { ok: false };
  const tip = def ? buildTrickTooltip(def) : undefined;
  return {
    def,
    name: tip?.name ?? item.defId,
    category: tip?.category ?? "Trick",
    rarity: def?.rarity,
    description: tip?.description ?? "",
    keywords: tip?.keywords,
    sections: tip?.sections,
    visual: tip?.visual ?? fallbackVisual,
    usable: Boolean(canUse?.ok),
    useLabel: "Use trick",
    isMaterialImbue: false,
    sellValue: getSellValueForTrick(def),
  };
}

// Active Volatile for local Sell box (either selected or dragged)
const activeVolatileUid = computed<string | null>(() => {
  if (
    interaction.draggingPiece.value?.active &&
    interaction.draggingPiece.value.source === "volatile"
  ) {
    return interaction.draggingPiece.value.uid;
  }
  if (interaction.selectedPiece.value?.source === "volatile") {
    return interaction.selectedPiece.value.uid;
  }
  return null;
});

// Active Trick for local Use / Sell bar (either selected or dragged)
const activeTrickItem = computed<OwnedItemState | null>(() => {
  const uid = interaction.draggingTrick.value?.active
    ? interaction.draggingTrick.value.uid
    : interaction.selectedTrickUid.value;
  if (!uid) return null;
  return tricks.value.find((t) => t.uid === uid) ?? null;
});

const activeTrickMeta = computed(() =>
  activeTrickItem.value ? trickMeta(activeTrickItem.value) : null,
);

const draggedPieceObj = computed<PieceInstance | null>(() => {
  const d = interaction.draggingPiece.value;
  if (!d || !d.active) return null;
  const pool = d.source === "hand" ? handSlots.value : volatileTray.value;
  return pool.find((p) => p?.uid === d.uid) ?? null;
});

function hitTestBoardCell(x: number, y: number): CellIndex | null {
  const el = document.elementFromPoint(x, y);
  const cellEl = el?.closest("[data-board-cell]") as HTMLElement | null;
  if (!cellEl) return null;
  const raw = cellEl.dataset.boardCell;
  if (raw === undefined) return null;
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 0 && num <= 8) return num as CellIndex;
  return null;
}

function onGlobalPointerMove(ev: PointerEvent) {
  if (!interaction.draggingPiece.value) return;
  interaction.updatePieceDrag(ev.clientX, ev.clientY);
  if (interaction.draggingPiece.value.active) {
    if (interaction.draggingPiece.value.source === "hand") {
      const targetSlot = findReorderIndexByPointer(
        unwrapComponentEl(handListRef.value),
        ":scope > [data-hand-slot]",
        ev.clientX,
        ev.clientY,
      );
      const fromSlot = handSlots.value.findIndex(
        (p) => p?.uid === interaction.draggingPiece.value?.uid,
      );
      if (targetSlot !== null && fromSlot >= 0 && targetSlot !== fromSlot) {
        const container = unwrapComponentEl(handListRef.value);
        const prevLefts = new Map<string, number>();
        if (container) {
          for (const node of container.querySelectorAll<HTMLElement>(
            "[data-hand-piece-uid]",
          )) {
            const uid = node.dataset.handPieceUid;
            if (uid) prevLefts.set(uid, node.getBoundingClientRect().left);
          }
        }
        isReorderingHand.value = true;
        runStore.reorderHand(fromSlot, targetSlot);
        nextTick(() => {
          isReorderingHand.value = false;
          if (!container) return;
          const draggedUid = interaction.draggingPiece.value?.uid;
          for (const node of container.querySelectorAll<HTMLElement>(
            "[data-hand-piece-uid]",
          )) {
            const uid = node.dataset.handPieceUid;
            if (!uid || uid === draggedUid) continue;
            const prevLeft = prevLefts.get(uid);
            if (prevLeft === undefined) continue;
            const dx = prevLeft - node.getBoundingClientRect().left;
            if (Math.abs(dx) > 1) {
              animate(node, {
                x: [dx, 0],
                duration: 180,
                ease: "outCubic",
              });
            }
          }
        });
      }
    } else if (interaction.draggingPiece.value.source === "volatile") {
      const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY);
      interaction.setHoveredSellZone(sellHit);
      if (sellHit !== "volatile") {
        const targetIdx = findReorderIndexByPointer(
          unwrapComponentEl(volatileListRef.value),
          ":scope > [data-volatile-uid]",
          ev.clientX,
          ev.clientY,
        );
        const fromIdx = volatileTray.value.findIndex(
          (p) => p.uid === interaction.draggingPiece.value?.uid,
        );
        if (targetIdx !== null && fromIdx >= 0 && targetIdx !== fromIdx) {
          runStore.reorderVolatiles(fromIdx, targetIdx, false);
          volatileReorderedDuringDrag = true;
        }
      }
    }
    interaction.setHoveredCell(
      props.mode === "combat" ? hitTestBoardCell(ev.clientX, ev.clientY) : null,
    );
  }
}

function onGlobalPointerUp(ev: PointerEvent) {
  window.removeEventListener("pointermove", onGlobalPointerMove);
  window.removeEventListener("pointerup", onGlobalPointerUp);
  const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY);
  const wasVolatileReordered = volatileReorderedDuringDrag;
  volatileReorderedDuringDrag = false;
  const snap = interaction.endPieceDrag();
  interaction.setHoveredSellZone(null);
  if (!snap) return;

  if (snap.active) {
    if (snap.source === "volatile" && sellHit === "volatile") {
      interaction.clearSelection();
      void runStore.shopSell("volatile", snap.uid);
      return;
    }
    if (props.mode === "combat") {
      const cell = hitTestBoardCell(ev.clientX, ev.clientY);
      if (cell !== null) {
        interaction.selectedPiece.value = {
          source: snap.source,
          uid: snap.uid,
        };
        void runStore.playPieceOnCell(cell);
        return;
      }
    }
    if (wasVolatileReordered) {
      runStore.checkpointIfStable();
    }
    interaction.clearSelection();
    return;
  }

  // Short click selects piece (works in Shop too for Sample Hand Imbue Tricks, hand-piece Forges & Volatile Sell button!)
  interaction.selectPiece(snap.source, snap.uid);
}

function onPiecePointerDown(
  source: "hand" | "volatile",
  piece: PieceInstance,
  ev: PointerEvent,
) {
  if (ev.button !== 0) return;
  if (playbackStore.isShopAnimating) return;
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return;
  if (props.mode === "shop") {
    interaction.beginPieceDrag(source, piece.uid, ev.clientX, ev.clientY);
    window.addEventListener("pointermove", onGlobalPointerMove);
    window.addEventListener("pointerup", onGlobalPointerUp);
    return;
  }
  if (runStore.run?.combat?.subPhase !== "PLAYER_INPUT") return;
  interaction.beginPieceDrag(source, piece.uid, ev.clientX, ev.clientY);
  window.addEventListener("pointermove", onGlobalPointerMove);
  window.addEventListener("pointerup", onGlobalPointerUp);
}

function onTrickPointerMove(ev: PointerEvent) {
  if (!interaction.draggingTrick.value) return;
  interaction.updateTrickDrag(ev.clientX, ev.clientY);
  if (interaction.draggingTrick.value.active) {
    const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY);
    interaction.setHoveredSellZone(sellHit);
    if (sellHit !== "trick") {
      const targetIdx = findReorderIndexByPointer(
        unwrapComponentEl(trickListRef.value),
        ":scope > [data-trick-uid]",
        ev.clientX,
        ev.clientY,
      );
      const fromIdx = tricks.value.findIndex(
        (t) => t.uid === interaction.draggingTrick.value?.uid,
      );
      if (targetIdx !== null && fromIdx >= 0 && targetIdx !== fromIdx) {
        runStore.reorderTricks(fromIdx, targetIdx, false);
        trickReorderedDuringDrag = true;
      }
    }
  }
}

function onTrickPointerUp(ev: PointerEvent) {
  window.removeEventListener("pointermove", onTrickPointerMove);
  window.removeEventListener("pointerup", onTrickPointerUp);
  const sellHit = interaction.detectSellZoneAtPoint(ev.clientX, ev.clientY);
  const wasTrickReordered = trickReorderedDuringDrag;
  trickReorderedDuringDrag = false;
  const snap = interaction.endTrickDrag();
  if (!snap) return;

  if (snap.active) {
    if (sellHit === "trick") {
      interaction.selectedTrickUid.value = null;
      void runStore.shopSell("trick", snap.uid);
    } else if (wasTrickReordered) {
      runStore.checkpointIfStable();
    }
    return;
  }

  // Short click selects/deselects the Trick to reveal fixed Use / Sell buttons above Tricks
  interaction.selectTrick(snap.uid);
}

function onTrickPointerDown(item: OwnedItemState, ev: PointerEvent) {
  if (ev.button !== 0) return;
  if (playbackStore.isShopAnimating) return;
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return;
  if (
    props.mode === "combat" &&
    runStore.run?.combat?.subPhase !== "PLAYER_INPUT"
  )
    return;
  const meta = trickMeta(item);
  interaction.beginTrickDrag(
    item.uid,
    item.defId,
    meta.name,
    meta.sellValue,
    ev.clientX,
    ev.clientY,
  );
  window.addEventListener("pointermove", onTrickPointerMove);
  window.addEventListener("pointerup", onTrickPointerUp);
}

function useSelectedTrick() {
  const item = activeTrickItem.value;
  if (!item || !runStore.run) return;
  const def = getTrickDef(item.defId);
  if (!def) return;
  if (props.mode === "shop" && !def.usableInShop) return;
  if (props.mode === "combat" && !runStore.run.combat) return;
  interaction.selectedTrickUid.value = null;
  if (def.targetMode === "HAND_PIECE") {
    const sel = interaction.selectedPiece.value;
    if (!sel || sel.source !== "hand") return;
    void runStore.activateTrick(item.uid, { pieceUid: sel.uid });
    return;
  }
  if (def.targetMode === "NONE") {
    void runStore.activateTrick(item.uid);
  } else {
    interaction.beginTrickTargeting(item.uid, def.targetMode);
  }
}

function sellSelectedTrick() {
  const item = activeTrickItem.value;
  if (!item) return;
  interaction.selectedTrickUid.value = null;
  void runStore.shopSell("trick", item.uid);
}

function sellSelectedVolatile() {
  const uid = activeVolatileUid.value;
  if (!uid) return;
  interaction.clearSelection();
  void runStore.shopSell("volatile", uid);
}

watch(
  () => playbackStore.mutatedHandPieceSeq,
  (entry) => {
    if (!entry) return;
    const el = document.querySelector(`[data-hand-piece-uid="${entry.uid}"]`);
    if (!el) return;
    animate(el, {
      opacity: [0.2, 1],
      scale: [0.84, 1.16, 1],
      duration: 500,
      ease: "outQuart",
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

watch(
  () => playbackStore.handPieceModifyBatch,
  async (batch) => {
    if (!batch || batch.items.length === 0) return;
    const batchSeq = batch.seq;
    await nextTick();
    const rate = Math.max(0.25, playbackStore.animationSpeedRate);
    const staggerMs = Math.max(35, Math.round(batch.staggerMs / rate));
    const tasks = batch.items.map(
      (item, idx) =>
        new Promise<void>((resolve) => {
          const runItem = () => {
            const host = rootRef.value ?? document;
            const el = host.querySelector<HTMLElement>(
              `[data-hand-piece-uid="${item.uid}"] .piece-modify-anim`,
            );
            void playPieceModifyJump(el, {
              rate,
              onSwap: () => playbackStore.clearHandPieceOverride(item.uid),
            }).then(() => {
              playbackStore.releaseHeldSelectedHandUid(item.uid);
              resolve();
            });
          };
          if (idx === 0) {
            runItem();
          } else {
            setTimeout(runItem, idx * staggerMs);
          }
        }),
    );
    await Promise.all(tasks);
    if (playbackStore.handPieceModifyBatch?.seq === batchSeq) {
      const onComplete = batch.onComplete;
      playbackStore.finishHandPieceModifyBatch();
      onComplete?.();
    }
  },
);

async function onApplyImbue() {
  const pack = openImbuePack.value;
  const opt = selectedImbueOption.value;
  const piece = selectedImbuePiece.value;
  if (!pack || !opt || !piece || isApplyingImbue.value) return;
  isApplyingImbue.value = true;
  playbackStore.isShopAnimating = true;
  hoverInspector.clearInspected();

  const rate = Math.max(0.25, playbackStore.animationSpeedRate);
  const afterClone = JSON.parse(JSON.stringify(piece)) as PieceInstance;
  if (opt.kind === "material_imbue") {
    applyMaterialToPiece(afterClone, opt.defId as MaterialId);
  } else if (opt.kind === "engraving_imbue") {
    applyEngravingToPiece(afterClone, opt.defId as EngravingId);
  }

  const host = rootRef.value ?? document;
  const el = host.querySelector<HTMLElement>(
    `[data-hand-piece-uid="${piece.uid}"] .piece-modify-anim`,
  );
  await playPieceModifyJump(el, {
    rate,
    onSwap: () => {
      playbackStore.handPieceOverrides = {
        ...playbackStore.handPieceOverrides,
        [piece.uid]: afterClone,
      };
    },
  });
  await new Promise<void>((resolve) =>
    setTimeout(resolve, Math.max(120, Math.round(380 / rate))),
  );

  runStore.shopPickPackOption(opt.uid, { pieceUid: piece.uid });
  playbackStore.clearHandPieceOverride(piece.uid);
  interaction.selectedPackOptionUid.value = null;
  interaction.clearSelection();
  playbackStore.isShopAnimating = false;
  isApplyingImbue.value = false;
}

watch(
  () => playbackStore.shuffleOfFateSequence,
  async (seq) => {
    if (props.mode !== "shop" || !seq || seq.items.length === 0) return;
    const token = ++shuffleRunToken;
    const rate = Math.max(0.25, playbackStore.animationSpeedRate);
    const scale = (ms: number) => Math.max(40, Math.round(ms / rate));

    shuffleDisplayItems.value = seq.items.map((entry, idx) => ({
      key: `${seq.seq}-${idx}-${entry.before.uid}`,
      before: entry.before,
      after: entry.after,
      swapped: false,
    }));

    await nextTick();
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    if (token !== shuffleRunToken) return;

    const modifyStagger = scale(PIECE_MODIFY_STAGGER_MS);
    await Promise.all(
      shuffleDisplayItems.value.map(
        (item, idx) =>
          new Promise<void>((resolve) => {
            const runModify = () => {
              if (token !== shuffleRunToken) {
                resolve();
                return;
              }
              const host = rootRef.value ?? document;
              const el = host.querySelector<HTMLElement>(
                `[data-hand-piece-uid="${item.before.uid}"] .piece-modify-anim`,
              );
              void playPieceModifyJump(el, {
                rate,
                onSwap: () => {
                  if (token !== shuffleRunToken) return;
                  item.swapped = true;
                },
              }).then(resolve);
            };
            if (idx === 0) runModify();
            else setTimeout(runModify, idx * modifyStagger);
          }),
      ),
    );
    if (token !== shuffleRunToken) return;

    await new Promise<void>((resolve) =>
      setTimeout(resolve, Math.max(120, Math.round(380 / rate))),
    );
    if (token !== shuffleRunToken) return;

    shuffleDisplayItems.value = [];
    playbackStore.finishShuffleOfFate();
  },
);

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value });
  }
});

onBeforeUnmount(() => {
  shuffleRunToken++;
  if (shuffleDisplayItems.value.length > 0) {
    shuffleDisplayItems.value = [];
    playbackStore.finishShuffleOfFate();
  }
  window.removeEventListener("pointermove", onGlobalPointerMove);
  window.removeEventListener("pointerup", onGlobalPointerUp);
  window.removeEventListener("pointermove", onTrickPointerMove);
  window.removeEventListener("pointerup", onTrickPointerUp);
  scope?.revert();
});
</script>

<template>
  <footer
    ref="rootRef"
    class="relative shrink-0 px-8 pb-6 pt-2 grid grid-cols-[1fr_auto_1fr] items-end gap-4"
  >
    <!-- Bottom Left: Volatile Tray (left-aligned, animated capsule width) + Local Sell Box Above -->
    <div
      ref="volatileTrayRef"
      class="ttr-chamfer-capsule relative flex min-h-[4.5rem] xl:min-h-[5rem] items-center justify-self-start px-3 py-2"
    >
      <!-- Local Sell Box directly above Volatile Tray (same position for select & drag-to-sell) -->
      <button
        v-if="activeVolatileUid"
        type="button"
        data-sell-zone="volatile"
        class="absolute left-1/2 bottom-full -translate-x-1/2 mb-7 z-50 flex items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-1.5 text-xs font-black uppercase tracking-wider shadow-xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
        :class="
          interaction.hoveredSellZone.value === 'volatile'
            ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
            : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'
        "
        @click="sellSelectedVolatile"
      >
        <UIcon name="i-material-symbols-sell" class="text-sm" />
        <span>Sell · +${{ getSellValueForVolatile() }}</span>
      </button>

      <div
        class="relative z-10 flex shrink-0 flex-col text-[10px] font-bold uppercase tracking-wider text-orange-300/90"
      >
        <span>Volatile</span>
        <span class="text-slate-100 text-xs"
          >{{ displayedVolatileCount }} / {{ runStore.trayCap }}</span
        >
      </div>

      <div
        class="shrink-0 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        :style="volatileAreaStyle"
      >
        <TransitionGroup
          ref="volatileListRef"
          name="ttr-reorder"
          tag="div"
          class="relative flex min-h-14 items-center justify-start gap-2 pl-2"
        >
          <div
            v-for="(piece, vIdx) in volatileTray"
            :key="piece.uid"
            :data-volatile-uid="piece.uid"
            :ref="
              (el) => {
                volatileSlotRefs[vIdx] = el as HTMLElement | null;
              }
            "
            class="relative shrink-0 touch-none"
            :class="isDraggingAny ? 'pointer-events-none' : ''"
            @pointerdown="onPiecePointerDown('volatile', piece, $event)"
            @pointerenter="!isDraggingAny && hoverInspector.inspectPiece(piece)"
            @pointerleave="hoverInspector.clearInspected()"
          >
            <div
              class="relative transition-transform duration-150 ease-out"
              :class="[
                interaction.draggingPiece.value?.active &&
                interaction.draggingPiece.value?.uid === piece.uid
                  ? 'opacity-0'
                  : '',
                !isDraggingAny &&
                interaction.selectedPiece.value?.source === 'volatile' &&
                interaction.selectedPiece.value?.uid === piece.uid
                  ? '-translate-y-2.5'
                  : isDraggingAny
                    ? ''
                    : 'hover:-translate-y-2',
              ]"
            >
              <CommonAppIcon
                kind="volatile"
                :visual="pieceMeta(piece).visual"
                :name="pieceMeta(piece).name"
                :category="pieceMeta(piece).category"
                :description="pieceMeta(piece).description"
                :sections="pieceMeta(piece).sections"
                :live-value="pieceMeta(piece).liveValue"
                :growth-badges="
                  getPieceGrowthBadges(
                    piece,
                    runStore.run,
                    runStore.run?.combat ?? null,
                  )
                "
                :volatile="true"
                :disabled-piece="isPieceDisabled(piece)"
                :selected="
                  !isDraggingAny &&
                  interaction.selectedPiece.value?.source === 'volatile' &&
                  interaction.selectedPiece.value?.uid === piece.uid
                "
                :suppress-floating-tooltip="true"
                size="md"
              />
              <span
                v-if="mode === 'combat' && vIdx < 3"
                class="pointer-events-none absolute -bottom-1 -left-1 z-20 rounded bg-slate-950 border border-slate-700 px-1 text-[9px] font-bold text-slate-400"
              >
                {{ vIdx + 5 }}
              </span>
            </div>
          </div>
        </TransitionGroup>
      </div>
    </div>

    <!-- Bottom Center: Fixed height so toggling between 2 shop buttons and hand tray never shifts UI -->
    <div
      class="ttr-chamfer-capsule relative flex h-[4.5rem] xl:h-[5rem] items-center justify-self-center px-3 py-2"
    >
      <!-- Floating Golden Apply Button above Hand Tray (Coating / Chisel Packs) -->
      <button
        v-if="canApplyImbue"
        type="button"
        class="absolute left-1/2 bottom-full -translate-x-1/2 mb-6 z-50 min-w-[168px] px-6 py-2 rounded-xl bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider border border-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.55)] hover:from-amber-200 hover:to-amber-400 transition-all cursor-pointer whitespace-nowrap"
        @click="onApplyImbue"
      >
        {{ applyImbueLabel }}
      </button>

      <Transition
        mode="out-in"
        enter-active-class="transition-all duration-200 ease-out"
        enter-from-class="opacity-0 translate-y-1.5 scale-95"
        enter-to-class="opacity-100 translate-y-0 scale-100"
        leave-active-class="transition-all duration-150 ease-in"
        leave-from-class="opacity-100 translate-y-0 scale-100"
        leave-to-class="opacity-0 translate-y-1.5 scale-95"
      >
        <div
          v-if="!showHandInCenter"
          key="shop-buttons"
          class="flex items-center gap-3 px-2 py-0.5"
        >
          <UButton
            size="lg"
            color="neutral"
            variant="soft"
            icon="i-material-symbols-info"
            class="min-w-[136px] justify-center px-5 py-2.5 text-sm font-extrabold cursor-pointer"
            @click="emit('openRunInfo')"
          >
            Run Info
          </UButton>
          <UButton
            data-bag-button
            size="lg"
            :color="isLowBag ? 'error' : 'neutral'"
            :variant="isLowBag ? 'outline' : 'soft'"
            icon="i-material-symbols-inventory-2"
            class="min-w-[136px] justify-center px-5 py-2.5 text-sm font-extrabold cursor-pointer"
            :class="
              isLowBag
                ? 'border-rose-500/80 text-amber-400 ring-1 ring-amber-500/40'
                : ''
            "
            :title="
              isLowBag
                ? `Low bag warning: ${permanentBagSize} permanent pieces remaining`
                : undefined
            "
            @click="emit('openBag')"
          >
            Bag (<span data-bag-count>{{ bagCount }}</span
            >)
          </UButton>
        </div>

        <div v-else key="hand-tray" class="flex items-center gap-3">
          <!-- Vertically Stacked Run Info & Bag buttons -->
          <div class="flex flex-col gap-1.5 shrink-0">
            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              icon="i-material-symbols-info"
              class="justify-center font-bold cursor-pointer"
              @click="emit('openRunInfo')"
            >
              Run Info
            </UButton>
            <UButton
              data-bag-button
              size="xs"
              :color="isLowBag ? 'error' : 'neutral'"
              :variant="isLowBag ? 'outline' : 'soft'"
              icon="i-material-symbols-inventory-2"
              class="justify-center font-bold cursor-pointer"
              :class="
                isLowBag
                  ? 'border-rose-500/80 text-amber-400 ring-1 ring-amber-500/40'
                  : ''
              "
              :title="
                isLowBag
                  ? `Low bag warning: ${permanentBagSize} permanent pieces remaining`
                  : undefined
              "
              @click="emit('openBag')"
            >
              Bag (<span data-bag-count>{{ bagCount }}</span
              >)
            </UButton>
          </div>

          <div ref="handListRef" class="relative flex items-center gap-2">
            <div
              v-for="(piece, slotIdx) in handSlots"
              :key="slotIdx"
              :data-hand-slot="slotIdx"
              class="relative h-14 w-14 xl:h-16 xl:w-16 shrink-0 flex items-center justify-center"
            >
              <div
                v-if="piece"
                :key="piece.uid"
                :ref="
                  (el) => {
                    handSlotRefs[slotIdx] = el as HTMLElement | null;
                  }
                "
                :data-hand-piece-uid="piece.uid"
                class="relative touch-none"
                :class="isDraggingAny ? 'pointer-events-none' : ''"
                @pointerdown="onPiecePointerDown('hand', piece, $event)"
                @pointerenter="
                  !isDraggingAny &&
                  hoverInspector.inspectPiece(displayedHandPiece(piece))
                "
                @pointerleave="hoverInspector.clearInspected()"
              >
                <div
                  class="relative transition-transform duration-150 ease-out"
                  :class="[
                    interaction.draggingPiece.value?.active &&
                    interaction.draggingPiece.value?.uid === piece.uid
                      ? 'opacity-0'
                      : '',
                    !isDraggingAny && isHandPieceVisuallySelected(piece.uid)
                      ? '-translate-y-2.5'
                      : isDraggingAny
                        ? ''
                        : 'hover:-translate-y-2',
                  ]"
                >
                  <div class="piece-modify-anim relative">
                    <CommonAppIcon
                      kind="piece"
                      :visual="pieceMeta(displayedHandPiece(piece)).visual"
                      :name="pieceMeta(displayedHandPiece(piece)).name"
                      :category="pieceMeta(displayedHandPiece(piece)).category"
                      :description="
                        pieceMeta(displayedHandPiece(piece)).description
                      "
                      :sections="pieceMeta(displayedHandPiece(piece)).sections"
                      :live-value="
                        pieceMeta(displayedHandPiece(piece)).liveValue
                      "
                      :growth-badges="
                        getPieceGrowthBadges(
                          displayedHandPiece(piece),
                          runStore.run,
                          runStore.run?.combat ?? null,
                        )
                      "
                      :disabled-piece="
                        isPieceDisabled(displayedHandPiece(piece))
                      "
                      :selected="isHandPieceVisuallySelected(piece.uid)"
                      :suppress-floating-tooltip="true"
                      size="lg"
                    />
                  </div>
                  <span
                    v-if="mode === 'combat'"
                    class="pointer-events-none absolute -bottom-1 -left-1 z-20 rounded bg-slate-950 border border-slate-700 px-1 text-[9px] font-bold text-slate-400"
                  >
                    {{ slotIdx + 1 }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Discard button (combat only) -->
          <UButton
            v-if="mode === 'combat'"
            size="xs"
            color="warning"
            variant="soft"
            icon="i-material-symbols-refresh"
            :disabled="
              discardsRemaining <= 0 ||
              miserActive ||
              (playbackStore.isPlaying && !playbackStore.allowEarlyInput) ||
              runStore.run?.combat?.subPhase !== 'PLAYER_INPUT'
            "
            class="shrink-0 justify-center font-bold ttr-bloom-btn ttr-bloom-warning"
            @click="runStore.discardAllHandAction()"
          >
            Discard {{ discardsRemaining }}/{{ discardCap }}
          </UButton>
        </div>
      </Transition>
    </div>

    <!-- Bottom Right: Tricks (right-aligned, label on right, animated capsule width) + Use (left) & Sell (above) -->
    <div
      class="ttr-chamfer-capsule relative flex min-h-[4.5rem] xl:min-h-[5rem] items-center justify-end justify-self-end px-3 py-2"
    >
      <!-- Use Button directly to the left of the Tricks capsule -->
      <button
        v-if="
          activeTrickItem &&
          activeTrickMeta &&
          activeTrickMeta.usable &&
          !interaction.draggingTrick.value?.active
        "
        type="button"
        class="absolute right-full mr-3 top-1/2 -translate-y-1/2 z-50 flex items-center justify-center gap-1 rounded-xl border-2 border-sky-400 bg-sky-950/95 px-3 py-2 text-xs font-black uppercase tracking-wider text-sky-200 shadow-xl hover:bg-sky-900 cursor-pointer whitespace-nowrap"
        @click="useSelectedTrick"
      >
        <UIcon name="i-material-symbols-play-arrow" class="text-sm" />
        <span>{{ activeTrickMeta.useLabel }}</span>
      </button>

      <!-- Sell Button centered above the Tricks capsule -->
      <button
        v-if="activeTrickItem && activeTrickMeta"
        type="button"
        data-sell-zone="trick"
        class="absolute left-1/2 bottom-full -translate-x-1/2 mb-7 z-50 flex items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-1.5 text-xs font-black uppercase tracking-wider shadow-xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
        :class="
          interaction.hoveredSellZone.value === 'trick'
            ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
            : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80'
        "
        @click="sellSelectedTrick"
      >
        <UIcon name="i-material-symbols-sell" class="text-sm shrink-0" />
        <span>Sell · +${{ activeTrickMeta.sellValue }}</span>
      </button>

      <!-- Tricks Slot Area (right-aligned, animated width) -->
      <div
        class="shrink-0 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        :style="trickAreaStyle"
      >
        <TransitionGroup
          ref="trickListRef"
          name="ttr-reorder"
          tag="div"
          class="relative flex min-h-14 items-center justify-end gap-2.5 pr-2.5"
        >
          <div
            v-for="item in tricks"
            :key="item.uid"
            :data-trick-uid="item.uid"
            class="relative flex shrink-0 flex-col items-center touch-none"
            :class="isDraggingAny ? 'pointer-events-none' : ''"
            @pointerdown="onTrickPointerDown(item, $event)"
          >
            <div
              class="transition-transform duration-150 ease-out"
              :class="[
                interaction.draggingTrick.value?.active &&
                interaction.draggingTrick.value?.uid === item.uid
                  ? 'opacity-0'
                  : '',
                !isDraggingAny &&
                (interaction.selectedTrickUid.value === item.uid ||
                  (mode === 'combat' &&
                    interaction.activeTrickUid.value === item.uid))
                  ? '-translate-y-3.5'
                  : isDraggingAny
                    ? ''
                    : 'hover:-translate-y-2',
              ]"
            >
              <CommonAppIcon
                kind="trick"
                :visual="trickMeta(item).visual"
                :name="trickMeta(item).name"
                :category="trickMeta(item).category"
                :rarity="trickMeta(item).rarity"
                :description="trickMeta(item).description"
                :keywords="trickMeta(item).keywords"
                :sections="trickMeta(item).sections"
                :selected="
                  !isDraggingAny &&
                  (interaction.selectedTrickUid.value === item.uid ||
                    (mode === 'combat' &&
                      interaction.activeTrickUid.value === item.uid))
                "
                :plain-rect="trickMeta(item).isMaterialImbue"
                :suppress-floating-tooltip="isDraggingAny"
                size="md"
              />
            </div>
          </div>
        </TransitionGroup>
      </div>

      <div
        class="flex shrink-0 flex-col items-end text-right text-[10px] font-bold uppercase tracking-wider text-slate-400"
      >
        <span>Tricks</span>
        <span class="text-slate-100 text-xs"
          >{{ tricks.length }} / {{ runStore.effectiveConfig.trickCap }}</span
        >
      </div>
    </div>

    <!-- Floating Cursor Ghost while dragging Piece -->
    <Teleport to="body">
      <div
        v-if="interaction.draggingPiece.value?.active && draggedPieceObj"
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110"
        :style="{
          left: `${interaction.draggingPiece.value.x}px`,
          top: `${interaction.draggingPiece.value.y}px`,
        }"
      >
        <CommonAppIcon
          :kind="draggedPieceObj.isVolatile ? 'volatile' : 'piece'"
          :visual="pieceMeta(draggedPieceObj).visual"
          :name="pieceMeta(draggedPieceObj).name"
          :category="pieceMeta(draggedPieceObj).category"
          :description="pieceMeta(draggedPieceObj).description"
          :sections="pieceMeta(draggedPieceObj).sections"
          :live-value="pieceMeta(draggedPieceObj).liveValue"
          :growth-badges="
            getPieceGrowthBadges(
              draggedPieceObj,
              runStore.run,
              runStore.run?.combat ?? null,
            )
          "
          :disabled-piece="isPieceDisabled(draggedPieceObj)"
          :volatile="Boolean(draggedPieceObj.isVolatile)"
          :selected="true"
          size="lg"
          :suppress-floating-tooltip="true"
        />
      </div>

      <!-- Floating Cursor Ghost while dragging Trick -->
      <div
        v-if="
          interaction.draggingTrick.value?.active &&
          activeTrickItem &&
          activeTrickMeta
        "
        class="pointer-events-none fixed z-[9998] -translate-x-1/2 -translate-y-1/2 scale-110"
        :style="{
          left: `${interaction.draggingTrick.value.x}px`,
          top: `${interaction.draggingTrick.value.y}px`,
        }"
      >
        <CommonAppIcon
          kind="trick"
          :visual="activeTrickMeta.visual"
          :name="activeTrickMeta.name"
          :category="activeTrickMeta.category"
          :rarity="activeTrickMeta.rarity"
          :description="activeTrickMeta.description"
          :sections="activeTrickMeta.sections"
          :plain-rect="activeTrickMeta.isMaterialImbue"
          :selected="true"
          :suppress-floating-tooltip="true"
          size="md"
        />
      </div>
    </Teleport>
  </footer>
</template>
