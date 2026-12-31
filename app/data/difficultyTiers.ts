import type {
  DescriptionTooltipMap,
  DescriptionTooltipSpec,
} from "../composables/useDescriptionTooltips";
import type { VisualToken } from "../engine/types";

export interface DifficultyTierDef {
  tier: number;
  label: string;
  name: string;
  description: string;
  tooltips?: DescriptionTooltipMap;
  visual: VisualToken;
}

const SHARED_DIFFICULTY_TOOLTIPS = {
  boss: {
    title: "Boss",
    category: "Encounter",
    colorClass: "text-np-imayoh",
    description:
      "Special round with a rule-bending modifier and bonus {coins:Coins} + {hp:HP} heal on clear.",
  },
  shield: {
    keyword: "shield",
    description: "Each {shield:shield} blocks 1 HP damage.",
  },
  boardWipe: {
    title: "Board Wipe",
    category: "Keyword",
    colorClass: "text-orange-400",
    description:
      "When all 9 cells fill, clears the board and deals escalating damage to both sides.",
  },
  volatileTray: {
    title: "Volatile Tray",
    category: "Keyword",
    colorClass: "text-orange-400",
    description:
      "Holds single-use {volatile:Volatile} pieces. Permanently destroyed when cleared or {wipe:Wiped}.",
  },
  rental: {
    keyword: "rental",
    category: "Charm Tag (Lv 9+)",
    colorClass: "text-rose-300",
    description:
      "Costs {count:50%} upfront, but charges {coins:-$2} upkeep per round before {coins:Interest} & payouts.",
  },
  everlasting: {
    keyword: "everlasting",
    category: "Charm Tag (Lv 4+)",
  },
  anchoring: {
    keyword: "anchoring",
    category: "Beacon Tag (Lv 6+)",
  },
  tension: "tension",
  rage: "rage",
  discard: "discard",
} as const satisfies Record<string, DescriptionTooltipSpec>;

// 13-tier cumulative Balatro-style Difficulty Ladder (Base + Lv 1-12).
export const DIFFICULTY_TIERS: readonly DifficultyTierDef[] = [
  {
    tier: 0,
    label: "Base",
    name: "Coin Palm",
    description:
      "Enemies deal {dmg:2} damage on line. Boss every 4 rounds. {shield:Shield} cap: 3. {tension:Tension} cap: 12",
    tooltips: {
      shield: SHARED_DIFFICULTY_TOOLTIPS.shield,
      Boss: SHARED_DIFFICULTY_TOOLTIPS.boss,
      tension: SHARED_DIFFICULTY_TOOLTIPS.tension,
    },
    visual: {
      icon: "i-material-symbols-stars",
      bgClass: "bg-slate-800",
      borderClass: "border-slate-500",
      iconColorClass: "text-slate-200",
    },
  },
  {
    tier: 1,
    label: "Lv 1",
    name: "French Drop",
    description:
      "Previous modifiers apply. Base {discard:discard} {count:-1}. Boss reward {coins:-$1}.",
    tooltips: {
      discard: SHARED_DIFFICULTY_TOOLTIPS.discard,
      Boss: SHARED_DIFFICULTY_TOOLTIPS.boss,
    },
    visual: {
      icon: "i-material-symbols-paid",
      bgClass: "bg-slate-800",
      borderClass: "border-amber-500/70",
      iconColorClass: "text-amber-300",
    },
  },
  {
    tier: 2,
    label: "Lv 2",
    name: "Cups & Balls",
    description:
      "Previous modifiers apply. Enemy HP increases faster. All enemies {count:+10%} Speed.",
    visual: {
      icon: "i-material-symbols-speed",
      bgClass: "bg-slate-800",
      borderClass: "border-sky-500/70",
      iconColorClass: "text-sky-300",
    },
  },
  {
    tier: 3,
    label: "Lv 3",
    name: "Linking Rings",
    description:
      "Previous modifiers apply. Base board wipe damage increased to {dmg:2}. Player Base HP {hp:-2} (10 → 8).",
    tooltips: {
      "board wipe": SHARED_DIFFICULTY_TOOLTIPS.boardWipe,
    },
    visual: {
      icon: "i-material-symbols-link",
      bgClass: "bg-slate-800",
      borderClass: "border-orange-500/70",
      iconColorClass: "text-orange-300",
    },
  },
  {
    tier: 4,
    label: "Lv 4",
    name: "Cut & Restored",
    description:
      "Previous modifiers apply. Charms can be everlasting. Starting {tension:tension} cap reduced to {count:10}.",
    tooltips: {
      everlasting: SHARED_DIFFICULTY_TOOLTIPS.everlasting,
      tension: SHARED_DIFFICULTY_TOOLTIPS.tension,
    },
    visual: {
      icon: "i-material-symbols-all-inclusive",
      bgClass: "bg-slate-800",
      borderClass: "border-purple-500/70",
      iconColorClass: "text-purple-300",
    },
  },
  {
    tier: 5,
    label: "Lv 5",
    name: "Ambitious Card",
    description:
      "Previous modifiers apply. Enemy HP increases faster. All enemies {count:+20%} Speed.",
    visual: {
      icon: "i-material-symbols-style",
      bgClass: "bg-slate-800",
      borderClass: "border-sky-400",
      iconColorClass: "text-sky-200",
    },
  },
  {
    tier: 6,
    label: "Lv 6",
    name: "Rising Card",
    description:
      "Previous modifiers apply. Beacons can be anchoring. Max {shield:shield} reduced to {count:2}.",
    tooltips: {
      anchoring: SHARED_DIFFICULTY_TOOLTIPS.anchoring,
      shield: SHARED_DIFFICULTY_TOOLTIPS.shield,
    },
    visual: {
      icon: "i-material-symbols-anchor",
      bgClass: "bg-slate-800",
      borderClass: "border-cyan-500/70",
      iconColorClass: "text-cyan-300",
    },
  },
  {
    tier: 7,
    label: "Lv 7",
    name: "Sub Trunk",
    description:
      "Previous modifiers apply. Volatile tray capacity {count:-1}. Enemy AI is now smarter.",
    tooltips: {
      "Volatile Tray": SHARED_DIFFICULTY_TOOLTIPS.volatileTray,
    },
    visual: {
      icon: "i-material-symbols-inventory",
      bgClass: "bg-slate-800",
      borderClass: "border-amber-400",
      iconColorClass: "text-amber-200",
    },
  },
  {
    tier: 8,
    label: "Lv 8",
    name: "Levitation",
    description:
      "Previous modifiers apply. Base hand size {count:-1}. Board wipe damage to boss: {dmg:10% → 6%}.",
    tooltips: {
      "Board wipe": SHARED_DIFFICULTY_TOOLTIPS.boardWipe,
      Boss: SHARED_DIFFICULTY_TOOLTIPS.boss,
    },
    visual: {
      icon: "i-material-symbols-air",
      bgClass: "bg-slate-800",
      borderClass: "border-indigo-400",
      iconColorClass: "text-indigo-200",
    },
  },
  {
    tier: 9,
    label: "Lv 9",
    name: "Sawing in Half",
    description:
      "Previous modifiers apply. Charms can be rental. {tension:Tension} cap decreases faster on {rage:Rage} ({count:-2 → -3}).",
    tooltips: {
      rental: SHARED_DIFFICULTY_TOOLTIPS.rental,
      tension: SHARED_DIFFICULTY_TOOLTIPS.tension,
      rage: SHARED_DIFFICULTY_TOOLTIPS.rage,
    },
    visual: {
      icon: "i-material-symbols-content-cut",
      bgClass: "bg-slate-800",
      borderClass: "border-rose-500/80",
      iconColorClass: "text-rose-300",
    },
  },
  {
    tier: 10,
    label: "Lv 10",
    name: "Straightjacket",
    description:
      "Previous modifiers apply. Enemy HP increases even faster. Boss clear healing {hp:-1}.",
    tooltips: {
      Boss: SHARED_DIFFICULTY_TOOLTIPS.boss,
    },
    visual: {
      icon: "i-material-symbols-lock",
      bgClass: "bg-slate-800",
      borderClass: "border-rose-400",
      iconColorClass: "text-rose-200",
    },
  },
  {
    tier: 11,
    label: "Lv 11",
    name: "Bullet Catch",
    description:
      "Previous modifiers apply. Boss appears every {count:3} rounds instead of {count:4}. Enemy line damage increased to {dmg:3}.",
    tooltips: {
      Boss: SHARED_DIFFICULTY_TOOLTIPS.boss,
    },
    visual: {
      icon: "i-material-symbols-crisis-alert",
      bgClass: "bg-slate-800",
      borderClass: "border-red-500",
      iconColorClass: "text-red-300",
    },
  },
  {
    tier: 12,
    label: "Lv 12",
    name: "Water Torture",
    description:
      "Previous modifiers apply. {tension:Tension} cap reduced to {count:9}. {rage:Rage} boss speed bonus increased to {count:+30%} per level.",
    tooltips: {
      tension: SHARED_DIFFICULTY_TOOLTIPS.tension,
      rage: SHARED_DIFFICULTY_TOOLTIPS.rage,
    },
    visual: {
      icon: "i-material-symbols-water-drop",
      bgClass: "bg-red-950/80",
      borderClass: "border-red-400",
      iconColorClass: "text-red-200",
    },
  },
] as const;

export function getDifficultyTierDef(tier: number): DifficultyTierDef {
  const clamped = Math.max(
    0,
    Math.min(DIFFICULTY_TIERS.length - 1, Math.floor(tier)),
  );
  return DIFFICULTY_TIERS[clamped]!;
}
