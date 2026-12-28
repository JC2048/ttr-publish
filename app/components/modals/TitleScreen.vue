<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { DIFFICULTY_TIERS } from "~/data/difficultyTiers";
import { SET_ORDER, getSetDef } from "~/data/sets";
import { formatHp, getEffectiveConfig } from "~/engine/config";
import { getCharmDef, getPieceUpgrade, getTileDef } from "~/engine/factories";
import type { MaterialId, SetId, VisualToken } from "~/engine/types";
import type { DetailIconKind } from "~/composables/useItemDisplay";
import { tailwindColorToCss } from "~/composables/usePolygonShape";
import { useMetaStore } from "~/stores/useMetaStore";
import { useRunStore } from "~/stores/useRunStore";

const emit = defineEmits<{
  (e: "open-options"): void;
  (e: "open-cheat-panel"): void;
}>();

const runStore = useRunStore();
const metaStore = useMetaStore();

const statsOpen = ref(false);
const compendiumOpen = ref(false);
const profileSwitcherOpen = ref(false);
const titleSubView = ref<"menu" | "new_run">("menu");
const transitionName = ref<"ttr-subview-forward" | "ttr-subview-back">(
  "ttr-subview-forward",
);
const hoveredTier = ref<number | null>(null);
const carouselRef = ref<{
  emblaApi?: {
    scrollPrev: () => void;
    scrollNext: () => void;
    scrollTo: (index: number) => void;
  };
} | null>(null);
const initialCarouselIndex = ref(0);

const setItems = [...SET_ORDER];

const SET_PREVIEW_VISUALS: Readonly<Record<SetId, VisualToken>> = {
  standard: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-keshizumi/75",
    borderClass: "border-np-shironezumi",
    iconColorClass: "text-slate-100",
  },
  gilded: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-kyara/55",
    borderClass: "border-np-yamabuki",
    iconColorClass: "text-np-yamabuki",
  },
  artisan: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-tetsukon/80",
    borderClass: "border-np-fuji",
    iconColorClass: "text-np-fuji",
  },
  clockwork: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-keshizumi/75",
    borderClass: "border-np-shironezumi",
    iconColorClass: "text-slate-100",
  },
  mosaic: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-noshime/55",
    borderClass: "border-np-masuhana",
    iconColorClass: "text-np-sora",
  },
  alchemist: {
    icon: "i-material-symbols-close",
    bgClass: "bg-np-kuwazome/75",
    borderClass: "border-np-imayoh",
    iconColorClass: "text-np-imayoh",
  },
};

const activeSetIndex = computed(() => {
  const idx = SET_ORDER.indexOf(runStore.selectedSetId);
  return idx >= 0 ? idx : 0;
});

const activeSetDef = computed(() => getSetDef(runStore.selectedSetId));
const isActiveSetUnlocked = computed(() =>
  metaStore.isSetUnlocked(runStore.selectedSetId),
);

const unlockRequirementName = computed(() => {
  const idx = activeSetIndex.value;
  if (idx <= 0) return "";
  return getSetDef(SET_ORDER[idx - 1]!).name;
});

const activeHighlightTier = computed(
  () => hoveredTier.value ?? runStore.selectedDifficultyTier,
);

const baseSetConfig = computed(() =>
  getEffectiveConfig(0, runStore.selectedSetId),
);
const activeSetConfig = computed(() =>
  getEffectiveConfig(runStore.selectedDifficultyTier, runStore.selectedSetId),
);

interface HoverCardInfo {
  title: string;
  category: string;
  description: string;
  visual?: VisualToken;
  iconKind?: DetailIconKind;
}

interface MaterialSegment extends HoverCardInfo {
  id: MaterialId;
  name: string;
  count: number;
  visual: VisualToken;
  iconKind: DetailIconKind;
}

interface DescSegment {
  text: string;
  colorClass?: string;
  card?: HoverCardInfo;
}

const hoveredCard = ref<HoverCardInfo | null>(null);
const hoveredCardStyle = ref<Record<string, string>>({});

const SET_DESC_TERM_SPECS: ReadonlyArray<{
  pattern: string;
  colorClass: string;
  resolve: () => HoverCardInfo | null;
}> = [
  {
    pattern: "Alchemical Vat",
    colorClass: "text-np-usugaki",
    resolve: () => {
      const def = getCharmDef("volatile_foundry");
      return def
        ? {
            title: def.name,
            category: "Charm",
            description: def.description,
            visual: def.visual,
            iconKind: "charm",
          }
        : null;
    },
  },
  {
    pattern: "Jetstream Dial",
    colorClass: "text-np-mizu",
    resolve: () => {
      const def = getCharmDef("jetstream_dial");
      return def
        ? {
            title: def.name,
            category: "Charm",
            description: def.description,
            visual: def.visual,
            iconKind: "charm",
          }
        : null;
    },
  },
  {
    pattern: "Kiln Tile",
    colorClass: "text-np-nadeshiko",
    resolve: () => {
      const def = getTileDef("kiln_tile");
      return def
        ? {
            title: def.name,
            category: def.category,
            description: def.description,
            visual: def.visual,
            iconKind: "tile",
          }
        : null;
    },
  },
  {
    pattern: "Quarry Tile",
    colorClass: "text-np-byakuroku",
    resolve: () => {
      const def = getTileDef("quarry_tile");
      return def
        ? {
            title: def.name,
            category: def.category,
            description: def.description,
            visual: def.visual,
            iconKind: "tile",
          }
        : null;
    },
  },
  {
    pattern: "Obsidian",
    colorClass: "text-np-fuji",
    resolve: () => {
      const def = getPieceUpgrade("obsidian");
      return def
        ? {
            title: def.name,
            category: def.category,
            description: def.description,
            visual: def.visual,
            iconKind: "piece",
          }
        : null;
    },
  },
  {
    pattern: "Gold",
    colorClass: "text-np-yamabuki",
    resolve: () => {
      const def = getPieceUpgrade("gold");
      return def
        ? {
            title: def.name,
            category: def.category,
            description: def.description,
            visual: def.visual,
            iconKind: "piece",
          }
        : null;
    },
  },
  {
    pattern: "Interest",
    colorClass: "text-amber-400",
    resolve: () => ({
      title: "Interest",
      category: "Economy",
      description:
        "At round clear, earn {coins:+$1} for every {coins:$5} held (up to {coins:$5}).",
    }),
  },
  {
    pattern: "Volatile",
    colorClass: "text-orange-400",
    resolve: () => ({
      title: "Volatile",
      category: "Keyword",
      description:
        "Single-use piece from the Volatile Tray. Permanently destroyed when cleared or Wiped.",
    }),
  },
];

const DIFFICULTY_TERM_SPECS: ReadonlyArray<{
  pattern: string;
  colorClass: string;
  resolve: () => HoverCardInfo;
}> = [
  {
    pattern: "Board Wipe",
    colorClass: "text-orange-400",
    resolve: () => ({
      title: "Board Wipe",
      category: "Keyword",
      description:
        "When all 9 cells fill, clears the board and deals escalating damage to both sides.",
    }),
  },
  {
    pattern: "Discard All",
    colorClass: "text-sky-300",
    resolve: () => ({
      title: "Discard All",
      category: "Keyword",
      description: "Sends your current Hand to Discard and draws a fresh Hand.",
    }),
  },
  {
    pattern: "Volatile Tray",
    colorClass: "text-orange-400",
    resolve: () => ({
      title: "Volatile Tray",
      category: "Keyword",
      description:
        "Holds single-use Volatile pieces. Permanently destroyed when cleared or Wiped.",
    }),
  },
  {
    pattern: "Everlasting",
    colorClass: "text-purple-300",
    resolve: () => ({
      title: "Everlasting",
      category: "Charm Tag (Lv 4+)",
      description: "Cannot be sold or destroyed.",
    }),
  },
  {
    pattern: "Rental",
    colorClass: "text-rose-300",
    resolve: () => ({
      title: "Rental",
      category: "Charm Tag (Lv 9+)",
      description:
        "Costs {count:50%} upfront, but charges {coins:-$2} upkeep per round before Interest & payouts.",
    }),
  },
  {
    pattern: "Anchoring",
    colorClass: "text-cyan-300",
    resolve: () => ({
      title: "Anchoring",
      category: "Beacon Tag (Lv 6+)",
      description: "Cannot be moved, sold, or overwritten.",
    }),
  },
  {
    pattern: "Fragile",
    colorClass: "text-rose-300",
    resolve: () => ({
      title: "Fragile",
      category: "Beacon Tag (Lv 9+)",
      description:
        "{chance:1 / 5} chance to shatter permanently when triggered.",
    }),
  },
  {
    pattern: "Aegis",
    colorClass: "text-cyan-300",
    resolve: () => ({
      title: "Aegis",
      category: "Keyword",
      description:
        "Blocks incoming HP damage (max {count:2} charges). At Lv 6+, reduces damage by {dmg:1} (max {dmg:1} taken).",
    }),
  },
  {
    pattern: "Bosses|Boss Extra|Boss",
    colorClass: "text-np-imayoh",
    resolve: () => ({
      title: "Boss",
      category: "Encounter",
      description:
        "Special round with a rule-bending modifier and bonus Coins + HP heal on clear.",
    }),
  },
];

const DIFFICULTY_TERM_RE = new RegExp(
  `\\b(${DIFFICULTY_TERM_SPECS.map((s) => s.pattern).join("|")})\\b`,
  "g",
);

function parseDifficultySegments(raw: string): DescSegment[] {
  const clean = compactTierDescription(raw);
  const segments: DescSegment[] = [];
  let lastIdx = 0;
  DIFFICULTY_TERM_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DIFFICULTY_TERM_RE.exec(clean)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: clean.slice(lastIdx, match.index) });
    }
    const word = match[0];
    const spec = DIFFICULTY_TERM_SPECS.find((s) =>
      new RegExp(`^(?:${s.pattern})$`).test(word),
    );
    if (spec) {
      segments.push({
        text: word,
        colorClass: spec.colorClass,
        card: spec.resolve(),
      });
    } else {
      segments.push({ text: word });
    }
    lastIdx = match.index + word.length;
  }
  if (lastIdx < clean.length) {
    segments.push({ text: clean.slice(lastIdx) });
  }
  return segments;
}

const SET_DESC_TERM_RE = new RegExp(
  `\\b(${SET_DESC_TERM_SPECS.map((s) => s.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`,
  "g",
);

const activeSetDescSegments = computed<DescSegment[]>(() => {
  const raw = activeSetDef.value.description;
  const segments: DescSegment[] = [];
  let lastIdx = 0;
  SET_DESC_TERM_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SET_DESC_TERM_RE.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: raw.slice(lastIdx, match.index) });
    }
    const word = match[0];
    const spec = SET_DESC_TERM_SPECS.find((s) => s.pattern === word);
    const card = spec?.resolve() ?? null;
    if (spec && card) {
      segments.push({ text: word, colorClass: spec.colorClass, card });
    } else {
      segments.push({ text: word });
    }
    lastIdx = match.index + word.length;
  }
  if (lastIdx < raw.length) {
    segments.push({ text: raw.slice(lastIdx) });
  }
  return segments;
});

const piecesInfo = computed<{
  normalCount: number;
  materials: MaterialSegment[];
}>(() => {
  const def = activeSetDef.value;
  const mats = def.startingMaterials;
  if (!mats) return { normalCount: def.starterBagCount, materials: [] };
  const entries = Object.entries(mats).filter(
    (e): e is [MaterialId, number] => (e[1] ?? 0) > 0,
  );
  const modifiedTotal = entries.reduce((sum, [, count]) => sum + count, 0);
  const normalCount = Math.max(0, def.starterBagCount - modifiedTotal);
  const materials: MaterialSegment[] = entries.map(([matId, count]) => {
    const up = getPieceUpgrade(matId);
    return {
      id: matId,
      name: up?.name ?? matId,
      title: up?.name ?? matId,
      count,
      category: up?.category ?? "Material",
      description: up?.description ?? "",
      visual: up?.visual ?? SET_PREVIEW_VISUALS.standard,
      iconKind: "piece",
    };
  });
  return { normalCount, materials };
});

function onCardHoverEnter(card: HoverCardInfo, ev: PointerEvent) {
  const target = ev.currentTarget as HTMLElement | null;
  if (!target) return;
  const rect = target.getBoundingClientRect();
  const tipWidth = 240;
  const left = Math.max(
    8,
    Math.min(
      window.innerWidth - tipWidth - 8,
      rect.left + rect.width / 2 - tipWidth / 2,
    ),
  );
  hoveredCard.value = card;
  hoveredCardStyle.value = {
    left: `${left}px`,
    top: `${rect.top - 8}px`,
    width: `${tipWidth}px`,
    transform: "translateY(-100%)",
  };
}

function onCardHoverLeave() {
  hoveredCard.value = null;
}

const otherStatRows = computed(() => {
  const b = baseSetConfig.value;
  const a = activeSetConfig.value;
  return [
    [
      {
        label: "Base Damage",
        value: String(a.basePieceValue),
        modified: a.basePieceValue !== b.basePieceValue,
      },
      {
        label: "Base Mult",
        value: String(a.baseLineMult),
        modified: a.baseLineMult !== b.baseLineMult,
      },
    ],
    [
      {
        label: "Hand Size",
        value: String(a.handSize),
        modified: a.handSize !== b.handSize,
      },
      {
        label: "Volatile Tray",
        value: String(a.volatileTrayCap),
        modified: a.volatileTrayCap !== b.volatileTrayCap,
      },
    ],
    [
      {
        label: "Trick Hand",
        value: String(a.trickCap),
        modified: a.trickCap !== b.trickCap,
      },
      {
        label: "Max HP",
        value: String(a.playerStartMaxHp),
        modified: a.playerStartMaxHp !== b.playerStartMaxHp,
      },
    ],
    [
      {
        label: "Base Speed",
        value: String(a.playerBaseSpeed),
        modified: a.playerBaseSpeed !== b.playerBaseSpeed,
      },
      {
        label: "Starting $",
        value: `$${a.economy.startingCoins}`,
        modified: a.economy.startingCoins !== b.economy.startingCoins,
      },
    ],
  ] as const;
});

const unlockedTierCount = computed(() => {
  if (metaStore.effectiveUnlockAllDifficultyTiers)
    return DIFFICULTY_TIERS.length;
  let count = 0;
  for (const t of DIFFICULTY_TIERS) {
    if (metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)) count += 1;
  }
  return count;
});

function setClearedBadge(setId: SetId): string {
  const best = metaStore.getSetHighestTierCleared(setId);
  return best === null ? "—" : `Lv ${best}`;
}

function compactTierDescription(raw: string): string {
  return raw.replace(/^Previous modifiers apply\.\s*Additionally:\s*/i, "");
}

function openNewRun() {
  transitionName.value = "ttr-subview-forward";
  runStore.selectSet(runStore.selectedSetId);
  initialCarouselIndex.value = Math.max(
    0,
    SET_ORDER.indexOf(runStore.selectedSetId),
  );
  hoveredTier.value = null;
  titleSubView.value = "new_run";
}

function backToMenu() {
  transitionName.value = "ttr-subview-back";
  hoveredTier.value = null;
  hoveredCard.value = null;
  titleSubView.value = "menu";
}

function selectTier(tier: number) {
  if (!metaStore.isTierUnlocked(tier, runStore.selectedSetId)) return;
  runStore.selectedDifficultyTier = tier;
}

function onTierHover(tier: number) {
  if (!metaStore.isTierUnlocked(tier, runStore.selectedSetId)) return;
  hoveredTier.value = tier;
}

function onCarouselSelect(index: number) {
  const nextId = SET_ORDER[index];
  if (nextId && nextId !== runStore.selectedSetId) {
    hoveredCard.value = null;
    runStore.selectSet(nextId);
  }
}

function onSlideClick(index: number) {
  if (index === activeSetIndex.value) return;
  if (carouselRef.value?.emblaApi) {
    carouselRef.value.emblaApi.scrollTo(index);
  } else {
    onCarouselSelect(index);
  }
}

function onStartRun() {
  if (!isActiveSetUnlocked.value) return;
  void runStore.startNewRun();
}

function onNewRunKeyDown(ev: KeyboardEvent) {
  if (
    ev.target instanceof HTMLInputElement ||
    ev.target instanceof HTMLTextAreaElement
  )
    return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    backToMenu();
    return;
  }
  // UCarousel handles ArrowLeft/ArrowRight directly when focused
  if ((ev.target as HTMLElement | null)?.closest('[data-slot="root"]')) return;
  if (ev.key === "ArrowLeft") {
    ev.preventDefault();
    carouselRef.value?.emblaApi?.scrollPrev();
  } else if (ev.key === "ArrowRight") {
    ev.preventDefault();
    carouselRef.value?.emblaApi?.scrollNext();
  }
}

function detachNewRunKeys() {
  window.removeEventListener("keydown", onNewRunKeyDown);
}

watch(titleSubView, (view) => {
  if (view === "new_run") {
    window.addEventListener("keydown", onNewRunKeyDown);
  } else {
    detachNewRunKeys();
  }
});

onBeforeUnmount(() => {
  detachNewRunKeys();
});
</script>

<template>
  <div
    class="relative h-full w-full flex flex-col items-center justify-center px-8 py-6 bg-[radial-gradient(ellipse_at_top,_rgba(88,178,220,0.12),_transparent_55%)] overflow-hidden"
  >
    <button
      v-if="titleSubView === 'menu'"
      type="button"
      class="absolute top-6 right-8 z-20 inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/85 hover:border-sky-400/70 hover:bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-slate-100 shadow-lg backdrop-blur-sm transition-colors cursor-pointer"
      aria-label="Switch Profile"
      @click="profileSwitcherOpen = true"
    >
      <UIcon name="i-material-symbols-person" class="text-base text-sky-300" />
      <span class="max-w-[140px] truncate">{{
        metaStore.activeProfile.name
      }}</span>
      <span
        v-if="metaStore.devModeEnabled"
        class="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950"
      >
        DEV
      </span>
      <UIcon
        name="i-material-symbols-swap-horiz"
        class="text-sm text-slate-400"
      />
    </button>

    <Transition :name="transitionName" mode="out-in">
      <!-- Main Title Menu -->
      <div
        v-if="titleSubView === 'menu'"
        key="menu"
        class="max-w-3xl w-full flex flex-col items-center text-center gap-7"
      >
        <div class="flex flex-col items-center gap-2.5">
          <div class="flex items-center gap-3">
            <div
              class="h-12 w-12 rounded-full border-2 border-np-sora bg-np-noshime/35 flex items-center justify-center"
            >
              <UIcon
                name="i-material-symbols-close"
                class="text-3xl text-np-sora"
              />
            </div>
            <div
              class="h-12 w-12 rounded-full border-2 border-np-mizu bg-np-onando/35 flex items-center justify-center"
            >
              <UIcon
                name="i-material-symbols-speed"
                class="text-3xl text-np-mizu"
              />
            </div>
            <div
              class="h-12 w-12 rounded-full border-2 border-np-imayoh bg-np-kuwazome/40 flex items-center justify-center"
            >
              <UIcon
                name="i-material-symbols-radio-button-unchecked"
                class="text-3xl text-np-imayoh"
              />
            </div>
          </div>
          <h1 class="text-5xl font-black tracking-tight text-slate-50 mt-1">
            TIC TAC <span class="text-np-sora">ROGUE</span>
          </h1>
          <p class="text-sm text-slate-400 max-w-md">
            24-round roguelike deckbuilder on a 3×3 grid. Outspeed enemies on
            the Action Gauge, chain synergies, and conquer the Boss ladder.
          </p>
        </div>

        <!-- Centered & Enlarged Primary Actions -->
        <div class="flex flex-wrap items-center justify-center gap-4">
          <UButton
            size="xl"
            color="primary"
            icon="i-material-symbols-play-arrow"
            class="min-h-14 px-10 text-base font-black tracking-wide ttr-bloom-btn ttr-bloom-primary cursor-pointer"
            @click="openNewRun"
          >
            New Run
          </UButton>
          <UButton
            v-if="runStore.hasSavedRun"
            size="xl"
            color="success"
            icon="i-material-symbols-resume"
            class="min-h-14 px-9 text-base font-black tracking-wide ttr-bloom-btn ttr-bloom-success cursor-pointer"
            @click="runStore.resumeSavedRun()"
          >
            Resume (R{{ runStore.savedRun?.round }})
          </UButton>
        </div>

        <!-- Secondary Utility Actions -->
        <div class="flex flex-wrap items-stretch justify-center gap-3">
          <UButton
            size="md"
            color="warning"
            variant="soft"
            icon="i-material-symbols-bar-chart"
            class="min-h-10 px-5 font-bold ttr-bloom-btn ttr-bloom-warning cursor-pointer"
            @click="statsOpen = true"
          >
            Stats
          </UButton>
          <UButton
            size="md"
            color="info"
            variant="soft"
            icon="i-material-symbols-menu-book"
            class="min-h-10 px-5 font-bold ttr-bloom-btn ttr-bloom-info cursor-pointer"
            @click="compendiumOpen = true"
          >
            Compendium
          </UButton>
          <ModalsDevModeBadgeMenu
            size="md"
            @open-cheat-panel="emit('open-cheat-panel')"
          />
          <UButton
            size="md"
            color="secondary"
            variant="soft"
            icon="i-material-symbols-settings"
            class="min-h-10 px-5 font-bold ttr-bloom-btn ttr-bloom-secondary cursor-pointer"
            @click="emit('open-options')"
          >
            Options
          </UButton>
        </div>

        <!-- Quick Meta Summary -->
        <div class="flex items-center gap-6 text-xs text-slate-400">
          <span
            >Max Round:
            <strong class="text-slate-100"
              >R{{ metaStore.meta.stats.maxRoundAchieved }}</strong
            ></span
          >
          <span
            >Best Hit:
            <strong class="text-np-sora">{{
              formatHp(metaStore.meta.stats.bestHit)
            }}</strong></span
          >
          <span
            >Wins:
            <strong class="text-np-wakatake">{{
              metaStore.meta.stats.runsWon
            }}</strong></span
          >
        </div>
      </div>

      <!-- Difficulty & Set Selection Screen -->
      <div
        v-else
        key="new_run"
        class="w-full max-w-[1060px] mx-auto h-full max-h-[600px] flex flex-col gap-3 min-h-0"
      >
        <div class="flex items-baseline justify-between shrink-0 px-1">
          <h2 class="text-2xl font-black tracking-tight text-slate-50">
            New <span class="text-np-sora">Run</span>
          </h2>
          <span
            class="text-xs font-bold uppercase tracking-wider text-np-shironezumi/70"
          >
            Choose Difficulty &amp; Set
          </span>
        </div>

        <div
          class="flex-1 min-h-0 grid grid-cols-[1fr_400px] gap-6 items-center"
        >
          <!-- Left Column: Individual Rounded Capsules (Header + Lv 0..12) -->
          <div class="flex flex-col h-full min-h-0 gap-2">
            <!-- Header Capsule -->
            <div
              class="flex items-center justify-between px-4 py-2 rounded-full border border-np-ainezumi/60 bg-np-kachi/80 shadow shrink-0"
            >
              <span
                class="text-xs font-extrabold uppercase tracking-wider text-np-shironezumi"
              >
                Difficulty (Cumulative)
              </span>
              <span class="text-xs font-bold text-np-yamabuki tabular-nums">
                {{
                  metaStore.effectiveUnlockAllDifficultyTiers
                    ? "All 13 (Playtest)"
                    : `${unlockedTierCount} / 13 Unlocked`
                }}
              </span>
            </div>

            <!-- Difficulty Row Capsules -->
            <div
              class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5 pr-1"
              @mouseleave="hoveredTier = null"
            >
              <button
                v-for="t in DIFFICULTY_TIERS"
                :key="t.tier"
                type="button"
                :disabled="
                  !metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                "
                class="w-full min-h-[32px] h-[32px] shrink-0 grid grid-cols-[64px_1fr] items-stretch text-left rounded-full border overflow-hidden transition-all duration-150"
                :class="[
                  !metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                    ? 'border-np-ainezumi/25 bg-np-sumi/50 opacity-40 cursor-not-allowed'
                    : runStore.selectedDifficultyTier === t.tier
                      ? 'border-orange-400/95 shadow-[0_0_12px_rgba(251,146,60,0.4)] cursor-pointer'
                      : t.tier <= activeHighlightTier
                        ? 'border-np-sora/45 cursor-pointer'
                        : 'border-np-ainezumi/35 hover:border-np-ainezumi/65 cursor-pointer',
                ]"
                @click="selectTier(t.tier)"
                @mouseenter="onTierHover(t.tier)"
              >
                <!-- Blue Lv half -->
                <span
                  class="flex items-center justify-center gap-1 px-2 text-[11px] font-black tabular-nums border-r transition-colors"
                  :class="
                    !metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                      ? 'text-slate-500 bg-np-kachi/25 border-np-ainezumi/20'
                      : t.tier <= activeHighlightTier
                        ? 'text-np-sora bg-np-noshime/45 border-np-sora/35'
                        : 'text-np-sora/45 bg-np-kachi/45 border-np-ainezumi/25'
                  "
                >
                  <UIcon
                    v-if="
                      !metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                    "
                    name="i-material-symbols-lock"
                    class="text-[11px]"
                  />
                  <span>Lv {{ t.tier }}</span>
                </span>

                <!-- Orange description half -->
                <span
                  class="flex items-center px-3 text-[11px] leading-tight truncate transition-colors"
                  :class="
                    !metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                      ? 'text-slate-500 italic bg-np-sumi/40'
                      : t.tier <= activeHighlightTier
                        ? 'text-np-usugaki bg-np-kyara/30'
                        : 'text-np-usugaki/45 bg-np-sumi/70'
                  "
                >
                  <template
                    v-if="
                      metaStore.isTierUnlocked(t.tier, runStore.selectedSetId)
                    "
                  >
                    <span class="truncate">
                      <template
                        v-for="(dSeg, dIdx) in parseDifficultySegments(
                          t.description,
                        )"
                        :key="dIdx"
                      >
                        <span
                          v-if="dSeg.card"
                          class="font-semibold cursor-help underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-85"
                          :class="dSeg.colorClass"
                          @pointerenter="onCardHoverEnter(dSeg.card, $event)"
                          @pointerleave="onCardHoverLeave"
                          >{{ dSeg.text }}</span
                        >
                        <CommonSemanticText v-else :text="dSeg.text" />
                      </template>
                    </span>
                  </template>
                  <template v-else>
                    <span>Win with previous difficulty to unlock</span>
                  </template>
                </span>
              </button>
            </div>
          </div>

          <!-- Right Column: Compact Centered Set Carousel + Fixed Title/Desc/Stats Box + Actions -->
          <div
            class="flex flex-col justify-center min-h-0 gap-3 w-full max-w-[400px] mx-auto"
          >
            <div
              class="rounded-xl border border-np-ainezumi/60 bg-np-sumi/90 p-4 flex flex-col items-center gap-3 shadow-xl select-none"
            >
              <div class="w-full flex items-center justify-between shrink-0">
                <span
                  class="text-xs font-extrabold uppercase tracking-wider text-np-shironezumi"
                >
                  Select Set
                </span>
                <span
                  class="text-xs font-bold text-np-shironezumi/70 tabular-nums"
                >
                  {{ activeSetIndex + 1 }} / {{ SET_ORDER.length }}
                </span>
              </div>

              <!-- Compact Animated Nuxt UI UCarousel (~half width, tight 3-item spacing) -->
              <div class="w-[276px] max-w-full mx-auto shrink-0 relative">
                <UCarousel
                  ref="carouselRef"
                  v-slot="{ item, index }"
                  :items="setItems"
                  :start-index="initialCarouselIndex"
                  :wheel-gestures="true"
                  loop
                  align="center"
                  arrows
                  prev-icon="i-material-symbols-chevron-left"
                  next-icon="i-material-symbols-chevron-right"
                  :ui="{
                    viewport: 'overflow-hidden py-3',
                    container: 'items-center -ms-0',
                    item: 'basis-1/3 flex items-center justify-center ps-0',
                    prev: '-start-7 bg-np-sumi/90 border-np-ainezumi/60 text-np-shironezumi hover:bg-np-kachi cursor-pointer',
                    next: '-end-7 bg-np-sumi/90 border-np-ainezumi/60 text-np-shironezumi hover:bg-np-kachi cursor-pointer',
                  }"
                  @select="onCarouselSelect"
                >
                  <button
                    type="button"
                    class="relative flex items-center justify-center h-[88px] w-[88px] rounded-2xl transition-all duration-250 cursor-pointer shrink-0"
                    :class="[
                      index === activeSetIndex
                        ? 'border border-np-sora/70 bg-np-kachi/55 ring-2 ring-np-sora/35 shadow-lg opacity-100'
                        : 'border border-transparent bg-transparent opacity-45 hover:opacity-75',
                    ]"
                    :aria-label="`Select ${getSetDef(item).name}`"
                    @click="onSlideClick(index)"
                  >
                    <div
                      class="flex items-center justify-center transition-transform duration-250"
                      :class="[
                        index === activeSetIndex
                          ? 'scale-[1.2]'
                          : 'scale-[0.82]',
                        !metaStore.isSetUnlocked(item)
                          ? 'opacity-40 grayscale'
                          : '',
                      ]"
                    >
                      <CommonAppIcon
                        kind="piece"
                        :piece-shape="getSetDef(item).pieceShape"
                        :visual="SET_PREVIEW_VISUALS[item]"
                        :name="getSetDef(item).name"
                        :description="getSetDef(item).description"
                        size="lg"
                        :hover-enlarge="false"
                        suppress-floating-tooltip
                      />
                    </div>

                    <!-- Lock Overlay -->
                    <div
                      v-if="!metaStore.isSetUnlocked(item)"
                      class="pointer-events-none absolute inset-0 flex items-center justify-center"
                    >
                      <div
                        class="h-8 w-8 rounded-full border border-np-imayoh/80 bg-np-sumi/90 flex items-center justify-center shadow-lg"
                      >
                        <UIcon
                          name="i-material-symbols-lock"
                          class="text-base text-np-imayoh"
                        />
                      </div>
                    </div>

                    <!-- Max Completed Difficulty Tier Badge (top-right on active) -->
                    <span
                      v-if="index === activeSetIndex"
                      class="pointer-events-none absolute -top-2 -right-2 z-20 rounded-full border px-1.5 py-0.5 text-[10px] font-black leading-none shadow-md tabular-nums"
                      :class="
                        setClearedBadge(item) === '—'
                          ? 'border-np-ainezumi bg-np-sumi text-np-shironezumi/70'
                          : 'border-np-yamabuki bg-np-kyara/95 text-np-yamabuki'
                      "
                    >
                      {{ setClearedBadge(item) }}
                    </span>
                  </button>
                </UCarousel>
              </div>

              <!-- Fixed Set Name directly beneath Carousel -->
              <div class="flex items-center justify-center gap-2 shrink-0 h-6">
                <span class="text-lg font-black text-slate-50 leading-none">{{
                  activeSetDef.name
                }}</span>
                <span
                  v-if="!isActiveSetUnlocked"
                  class="rounded-full border border-np-imayoh/60 bg-np-kuwazome/60 px-2 py-0.5 text-[10px] font-bold uppercase text-np-imayoh leading-none"
                >
                  Locked
                </span>
              </div>

              <!-- Compact Fixed-size Description (1-line reserve) & 4x2 Stats Box -->
              <div
                class="w-full rounded-xl border border-np-ainezumi/45 bg-np-kachi/45 px-3.5 py-2.5 flex flex-col gap-2"
              >
                <!-- Top: Description (3 lines tall, vertically centered, hoverable terms/tiles/charms) -->
                <div
                  class="h-[3.5rem] flex items-center text-xs leading-snug text-np-shironezumi text-left"
                >
                  <p class="m-0">
                    <template
                      v-for="(seg, sIdx) in activeSetDescSegments"
                      :key="sIdx"
                    >
                      <span
                        v-if="seg.card"
                        class="font-semibold cursor-help underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-85"
                        :class="seg.colorClass"
                        @pointerenter="onCardHoverEnter(seg.card, $event)"
                        @pointerleave="onCardHoverLeave"
                        >{{ seg.text }}</span
                      >
                      <span v-else>{{ seg.text }}</span>
                    </template>
                  </p>
                </div>

                <!-- Bottom: 4x2 Grouped Stats Grid (aligned bottom) -->
                <div
                  class="grid grid-cols-[1.5fr_0.75fr] gap-x-3 gap-y-1 pt-2 border-t border-np-ainezumi/30 shrink-0 text-[11px]"
                >
                  <!-- Row 1: Pieces (colored & hoverable material names) | Discard -->
                  <div
                    class="flex items-baseline justify-between gap-2 min-w-0"
                  >
                    <span
                      class="text-np-shironezumi/70 font-semibold whitespace-nowrap"
                      >Pieces</span
                    >
                    <span
                      class="font-black tabular-nums whitespace-nowrap text-slate-100"
                    >
                      <span>{{ piecesInfo.normalCount }} normal</span>
                      <template
                        v-for="(mat, mIdx) in piecesInfo.materials"
                        :key="mat.id"
                      >
                        <span>{{ mIdx === 0 ? " + " : ", " }}</span>
                        <span
                          class="cursor-help underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-85"
                          :class="mat.visual.iconColorClass"
                          @pointerenter="onCardHoverEnter(mat, $event)"
                          @pointerleave="onCardHoverLeave"
                          >{{ mat.count }} {{ mat.name }}</span
                        >
                      </template>
                    </span>
                  </div>
                  <div
                    class="flex items-baseline justify-between gap-2 min-w-0"
                  >
                    <span
                      class="text-np-shironezumi/70 font-semibold whitespace-nowrap"
                      >Discard</span
                    >
                    <span
                      class="font-black tabular-nums whitespace-nowrap"
                      :class="
                        activeSetConfig.baseDiscardsPerRound !==
                        baseSetConfig.baseDiscardsPerRound
                          ? 'text-orange-400'
                          : 'text-slate-100'
                      "
                    >
                      {{ activeSetConfig.baseDiscardsPerRound }}
                    </span>
                  </div>

                  <!-- Rows 2–4 -->
                  <template v-for="(pair, rIdx) in otherStatRows" :key="rIdx">
                    <div
                      v-for="stat in pair"
                      :key="stat.label"
                      class="flex items-baseline justify-between gap-2 min-w-0"
                    >
                      <span
                        class="text-np-shironezumi/70 font-semibold whitespace-nowrap"
                        >{{ stat.label }}</span
                      >
                      <span
                        class="font-black tabular-nums whitespace-nowrap"
                        :class="
                          stat.modified ? 'text-orange-400' : 'text-slate-100'
                        "
                      >
                        {{ stat.value }}
                      </span>
                    </div>
                  </template>
                </div>
              </div>

              <div
                class="text-[10px] text-np-shironezumi/50 text-center tracking-wide shrink-0"
              >
                Drag, click arrows, scroll wheel, or use ←/→ keys to browse sets
              </div>
            </div>

            <!-- Bottom Action Row: Return (bottom-left) + Start Run -->
            <div class="flex items-center gap-3 shrink-0">
              <UButton
                size="md"
                color="neutral"
                variant="soft"
                icon="i-material-symbols-arrow-back"
                class="min-h-12 px-4 font-bold text-np-shironezumi cursor-pointer"
                @click="backToMenu"
              >
                Back
              </UButton>
              <UButton
                size="xl"
                color="primary"
                :icon="
                  isActiveSetUnlocked
                    ? 'i-material-symbols-play-arrow'
                    : 'i-material-symbols-lock'
                "
                :disabled="!isActiveSetUnlocked"
                class="flex-1 min-h-12 justify-center font-black tracking-wide ttr-bloom-btn ttr-bloom-primary cursor-pointer"
                :class="isActiveSetUnlocked ? 'text-base' : 'text-xs'"
                @click="onStartRun"
              >
                {{
                  isActiveSetUnlocked
                    ? "Start Run"
                    : `Win using ${unlockRequirementName} to unlock`
                }}
              </UButton>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <ModalsStatsModal v-model:open="statsOpen" />
    <ModalsCompendiumModal v-model:open="compendiumOpen" />
    <ModalsProfileSwitcherModal v-model:open="profileSwitcherOpen" />

    <!-- Hover Tooltip for Starting Material Pieces & Set Description Terms -->
    <Teleport to="body">
      <div
        v-if="hoveredCard"
        class="pointer-events-none fixed z-[9999]"
        :style="hoveredCardStyle"
      >
        <CommonUpgradeDetailCard
          :title="hoveredCard.title"
          :category="hoveredCard.category"
          :description="hoveredCard.description"
          :icon-visual="hoveredCard.visual"
          :icon-kind="hoveredCard.iconKind"
          :accent-border-color="
            hoveredCard.iconKind === 'tile' && hoveredCard.visual
              ? tailwindColorToCss(
                  hoveredCard.visual.iconColorClass,
                  'text',
                  '',
                ) || undefined
              : undefined
          "
          card-class="border-slate-700/90 bg-slate-950/95 shadow-2xl backdrop-blur-md"
        />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
/* Forward: Title -> New Run (Title fades out upward; New Run fades in from below) */
.ttr-subview-forward-enter-active {
  transition:
    opacity 200ms ease-out,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ttr-subview-forward-leave-active {
  transition:
    opacity 180ms ease-in,
    transform 180ms ease-in;
}
.ttr-subview-forward-enter-from {
  opacity: 0;
  transform: translateY(16px);
}
.ttr-subview-forward-leave-to {
  opacity: 0;
  transform: translateY(-16px);
}

/* Back: New Run -> Title (exact reverse) */
.ttr-subview-back-enter-active {
  transition:
    opacity 200ms ease-out,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ttr-subview-back-leave-active {
  transition:
    opacity 180ms ease-in,
    transform 180ms ease-in;
}
.ttr-subview-back-enter-from {
  opacity: 0;
  transform: translateY(-16px);
}
.ttr-subview-back-leave-to {
  opacity: 0;
  transform: translateY(16px);
}
</style>
