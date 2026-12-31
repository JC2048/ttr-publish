<script setup lang="ts">
import { animate } from "animejs";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  animateArriveFromTop,
  animateBagCountBump,
  animateFlyClone,
  animateLeaveUpFade,
  animateMasterPlanPopup,
} from "~/composables/useFlyAnimation";
import { useBoardInteraction } from "~/composables/useBoardInteraction";
import { useHoverInspector } from "~/composables/useHoverInspector";
import {
  formatBeaconCategory,
  stripCharmPrefix,
} from "~/composables/useItemDisplay";
import {
  buildTrickTooltip,
  type TooltipSection,
} from "~/composables/usePieceTooltip";
import { useTooltipFormatter } from "~/composables/useTooltipFormatter";
import {
  FORMATIONS,
  ensureRunFormations,
  getFormationPreviewFrames,
  getFormationStats,
  getUnlockedFormations,
} from "~/data/formations";
import { getEnemyMaxHpForRun, getRoundSpec } from "~/engine/combatResolver";
import { formatHp, getEnemyBaseSpeedForRound } from "~/engine/config";
import {
  areBeaconTagsMergeCompatible,
  getBeaconLevel,
  getBeaconMaxEffectLevel,
  getBeaconMaxUpgradeLevel,
  isBeaconMaxed,
  isItemPurifiable,
} from "~/engine/effects";
import {
  getBeaconDef,
  getBossRuleDef,
  getCharmDef,
  getTileDef,
  getTrickDef,
} from "~/engine/factories";
import {
  FORGE_REROLL_COST,
  FORGE_SECTION_META,
  GREAT_MAGICIAN_SPELL_META,
  getForgeSlotBaseCost,
  getShopRerollCost,
} from "~/engine/shopGenerator";
import {
  LINE_ORDER,
  formatCharmCategory,
  type ForgeSectionKind,
  type ForgeSlotState,
  type GreatMagicianSpellId,
  type LineId,
  type PackKind,
  type ShopItemOffer,
  type VisualToken,
} from "~/engine/types";
import { usePlaybackStore } from "~/stores/usePlaybackStore";
import { useRunStore } from "~/stores/useRunStore";

const emit = defineEmits<{
  openBag: [];
  openRunInfo: [];
}>();

const runStore = useRunStore();
const playbackStore = usePlaybackStore();
const scoreLogOpen = ref(false);
const interaction = useBoardInteraction();
const hoverInspector = useHoverInspector();
const { parseSemanticTooltip } = useTooltipFormatter();
const pendingBeaconOfferUid = ref<string | null>(null);

const shopCenterRef = ref<HTMLElement | null>(null);
const coinsBoxRef = ref<HTMLElement | null>(null);
const boardBoxRef = ref<HTMLElement | null>(null);

const shop = computed(() => runStore.run?.shop ?? null);
const rerollCost = computed(() =>
  runStore.run ? getShopRerollCost(runStore.run) : 2,
);
const bankedFreeRerolls = computed(() => runStore.run?.bankedFreeRerolls ?? 0);
const isRerollBlocked = computed(() =>
  Boolean(
    shop.value?.openPack ||
    shop.value?.pendingTileDefId ||
    shop.value?.pendingBeaconDefId,
  ),
);

const forgeSlots = computed<ForgeSlotState[]>(
  () => shop.value?.forgeSlots ?? [],
);
const activeForgeSlot = computed<ForgeSlotState | null>(() => {
  const idx = interaction.activeForgeSlotIndex.value;
  if (idx === null) return null;
  return forgeSlots.value[idx] ?? null;
});
function isHandPieceForgeKind(kind: ForgeSectionKind): boolean {
  return (
    kind === "incinerator" ||
    kind === "duplicator" ||
    kind === "piece_tempering"
  );
}

function isTargetedForgeKind(kind: ForgeSectionKind): boolean {
  return (
    isHandPieceForgeKind(kind) ||
    kind === "beacon_calibration" ||
    kind === "beacon_enhancement" ||
    kind === "purifier"
  );
}

const selectedBeaconEntry = computed(() => {
  const lineId = interaction.selectedBeaconLine.value;
  if (!lineId || !runStore.run) return null;
  const beacon = runStore.run.beacons[lineId];
  const def = beacon ? getBeaconDef(beacon.defId) : undefined;
  if (!beacon || !def) return null;
  return { lineId, beacon, def };
});

const selectedPurifyTarget = computed<{
  kind: "charm" | "beacon";
  uid: string;
  purifiable: boolean;
} | null>(() => {
  if (!runStore.run) return null;
  const charmUid = interaction.selectedCharmUid.value;
  if (charmUid) {
    const charm = runStore.run.charms.find((c) => c.uid === charmUid);
    if (charm) {
      return {
        kind: "charm",
        uid: charm.uid,
        purifiable: isItemPurifiable(charm, "charm"),
      };
    }
  }
  const bEntry = selectedBeaconEntry.value;
  if (bEntry) {
    return {
      kind: "beacon",
      uid: bEntry.beacon.uid,
      purifiable: isItemPurifiable(bEntry.beacon, "beacon"),
    };
  }
  return null;
});

function isMythicForgeSlot(slot: ForgeSlotState): boolean {
  return (
    slot.kind === "great_magician" &&
    slot.spellId === "create_everlasting_mythic" &&
    slot.usedCount < slot.maxUses
  );
}

const selectedForgePiece = computed(() => {
  if (!shop.value) return null;
  const sel = interaction.selectedPiece.value;
  if (!sel || sel.source !== "hand") return null;
  return shop.value.previewHand.find((p) => p.uid === sel.uid) ?? null;
});

function getForgeCardTitle(slot: ForgeSlotState): string {
  if (slot.kind === "pack_discount" && slot.packKind) {
    return `${packVisual(slot.packKind).name} (50% Off)`;
  }
  if (slot.kind === "great_magician" && slot.spellId) {
    return GREAT_MAGICIAN_SPELL_META[slot.spellId].name;
  }
  if (slot.kind === "drafting_table" && slot.formationId) {
    return `Drafting Table · ${FORMATIONS[slot.formationId].name}`;
  }
  return FORGE_SECTION_META[slot.kind].name;
}

function getForgeCardDesc(slot: ForgeSlotState): string {
  if (slot.kind === "great_magician" && slot.spellId) {
    return GREAT_MAGICIAN_SPELL_META[slot.spellId].description;
  }
  if (slot.kind === "drafting_table" && slot.formationId && runStore.run) {
    const fId = slot.formationId;
    const def = FORMATIONS[fId];
    const lvl = ensureRunFormations(runStore.run)[fId]?.level ?? 1;
    const nextStats = getFormationStats(fId, lvl + 1);
    return `Upgrade ${def.name} to Lv ${lvl + 1} ({base:+${nextStats.base} base} / {mult:+${nextStats.mult} mult}). Free rerolls left: ${slot.freeRerollsLeft ?? 0}.`;
  }
  if (slot.kind === "blood_temper") {
    const curMaxHp = runStore.run?.playerMaxHp ?? 0;
    const nextMaxHp = Math.ceil(curMaxHp / 2);
    const nextStack = Math.min(2, (runStore.run?.bloodTemperStacks ?? 0) + 1);
    const mult = nextStack >= 2 ? "×2.0" : "×1.5";
    return `${curMaxHp} → ${nextMaxHp} Max HP → ${mult} Global Mult`;
  }
  if (slot.kind === "pack_discount" && slot.packKind) {
    return packVisual(slot.packKind).desc;
  }
  return FORGE_SECTION_META[slot.kind].description;
}

function getForgeCardCostLabel(slot: ForgeSlotState): string {
  if (!runStore.run) return "";
  if (slot.kind === "blood_temper") {
    const curMaxHp = runStore.run.playerMaxHp;
    const nextMaxHp = Math.ceil(curMaxHp / 2);
    const nextStack = Math.min(2, (runStore.run.bloodTemperStacks ?? 0) + 1);
    return `${curMaxHp}→${nextMaxHp} HP · ${nextStack >= 2 ? "×2.0" : "×1.5"}`;
  }
  if (slot.kind === "piece_tempering") return `$2+`;
  return `$${getForgeSlotBaseCost(runStore.run, slot)}`;
}

const FORGE_TILE_COLORS: Readonly<
  Record<
    ForgeSectionKind,
    {
      border: string;
      activeBorder: string;
      text: string;
      subText: string;
      icon: string;
      badge: string;
      btn: string;
    }
  >
> = {
  pack_discount: {
    border: "border-emerald-500/55 hover:border-emerald-400/90",
    activeBorder:
      "border-emerald-400 bg-emerald-950/35 shadow-[0_0_14px_rgba(52,211,153,0.28)]",
    text: "text-emerald-300",
    subText: "text-emerald-200/80",
    icon: "text-emerald-300",
    badge: "border-emerald-500/50 bg-emerald-950/85 text-emerald-200",
    btn: "border-emerald-400/70 bg-emerald-600/85 text-white hover:bg-emerald-500",
  },
  incinerator: {
    border: "border-orange-500/55 hover:border-orange-400/90",
    activeBorder:
      "border-orange-400 bg-orange-950/35 shadow-[0_0_14px_rgba(251,146,60,0.28)]",
    text: "text-orange-300",
    subText: "text-orange-200/80",
    icon: "text-orange-400",
    badge: "border-orange-500/50 bg-orange-950/85 text-orange-200",
    btn: "border-orange-400/70 bg-orange-600/85 text-white hover:bg-orange-500",
  },
  beacon_calibration: {
    border: "border-sky-500/55 hover:border-sky-400/90",
    activeBorder:
      "border-sky-400 bg-sky-950/35 shadow-[0_0_14px_rgba(56,189,248,0.28)]",
    text: "text-sky-300",
    subText: "text-sky-200/80",
    icon: "text-sky-300",
    badge: "border-sky-500/50 bg-sky-950/85 text-sky-200",
    btn: "border-sky-400/70 bg-sky-600/85 text-white hover:bg-sky-500",
  },
  beacon_enhancement: {
    border: "border-indigo-400/60 hover:border-indigo-300/90",
    activeBorder:
      "border-indigo-300 bg-indigo-950/35 shadow-[0_0_14px_rgba(129,140,248,0.28)]",
    text: "text-indigo-300",
    subText: "text-indigo-200/80",
    icon: "text-indigo-300",
    badge: "border-indigo-400/55 bg-indigo-950/85 text-indigo-200",
    btn: "border-indigo-400/70 bg-indigo-600/85 text-white hover:bg-indigo-500",
  },
  piece_tempering: {
    border: "border-amber-500/60 hover:border-amber-400/90",
    activeBorder:
      "border-amber-400 bg-amber-950/35 shadow-[0_0_14px_rgba(251,191,36,0.28)]",
    text: "text-amber-300",
    subText: "text-amber-200/80",
    icon: "text-amber-300",
    badge: "border-amber-500/50 bg-amber-950/85 text-amber-200",
    btn: "border-amber-400/70 bg-amber-600/85 text-amber-950 hover:bg-amber-500",
  },
  permanent_speed: {
    border: "border-cyan-400/60 hover:border-cyan-300/90",
    activeBorder:
      "border-cyan-300 bg-cyan-950/35 shadow-[0_0_14px_rgba(34,211,238,0.28)]",
    text: "text-cyan-300",
    subText: "text-cyan-200/80",
    icon: "text-cyan-300",
    badge: "border-cyan-400/55 bg-cyan-950/85 text-cyan-200",
    btn: "border-cyan-400/70 bg-cyan-600/85 text-slate-950 hover:bg-cyan-500",
  },
  duplicator: {
    border: "border-blue-400/60 hover:border-blue-300/90",
    activeBorder:
      "border-blue-300 bg-blue-950/35 shadow-[0_0_14px_rgba(96,165,250,0.28)]",
    text: "text-blue-300",
    subText: "text-blue-200/80",
    icon: "text-blue-300",
    badge: "border-blue-400/55 bg-blue-950/85 text-blue-200",
    btn: "border-blue-400/70 bg-blue-600/85 text-white hover:bg-blue-500",
  },
  purifier: {
    border: "border-teal-400/60 hover:border-teal-300/90",
    activeBorder:
      "border-teal-300 bg-teal-950/35 shadow-[0_0_14px_rgba(45,212,191,0.28)]",
    text: "text-teal-300",
    subText: "text-teal-200/80",
    icon: "text-teal-300",
    badge: "border-teal-400/55 bg-teal-950/85 text-teal-200",
    btn: "border-teal-400/70 bg-teal-600/85 text-slate-950 hover:bg-teal-500",
  },
  blood_temper: {
    border: "border-rose-500/60 hover:border-rose-400/90",
    activeBorder:
      "border-rose-400 bg-rose-950/35 shadow-[0_0_14px_rgba(244,63,94,0.28)]",
    text: "text-rose-300",
    subText: "text-rose-200/80",
    icon: "text-rose-400",
    badge: "border-rose-500/55 bg-rose-950/85 text-rose-200",
    btn: "border-rose-400/70 bg-rose-600/85 text-white hover:bg-rose-500",
  },
  great_magician: {
    border: "border-purple-400/65 hover:border-purple-300/90",
    activeBorder:
      "border-purple-300 bg-purple-950/35 shadow-[0_0_14px_rgba(192,132,252,0.3)]",
    text: "text-purple-300",
    subText: "text-purple-200/80",
    icon: "text-purple-300",
    badge: "border-purple-400/55 bg-purple-950/85 text-purple-200",
    btn: "border-purple-400/70 bg-purple-600/85 text-white hover:bg-purple-500",
  },
  drafting_table: {
    border: "border-indigo-400/65 hover:border-indigo-300/90",
    activeBorder:
      "border-indigo-300 bg-indigo-950/35 shadow-[0_0_14px_rgba(129,140,248,0.3)]",
    text: "text-indigo-300",
    subText: "text-indigo-200/80",
    icon: "text-indigo-300",
    badge: "border-indigo-400/55 bg-indigo-950/85 text-indigo-200",
    btn: "border-indigo-400/70 bg-indigo-600/85 text-white hover:bg-indigo-500",
  },
};

const GREAT_MAGICIAN_SHORT_DESC: Readonly<
  Record<GreatMagicianSpellId, string>
> = {
  convert_hand_engraving: "Engrave 4 random bag pieces with 1 engraving",
  convert_hand_material: "Imbue 4 random bag pieces with 1 material",
  randomize_half_bag:
    "4 random bag pieces: 10% plain / 30% eng / 30% mat / 30% both",
  fill_trays: "Fill Trick & Volatile trays",
  create_rare_charm: "1 random rare charm (Must have space)",
  create_everlasting_mythic: "1 random Everlasting mythic charm",
  grand_duplication: "Create 3 duplicates of 1 random hand piece",
  mosaic_surge: "Install 2 Random Tiles",
  constellation_rite: "+1 upgrade step on 4 different beacons",
  phantasm: "Copy a random charm and destroy another",
  master_plan: "+1 Level to all unlocked Formations",
};

function getForgeSimpleDesc(slot: ForgeSlotState): string {
  switch (slot.kind) {
    case "pack_discount":
      return slot.packKind ? packVisual(slot.packKind).name : "50% off pack";
    case "incinerator":
      return "Destroy selected piece";
    case "beacon_calibration":
      return "+1 Beacon step";
    case "beacon_enhancement":
      return "Rank up beacon past max level";
    case "piece_tempering":
      return "Piece {base:+8 Base} or {mult:+2 Mult}";
    case "permanent_speed":
      return "+5 Player Speed";
    case "duplicator":
      return "Copy selected piece";
    case "purifier":
      return "Strip charm/beacon negative tag";
    case "blood_temper": {
      const curMaxHp = runStore.run?.playerMaxHp ?? 0;
      const nextMaxHp = Math.ceil(curMaxHp / 2);
      const nextStack = Math.min(2, (runStore.run?.bloodTemperStacks ?? 0) + 1);
      return `{hp:${curMaxHp} → ${nextMaxHp} HP}\nBase: ${nextStack >= 2 ? "×1.5" : "×1.0"} → {mult:${nextStack >= 2 ? "×2.0" : "×1.5"} Mult}`;
    }
    case "great_magician":
      return slot.spellId
        ? GREAT_MAGICIAN_SHORT_DESC[slot.spellId]
        : "Cast arcane rite";
    case "drafting_table": {
      if (!slot.formationId || !runStore.run) return "Upgrade Formation";
      const fDef = FORMATIONS[slot.formationId];
      const lvl =
        ensureRunFormations(runStore.run)[slot.formationId]?.level ?? 1;
      return `${fDef.name}\nLv ${lvl} → Lv ${lvl + 3}`;
    }
  }
}

function isForgeSlotActive(idx: number): boolean {
  return interaction.activeForgeSlotIndex.value === idx;
}

function canStartHandPieceForge(slot: ForgeSlotState): boolean {
  if (isRerollBlocked.value) return false;
  if (playbackStore.isShopAnimating) return false;
  if (slot.usedCount >= slot.maxUses) return false;
  if (!runStore.run) return false;
  if ((shop.value?.previewHand.length ?? 0) === 0) return false;
  if (slot.kind === "piece_tempering") return runStore.run.coins >= 2;
  const cost = getForgeSlotBaseCost(runStore.run, slot);
  return runStore.run.coins >= cost;
}

function onReturnFromForge() {
  if (playbackStore.isShopAnimating) return;
  interaction.cancelForgeTargeting();
}

function getForgePurchaseLabel(idx: number, slot: ForgeSlotState): string {
  if (slot.usedCount >= slot.maxUses) return "Used";
  const cost = runStore.run ? getForgeSlotBaseCost(runStore.run, slot) : 0;
  if (isHandPieceForgeKind(slot.kind)) {
    if (!isForgeSlotActive(idx)) return "Select";
    return `Buy · $${cost}`;
  }
  if (isTargetedForgeKind(slot.kind)) return `Buy · $${cost}`;
  if (slot.kind === "blood_temper") return "Buy";
  if (slot.kind === "great_magician") return `Cast · $${cost}`;
  if (slot.kind === "pack_discount") return `Open · $${cost}`;
  if (FORGE_SECTION_META[slot.kind].targetMode === "instant")
    return `Buy · $${cost}`;
  return `Select · $${cost}`;
}

function getTemperButtonCost(slot: ForgeSlotState): number {
  if (!runStore.run) return 2;
  return getForgeSlotBaseCost(runStore.run, slot, selectedForgePiece.value);
}

function onApplyTemperFromTile(
  idx: number,
  slot: ForgeSlotState,
  mode: "base" | "mult",
) {
  const piece = selectedForgePiece.value;
  if (
    !piece ||
    !isForgeSlotActive(idx) ||
    slot.usedCount >= slot.maxUses ||
    isRerollBlocked.value ||
    playbackStore.isShopAnimating
  ) {
    return;
  }
  runStore.shopUseForgeSlot(idx, {
    pieceUid: piece.uid,
    temperMode: mode,
  });
}

function getForgeTileShortTitle(slot: ForgeSlotState): string {
  if (slot.kind === "pack_discount") {
    return "Pack Sale";
  }
  if (slot.kind === "great_magician" && slot.spellId) {
    return GREAT_MAGICIAN_SPELL_META[slot.spellId].name;
  }
  return FORGE_SECTION_META[slot.kind].name;
}

function getForgeSlotIcon(slot: ForgeSlotState): string {
  if (slot.kind === "great_magician" && slot.spellId) {
    return GREAT_MAGICIAN_SPELL_META[slot.spellId].icon;
  }
  return FORGE_SECTION_META[slot.kind].icon;
}

function canUseForgeSlot(idx: number, slot: ForgeSlotState): boolean {
  if (isRerollBlocked.value) return false;
  if (playbackStore.isShopAnimating) return false;
  if (slot.usedCount >= slot.maxUses) return false;
  if (!runStore.run) return false;
  if (isHandPieceForgeKind(slot.kind)) {
    if (!isForgeSlotActive(idx)) return canStartHandPieceForge(slot);
    if (slot.kind === "piece_tempering") return true;
    const cost = getForgeSlotBaseCost(runStore.run, slot);
    return Boolean(selectedForgePiece.value) && runStore.run.coins >= cost;
  }
  if (slot.kind === "beacon_calibration") {
    const entry = selectedBeaconEntry.value;
    const cost = getForgeSlotBaseCost(runStore.run, slot);
    return (
      Boolean(entry) &&
      !isBeaconMaxed(entry!.beacon, entry!.def) &&
      runStore.run.coins >= cost
    );
  }
  if (slot.kind === "beacon_enhancement") {
    const entry = selectedBeaconEntry.value;
    if (!entry) return false;
    const lvl = getBeaconLevel(entry.beacon);
    const cost = getForgeSlotBaseCost(runStore.run, slot);
    return (
      lvl === getBeaconMaxUpgradeLevel(entry.def) &&
      lvl < getBeaconMaxEffectLevel(entry.def) &&
      runStore.run.coins >= cost
    );
  }
  if (slot.kind === "purifier") {
    const cost = getForgeSlotBaseCost(runStore.run, slot);
    return (
      Boolean(selectedPurifyTarget.value?.purifiable) &&
      runStore.run.coins >= cost
    );
  }
  if (slot.kind === "blood_temper")
    return (
      (runStore.run.bloodTemperStacks ?? 0) < 2 && runStore.run.playerMaxHp > 2
    );
  const cost = getForgeSlotBaseCost(runStore.run, slot);
  return runStore.run.coins >= cost;
}

const canRerollForge = computed(() => {
  if (!shop.value || !runStore.run) return false;
  if (isRerollBlocked.value) return false;
  if (shop.value.forgeRerolled) return false;
  if (!shop.value.forgeSlots.some((s) => s.usedCount === 0)) return false;
  return runStore.run.coins >= FORGE_REROLL_COST;
});

function onForgeSlotClick(idx: number, slot: ForgeSlotState, ev?: MouseEvent) {
  if (
    slot.usedCount >= slot.maxUses ||
    isRerollBlocked.value ||
    playbackStore.isShopAnimating
  ) {
    return;
  }
  if (isHandPieceForgeKind(slot.kind) && !isForgeSlotActive(idx)) {
    if (!canStartHandPieceForge(slot)) return;
    interaction.startForgeTargeting(idx);
    return;
  }
  if (slot.kind === "incinerator" || slot.kind === "duplicator") {
    const piece = selectedForgePiece.value;
    if (!piece) return;
    const rate = Math.max(0.25, playbackStore.animationSpeedRate);
    const pieceEl = document.querySelector(
      `[data-hand-piece-uid="${piece.uid}"]`,
    ) as HTMLElement | null;

    if (slot.kind === "incinerator") {
      playbackStore.isShopAnimating = true;
      const done = () => {
        const res = runStore.shopUseForgeSlot(idx, { pieceUid: piece.uid });
        if (!res.ok) {
          if (pieceEl) {
            pieceEl.style.opacity = "";
            pieceEl.style.transform = "";
          }
          playbackStore.isShopAnimating = false;
          return;
        }
        setTimeout(
          () => {
            if (interaction.activeForgeSlotIndex.value === idx) {
              interaction.cancelForgeTargeting();
            }
            playbackStore.isShopAnimating = false;
          },
          Math.max(120, Math.round(280 / rate)),
        );
      };
      if (pieceEl) {
        animate(pieceEl, {
          opacity: [1, 0],
          scale: [1, 0.35],
          y: [0, 12],
          duration: Math.max(120, Math.round(320 / rate)),
          ease: "inCubic",
          onComplete: done,
        });
      } else {
        done();
      }
      return;
    }

    // Duplicator: fly clone to Bag button, bump bag count, then auto-return
    playbackStore.isShopAnimating = true;
    const bagBtn = document.querySelector(
      "[data-bag-button]",
    ) as HTMLElement | null;
    animateFlyClone(pieceEl, bagBtn, {
      endScale: 0.25,
      duration: Math.max(160, Math.round(340 / rate)),
      onArrive: () => {
        const res = runStore.shopUseForgeSlot(idx, { pieceUid: piece.uid });
        if (!res.ok) {
          playbackStore.isShopAnimating = false;
          return;
        }
        void nextTick(() => {
          animateBagCountBump(bagBtn);
        });
        setTimeout(
          () => {
            if (interaction.activeForgeSlotIndex.value === idx) {
              interaction.cancelForgeTargeting();
            }
            playbackStore.isShopAnimating = false;
          },
          Math.max(140, Math.round(320 / rate)),
        );
      },
    });
    return;
  }
  if (
    slot.kind === "beacon_calibration" ||
    slot.kind === "beacon_enhancement"
  ) {
    const entry = selectedBeaconEntry.value;
    if (!entry) return;
    runStore.shopUseForgeSlot(idx, { targetBeaconLine: entry.lineId });
    return;
  }
  if (slot.kind === "purifier") {
    const target = selectedPurifyTarget.value;
    if (!target?.purifiable) return;
    runStore.shopUseForgeSlot(idx, {
      purifyKind: target.kind,
      purifyUid: target.uid,
    });
    return;
  }
  if (FORGE_SECTION_META[slot.kind].targetMode === "instant") {
    interaction.cancelForgeTargeting();
    if (
      slot.kind === "great_magician" &&
      slot.spellId === "master_plan" &&
      runStore.run
    ) {
      const run = runStore.run;
      const unlocked = getUnlockedFormations(run);
      const formationsMap = ensureRunFormations(run);
      const beforeLevels = new Map(
        unlocked.map((id) => [id, formationsMap[id]?.level ?? 1]),
      );
      const hasDraftingMastery = run.charms.some(
        (c) => c.defId === "drafting_mastery",
      );
      const clickEl = (ev?.currentTarget as HTMLElement | null) ?? null;
      const res = runStore.shopUseForgeSlot(idx);
      if (res.ok) {
        const rows = unlocked.map((fId) => {
          const def = FORMATIONS[fId];
          const fromLevel = beforeLevels.get(fId) ?? 1;
          const toLevel = ensureRunFormations(run)[fId]?.level ?? fromLevel + 1;
          const fromStats = getFormationStats(fId, fromLevel);
          const toStats = getFormationStats(fId, toLevel);
          return {
            name: def.name,
            previewCells: def.previewFrames[0],
            fromLevel,
            toLevel,
            fromBase: fromStats.base,
            toBase: toStats.base,
            fromMult: fromStats.mult,
            toMult: toStats.mult,
            baseDelta: toStats.base - fromStats.base,
            multDelta: Number((toStats.mult - fromStats.mult).toFixed(2)),
          };
        });
        animateMasterPlanPopup(
          clickEl ??
            (document.querySelector("[data-shop-grid]") as HTMLElement | null),
          {
            rows,
            draftingMasteryTriggered: hasDraftingMastery,
            speedRate: playbackStore.animationSpeedRate,
          },
        );
      }
      return;
    }
    runStore.shopUseForgeSlot(idx);
    return;
  }
}

function onForgeSlotEnter(slot: ForgeSlotState) {
  hoverInspector.inspectInfo(
    getForgeCardTitle(slot),
    getForgeCardDesc(slot),
    `Forge · ${getForgeCardCostLabel(slot)}`,
  );
}

function onForgeSlotLeave() {
  hoverInspector.clearInspected();
}

function cancelBeaconPlacement() {
  if (playbackStore.isShopAnimating) return;
  if (interaction.activeForgeSlotIndex.value !== null) {
    interaction.cancelForgeTargeting();
    return;
  }
  if (shop.value?.pendingBeaconDefId) {
    runStore.shopCancelPendingBeacon();
  } else if (pendingBeaconOfferUid.value) {
    pendingBeaconOfferUid.value = null;
  }
}

function onShopKeydown(e: KeyboardEvent) {
  if (
    e.key === "Escape" &&
    (shop.value?.pendingBeaconDefId ||
      pendingBeaconOfferUid.value ||
      interaction.activeForgeSlotIndex.value !== null)
  ) {
    e.preventDefault();
    cancelBeaconPlacement();
  }
}

function onShopBackgroundClick(e: MouseEvent) {
  if (!shop.value?.pendingBeaconDefId && !pendingBeaconOfferUid.value) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;
  if (
    target.closest("[data-beacon-slot]") ||
    target.closest("[data-beacon-upgrade]")
  ) {
    return;
  }
  e.stopPropagation();
  e.preventDefault();
  cancelBeaconPlacement();
}

onBeforeUnmount(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onShopKeydown);
  }
});

// Keep sold items in place inside fixed-size slot wrappers so remaining items do not shift
const charmAndBeaconOffers = computed(
  () =>
    shop.value?.itemOffers.filter(
      (o) => o.kind === "charm" || o.kind === "beacon",
    ) ?? [],
);
const activePackOffers = computed(() => shop.value?.packOffers ?? []);

const pendingTileDef = computed(() =>
  getTileDef(shop.value?.pendingTileDefId ?? undefined),
);
const pendingBeaconDef = computed(() =>
  getBeaconDef(shop.value?.pendingBeaconDefId ?? undefined),
);

// Next stage info (displayed in small container beside Next Stage button)
const nextStageInfo = computed(() => {
  const r = runStore.run;
  if (!r) return null;
  const nextRound = r.round + 1;
  const spec = getRoundSpec(nextRound, runStore.effectiveConfig);
  const hp = formatHp(getEnemyMaxHpForRun(nextRound, r.difficultyTier));
  const speed = getEnemyBaseSpeedForRound(nextRound, runStore.effectiveConfig);
  const bossRuleId = r.bossSchedule[nextRound] ?? null;
  const bossDef = getBossRuleDef(bossRuleId);
  return {
    round: nextRound,
    isBoss: spec.isBoss,
    bossDef: bossDef ?? null,
    name: bossDef ? bossDef.name : spec.label,
    hp,
    speed,
    skill: bossDef ? bossDef.description : "Standard battle",
  };
});

const fallbackVisual: VisualToken = {
  icon: "i-material-symbols-help",
  bgClass: "bg-slate-800",
  borderClass: "border-slate-500",
  iconColorClass: "text-slate-300",
};

function getOfferMeta(offer: ShopItemOffer): {
  name: string;
  category: string;
  rarity?: string;
  description: string;
  keywords?: readonly import("~/data/keywords").KeywordId[];
  sections?: TooltipSection[];
  visual: VisualToken;
} {
  if (offer.kind === "charm") {
    const def = getCharmDef(offer.defId);
    return {
      name: def?.name ?? offer.defId,
      category: def ? stripCharmPrefix(formatCharmCategory(def)) : "Charm",
      rarity: def?.rarity,
      description: def?.description ?? "",
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
    };
  }
  if (offer.kind === "beacon") {
    const def = getBeaconDef(offer.defId);
    return {
      name: def?.name ?? offer.defId,
      category: def ? formatBeaconCategory(def) : "Beacon",
      rarity: def?.rarity,
      description: def?.description ?? "",
      keywords: def?.keywords,
      visual: def?.visual ?? fallbackVisual,
    };
  }
  const def = getTrickDef(offer.defId);
  if (!def) {
    return {
      name: offer.defId,
      category: "Trick",
      description: "",
      visual: fallbackVisual,
    };
  }
  const tip = buildTrickTooltip(def);
  return {
    ...tip,
    rarity: def.rarity,
  };
}

function packVisual(kind: PackKind): {
  name: string;
  desc: string;
  visual: VisualToken;
} {
  switch (kind) {
    case "piece":
      return {
        name: "Piece Pack",
        desc: "Roll {count:3} random upgraded Permanent Pieces; pick {count:1} to add to your Bag.",
        visual: {
          icon: "i-material-symbols-add-circle",
          bgClass: "bg-np-chitose/85",
          borderClass: "border-np-wakatake",
          iconColorClass: "text-np-byakuroku",
        },
      };
    case "large_piece":
      return {
        name: "Large Piece Pack",
        desc: "Roll {count:5} random upgraded Permanent Pieces; pick {count:1} to add to your Bag.",
        visual: {
          icon: "i-material-symbols-add-circle",
          bgClass: "bg-np-chitose",
          borderClass: "border-np-byakuroku border-2",
          iconColorClass: "text-np-byakuroku",
        },
      };
    case "volatile":
      return {
        name: "Volatile Pack",
        desc: "Roll {count:3} distinct Volatiles; pick {count:1} to add to your Tray.",
        visual: {
          icon: "i-material-symbols-local-fire-department",
          bgClass: "bg-np-kyara/85",
          borderClass: "border-np-usugaki border-dashed",
          iconColorClass: "text-np-usugaki",
        },
      };
    case "large_volatile":
      return {
        name: "Large Volatile Pack",
        desc: "Roll {count:5} distinct Volatiles; pick {count:1} to add to your Tray.",
        visual: {
          icon: "i-material-symbols-local-fire-department",
          bgClass: "bg-np-kyara",
          borderClass: "border-np-usugaki border-2 border-dashed",
          iconColorClass: "text-np-usugaki",
        },
      };
    case "tile":
      return {
        name: "Tile Pack",
        desc: "Roll {count:3} different Tiles; pick {count:1} to install on the board.",
        visual: {
          icon: "i-material-symbols-grid-on",
          bgClass: "bg-np-onando/85",
          borderClass: "border-np-rokusyoh",
          iconColorClass: "text-np-byakuroku",
        },
      };
    case "large_tile":
      return {
        name: "Large Tile Pack",
        desc: "Roll {count:5} different Tiles; pick {count:1} to install on the board.",
        visual: {
          icon: "i-material-symbols-grid-on",
          bgClass: "bg-np-onando",
          borderClass: "border-np-byakuroku border-2",
          iconColorClass: "text-np-byakuroku",
        },
      };
    case "beacon":
      return {
        name: "Beacon Pack",
        desc: "Roll {count:3} different Beacons; pick {count:1} to install on the perimeter.",
        visual: {
          icon: "i-material-symbols-wb-sunny",
          bgClass: "bg-np-noshime/85",
          borderClass: "border-np-sora",
          iconColorClass: "text-np-sora",
        },
      };
    case "charm":
      return {
        name: "Charm Pack",
        desc: "Roll {count:3} different unowned Charms; pick {count:1} to keep.",
        visual: {
          icon: "i-material-symbols-auto-awesome",
          bgClass: "bg-np-tetsukon/90",
          borderClass: "border-np-fuji",
          iconColorClass: "text-np-nadeshiko",
        },
      };
    case "rare_charm":
      return {
        name: "Rare Charm Pack",
        desc: "Roll {count:3} different unowned Charms; pick {count:1} to keep; higher chance to get rarer charms.",
        visual: {
          icon: "i-material-symbols-auto-awesome",
          bgClass: "bg-np-tetsukon",
          borderClass: "border-amber-400 border-2",
          iconColorClass: "text-amber-300",
        },
      };
    case "general_tricks":
      return {
        name: "General Tricks Pack",
        desc: "Roll {count:2} different Utility Tricks; pick {count:1} to keep.",
        visual: {
          icon: "i-material-symbols-style",
          bgClass: "bg-slate-800",
          borderClass: "border-sky-400/80",
          iconColorClass: "text-sky-300",
        },
      };
    case "big_tricks":
      return {
        name: "Big Tricks Pack",
        desc: "Roll {count:4} different tricks; pick {count:1} to keep.",
        visual: {
          icon: "i-material-symbols-style",
          bgClass: "bg-slate-800",
          borderClass: "border-indigo-400 border-2",
          iconColorClass: "text-indigo-200",
        },
      };
    case "coating":
      return {
        name: "Coating Pack",
        desc: "Roll {count:3} materials; apply {count:1} to {count:1} of {count:5} bag pieces.",
        visual: {
          icon: "i-material-symbols-format-paint",
          bgClass: "bg-np-kyara/85",
          borderClass: "border-np-yamabuki",
          iconColorClass: "text-np-yamabuki",
        },
      };
    case "mega_coating":
      return {
        name: "Mega Coating Pack",
        desc: "Roll {count:5} materials; apply {count:1} to {count:1} of {count:5} bag pieces.",
        visual: {
          icon: "i-material-symbols-format-paint",
          bgClass: "bg-np-kyara",
          borderClass: "border-amber-300 border-2",
          iconColorClass: "text-amber-300",
        },
      };
    case "chisel":
      return {
        name: "Chisel Pack",
        desc: "Roll {count:3} engravings; apply {count:1} to {count:1} of {count:5} bag pieces.",
        visual: {
          icon: "i-material-symbols-draw",
          bgClass: "bg-np-sumi",
          borderClass: "border-np-sora",
          iconColorClass: "text-np-sora",
        },
      };
    case "mega_chisel":
      return {
        name: "Mega Chisel Pack",
        desc: "Roll {count:5} engravings; apply {count:1} to {count:1} of {count:5} bag pieces.",
        visual: {
          icon: "i-material-symbols-draw",
          bgClass: "bg-np-sumi",
          borderClass: "border-sky-300 border-2",
          iconColorClass: "text-sky-300",
        },
      };
    case "blueprint":
      return {
        name: "Blueprint Pack",
        desc: "Roll {count:3} distinct unlocked {formation:Formations}; pick {count:1} to upgrade.",
        visual: {
          icon: "i-material-symbols-architecture",
          bgClass: "bg-indigo-950/85",
          borderClass: "border-indigo-400",
          iconColorClass: "text-indigo-300",
        },
      };
    case "large_blueprint":
      return {
        name: "Large Blueprint Pack",
        desc: "Roll {count:5} distinct unlocked {formation:Formations}; pick {count:2} to upgrade.",
        visual: {
          icon: "i-material-symbols-architecture",
          bgClass: "bg-indigo-950",
          borderClass: "border-indigo-300 border-2",
          iconColorClass: "text-indigo-200",
        },
      };
  }
}

function canPlaceBeaconOffer(offer: ShopItemOffer): boolean {
  const r = runStore.run;
  if (!r || offer.kind !== "beacon") return true;
  const def = getBeaconDef(offer.defId);
  if (!def) return false;
  return LINE_ORDER.some((l) => {
    const b = r.beacons[l];
    if (b === null) return true;
    return (
      b.defId === def.id &&
      !isBeaconMaxed(b, def) &&
      areBeaconTagsMergeCompatible(b.beaconTag, offer.beaconTag)
    );
  });
}

function canBuyOffer(offer: ShopItemOffer): boolean {
  if (offer.sold) return false;
  if ((runStore.run?.coins ?? 0) < offer.price) return false;
  if (offer.kind === "beacon" && !canPlaceBeaconOffer(offer)) return false;
  if (
    offer.kind === "charm" &&
    (runStore.run?.charms.length ?? 0) >= runStore.effectiveConfig.charmCap
  ) {
    return false;
  }
  return true;
}

function onBuyOffer(offer: ShopItemOffer, ev?: MouseEvent) {
  if (!canBuyOffer(offer)) return;
  onOfferLeave();
  const r = runStore.run;
  const cfg = runStore.effectiveConfig;
  const srcEl = (ev?.currentTarget as HTMLElement | null) ?? null;
  const shouldAnimate =
    (offer.kind === "charm" && r && r.charms.length < cfg.charmCap) ||
    (offer.kind === "trick" && r && r.tricks.length < cfg.trickCap);

  if (!shouldAnimate) {
    runStore.shopBuyOffer(offer.uid);
    return;
  }

  animateLeaveUpFade(srcEl, async () => {
    runStore.shopBuyOffer(offer.uid);
    if (offer.kind === "charm") {
      await nextTick();
      const dests = document.querySelectorAll("[data-charm-uid]");
      animateArriveFromTop(
        (dests[dests.length - 1] as HTMLElement | undefined) ?? null,
      );
    }
  });
}

function onOpenPack(packUid: string) {
  onPackLeave();
  runStore.shopOpenPack(packUid);
}

function installBeaconOnSlot(lineId: LineId) {
  onOfferLeave();
  if (shop.value?.pendingBeaconDefId) {
    runStore.shopInstallPendingBeacon(lineId);
    return;
  }
  if (!pendingBeaconOfferUid.value) return;
  runStore.shopBuyOffer(pendingBeaconOfferUid.value, lineId);
  pendingBeaconOfferUid.value = null;
}

function onOfferEnter(offer: ShopItemOffer) {
  if (offer.kind === "beacon") interaction.setShopHoveredKind("beacon");
  const meta = getOfferMeta(offer);
  hoverInspector.inspectInfo(meta.name, meta.description, meta.category, {
    rarity: meta.rarity,
    sections: meta.sections,
    keywords: meta.keywords,
    itemTag: offer.charmTag ?? offer.beaconTag,
    cardKind: offer.kind,
  });
}

function onOfferLeave() {
  interaction.setShopHoveredKind(null);
  hoverInspector.clearInspected();
}

function onPackEnter(packKind: PackKind) {
  if (packKind === "tile" || packKind === "large_tile")
    interaction.setShopHoveredKind("tile");
  if (packKind === "beacon") interaction.setShopHoveredKind("beacon");
  const pv = packVisual(packKind);
  hoverInspector.inspectInfo(pv.name, pv.desc, "Booster Pack");
}

function onPackLeave() {
  interaction.setShopHoveredKind(null);
  hoverInspector.clearInspected();
}

// Shop -> Battle exit transition choreography
watch(
  () => runStore.sceneTransition,
  (mode) => {
    if (mode !== "to_combat") return;
    if (shopCenterRef.value) {
      animate(shopCenterRef.value, {
        opacity: [1, 0],
        scale: [1, 0.96],
        duration: 300,
        ease: "inCubic",
      });
    }
    if (coinsBoxRef.value) {
      animate(coinsBoxRef.value, {
        y: [0, -82],
        scale: [1, 0.72],
        duration: 320,
        ease: "inOutCubic",
      });
    }
    if (boardBoxRef.value) {
      animate(boardBoxRef.value, {
        x: [0, -340],
        scale: [1, 1.24],
        duration: 320,
        ease: "inOutCubic",
      });
    }
  },
);

// Reverse Battle -> Shop entry transition choreography
onMounted(() => {
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onShopKeydown);
  }
  if (runStore.sceneTransition === "to_shop") {
    if (shopCenterRef.value) {
      animate(shopCenterRef.value, {
        opacity: [0, 1],
        scale: [0.96, 1],
        duration: 340,
        ease: "outCubic",
      });
    }
    if (coinsBoxRef.value) {
      animate(coinsBoxRef.value, {
        y: [-82, 0],
        scale: [0.72, 1],
        duration: 360,
        ease: "outCubic",
      });
    }
    if (boardBoxRef.value) {
      animate(boardBoxRef.value, {
        x: [-340, 0],
        scale: [1.24, 1],
        duration: 360,
        ease: "outCubic",
      });
    }
  }
});
</script>

<template>
  <div
    class="relative flex flex-col h-full w-full overflow-hidden"
    @click.capture="onShopBackgroundClick"
    @contextmenu.prevent="cancelBeaconPlacement"
  >
    <!-- Top Center: Reorderable Charms -->
    <div class="shrink-0 pt-6">
      <CombatCharmAndTrickBar :show-sell="true" />
    </div>

    <!-- Pending Tile or Beacon Slot Picker Overlay (non-layout-shifting) -->
    <div
      v-if="pendingTileDef"
      class="absolute top-14 left-1/2 -translate-x-1/2 z-50 rounded-xl border-2 border-dashed border-amber-400/85 bg-slate-950/95 px-4 py-2 text-xs text-amber-200 shadow-2xl backdrop-blur-md flex items-center justify-center gap-2 whitespace-nowrap"
    >
      <UIcon
        name="i-material-symbols-touch-app"
        class="text-base text-amber-400"
      />
      <span
        >Click any cell on the Board to install
        <strong>{{ pendingTileDef.name }}</strong> (overwrites existing
        Tile).</span
      >
    </div>
    <div
      v-else-if="pendingBeaconDef || pendingBeaconOfferUid"
      data-beacon-banner
      class="absolute top-14 left-1/2 -translate-x-1/2 z-50 rounded-xl border-2 border-dashed border-indigo-400/85 bg-slate-950/95 px-4 py-2 text-xs text-indigo-200 shadow-2xl backdrop-blur-md flex items-center justify-center gap-2 whitespace-nowrap"
    >
      <UIcon
        name="i-material-symbols-touch-app"
        class="text-base text-indigo-300"
      />
      <span
        >Click an empty or matching Beacon slot on the Board to
        install/upgrade{{
          pendingBeaconDef ? ` ${pendingBeaconDef.name}` : ""
        }}.</span
      >
      <UButton
        size="xs"
        color="error"
        variant="soft"
        class="cursor-pointer"
        @click.stop="cancelBeaconPlacement"
        >Cancel</UButton
      >
    </div>

    <!-- Main 3-Column Shop Stage -->
    <main
      class="flex-1 min-h-0 flex items-center justify-center gap-5 px-5 py-2 overflow-hidden"
    >
      <!-- Left Flank (Vertically centered, hidden when nothing is hovered/selected) -->
      <aside class="w-56 shrink-0 flex flex-col justify-center self-center">
        <CommonHoverInspectorCard />
      </aside>

      <!-- Center: Coins & Reroll (Top) -> Shelves -> Boss Info & Next Stage (Bottom) -->
      <div
        class="flex-1 min-w-0 flex flex-col gap-2.5 max-w-[556px] items-center"
      >
        <!-- Top of Shop: Player HP, Coins & Reroll -->
        <div class="w-full flex items-center justify-center gap-3">
          <div
            class="rounded-xl border border-emerald-500/50 bg-emerald-950/25 px-3.5 py-1.5 flex items-center gap-2 shadow"
          >
            <UIcon
              name="i-material-symbols-favorite"
              class="text-sm text-emerald-400"
            />
            <span class="text-base font-black text-emerald-300 tabular-nums">
              {{ runStore.run?.playerHp ?? 0 }} /
              {{ runStore.run?.playerMaxHp ?? 10 }}
            </span>
          </div>

          <div
            ref="coinsBoxRef"
            class="rounded-xl border border-amber-300/80 bg-np-yamabuki px-4 py-1.5 flex items-center shadow"
          >
            <span class="text-lg font-black text-amber-950 tabular-nums"
              >${{ runStore.run?.coins ?? 0 }}</span
            >
          </div>

          <UButton
            size="md"
            color="warning"
            variant="soft"
            icon="i-material-symbols-refresh"
            class="font-bold whitespace-nowrap ttr-bloom-btn ttr-bloom-tiny-warning"
            :disabled="
              (runStore.run?.coins ?? 0) < rerollCost || isRerollBlocked
            "
            @click="runStore.shopReroll()"
          >
            {{
              bankedFreeRerolls > 0
                ? `Free Reroll (${bankedFreeRerolls})`
                : `Reroll ($${rerollCost})`
            }}
          </UButton>

          <UButton
            size="md"
            color="neutral"
            variant="soft"
            icon="i-material-symbols-refresh"
            class="bg-purple-500/15 hover:bg-purple-500/15 disabled:bg-purple-500/10 text-purple-300 disabled:text-purple-400/50 font-bold whitespace-nowrap ttr-bloom-btn ttr-bloom-tiny-purple"
            :disabled="!canRerollForge"
            @click="runStore.shopRerollForge()"
          >
            Reroll Active Forge ${{ FORGE_REROLL_COST }}
          </UButton>
        </div>

        <!-- Fading Shop Shelves & Next Stage Row -->
        <div
          ref="shopCenterRef"
          class="w-full flex flex-col gap-2.5 items-center"
        >
          <!-- 3-Zone Shop Layout: Row 1 full-width Charms & Beacons (4+ slots) + Row 2 Packs & Kits (3 slots) & 2 Forge tiles -->
          <div data-shop-grid class="relative w-full flex flex-col gap-3">
            <!-- Row 1: Full-width Charms & Beacons (4+ slots) -->
            <div class="min-h-[156px] w-full">
              <div
                class="h-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 flex flex-col"
              >
                <div
                  class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2"
                >
                  Charms & Beacons
                </div>
                <div
                  class="flex-1 flex flex-wrap justify-center gap-4 pb-2 items-center"
                >
                  <div
                    v-for="offer in charmAndBeaconOffers"
                    :key="offer.uid"
                    class="w-16 h-16 flex items-center justify-center shrink-0"
                  >
                    <div
                      v-if="!offer.sold"
                      data-shop-offer
                      class="transition-transform duration-150 ease-out hover:-translate-y-2"
                      @pointerenter="onOfferEnter(offer)"
                      @pointerleave="onOfferLeave"
                      @click="onBuyOffer(offer, $event)"
                    >
                      <CommonAppIcon
                        :kind="offer.kind === 'beacon' ? 'beacon' : 'charm'"
                        :visual="getOfferMeta(offer).visual"
                        :name="getOfferMeta(offer).name"
                        :category="getOfferMeta(offer).category"
                        :description="getOfferMeta(offer).description"
                        :item-tag="offer.charmTag ?? offer.beaconTag"
                        :price="offer.price"
                        :disabled="!canBuyOffer(offer)"
                        :suppress-floating-tooltip="true"
                        :hover-highlight="true"
                        :hover-enlarge="false"
                        size="lg"
                      />
                    </div>
                    <div
                      v-else
                      class="h-16 w-16 rounded-xl border border-dashed border-slate-800/60 bg-slate-950/25"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- Row 2: Packs & Kits (left) + 2 standalone vertical Forge tiles (right) -->
            <div
              class="relative grid grid-cols-[minmax(260px,2.2fr)_minmax(118px,1fr)_minmax(118px,1fr)] gap-3 min-h-[164px]"
            >
              <ModalsPackOpenModal v-if="shop?.openPack" :anchored="true" />
              <div
                class="min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 flex flex-col"
              >
                <div
                  class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2"
                >
                  Packs & Kits
                </div>
                <div
                  class="flex-1 flex items-center justify-center gap-3.5 pb-2"
                >
                  <div
                    v-for="pack in activePackOffers"
                    :key="pack.uid"
                    class="w-16 h-16 flex items-center justify-center shrink-0"
                  >
                    <div
                      v-if="!pack.sold"
                      class="transition-transform duration-150 ease-out hover:-translate-y-2"
                      @pointerenter="onPackEnter(pack.packKind)"
                      @pointerleave="onPackLeave"
                      @click="onOpenPack(pack.uid)"
                    >
                      <CommonAppIcon
                        kind="pack"
                        :visual="packVisual(pack.packKind).visual"
                        :name="packVisual(pack.packKind).name"
                        category="Booster Pack"
                        :description="packVisual(pack.packKind).desc"
                        :price="pack.price"
                        :disabled="(runStore.run?.coins ?? 0) < pack.price"
                        :suppress-floating-tooltip="true"
                        :hover-highlight="true"
                        size="lg"
                      />
                    </div>
                    <div
                      v-else
                      class="h-16 w-16 rounded-xl border border-dashed border-slate-800/60 bg-slate-950/25"
                    />
                  </div>
                </div>
              </div>

              <!-- 2 Standalone Vertical Forge Tiles (individual colors, overlapping badges, borderless logo + short desc, bottom purchase button) -->
              <div
                v-for="(slot, sIdx) in forgeSlots"
                :key="slot.uid"
                data-forge-tile
                class="relative min-w-0 rounded-xl border bg-slate-900/80 px-2 pt-3.5 pb-2 flex flex-col justify-between gap-1.5 transition-all select-none"
                :class="
                  slot.usedCount >= slot.maxUses
                    ? 'border-dashed border-slate-800/70 bg-slate-950/35 opacity-55'
                    : isMythicForgeSlot(slot)
                      ? 'border-fuchsia-400/90 bg-gradient-to-br from-np-tetsukon/95 via-fuchsia-950/90 to-slate-950/95 shadow-[0_0_16px_rgba(217,70,239,0.28),inset_0_0_14px_rgba(217,70,239,0.16)]'
                      : isHandPieceForgeKind(slot.kind) &&
                          isForgeSlotActive(sIdx)
                        ? FORGE_TILE_COLORS[slot.kind].activeBorder
                        : FORGE_TILE_COLORS[slot.kind].border
                "
              >
                <!-- Overlapping Top-Left Badge: uses left ("x left") or -50% discount -->
                <span
                  v-if="slot.maxUses > 1 && slot.usedCount < slot.maxUses"
                  class="absolute -top-2 left-2 z-10 rounded-full border px-1.5 py-0.5 text-[9px] font-black leading-none tabular-nums shadow"
                  :class="FORGE_TILE_COLORS[slot.kind].badge"
                >
                  {{ slot.maxUses - slot.usedCount }} left
                </span>
                <span
                  v-else-if="
                    slot.kind === 'pack_discount' &&
                    slot.usedCount < slot.maxUses
                  "
                  class="absolute -top-2 left-2 z-10 rounded-full border px-1.5 py-0.5 text-[9px] font-black leading-none shadow"
                  :class="FORGE_TILE_COLORS[slot.kind].badge"
                >
                  -50%
                </span>

                <!-- Header: Centered Title -->
                <div
                  class="relative z-10 flex items-start justify-center min-h-[26px]"
                >
                  <div
                    class="min-w-0 w-full text-center text-[11px] font-black uppercase tracking-wide leading-tight line-clamp-2"
                    :class="
                      slot.usedCount >= slot.maxUses
                        ? 'text-slate-500'
                        : isMythicForgeSlot(slot)
                          ? 'text-fuchsia-300'
                          : FORGE_TILE_COLORS[slot.kind].text
                    "
                  >
                    {{ getForgeTileShortTitle(slot) }}
                  </div>
                </div>

                <!-- Center: Pack visual for Pack Sale, or icon tucked upward + roomy description area -->
                <div
                  class="relative z-10 flex-1 flex flex-col items-center justify-start gap-1.5 pt-0.5 text-center"
                >
                  <div
                    v-if="slot.kind === 'pack_discount' && slot.packKind"
                    class="h-10 w-10 rounded-lg border-2 flex items-center justify-center shrink-0 shadow"
                    :class="[
                      packVisual(slot.packKind).visual.bgClass,
                      packVisual(slot.packKind).visual.borderClass,
                      slot.usedCount >= slot.maxUses
                        ? 'grayscale opacity-50'
                        : '',
                    ]"
                  >
                    <UIcon
                      :name="packVisual(slot.packKind).visual.icon"
                      class="text-xl"
                      :class="packVisual(slot.packKind).visual.iconColorClass"
                    />
                  </div>
                  <LineCyclePreview
                    v-else-if="
                      slot.kind === 'drafting_table' &&
                      slot.formationId &&
                      FORMATIONS[slot.formationId]
                    "
                    :frames="
                      getFormationPreviewFrames(slot.formationId, runStore.run)
                    "
                    size="sm"
                    :class="
                      slot.usedCount >= slot.maxUses
                        ? 'grayscale opacity-50'
                        : ''
                    "
                  />
                  <UIcon
                    v-else
                    :name="getForgeSlotIcon(slot)"
                    class="text-2xl shrink-0"
                    :class="
                      slot.usedCount >= slot.maxUses
                        ? 'text-slate-600'
                        : isMythicForgeSlot(slot)
                          ? 'text-fuchsia-300 drop-shadow-[0_0_8px_rgba(217,70,239,0.65)]'
                          : FORGE_TILE_COLORS[slot.kind].icon
                    "
                  />
                  <button
                    v-if="
                      isHandPieceForgeKind(slot.kind) && isForgeSlotActive(sIdx)
                    "
                    type="button"
                    class="mt-auto w-full rounded-lg border border-slate-500/70 bg-slate-800/85 px-2 py-1 text-[11px] font-black uppercase tracking-wide leading-none text-slate-200 hover:bg-slate-700/90 hover:border-slate-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    :disabled="playbackStore.isShopAnimating"
                    @click.stop="onReturnFromForge"
                  >
                    Return
                  </button>
                  <div
                    v-else
                    class="text-[10.5px] font-semibold leading-snug px-0.5 whitespace-pre-line"
                    :class="
                      slot.usedCount >= slot.maxUses
                        ? 'text-slate-600'
                        : isMythicForgeSlot(slot)
                          ? 'text-fuchsia-100/90'
                          : FORGE_TILE_COLORS[slot.kind].subText
                    "
                  >
                    <CommonSemanticText :text="getForgeSimpleDesc(slot)" />
                  </div>
                </div>

                <!-- Bottom: Larger purchase buttons (Tempering shows 2 colored price-only buttons once active) -->
                <div
                  v-if="
                    slot.kind === 'piece_tempering' && isForgeSlotActive(sIdx)
                  "
                  class="relative z-10 grid grid-cols-2 gap-1.5 w-full"
                >
                  <button
                    type="button"
                    class="rounded-lg border px-1.5 py-1.5 text-xs font-black leading-none tabular-nums transition-colors"
                    :class="
                      slot.usedCount >= slot.maxUses ||
                      isRerollBlocked ||
                      playbackStore.isShopAnimating ||
                      !selectedForgePiece ||
                      (runStore.run?.coins ?? 0) < getTemperButtonCost(slot)
                        ? 'border-sky-500/35 bg-sky-950/45 text-sky-400/50 cursor-not-allowed'
                        : 'border-sky-300/80 bg-sky-500/90 text-slate-950 hover:bg-sky-400 cursor-pointer'
                    "
                    :disabled="
                      slot.usedCount >= slot.maxUses ||
                      isRerollBlocked ||
                      playbackStore.isShopAnimating ||
                      !selectedForgePiece ||
                      (runStore.run?.coins ?? 0) < getTemperButtonCost(slot)
                    "
                    :title="
                      selectedForgePiece
                        ? `+8 Base ($${getTemperButtonCost(slot)})`
                        : 'Select a piece in hand first'
                    "
                    @click.stop="onApplyTemperFromTile(sIdx, slot, 'base')"
                  >
                    ${{ getTemperButtonCost(slot) }}
                  </button>
                  <button
                    type="button"
                    class="rounded-lg border px-1.5 py-1.5 text-xs font-black leading-none tabular-nums transition-colors"
                    :class="
                      slot.usedCount >= slot.maxUses ||
                      isRerollBlocked ||
                      playbackStore.isShopAnimating ||
                      !selectedForgePiece ||
                      (runStore.run?.coins ?? 0) < getTemperButtonCost(slot)
                        ? 'border-rose-500/35 bg-rose-950/45 text-rose-400/50 cursor-not-allowed'
                        : 'border-rose-300/80 bg-rose-500/90 text-white hover:bg-rose-400 cursor-pointer'
                    "
                    :disabled="
                      slot.usedCount >= slot.maxUses ||
                      isRerollBlocked ||
                      playbackStore.isShopAnimating ||
                      !selectedForgePiece ||
                      (runStore.run?.coins ?? 0) < getTemperButtonCost(slot)
                    "
                    :title="
                      selectedForgePiece
                        ? `+2 Mult ($${getTemperButtonCost(slot)})`
                        : 'Select a piece in hand first'
                    "
                    @click.stop="onApplyTemperFromTile(sIdx, slot, 'mult')"
                  >
                    ${{ getTemperButtonCost(slot) }}
                  </button>
                </div>
                <button
                  v-else
                  type="button"
                  class="relative z-10 w-full rounded-lg border px-2 py-1.5 text-xs font-black uppercase tracking-wide leading-none tabular-nums transition-colors"
                  :class="
                    slot.usedCount >= slot.maxUses
                      ? 'border-slate-800 bg-slate-900/60 text-slate-600 cursor-not-allowed'
                      : !canUseForgeSlot(sIdx, slot)
                        ? 'border-slate-700/80 bg-slate-900/70 text-slate-500 cursor-not-allowed'
                        : `${FORGE_TILE_COLORS[slot.kind].btn} cursor-pointer`
                  "
                  :disabled="!canUseForgeSlot(sIdx, slot)"
                  :title="
                    isHandPieceForgeKind(slot.kind) &&
                    isForgeSlotActive(sIdx) &&
                    !selectedForgePiece
                      ? 'Select a piece in hand first'
                      : (slot.kind === 'beacon_calibration' ||
                            slot.kind === 'beacon_enhancement') &&
                          !selectedBeaconEntry
                        ? 'Select a Beacon first'
                        : slot.kind === 'purifier' &&
                            !selectedPurifyTarget?.purifiable
                          ? 'Select a tagged Charm or Beacon first'
                          : undefined
                  "
                  @click.stop="onForgeSlotClick(sIdx, slot, $event)"
                >
                  {{ getForgePurchaseLabel(sIdx, slot) }}
                </button>
              </div>

              <div
                v-for="n in Math.max(0, 2 - forgeSlots.length)"
                :key="`forge-empty-${n}`"
                class="rounded-xl border border-dashed border-slate-800/60 bg-slate-950/25"
              />
            </div>
          </div>

          <!-- Below Shop: Left = Boss / Next Stage Info · Right = Bigger Next Stage Button -->
          <div class="w-full flex items-stretch gap-3">
            <CombatBossInfoCard
              v-if="nextStageInfo?.bossDef"
              :boss-def="nextStageInfo.bossDef"
              variant="banner"
              :round-label="`R${nextStageInfo.round}`"
              :hp-label="`${nextStageInfo.hp} HP`"
              :speed-label="`${nextStageInfo.speed} SPD`"
              class="flex-1 min-w-0"
            />
            <div
              v-else-if="nextStageInfo"
              class="flex-1 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 flex flex-col justify-center"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="text-xs font-black uppercase tracking-wider truncate text-slate-200"
                >
                  R{{ nextStageInfo.round }} · {{ nextStageInfo.name }}
                </span>
                <div class="flex items-center gap-2 shrink-0 tabular-nums">
                  <span class="text-[11px] font-bold text-amber-300">
                    {{ nextStageInfo.speed }} SPD
                  </span>
                  <span class="text-xs font-black text-sky-400">
                    {{ nextStageInfo.hp }} HP
                  </span>
                </div>
              </div>
              <div
                class="mt-0.5 text-[11px] text-slate-400 leading-snug line-clamp-2"
              >
                <CommonSemanticText :text="nextStageInfo.skill" />
              </div>
            </div>

            <UButton
              size="xl"
              color="primary"
              trailing-icon="i-material-symbols-arrow-forward"
              class="shrink-0 px-6 font-black text-base ttr-bloom-btn ttr-bloom-primary"
              :disabled="
                Boolean(
                  shop?.openPack ||
                  shop?.pendingTileDefId ||
                  shop?.pendingBeaconDefId,
                )
              "
              @click="runStore.shopNextRound()"
            >
              Next Stage
            </UButton>
          </div>
        </div>
      </div>

      <!-- Right Flank: Live Board (glides to center on Next Stage) -->
      <div
        ref="boardBoxRef"
        class="shrink-0 flex flex-col items-center rounded-xl border border-slate-800 bg-slate-900/60 p-3"
      >
        <div class="w-full flex items-center justify-between gap-2 mb-2">
          <span
            class="text-[10px] font-bold uppercase tracking-wider text-slate-400"
          >
            Board · Drag Beacons to Swap
          </span>
          <UPopover
            v-if="playbackStore.scoreLogSessions.length > 0"
            v-model:open="scoreLogOpen"
            :ui="{
              content:
                'rounded-xl border border-slate-700 bg-slate-950/95 ring-0 shadow-2xl overflow-hidden',
            }"
          >
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-receipt-long"
              class="text-[10px]"
            >
              Log
            </UButton>
            <template #content>
              <div class="w-80 max-h-80 overflow-y-auto p-3">
                <div
                  class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2"
                >
                  Scoring Log (Last 3)
                </div>
                <div class="space-y-1.5">
                  <CombatScoreLogItem
                    v-for="session in playbackStore.scoreLogSessions"
                    :key="session.id"
                    :node="session"
                  />
                </div>
              </div>
            </template>
          </UPopover>
        </div>
        <BoardGameBoard
          mode="shop"
          :compact="true"
          :tile-install-mode="Boolean(shop?.pendingTileDefId)"
        />
      </div>
    </main>

    <!-- Persistent Bottom Dock: Volatile (Left) · Shop Buttons / Temp Hand + Bag (Center) · Tricks (Right) -->
    <div class="relative shrink-0">
      <CombatHandAndTray
        mode="shop"
        @open-bag="emit('openBag')"
        @open-run-info="emit('openRunInfo')"
      />
    </div>
    <!-- Brief input shield while multi-piece Shop modification animations play -->
    <div
      v-if="playbackStore.isShopAnimating"
      class="fixed inset-0 z-40 cursor-wait bg-transparent"
    />
  </div>
</template>
