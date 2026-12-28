import type { VisualToken } from "../engine/types";

export interface DifficultyTierDef {
  tier: number;
  label: string;
  name: string;
  description: string;
  visual: VisualToken;
}

// 13-tier cumulative Balatro-style Difficulty Ladder (Base + Lv 1-12).
export const DIFFICULTY_TIERS: readonly DifficultyTierDef[] = [
  {
    tier: 0,
    label: "Base",
    name: "Coin Palm",
    description:
      "Baseline difficulty. Boss every 4 rounds. Aegis negates damage.",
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
      "Previous modifiers apply. Additionally: Base Discard All {count:-1}. Boss reward {coins:-$1}.",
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
      "Previous modifiers apply. Additionally: Enemy HP increases faster. All enemies {count:+10%} Speed.",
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
      "Previous modifiers apply. Additionally: Base Board Wipe damage increased to {dmg:2}. Player Base HP {hp:-2}.",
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
      "Previous modifiers apply. Additionally: Charms can be Everlasting. Enemy speeds up every 6 rounds.",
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
      "Previous modifiers apply. Additionally: Enemy HP increases faster. All enemies {count:+20%} Speed.",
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
      "Previous modifiers apply. Additionally: Beacons can be Anchoring. Aegis reduces incoming damage by {dmg:1} (max {dmg:1} damage taken).",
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
      "Previous modifiers apply. Additionally: Volatile Tray capacity {count:-1}. {coins:-$1} Base Clear Reward ($5 → $4). Enemy AI is now smarter.",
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
      "Previous modifiers apply. Additionally: Base Hand Size {count:-1}. Board Wipe damage to Boss drops {dmg:10% → 6%}.",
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
      "Previous modifiers apply. Additionally: Charms can be Rental. Beacons can be Fragile.",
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
      "Previous modifiers apply. Additionally: Enemy HP increases faster. Boss clear healing {hp:-1}.",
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
      "Previous modifiers apply. Additionally: Boss appears every {count:3} rounds instead of 4.",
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
      "Previous modifiers apply. Additionally: Base damage of all enemies increased to {dmg:2}.",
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
