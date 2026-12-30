import {
  FORMATIONS,
  ensureRunFormations,
  getEffectiveFormationsForLine,
  getMostPlayedFormations,
  getUnlockedFormations,
  triggerDraftingMastery,
  upgradeFormation,
} from "../data/formations";
import { getSetDef } from "../data/sets";
import { getEffectiveConfig, type GameConfig } from "./config";
import { getDevCheats, getUnlockStatus } from "./devCheats";
import {
  addBeaconUpgradeStep,
  applyEngravingToPiece,
  applyMaterialToPiece,
  areBeaconTagsMergeCompatible,
  buildTileRuntimeForCell,
  canDestroyCharm,
  canSellCharm,
  canSellOrMoveBeacon,
  createPieceInstance,
  createUid,
  createVolatilePiece,
  getBeaconLevel,
  getBeaconMaxEffectLevel,
  getBeaconMaxUpgradeLevel,
  getSellValueForBeacon,
  getSellValueForCharm,
  getSellValueForTrick,
  getSellValueForVolatile,
  getVolatileTrayCap,
  isBeaconMaxed,
  isCharmActive,
  isItemPurifiable,
  resolveMergedBeaconTag,
} from "./effects";
import {
  beaconRegistry,
  charmRegistry,
  getBeaconDef,
  getCharmDef,
  getPieceUpgrade,
  getTileDef,
  getTrickDef,
  pieceUpgradeRegistry,
  tileRegistry,
  trickRegistry,
} from "./factories";
import { nextFloat, nextInt, pickRandom, shuffleInPlace } from "./rng";
import {
  LINE_ORDER,
  type BeaconTag,
  type CellIndex,
  type CharmTag,
  type EngravingId,
  type FormationId,
  type ForgeSectionKind,
  type ForgeSlotState,
  type ForgeUsePayload,
  type GameEvent,
  type GreatMagicianSpellId,
  type LineId,
  type MaterialId,
  type PackKind,
  type PackOption,
  type PieceInstance,
  type Rarity,
  type RunState,
  type ShopItemOffer,
  type ShopPackOffer,
  type ShopState,
  type TrickTargetPayload,
  type VolatileId,
} from "./types";

/**
 * V5 Rule 6A: Single-roll mutually exclusive difficulty tag distribution (25% per active tag).
 */
export function rollCharmTag(
  run: RunState,
  config: GameConfig,
): CharmTag | undefined {
  const everlastingEnabled =
    config.everlastingEnabled && !getDevCheats().disableEverlasting;
  if (!everlastingEnabled && !config.rentalEnabled) return undefined;
  const r = nextFloat(run.rngState);
  if (everlastingEnabled && config.rentalEnabled) {
    if (r < 0.25) return "everlasting";
    if (r < 0.5) return "rental";
    return undefined;
  }
  if (everlastingEnabled && r < 0.25) return "everlasting";
  if (config.rentalEnabled && r < 0.25) return "rental";
  return undefined;
}

export function rollBeaconTag(
  run: RunState,
  config: GameConfig,
): BeaconTag | undefined {
  if (!config.anchoringEnabled && !config.fragileEnabled) return undefined;
  const r = nextFloat(run.rngState);
  if (config.anchoringEnabled && config.fragileEnabled) {
    if (r < 0.25) return "anchoring";
    if (r < 0.5) return "fragile";
    return undefined;
  }
  if (config.anchoringEnabled && r < 0.25) return "anchoring";
  if (config.fragileEnabled && r < 0.25) return "fragile";
  return undefined;
}

export interface ItemRarityWeights {
  common: number;
  uncommon: number;
  rare: number;
}

export function getEffectiveRarityWeights(
  run: RunState,
  opts?: { isRareCharmPack?: boolean; kind?: "charm" | "beacon" | "trick" },
): ItemRarityWeights {
  const shop = getEffectiveConfig(run.difficultyTier, run.setId).shop;
  const hasRabbitsFoot = run.charms.some(
    (c) => c.defId === "rabbits_foot" && !c.locked,
  );
  if (opts?.kind === "beacon") {
    return shop.beaconItemRarityWeights;
  }
  if (opts?.kind === "trick") {
    return hasRabbitsFoot
      ? shop.trickRabbitsFootItemRarityWeights
      : shop.trickItemRarityWeights;
  }
  if (opts?.isRareCharmPack) {
    return hasRabbitsFoot
      ? shop.rareCharmPackRabbitsFootWeights
      : shop.rareCharmPackItemRarityWeights;
  }
  return hasRabbitsFoot
    ? shop.rabbitsFootItemRarityWeights
    : shop.itemRarityWeights;
}

export function pickWeightedByItemRarity<
  T extends { id: string; rarity: Rarity },
>(
  run: RunState,
  pool: readonly T[],
  weights: ItemRarityWeights,
  extraItemWeightFn?: (item: T) => number,
): T | null {
  const eligible = pool.filter(
    (item) => item.rarity !== "mythic" && item.rarity !== "cursed",
  );
  if (eligible.length === 0) return null;
  let total = 0;
  const itemWeights = eligible.map((item) => {
    const baseW =
      item.rarity === "common"
        ? weights.common
        : item.rarity === "uncommon"
          ? weights.uncommon
          : weights.rare;
    const w = Math.max(0, baseW * (extraItemWeightFn?.(item) ?? 1));
    total += w;
    return w;
  });
  if (total <= 0) return pickRandom(eligible, run.rngState);
  let r = nextFloat(run.rngState) * total;
  for (let i = 0; i < eligible.length; i++) {
    const w = itemWeights[i]!;
    if (r < w) return eligible[i]!;
    r -= w;
  }
  return eligible[eligible.length - 1] ?? null;
}

function hasSignalRegistry(run: RunState): boolean {
  return run.charms.some(
    (c) => getCharmDef(c.defId)?.signalRegistryBoost && !c.locked,
  );
}

function getNonMaxedOwnedBeaconIds(run: RunState): Set<string> {
  const set = new Set<string>();
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId];
    if (!b) continue;
    const def = getBeaconDef(b.defId);
    if (def && !isBeaconMaxed(b, def)) set.add(def.id);
  }
  return set;
}

function pickDistinctByRarity<T extends { id: string; rarity: Rarity }>(
  run: RunState,
  pool: readonly T[],
  count: number,
  beaconBoostIds?: ReadonlySet<string>,
  weightsOverride?: ItemRarityWeights,
): T[] {
  const remaining = pool.filter(
    (item) => item.rarity !== "mythic" && item.rarity !== "cursed",
  );
  const picked: T[] = [];
  const weights = weightsOverride ?? getEffectiveRarityWeights(run);
  const boostFn =
    beaconBoostIds && beaconBoostIds.size > 0
      ? (item: T) => (beaconBoostIds.has(item.id) ? 4 : 1)
      : undefined;
  while (picked.length < count && remaining.length > 0) {
    const chosen = pickWeightedByItemRarity(run, remaining, weights, boostFn);
    if (!chosen) break;
    picked.push(chosen);
    const idx = remaining.findIndex((item) => item.id === chosen.id);
    if (idx >= 0) remaining.splice(idx, 1);
  }
  return picked;
}

export function getShopRerollCost(run: RunState): number {
  if (run.bankedFreeRerolls > 0) return 0;
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const hasCouponBook = run.charms.some(
    (c) => c.defId === "coupon_book" && !c.locked,
  );
  const rawBase = hasCouponBook
    ? Math.min(3, config.economy.baseRerollCost)
    : config.economy.baseRerollCost;
  const base = Math.max(1, rawBase - run.wholesaleDiscounts);
  const used = run.shop?.rerollsUsed ?? 0;
  return base + used * config.economy.rerollIncrement;
}

function pickOfferForKind(
  run: RunState,
  kind: "charm" | "beacon",
  forceRare: boolean,
  excludedCharmIds?: ReadonlySet<string>,
): ShopItemOffer | null {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const unlocks = getUnlockStatus();
  const weights = getEffectiveRarityWeights(run, { kind });

  if (kind === "charm") {
    const ownedIds = new Set(run.charms.map((c) => c.defId));
    const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? []);
    const all = Array.from(charmRegistry.values()).filter(
      (d) =>
        d.rarity !== "mythic" &&
        unlocks.isCharmUnlocked(d.id) &&
        !ownedIds.has(d.id) &&
        !excludedCharmIds?.has(d.id) &&
        !setExcluded.has(d.id),
    );
    const rarePool = forceRare ? all.filter((d) => d.rarity === "rare") : [];
    const def =
      rarePool.length > 0
        ? pickRandom(rarePool, run.rngState)
        : pickWeightedByItemRarity(run, all, weights);
    if (!def) return null;
    const charmTag = rollCharmTag(run, config);
    const price =
      charmTag === "rental"
        ? Math.max(1, Math.floor(def.cost / 2))
        : Math.max(1, def.cost);
    return {
      uid: createUid(run, "offer"),
      kind: "charm",
      defId: def.id,
      price,
      rarity: def.rarity,
      sold: false,
      ...(charmTag ? { charmTag } : {}),
    };
  } else {
    const all = Array.from(beaconRegistry.values()).filter((d) =>
      unlocks.isBeaconUnlocked(d.id),
    );
    const boostIds = hasSignalRegistry(run)
      ? getNonMaxedOwnedBeaconIds(run)
      : new Set<string>();
    const boostFn =
      boostIds.size > 0
        ? (item: { id: string }) => (boostIds.has(item.id) ? 4 : 1)
        : undefined;
    const rarePool = forceRare ? all.filter((d) => d.rarity === "rare") : [];
    const def =
      rarePool.length > 0
        ? pickWeightedByItemRarity(run, rarePool, weights, boostFn)
        : pickWeightedByItemRarity(run, all, weights, boostFn);
    if (!def) return null;
    const beaconTag = rollBeaconTag(run, config);
    return {
      uid: createUid(run, "offer"),
      kind: "beacon",
      defId: def.id,
      price: Math.max(1, def.cost),
      rarity: def.rarity,
      sold: false,
      ...(beaconTag ? { beaconTag } : {}),
    };
  }
}

export const ALL_PACK_KINDS: readonly PackKind[] = [
  "piece",
  "large_piece",
  "volatile",
  "large_volatile",
  "tile",
  "large_tile",
  "charm",
  "rare_charm",
  "general_tricks",
  "big_tricks",
  "coating",
  "mega_coating",
  "chisel",
  "mega_chisel",
  "blueprint",
  "large_blueprint",
] as const;

export const PACK_WEIGHTS: Readonly<Partial<Record<PackKind, number>>> = {
  piece: 2,
  large_piece: 2,
  volatile: 1,
  large_volatile: 1,
  tile: 2,
  large_tile: 2,
  charm: 2,
  rare_charm: 2,
  general_tricks: 2,
  big_tricks: 2,
  coating: 3,
  mega_coating: 3,
  chisel: 3,
  mega_chisel: 3,
  blueprint: 2,
  large_blueprint: 2,
} as const;

function pickWeightedPackKind(
  run: RunState,
  pool: readonly PackKind[],
): PackKind | null {
  if (pool.length === 0) return null;
  let total = 0;
  const weights = pool.map((pk) => {
    const w = Math.max(0, PACK_WEIGHTS[pk] ?? 0);
    total += w;
    return w;
  });
  if (total <= 0) return pickRandom(pool, run.rngState);
  let r = nextFloat(run.rngState) * total;
  for (let i = 0; i < pool.length; i++) {
    const w = weights[i]!;
    if (r < w) return pool[i]!;
    r -= w;
  }
  return pool[pool.length - 1] ?? null;
}

function getShopShelfCharmIds(shop: ShopState | null | undefined): Set<string> {
  const set = new Set<string>();
  if (!shop) return set;
  for (const offer of shop.itemOffers) {
    if (offer.kind === "charm" && !offer.sold) {
      set.add(offer.defId);
    }
  }
  return set;
}

function getOpenedPackCharmIds(
  shop: ShopState | null | undefined,
): Set<string> {
  const set = new Set<string>(shop?.seenPackCharmIds ?? []);
  if (shop?.openPack) {
    for (const opt of shop.openPack.options) {
      if (opt.kind === "charm") {
        set.add(opt.defId);
      }
    }
  }
  return set;
}

function populateShopOffers(
  run: RunState,
  guaranteeRare = false,
  extraExcludedCharmIds?: ReadonlySet<string>,
  isReroll = false,
): { itemOffers: ShopItemOffer[]; packOffers: ShopPackOffer[] } {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const totalSlots = config.shop.charmBeaconSlots + run.wholesaleBonusSlots;
  const itemOffers: ShopItemOffer[] = [];
  const rolledCharmIds = new Set<string>(extraExcludedCharmIds);
  const isFirstShopInitial = run.round === 1 && !isReroll;

  for (let i = 0; i < totalSlots; i++) {
    let kind: "charm" | "beacon";
    if (isFirstShopInitial && i < config.shop.charmBeaconSlots) {
      kind = "charm";
    } else if (i === 0) {
      kind = "charm";
    } else if (i === 1) {
      kind = "beacon";
    } else {
      kind =
        nextFloat(run.rngState) < config.shop.beaconOfferChance
          ? "beacon"
          : "charm";
    }
    const offer = pickOfferForKind(
      run,
      kind,
      guaranteeRare && i === 0,
      rolledCharmIds,
    );
    if (offer) {
      if (offer.kind === "charm") rolledCharmIds.add(offer.defId);
      itemOffers.push(offer);
    }
  }
  shuffleInPlace(itemOffers, run.rngState);

  // Reworked Packs shelf: 3 distinct weighted packs rolled from the 16 active types.
  // First shop (Round 1 cleared) guarantees a Charm Pack in slot 0 with no roll needed.
  const packOffers: ShopPackOffer[] = [];
  const remainingPacks: PackKind[] = [...ALL_PACK_KINDS];
  const slotCount = config.shop.packSlotCount;
  if (run.round === 1 && slotCount > 0) {
    packOffers.push({
      uid: createUid(run, "pack"),
      packKind: "charm",
      price: Math.max(1, config.shop.packPrices.charm),
      sold: false,
    });
    const charmIdx = remainingPacks.indexOf("charm");
    if (charmIdx >= 0) remainingPacks.splice(charmIdx, 1);
  }
  while (packOffers.length < slotCount && remainingPacks.length > 0) {
    const pk = pickWeightedPackKind(run, remainingPacks) ?? remainingPacks[0]!;
    const idx = remainingPacks.indexOf(pk);
    if (idx >= 0) remainingPacks.splice(idx, 1);
    packOffers.push({
      uid: createUid(run, "pack"),
      packKind: pk,
      price: Math.max(1, config.shop.packPrices[pk]),
      sold: false,
    });
  }

  return { itemOffers, packOffers };
}

function rollPiecePackPiece(run: RunState, config: GameConfig): PieceInstance {
  const mats = Array.from(pieceUpgradeRegistry.values()).filter(
    (u) => u.slot === "material" && !u.volatileOnly,
  );
  const engs = Array.from(pieceUpgradeRegistry.values()).filter(
    (u) => u.slot === "engraving" && !u.volatileOnly,
  );
  const hasMat = nextFloat(run.rngState) < 0.5;
  const hasEng = nextFloat(run.rngState) < 0.5;
  const mat = hasMat ? pickRandom(mats, run.rngState) : undefined;
  const eng = hasEng ? pickRandom(engs, run.rngState) : undefined;
  return createPieceInstance({
    uid: createUid(run, "piece"),
    owner: "player",
    baseValue: config.basePieceValue,
    material: mat?.id as MaterialId | undefined,
    engraving: eng?.id as EngravingId | undefined,
  });
}

export function generateShop(run: RunState, guaranteeRare = false): ShopState {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const { itemOffers, packOffers } = populateShopOffers(run, guaranteeRare);
  const previewHand = shuffleInPlace([...run.permanentBag], run.rngState).slice(
    0,
    config.handSize,
  );
  const shop: ShopState = {
    roundCleared: run.round,
    itemOffers,
    packOffers,
    previewHand,
    forgeSlots: [],
    forgeRerolled: false,
    rerollsUsed: 0,
    purchasesMade: 0,
    openPack: null,
    pendingTileDefId: null,
    pendingBeaconDefId: null,
    pendingBeaconTag: null,
    pendingBeaconOfferUid: null,
    pendingBeaconPrice: null,
    consecutiveRerolls: 0,
    spentThisVisit: 0,
    seenPackCharmIds: [],
  };
  run.shop = shop;
  const firstForge = rollForgeSlot(run, [], []);
  const secondForge = rollForgeSlot(
    run,
    firstForge && firstForge.kind !== "great_magician" ? [firstForge.kind] : [],
    firstForge?.spellId ? [firstForge.spellId] : [],
  );
  if (firstForge) shop.forgeSlots.push(firstForge);
  if (secondForge) shop.forgeSlots.push(secondForge);

  // Reset per-round runtime flags when entering the shop
  for (const tile of run.tiles) {
    if (!tile) continue;
    tile.runtime.usedThisRound = false;
    tile.runtime.disabledThisRound = false;
    if (tile.defId === "kiln_tile") tile.runtime.placeGrows = 0;
  }
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId];
    if (!b) continue;
    if (b.defId === "bastion_lamp") b.runtime.roundBase = 0;
    if (b.defId === "anvil_beacon" || b.defId === "siphon_flare") {
      b.runtime.usedSinceScore = false;
    }
    if (b.defId === "chrono_lighthouse") b.runtime.usedThisRound = false;
    if (b.defId === "toll_lantern") b.runtime.usedSinceEnemyLine = false;
  }
  for (const charm of run.charms) {
    if (charm.defId === "abyssal_kiln") {
      charm.runtime.usedThisRound = false;
      charm.runtime.activeThisRound = false;
    } else if (
      charm.defId === "corner_mirror" ||
      charm.defId === "tribute_chute" ||
      charm.defId === "scribes_nib" ||
      charm.defId === "wax_seal"
    ) {
      charm.runtime.usedThisRound = false;
    } else if (charm.defId === "pendulum_weight") {
      charm.runtime.bonusBase = 0;
    } else if (charm.defId === "kindling_core") {
      charm.runtime.roundMultX = 0;
    } else if (charm.defId === "aegis_generator") {
      charm.runtime.linesCount = 0;
    } else if (charm.defId === "magnetic_rail") {
      charm.runtime.cooldownScorings = 0;
    }
  }

  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopEnter?.({
      run,
      config,
      rngState: run.rngState,
      item: charm,
    });
  }
  return shop;
}

export function rerollShop(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  if (run.shop.openPack) return { ok: false, error: "Close open pack first" };
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  if (run.bankedFreeRerolls > 0) {
    run.bankedFreeRerolls -= 1;
  } else {
    const cost = getShopRerollCost(run);
    if (run.coins < cost) return { ok: false, error: "Not enough $" };
    run.coins -= cost;
    run.coinsSpent += cost;
    run.shop.rerollsUsed += 1;
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + cost;
  }
  run.shop.consecutiveRerolls = (run.shop.consecutiveRerolls ?? 0) + 1;
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopReroll?.({
      run,
      config,
      rngState: run.rngState,
      item: charm,
    });
  }
  const fresh = populateShopOffers(
    run,
    false,
    getOpenedPackCharmIds(run.shop),
    true,
  );
  run.shop.itemOffers = fresh.itemOffers;
  return { ok: true };
}

export function buyShopOffer(
  run: RunState,
  offerUid: string,
  opts?: { targetBeaconLine?: LineId },
): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  if (run.shop.pendingTileDefId || run.shop.pendingBeaconDefId)
    return { ok: false, error: "Install or cancel your pending upgrade first" };
  const offer = run.shop.itemOffers.find((o) => o.uid === offerUid);
  if (!offer || offer.sold) return { ok: false, error: "Offer unavailable" };
  if (run.coins < offer.price) return { ok: false, error: "Not enough $" };

  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  if (offer.kind === "charm") {
    if (run.charms.length >= config.charmCap)
      return { ok: false, error: "Charm slots full" };
    const def = getCharmDef(offer.defId);
    if (!def) return { ok: false, error: "Unknown charm" };
    run.coins -= offer.price;
    run.coinsSpent += offer.price;
    offer.sold = true;
    run.shop.purchasesMade += 1;
    run.shop.consecutiveRerolls = 0;
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price;
    run.charms.push({
      uid: createUid(run, "charm"),
      defId: def.id,
      paidCost: offer.price,
      ...(offer.charmTag ? { charmTag: offer.charmTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {},
    });
    if (run.charms.length > (run.maxCharmsHeldThisRun ?? 0)) {
      run.maxCharmsHeldThisRun = run.charms.length;
    }
    return { ok: true };
  }

  if (offer.kind === "trick") {
    if (run.tricks.length >= config.trickCap)
      return { ok: false, error: "Trick slots full" };
    const def = getTrickDef(offer.defId);
    if (!def) return { ok: false, error: "Unknown trick" };
    run.coins -= offer.price;
    run.coinsSpent += offer.price;
    offer.sold = true;
    run.shop.purchasesMade += 1;
    run.shop.consecutiveRerolls = 0;
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price;
    run.tricks.push({
      uid: createUid(run, "trick"),
      defId: def.id,
      paidCost: offer.price,
      runtime: {},
    });
    return { ok: true };
  }

  if (offer.kind === "beacon") {
    const def = getBeaconDef(offer.defId);
    if (!def) return { ok: false, error: "Unknown beacon" };
    const hasEmpty = LINE_ORDER.some((l) => run.beacons[l] === null);
    const hasUpgradeTarget = LINE_ORDER.some((l) => {
      const b = run.beacons[l];
      return (
        b !== null &&
        b.defId === def.id &&
        !isBeaconMaxed(b, def) &&
        areBeaconTagsMergeCompatible(b.beaconTag, offer.beaconTag)
      );
    });
    if (!hasEmpty && !hasUpgradeTarget) {
      return {
        ok: false,
        error: "All Beacon slots full — sell a Beacon first",
      };
    }
    if (opts?.targetBeaconLine) {
      const existing = run.beacons[opts.targetBeaconLine];
      if (existing !== null) {
        if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
          if (
            !areBeaconTagsMergeCompatible(existing.beaconTag, offer.beaconTag)
          ) {
            return {
              ok: false,
              error: "Fragile and Anchoring Beacons cannot be merged",
            };
          }
          run.coins -= offer.price;
          run.coinsSpent += offer.price;
          offer.sold = true;
          run.shop.purchasesMade += 1;
          run.shop.consecutiveRerolls = 0;
          run.shop.spentThisVisit =
            (run.shop.spentThisVisit ?? 0) + offer.price;
          addBeaconUpgradeStep(existing, def);
          const mergedTag = resolveMergedBeaconTag(
            existing.beaconTag,
            offer.beaconTag,
          );
          if (mergedTag) existing.beaconTag = mergedTag;
          return { ok: true };
        }
        return {
          ok: false,
          error: "Target Beacon slot is occupied — sell it first",
        };
      }
      run.coins -= offer.price;
      run.coinsSpent += offer.price;
      offer.sold = true;
      run.shop.purchasesMade += 1;
      run.shop.consecutiveRerolls = 0;
      run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price;
      run.beacons[opts.targetBeaconLine] = {
        uid: createUid(run, "beacon"),
        defId: def.id,
        level: 1,
        upgradeProgress: 0,
        paidCost: offer.price,
        ...(offer.beaconTag ? { beaconTag: offer.beaconTag } : {}),
        runtime: def.initRuntime ? def.initRuntime() : {},
      };
      return { ok: true };
    }
    // V6 UX #5: Enter direct perimeter slot picker after purchase.
    run.coins -= offer.price;
    run.coinsSpent += offer.price;
    offer.sold = true;
    run.shop.purchasesMade += 1;
    run.shop.consecutiveRerolls = 0;
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price;
    run.shop.pendingBeaconDefId = def.id;
    run.shop.pendingBeaconTag = offer.beaconTag ?? null;
    run.shop.pendingBeaconOfferUid = offer.uid;
    run.shop.pendingBeaconPrice = offer.price;
    return { ok: true };
  }

  return { ok: false, error: "Unsupported offer kind" };
}

function openPackOffer(
  run: RunState,
  packKind: PackKind,
  price: number,
  packUid: string,
  onOpened?: () => void,
): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  if (run.shop.openPack) return { ok: false, error: "A pack is already open" };
  if (run.shop.pendingTileDefId || run.shop.pendingBeaconDefId) {
    return { ok: false, error: "Install your pending upgrade first" };
  }
  if (run.coins < price) return { ok: false, error: "Not enough $" };

  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  const options: PackOption[] = [];
  let targetPieces: PieceInstance[] | undefined;

  if (packKind === "piece" || packKind === "large_piece") {
    const count = packKind === "large_piece" ? 5 : config.shop.packOfferCount;
    let plainCount = 0;
    for (let i = 0; i < count; i++) {
      let piece = rollPiecePackPiece(run, config);
      let isPlain = !piece.material && !piece.engraving;
      while (isPlain && plainCount >= 1) {
        piece = rollPiecePackPiece(run, config);
        isPlain = !piece.material && !piece.engraving;
      }
      if (isPlain) plainCount += 1;
      const matDef = getPieceUpgrade(piece.material);
      const engDef = getPieceUpgrade(piece.engraving);
      const label =
        [engDef?.name, matDef?.name].filter(Boolean).join(" ") || "Plain X";
      options.push({
        uid: createUid(run, "popt"),
        kind: "new_permanent_piece",
        defId: piece.material ?? piece.engraving ?? "piece",
        label,
        piece,
      });
    }
  } else if (packKind === "volatile" || packKind === "large_volatile") {
    const count =
      packKind === "large_volatile" ? 5 : config.shop.packOfferCount;
    const mats = Array.from(pieceUpgradeRegistry.values()).filter(
      (u) => u.slot === "material" && !u.volatileOnly && !u.excludeFromVolatile,
    );
    const engs = Array.from(pieceUpgradeRegistry.values()).filter(
      (u) => u.slot === "engraving" && !u.volatileOnly,
    );
    const vols = Array.from(pieceUpgradeRegistry.values()).filter(
      (u) => u.slot === "volatile",
    );
    const seenKeys = new Set<string>();
    let attempts = 0;
    const maxAttempts = count * 25;
    while (options.length < count && attempts < maxAttempts) {
      attempts += 1;
      const mat = pickRandom(mats, run.rngState);
      const eng = pickRandom(engs, run.rngState);
      const vol = pickRandom(vols, run.rngState);
      const key = `${vol?.id ?? ""}|${mat?.id ?? ""}|${eng?.id ?? ""}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const piece = createVolatilePiece(run, config, {
        material: mat?.id as MaterialId | undefined,
        engraving: eng?.id as EngravingId | undefined,
        volatileTrait: vol?.id as VolatileId | undefined,
        rngState: run.rngState,
      });
      const pMatDef = getPieceUpgrade(piece.material);
      const pEngDef = getPieceUpgrade(piece.engraving);
      const parts = [vol?.name, pEngDef?.name, pMatDef?.name].filter(Boolean);
      options.push({
        uid: createUid(run, "popt"),
        kind: "volatile_piece",
        defId: vol?.id ?? piece.material ?? "volatile",
        label: parts.join(" ") || "Volatile X",
        piece,
      });
    }
  } else if (packKind === "tile" || packKind === "large_tile") {
    const count = packKind === "large_tile" ? 5 : config.shop.packOfferCount;
    const pool = Array.from(tileRegistry.values());
    shuffleInPlace(pool, run.rngState);
    const distinctTiles = pool.slice(0, Math.min(count, pool.length));
    for (const t of distinctTiles) {
      options.push({
        uid: createUid(run, "popt"),
        kind: "tile",
        defId: t.id,
        label: t.name,
      });
    }
  } else if (packKind === "beacon") {
    const unlocks = getUnlockStatus();
    const boostIds = hasSignalRegistry(run)
      ? getNonMaxedOwnedBeaconIds(run)
      : undefined;
    const unlockedBeacons = Array.from(beaconRegistry.values()).filter((b) =>
      unlocks.isBeaconUnlocked(b.id),
    );
    const distinctBeacons = pickDistinctByRarity(
      run,
      unlockedBeacons,
      config.shop.packOfferCount,
      boostIds,
      getEffectiveRarityWeights(run, { kind: "beacon" }),
    );
    for (const b of distinctBeacons) {
      const beaconTag = rollBeaconTag(run, config);
      options.push({
        uid: createUid(run, "popt"),
        kind: "beacon",
        defId: b.id,
        label: b.name,
        ...(beaconTag ? { beaconTag } : {}),
      });
    }
  } else if (packKind === "charm" || packKind === "rare_charm") {
    const unlocks = getUnlockStatus();
    const ownedIds = new Set(run.charms.map((c) => c.defId));
    const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? []);
    const shelfCharmIds = getShopShelfCharmIds(run.shop);
    const baseUnowned = Array.from(charmRegistry.values()).filter(
      (d) =>
        d.rarity !== "mythic" &&
        unlocks.isCharmUnlocked(d.id) &&
        !ownedIds.has(d.id) &&
        !setExcluded.has(d.id),
    );
    if (baseUnowned.length === 0) {
      return { ok: false, error: "All Charms already owned" };
    }
    const withoutShelf = baseUnowned.filter((d) => !shelfCharmIds.has(d.id));
    const unowned = withoutShelf.length > 0 ? withoutShelf : baseUnowned;
    const weightsOverride = getEffectiveRarityWeights(run, {
      isRareCharmPack: packKind === "rare_charm",
    });
    const distinctCharms = pickDistinctByRarity(
      run,
      unowned,
      config.shop.packOfferCount,
      undefined,
      weightsOverride,
    );
    if (
      packKind === "rare_charm" &&
      unlocks.areMythicsUnlocked() &&
      distinctCharms.length > 0
    ) {
      const unownedMythics = Array.from(charmRegistry.values()).filter(
        (d) => d.rarity === "mythic" && !ownedIds.has(d.id),
      );
      if (unownedMythics.length > 0 && nextFloat(run.rngState) < 0.003) {
        const mythicDef = pickRandom(unownedMythics, run.rngState);
        if (mythicDef) {
          distinctCharms[nextInt(run.rngState, distinctCharms.length)] =
            mythicDef;
        }
      }
    }
    for (const c of distinctCharms) {
      let charmTag = rollCharmTag(run, config);
      if (c.rarity === "mythic") {
        charmTag = undefined;
      }
      options.push({
        uid: createUid(run, "popt"),
        kind: "charm",
        defId: c.id,
        label: c.name,
        ...(charmTag ? { charmTag } : {}),
      });
    }
  } else if (packKind === "general_tricks" || packKind === "big_tricks") {
    const allTricks = Array.from(trickRegistry.values());
    const count = packKind === "general_tricks" ? 2 : 4;
    const distinctTricks = pickDistinctByRarity(
      run,
      allTricks,
      count,
      undefined,
      getEffectiveRarityWeights(run, { kind: "trick" }),
    );
    for (const t of distinctTricks) {
      options.push({
        uid: createUid(run, "popt"),
        kind: "trick",
        defId: t.id,
        label: t.name,
      });
    }
  } else if (packKind === "coating" || packKind === "mega_coating") {
    const mats = Array.from(pieceUpgradeRegistry.values()).filter(
      (u) => u.slot === "material" && !u.volatileOnly,
    );
    shuffleInPlace(mats, run.rngState);
    const count = packKind === "mega_coating" ? 5 : 3;
    const chosen = mats.slice(0, Math.min(count, mats.length));
    for (const m of chosen) {
      options.push({
        uid: createUid(run, "popt"),
        kind: "material_imbue",
        defId: m.id,
        label: m.name,
      });
    }
    targetPieces = shuffleInPlace([...run.permanentBag], run.rngState).slice(
      0,
      5,
    );
  } else if (packKind === "chisel" || packKind === "mega_chisel") {
    const engs = Array.from(pieceUpgradeRegistry.values()).filter(
      (u) => u.slot === "engraving" && !u.volatileOnly,
    );
    shuffleInPlace(engs, run.rngState);
    const count = packKind === "mega_chisel" ? 5 : 3;
    const chosen = engs.slice(0, Math.min(count, engs.length));
    for (const e of chosen) {
      options.push({
        uid: createUid(run, "popt"),
        kind: "engraving_imbue",
        defId: e.id,
        label: e.name,
      });
    }
    targetPieces = shuffleInPlace([...run.permanentBag], run.rngState).slice(
      0,
      5,
    );
  } else if (packKind === "blueprint" || packKind === "large_blueprint") {
    const unlocked = getUnlockedFormations(run);
    if (unlocked.length === 0) {
      return { ok: false, error: "No Formations available" };
    }
    const count = Math.min(
      packKind === "large_blueprint" ? 5 : 3,
      unlocked.length,
    );
    const chosen: import("./types").FormationId[] = [];
    const hasMasterKey = run.charms.some(
      (c) => c.defId === "master_key" && !c.locked,
    );
    if (hasMasterKey) {
      const mostPlayed = getMostPlayedFormations(run);
      const guaranteed = pickRandom(mostPlayed, run.rngState);
      if (guaranteed && unlocked.includes(guaranteed)) {
        chosen.push(guaranteed);
      }
    }
    const rest = unlocked.filter((id) => !chosen.includes(id));
    shuffleInPlace(rest, run.rngState);
    while (chosen.length < count && rest.length > 0) {
      chosen.push(rest.shift()!);
    }
    for (const fId of chosen) {
      options.push({
        uid: createUid(run, "popt"),
        kind: "formation_upgrade",
        defId: fId,
        label: FORMATIONS[fId].name,
      });
    }
  }

  run.coins -= price;
  run.coinsSpent += price;
  onOpened?.();
  run.shop.purchasesMade += 1;
  run.shop.consecutiveRerolls = 0;
  run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + price;

  run.shop.openPack = {
    packUid,
    packKind,
    options,
    picksRemaining: packKind === "large_blueprint" ? 2 : 1,
    ...(targetPieces ? { targetPieces } : {}),
  };
  const seen = new Set(run.shop.seenPackCharmIds ?? []);
  for (const opt of options) {
    if (opt.kind === "charm") seen.add(opt.defId);
  }
  run.shop.seenPackCharmIds = Array.from(seen);
  run.phase = "SHOP";
  return { ok: true };
}

export function buyAndOpenPack(
  run: RunState,
  packUid: string,
): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  const pack = run.shop.packOffers.find((p) => p.uid === packUid);
  if (!pack || pack.sold) return { ok: false, error: "Pack unavailable" };
  return openPackOffer(run, pack.packKind, pack.price, pack.uid, () => {
    pack.sold = true;
  });
}

export function pickPackOption(
  run: RunState,
  optionUid: string,
  target?: { pieceUid?: string; cell?: CellIndex; targetBeaconLine?: LineId },
): { ok: boolean; error?: string } {
  if (
    (run.phase !== "SHOP" && run.phase !== "PACK_OPEN") ||
    !run.shop?.openPack
  ) {
    return { ok: false, error: "No pack open" };
  }
  const pack = run.shop.openPack;
  const opt = pack.options.find((o) => o.uid === optionUid);
  if (!opt) return { ok: false, error: "Option not found" };
  if (opt.picked) return { ok: false, error: "Option already picked" };

  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  if (opt.kind === "new_permanent_piece") {
    if (!opt.piece) return { ok: false, error: "Missing permanent piece" };
    run.permanentBag.push(opt.piece);
    if (opt.piece.engraving) {
      for (const charm of run.charms) {
        getCharmDef(charm.defId)?.onEngravingApplied?.({
          run,
          state: null,
          item: charm,
        });
      }
    }
  } else if (opt.kind === "volatile_piece") {
    if (!opt.piece) return { ok: false, error: "Missing volatile piece" };
    const cap = getVolatileTrayCap({ charms: run.charms }, config);
    if (run.volatileTray.length >= cap) {
      return { ok: false, error: "Volatile Tray is full" };
    }
    run.volatileTray.push(opt.piece);
    if (opt.piece.engraving) {
      for (const charm of run.charms) {
        getCharmDef(charm.defId)?.onEngravingApplied?.({
          run,
          state: null,
          item: charm,
        });
      }
    }
  } else if (opt.kind === "tile") {
    if (typeof target?.cell !== "number") {
      run.shop.pendingTileDefId = opt.defId;
      return { ok: true };
    }
    const def = getTileDef(opt.defId);
    if (!def) return { ok: false, error: "Unknown tile" };
    run.tiles[target.cell] = {
      uid: createUid(run, "tile"),
      defId: def.id,
      runtime: buildTileRuntimeForCell(def, target.cell, run.rngState),
    };
    run.tilesInstalledThisRun = true;
  } else if (opt.kind === "beacon") {
    const def = getBeaconDef(opt.defId);
    if (!def) return { ok: false, error: "Unknown beacon" };
    const hasEmpty = LINE_ORDER.some((l) => run.beacons[l] === null);
    const hasUpgradeTarget = LINE_ORDER.some((l) => {
      const b = run.beacons[l];
      return b !== null && b.defId === def.id && !isBeaconMaxed(b, def);
    });
    if (!hasEmpty && !hasUpgradeTarget) {
      return {
        ok: false,
        error: "All Beacon slots full — sell a Beacon first",
      };
    }
    if (!target?.targetBeaconLine) {
      run.shop.pendingBeaconDefId = opt.defId;
      run.shop.pendingBeaconTag = opt.beaconTag ?? null;
      run.shop.openPack = null;
      run.phase = "SHOP";
      return { ok: true };
    }
    const existing = run.beacons[target.targetBeaconLine];
    if (existing !== null) {
      if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
        addBeaconUpgradeStep(existing, def);
      } else {
        return {
          ok: false,
          error: "Target Beacon slot is occupied — sell it first",
        };
      }
    } else {
      run.beacons[target.targetBeaconLine] = {
        uid: createUid(run, "beacon"),
        defId: def.id,
        level: 1,
        upgradeProgress: 0,
        paidCost: def.cost,
        ...(opt.beaconTag ? { beaconTag: opt.beaconTag } : {}),
        runtime: def.initRuntime ? def.initRuntime() : {},
      };
    }
  } else if (opt.kind === "charm") {
    if (run.charms.length >= config.charmCap) {
      return { ok: false, error: "Charm slots full" };
    }
    const def = getCharmDef(opt.defId);
    if (!def) return { ok: false, error: "Unknown charm" };
    const effectivePaid =
      opt.charmTag === "rental"
        ? Math.max(1, Math.floor(def.cost / 2))
        : def.cost;
    run.charms.push({
      uid: createUid(run, "charm"),
      defId: def.id,
      paidCost: effectivePaid,
      ...(opt.charmTag ? { charmTag: opt.charmTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {},
    });
    if (run.charms.length > (run.maxCharmsHeldThisRun ?? 0)) {
      run.maxCharmsHeldThisRun = run.charms.length;
    }
  } else if (opt.kind === "trick") {
    if (run.tricks.length >= config.trickCap) {
      return { ok: false, error: "Trick slots full" };
    }
    const def = getTrickDef(opt.defId);
    if (!def) return { ok: false, error: "Unknown trick" };
    run.tricks.push({
      uid: createUid(run, "trick"),
      defId: def.id,
      paidCost: def.cost,
      runtime: {},
    });
  } else if (opt.kind === "material_imbue") {
    if (!target?.pieceUid) {
      return { ok: false, error: "Select a piece from the pack tray" };
    }
    const inTray = pack.targetPieces?.some((p) => p.uid === target.pieceUid);
    if (!inTray) {
      return { ok: false, error: "Target piece is not in this pack tray" };
    }
    const piece = run.permanentBag.find((p) => p.uid === target.pieceUid);
    if (!piece) {
      return { ok: false, error: "Target piece not found in Bag" };
    }
    applyMaterialToPiece(piece, opt.defId as MaterialId);
    syncPieceToPreviewHand(run, piece);
  } else if (opt.kind === "engraving_imbue") {
    if (!target?.pieceUid) {
      return { ok: false, error: "Select a piece from the pack tray" };
    }
    const inTray = pack.targetPieces?.some((p) => p.uid === target.pieceUid);
    if (!inTray) {
      return { ok: false, error: "Target piece is not in this pack tray" };
    }
    const piece = run.permanentBag.find((p) => p.uid === target.pieceUid);
    if (!piece) {
      return { ok: false, error: "Target piece not found in Bag" };
    }
    applyEngravingToPiece(piece, opt.defId as EngravingId);
    syncPieceToPreviewHand(run, piece);
    run.engravingImbuesThisRun = (run.engravingImbuesThisRun ?? 0) + 1;
    for (const charm of run.charms) {
      getCharmDef(charm.defId)?.onEngravingApplied?.({
        run,
        state: null,
        item: charm,
      });
    }
  } else if (opt.kind === "formation_upgrade") {
    const fId = opt.defId as import("./types").FormationId;
    if (!FORMATIONS[fId]) {
      return { ok: false, error: "Unknown formation" };
    }
    upgradeFormation(run, fId);
    if (pack.picksRemaining > 1) {
      // Keep the option slot in place (marked picked) so remaining choices don't shift.
      opt.picked = true;
    }
  }

  pack.picksRemaining -= 1;
  run.shop.consecutiveRerolls = 0;
  if (pack.picksRemaining <= 0) {
    run.shop.openPack = null;
    run.phase = "SHOP";
  }
  return { ok: true };
}

export function installPendingTile(
  run: RunState,
  cell: CellIndex,
): { ok: boolean; error?: string } {
  if (
    (run.phase !== "SHOP" && run.phase !== "PACK_OPEN") ||
    !run.shop?.pendingTileDefId
  ) {
    return { ok: false, error: "No pending tile to install" };
  }
  const def = getTileDef(run.shop.pendingTileDefId);
  if (!def) return { ok: false, error: "Unknown tile" };
  run.tiles[cell] = {
    uid: createUid(run, "tile"),
    defId: def.id,
    runtime: buildTileRuntimeForCell(def, cell, run.rngState),
  };
  run.tilesInstalledThisRun = true;
  run.shop.pendingTileDefId = null;
  if (run.shop.openPack) {
    run.shop.openPack = null;
    run.phase = "SHOP";
  }
  return { ok: true };
}

export function useTrickInShop(
  run: RunState,
  trickUid: string,
  target?: TrickTargetPayload,
): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop) {
    return { ok: false, error: "Not in shop" };
  }
  const idx = run.tricks.findIndex((t) => t.uid === trickUid);
  if (idx < 0) return { ok: false, error: "Trick not found" };
  const trick = run.tricks[idx]!;
  const def = getTrickDef(trick.defId);
  if (!def) return { ok: false, error: "Unknown trick" };
  if (!def.usableInShop || !def.executeInShop) {
    return { ok: false, error: `${def.name} can only be used in Combat` };
  }
  const can = def.canUse(run, target);
  if (!can.ok) return { ok: false, error: can.reason ?? "Cannot use trick" };
  const res = def.executeInShop(run, target);
  if (!res.ok) return res;
  run.tricks.splice(idx, 1);
  run.tricksPlayed += 1;
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onTrickPlayed?.(
      { run, state: null, config, rngState: run.rngState },
      charm,
    );
  }
  return { ok: true };
}

export function installPendingBeacon(
  run: RunState,
  lineId: LineId,
): { ok: boolean; error?: string } {
  if (run.phase !== "SHOP" || !run.shop?.pendingBeaconDefId) {
    return { ok: false, error: "No pending beacon to install" };
  }
  const def = getBeaconDef(run.shop.pendingBeaconDefId);
  if (!def) return { ok: false, error: "Unknown beacon" };
  const existing = run.beacons[lineId];
  if (existing !== null) {
    if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
      if (
        !areBeaconTagsMergeCompatible(
          existing.beaconTag,
          run.shop.pendingBeaconTag,
        )
      ) {
        return {
          ok: false,
          error: "Fragile and Anchoring Beacons cannot be merged",
        };
      }
      addBeaconUpgradeStep(existing, def);
      const mergedTag = resolveMergedBeaconTag(
        existing.beaconTag,
        run.shop.pendingBeaconTag,
      );
      if (mergedTag) existing.beaconTag = mergedTag;
      run.shop.pendingBeaconDefId = null;
      run.shop.pendingBeaconTag = null;
      run.shop.pendingBeaconOfferUid = null;
      run.shop.pendingBeaconPrice = null;
      return { ok: true };
    }
    return {
      ok: false,
      error: "Beacons cannot overwrite different Beacons. Sell one first.",
    };
  }
  const beaconTag = run.shop.pendingBeaconTag ?? undefined;
  run.beacons[lineId] = {
    uid: createUid(run, "beacon"),
    defId: def.id,
    level: 1,
    upgradeProgress: 0,
    paidCost: run.shop.pendingBeaconPrice ?? def.cost,
    ...(beaconTag ? { beaconTag } : {}),
    runtime: def.initRuntime ? def.initRuntime() : {},
  };
  run.shop.pendingBeaconDefId = null;
  run.shop.pendingBeaconTag = null;
  run.shop.pendingBeaconOfferUid = null;
  run.shop.pendingBeaconPrice = null;
  return { ok: true };
}

export function cancelPendingBeacon(run: RunState): {
  ok: boolean;
  error?: string;
} {
  if (run.phase !== "SHOP" || !run.shop?.pendingBeaconDefId) {
    return { ok: false, error: "No pending beacon to cancel" };
  }
  const offerUid = run.shop.pendingBeaconOfferUid;
  const def = getBeaconDef(run.shop.pendingBeaconDefId);
  const refund = run.shop.pendingBeaconPrice ?? def?.cost ?? 0;
  if (refund > 0) {
    run.coins += refund;
    run.coinsSpent = Math.max(0, run.coinsSpent - refund);
    run.shop.spentThisVisit = Math.max(
      0,
      (run.shop.spentThisVisit ?? 0) - refund,
    );
  }
  if (offerUid) {
    const offer = run.shop.itemOffers.find((o) => o.uid === offerUid);
    if (offer) offer.sold = false;
  }
  run.shop.purchasesMade = Math.max(0, run.shop.purchasesMade - 1);
  run.shop.pendingBeaconDefId = null;
  run.shop.pendingBeaconTag = null;
  run.shop.pendingBeaconOfferUid = null;
  run.shop.pendingBeaconPrice = null;
  return { ok: true };
}

export function skipPack(run: RunState): { ok: boolean; error?: string } {
  if (
    (run.phase !== "SHOP" && run.phase !== "PACK_OPEN") ||
    !run.shop?.openPack
  ) {
    return { ok: false, error: "No pack open" };
  }
  run.shop.openPack = null;
  run.shop.pendingTileDefId = null;
  run.phase = "SHOP";
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onPackSkipped?.({
      run,
      config,
      rngState: run.rngState,
      item: charm,
    });
  }
  return { ok: true };
}

export function sellOwnedItem(
  run: RunState,
  kind: "charm" | "beacon" | "trick" | "volatile",
  uid: string,
): { ok: boolean; error?: string; coinsGained?: number; events: GameEvent[] } {
  const inCombat = run.phase === "COMBAT" && run.combat !== null;
  if (inCombat) {
    if (run.combat!.subPhase !== "PLAYER_INPUT") {
      return { ok: false, error: "Can only sell on player turn", events: [] };
    }
  } else if (
    run.phase !== "SHOP" &&
    run.phase !== "ROUND_PREP" &&
    run.phase !== "PACK_OPEN"
  ) {
    return { ok: false, error: "Cannot sell right now", events: [] };
  }

  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const events: GameEvent[] = [];
  const state = run.combat;
  const charmList = inCombat ? state!.charms : run.charms;

  const fireItemSoldHooks = (
    soldKind: "volatile" | "trick" | "charm" | "beacon",
  ) => {
    for (const c of charmList) {
      if (inCombat && !isCharmActive(state!, c.uid)) continue;
      getCharmDef(c.defId)?.onItemSold?.({
        run,
        state,
        item: c,
        kind: soldKind,
        events,
      });
    }
  };

  const creditCoins = (
    value: number,
    name: string,
    soldKind: "volatile" | "trick" | "charm" | "beacon",
  ) => {
    if (inCombat && state) {
      state.coins += value;
      run.coins = state.coins;
      run.mostCoinsHeld = Math.max(run.mostCoinsHeld, state.coins);
      events.push({
        type: "COINS_CHANGED",
        delta: value,
        total: state.coins,
        source: `Sold ${name}`,
      });
    } else {
      run.coins += value;
      run.mostCoinsHeld = Math.max(run.mostCoinsHeld, run.coins);
    }
    events.push({ type: "ITEM_SOLD", kind: soldKind, name, payout: value });
    fireItemSoldHooks(soldKind);
  };

  if (kind === "charm") {
    const idx = charmList.findIndex((c) => c.uid === uid);
    if (idx < 0) return { ok: false, error: "Charm not found", events: [] };
    const item = charmList[idx]!;
    if (!canSellCharm(item)) {
      return {
        ok: false,
        error: "Everlasting charm cannot be sold",
        events: [],
      };
    }
    if (
      item.locked ||
      (inCombat && state!.lockedCharmUids.includes(item.uid))
    ) {
      return { ok: false, error: "Locked charm cannot be sold", events: [] };
    }
    const def = getCharmDef(item.defId);
    const value = getSellValueForCharm(item, config);
    charmList.splice(idx, 1);
    if (inCombat) run.charms = [...state!.charms];
    creditCoins(value, def?.name ?? item.defId, "charm");
    return { ok: true, coinsGained: value, events };
  }

  const findRecycleBin = () =>
    charmList.find(
      (c) =>
        c.defId === "recycle_bin" &&
        (!inCombat || isCharmActive(state!, c.uid)) &&
        Number(c.runtime.usedThisRound ?? 0) < 2,
    );

  if (kind === "trick") {
    const trickList = inCombat ? state!.tricks : run.tricks;
    const idx = trickList.findIndex((t) => t.uid === uid);
    if (idx < 0) return { ok: false, error: "Trick not found", events: [] };
    const item = trickList[idx]!;
    const def = getTrickDef(item.defId);
    let value = getSellValueForTrick(def);
    trickList.splice(idx, 1);
    const recycle = findRecycleBin();
    if (recycle) {
      recycle.runtime.usedThisRound =
        Number(recycle.runtime.usedThisRound ?? 0) + 1;
      value = 0;
      const allTricks = Array.from(trickRegistry.values());
      const picked = pickRandom(allTricks, run.rngState);
      if (picked) {
        trickList.push({
          uid: createUid(run, "trick"),
          defId: picked.id,
          runtime: {},
        });
        events.push({
          type: "TRIGGER_BADGE",
          source: "Recycle Bin",
          label: `→ ${picked.name}`,
          tone: "count",
        });
      }
    }
    if (inCombat) run.tricks = [...state!.tricks];
    creditCoins(value, def?.name ?? item.defId, "trick");
    return { ok: true, coinsGained: value, events };
  }

  if (kind === "volatile") {
    const tray = inCombat ? state!.volatileTray : run.volatileTray;
    const idx = tray.findIndex((v) => v.uid === uid);
    if (idx < 0) return { ok: false, error: "Volatile not found", events: [] };
    const item = tray[idx]!;
    let value = getSellValueForVolatile();
    tray.splice(idx, 1);
    const recycle = findRecycleBin();
    if (recycle) {
      recycle.runtime.usedThisRound =
        Number(recycle.runtime.usedThisRound ?? 0) + 1;
      value = 0;
      const replacement = createVolatilePiece(run, config, {
        rngState: run.rngState,
      });
      if (tray.length < getVolatileTrayCap({ charms: charmList }, config)) {
        tray.push(replacement);
      }
      const rDef = getPieceUpgrade(replacement.volatileTrait);
      events.push({
        type: "TRIGGER_BADGE",
        source: "Recycle Bin",
        label: `→ ${rDef?.name ?? "Volatile"}`,
        tone: "count",
      });
    }
    if (inCombat) run.volatileTray = [...state!.volatileTray];
    const vDef = getPieceUpgrade(item.volatileTrait);
    creditCoins(value, vDef?.name ?? "Volatile", "volatile");
    return { ok: true, coinsGained: value, events };
  }

  const beaconMap = inCombat && state ? state.beacons : run.beacons;
  for (const lineId of LINE_ORDER) {
    const b = beaconMap[lineId];
    if (b && b.uid === uid) {
      if (!canSellOrMoveBeacon(b)) {
        return {
          ok: false,
          error: "Anchoring beacon cannot be sold",
          events: [],
        };
      }
      if (b.locked)
        return { ok: false, error: "Locked beacon cannot be sold", events: [] };
      const def = getBeaconDef(b.defId);
      const value = getSellValueForBeacon(b, config);
      beaconMap[lineId] = null;
      if (inCombat) run.beacons[lineId] = null;
      creditCoins(value, def?.name ?? b.defId, "beacon");
      return { ok: true, coinsGained: value, events };
    }
  }
  return { ok: false, error: "Item not found", events: [] };
}

export function sellBeacon(
  run: RunState,
  lineId: LineId,
): { ok: boolean; error?: string; coinsGained?: number; events: GameEvent[] } {
  const beaconMap = run.combat ? run.combat.beacons : run.beacons;
  const b = beaconMap[lineId];
  if (!b) return { ok: false, error: "No beacon in that slot", events: [] };
  return sellOwnedItem(run, "beacon", b.uid);
}

// --- Shop Forge & Great Magician System (v17 Task 27c) ---

export const FORGE_REROLL_COST = 6;

export interface ForgeSectionMeta {
  name: string;
  shortLabel: string;
  icon: string;
  description: string;
  targetMode: "instant" | "hand_piece" | "temper_piece" | "beacon" | "purify";
}

export const FORGE_SECTION_META: Readonly<
  Record<ForgeSectionKind, ForgeSectionMeta>
> = {
  pack_discount: {
    name: "Discounted Pack",
    shortLabel: "50% Pack",
    icon: "i-material-symbols-sell",
    description: "Open a random Booster Pack at half price.",
    targetMode: "instant",
  },
  incinerator: {
    name: "Incinerator",
    shortLabel: "Incinerator",
    icon: "i-material-symbols-local-fire-department",
    description: "Permanently destroy 1 piece from your Sample Hand and Bag.",
    targetMode: "hand_piece",
  },
  beacon_calibration: {
    name: "Beacon Calibration",
    shortLabel: "Calibrate",
    icon: "i-material-symbols-tune",
    description:
      "Add 1 upgrade step to a mounted non-maxed Beacon (up to 2 uses).",
    targetMode: "beacon",
  },
  beacon_enhancement: {
    name: "Beacon Enhancement",
    shortLabel: "Enhance",
    icon: "i-material-symbols-auto-fix-high",
    description: "Push a max-level Beacon beyond cap (Lv 4).",
    targetMode: "beacon",
  },
  piece_tempering: {
    name: "Piece Tempering",
    shortLabel: "Temper",
    icon: "i-material-symbols-hardware",
    description:
      "Add +8 Base or +2 Mult permanently to a Sample Hand piece (up to 3 uses).",
    targetMode: "temper_piece",
  },
  permanent_speed: {
    name: "Permanent Speed",
    shortLabel: "+5 Speed",
    icon: "i-material-symbols-sprint",
    description: "Permanently gain +5 Player Speed for the rest of the run.",
    targetMode: "instant",
  },
  duplicator: {
    name: "Duplicator",
    shortLabel: "Duplicate",
    icon: "i-material-symbols-content-copy",
    description: "Add an exact copy of a Sample Hand piece to your Bag.",
    targetMode: "hand_piece",
  },
  purifier: {
    name: "Purifier",
    shortLabel: "Purify",
    icon: "i-material-symbols-cleaning-services",
    description: "Strip a modifier tag from a Charm or Beacon.",
    targetMode: "purify",
  },
  blood_temper: {
    name: "Blood Temper",
    shortLabel: "Blood Temper",
    icon: "i-material-symbols-bloodtype",
    description:
      "Halve Max HP (rounded up) to permanently gain ×1.5 (1) or ×2.0 (2) global damage.",
    targetMode: "instant",
  },
  great_magician: {
    name: "Great Magician",
    shortLabel: "Magician",
    icon: "i-material-symbols-auto-awesome",
    description: "Pay $8 to cast the rolled arcane rite immediately.",
    targetMode: "instant",
  },
  drafting_table: {
    name: "Drafting Table",
    shortLabel: "Draft",
    icon: "i-material-symbols-architecture",
    description: "Upgrade the displayed Formation by +3 Levels.",
    targetMode: "instant",
  },
};

export const GREAT_MAGICIAN_SPELL_META: Readonly<
  Record<
    GreatMagicianSpellId,
    { name: string; description: string; icon: string }
  >
> = {
  convert_hand_engraving: {
    name: "Etch the Hand",
    description: "Apply 1 random standard Engraving to 4 random pieces.",
    icon: "i-material-symbols-surgical",
  },
  convert_hand_material: {
    name: "Transmute Hand",
    description: "Apply 1 random standard Material to 4 random pieces.",
    icon: "i-material-symbols-transform",
  },
  randomize_half_bag: {
    name: "Shuffle of Fate",
    description: "Transform 4 pieces randomly.",
    icon: "i-material-symbols-shuffle",
  },
  fill_trays: {
    name: "Full Satchel",
    description: "Fill all empty Trick slots and Volatile Tray slots randomly.",
    icon: "i-material-symbols-backpack",
  },
  create_rare_charm: {
    name: "Rare Conjuration",
    description: "Create 1 random unowned unlocked Rare Charm.",
    icon: "i-material-symbols-diamond",
  },
  create_everlasting_mythic: {
    name: "Eternal Mythic",
    description: "Create 1 random unowned Mythic Charm with Everlasting.",
    icon: "i-material-symbols-auto-awesome",
  },
  grand_duplication: {
    name: "Grand Duplication",
    description:
      "Add 3 exact copies of 1 random Sample Hand piece to your Bag.",
    icon: "i-material-symbols-library-add",
  },
  mosaic_surge: {
    name: "Mosaic Surge",
    description:
      "Install up to 2 random Tiles onto empty board cells (prefers unowned).",
    icon: "i-material-symbols-grid-view",
  },
  constellation_rite: {
    name: "Starry Rite",
    description:
      "Advance 4 distinct random non-maxed mounted Beacons by 1 upgrade step.",
    icon: "i-material-symbols-wb-twilight",
  },
  phantasm: {
    name: "Phantasm",
    description:
      "If 2+ Charms, destroy 1 random non-Everlasting Charm; copy 1 remaining Charm with no tag.",
    icon: "i-material-symbols-compare-arrows",
  },
  master_plan: {
    name: "Master Plan",
    description: "Upgrade all unlocked Formations by +1 Level.",
    icon: "i-material-symbols-map",
  },
};

function getStandardMaterials(): MaterialId[] {
  return Array.from(pieceUpgradeRegistry.values())
    .filter((u) => u.slot === "material" && !u.volatileOnly)
    .map((u) => u.id as MaterialId);
}

function getStandardEngravings(): EngravingId[] {
  return Array.from(pieceUpgradeRegistry.values())
    .filter((u) => u.slot === "engraving" && !u.volatileOnly)
    .map((u) => u.id as EngravingId);
}

function clonePieceExact(run: RunState, src: PieceInstance): PieceInstance {
  return {
    uid: createUid(run, "piece"),
    owner: src.owner,
    baseValue: src.baseValue,
    bonusBase: src.bonusBase,
    bonusMult: src.bonusMult,
    ...(src.jadeMult !== undefined ? { jadeMult: src.jadeMult } : {}),
    ...(src.wanderingBase !== undefined
      ? { wanderingBase: src.wanderingBase }
      : {}),
    ...(src.temperCount !== undefined ? { temperCount: src.temperCount } : {}),
    ...(src.material ? { material: src.material } : {}),
    ...(src.engraving ? { engraving: src.engraving } : {}),
    runtime: src.runtime
      ? (JSON.parse(JSON.stringify(src.runtime)) as PieceInstance["runtime"])
      : {},
  };
}

function syncPieceToBag(run: RunState, piece: PieceInstance): void {
  const bagPiece = run.permanentBag.find((p) => p.uid === piece.uid);
  if (!bagPiece || bagPiece === piece) return;
  bagPiece.material = piece.material;
  bagPiece.engraving = piece.engraving;
  bagPiece.bonusBase = piece.bonusBase;
  bagPiece.bonusMult = piece.bonusMult;
  bagPiece.jadeMult = piece.jadeMult;
  bagPiece.wanderingBase = piece.wanderingBase;
  bagPiece.temperCount = piece.temperCount;
}

function syncPieceToPreviewHand(run: RunState, piece: PieceInstance): void {
  const handPiece = run.shop?.previewHand.find((p) => p.uid === piece.uid);
  if (!handPiece || handPiece === piece) return;
  handPiece.material = piece.material;
  handPiece.engraving = piece.engraving;
  handPiece.bonusBase = piece.bonusBase;
  handPiece.bonusMult = piece.bonusMult;
  handPiece.jadeMult = piece.jadeMult;
  handPiece.wanderingBase = piece.wanderingBase;
  handPiece.temperCount = piece.temperCount;
}

function destroyPreviewHandPiece(run: RunState, pieceUid: string): boolean {
  const shop = run.shop;
  if (!shop) return false;
  const handIdx = shop.previewHand.findIndex((p) => p.uid === pieceUid);
  if (handIdx < 0) return false;
  shop.previewHand.splice(handIdx, 1);
  const bagIdx = run.permanentBag.findIndex((p) => p.uid === pieceUid);
  if (bagIdx >= 0) run.permanentBag.splice(bagIdx, 1);
  run.piecesDestroyedOrVanishedThisRun =
    (run.piecesDestroyedOrVanishedThisRun ?? 0) + 1;

  const shownUids = new Set(shop.previewHand.map((p) => p.uid));
  const candidates = run.permanentBag.filter((p) => !shownUids.has(p.uid));
  if (candidates.length > 0) {
    const replacement = pickRandom(candidates, run.rngState);
    if (replacement) shop.previewHand.splice(handIdx, 0, replacement);
  }
  return true;
}

function getNonMaxedMountedBeaconLines(run: RunState): LineId[] {
  const out: LineId[] = [];
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId];
    if (!b) continue;
    const def = getBeaconDef(b.defId);
    if (def && !isBeaconMaxed(b, def)) out.push(lineId);
  }
  return out;
}

function getEnhanceableMountedBeaconLines(run: RunState): LineId[] {
  const out: LineId[] = [];
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId];
    if (!b) continue;
    const def = getBeaconDef(b.defId);
    if (!def) continue;
    const lvl = getBeaconLevel(b);
    if (
      lvl === getBeaconMaxUpgradeLevel(def) &&
      lvl < getBeaconMaxEffectLevel(def)
    ) {
      out.push(lineId);
    }
  }
  return out;
}

function hasAnyPurifiableItem(run: RunState): boolean {
  if (run.charms.some((c) => isItemPurifiable(c, "charm"))) return true;
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId];
    if (b && isItemPurifiable(b, "beacon")) return true;
  }
  return false;
}

export function getForgeSlotBaseCost(
  run: RunState,
  slot: ForgeSlotState,
  piece?: PieceInstance | null,
): number {
  switch (slot.kind) {
    case "pack_discount":
      return slot.packPrice ?? 1;
    case "incinerator":
      return 4;
    case "beacon_calibration":
      return 3;
    case "beacon_enhancement":
      return 8;
    case "piece_tempering":
      return 2 + (piece?.temperCount ?? 0);
    case "permanent_speed":
      return 4 + (run.forgeSpeedPurchases ?? 0);
    case "duplicator":
      return 5;
    case "purifier":
      return 5;
    case "blood_temper":
      return 0;
    case "great_magician":
      return 8;
    case "drafting_table":
      return 3;
  }
}

export const FORGE_SECTION_WEIGHTS: Readonly<Record<ForgeSectionKind, number>> =
  {
    pack_discount: 10,
    permanent_speed: 15,
    incinerator: 5,
    piece_tempering: 20,
    duplicator: 10,
    beacon_calibration: 15,
    beacon_enhancement: 10,
    purifier: 10,
    blood_temper: 5,
    great_magician: 40,
    drafting_table: 15,
  };

export function getEligibleGreatMagicianSpells(
  run: RunState,
  excludeSpellIds: readonly GreatMagicianSpellId[] = [],
): Array<{ spellId: GreatMagicianSpellId; weight: number }> {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const unlocks = getUnlockStatus();
  const excluded = new Set(excludeSpellIds);
  const previewLen = run.shop?.previewHand.length ?? 0;
  const ownedIds = new Set(run.charms.map((c) => c.defId));
  const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? []);
  const out: Array<{ spellId: GreatMagicianSpellId; weight: number }> = [];

  const add = (spellId: GreatMagicianSpellId, weight: number, ok: boolean) => {
    if (ok && !excluded.has(spellId)) out.push({ spellId, weight });
  };

  add("convert_hand_engraving", 20, run.permanentBag.length >= 4);
  add("convert_hand_material", 20, run.permanentBag.length >= 4);
  add("randomize_half_bag", 15, run.permanentBag.length >= 4);
  add(
    "fill_trays",
    10,
    run.tricks.length < config.trickCap ||
      run.volatileTray.length <
        getVolatileTrayCap({ charms: run.charms }, config),
  );
  add("grand_duplication", 15, previewLen > 0);
  add("master_plan", 15, getUnlockedFormations(run).length > 0);
  add(
    "phantasm",
    14,
    (run.charms.length === 1 && config.charmCap >= 2) ||
      (run.charms.length >= 2 && run.charms.some((c) => canDestroyCharm(c))),
  );
  if (run.charms.length < config.charmCap && unlocks.areMythicsUnlocked()) {
    const mythicExists = Array.from(charmRegistry.values()).some(
      (d) =>
        d.rarity === "mythic" && !ownedIds.has(d.id) && !setExcluded.has(d.id),
    );
    add("create_everlasting_mythic", 1, mythicExists);
  }

  return out;
}

function rollGreatMagicianSpell(
  run: RunState,
  excludeSpellIds: readonly GreatMagicianSpellId[] = [],
): GreatMagicianSpellId | null {
  const pool = getEligibleGreatMagicianSpells(run, excludeSpellIds);
  if (pool.length === 0) return null;
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let r = nextFloat(run.rngState) * total;
  for (const entry of pool) {
    if (r < entry.weight) return entry.spellId;
    r -= entry.weight;
  }
  return pool[pool.length - 1]!.spellId;
}

export function rollForgeSlot(
  run: RunState,
  excludeKinds: readonly ForgeSectionKind[] = [],
  excludeSpellIds: readonly GreatMagicianSpellId[] = [],
  excludeFormationIds: readonly FormationId[] = [],
): ForgeSlotState | null {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const excluded = new Set(excludeKinds);
  const previewLen = run.shop?.previewHand.length ?? 0;
  const eligible: Array<{ kind: ForgeSectionKind; weight: number }> = [];

  const addIfEligible = (kind: ForgeSectionKind, ok: boolean) => {
    if (ok && !excluded.has(kind)) {
      const weight = FORGE_SECTION_WEIGHTS[kind];
      if (weight > 0) eligible.push({ kind, weight });
    }
  };

  addIfEligible("pack_discount", true);
  addIfEligible("incinerator", previewLen > 0);
  addIfEligible(
    "beacon_calibration",
    getNonMaxedMountedBeaconLines(run).length >= 1,
  );
  addIfEligible(
    "beacon_enhancement",
    getEnhanceableMountedBeaconLines(run).length >= 1,
  );
  addIfEligible("piece_tempering", previewLen > 0);
  addIfEligible("permanent_speed", true);
  addIfEligible("duplicator", previewLen > 0);
  addIfEligible(
    "purifier",
    run.difficultyTier >= 4 && hasAnyPurifiableItem(run),
  );
  addIfEligible(
    "blood_temper",
    (run.bloodTemperStacks ?? 0) < 2 && run.playerMaxHp > 2,
  );
  addIfEligible(
    "great_magician",
    getEligibleGreatMagicianSpells(run, excludeSpellIds).length >= 1,
  );
  const unlockedFormations = getUnlockedFormations(run);
  const availableFormations = unlockedFormations.filter(
    (id) => !excludeFormationIds.includes(id),
  );
  addIfEligible("drafting_table", availableFormations.length >= 1);

  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, entry) => sum + entry.weight, 0);
  let r = nextFloat(run.rngState) * total;
  let kind = eligible[eligible.length - 1]!.kind;
  for (const entry of eligible) {
    if (r < entry.weight) {
      kind = entry.kind;
      break;
    }
    r -= entry.weight;
  }
  const slot: ForgeSlotState = {
    uid: createUid(run, "forge"),
    kind,
    usedCount: 0,
    maxUses:
      kind === "piece_tempering" ? 3 : kind === "beacon_calibration" ? 2 : 1,
    rerolled: false,
  };

  if (kind === "pack_discount") {
    const pk = pickRandom(ALL_PACK_KINDS, run.rngState) ?? "piece";
    slot.packKind = pk;
    slot.packPrice = Math.max(1, Math.floor(config.shop.packPrices[pk] / 2));
  } else if (kind === "great_magician") {
    slot.spellId =
      rollGreatMagicianSpell(run, excludeSpellIds) ?? "convert_hand_material";
  } else if (kind === "drafting_table") {
    slot.formationId =
      pickRandom(availableFormations, run.rngState) ??
      unlockedFormations[0] ??
      "vertical";
  }

  return slot;
}

export function rerollForgeSlots(run: RunState): {
  ok: boolean;
  error?: string;
} {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  if (
    run.shop.openPack ||
    run.shop.pendingTileDefId ||
    run.shop.pendingBeaconDefId
  ) {
    return { ok: false, error: "Finish current shop action first" };
  }
  if (run.shop.forgeRerolled)
    return { ok: false, error: "Forge already rerolled" };

  const targetIndices = run.shop.forgeSlots
    .map((s, idx) => (s.usedCount === 0 ? idx : -1))
    .filter((idx) => idx >= 0);
  if (targetIndices.length === 0)
    return { ok: false, error: "All Forge slots already used" };
  if (run.coins < FORGE_REROLL_COST)
    return { ok: false, error: "Not enough $" };

  const keptSlots = run.shop.forgeSlots.filter(
    (_, i) => !targetIndices.includes(i),
  );
  const oldNonRepeatableKinds = run.shop.forgeSlots
    .filter((s) => s.kind !== "great_magician" && s.kind !== "drafting_table")
    .map((s) => s.kind);
  const oldSpellIds = run.shop.forgeSlots
    .filter(
      (s): s is ForgeSlotState & { spellId: GreatMagicianSpellId } =>
        s.kind === "great_magician" && Boolean(s.spellId),
    )
    .map((s) => s.spellId);
  const oldFormationIds = run.shop.forgeSlots
    .filter(
      (s): s is ForgeSlotState & { formationId: FormationId } =>
        s.kind === "drafting_table" && Boolean(s.formationId),
    )
    .map((s) => s.formationId);

  const replacements = new Map<number, ForgeSlotState>();
  const pickedNewKinds: ForgeSectionKind[] = [];
  const pickedNewSpellIds: GreatMagicianSpellId[] = [];
  const pickedNewFormationIds: FormationId[] = [];

  for (const idx of targetIndices) {
    const excludeKinds: ForgeSectionKind[] = [
      ...oldNonRepeatableKinds,
      ...pickedNewKinds.filter(
        (k) => k !== "great_magician" && k !== "drafting_table",
      ),
    ];
    const excludeSpells: GreatMagicianSpellId[] = [
      ...oldSpellIds,
      ...pickedNewSpellIds,
    ];
    const excludeFormations: FormationId[] = [
      ...oldFormationIds,
      ...pickedNewFormationIds,
    ];
    let replacement = rollForgeSlot(
      run,
      excludeKinds,
      excludeSpells,
      excludeFormations,
    );
    if (!replacement) {
      // Fallback: still enforce no duplicate non-repeatable kind, magician spell, or formation against kept/new slots
      const hardExcludeKinds: ForgeSectionKind[] = [
        ...keptSlots
          .filter(
            (s) => s.kind !== "great_magician" && s.kind !== "drafting_table",
          )
          .map((s) => s.kind),
        ...pickedNewKinds.filter(
          (k) => k !== "great_magician" && k !== "drafting_table",
        ),
      ];
      const hardExcludeSpells: GreatMagicianSpellId[] = [
        ...keptSlots
          .filter(
            (s): s is ForgeSlotState & { spellId: GreatMagicianSpellId } =>
              s.kind === "great_magician" && Boolean(s.spellId),
          )
          .map((s) => s.spellId),
        ...pickedNewSpellIds,
      ];
      const hardExcludeFormations: FormationId[] = [
        ...keptSlots
          .filter(
            (s): s is ForgeSlotState & { formationId: FormationId } =>
              s.kind === "drafting_table" && Boolean(s.formationId),
          )
          .map((s) => s.formationId),
        ...pickedNewFormationIds,
      ];
      replacement = rollForgeSlot(
        run,
        hardExcludeKinds,
        hardExcludeSpells,
        hardExcludeFormations,
      );
    }
    if (!replacement)
      return { ok: false, error: "No other Forge options available" };
    replacement.rerolled = true;
    replacements.set(idx, replacement);
    pickedNewKinds.push(replacement.kind);
    if (replacement.spellId) pickedNewSpellIds.push(replacement.spellId);
    if (replacement.formationId) {
      pickedNewFormationIds.push(replacement.formationId);
    }
  }

  run.coins -= FORGE_REROLL_COST;
  run.coinsSpent += FORGE_REROLL_COST;
  run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + FORGE_REROLL_COST;
  run.shop.forgeRerolled = true;
  for (const [idx, replacement] of replacements) {
    run.shop.forgeSlots[idx] = replacement;
  }
  return { ok: true };
}

function executeGreatMagicianSpell(
  run: RunState,
  spellId: GreatMagicianSpellId,
): {
  ok: boolean;
  error?: string;
  message?: string;
  randomizedPieces?: { before: PieceInstance; after: PieceInstance }[];
} {
  const config = getEffectiveConfig(run.difficultyTier, run.setId);
  const unlocks = getUnlockStatus();
  const shop = run.shop!;
  const stdEngs = getStandardEngravings();
  const stdMats = getStandardMaterials();

  switch (spellId) {
    case "convert_hand_engraving": {
      const count = Math.min(4, run.permanentBag.length);
      if (count <= 0) return { ok: false, error: "Not enough pieces in Bag" };
      const eng = pickRandom(stdEngs, run.rngState);
      if (!eng) return { ok: false, error: "No standard Engravings available" };
      const targets = shuffleInPlace([...run.permanentBag], run.rngState).slice(
        0,
        count,
      );
      const randomizedPieces: {
        before: PieceInstance;
        after: PieceInstance;
      }[] = [];
      for (const p of targets) {
        const before: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        applyEngravingToPiece(p, eng);
        syncPieceToPreviewHand(run, p);
        const after: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        randomizedPieces.push({ before, after });
      }
      run.engravingImbuesThisRun = (run.engravingImbuesThisRun ?? 0) + count;
      return {
        ok: true,
        message: `Etched ${count} Bag piece${count === 1 ? "" : "s"} with ${getPieceUpgrade(eng)?.name ?? eng}`,
        randomizedPieces,
      };
    }
    case "convert_hand_material": {
      const count = Math.min(4, run.permanentBag.length);
      if (count <= 0) return { ok: false, error: "Not enough pieces in Bag" };
      const mat = pickRandom(stdMats, run.rngState);
      if (!mat) return { ok: false, error: "No standard Materials available" };
      const targets = shuffleInPlace([...run.permanentBag], run.rngState).slice(
        0,
        count,
      );
      const randomizedPieces: {
        before: PieceInstance;
        after: PieceInstance;
      }[] = [];
      for (const p of targets) {
        const before: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        applyMaterialToPiece(p, mat);
        syncPieceToPreviewHand(run, p);
        const after: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        randomizedPieces.push({ before, after });
      }
      return {
        ok: true,
        message: `Transmuted ${count} Bag piece${count === 1 ? "" : "s"} to ${getPieceUpgrade(mat)?.name ?? mat}`,
        randomizedPieces,
      };
    }
    case "randomize_half_bag": {
      const count = Math.min(4, run.permanentBag.length);
      if (count <= 0) return { ok: false, error: "Not enough pieces in Bag" };
      const targets = shuffleInPlace([...run.permanentBag], run.rngState).slice(
        0,
        count,
      );
      const randomizedPieces: {
        before: PieceInstance;
        after: PieceInstance;
      }[] = [];
      for (const p of targets) {
        const before: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        const roll = nextFloat(run.rngState);
        if (roll < 0.1) {
          p.material = undefined;
          p.jadeMult = 0;
          p.engraving = undefined;
          p.wanderingBase = 0;
        } else if (roll < 0.4) {
          const engPool = stdEngs.filter((e) => e !== p.engraving);
          const eng = pickRandom(engPool, run.rngState);
          if (eng) applyEngravingToPiece(p, eng);
        } else if (roll < 0.7) {
          const matPool = stdMats.filter((m) => m !== p.material);
          const mat = pickRandom(matPool, run.rngState);
          if (mat) applyMaterialToPiece(p, mat);
        } else {
          const matPool = stdMats.filter((m) => m !== p.material);
          const mat = pickRandom(matPool, run.rngState);
          if (mat) applyMaterialToPiece(p, mat);
          const engPool = stdEngs.filter((e) => e !== p.engraving);
          const eng = pickRandom(engPool, run.rngState);
          if (eng) applyEngravingToPiece(p, eng);
        }
        syncPieceToPreviewHand(run, p);
        const after: PieceInstance = {
          ...p,
          runtime: p.runtime ? { ...p.runtime } : undefined,
        };
        randomizedPieces.push({ before, after });
      }
      return {
        ok: true,
        message: `Randomized ${targets.length} Bag piece${targets.length === 1 ? "" : "s"}`,
        randomizedPieces,
      };
    }
    case "fill_trays": {
      const allTricks = Array.from(trickRegistry.values());
      while (run.tricks.length < config.trickCap && allTricks.length > 0) {
        const t = pickRandom(allTricks, run.rngState);
        if (!t) break;
        run.tricks.push({
          uid: createUid(run, "trick"),
          defId: t.id,
          paidCost: 0,
          runtime: {},
        });
      }
      const volCap = getVolatileTrayCap({ charms: run.charms }, config);
      while (run.volatileTray.length < volCap) {
        run.volatileTray.push(
          createVolatilePiece(run, config, { rngState: run.rngState }),
        );
      }
      return { ok: true, message: "Filled empty Trick & Volatile Tray slots" };
    }
    case "create_rare_charm": {
      if (run.charms.length >= config.charmCap)
        return { ok: false, error: "Charm slots full" };
      const ownedIds = new Set(run.charms.map((c) => c.defId));
      const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? []);
      const pool = Array.from(charmRegistry.values()).filter(
        (d) =>
          d.rarity === "rare" &&
          unlocks.isCharmUnlocked(d.id) &&
          !ownedIds.has(d.id) &&
          !setExcluded.has(d.id),
      );
      const def = pickRandom(pool, run.rngState);
      if (!def) return { ok: false, error: "No unowned Rare Charms available" };
      run.charms.push({
        uid: createUid(run, "charm"),
        defId: def.id,
        paidCost: 0,
        runtime: def.initRuntime ? def.initRuntime() : {},
      });
      run.maxCharmsHeldThisRun = Math.max(
        run.maxCharmsHeldThisRun ?? 0,
        run.charms.length,
      );
      return { ok: true, message: `Conjured ${def.name}` };
    }
    case "create_everlasting_mythic": {
      if (!unlocks.areMythicsUnlocked())
        return { ok: false, error: "Mythics not unlocked" };
      if (run.charms.length >= config.charmCap)
        return { ok: false, error: "Charm slots full" };
      const ownedIds = new Set(run.charms.map((c) => c.defId));
      const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? []);
      const pool = Array.from(charmRegistry.values()).filter(
        (d) =>
          d.rarity === "mythic" &&
          !ownedIds.has(d.id) &&
          !setExcluded.has(d.id),
      );
      const def = pickRandom(pool, run.rngState);
      if (!def)
        return { ok: false, error: "No unowned Mythic Charms available" };
      run.charms.push({
        uid: createUid(run, "charm"),
        defId: def.id,
        paidCost: 0,
        charmTag: "everlasting",
        runtime: def.initRuntime ? def.initRuntime() : {},
      });
      run.maxCharmsHeldThisRun = Math.max(
        run.maxCharmsHeldThisRun ?? 0,
        run.charms.length,
      );
      return { ok: true, message: `Conjured Everlasting ${def.name}` };
    }
    case "grand_duplication": {
      if (shop.previewHand.length === 0)
        return { ok: false, error: "Sample Hand is empty" };
      const src = pickRandom(shop.previewHand, run.rngState);
      if (!src) return { ok: false, error: "No piece found" };
      run.permanentBag.push(clonePieceExact(run, src));
      run.permanentBag.push(clonePieceExact(run, src));
      run.permanentBag.push(clonePieceExact(run, src));
      return { ok: true, message: "Added 3 exact copies to your Bag" };
    }
    case "mosaic_surge": {
      const emptyCells: CellIndex[] = [];
      for (let i = 0; i < 9; i++) {
        if (run.tiles[i] === null) emptyCells.push(i as CellIndex);
      }
      if (emptyCells.length === 0)
        return { ok: false, error: "No empty Tile cells" };
      shuffleInPlace(emptyCells, run.rngState);
      const installedIds = new Set(
        run.tiles.filter(Boolean).map((t) => t!.defId),
      );
      const allTiles = Array.from(tileRegistry.values());
      const toInstall = Math.min(2, emptyCells.length);
      for (let i = 0; i < toInstall; i++) {
        const freshPool = allTiles.filter((t) => !installedIds.has(t.id));
        const pool = freshPool.length > 0 ? freshPool : allTiles;
        const def = pickRandom(pool, run.rngState);
        if (!def) break;
        const cell = emptyCells[i]!;
        run.tiles[cell] = {
          uid: createUid(run, "tile"),
          defId: def.id,
          runtime: buildTileRuntimeForCell(def, cell, run.rngState),
        };
        installedIds.add(def.id);
      }
      run.tilesInstalledThisRun = true;
      return {
        ok: true,
        message: `Installed ${toInstall} Tile${toInstall === 1 ? "" : "s"}`,
      };
    }
    case "constellation_rite": {
      const nonMaxed = getNonMaxedMountedBeaconLines(run);
      if (nonMaxed.length < 4)
        return { ok: false, error: "Need at least 4 non-maxed Beacons" };
      shuffleInPlace(nonMaxed, run.rngState);
      const chosen = nonMaxed.slice(0, 4);
      for (const lineId of chosen) {
        const b = run.beacons[lineId];
        const def = b ? getBeaconDef(b.defId) : undefined;
        if (b && def) addBeaconUpgradeStep(b, def);
      }
      return { ok: true, message: "Advanced 4 Beacons by 1 upgrade step" };
    }
    case "phantasm": {
      const eligible =
        (run.charms.length === 1 && config.charmCap >= 2) ||
        (run.charms.length >= 2 && run.charms.some((c) => canDestroyCharm(c)));
      if (!eligible) return { ok: false, error: "Phantasm conditions not met" };

      if (run.charms.length >= 2) {
        const destructible = run.charms.filter((c) => canDestroyCharm(c));
        const victim = pickRandom(destructible, run.rngState);
        if (victim) {
          const vIdx = run.charms.findIndex((c) => c.uid === victim.uid);
          if (vIdx >= 0) run.charms.splice(vIdx, 1);
        }
      }
      if (run.charms.length === 0 || run.charms.length >= config.charmCap) {
        return { ok: true, message: "Phantasm resolved" };
      }
      const source = pickRandom(run.charms, run.rngState);
      if (!source) return { ok: true, message: "Phantasm resolved" };
      const copyDef = getCharmDef(source.defId);
      run.charms.push({
        uid: createUid(run, "charm"),
        defId: source.defId,
        paidCost: 0,
        runtime: source.runtime
          ? (JSON.parse(JSON.stringify(source.runtime)) as Record<
              string,
              import("./types").JsonValue
            >)
          : copyDef?.initRuntime
            ? copyDef.initRuntime()
            : {},
      });
      run.maxCharmsHeldThisRun = Math.max(
        run.maxCharmsHeldThisRun ?? 0,
        run.charms.length,
      );
      return {
        ok: true,
        message: `Copied ${copyDef?.name ?? source.defId} (no modifier)`,
      };
    }
    case "master_plan": {
      const unlocked = getUnlockedFormations(run);
      ensureRunFormations(run);
      for (const fId of unlocked) {
        upgradeFormation(run, fId, { triggerDraftingMastery: false });
      }
      // Master Plan triggers Drafting Mastery ONCE (not once per Formation).
      triggerDraftingMastery(run);
      return {
        ok: true,
        message: `Upgraded all ${unlocked.length} unlocked Formations by +1 Level`,
      };
    }
  }
}

export function useForgeSlot(
  run: RunState,
  slotIndex: number,
  payload: ForgeUsePayload = {},
): {
  ok: boolean;
  error?: string;
  message?: string;
  randomizedPieces?: { before: PieceInstance; after: PieceInstance }[];
} {
  if (run.phase !== "SHOP" || !run.shop)
    return { ok: false, error: "Not in shop" };
  if (
    run.shop.openPack ||
    run.shop.pendingTileDefId ||
    run.shop.pendingBeaconDefId
  ) {
    return { ok: false, error: "Finish current shop action first" };
  }
  const slot = run.shop.forgeSlots[slotIndex];
  if (!slot) return { ok: false, error: "Invalid Forge slot" };
  if (slot.usedCount >= slot.maxUses)
    return { ok: false, error: "Forge slot depleted" };

  const config = getEffectiveConfig(run.difficultyTier, run.setId);

  const charge = (cost: number) => {
    if (cost <= 0) return;
    run.coins -= cost;
    run.coinsSpent += cost;
    run.shop!.spentThisVisit = (run.shop!.spentThisVisit ?? 0) + cost;
  };
  const markUsed = () => {
    slot.usedCount += 1;
    run.shop!.purchasesMade += 1;
    run.shop!.consecutiveRerolls = 0;
  };

  switch (slot.kind) {
    case "pack_discount": {
      const pk = slot.packKind ?? "piece";
      const price =
        slot.packPrice ??
        Math.max(1, Math.floor(config.shop.packPrices[pk] / 2));
      return openPackOffer(run, pk, price, slot.uid, () => {
        slot.usedCount += 1;
      });
    }
    case "incinerator": {
      const cost = 4;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      if (!payload.pieceUid)
        return { ok: false, error: "Select a Sample Hand piece" };
      if (!destroyPreviewHandPiece(run, payload.pieceUid)) {
        return { ok: false, error: "Piece not found in Sample Hand" };
      }
      charge(cost);
      markUsed();
      return { ok: true, message: "Incinerated 1 piece" };
    }
    case "beacon_calibration": {
      const cost = 3;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      if (!payload.targetBeaconLine)
        return { ok: false, error: "Select a mounted Beacon" };
      const b = run.beacons[payload.targetBeaconLine];
      const def = b ? getBeaconDef(b.defId) : undefined;
      if (!b || !def) return { ok: false, error: "No Beacon in that slot" };
      if (isBeaconMaxed(b, def))
        return { ok: false, error: "Beacon is already max upgrade level" };
      charge(cost);
      const step = addBeaconUpgradeStep(b, def);
      markUsed();
      return {
        ok: true,
        message: step.upgraded
          ? `${def.name} reached Lv ${step.newLevel}!`
          : `${def.name} +1 step (${step.progress}/${step.required})`,
      };
    }
    case "beacon_enhancement": {
      const cost = 8;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      if (!payload.targetBeaconLine)
        return { ok: false, error: "Select a max-level Beacon" };
      const b = run.beacons[payload.targetBeaconLine];
      const def = b ? getBeaconDef(b.defId) : undefined;
      if (!b || !def) return { ok: false, error: "No Beacon in that slot" };
      const lvl = getBeaconLevel(b);
      const maxEff = getBeaconMaxEffectLevel(def);
      if (lvl !== getBeaconMaxUpgradeLevel(def) || lvl >= maxEff) {
        return {
          ok: false,
          error: "Beacon must be at max upgrade level (not yet enhanced)",
        };
      }
      charge(cost);
      b.level = maxEff;
      b.upgradeProgress = 0;
      markUsed();
      return { ok: true, message: `${def.name} enhanced to Lv ${maxEff}!` };
    }
    case "piece_tempering": {
      if (!payload.pieceUid)
        return { ok: false, error: "Select a Sample Hand piece" };
      if (payload.temperMode !== "base" && payload.temperMode !== "mult") {
        return { ok: false, error: "Choose +8 Base or +2 Mult" };
      }
      const piece = run.shop.previewHand.find(
        (p) => p.uid === payload.pieceUid,
      );
      if (!piece) return { ok: false, error: "Piece not found in Sample Hand" };
      const cost = 2 + (piece.temperCount ?? 0);
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      charge(cost);
      if (payload.temperMode === "base") {
        piece.bonusBase += 8;
      } else {
        piece.bonusMult += 2;
      }
      piece.temperCount = (piece.temperCount ?? 0) + 1;
      syncPieceToBag(run, piece);
      markUsed();
      return {
        ok: true,
        message:
          payload.temperMode === "base"
            ? "Tempered +8 Base"
            : "Tempered +2 Mult",
      };
    }
    case "permanent_speed": {
      const cost = 4 + (run.forgeSpeedPurchases ?? 0);
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      charge(cost);
      run.forgeSpeedBonus = (run.forgeSpeedBonus ?? 0) + 5;
      run.forgeSpeedPurchases = (run.forgeSpeedPurchases ?? 0) + 1;
      markUsed();
      return { ok: true, message: "Gained +5 permanent Player Speed" };
    }
    case "duplicator": {
      const cost = 5;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      if (!payload.pieceUid)
        return { ok: false, error: "Select a Sample Hand piece" };
      const src = run.shop.previewHand.find((p) => p.uid === payload.pieceUid);
      if (!src) return { ok: false, error: "Piece not found in Sample Hand" };
      charge(cost);
      run.permanentBag.push(clonePieceExact(run, src));
      markUsed();
      return { ok: true, message: "Duplicated piece into Bag" };
    }
    case "purifier": {
      const cost = 5;
      if (run.difficultyTier < 4)
        return { ok: false, error: "Requires Difficulty Lv 4+" };
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      if (!payload.purifyKind || !payload.purifyUid) {
        return { ok: false, error: "Select a tagged Charm or Beacon" };
      }
      if (payload.purifyKind === "charm") {
        const charm = run.charms.find((c) => c.uid === payload.purifyUid);
        if (!charm || !isItemPurifiable(charm, "charm")) {
          return { ok: false, error: "Charm is not purifiable" };
        }
        charge(cost);
        delete charm.charmTag;
        markUsed();
        return { ok: true, message: "Purified Charm tag" };
      }
      let targetBeacon: (typeof run.beacons)[LineId] = null;
      for (const lineId of LINE_ORDER) {
        const b = run.beacons[lineId];
        if (b && b.uid === payload.purifyUid) {
          targetBeacon = b;
          break;
        }
      }
      if (!targetBeacon || !isItemPurifiable(targetBeacon, "beacon")) {
        return { ok: false, error: "Beacon is not purifiable" };
      }
      charge(cost);
      delete targetBeacon.beaconTag;
      markUsed();
      return { ok: true, message: "Purified Beacon tag" };
    }
    case "blood_temper": {
      if ((run.bloodTemperStacks ?? 0) >= 2)
        return { ok: false, error: "Blood Temper maxed" };
      if (run.playerMaxHp <= 2) return { ok: false, error: "Max HP too low" };
      run.playerMaxHp = Math.ceil(run.playerMaxHp / 2);
      run.playerHp = Math.min(run.playerHp, run.playerMaxHp);
      run.bloodTemperStacks = Math.min(2, (run.bloodTemperStacks ?? 0) + 1);
      markUsed();
      return {
        ok: true,
        message: `Blood Temper stack ${run.bloodTemperStacks} (×${run.bloodTemperStacks >= 2 ? "2.0" : "1.5"})`,
      };
    }
    case "great_magician": {
      const cost = 8;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      const spellId = slot.spellId;
      if (!spellId) return { ok: false, error: "No spell rolled" };
      const res = executeGreatMagicianSpell(run, spellId);
      if (!res.ok) return res;
      charge(cost);
      markUsed();
      return res;
    }
    case "drafting_table": {
      const cost = 3;
      if (run.coins < cost) return { ok: false, error: "Not enough $" };
      const fId = slot.formationId;
      if (!fId || !FORMATIONS[fId]) {
        return { ok: false, error: "No Formation rolled" };
      }
      charge(cost);
      const nextLvl = upgradeFormation(run, fId, { levels: 3 });
      markUsed();
      return {
        ok: true,
        message: `${FORMATIONS[fId].name} reached Lv ${nextLvl}!`,
      };
    }
  }
}
