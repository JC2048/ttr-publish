<script setup lang="ts">
import { animate } from "animejs";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { animateArriveFromTop, animateLeaveUpFade } from "~/composables/useFlyAnimation";
import { useBoardInteraction } from "~/composables/useBoardInteraction";
import { useHoverInspector } from "~/composables/useHoverInspector";
import { formatBeaconCategory, stripCharmPrefix } from "~/composables/useItemDisplay";
import {
  buildTrickTooltip,
  type TooltipSection,
} from "~/composables/usePieceTooltip";
import { useTooltipFormatter } from "~/composables/useTooltipFormatter";
import { getEnemyMaxHpForRun, getRoundSpec } from "~/engine/combatResolver";
import { formatHp, getEnemyBaseSpeedForRound } from "~/engine/config";
import { areBeaconTagsMergeCompatible, isBeaconMaxed } from "~/engine/effects";
import {
  getBeaconDef,
  getBossRuleDef,
  getCharmDef,
  getTileDef,
  getTrickDef,
} from "~/engine/factories";
import { getShopRerollCost } from "~/engine/shopGenerator";
import {
  LINE_ORDER,
  formatCharmCategory,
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

function cancelBeaconPlacement() {
  if (shop.value?.pendingBeaconDefId) {
    runStore.shopCancelPendingBeacon();
  } else if (pendingBeaconOfferUid.value) {
    pendingBeaconOfferUid.value = null;
  }
}

function onShopKeydown(e: KeyboardEvent) {
  if (
    e.key === "Escape" &&
    (shop.value?.pendingBeaconDefId || pendingBeaconOfferUid.value)
  ) {
    e.preventDefault();
    cancelBeaconPlacement();
  }
}

function onShopBackgroundClick(e: MouseEvent) {
  if (!shop.value?.pendingBeaconDefId) return;
  const target = e.target as HTMLElement | null;
  if (!target) return;
  if (boardBoxRef.value?.contains(target)) return;
  if (target.closest("[data-beacon-banner]")) return;
  if (target.closest("[data-shop-offer]")) return;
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
const activePackOffers = computed(
  () => shop.value?.packOffers ?? [],
);
const trickOffers = computed(
  () =>
    shop.value?.itemOffers.filter((o) => o.kind === "trick") ?? [],
);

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
    skill: bossDef
      ? bossDef.description
      : "Standard battle",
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
  sections?: TooltipSection[];
  visual: VisualToken;
  isMaterialImbue: boolean;
} {
  if (offer.kind === "charm") {
    const def = getCharmDef(offer.defId);
    return {
      name: def?.name ?? offer.defId,
      category: def ? stripCharmPrefix(formatCharmCategory(def)) : "Charm",
      rarity: def?.rarity,
      description: def?.description ?? "",
      visual: def?.visual ?? fallbackVisual,
      isMaterialImbue: false,
    };
  }
  if (offer.kind === "beacon") {
    const def = getBeaconDef(offer.defId);
    return {
      name: def?.name ?? offer.defId,
      category: def ? formatBeaconCategory(def) : "Beacon",
      rarity: def?.rarity,
      description: def?.description ?? "",
      visual: def?.visual ?? fallbackVisual,
      isMaterialImbue: false,
    };
  }
  const def = getTrickDef(offer.defId);
  if (!def) {
    return {
      name: offer.defId,
      category: "Trick",
      description: "",
      visual: fallbackVisual,
      isMaterialImbue: false,
    };
  }
  const tip = buildTrickTooltip(def);
  return {
    ...tip,
    rarity: def.rarity,
    isMaterialImbue: def.trickGroup === "material_imbue",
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
        desc: "Roll {count:4} different Tricks; pick {count:1} to keep.",
        visual: {
          icon: "i-material-symbols-style",
          bgClass: "bg-slate-800",
          borderClass: "border-indigo-400 border-2",
          iconColorClass: "text-indigo-200",
        },
      };
    case "upgrade_tricks":
      return {
        name: "Upgrade Tricks Pack",
        desc: "Roll {count:3} different Material/Etching Tricks; pick {count:1} to keep.",
        visual: {
          icon: "i-material-symbols-auto-fix-high",
          bgClass: "bg-slate-800",
          borderClass: "border-emerald-400/90",
          iconColorClass: "text-emerald-300",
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
      animateArriveFromTop((dests[dests.length - 1] as HTMLElement | undefined) ?? null);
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
    @click="onShopBackgroundClick"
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
      <div class="flex-1 min-w-0 flex flex-col gap-2.5 max-w-lg items-center">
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
            class="font-bold ttr-bloom-btn ttr-bloom-tiny-warning"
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
        </div>

        <!-- Fading Shop Shelves & Next Stage Row -->
        <div
          ref="shopCenterRef"
          class="w-full flex flex-col gap-2.5 items-center"
        >
          <!-- Charms & Beacons Shelf (remaining items re-center) -->
          <div
            class="w-full rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5"
          >
            <div
              class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5"
            >
              Charms & Beacons
            </div>
            <div
              class="flex flex-wrap justify-center gap-5 pb-2 min-h-[96px] items-center"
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

          <!-- Packs & Kits (3) + Tricks (3) with anchored non-blocking Pack Pop-up -->
          <div class="relative w-full flex items-stretch gap-3">
            <ModalsPackOpenModal v-if="shop?.openPack" :anchored="true" />
            <div
              class="flex-1 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5"
            >
              <div
                class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5"
              >
                Packs & Kits
              </div>
              <div
                class="flex items-center justify-center gap-3 pb-2 min-h-[96px]"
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

            <div
              class="flex-1 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5"
            >
              <div
                class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5"
              >
                Tricks
              </div>
              <div
                class="flex items-center justify-center gap-3 pb-2 min-h-[96px]"
              >
                <div
                  v-for="offer in trickOffers"
                  :key="offer.uid"
                  class="w-16 h-16 flex items-center justify-center shrink-0"
                >
                  <div
                    v-if="!offer.sold"
                    class="flex items-center justify-center transition-transform duration-150 ease-out hover:-translate-y-2"
                    @pointerenter="onOfferEnter(offer)"
                    @pointerleave="onOfferLeave"
                    @click="onBuyOffer(offer, $event)"
                  >
                    <CommonAppIcon
                      kind="trick"
                      :visual="getOfferMeta(offer).visual"
                      :name="getOfferMeta(offer).name"
                      :category="getOfferMeta(offer).category"
                      :description="getOfferMeta(offer).description"
                      :sections="getOfferMeta(offer).sections"
                      :price="offer.price"
                      :disabled="(runStore.run?.coins ?? 0) < offer.price"
                      :plain-rect="getOfferMeta(offer).isMaterialImbue"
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
                <span class="text-xs font-black uppercase tracking-wider truncate text-slate-200">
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
        <div
          class="w-full flex items-center justify-between gap-2 mb-2"
        >
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Board · Drag Beacons to Swap
          </span>
          <UPopover
            v-if="playbackStore.scoreLogSessions.length > 0"
            v-model:open="scoreLogOpen"
            :ui="{ content: 'rounded-xl border border-slate-700 bg-slate-950/95 ring-0 shadow-2xl overflow-hidden' }"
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
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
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

    <!-- Persistent Bottom Dock: Volatile (Left) · Random Preview Hand + Bag (Center) · Run Info · Tricks (Right) -->
    <CombatHandAndTray
      mode="shop"
      @open-bag="emit('openBag')"
      @open-run-info="emit('openRunInfo')"
    />
  </div>
</template>
