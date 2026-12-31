import type {
  EngravingId,
  FormationId,
  MaterialId,
  TileId,
  VolatileId,
} from "../engine/types";

export type CoreKeywordId =
  | "break"
  | "single_use"
  | "volatile"
  | "trick"
  | "shield"
  | "advance"
  | "stagger"
  | "tension"
  | "rage"
  | "discard"
  | "plain"
  | "material"
  | "engraving"
  | "tile"
  | "beacon"
  | "charm"
  | "fork"
  | "wipe"
  | "retrigger"
  | "vanishing"
  | "protected"
  | "disabled"
  | "everlasting"
  | "rental"
  | "anchoring"
  | "formation"
  | "vertical"
  | "horizontal"
  | "cross"
  | "diagonal"
  | "bent";

export type KeywordId =
  | CoreKeywordId
  | MaterialId
  | EngravingId
  | VolatileId
  | TileId;

export interface KeywordDefinition {
  label: string;
  tag: string;
  headerClass: string;
  description: string;
  formationId?: FormationId;
  basic?: boolean;
}

export const KEYWORD_DEFINITIONS: Readonly<
  Record<CoreKeywordId, KeywordDefinition>
> = {
  break: {
    label: "Piece breaking",
    tag: "Keyword",
    headerClass: "text-orange-400",
    basic: true,
    description:
      "{break:Breaking} a piece will permanently remove it from your bag.",
  },
  single_use: {
    label: "Single-use",
    tag: "Keyword",
    headerClass: "text-orange-400",
    basic: true,
    description: "Consumed forever after clearing; never enters your bag.",
  },
  volatile: {
    label: "Volatile",
    tag: "Keyword",
    headerClass: "text-orange-400",
    basic: true,
    description:
      "Single-use pieces with extra effect. Permanently {break:destroyed} when removed from the board.",
  },
  trick: {
    label: "Trick",
    tag: "Keyword",
    headerClass: "text-np-fuji",
    basic: true,
    description:
      "Single-use consumable played during combat (or in shop if stated).",
  },
  shield: {
    label: "Shield",
    tag: "Keyword",
    headerClass: "text-cyan-300",
    basic: true,
    description: "Each {shield:shield} blocks {dmg:1} damage.",
  },
  advance: {
    label: "Advance",
    tag: "Keyword",
    headerClass: "text-np-sora",
    basic: true,
    description:
      "Fills your turn bar early. Halves in efficiency every {count:100%} banked.",
  },
  stagger: {
    label: "Stagger",
    tag: "Keyword",
    headerClass: "text-blue-300",
    basic: true,
    description:
      "Enemy must wait through {stagger:stagger} before its turn bar can fill.",
  },
  tension: {
    label: "Tension",
    tag: "Keyword",
    headerClass: "text-amber-300",
    basic: true,
    description:
      "Fills by {count:+1} per scored piece ({count:+1} on {fork:fork}). When full, triggers {rage:Rage}.",
  },
  rage: {
    label: "Rage",
    tag: "Keyword",
    headerClass: "text-amber-300",
    basic: true,
    description:
      "Triggered when {tension:Tension} fills. Increases enemy speed, lowers max {tension:Tension}, reduces in-combat earnings, and {dmg:damages} HP directly.",
  },
  discard: {
    label: "Discard",
    tag: "Keyword",
    headerClass: "text-sky-300",
    basic: true,
    description: "{discard:Discards} your current hand and draws a fresh hand.",
  },
  plain: {
    label: "Plain",
    tag: "Keyword",
    headerClass: "text-slate-100",
    basic: true,
    description:
      "A piece with neither a {material:material} nor an {engraving:engraving}.",
  },
  material: {
    label: "Material",
    tag: "Keyword",
    headerClass: "text-amber-300",
    basic: true,
    description: "Piece coating slot. Works alongside an {engraving:engraving}",
  },
  engraving: {
    label: "Engraving",
    tag: "Keyword",
    headerClass: "text-sky-300",
    basic: true,
    description: "Piece glyph slot. Works alongside a {material:material}.",
  },
  tile: {
    label: "Tile",
    tag: "Keyword",
    headerClass: "text-emerald-300",
    basic: true,
    description: "Upgrade that are in the board cells.",
  },
  beacon: {
    label: "Beacon",
    tag: "Keyword",
    headerClass: "text-np-fuji",
    basic: true,
    description: "Side-lane upgrade that governs a line.",
  },
  charm: {
    label: "Charm",
    tag: "Keyword",
    headerClass: "text-np-nadeshiko",
    basic: true,
    description: "Passive upgrade in the top charm bar.",
  },
  fork: {
    label: "Fork",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "fork",
    description:
      "Triggering {count:2+} lines in one placement. Grants bonus {mult:fork mult} and {stagger:staggers} the enemy.",
  },
  wipe: {
    label: "Wipe",
    tag: "Keyword",
    headerClass: "text-orange-400",
    basic: true,
    description:
      "Occurs when the board is full. Clears all pieces and {dmg:damages} both sides.",
  },
  retrigger: {
    label: "Retrigger",
    tag: "Keyword",
    headerClass: "text-np-benimidori",
    basic: true,
    description:
      "Triggers an effect an additional time (cannot trigger other {retrigger:retriggers}).",
  },
  vanishing: {
    label: "Vanishing",
    tag: "Keyword",
    headerClass: "text-np-usugaki",
    basic: true,
    description: "{break:Breaks} permanently when leaving the board.",
  },
  protected: {
    label: "Protected",
    tag: "Keyword",
    headerClass: "text-np-fuji",
    basic: true,
    description:
      "Stays on the board when cleared or {wipe:wiped}, then loses {protected:Protected}.",
  },
  disabled: {
    label: "Disabled",
    tag: "Keyword",
    headerClass: "text-rose-400",
    basic: true,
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
  formation: {
    label: "Formation",
    tag: "Keyword",
    headerClass: "text-indigo-300",
    basic: true,
    description:
      "Line pattern that grants starting {base:base} and {mult:mult}. Level up {formation:formations} in blueprint packs or the forge.",
  },
  vertical: {
    label: "Vertical",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "vertical",
    description: "Left or right column.",
  },
  horizontal: {
    label: "Horizontal",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "horizontal",
    description: "Top or bottom row.",
  },
  cross: {
    label: "Cross",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "cross",
    description: "Middle row or middle column.",
  },
  diagonal: {
    label: "Diagonal",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "diagonal",
    description: "Any slanted line.",
  },
  bent: {
    label: "Bent",
    tag: "Formation",
    headerClass: "text-indigo-300",
    formationId: "bent",
    description: "Refracted L-shaped line through center (Bent Prism).",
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
  "tension",
  "rage",
  "discard",
  "plain",
  "material",
  "engraving",
  "tile",
  "beacon",
  "charm",
  "wipe",
  "retrigger",
  "vanishing",
  "protected",
  "disabled",
  "formation",
  "vertical",
  "horizontal",
  "cross",
  "diagonal",
  "fork",
  "bent",
  "everlasting",
  "rental",
  "anchoring",
] as const;
