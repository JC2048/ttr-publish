import { addCoins, isCharmActive } from "../engine/effects";
import { definePieceUpgrade, getCharmDef } from "../engine/factories";

// TODO: Confirm final Material Symbols icon choices for individual Materials.
export const MATERIALS = [
  definePieceUpgrade({
    id: "steel",
    slot: "material",
    name: "Steel",
    category: "Material · Additive",
    description: "{base:+25 Base} when scored.",
    visual: {
      icon: "i-material-symbols-shield",
      bgClass: "bg-np-noshime/55",
      borderClass: "border-np-masuhana",
      iconColorClass: "text-np-sora",
    },
    onScore(ctx) {
      ctx.addBase(25, "Steel");
    },
  }),
  definePieceUpgrade({
    id: "gold",
    slot: "material",
    name: "Gold",
    category: "Material · Currency",
    description:
      "{coins:+3 Coins} when scored ({coins:+1 Coin} if cleared by Wipe).",
    visual: {
      icon: "i-material-symbols-monetization-on",
      bgClass: "bg-np-kyara/55",
      borderClass: "border-np-yamabuki",
      iconColorClass: "text-np-yamabuki",
    },
    onScore(ctx) {
      addCoins(ctx.state, 3, ctx.events, "Gold");
    },
  }),
  definePieceUpgrade({
    id: "glass",
    slot: "material",
    name: "Glass",
    category: "Material · Mult / Hazard",
    description:
      "{mult:×2 Mult} on score. {chance:1 / 3} chance to shatter permanently after scoring.",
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
    category: "Material · Growth",
    description:
      "Permanently gains {mult:+0.5 Mult} every time this piece scores.",
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose/65",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
    onScore(ctx) {
      if (!ctx.state.fatigueActive) {
        let growthMult = 1;
        for (const c of ctx.state.charms) {
          if (!isCharmActive(ctx.state, c.uid)) continue;
          const gm = getCharmDef(c.defId)?.jadeGrowthMult;
          if (gm && gm > growthMult) growthMult = gm;
        }
        const gain = Number((0.5 * growthMult).toFixed(2));
        ctx.piece.jadeMult = Number(((ctx.piece.jadeMult ?? 0) + gain).toFixed(2));
        ctx.events.push({
          type: "TRIGGER_BADGE",
          source: "Jade",
          label: `Grew +${gain} Mult`,
          cell: ctx.cell,
          value: gain,
          tone: "mult",
        });
      }
    },
  }),
  definePieceUpgrade({
    id: "obsidian",
    slot: "material",
    name: "Obsidian",
    category: "Material · Survival",
    description:
      "Survives {count:1} line clear or Board Wipe (hourglass resets when redrawn).",
    survivesFirstClearOrWipe: true,
    visual: {
      icon: "i-material-symbols-security",
      bgClass: "bg-np-tetsukon/80",
      borderClass: "border-np-fuji",
      iconColorClass: "text-np-fuji",
    },
  }),
  definePieceUpgrade({
    id: "amber",
    slot: "material",
    name: "Amber",
    category: "Material · Support",
    description:
      "Cannot trigger a line score when placed. A {count:3}-Amber line stays dormant. Excluded from Volatiles.",
    cannotCompleteLine: true,
    excludeFromVolatile: true,
    visual: {
      icon: "i-material-symbols-spa",
      bgClass: "bg-np-kyara/70",
      borderClass: "border-np-kohaku",
      iconColorClass: "text-np-usugaki",
    },
  }),
  definePieceUpgrade({
    id: "copper",
    slot: "material",
    name: "Copper",
    category: "Material · Spatial",
    description:
      "When scored, triggers all the Tile beneath every connected Copper piece (cannot be retriggered).",
    triggersConnectedCopperTiles: true,
    visual: {
      icon: "i-material-symbols-cable",
      bgClass: "bg-np-kyara/60",
      borderClass: "border-np-usugaki",
      iconColorClass: "text-np-rokusyoh",
    },
  }),
  definePieceUpgrade({
    id: "neon",
    slot: "material",
    name: "Neon",
    category: "Material · Wild",
    description:
      "{mult:+2 Mult}; counts as any Material for Beacon and Charm conditions.",
    isWildMaterial: true,
    visual: {
      icon: "i-material-symbols-bolt",
      bgClass: "bg-np-kuwazome/55",
      borderClass: "border-np-nadeshiko",
      iconColorClass: "text-np-nadeshiko",
    },
    onScore(ctx) {
      ctx.addMult(2, "Neon");
    },
  }),
  definePieceUpgrade({
    id: "clear_jade",
    slot: "material",
    name: "Clear Jade",
    category: "Volatile Material",
    description: "Fixed {mult:+5 Mult} when scored.",
    volatileOnly: true,
    visual: {
      icon: "i-material-symbols-hexagon",
      bgClass: "bg-np-chitose/65",
      borderClass: "border-np-wakatake",
      iconColorClass: "text-np-byakuroku",
    },
    onScore(ctx) {
      let bonus = 0;
      for (const c of ctx.state.charms) {
        if (!isCharmActive(ctx.state, c.uid)) continue;
        const bm = getCharmDef(c.defId)?.clearJadeBonusMult;
        if (bm) bonus += bm;
      }
      ctx.addMult(5 + bonus, "Clear Jade");
    },
  }),
  definePieceUpgrade({
    id: "fiberglass",
    slot: "material",
    name: "Fiberglass",
    category: "Volatile Material",
    description: "Fixed {mult:×2 Mult} on score (cannot shatter).",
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
