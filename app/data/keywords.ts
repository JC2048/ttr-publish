import type { EngravingId, MaterialId, TileId, VolatileId } from "../engine/types";

export type CoreKeywordId =
  | "break"
  | "single_use"
  | "volatile"
  | "trick"
  | "shield"
  | "advance"
  | "stagger"
  | "discard"
  | "plain"
  | "material"
  | "engraving"
  | "fork"
  | "wipe"
  | "retrigger"
  | "vanishing"
  | "protected"
  | "disabled"
  | "everlasting"
  | "rental"
  | "anchoring"
  | "fragile"
  | "formation";

export type KeywordId = CoreKeywordId | MaterialId | EngravingId | VolatileId | TileId;

export interface KeywordDefinition {
  label: string;
  tag: string;
  headerClass: string;
  description: string;
}

export const KEYWORD_DEFINITIONS: Readonly<
  Record<CoreKeywordId, KeywordDefinition>
> = {
  break: {
    label: "Piece breaking",
    tag: "Keyword",
    headerClass: "text-orange-400",
    description:
      "{break:Breaking} a piece will permanently remove it from your bag.",
  },
  single_use: {
    label: "Single-use",
    tag: "Keyword",
    headerClass: "text-orange-400",
    description: "Consumed forever after clearing; never enters your bag.",
  },
  volatile: {
    label: "Volatile",
    tag: "Keyword",
    headerClass: "text-orange-400",
    description:
      "Single-use pieces with extra effect. Permanently {break:destroyed} when removed from the board.",
  },
  trick: {
    label: "Trick",
    tag: "Keyword",
    headerClass: "text-np-fuji",
    description:
      "Single-use consumable played during combat (or in shop if stated).",
  },
  shield: {
    label: "Shield",
    tag: "Keyword",
    headerClass: "text-cyan-300",
    description: "Each {shield:shield} blocks {dmg:1} damage.",
  },
  advance: {
    label: "Advance",
    tag: "Keyword",
    headerClass: "text-np-sora",
    description:
      "Fills your turn bar early. Halves in efficiency every {count:100%} banked.",
  },
  stagger: {
    label: "Stagger",
    tag: "Keyword",
    headerClass: "text-blue-300",
    description:
      "Enemy must wait through {stagger:stagger} before its turn bar can fill.",
  },
  discard: {
    label: "Discard",
    tag: "Keyword",
    headerClass: "text-sky-300",
    description: "{discard:Discards} your current hand and draws a fresh hand.",
  },
  plain: {
    label: "Plain",
    tag: "Keyword",
    headerClass: "text-slate-100",
    description:
      "A piece with neither a {material:material} nor an {engraving:engraving}.",
  },
  material: {
    label: "Material",
    tag: "Keyword",
    headerClass: "text-amber-300",
    description: "Piece coating slot. Works alongside an {engraving:engraving}",
  },
  engraving: {
    label: "Engraving",
    tag: "Keyword",
    headerClass: "text-sky-300",
    description: "Piece mark slot. Works alongside a {material:material}.",
  },
  fork: {
    label: "Fork",
    tag: "Keyword",
    headerClass: "text-indigo-300",
    description:
      "Completing {count:2+} lines in one placement. Grants bonus {mult:mult}, {remove:removes} {count:1} enemy piece, and {stagger:staggers} the enemy.",
  },
  wipe: {
    label: "Wipe",
    tag: "Keyword",
    headerClass: "text-orange-400",
    description:
      "Occurs when the board is full. Clears all pieces and {dmg:damages} both sides.",
  },
  retrigger: {
    label: "Retrigger",
    tag: "Keyword",
    headerClass: "text-np-benimidori",
    description:
      "Triggers an effect an additional time (cannot trigger other {retrigger:retriggers}).",
  },
  vanishing: {
    label: "Vanishing",
    tag: "Keyword",
    headerClass: "text-np-usugaki",
    description: "{break:Breaks} permanently when leaving the board.",
  },
  protected: {
    label: "Protected",
    tag: "Keyword",
    headerClass: "text-np-fuji",
    description:
      "Stays on the board when cleared or {wipe:wiped}, then loses {protected:Protected}.",
  },
  disabled: {
    label: "Disabled",
    tag: "Keyword",
    headerClass: "text-rose-400",
    description: "Piece effects are inactive for the rest of the round.",
  },
  everlasting: {
    label: "Everlasting",
    tag: "Charm Tag",
    headerClass: "text-purple-300",
    description: "Cannot be sold or {break:destroyed}.",
  },
  rental: {
    label: "Rental",
    tag: "Charm Tag",
    headerClass: "text-amber-300",
    description: "Costs {coins:$2} upkeep at the end of each round.",
  },
  anchoring: {
    label: "Anchoring",
    tag: "Beacon Tag",
    headerClass: "text-cyan-300",
    description: "Cannot be moved or sold.",
  },
  fragile: {
    label: "Fragile",
    tag: "Beacon Tag",
    headerClass: "text-rose-300",
    description: "{chance:1/5} chance to {break:break} when triggered.",
  },
  formation: {
    label: "Formation",
    tag: "Keyword",
    headerClass: "text-indigo-300",
    description:
      "Line pattern that grants starting {base:base} and {mult:mult}. Level up formations in blueprint packs or the forge.",
  },
};

export const KEYWORD_ORDER: readonly CoreKeywordId[] = [
  "break",
  "single_use",
  "volatile",
  "trick",
  "shield",
  "advance",
  "stagger",
  "discard",
  "plain",
  "material",
  "engraving",
  "fork",
  "wipe",
  "retrigger",
  "vanishing",
  "protected",
  "disabled",
  "everlasting",
  "rental",
  "anchoring",
  "fragile",
  "formation",
] as const;
