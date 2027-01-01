import {
  addCoins,
  getClearJadeMultValue,
} from "../engine/effects";
import { definePieceUpgrade } from "../engine/factories";

// TODO: Confirm final Material Symbols icon choices for individual Materials.
export const MATERIALS = [
  definePieceUpgrade({
    id: "steel",
    slot: "material",
    name: "Steel",
    category: "Material · Additive",
    description: "{base:+40 base}.",
    keywords: ["material"],
    tags: ["additive", "base", "material", "steel"],
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-noshime",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onScore(ctx) {
      ctx.addBase(40, "Steel");
    },
  }),
  definePieceUpgrade({
    id: "gold",
    slot: "material",
    name: "Gold",
    category: "Material · Currency",
    description: "{coins:+$1} on score.",
    keywords: ["material"],
    tags: ["coins", "currency", "gold", "material"],
    visual: {
      icon: "i-material-symbols-monetization-on",
      bgClass: "bg-yellow-600/65",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
      shimmer: true,
    },
    onScore(ctx) {
      addCoins(ctx.state, 1, ctx.events, "Gold");
    },
  }),
  definePieceUpgrade({
    id: "glass",
    slot: "material",
    name: "Glass",
    category: "Material · Mult / Hazard",
    description:
      "{mult:×2 mult}. {chance:1/4} chance to {break:break} after scoring.",
    keywords: ["material", "break"],
    tags: ["break", "chance", "glass", "hazard", "material", "mult", "xmult"],
    visual: {
      icon: "i-material-symbols-diamond",
      bgClass: "bg-np-onando/45",
      borderClass: "border-np-mizu border-dashed",
      iconColorClass: "text-np-mizu",
    },
    onScore(ctx) {
      ctx.mulMult(2, "Glass");
    },
  }),
  definePieceUpgrade({
    id: "jade",
    slot: "material",
    name: "Jade",
    category: "Material · Additive",
    description: "{mult:+6 mult}.",
    keywords: ["material"],
    tags: ["additive", "jade", "material", "mult"],
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
    onScore(ctx) {
      ctx.addMult(6, "Jade");
    },
  }),
  definePieceUpgrade({
    id: "amber",
    slot: "material",
    name: "Amber",
    category: "Material · Support",
    description:
      "{important:Cannot finish a line.} {retrigger:Retriggers} its engraving {count:+1} time.",
    keywords: ["material", "retrigger"],
    tags: ["amber", "engraving", "material", "retrigger", "support"],
    cannotCompleteLine: true,
    excludeFromVolatile: true,
    visual: {
      icon: "i-material-symbols-spa",
      bgClass: "bg-np-kohaku/45",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
  }),
  definePieceUpgrade({
    id: "neon",
    slot: "material",
    name: "Neon",
    category: "Material · Wild",
    description: "Counts as any {material:material}.",
    keywords: ["material"],
    tags: ["material", "neon", "wild"],
    isWildMaterial: true,
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-kuwazome",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-nadeshiko",
    },
  }),
  definePieceUpgrade({
    id: "clear_jade",
    slot: "material",
    name: "Clear Jade",
    category: "Volatile Material",
    description: "{mult:+5 mult} ({mult:+0.5} per round).",
    keywords: ["material", "volatile"],
    tags: ["growth", "jade", "material", "mult", "volatile"],
    volatileOnly: true,
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
    onScore(ctx) {
      ctx.addMult(getClearJadeMultValue(ctx.run, ctx.state), "Clear Jade");
    },
  }),
  definePieceUpgrade({
    id: "fiberglass",
    slot: "material",
    name: "Fiberglass",
    category: "Volatile Material",
    description: "{mult:×2 mult}. Cannot break.",
    keywords: ["material", "volatile"],
    tags: ["glass", "material", "mult", "volatile", "xmult"],
    volatileOnly: true,
    cannotShatter: true,
    visual: {
      icon: "i-material-symbols-diamond",
      bgClass: "bg-np-onando/45",
      borderClass: "border-np-mizu border-dashed",
      iconColorClass: "text-np-mizu",
    },
    onScore(ctx) {
      ctx.mulMult(2, "Fiberglass");
    },
  }),
];
