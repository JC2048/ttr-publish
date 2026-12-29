<script setup lang="ts">
import { animate, createScope, spring, stagger } from "animejs";
import { playPieceModifyJump } from "~/composables/usePieceModifyAnimation";
import {
  animateArriveFromTop,
  animateLeaveUpFade,
} from "~/composables/useFlyAnimation";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useBoardInteraction } from "~/composables/useBoardInteraction";
import {
  getItemGrowthBadges,
  getPieceGrowthBadges,
  getTileGrowthBadges,
} from "~/composables/useGrowthBadges";
import { useGridKeyMap } from "~/composables/useGridKeyMap";
import { useHoverInspector } from "~/composables/useHoverInspector";
import {
  computeLineHighlights,
  getLineHighlightClass,
  getLineHighlightStyle,
} from "~/composables/useLineHighlights";
import { buildPieceTooltip } from "~/composables/usePieceTooltip";
import {
  BOARD_CELL_POLYGON_POINTS,
  tailwindColorToCss,
} from "~/composables/usePolygonShape";
import {
  areBeaconTagsMergeCompatible,
  canSellOrMoveBeacon,
  getBeaconLevel,
  getBeaconMaxEffectLevel,
  getBeaconMaxUpgradeLevel,
  getBeaconStepsToNextLevel,
  getEffectiveBeaconLevel,
  getMirroredMaterialForCell,
  getSellValueForBeacon,
  isBeaconMaxed,
  isPieceDisabled,
  isTileDisabled,
} from "~/engine/effects";
import { getBeaconDef, getTileDef } from "~/engine/factories";
import { previewPiecePlacement, type PlacementPreviewResult } from "~/engine/placementPreview";
import { usePlaybackStore } from "~/stores/usePlaybackStore";
import { useRunStore } from "~/stores/useRunStore";
import type {
  CellIndex,
  LineId,
  MaterialId,
  OwnedItemState,
  PieceInstance,
  VisualToken,
} from "~/engine/types";

const props = withDefaults(
  defineProps<{
    mode: "combat" | "prep" | "shop";
    tileInstallMode?: boolean;
    compact?: boolean;
  }>(),
  {
    tileInstallMode: false,
    compact: false,
  },
);

const runStore = useRunStore();
const playbackStore = usePlaybackStore();
const interaction = useBoardInteraction();
const hoverInspector = useHoverInspector();
const { cellToDigit } = useGridKeyMap();

const rootRef = ref<HTMLElement | null>(null);
const transformFlashCells = ref<Record<number, number>>({});
let scope: ReturnType<typeof createScope> | null = null;

function flashTransformCell(cell: CellIndex) {
  const token = Date.now() + cell;
  transformFlashCells.value = { ...transformFlashCells.value, [cell]: token };
  setTimeout(() => {
    if (transformFlashCells.value[cell] === token) {
      const copy = { ...transformFlashCells.value };
      delete copy[cell];
      transformFlashCells.value = copy;
    }
  }, 580);
}

const topBeacons: readonly LineId[] = ["D0", "C0", "C1", "C2", "D1"];
const leftBeacons: readonly LineId[] = ["R0", "R1", "R2"];

const perimeterLineHighlights = computed(() => computeLineHighlights(runStore.run));

function perimeterHighlightClass(lineId: LineId): string {
  return getLineHighlightClass(perimeterLineHighlights.value[lineId]);
}

function perimeterHighlightStyle(lineId: LineId): Record<string, string> {
  return getLineHighlightStyle(perimeterLineHighlights.value[lineId]);
}

const activeTiles = computed<(OwnedItemState | null)[]>(() => {
  return (
    runStore.run?.combat?.tiles ??
    runStore.run?.tiles ??
    Array.from({ length: 9 }, () => null)
  );
});

const activeBeacons = computed<Record<LineId, OwnedItemState | null>>(() => {
  return (
    runStore.run?.combat?.beacons ??
    runStore.run?.beacons ?? {
      R0: null,
      R1: null,
      R2: null,
      C0: null,
      C1: null,
      C2: null,
      D0: null,
      D1: null,
    }
  );
});

function getIncomingBeaconInfo(): {
  defId: string;
  beaconTag?: OwnedItemState["beaconTag"] | null;
  sourceLine?: LineId;
} | null {
  const draggingLine = interaction.draggingBeaconLine.value;
  if (draggingLine) {
    const b = activeBeacons.value[draggingLine];
    if (!b) return null;
    return { defId: b.defId, beaconTag: b.beaconTag, sourceLine: draggingLine };
  }
  const shopOfferUid = interaction.draggingShopBeaconOfferUid.value;
  if (shopOfferUid) {
    const offer = runStore.run?.shop?.itemOffers.find(
      (o) => o.uid === shopOfferUid,
    );
    if (!offer || offer.kind !== "beacon") return null;
    return { defId: offer.defId, beaconTag: offer.beaconTag };
  }
  const pendingDefId = runStore.run?.shop?.pendingBeaconDefId;
  if (pendingDefId) {
    return {
      defId: pendingDefId,
      beaconTag: runStore.run?.shop?.pendingBeaconTag ?? null,
    };
  }
  return null;
}

function canAcceptPendingOrDraggedBeacon(lineId: LineId): boolean {
  const existing = activeBeacons.value[lineId];
  const incoming = getIncomingBeaconInfo();
  if (!incoming || incoming.sourceLine) return false;
  if (existing === null) return true;
  const def = getBeaconDef(existing.defId);
  return Boolean(
    def &&
    existing.defId === incoming.defId &&
    !isBeaconMaxed(existing, def) &&
    areBeaconTagsMergeCompatible(existing.beaconTag, incoming.beaconTag),
  );
}

function canShowUpgradeDropBox(lineId: LineId): boolean {
  if (!runStore.canSwapBeacons) return false;
  const existing = activeBeacons.value[lineId];
  if (!existing) return false;
  const incoming = getIncomingBeaconInfo();
  if (!incoming) return false;
  if (incoming.sourceLine === lineId) return false;
  const def = getBeaconDef(existing.defId);
  return Boolean(
    def &&
    existing.defId === incoming.defId &&
    !isBeaconMaxed(existing, def) &&
    areBeaconTagsMergeCompatible(existing.beaconTag, incoming.beaconTag),
  );
}

const hoveredUpgradeLine = ref<LineId | null>(null);

const BEACON_LEVEL_ROMAN = ["", "I", "II", "III", "IV"] as const;

function getBeaconLevelBadge(lineId: LineId): {
  label: string | null;
  isMax: boolean;
  isEnhanced: boolean;
} | null {
  const b = activeBeacons.value[lineId];
  if (!b) return null;
  const def = getBeaconDef(b.defId);
  if (!def) return null;
  const storedLvl = getBeaconLevel(b);
  const crowned = Boolean(runStore.run?.combat?.crowningActiveThisSession);
  const lvl = getEffectiveBeaconLevel(b, def, crowned);
  const maxUpgradeLvl = getBeaconMaxUpgradeLevel(def);
  const isEnhanced = lvl > maxUpgradeLvl;
  const isMax = storedLvl >= maxUpgradeLvl || lvl >= maxUpgradeLvl;
  if (isMax || isEnhanced) {
    return { label: null, isMax: true, isEnhanced };
  }
  const req = getBeaconStepsToNextLevel(def, storedLvl);
  const prog = b.upgradeProgress ?? 0;
  const roman = BEACON_LEVEL_ROMAN[lvl] ?? String(lvl);
  if (req > 0 && prog > 0) return { label: `${roman}·${prog}/${req}`, isMax: false, isEnhanced: false };
  if (lvl > 1) return { label: roman, isMax: false, isEnhanced: false };
  return null;
}

const grid = computed<(PieceInstance | null)[]>(() => {
  if (playbackStore.displayGrid !== null) return playbackStore.displayGrid;
  return runStore.run?.combat?.grid ?? Array.from({ length: 9 }, () => null);
});

const sealedCells = computed<CellIndex[]>(
  () => runStore.run?.combat?.sealedCells ?? [],
);
const crackedCells = computed<CellIndex[]>(
  () => runStore.run?.combat?.crackedCells ?? [],
);

const highlightedBeaconCells = computed(() =>
  interaction.getHighlightedBeaconCells(),
);

const cellSizeClass = computed(() =>
  props.compact ? "h-16 w-16" : "h-24 w-24 xl:h-[104px] xl:w-[104px]",
);

// Live line & fork preview when hovering/dragging a player piece over an empty cell
const activeSelectedPieceObj = computed<PieceInstance | null>(() => {
  const combat = runStore.run?.combat;
  if (!combat) return null;
  const sel = interaction.draggingPiece.value
    ? {
        source: interaction.draggingPiece.value.source,
        uid: interaction.draggingPiece.value.uid,
      }
    : interaction.selectedPiece.value;
  if (!sel) return null;
  const pool = sel.source === "hand" ? combat.hand : combat.volatileTray;
  return pool.find((p) => p?.uid === sel.uid) ?? null;
});

const activePreviewSel = computed<{ source: "hand" | "volatile"; uid: string } | null>(() => {
  if (interaction.draggingPiece.value) {
    return {
      source: interaction.draggingPiece.value.source,
      uid: interaction.draggingPiece.value.uid,
    };
  }
  return interaction.selectedPiece.value;
});

const previewResult = computed<PlacementPreviewResult | null>(() => {
  const run = runStore.run;
  const combat = run?.combat;
  const hovered = interaction.hoveredCell.value;
  const sel = activePreviewSel.value;
  if (props.mode !== "combat" || !run || !combat || hovered === null || !sel) {
    return null;
  }
  return previewPiecePlacement(run, sel.source, sel.uid, hovered);
});

const previewCells = computed<Set<number>>(
  () => new Set(previewResult.value?.allScoredCells ?? []),
);

const activeCyclePreviewCells = computed<Set<number>>(() => {
  const pr = previewResult.value;
  if (!pr || pr.lines.length < 2) return new Set();
  const idx = interaction.activePreviewLineIndex.value % pr.lines.length;
  return new Set(pr.lines[idx]?.cells ?? []);
});

const activePreviewLineInfo = computed(() => {
  const pr = previewResult.value;
  if (!pr || pr.lines.length === 0) return null;
  const idx = interaction.activePreviewLineIndex.value % pr.lines.length;
  const line = pr.lines[idx];
  if (!line) return null;
  return {
    label: line.label,
    index: idx,
    totalLines: pr.lines.length,
    forkMult: pr.forkMult,
  };
});

const previewBeaconLines = computed<Set<LineId>>(
  () =>
    new Set(
      (previewResult.value?.lines ?? [])
        .map((l) => l.line.beaconLineId)
        .filter((id): id is LineId => id !== null),
    ),
);

let previewCycleTimer: ReturnType<typeof setInterval> | null = null;
function stopPreviewCycleTimer() {
  if (previewCycleTimer !== null) {
    clearInterval(previewCycleTimer);
    previewCycleTimer = null;
  }
}

watch(
  [previewResult, () => interaction.hoveredCell.value],
  ([pr]) => {
    interaction.placementPreview.value = pr;
    interaction.activePreviewLineIndex.value = 0;
    stopPreviewCycleTimer();
    if (pr && pr.lines.length >= 2) {
      // UI speed only (0.5x): intentionally not scaled by playbackStore speed multipliers.
      previewCycleTimer = setInterval(() => {
        const cur = interaction.placementPreview.value;
        if (!cur || cur.lines.length < 2) {
          stopPreviewCycleTimer();
          return;
        }
        interaction.activePreviewLineIndex.value =
          (interaction.activePreviewLineIndex.value + 1) % cur.lines.length;
      }, 2200);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  stopPreviewCycleTimer();
  interaction.placementPreview.value = null;
  interaction.activePreviewLineIndex.value = 0;
});

const innerTileClipStyle = {
  clipPath:
    "polygon(12% 2%, 88% 2%, 98% 12%, 98% 88%, 88% 98%, 12% 98%, 2% 88%, 2% 12%)",
};

function getBoardCellFill(cell: CellIndex): string {
  if (
    props.mode === "combat" &&
    !grid.value[cell] &&
    !isCellBlocked(cell) &&
    activeSelectedPieceObj.value &&
    interaction.hoveredCell.value === cell
  ) {
    return "color-mix(in srgb, var(--color-sky-500) 20%, transparent)";
  }
  const meta = getTileMeta(cell);
  if (meta) {
    return tailwindColorToCss(
      meta.def.visual.bgClass,
      "bg",
      "color-mix(in srgb, var(--color-slate-900) 85%, transparent)",
    );
  }
  return "color-mix(in srgb, var(--color-slate-900) 85%, transparent)";
}

function getBoardCellStroke(cell: CellIndex): string {
  if (sealedCells.value.includes(cell) || crackedCells.value.includes(cell))
    return "var(--color-red-500)";
  if (isCellHighlighted(cell)) return "var(--color-sky-400)";
  if (props.tileInstallMode) return "var(--color-amber-400)";
  if (cellQuickCompareGlow(cell)) return "var(--color-amber-300)";
  if (interaction.trickSelectedCells.value.includes(cell))
    return "var(--color-violet-400)";
  if (
    props.mode === "combat" &&
    !grid.value[cell] &&
    !isCellBlocked(cell) &&
    activeSelectedPieceObj.value &&
    interaction.hoveredCell.value === cell
  ) {
    return "var(--color-sky-300)";
  }
  const meta = getTileMeta(cell);
  if (meta) {
    return tailwindColorToCss(
      meta.def.visual.borderClass,
      "border",
      "color-mix(in srgb, var(--color-slate-700) 80%, transparent)",
    );
  }
  return "color-mix(in srgb, var(--color-slate-700) 80%, transparent)";
}

function getBoardCellFilter(cell: CellIndex): Record<string, string> {
  if (isCellHighlighted(cell)) {
    return { filter: "drop-shadow(0 0 10px rgba(56, 189, 248, 0.45))" };
  }
  if (cellQuickCompareGlow(cell)) {
    return { filter: "drop-shadow(0 0 8px rgba(251, 191, 36, 0.5))" };
  }
  if (interaction.trickSelectedCells.value.includes(cell)) {
    return { filter: "drop-shadow(0 0 8px rgba(167, 139, 250, 0.55))" };
  }
  return {};
}

function getBeaconVisual(lineId: LineId): {
  visual: VisualToken;
  name: string;
  category: string;
  description: string;
  liveValue?: string;
} {
  const item = activeBeacons.value[lineId];
  if (!item) {
    return {
      visual: {
        icon: "i-material-symbols-add",
        bgClass: "bg-slate-900/70",
        borderClass: "border-slate-700/80 border-dashed",
        iconColorClass: "text-slate-600",
      },
      name: "Empty Beacon",
      category: "Perimeter Slot",
      description: runStore.canSwapBeacons
        ? "Drag a Beacon here to watch this line."
        : "Locked during combat.",
      activeLevel: undefined,
      growthBadges: [],
    };
  }
  const def = getBeaconDef(item.defId);
  return {
    visual: def?.visual ?? {
      icon: "i-material-symbols-wb-sunny",
      bgClass: "bg-slate-800",
      borderClass: "border-slate-500",
      iconColorClass: "text-slate-200",
    },
    name: def?.name ?? item.defId,
    category: def?.category ?? "Beacon",
    description: def?.description ?? "",
    liveValue: def?.getLiveBadge?.(item),
    growthBadges: getItemGrowthBadges(item),
    activeLevel: getBeaconLevel(item),
  };
}

function getTileMeta(cell: CellIndex) {
  const item = activeTiles.value[cell];
  if (!item) return null;
  const def = getTileDef(item.defId);
  if (!def) return null;
  return { item, def };
}

function getTileGrowth(cell: CellIndex) {
  const meta = getTileMeta(cell);
  return meta ? getTileGrowthBadges(meta.item) : [];
}

function isTileDormant(cell: CellIndex): boolean {
  const combat = runStore.run?.combat;
  if (!combat) return false;
  const meta = getTileMeta(cell);
  if (!meta) return false;
  if (isTileDisabled(meta.item)) return true;
  if (!meta.def.isDormant) return false;
  return meta.def.isDormant(meta.item, combat);
}

function isTileCellDimmed(cell: CellIndex): boolean {
  if (!isTileDormant(cell)) return false;
  if (props.tileInstallMode) return false;
  if (isCellHighlighted(cell) || isCellBlocked(cell)) return false;
  if (cellQuickCompareGlow(cell)) return false;
  if (interaction.trickSelectedCells.value.includes(cell)) return false;
  if (
    props.mode === "combat" &&
    !grid.value[cell] &&
    activeSelectedPieceObj.value &&
    interaction.hoveredCell.value === cell
  ) {
    return false;
  }
  return true;
}

function getTileIcon(cell: CellIndex): string {
  const meta = getTileMeta(cell);
  if (!meta) return "";
  if (meta.item.defId === "conveyor_tile") {
    const dir = meta.item.runtime?.direction;
    if (dir === "up") return "i-material-symbols-north";
    if (dir === "down") return "i-material-symbols-south";
    if (dir === "left") return "i-material-symbols-west";
    return "i-material-symbols-east";
  }
  return meta.def.visual.icon;
}

const MIRROR_GLOW_COLORS: Partial<Record<MaterialId, string>> = {
  steel: "rgba(56,189,248,0.55)",
  gold: "rgba(251,191,36,0.55)",
  glass: "rgba(103,232,249,0.55)",
  fiberglass: "rgba(103,232,249,0.55)",
  jade: "rgba(52,211,153,0.55)",
  clear_jade: "rgba(52,211,153,0.55)",
  obsidian: "rgba(192,132,252,0.55)",
  amber: "rgba(251,146,60,0.55)",
  copper: "rgba(45,212,191,0.55)",
  neon: "rgba(244,114,182,0.55)",
};

function getMirroredMat(cell: CellIndex): MaterialId | null {
  const combat = runStore.run?.combat;
  if (!combat) return null;
  return getMirroredMaterialForCell(combat, cell);
}

function getMirrorGlowColor(cell: CellIndex): string | undefined {
  const mat = getMirroredMat(cell);
  return mat ? MIRROR_GLOW_COLORS[mat] : undefined;
}

function getPieceMeta(piece: PieceInstance, cell?: CellIndex) {
  return buildPieceTooltip(
    piece,
    cell !== undefined ? getMirroredMat(cell) : null,
    runStore.run,
    runStore.run?.combat ?? null,
  );
}

function isCellHighlighted(cell: CellIndex): boolean {
  return (
    highlightedBeaconCells.value.includes(cell) ||
    playbackStore.highlightedCells.includes(cell) ||
    previewCells.value.has(cell)
  );
}

function isCellBlocked(cell: CellIndex): boolean {
  return sealedCells.value.includes(cell) || crackedCells.value.includes(cell);
}

function cellPopSeq(cell: CellIndex): number {
  const target = playbackStore.activePopTarget;
  if (!target) return 0;
  if (
    (target.kind === "piece" || target.kind === "tile" || target.kind === "beacon") &&
    target.cell === cell
  ) {
    return target.seq;
  }
  return 0;
}

function beaconPopSeq(lineId: LineId): number {
  const target = playbackStore.activePopTarget;
  if (!target) return 0;
  if (target.kind === "beacon" && target.lineId === lineId) return target.seq;
  return 0;
}

function beaconActiveGlow(lineId: LineId): boolean {
  return (
    previewBeaconLines.value.has(lineId) ||
    (props.mode === "shop" &&
      interaction.shopHoveredKind.value === "beacon" &&
      activeBeacons.value[lineId] !== null)
  );
}

function cellQuickCompareGlow(cell: CellIndex): boolean {
  return (
    props.mode === "shop" &&
    interaction.shopHoveredKind.value === "tile" &&
    activeTiles.value[cell] !== null
  );
}

function onCellClick(cell: CellIndex) {
  if (props.tileInstallMode) {
    const srcEl = document.querySelector(
      "[data-pack-opt-active-tile]",
    ) as HTMLElement | null;
    animateLeaveUpFade(srcEl, () => {
      runStore.shopInstallPendingTile(cell);
    });
    return;
  }
  if (
    interaction.activeTrickUid.value &&
    interaction.trickTargetMode.value === "TILE_CELL"
  ) {
    runStore.activateTrick(interaction.activeTrickUid.value, { cell });
    return;
  }
  if (props.mode !== "combat") return;
  if (playbackStore.isPlaying && !playbackStore.allowEarlyInput) return;
  if (interaction.activeTrickUid.value) {
    const mode = interaction.trickTargetMode.value;
    if (mode === "ENEMY_CELL") {
      runStore.activateTrick(interaction.activeTrickUid.value, { cell });
    } else if (mode === "TWO_OCCUPIED_CELLS") {
      const list = interaction.trickSelectedCells.value;
      if (!list.includes(cell)) list.push(cell);
      if (list.length === 2) {
        runStore.activateTrick(interaction.activeTrickUid.value, {
          cells: [list[0]!, list[1]!],
        });
      }
    }
    return;
  }
  if (interaction.selectedPiece.value) {
    runStore.playPieceOnCell(cell);
  }
}

function onBeaconEnter(lineId: LineId) {
  interaction.setHoveredBeaconLine(lineId);
  hoverInspector.inspectBeacon(lineId, activeBeacons.value[lineId] ?? null);
}

function onBeaconLeave(lineId: LineId) {
  interaction.setHoveredBeaconLine(null);
  if (
    hoverInspector.inspected.value?.kind === "beacon" &&
    hoverInspector.inspected.value.lineId === lineId
  ) {
    hoverInspector.clearInspected();
  }
}

function syncHoveredCellInspector(cell: CellIndex) {
  const piece = grid.value[cell] ?? null;
  const tile = activeTiles.value[cell] ?? null;
  const locked = isCellBlocked(cell);
  if (!piece && !tile && !locked) {
    if (
      hoverInspector.inspected.value?.kind === "cell" &&
      hoverInspector.inspected.value.cell === cell
    ) {
      hoverInspector.clearInspected();
    }
    return;
  }
  hoverInspector.inspectCell(cell, piece, tile, locked);
}

function onCellEnter(cell: CellIndex) {
  interaction.setHoveredCell(cell);
  syncHoveredCellInspector(cell);
}

watch(
  () => {
    const cell = interaction.hoveredCell.value;
    if (cell === null) return null;
    return {
      cell,
      dragging: interaction.isDraggingAny.value,
      piece: grid.value[cell] ?? null,
      tile: activeTiles.value[cell] ?? null,
      locked: isCellBlocked(cell),
    };
  },
  (snap) => {
    if (!snap || snap.dragging) return;
    const cur = hoverInspector.inspected.value;
    if (cur !== null && (cur.kind !== "cell" || cur.cell !== snap.cell)) return;
    syncHoveredCellInspector(snap.cell);
  },
  { deep: true },
);

watch(
  () => {
    const lineId = interaction.hoveredBeaconLine.value;
    if (!lineId) return null;
    return {
      lineId,
      dragging: interaction.isDraggingAny.value,
      beacon: activeBeacons.value[lineId] ?? null,
    };
  },
  (snap) => {
    if (!snap || snap.dragging) return;
    const cur = hoverInspector.inspected.value;
    if (cur?.kind !== "beacon" || cur.lineId !== snap.lineId) return;
    hoverInspector.inspectBeacon(snap.lineId, snap.beacon);
  },
  { deep: true },
);

function onCellLeave(cell: CellIndex) {
  if (interaction.hoveredCell.value === cell) interaction.setHoveredCell(null);
  if (
    hoverInspector.inspected.value?.kind === "cell" &&
    hoverInspector.inspected.value.cell === cell
  ) {
    hoverInspector.clearInspected();
  }
}

const selectedBeaconLine = interaction.selectedBeaconLine;
const beaconSellZoneHovered = ref(false);

const activeSellBeaconLine = computed<LineId | null>(() => {
  if (!runStore.canSellBeacons) return null;
  const line = interaction.draggingBeaconLine.value ?? selectedBeaconLine.value;
  if (!line) return null;
  const b = activeBeacons.value[line];
  if (!b || !canSellOrMoveBeacon(b)) return null;
  return line;
});

const activeSellBeaconPayout = computed(() => {
  const line = activeSellBeaconLine.value;
  if (!line) return 0;
  const b = activeBeacons.value[line];
  if (!b) return 0;
  return getSellValueForBeacon(b, runStore.effectiveConfig);
});

function onBeaconClick(lineId: LineId) {
  if (props.mode === "shop" && runStore.run?.shop?.pendingBeaconDefId) {
    if (canAcceptPendingOrDraggedBeacon(lineId)) {
      runStore.shopInstallPendingBeacon(lineId);
    }
    return;
  }
  const b = activeBeacons.value[lineId];
  if (
    !b ||
    (props.mode !== "shop" && (!runStore.canSellBeacons || !canSellOrMoveBeacon(b)))
  ) {
    interaction.selectBeacon(null);
    return;
  }
  interaction.selectBeacon(lineId);
}

function canDragBeacon(lineId: LineId): boolean {
  const b = activeBeacons.value[lineId];
  if (!b || !canSellOrMoveBeacon(b)) return false;
  return runStore.canSwapBeacons || runStore.canSellBeacons;
}

function onBeaconDragStart(lineId: LineId, ev?: DragEvent) {
  if (!canDragBeacon(lineId)) return;
  if (ev?.dataTransfer) {
    ev.dataTransfer.setData("text/plain", `beacon:${lineId}`);
    ev.dataTransfer.effectAllowed = "move";
  }
  interaction.draggingBeaconLine.value = lineId;
}

function onBeaconDragEnd() {
  interaction.draggingBeaconLine.value = null;
  beaconSellZoneHovered.value = false;
  hoveredUpgradeLine.value = null;
}

function onBeaconUpgradeDrop(targetLineId: LineId) {
  hoveredUpgradeLine.value = null;
  const shopOfferUid = interaction.draggingShopBeaconOfferUid.value;
  if (shopOfferUid && props.mode === "shop") {
    interaction.draggingShopBeaconOfferUid.value = null;
    if (canShowUpgradeDropBox(targetLineId)) {
      runStore.shopBuyOffer(shopOfferUid, targetLineId);
    }
    return;
  }
  if (props.mode === "shop" && runStore.run?.shop?.pendingBeaconDefId) {
    if (canShowUpgradeDropBox(targetLineId)) {
      runStore.shopInstallPendingBeacon(targetLineId);
    }
    return;
  }
  const from = interaction.draggingBeaconLine.value;
  onBeaconDragEnd();
  if (from && from !== targetLineId) {
    runStore.mergeBeacons(from, targetLineId);
    selectedBeaconLine.value = null;
  }
}

function onBeaconDrop(targetLineId: LineId) {
  const shopOfferUid = interaction.draggingShopBeaconOfferUid.value;
  if (shopOfferUid && props.mode === "shop") {
    interaction.draggingShopBeaconOfferUid.value = null;
    if (canAcceptPendingOrDraggedBeacon(targetLineId)) {
      runStore.shopBuyOffer(shopOfferUid, targetLineId);
    }
    return;
  }
  const from = interaction.draggingBeaconLine.value;
  onBeaconDragEnd();
  if (!runStore.canSwapBeacons) return;
  if (from && from !== targetLineId) {
    runStore.swapBeacons(from, targetLineId);
    selectedBeaconLine.value = null;
  }
}

function sellActiveBeacon() {
  const line = activeSellBeaconLine.value;
  onBeaconDragEnd();
  selectedBeaconLine.value = null;
  if (line) {
    void runStore.sellBeaconAt(line);
  }
}

function cellPopups(cell: CellIndex) {
  return playbackStore.floatingPopups.filter((p) => p.cell === cell);
}

function beaconPopups(lineId: LineId) {
  return playbackStore.floatingPopups.filter(
    (p) => p.lineId === lineId && p.cell === "global",
  );
}

// Radial Board Wipe shockwave from Center (4)
watch(
  () => playbackStore.wipeWaveSeq,
  (seq) => {
    if (!seq || !rootRef.value) return;
    const cells = rootRef.value.querySelectorAll(".board-cell");
    if (cells.length === 0) return;
    animate(cells, {
      scale: [1, 0.84, 1],
      opacity: [1, 0.45, 1],
      duration: 360,
      delay: stagger(45, { grid: [3, 3], from: "center" }),
      ease: "outQuart",
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

// Piece placement drop-in spring pop
watch(
  () => playbackStore.placementPopCell,
  (entry) => {
    if (!entry || !rootRef.value) return;
    const el = rootRef.value.querySelector(
      `[data-board-cell="${entry.cell}"] .placed-piece-wrap`,
    );
    if (!el) return;
    animate(el, {
      scale: [1.28, 1],
      duration: 300,
      ease: spring({ stiffness: 360, damping: 16 }),
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

// Rapid board piece growth / shatter fade transition (Jade/Wandering/Shatter)
watch(
  () => playbackStore.mutatedCellSeq,
  (entry) => {
    if (!entry || !rootRef.value) return;
    flashTransformCell(entry.cell);
    const el = rootRef.value.querySelector(
      `[data-board-cell="${entry.cell}"] .placed-piece-wrap`,
    );
    if (!el) return;
    animate(el, {
      opacity: [0.18, 1],
      scale: [0.82, 1.16, 1],
      duration: 500,
      ease: "outQuart",
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

// Explicit board piece modification (Surging, Scribe's Nib, Plumb Bob): pop-up → mid-air swap → linger → land
watch(
  () => playbackStore.boardPieceModifySeq,
  (entry) => {
    if (!entry) return;
    const el = rootRef.value?.querySelector<HTMLElement>(
      `[data-board-cell="${entry.cell}"] .placed-piece-wrap`,
    );
    void playPieceModifyJump(el, {
      rate: playbackStore.animationSpeedRate,
      bumpPx: props.compact ? 11 : 17,
      onSwap: () => {
        entry.onSwap();
      },
    });
  },
);

// Tile transformation (e.g., installing/overwriting a Tile from a Shop pack) fade transition
watch(
  () => playbackStore.transformedTileSeq,
  (entry) => {
    if (!entry || !rootRef.value) return;
    flashTransformCell(entry.cell);
    const el = rootRef.value.querySelector(`[data-board-cell="${entry.cell}"]`);
    if (!el) return;
    animateArriveFromTop(el as HTMLElement, playbackStore.animationSpeedRate);
  },
);

// Piece movement (e.g., Conveyor Tile, Tractor Beam) arrival fade + spring
watch(
  () => playbackStore.movedCellSeq,
  (entry) => {
    if (!entry || !rootRef.value) return;
    const el = rootRef.value.querySelector(
      `[data-board-cell="${entry.cell}"] .placed-piece-wrap`,
    );
    if (!el) return;
    animate(el, {
      opacity: [0.3, 1],
      scale: [0.85, 1.15, 1],
      duration: 380,
      ease: spring({ stiffness: 320, damping: 16 }),
      playbackRate: playbackStore.animationSpeedRate,
    });
  },
);

// Simultaneous piece swap slide animation (e.g., Shell Game)
watch(
  () => playbackStore.slideMovesSeq,
  async (entry) => {
    if (!entry || !rootRef.value) return;
    await nextTick();
    const rate = playbackStore.animationSpeedRate;
    for (const move of entry.moves) {
      const fromCell = rootRef.value.querySelector<HTMLElement>(
        `[data-board-cell="${move.from}"]`,
      );
      const toCell = rootRef.value.querySelector<HTMLElement>(
        `[data-board-cell="${move.to}"]`,
      );
      const el = toCell?.querySelector<HTMLElement>(".placed-piece-wrap");
      if (!fromCell || !toCell || !el) continue;
      const fromRect = fromCell.getBoundingClientRect();
      const toRect = toCell.getBoundingClientRect();
      const dx = fromRect.left - toRect.left;
      const dy = fromRect.top - toRect.top;
      el.style.zIndex = "30";
      animate(el, {
        x: [dx, 0],
        y: [dy, 0],
        duration: 480,
        ease: "inOutCubic",
        playbackRate: rate,
        onComplete: () => {
          el.style.zIndex = "";
        },
      });
    }
  },
);

onMounted(() => {
  if (rootRef.value) {
    scope = createScope({ root: rootRef.value });
  }
});

onBeforeUnmount(() => {
  scope?.revert();
});
</script>

<template>
  <div
    ref="rootRef"
    class="relative flex flex-col items-center select-none"
    :class="playbackStore.boardShaking ? 'ttr-shake' : ''"
  >
    <!-- Stacked Formation & Fork Preview Pills above Boss HP bar -->
    <div
      v-if="activePreviewLineInfo && !playbackStore.isPlaying"
      class="pointer-events-none absolute bottom-full mb-11 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-1 whitespace-nowrap"
    >
      <div
        v-if="activePreviewLineInfo.forkMult > 1"
        class="rounded-full border border-rose-400 bg-rose-950/95 px-3 py-0.5 text-xs font-extrabold text-rose-300 shadow-lg"
      >
        FORK ×{{ activePreviewLineInfo.forkMult }}
      </div>
      <div class="grid place-items-center">
        <Transition name="ttr-preview-crossfade">
          <div
            :key="`${activePreviewLineInfo.index}-${activePreviewLineInfo.label}`"
            class="col-start-1 row-start-1 inline-flex items-center gap-1.5 rounded-full border border-indigo-400/80 bg-slate-950/95 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-200 shadow-lg"
          >
            <span>{{ activePreviewLineInfo.label }}</span>
            <span
              v-if="activePreviewLineInfo.totalLines > 1"
              class="rounded bg-amber-500/20 border border-amber-300/60 px-1 py-0 text-[9px] font-black text-amber-200 tabular-nums"
            >
              {{ activePreviewLineInfo.index + 1 }}/{{ activePreviewLineInfo.totalLines }}
            </span>
          </div>
        </Transition>
      </div>
    </div>

    <!-- Click-to-Sell / Drag-to-Sell Beacon Zone (Combat, Shop, Prep, Pack Open) -->
    <!-- Positioned below the board in SHOP so top ↑ upgrade drop-boxes have clear space -->
    <button
      v-if="activeSellBeaconLine"
      type="button"
      data-sell-zone="beacon"
      class="absolute left-1/2 -translate-x-1/2 z-50 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed font-black uppercase tracking-wider shadow-2xl backdrop-blur-md transition-all cursor-pointer whitespace-nowrap"
      :class="[
        mode === 'shop'
          ? '-bottom-14 min-w-[220px] px-6 py-2.5 text-sm'
          : '-top-10 px-4 py-1 text-xs',
        beaconSellZoneHovered
          ? 'border-amber-300 bg-amber-500/35 text-amber-100 scale-105'
          : 'border-amber-400/85 bg-slate-950/95 text-amber-300 hover:bg-amber-950/80',
      ]"
      @click="sellActiveBeacon"
      @dragover.prevent="beaconSellZoneHovered = true"
      @dragleave="beaconSellZoneHovered = false"
      @drop.prevent="sellActiveBeacon"
    >
      <UIcon name="i-material-symbols-sell" class="text-sm" />
      <span>Sell Beacon · +${{ activeSellBeaconPayout }}</span>
    </button>

    <!-- Unified 5x4 Board Grid:
         Row 0:   [D0] [C0] [C1] [C2] [D1]
         Row 1-3: [R0] [ 0] [ 1] [ 2] [spacer]
                  [R1] [ 3] [ 4] [ 5] [spacer]
                  [R2] [ 6] [ 7] [ 8] [spacer] -->
    <div
      class="grid grid-cols-[auto_repeat(3,auto)_auto] gap-2 place-items-center"
    >
      <!-- Top Row: D0, C0, C1, C2, D1 -->
      <div
        v-for="(lineId, idx) in topBeacons"
        :key="lineId"
        data-beacon-slot
        class="relative flex flex-col items-center justify-end pb-1"
        :class="[
          idx === 0 || idx === 4 ? (compact ? 'w-10' : 'w-12') : 'w-full',
          idx === 0 ? 'translate-y-1' : idx === 4 ? 'translate-y-1' : '',
        ]"
        @click="onBeaconClick(lineId)"
        @mouseenter="onBeaconEnter(lineId)"
        @mouseleave="onBeaconLeave(lineId)"
        @dragover.prevent
        @drop.prevent="onBeaconDrop(lineId)"
        @dragend="onBeaconDragEnd"
      >
        <div
          class="flex flex-col items-center"
          @dragstart="onBeaconDragStart(lineId, $event)"
        >
          <!-- ↑ Upgrade Drop-Box above Diagonal & Column Beacons -->
          <button
            v-if="canShowUpgradeDropBox(lineId)"
            type="button"
            data-beacon-upgrade
            class="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 z-50 flex h-8 w-8 items-center justify-center rounded-lg border-2 border-dashed shadow-lg backdrop-blur-md transition-all cursor-pointer"
            :class="
              hoveredUpgradeLine === lineId
                ? 'border-emerald-300 bg-emerald-500/40 text-emerald-100 scale-110'
                : 'border-emerald-400/90 bg-slate-950/95 text-emerald-300 hover:bg-emerald-950/80'
            "
            title="Drop or click to upgrade Beacon"
            @click.stop="onBeaconUpgradeDrop(lineId)"
            @dragover.prevent.stop="hoveredUpgradeLine = lineId"
            @dragleave.stop="
              hoveredUpgradeLine =
                hoveredUpgradeLine === lineId ? null : hoveredUpgradeLine
            "
            @drop.prevent.stop="onBeaconUpgradeDrop(lineId)"
          >
            <UIcon
              name="i-material-symbols-arrow-upward"
              class="text-base font-black"
            />
          </button>
          <div
            class="relative rounded-xl"
            :class="perimeterHighlightClass(lineId)"
            :style="perimeterHighlightStyle(lineId)"
          >
            <CommonAppIcon
              kind="beacon"
              :visual="getBeaconVisual(lineId).visual"
              :name="getBeaconVisual(lineId).name"
              :category="getBeaconVisual(lineId).category"
              :description="getBeaconVisual(lineId).description"
              :live-value="getBeaconVisual(lineId).liveValue"
              :growth-badges="getBeaconVisual(lineId).growthBadges"
              :active-level="getBeaconVisual(lineId).activeLevel"
              :size="compact ? 'xs' : 'sm'"
              :draggable="canDragBeacon(lineId)"
              :locked="
                activeBeacons[lineId]?.locked ||
                activeBeacons[lineId]?.beaconTag === 'anchoring'
              "
              :selected="selectedBeaconLine === lineId"
              :item-tag="activeBeacons[lineId]?.beaconTag"
              :pop-seq="beaconPopSeq(lineId)"
              :active-glow="
                beaconActiveGlow(lineId) ||
                (props.mode === 'shop' &&
                  canAcceptPendingOrDraggedBeacon(lineId))
              "
              :suppress-floating-tooltip="true"
            />
            <span
              v-if="getBeaconLevelBadge(lineId)"
              class="pointer-events-none absolute -bottom-1 -right-1 z-20 flex h-4 min-w-4 items-center justify-center rounded-full border px-0.5 text-[9px] font-black leading-none"
              :class="
                getBeaconLevelBadge(lineId)!.isEnhanced
                  ? 'border-purple-400/90 bg-purple-950/95 text-purple-200 shadow-[0_0_8px_rgba(192,132,252,0.75)]'
                  : 'border-amber-400/80 bg-amber-950/95 text-amber-300 shadow'
              "
            >
              <UIcon
                v-if="getBeaconLevelBadge(lineId)!.isMax"
                name="i-material-symbols-crown"
                class="text-[10px]"
                :class="
                  getBeaconLevelBadge(lineId)!.isEnhanced
                    ? 'drop-shadow-[0_0_4px_rgba(216,180,254,0.85)]'
                    : ''
                "
              />
              <template v-else>{{ getBeaconLevelBadge(lineId)!.label }}</template>
            </span>
          </div>
        </div>

        <!-- Subtle directional line indicator -->
        <span
          v-if="idx === 0"
          class="pointer-events-none absolute -bottom-1.5 -right-1 h-2.5 w-[2px] -rotate-45 rounded-full transition-colors"
          :class="
            interaction.hoveredBeaconLine.value === lineId
              ? 'bg-sky-400'
              : 'bg-slate-600/70'
          "
        />
        <span
          v-else-if="idx === 4"
          class="pointer-events-none absolute -bottom-1.5 -left-1 h-2.5 w-[2px] rotate-45 rounded-full transition-colors"
          :class="
            interaction.hoveredBeaconLine.value === lineId
              ? 'bg-sky-400'
              : 'bg-slate-600/70'
          "
        />
        <span
          v-else
          class="pointer-events-none mt-1 h-2 w-[2px] rounded-full transition-colors"
          :class="
            interaction.hoveredBeaconLine.value === lineId
              ? 'bg-sky-400'
              : 'bg-slate-600/70'
          "
        />

        <div
          v-for="pop in beaconPopups(lineId)"
          :key="pop.id"
          class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
          :class="pop.className"
        >
          {{ pop.text }}
        </div>
      </div>

      <!-- Rows 1-3: Left Row Beacon + 3 Chamfered Board Cells + Symmetric Right Spacer -->
      <template v-for="(rowLine, rIdx) in leftBeacons" :key="rowLine">
        <!-- Row Beacon -->
        <div
          data-beacon-slot
          class="relative flex items-center justify-end pr-1"
          :class="[compact ? 'w-10' : 'w-12']"
          @click="onBeaconClick(rowLine)"
          @mouseenter="onBeaconEnter(rowLine)"
          @mouseleave="onBeaconLeave(rowLine)"
          @dragover.prevent
          @drop.prevent="onBeaconDrop(rowLine)"
          @dragstart="onBeaconDragStart(rowLine, $event)"
          @dragend="onBeaconDragEnd"
        >
          <!-- ↑ Upgrade Drop-Box to the left of Row Beacons -->
          <button
            v-if="canShowUpgradeDropBox(rowLine)"
            type="button"
            data-beacon-upgrade
            class="absolute right-full mr-1.5 top-1/2 -translate-y-1/2 z-50 flex h-8 w-8 items-center justify-center rounded-lg border-2 border-dashed shadow-lg backdrop-blur-md transition-all cursor-pointer"
            :class="
              hoveredUpgradeLine === rowLine
                ? 'border-emerald-300 bg-emerald-500/40 text-emerald-100 scale-110'
                : 'border-emerald-400/90 bg-slate-950/95 text-emerald-300 hover:bg-emerald-950/80'
            "
            title="Drop or click to upgrade Beacon"
            @click.stop="onBeaconUpgradeDrop(rowLine)"
            @dragover.prevent.stop="hoveredUpgradeLine = rowLine"
            @dragleave.stop="
              hoveredUpgradeLine =
                hoveredUpgradeLine === rowLine ? null : hoveredUpgradeLine
            "
            @drop.prevent.stop="onBeaconUpgradeDrop(rowLine)"
          >
            <UIcon
              name="i-material-symbols-arrow-upward"
              class="text-base font-black"
            />
          </button>
          <div
            class="relative flex flex-col items-center rounded-xl"
            :class="perimeterHighlightClass(rowLine)"
            :style="perimeterHighlightStyle(rowLine)"
          >
            <CommonAppIcon
              kind="beacon"
              :visual="getBeaconVisual(rowLine).visual"
              :name="getBeaconVisual(rowLine).name"
              :category="getBeaconVisual(rowLine).category"
              :description="getBeaconVisual(rowLine).description"
              :live-value="getBeaconVisual(rowLine).liveValue"
              :growth-badges="getBeaconVisual(rowLine).growthBadges"
              :active-level="getBeaconVisual(rowLine).activeLevel"
              :size="compact ? 'xs' : 'sm'"
              :draggable="canDragBeacon(rowLine)"
              :locked="
                activeBeacons[rowLine]?.locked ||
                activeBeacons[rowLine]?.beaconTag === 'anchoring'
              "
              :selected="selectedBeaconLine === rowLine"
              :item-tag="activeBeacons[rowLine]?.beaconTag"
              :pop-seq="beaconPopSeq(rowLine)"
              :active-glow="
                beaconActiveGlow(rowLine) ||
                (props.mode === 'shop' &&
                  canAcceptPendingOrDraggedBeacon(rowLine))
              "
              :suppress-floating-tooltip="true"
            />
            <span
              v-if="getBeaconLevelBadge(rowLine)"
              class="pointer-events-none absolute -bottom-1 -right-1 z-20 flex h-4 min-w-4 items-center justify-center rounded-full border px-0.5 text-[9px] font-black leading-none"
              :class="
                getBeaconLevelBadge(rowLine)!.isEnhanced
                  ? 'border-purple-400/90 bg-purple-950/95 text-purple-200 shadow-[0_0_8px_rgba(192,132,252,0.75)]'
                  : 'border-amber-400/80 bg-amber-950/95 text-amber-300 shadow'
              "
            >
              <UIcon
                v-if="getBeaconLevelBadge(rowLine)!.isMax"
                name="i-material-symbols-crown"
                class="text-[10px]"
                :class="
                  getBeaconLevelBadge(rowLine)!.isEnhanced
                    ? 'drop-shadow-[0_0_4px_rgba(216,180,254,0.85)]'
                    : ''
                "
              />
              <template v-else>{{ getBeaconLevelBadge(rowLine)!.label }}</template>
            </span>
          </div>
          <span
            class="pointer-events-none absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-[2px] rounded-full transition-colors"
            :class="
              interaction.hoveredBeaconLine.value === rowLine
                ? 'bg-sky-400'
                : 'bg-slate-600/70'
            "
          />
          <div
            v-for="pop in beaconPopups(rowLine)"
            :key="pop.id"
            class="ttr-float-up pointer-events-none absolute -top-2 left-1/2 z-40 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[11px] shadow-lg"
            :class="pop.className"
          >
            {{ pop.text }}
          </div>
        </div>

        <!-- 3 Cells in this row -->
        <div
          v-for="cIdx in 3"
          :key="rIdx * 3 + cIdx - 1"
          :data-board-cell="rIdx * 3 + cIdx - 1"
          class="board-cell relative transition-transform duration-150 flex items-center justify-center overflow-visible"
          :class="[
            cellSizeClass,
            tileInstallMode
              ? 'cursor-pointer hover:scale-[1.03]'
              : mode === 'combat' &&
                  !grid[rIdx * 3 + cIdx - 1] &&
                  !isCellBlocked((rIdx * 3 + cIdx - 1) as CellIndex) &&
                  activeSelectedPieceObj
                ? 'cursor-pointer'
                : mode === 'combat' && interaction.activeTrickUid.value
                  ? 'cursor-pointer'
                  : '',
          ]"
          :style="getBoardCellFilter((rIdx * 3 + cIdx - 1) as CellIndex)"
          @pointerenter="onCellEnter((rIdx * 3 + cIdx - 1) as CellIndex)"
          @pointerleave="onCellLeave((rIdx * 3 + cIdx - 1) as CellIndex)"
          @click="onCellClick((rIdx * 3 + cIdx - 1) as CellIndex)"
        >
          <!-- Crisp SVG Chamfered-Octagon Tile Background & Border -->
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            class="pointer-events-none absolute inset-0 h-full w-full overflow-visible transition-[opacity,filter] duration-200"
            :class="
              isTileCellDimmed((rIdx * 3 + cIdx - 1) as CellIndex)
                ? 'opacity-45 grayscale'
                : ''
            "
            aria-hidden="true"
          >
            <polygon
              class="ttr-svg-fade"
              :points="BOARD_CELL_POLYGON_POINTS"
              :fill="getBoardCellFill((rIdx * 3 + cIdx - 1) as CellIndex)"
              :stroke="getBoardCellStroke((rIdx * 3 + cIdx - 1) as CellIndex)"
              :stroke-width="
                isCellHighlighted((rIdx * 3 + cIdx - 1) as CellIndex) ||
                cellQuickCompareGlow((rIdx * 3 + cIdx - 1) as CellIndex) ||
                isCellBlocked((rIdx * 3 + cIdx - 1) as CellIndex)
                  ? 2.5
                  : 2
              "
              stroke-linejoin="round"
              :stroke-dasharray="tileInstallMode ? '7 5' : undefined"
              vector-effect="non-scaling-stroke"
            />
          </svg>

          <!-- Fork Cycle Smooth Glowing Border Overlay (UI speed 0.5x, never accelerated) -->
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            class="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible transition-[opacity,filter] duration-[800ms] ease-in-out"
            :class="
              activeCyclePreviewCells.has(rIdx * 3 + cIdx - 1)
                ? 'opacity-100'
                : 'opacity-0'
            "
            :style="
              activeCyclePreviewCells.has(rIdx * 3 + cIdx - 1)
                ? {
                    filter:
                      'drop-shadow(0 0 8px rgba(251, 191, 36, 0.9)) drop-shadow(0 0 3px rgba(253, 224, 71, 0.75))',
                  }
                : { filter: 'drop-shadow(0 0 0px rgba(251, 191, 36, 0))' }
            "
            aria-hidden="true"
          >
            <polygon
              :points="BOARD_CELL_POLYGON_POINTS"
              fill="none"
              stroke="var(--color-amber-300)"
              stroke-width="3.2"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
          </svg>

          <!-- Transform Fade Shimmer Overlay -->
          <div
            v-if="transformFlashCells[rIdx * 3 + cIdx - 1]"
            :key="transformFlashCells[rIdx * 3 + cIdx - 1]"
            class="ttr-transform-flash pointer-events-none absolute inset-0 z-20 bg-gradient-to-tr from-sky-400/50 via-amber-200/60 to-white/50"
            :style="innerTileClipStyle"
          />

          <!-- Top-Left: Boss Lock Icon (no cell blackout so Tile stays visible & inspectable) -->
          <div
            v-if="
              sealedCells.includes((rIdx * 3 + cIdx - 1) as CellIndex) ||
              crackedCells.includes((rIdx * 3 + cIdx - 1) as CellIndex)
            "
            class="pointer-events-none absolute top-1.5 left-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/90 border border-red-500"
          >
            <UIcon
              name="i-material-symbols-lock"
              class="text-xs text-red-400"
            />
          </div>

          <!-- Tile Watermark (center when empty, bottom-right when occupied) -->
          <template v-if="getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)">
            <UIcon
              v-if="!grid[rIdx * 3 + cIdx - 1]"
              :name="getTileIcon((rIdx * 3 + cIdx - 1) as CellIndex)"
              class="relative z-10 text-3xl pointer-events-none transition-[opacity,filter] duration-200"
              :class="[
                getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual
                  .iconColorClass,
                isTileDormant((rIdx * 3 + cIdx - 1) as CellIndex)
                  ? 'opacity-20 grayscale'
                  : 'opacity-55',
              ]"
            />
            <span
              v-if="getTileGrowth((rIdx * 3 + cIdx - 1) as CellIndex).length > 0"
              class="pointer-events-none absolute -top-1 -right-1 z-20 inline-flex items-stretch gap-px overflow-hidden rounded-full shadow-md"
            >
              <span
                v-for="seg in getTileGrowth((rIdx * 3 + cIdx - 1) as CellIndex)"
                :key="seg.kind"
                class="px-1.5 py-0.5 text-[10px] font-black leading-none text-white tabular-nums"
                :class="
                  seg.kind === 'base'
                    ? 'bg-sky-500'
                    : seg.kind === 'mult'
                      ? 'bg-rose-500'
                      : 'bg-red-800'
                "
                >{{ seg.label }}</span
              >
            </span>
            <div
              v-if="grid[rIdx * 3 + cIdx - 1]"
              class="pointer-events-none absolute bottom-1.5 right-1.5 z-20 flex items-center justify-center h-5 w-5 rounded bg-slate-950/90 border border-slate-700 transition-[opacity,filter] duration-200"
              :class="
                isTileDormant((rIdx * 3 + cIdx - 1) as CellIndex)
                  ? 'opacity-40 grayscale'
                  : ''
              "
            >
              <UIcon
                :name="getTileIcon((rIdx * 3 + cIdx - 1) as CellIndex)"
                class="text-xs"
                :class="
                  getTileMeta((rIdx * 3 + cIdx - 1) as CellIndex)!.def.visual
                    .iconColorClass
                "
              />
            </div>
          </template>

          <!-- Piece Badge (shape follows Set pieceShape, fixed hover dock instead of cursor tooltip) -->
          <div
            v-if="grid[rIdx * 3 + cIdx - 1]"
            class="placed-piece-wrap relative z-10"
            :class="[
              grid[rIdx * 3 + cIdx - 1]!.isVanishing ? 'opacity-35' : '',
            ]"
          >
            <CommonAppIcon
              :kind="
                grid[rIdx * 3 + cIdx - 1]!.isVolatile ? 'volatile' : 'piece'
              "
              :piece-shape="
                grid[rIdx * 3 + cIdx - 1]!.owner === 'enemy'
                  ? 'circle'
                  : undefined
              "
              :visual="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).visual
              "
              :name="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).name
              "
              :category="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).category
              "
              :description="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).description
              "
              :sections="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).sections
              "
              :live-value="
                getPieceMeta(
                  grid[rIdx * 3 + cIdx - 1]!,
                  (rIdx * 3 + cIdx - 1) as CellIndex,
                ).liveValue
              "
              :growth-badges="
                getPieceGrowthBadges(
                  grid[rIdx * 3 + cIdx - 1]!,
                  runStore.run,
                  runStore.run?.combat ?? null,
                )
              "
              :volatile="grid[rIdx * 3 + cIdx - 1]!.isVolatile"
              :disabled-piece="isPieceDisabled(grid[rIdx * 3 + cIdx - 1]!)"
              :mirror-glow-color="getMirrorGlowColor((rIdx * 3 + cIdx - 1) as CellIndex)"
              :size="compact ? 'sm' : 'lg'"
              :pop-seq="cellPopSeq((rIdx * 3 + cIdx - 1) as CellIndex)"
              :suppress-floating-tooltip="true"
            >
              <template #overlay>
                <!-- Protected Status Indicator (hidden once spent) -->
                <span
                  v-if="grid[rIdx * 3 + cIdx - 1]!.protected"
                  class="pointer-events-none absolute -top-1 -left-1 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-purple-400/90 bg-slate-950/95 shadow"
                  title="Protected: stays on board through 1 clear or wipe"
                >
                  <UIcon
                    name="i-material-symbols-hourglass-top"
                    class="text-xs text-purple-300"
                  />
                </span>
              </template>
            </CommonAppIcon>
          </div>

          <!-- Piece Remove Ghost (fades out while moving up) -->
          <div
            v-for="ex in playbackStore.exitingPieces.filter(
              (e) => e.cell === rIdx * 3 + cIdx - 1,
            )"
            :key="ex.id"
            class="ttr-piece-remove pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
          >
            <CommonAppIcon
              :kind="ex.piece.isVolatile ? 'volatile' : 'piece'"
              :piece-shape="ex.piece.owner === 'enemy' ? 'circle' : undefined"
              :visual="getPieceMeta(ex.piece).visual"
              :name="getPieceMeta(ex.piece).name"
              :growth-badges="
                getPieceGrowthBadges(
                  ex.piece,
                  runStore.run,
                  runStore.run?.combat ?? null,
                )
              "
              :volatile="ex.piece.isVolatile"
              :size="compact ? 'sm' : 'lg'"
              :suppress-floating-tooltip="true"
            >
              <template #overlay>
                <span
                  v-if="ex.piece.protected"
                  class="pointer-events-none absolute -top-1 -left-1 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-purple-400/90 bg-slate-950/95 shadow"
                >
                  <UIcon
                    name="i-material-symbols-hourglass-top"
                    class="text-xs text-purple-300"
                  />
                </span>
              </template>
            </CommonAppIcon>
          </div>

          <!-- Shift+1..9 Key Number Overlay -->
          <div
            v-if="mode === 'combat' && interaction.shiftHeld.value"
            class="pointer-events-none absolute top-1.5 left-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-md border border-sky-400/80 bg-slate-950/90 text-xs font-black text-sky-300 shadow"
          >
            {{ cellToDigit[(rIdx * 3 + cIdx - 1) as CellIndex] }}
          </div>

          <!-- Floating Semantic Callout Pills -->
          <div
            v-for="pop in cellPopups((rIdx * 3 + cIdx - 1) as CellIndex)"
            :key="pop.id"
            class="ttr-float-up pointer-events-none absolute left-1/2 top-1/4 z-30 whitespace-nowrap rounded-full bg-slate-950/90 border border-slate-700/80 px-2 py-0.5 text-xs shadow-xl"
            :class="pop.className"
            :style="
              pop.durationMs
                ? { animationDuration: `${pop.durationMs}ms` }
                : undefined
            "
          >
            {{ pop.text }}
          </div>
        </div>

        <!-- Symmetric right spacer matching D1 column width so 3x3 board stays centered -->
        <div :class="compact ? 'w-10' : 'w-12'" aria-hidden="true" />
      </template>
    </div>

    <!-- Global Floating Popups (anchored to board stage) -->
    <div
      class="pointer-events-none absolute left-1/2 -top-12 -translate-x-1/2 z-50 flex flex-col items-center gap-1"
    >
      <div
        v-for="pop in playbackStore.floatingPopups.filter(
          (p) => p.cell === 'global' && !p.lineId && p.charmIndex === undefined,
        )"
        :key="pop.id"
        class="ttr-float-up text-sm drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] whitespace-nowrap rounded-full bg-slate-950/85 border border-slate-700/80 px-3 py-0.5"
        :class="pop.className"
        :style="
          pop.durationMs
            ? { animationDuration: `${pop.durationMs}ms` }
            : undefined
        "
      >
        {{ pop.text }}
      </div>
    </div>
  </div>
</template>

<style scoped>
@keyframes ttr-perimeter-alt {
  0%,
  100% {
    box-shadow:
      0 0 0 2px var(--ttr-lh-a),
      0 0 14px var(--ttr-lh-a);
  }
  50% {
    box-shadow:
      0 0 0 2px var(--ttr-lh-b),
      0 0 14px var(--ttr-lh-b);
  }
}

.ttr-perimeter-highlight-alt {
  animation: ttr-perimeter-alt 2.2s ease-in-out infinite;
}
</style>
