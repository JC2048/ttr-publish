export type AchievementCategory = "unlock_charm" | "unlock_beacon" | "prestige";

export type AchievementStatKey =
  | "glassShattered"
  | "volatilesAndTricksSold"
  | "coinsSpentInShops"
  | "forksTriggered"
  | "radiantBeaconTriggers"
  | "vanguardBeaconTriggers"
  | "friendlyRollsFailed"
  | "piecesDiscarded";

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  /** Configurable text shown on hover when a Prestige achievement is still locked. */
  hiddenDescription?: string;
  icon: string;
  category: AchievementCategory;
  unlocksCharmId?: string;
  unlocksBeaconId?: string;
  statKey?: AchievementStatKey;
  target?: number;
}

export const DEFAULT_HIDDEN_PRESTIGE_DESCRIPTION =
  "Complete a hidden Prestige challenge to reveal.";

export const ACHIEVEMENT_STAT_KEYS: readonly AchievementStatKey[] = [
  "glassShattered",
  "volatilesAndTricksSold",
  "coinsSpentInShops",
  "forksTriggered",
  "radiantBeaconTriggers",
  "vanguardBeaconTriggers",
  "friendlyRollsFailed",
  "piecesDiscarded",
] as const;

export const MYTHIC_PRESTIGE_REQUIREMENT = 8;

/**
 * 72 total achievements (48 unlocks + 24 Prestige):
 * - 18 Rare Charm Unlocks
 * - 16 Common Charm Unlocks
 * - 7 Uncommon Charm Unlocks
 * - 7 Beacon Unlocks
 * - 24 Prestige Achievements
 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // --- Rare Charm Unlocks (18) ---
  {
    id: "first_blood",
    name: "First Blood",
    description: "Win a run on any Set and Difficulty.",
    icon: "i-material-symbols-emoji-events",
    category: "unlock_charm",
    unlocksCharmId: "blueprint_prism",
  },
  {
    id: "straight_and_narrow",
    name: "Straight and Narrow",
    description: "Win a run with 0 Forks.",
    icon: "i-material-symbols-straight",
    category: "unlock_charm",
    unlocksCharmId: "solar_dial",
  },
  // LEGACY: surgical_strike
  // {
  //   id: "surgical_strike",
  //   name: "Surgical Strike",
  //   description: "Win a run with fewer than 50 lines scored.",
  //   icon: "i-material-symbols-gps-fixed",
  //   category: "unlock_charm",
  //   unlocksCharmId: "brass_metronome",
  // },
  // LEGACY: chain_reaction
  // {
  //   id: "chain_reaction",
  //   name: "Chain Reaction",
  //   description: "Trigger 8+ retriggers in a single scoring session.",
  //   icon: "i-material-symbols-repeat",
  //   category: "unlock_charm",
  //   unlocksCharmId: "echo_chamber",
  // },
  {
    id: "golden_vault",
    name: "Golden Vault",
    description: "Hold $500 at once.",
    icon: "i-material-symbols-account-balance",
    category: "unlock_charm",
    unlocksCharmId: "gilded_boot",
  },
  // LEGACY: beacon_keeper
  // {
  //   id: "beacon_keeper",
  //   name: "Beacon Keeper",
  //   description: "Upgrade any Beacon to Max Level.",
  //   icon: "i-material-symbols-upgrade",
  //   category: "unlock_charm",
  //   unlocksCharmId: "signal_registry",
  // },
  {
    id: "coup_de_grace",
    name: "Coup de Grâce",
    description: "Defeat the Round 24 Final Boss in 1 scoring session.",
    icon: "i-material-symbols-swords",
    category: "unlock_charm",
    unlocksCharmId: "trident_crest",
  },
  {
    id: "light_packing",
    name: "Light Packing",
    description: "Win a Boss fight with an empty Volatile Tray.",
    icon: "i-material-symbols-backpack",
    category: "unlock_charm",
    unlocksCharmId: "empty_holster",
  },
  // LEGACY: obsidian_wall
  // {
  //   id: "obsidian_wall",
  //   name: "Obsidian Wall",
  //   description:
  //     "Have Obsidian pieces survive 5+ clears or Wipes in a single combat.",
  //   icon: "i-material-symbols-security",
  //   category: "unlock_charm",
  //   unlocksCharmId: "obsidian_fang",
  // },
  {
    id: "focal_convergence",
    name: "Focal Convergence",
    description:
      "Trigger 2+ Beacons of the same type in one score, 3+ times in a single round.",
    icon: "i-material-symbols-filter-center-focus",
    category: "unlock_charm",
    unlocksCharmId: "catalyst_core",
  },
  {
    id: "scorched_earth",
    name: "Scorched Earth",
    description: "Deal the killing blow to an enemy with a Board Wipe.",
    icon: "i-material-symbols-local-fire-department",
    category: "unlock_charm",
    unlocksCharmId: "phoenix_ash",
  },
  {
    id: "heavy_pouch",
    name: "Heavy Pouch",
    description: "Have 20+ pieces in your Permanent Bag.",
    icon: "i-material-symbols-inventory-2",
    category: "unlock_charm",
    unlocksCharmId: "scrap_compactor",
  },
  {
    id: "starburst",
    name: "Starburst",
    description: "Trigger a Fork of 4+ lines in one placement.",
    icon: "i-material-symbols-flare",
    category: "unlock_charm",
    unlocksCharmId: "bent_prism",
  },
  {
    id: "turncoat",
    name: "Turncoat",
    description: "Destroy 10+ Enemy pieces in a single run.",
    icon: "i-material-symbols-crisis-alert",
    category: "unlock_charm",
    unlocksCharmId: "double_agent",
  },
  {
    id: "seeing_double",
    name: "Seeing Double",
    description: "Hold 5+ pieces with the same Material & Engraving in Bag.",
    icon: "i-material-symbols-flip",
    category: "unlock_charm",
    unlocksCharmId: "corner_mirror",
  },
  {
    id: "trail_of_fire",
    name: "Trail of Fire",
    description:
      "Score a line of 3 blazing pieces while holding 3 blazing pieces in hand.",
    icon: "i-material-symbols-local-fire-department",
    category: "unlock_charm",
    unlocksCharmId: "wildfire",
  },
  // LEGACY: ivory_dice
  // {
  //   id: "ivory_dice",
  //   name: "Ivory Dice",
  //   description:
  //     "Have both effects of a fated piece succeed on the same trigger.",
  //   icon: "i-material-symbols-casino",
  //   category: "unlock_charm",
  //   unlocksCharmId: "gamblers_ledger",
  // },
  {
    id: "architectural_drafting",
    name: "Architectural Drafting",
    description: "Upgrade any formation to Lv 10 or higher.",
    icon: "i-material-symbols-architecture",
    category: "unlock_charm",
    unlocksCharmId: "treasure_trove",
  },

  // --- Common Charm Unlocks (16) ---
  // LEGACY: full_metal_line
  // {
  //   id: "full_metal_line",
  //   name: "Full Metal Alchemist",
  //   description: "Score a line made of 3 Steel pieces (Neon counts).",
  //   icon: "i-material-symbols-hardware",
  //   category: "unlock_charm",
  //   unlocksCharmId: "iron_ingot",
  // },
  {
    id: "shattered_dreams",
    name: "Shattered Dreams",
    description: "Have 5+ Glass pieces shatter.",
    icon: "i-material-symbols-broken-image",
    category: "unlock_charm",
    unlocksCharmId: "quicksilver_vial",
    statKey: "glassShattered",
    target: 5,
  },
  // LEGACY: heirloom
  // {
  //   id: "heirloom",
  //   name: "Heirloom",
  //   description: "Grow a single Jade piece to +5.0 Mult or higher.",
  //   icon: "i-material-symbols-diamond",
  //   category: "unlock_charm",
  //   unlocksCharmId: "jade_seal",
  // },
  {
    id: "encased_in_time",
    name: "Encased in Time",
    description: "Score a line containing 2 Engraved Amber pieces.",
    icon: "i-material-symbols-hourglass-top",
    category: "unlock_charm",
    unlocksCharmId: "amber_matrix",
  },
  // LEGACY: flash_in_the_pan
  // {
  //   id: "flash_in_the_pan",
  //   name: "Flash in the Pan",
  //   description: "Score a line made of 3 Volatiles.",
  //   icon: "i-material-symbols-whatshot",
  //   category: "unlock_charm",
  //   unlocksCharmId: "smugglers_pocket",
  // },
  // LEGACY: upcycler
  // {
  //   id: "upcycler",
  //   name: "Upcycler",
  //   description: "Sell 10+ Volatiles or Tricks.",
  //   icon: "i-material-symbols-recycling",
  //   category: "unlock_charm",
  //   unlocksCharmId: "pawn_ticket",
  //   statKey: "volatilesAndTricksSold",
  //   target: 10,
  // },
  // LEGACY: big_spender
  // {
  //   id: "big_spender",
  //   name: "Big Spender",
  //   description: "Spend $100+ in Shops.",
  //   icon: "i-material-symbols-shopping-bag",
  //   category: "unlock_charm",
  //   unlocksCharmId: "merchants_receipt",
  //   statKey: "coinsSpentInShops",
  //   target: 100,
  // },
  {
    id: "cash_flow",
    name: "Cash Flow",
    description: "Earn $30+ in a single round (combat + clear rewards).",
    icon: "i-material-symbols-savings",
    category: "unlock_charm",
    unlocksCharmId: "brass_piggybank",
  },
  {
    id: "live_wire",
    name: "Live Wire",
    description: "Reach 150+ Player Speed.",
    icon: "i-material-symbols-speed",
    category: "unlock_charm",
    unlocksCharmId: "tachometer_dial",
  },
  {
    id: "back_to_basics",
    name: "Back to Basics",
    description:
      "Defeat a Boss while scoring with only pieces with neither material nor engraving.",
    icon: "i-material-symbols-close",
    category: "unlock_charm",
    unlocksCharmId: "plain_canvas",
  },
  {
    id: "clean_floor",
    name: "Clean Floor",
    description: "Defeat a Major Boss with 0 Tiles installed.",
    icon: "i-material-symbols-grid-off",
    category: "unlock_charm",
    unlocksCharmId: "minimalist_box",
  },
  {
    id: "master_scribe",
    name: "Master Scribe",
    description: "Hold 4+ unique Engravings in your Permanent Bag.",
    icon: "i-material-symbols-edit-note",
    category: "unlock_charm",
    unlocksCharmId: "scribes_nib",
  },
  // LEGACY: blank_slate
  // {
  //   id: "blank_slate",
  //   name: "Blank Slate",
  //   description:
  //     "Apply 8+ Engravings via Chisel Packs or Great Magician in a single run.",
  //   icon: "i-material-symbols-draw",
  //   category: "unlock_charm",
  //   unlocksCharmId: "etchers_loupe",
  // },
  {
    id: "double_imprint",
    name: "Double Imprint",
    description: "Trigger 4+ Engraving effects in a single scored line.",
    icon: "i-material-symbols-auto-awesome",
    category: "unlock_charm",
    unlocksCharmId: "collectors_tray",
  },
  {
    id: "crossroads",
    name: "Crossroads",
    description: "Trigger 10+ Forks (or 3+ in a single combat).",
    icon: "i-material-symbols-call-split",
    category: "unlock_charm",
    unlocksCharmId: "split_coin",
    statKey: "forksTriggered",
    target: 10,
  },
  // LEGACY: blinding_light
  // {
  //   id: "blinding_light",
  //   name: "Blinding Light",
  //   description: "Trigger a Lv 3+ Radiant Beacon 3+ times in 1 session.",
  //   icon: "i-material-symbols-brightness-7",
  //   category: "unlock_charm",
  //   unlocksCharmId: "ruby_brooch",
  // },

  // --- Uncommon Charm Unlocks (7) ---
  {
    id: "four_leaf_clover",
    name: "Four-Leaf Clover",
    description: "Pass 15 friendly chance rolls in a single run.",
    icon: "i-material-symbols-casino",
    category: "unlock_charm",
    unlocksCharmId: "loaded_die",
  },
  {
    id: "around_the_world",
    name: "Around the World",
    description: "Score all 8 standard lines at least once in a single run.",
    icon: "i-material-symbols-public",
    category: "unlock_charm",
    unlocksCharmId: "torus_lens",
  },
  // LEGACY: fresh_draw
  // {
  //   id: "fresh_draw",
  //   name: "Fresh Draw",
  //   description: "Use Discard All 3+ times in a single combat.",
  //   icon: "i-material-symbols-refresh",
  //   category: "unlock_charm",
  //   unlocksCharmId: "tally_chalk",
  // },
  {
    id: "ace_up_your_sleeve",
    name: "Ace Up Your Sleeve",
    description: "Score a line while holding 3+ upgraded pieces in Hand.",
    icon: "i-material-symbols-playing-cards",
    category: "unlock_charm",
    unlocksCharmId: "reserve_weight",
  },
  // LEGACY: well_traveled
  // {
  //   id: "well_traveled",
  //   name: "Well-Traveled",
  //   description: "Grow a single Wandering piece to +20 Base.",
  //   icon: "i-material-symbols-explore",
  //   category: "unlock_charm",
  //   unlocksCharmId: "drafting_compass",
  // },
  {
    id: "trim_the_fat",
    name: "Trim the Fat",
    description: "Permanently destroy or Vanish 5+ pieces in a single run.",
    icon: "i-material-symbols-content-cut",
    category: "unlock_charm",
    unlocksCharmId: "abyssal_kiln",
  },
  // LEGACY: steady_shield
  // {
  //   id: "steady_shield",
  //   name: "Steady Shield",
  //   description: "End a combat at max shield without taking any HP damage.",
  //   icon: "i-material-symbols-shield",
  //   category: "unlock_charm",
  //   unlocksCharmId: "bastion_anchor",
  // },

  // --- Beacon Unlocks (7) ---
  {
    id: "lucky_streak",
    name: "Lucky Streak",
    description: "Pass 5 friendly chance rolls in a single combat.",
    icon: "i-material-symbols-star",
    category: "unlock_beacon",
    unlocksBeaconId: "guiding_star",
  },
  {
    id: "spectrum",
    name: "Spectrum",
    description:
      "Score a line where Neon completes 3-same or 3-different Materials.",
    icon: "i-material-symbols-palette",
    category: "unlock_beacon",
    unlocksBeaconId: "prism_beam",
  },
  {
    id: "matched_set",
    name: "Matched Set",
    description:
      "Score a line where every piece in Hand shares the finishing piece's Material.",
    icon: "i-material-symbols-nightlight",
    category: "unlock_beacon",
    unlocksBeaconId: "vesper_beacon",
  },
  {
    id: "midas_touch",
    name: "Midas Touch",
    description: "Earn $5+ from Gold pieces in a single combat.",
    icon: "i-material-symbols-paid",
    category: "unlock_beacon",
    unlocksBeaconId: "toll_lantern",
  },
  {
    id: "full_ensemble",
    name: "Full Ensemble",
    description:
      "Score a line where all 3 pieces have both a Material and an Engraving.",
    icon: "i-material-symbols-layers",
    category: "unlock_beacon",
    unlocksBeaconId: "ember_sconce",
  },
  {
    id: "mach_grid",
    name: "Mach Grid",
    description: "Reach 200+ effective player speed.",
    icon: "i-material-symbols-rocket-launch",
    category: "unlock_beacon",
    unlocksBeaconId: "chrono_lighthouse",
  },
  {
    id: "frozen_in_time",
    name: "Frozen in Time",
    description: "Stack 100%+ stagger on an enemy at once.",
    icon: "i-material-symbols-ac-unit",
    category: "unlock_beacon",
    unlocksBeaconId: "snare_flare",
  },

  // --- Prestige Achievements (24) ---
  {
    id: "constellation",
    name: "Constellation",
    description: "Have all 8 Beacons at max level simultaneously.",
    hiddenDescription: "Illuminate every line.",
    icon: "i-material-symbols-auto-awesome",
    category: "prestige",
  },
  {
    id: "pacifist_grid",
    name: "Pacifist Grid",
    description: "Defeat a Boss with 0 scoring sessions.",
    hiddenDescription: "You don't want to deal damage. Do you?",
    icon: "i-material-symbols-spa",
    category: "prestige",
  },
  {
    id: "fossilized",
    name: "Fossilized",
    description: "Have 9 Amber pieces on the board at once.",
    hiddenDescription: "Preserve your grid in resin.",
    icon: "i-material-symbols-hexagon",
    category: "prestige",
  },
  {
    id: "gold_standard",
    name: "Gold Standard",
    description:
      "Score a Gold piece on a Mint Tile while triggering a Fortune Beacon.",
    hiddenDescription:
      "Align gilded metal, minted ground, and a fortunate beam.",
    icon: "i-material-symbols-monetization-on",
    category: "prestige",
  },
  {
    id: "assembly_line",
    name: "This is not Factorio",
    description:
      "Slide a piece from one Conveyor Tile directly onto another Conveyor Tile.",
    hiddenDescription: "Keep the machinery moving from belt to belt.",
    icon: "i-material-symbols-east",
    category: "prestige",
  },
  {
    id: "nine_figures",
    name: "Nine Figures",
    description: "Deal 100,000,000+ (1e8) damage in a single scoring session.",
    hiddenDescription: "Numbers go up.",
    icon: "i-material-symbols-local-fire-department",
    category: "prestige",
  },
  {
    id: "beyond_the_scale",
    name: "Beyond the Scale",
    description:
      "Deal 1,000,000,000+ (1e9) damage in a single scoring session.",
    hiddenDescription: "Numbers go up?",
    icon: "i-material-symbols-all-inclusive",
    category: "prestige",
  },
  {
    id: "on_the_brink",
    name: "On the Brink",
    description: "Win the Round 24 Boss fight with exactly 1 HP remaining.",
    hiddenDescription: "Life on a string.",
    icon: "i-material-symbols-favorite",
    category: "prestige",
  },
  {
    id: "chain_ignition",
    name: "Chain Ignition",
    description: "Play 3+ Volatile pieces in a single turn.",
    hiddenDescription: "Do you need pieces from your hand?",
    icon: "i-material-symbols-fireplace",
    category: "prestige",
  },
  {
    id: "trickster",
    name: "Trickster",
    description: "Play 5+ Tricks in a single turn.",
    hiddenDescription: "Become a great magician.",
    icon: "i-material-symbols-style",
    category: "prestige",
  },
  {
    id: "going_out_in_style",
    name: "Going Out in Style",
    description: "Let the Paper Lantern burn out.",
    hiddenDescription: "Let a fragile flame spend its last light.",
    icon: "i-material-symbols-lightbulb",
    category: "prestige",
  },
  {
    id: "self_destruct",
    name: "Self-Destruct",
    description:
      "Defeat an enemy during the AI's own turn (e.g. an AI-triggered Board Wipe).",
    hiddenDescription: "Let the enemy bring about its own defeat.",
    icon: "i-material-symbols-dangerous",
    category: "prestige",
  },
  {
    id: "untouchable",
    name: "Untouchable",
    description: "Win a run taking 0 damage.",
    hiddenDescription: "Claim victory without ever suffering a scratch.",
    icon: "i-material-symbols-verified-user",
    category: "prestige",
  },
  {
    id: "no_wipes_allowed",
    name: "No Wipes Allowed",
    description: "Win a run with 0 Board Wipes.",
    hiddenDescription: "As the name says, no wipes allowed.",
    icon: "i-material-symbols-block",
    category: "prestige",
  },
  {
    id: "minimalist",
    name: "Minimalist",
    description: "Win a run with 3 or fewer Charms equipped at all times.",
    hiddenDescription: "Do you know you have 5 slots for them?",
    icon: "i-material-symbols-filter-3",
    category: "prestige",
  },
  {
    id: "speedrunner",
    name: "Speedrunner",
    description: "Win a run in 60 or fewer total turns.",
    hiddenDescription: "Record time!",
    icon: "i-material-symbols-timer",
    category: "prestige",
  },
  {
    id: "reroll_addict",
    name: "Reroll Addict",
    description: "Reroll the Shop 10+ times in a single Shop visit.",
    hiddenDescription:
      "Refuse to settle until the merchant has turned over the whole stock.",
    icon: "i-material-symbols-autorenew",
    category: "prestige",
  },
  {
    id: "zero_sum_game",
    name: "Zero-Sum Game",
    description: "Leave a Shop with $0 after spending $20+ in that visit.",
    hiddenDescription: "Spend generously and walk out with empty pockets.",
    icon: "i-material-symbols-balance",
    category: "prestige",
  },
  {
    id: "set_collector",
    name: "Set Collector",
    description: "Win a run with all 5 Sets (any Difficulty).",
    hiddenDescription: "Master all the Tic-tac-toe sets.",
    icon: "i-material-symbols-workspaces",
    category: "prestige",
  },
  {
    id: "endless_horizon",
    name: "Endless Horizon",
    description: "Reach Round 36 in Endless Mode.",
    hiddenDescription: "Venture far enough to encounter unimaginable enemies.",
    icon: "i-material-symbols-landscape",
    category: "prestige",
  },
  {
    id: "deep_endless",
    name: "Deep Endless",
    description: "Reach Round 48 in Endless Mode.",
    hiddenDescription: "Venture far enough to encounter numeric walls.",
    icon: "i-material-symbols-public",
    category: "prestige",
  },
  {
    id: "ascendant",
    name: "Ascendant",
    description: "Win a run on Difficulty Lv 12.",
    hiddenDescription: "Conquer the highest difficulty tier.",
    icon: "i-material-symbols-military-tech",
    category: "prestige",
  },
  {
    id: "grand_master",
    name: "Grand Master",
    description: "Win a run on Difficulty Lv 12 with all 5 Sets.",
    hiddenDescription:
      "Become the Grandmaster of Tic-tac-toe in all its forms.",
    icon: "i-material-symbols-workspace-premium",
    category: "prestige",
  },
  {
    id: "legacy_of_the_six",
    name: "Legacy of \u2588\u2588\u2588\u2588\u2588\u2588\u2588",
    description: "Have a combined formation level of 46 or higher.",
    hiddenDescription: "Make it a full house.",
    icon: "i-material-symbols-auto-awesome",
    category: "prestige",
  },
] as const;

const achievementById = new Map<string, AchievementDef>();
const unlockByCharmId = new Map<string, AchievementDef>();
const unlockByBeaconId = new Map<string, AchievementDef>();

for (const def of ACHIEVEMENTS) {
  achievementById.set(def.id, def);
  if (def.unlocksCharmId) unlockByCharmId.set(def.unlocksCharmId, def);
  if (def.unlocksBeaconId) unlockByBeaconId.set(def.unlocksBeaconId, def);
}

export function getAchievementDef(id: string): AchievementDef | undefined {
  return achievementById.get(id);
}

export function getUnlockAchievementForCharm(
  charmId: string,
): AchievementDef | undefined {
  return unlockByCharmId.get(charmId);
}

export function getUnlockAchievementForBeacon(
  beaconId: string,
): AchievementDef | undefined {
  return unlockByBeaconId.get(beaconId);
}
