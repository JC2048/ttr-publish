import type { DescriptionTooltipMap } from "../composables/useDescriptionTooltips";
import type {
  CellIndex,
  MaterialId,
  SetId,
  SetPieceShape,
} from "../engine/types";

export interface SetDefinition {
  id: SetId;
  name: string;
  description: string;
  tooltips?: DescriptionTooltipMap;
  pieceShape: SetPieceShape;
  borderStyle: "solid" | "double_thin" | "none" | "clock" | "checker";
  // Core config overrides (applied BEFORE difficulty tier penalties)
  starterBagCount: number;
  basePieceValue: number;
  baseLineMult: number;
  handSize?: number;
  volatileTrayCap?: number;
  trickCap?: number;
  baseDiscardsPerRound?: number;
  playerBaseSpeed?: number;
  startingCoins: number;
  interestEnabled: boolean;
  baseClearReward?: number;
  bossClearBonus?: number;
  fastRoundBaseBonus?: number;
  // Starting loadout
  startingMaterials?: Partial<Record<MaterialId, number>>;
  startingTiles?: Array<{
    cell: CellIndex | "random_corner" | "random_edge";
    tileId: string | "mosaic_pool";
  }>;
  startingCharms?: string[];
  startingVolatiles?: number;
  excludedCharmIds?: string[];
}

export const SET_ORDER: readonly SetId[] = [
  "standard",
  "gilded",
  "artisan",
  "clockwork",
  "mosaic",
  "alchemist",
] as const;

export const MOSAIC_TILE_POOL: readonly string[] = [
  "forge_tile",
  "alloy_tile",
  "mint_tile",
  "tempo_tile",
  "kiln_tile",
  "roulette_tile",
] as const;

export const SETS: Readonly<Record<SetId, SetDefinition>> = {
  standard: {
    id: "standard",
    name: "Standard Set",
    description: "Balanced starter kit.",
    pieceShape: "circle",
    borderStyle: "solid",
    starterBagCount: 16,
    basePieceValue: 20,
    baseLineMult: 0,
    baseDiscardsPerRound: 3,
    startingCoins: 5,
    interestEnabled: true,
    startingMaterials: { steel: 4 },
  },
  gilded: {
    id: "gilded",
    name: "Gilded Set",
    description:
      "Start with extra gold and {gold:Gold} pieces. Interest is disabled.",
    tooltips: {
      gold: { upgrade: "gold" },
      Interest: {
        title: "Interest",
        category: "Economy",
        colorClass: "text-amber-400",
        description:
          "At round clear, earn {coins:+$1} for every {coins:$5} held (up to {coins:$5}).",
      },
    },
    pieceShape: "octagon",
    borderStyle: "solid",
    starterBagCount: 16,
    basePieceValue: 20,
    baseLineMult: 0,
    baseDiscardsPerRound: 3,
    startingCoins: 15,
    interestEnabled: false,
    startingMaterials: { gold: 4 },
    excludedCharmIds: ["brokers_abacus"],
  },
  artisan: {
    id: "artisan",
    name: "Artisan Set",
    description:
      "Start with {obsidian:Obsidian} pieces and larger hand size. Start with a Kiln Tile and less {discard:discard}.",
    tooltips: {
      obsidian: { upgrade: "obsidian" },
      "Kiln Tile": { tile: "kiln_tile", colorClass: "text-np-nadeshiko" },
    },
    pieceShape: "rounded_square",
    borderStyle: "double_thin",
    starterBagCount: 20,
    basePieceValue: 20,
    baseLineMult: 0,
    handSize: 5,
    baseDiscardsPerRound: 2,
    startingCoins: 5,
    interestEnabled: true,
    startingMaterials: { obsidian: 6 },
    startingTiles: [{ cell: 4, tileId: "kiln_tile" }],
  },
  clockwork: {
    id: "clockwork",
    name: "Clockwork Set",
    description:
      "Higher base speed. Start with a Jetstream Dial. Pieces have lower {base:base} per piece.",
    tooltips: {
      "Jetstream Dial": { charm: "jetstream_dial", colorClass: "text-np-mizu" },
    },
    pieceShape: "clockface",
    borderStyle: "clock",
    starterBagCount: 16,
    basePieceValue: 15,
    baseLineMult: 0,
    playerBaseSpeed: 130,
    baseDiscardsPerRound: 2,
    startingCoins: 5,
    interestEnabled: true,
    startingCharms: ["jetstream_dial"],
  },
  mosaic: {
    id: "mosaic",
    name: "Mosaic Set",
    description:
      "Start with more pieces and 3 starting {tile:tiles} randomly placed. Guaranteed to contain a Quarry Tile.",
    tooltips: {
      "Quarry Tile": { tile: "quarry_tile", colorClass: "text-np-byakuroku" },
    },
    pieceShape: "checker_square",
    borderStyle: "checker",
    starterBagCount: 24,
    basePieceValue: 20,
    baseLineMult: 0,
    baseDiscardsPerRound: 3,
    startingCoins: 5,
    interestEnabled: true,
    startingMaterials: { steel: 6 },
    startingTiles: [
      { cell: 4, tileId: "quarry_tile" },
      { cell: "random_corner", tileId: "mosaic_pool" },
      { cell: "random_edge", tileId: "mosaic_pool" },
    ],
  },
  alchemist: {
    id: "alchemist",
    name: "Alchemist Set",
    description:
      "Increased {volatile:volatile} tray size and decreased {trick:trick} hand & {discard:discard}. Start with Alchemical Vat and 1 {volatile:Volatile} piece.",
    tooltips: {
      "Alchemical Vat": {
        charm: "volatile_foundry",
        colorClass: "text-np-usugaki",
      },
      Volatile: {
        keyword: "volatile",
        description:
          "Single-use piece from the Volatile Tray. Permanently destroyed when cleared or {wipe:Wiped}.",
      },
    },
    pieceShape: "reuleaux_triangle",
    borderStyle: "solid",
    starterBagCount: 10,
    basePieceValue: 20,
    baseLineMult: 0,
    volatileTrayCap: 4,
    trickCap: 1,
    baseDiscardsPerRound: 2,
    startingCoins: 5,
    interestEnabled: true,
    startingCharms: ["volatile_foundry"],
    startingVolatiles: 1,
  },
} as const;

export function getSetDef(setId: SetId | string | undefined): SetDefinition {
  if (setId && setId in SETS) {
    return SETS[setId as SetId];
  }
  return SETS.standard;
}
