import { getSetDef } from '../data/sets'
import { getEffectiveConfig, type GameConfig } from './config'
import { getDevCheats, getUnlockStatus } from './devCheats'
import {
  addBeaconUpgradeStep,
  areBeaconTagsMergeCompatible,
  canSellCharm,
  canSellOrMoveBeacon,
  createPieceInstance,
  createUid,
  createVolatilePiece,
  getSellValueForBeacon,
  getSellValueForCharm,
  getSellValueForTrick,
  getSellValueForVolatile,
  getVolatileTrayCap,
  isBeaconMaxed,
  isCharmActive,
  resolveMergedBeaconTag
} from './effects'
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
  type TrickGroup
} from './factories'
import { nextFloat, nextInt, pickRandom, shuffleInPlace } from './rng'
import {
  LINE_ORDER,
  type BeaconTag,
  type CellIndex,
  type CharmTag,
  type EngravingId,
  type GameEvent,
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
  type VolatileId
} from './types'

/**
 * V5 Rule 6A: Single-roll mutually exclusive difficulty tag distribution (25% per active tag).
 */
export function rollCharmTag(run: RunState, config: GameConfig): CharmTag | undefined {
  const everlastingEnabled = config.everlastingEnabled && !getDevCheats().disableEverlasting
  if (!everlastingEnabled && !config.rentalEnabled) return undefined
  const r = nextFloat(run.rngState)
  if (everlastingEnabled && config.rentalEnabled) {
    if (r < 0.25) return 'everlasting'
    if (r < 0.5) return 'rental'
    return undefined
  }
  if (everlastingEnabled && r < 0.25) return 'everlasting'
  if (config.rentalEnabled && r < 0.25) return 'rental'
  return undefined
}

export function rollBeaconTag(run: RunState, config: GameConfig): BeaconTag | undefined {
  if (!config.anchoringEnabled && !config.fragileEnabled) return undefined
  const r = nextFloat(run.rngState)
  if (config.anchoringEnabled && config.fragileEnabled) {
    if (r < 0.25) return 'anchoring'
    if (r < 0.5) return 'fragile'
    return undefined
  }
  if (config.anchoringEnabled && r < 0.25) return 'anchoring'
  if (config.fragileEnabled && r < 0.25) return 'fragile'
  return undefined
}

export interface ItemRarityWeights {
  common: number
  uncommon: number
  rare: number
}

export function getEffectiveRarityWeights(
  run: RunState,
  opts?: { isRareCharmPack?: boolean }
): ItemRarityWeights {
  const shop = getEffectiveConfig(run.difficultyTier, run.setId).shop
  const hasRabbitsFoot = run.charms.some(c => c.defId === 'rabbits_foot' && !c.locked)
  if (opts?.isRareCharmPack) {
    return hasRabbitsFoot
      ? shop.rareCharmPackRabbitsFootWeights
      : shop.rareCharmPackItemRarityWeights
  }
  return hasRabbitsFoot
    ? shop.rabbitsFootItemRarityWeights
    : shop.itemRarityWeights
}

export function pickWeightedByItemRarity<T extends { id: string; rarity: Rarity }>(
  run: RunState,
  pool: readonly T[],
  weights: ItemRarityWeights,
  extraItemWeightFn?: (item: T) => number
): T | null {
  const eligible = pool.filter(item => item.rarity !== 'mythic' && item.rarity !== 'cursed')
  if (eligible.length === 0) return null
  let total = 0
  const itemWeights = eligible.map(item => {
    const baseW = item.rarity === 'common'
      ? weights.common
      : item.rarity === 'uncommon'
        ? weights.uncommon
        : weights.rare
    const w = Math.max(0, baseW * (extraItemWeightFn?.(item) ?? 1))
    total += w
    return w
  })
  if (total <= 0) return pickRandom(eligible, run.rngState)
  let r = nextFloat(run.rngState) * total
  for (let i = 0; i < eligible.length; i++) {
    const w = itemWeights[i]!
    if (r < w) return eligible[i]!
    r -= w
  }
  return eligible[eligible.length - 1] ?? null
}

function hasSignalRegistry(run: RunState): boolean {
  return run.charms.some(c => getCharmDef(c.defId)?.signalRegistryBoost && !c.locked)
}

function getNonMaxedOwnedBeaconIds(run: RunState): Set<string> {
  const set = new Set<string>()
  for (const lineId of LINE_ORDER) {
    const b = run.beacons[lineId]
    if (!b) continue
    const def = getBeaconDef(b.defId)
    if (def && !isBeaconMaxed(b, def)) set.add(def.id)
  }
  return set
}

function pickDistinctByRarity<T extends { id: string; rarity: Rarity }>(
  run: RunState,
  pool: readonly T[],
  count: number,
  beaconBoostIds?: ReadonlySet<string>,
  weightsOverride?: ItemRarityWeights
): T[] {
  const remaining = pool.filter(item => item.rarity !== 'mythic' && item.rarity !== 'cursed')
  const picked: T[] = []
  const weights = weightsOverride ?? getEffectiveRarityWeights(run)
  const boostFn = beaconBoostIds && beaconBoostIds.size > 0
    ? (item: T) => (beaconBoostIds.has(item.id) ? 4 : 1)
    : undefined
  while (picked.length < count && remaining.length > 0) {
    const chosen = pickWeightedByItemRarity(run, remaining, weights, boostFn)
    if (!chosen) break
    picked.push(chosen)
    const idx = remaining.findIndex(item => item.id === chosen.id)
    if (idx >= 0) remaining.splice(idx, 1)
  }
  return picked
}

export function getShopRerollCost(run: RunState): number {
  if (run.bankedFreeRerolls > 0) return 0
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const hasCouponBook = run.charms.some(c => c.defId === 'coupon_book' && !c.locked)
  const rawBase = hasCouponBook
    ? Math.min(3, config.economy.baseRerollCost)
    : config.economy.baseRerollCost
  const base = Math.max(1, rawBase - run.wholesaleDiscounts)
  const used = run.shop?.rerollsUsed ?? 0
  return base + used * config.economy.rerollIncrement
}

function pickOfferForKind(
  run: RunState,
  kind: 'charm' | 'beacon',
  forceRare: boolean,
  excludedCharmIds?: ReadonlySet<string>
): ShopItemOffer | null {
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const unlocks = getUnlockStatus()
  const weights = getEffectiveRarityWeights(run)

  if (kind === 'charm') {
    const ownedIds = new Set(run.charms.map(c => c.defId))
    const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? [])
    const all = Array.from(charmRegistry.values()).filter(d =>
      d.rarity !== 'mythic'
      && unlocks.isCharmUnlocked(d.id)
      && (!ownedIds.has(d.id) || Boolean(d.allowDuplicates))
      && !excludedCharmIds?.has(d.id)
      && !setExcluded.has(d.id)
    )
    const rarePool = forceRare ? all.filter(d => d.rarity === 'rare') : []
    const def = rarePool.length > 0
      ? pickRandom(rarePool, run.rngState)
      : pickWeightedByItemRarity(run, all, weights)
    if (!def) return null
    const charmTag = rollCharmTag(run, config)
    const price = charmTag === 'rental'
      ? Math.max(1, Math.floor(def.cost / 2))
      : Math.max(1, def.cost)
    return {
      uid: createUid(run, 'offer'),
      kind: 'charm',
      defId: def.id,
      price,
      rarity: def.rarity,
      sold: false,
      ...(charmTag ? { charmTag } : {})
    }
  } else {
    const all = Array.from(beaconRegistry.values()).filter(d => unlocks.isBeaconUnlocked(d.id))
    const boostIds = hasSignalRegistry(run) ? getNonMaxedOwnedBeaconIds(run) : new Set<string>()
    const boostFn = boostIds.size > 0
      ? (item: { id: string }) => (boostIds.has(item.id) ? 4 : 1)
      : undefined
    const rarePool = forceRare ? all.filter(d => d.rarity === 'rare') : []
    const def = rarePool.length > 0
      ? pickWeightedByItemRarity(run, rarePool, weights, boostFn)
      : pickWeightedByItemRarity(run, all, weights, boostFn)
    if (!def) return null
    const beaconTag = rollBeaconTag(run, config)
    return {
      uid: createUid(run, 'offer'),
      kind: 'beacon',
      defId: def.id,
      price: Math.max(1, def.cost),
      rarity: def.rarity,
      sold: false,
      ...(beaconTag ? { beaconTag } : {})
    }
  }
}

/**
 * Two-step Trick roll (V4 Rule 3.6):
 * 50% Utility Tricks / 25% Material Imbues / 25% Engraving Imbues.
 */
function rollShopTrickOffer(run: RunState): ShopItemOffer | null {
  const groupRoll = nextInt(run.rngState, 4) // 0,1 = utility, 2 = material_imbue, 3 = engraving_imbue
  const targetGroup: TrickGroup =
    groupRoll <= 1 ? 'utility' : groupRoll === 2 ? 'material_imbue' : 'engraving_imbue'
  const allTricks = Array.from(trickRegistry.values())
  const groupPool = allTricks.filter(t => t.trickGroup === targetGroup)
  const def = pickRandom(groupPool.length > 0 ? groupPool : allTricks, run.rngState)
  if (!def) return null
  return {
    uid: createUid(run, 'offer'),
    kind: 'trick',
    defId: def.id,
    price: Math.max(1, def.cost),
    rarity: def.rarity,
    sold: false
  }
}

export const ALL_PACK_KINDS: readonly PackKind[] = [
  'piece',
  'large_piece',
  'volatile',
  'large_volatile',
  'tile',
  'large_tile',
  'charm',
  'rare_charm',
  'general_tricks',
  'big_tricks',
  'upgrade_tricks'
] as const

function getShopShelfCharmIds(shop: ShopState | null | undefined): Set<string> {
  const set = new Set<string>()
  if (!shop) return set
  for (const offer of shop.itemOffers) {
    if (offer.kind === 'charm' && !offer.sold) {
      set.add(offer.defId)
    }
  }
  return set
}

function getOpenedPackCharmIds(shop: ShopState | null | undefined): Set<string> {
  const set = new Set<string>(shop?.seenPackCharmIds ?? [])
  if (shop?.openPack) {
    for (const opt of shop.openPack.options) {
      if (opt.kind === 'charm') {
        set.add(opt.defId)
      }
    }
  }
  return set
}

function populateShopOffers(
  run: RunState,
  guaranteeRare = false,
  extraExcludedCharmIds?: ReadonlySet<string>
): { itemOffers: ShopItemOffer[]; packOffers: ShopPackOffer[] } {
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const totalSlots = config.shop.charmBeaconSlots + run.wholesaleBonusSlots
  const itemOffers: ShopItemOffer[] = []
  const rolledCharmIds = new Set<string>(extraExcludedCharmIds)

  for (let i = 0; i < totalSlots; i++) {
    const kind: 'charm' | 'beacon' = nextFloat(run.rngState) < config.shop.beaconOfferChance ? 'beacon' : 'charm'
    const offer = pickOfferForKind(run, kind, guaranteeRare && i === 0, rolledCharmIds)
    if (offer) {
      if (offer.kind === 'charm') rolledCharmIds.add(offer.defId)
      itemOffers.push(offer)
    }
  }

  // Tricks shelf (two-step roll)
  for (let i = 0; i < config.shop.trickSlots; i++) {
    const offer = rollShopTrickOffer(run)
    if (offer) itemOffers.push(offer)
  }

  // Reworked Packs shelf: 3 packs rolled from the 11 active types (repeats allowed)
  const packOffers: ShopPackOffer[] = []
  for (let i = 0; i < config.shop.packSlotCount; i++) {
    const pk = pickRandom(ALL_PACK_KINDS, run.rngState) ?? 'piece'
    packOffers.push({
      uid: createUid(run, 'pack'),
      packKind: pk,
      price: Math.max(1, config.shop.packPrices[pk]),
      sold: false
    })
  }

  return { itemOffers, packOffers }
}

function rollPiecePackPiece(run: RunState, config: GameConfig): PieceInstance {
  const mats = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'material' && !u.volatileOnly)
  const engs = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'engraving' && !u.volatileOnly)
  const hasMat = nextFloat(run.rngState) < 0.5
  const hasEng = nextFloat(run.rngState) < 0.5
  const mat = hasMat ? pickRandom(mats, run.rngState) : undefined
  const eng = hasEng ? pickRandom(engs, run.rngState) : undefined
  return createPieceInstance({
    uid: createUid(run, 'piece'),
    owner: 'player',
    baseValue: config.basePieceValue,
    material: mat?.id as MaterialId | undefined,
    engraving: eng?.id as EngravingId | undefined
  })
}

export function generateShop(run: RunState, guaranteeRare = false): ShopState {
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const { itemOffers, packOffers } = populateShopOffers(run, guaranteeRare)
  const previewHand = shuffleInPlace([...run.permanentBag], run.rngState).slice(0, config.handSize)
  const shop: ShopState = {
    roundCleared: run.round,
    itemOffers,
    packOffers,
    previewHand,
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
    seenPackCharmIds: []
  }
  run.shop = shop
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopEnter?.({
      run,
      config,
      rngState: run.rngState,
      item: charm
    })
  }
  return shop
}

export function rerollShop(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop) return { ok: false, error: 'Not in shop' }
  if (run.shop.openPack) return { ok: false, error: 'Close open pack first' }
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  if (run.bankedFreeRerolls > 0) {
    run.bankedFreeRerolls -= 1
  } else {
    const cost = getShopRerollCost(run)
    if (run.coins < cost) return { ok: false, error: 'Not enough $' }
    run.coins -= cost
    run.coinsSpent += cost
    run.shop.rerollsUsed += 1
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + cost
  }
  run.shop.consecutiveRerolls = (run.shop.consecutiveRerolls ?? 0) + 1
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopReroll?.({ run, config, rngState: run.rngState, item: charm })
  }
  const fresh = populateShopOffers(run, false, getOpenedPackCharmIds(run.shop))
  run.shop.itemOffers = fresh.itemOffers
  return { ok: true }
}

export function buyShopOffer(
  run: RunState,
  offerUid: string,
  opts?: { targetBeaconLine?: LineId }
): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop) return { ok: false, error: 'Not in shop' }
  const offer = run.shop.itemOffers.find(o => o.uid === offerUid)
  if (!offer || offer.sold) return { ok: false, error: 'Offer unavailable' }
  if (run.coins < offer.price) return { ok: false, error: 'Not enough $' }

  const config = getEffectiveConfig(run.difficultyTier, run.setId)

  if (offer.kind === 'charm') {
    if (run.charms.length >= config.charmCap) return { ok: false, error: 'Charm slots full' }
    const def = getCharmDef(offer.defId)
    if (!def) return { ok: false, error: 'Unknown charm' }
    run.coins -= offer.price
    run.coinsSpent += offer.price
    offer.sold = true
    run.shop.purchasesMade += 1
    run.shop.consecutiveRerolls = 0
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price
    run.charms.push({
      uid: createUid(run, 'charm'),
      defId: def.id,
      paidCost: offer.price,
      ...(offer.charmTag ? { charmTag: offer.charmTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {}
    })
    if (run.charms.length > (run.maxCharmsHeldThisRun ?? 0)) {
      run.maxCharmsHeldThisRun = run.charms.length
    }
    return { ok: true }
  }

  if (offer.kind === 'trick') {
    if (run.tricks.length >= config.trickCap) return { ok: false, error: 'Trick slots full' }
    const def = getTrickDef(offer.defId)
    if (!def) return { ok: false, error: 'Unknown trick' }
    run.coins -= offer.price
    run.coinsSpent += offer.price
    offer.sold = true
    run.shop.purchasesMade += 1
    run.shop.consecutiveRerolls = 0
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price
    run.tricks.push({
      uid: createUid(run, 'trick'),
      defId: def.id,
      paidCost: offer.price,
      runtime: {}
    })
    return { ok: true }
  }

  if (offer.kind === 'beacon') {
    const def = getBeaconDef(offer.defId)
    if (!def) return { ok: false, error: 'Unknown beacon' }
    const hasEmpty = LINE_ORDER.some(l => run.beacons[l] === null)
    const hasUpgradeTarget = LINE_ORDER.some(l => {
      const b = run.beacons[l]
      return (
        b !== null
        && b.defId === def.id
        && !isBeaconMaxed(b, def)
        && areBeaconTagsMergeCompatible(b.beaconTag, offer.beaconTag)
      )
    })
    if (!hasEmpty && !hasUpgradeTarget) {
      return { ok: false, error: 'All Beacon slots full — sell a Beacon first' }
    }
    if (opts?.targetBeaconLine) {
      const existing = run.beacons[opts.targetBeaconLine]
      if (existing !== null) {
        if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
          if (!areBeaconTagsMergeCompatible(existing.beaconTag, offer.beaconTag)) {
            return { ok: false, error: 'Fragile and Anchoring Beacons cannot be merged' }
          }
          run.coins -= offer.price
          run.coinsSpent += offer.price
          offer.sold = true
          run.shop.purchasesMade += 1
          run.shop.consecutiveRerolls = 0
          run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price
          addBeaconUpgradeStep(existing, def)
          const mergedTag = resolveMergedBeaconTag(existing.beaconTag, offer.beaconTag)
          if (mergedTag) existing.beaconTag = mergedTag
          return { ok: true }
        }
        return { ok: false, error: 'Target Beacon slot is occupied — sell it first' }
      }
      run.coins -= offer.price
      run.coinsSpent += offer.price
      offer.sold = true
      run.shop.purchasesMade += 1
      run.shop.consecutiveRerolls = 0
      run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price
      run.beacons[opts.targetBeaconLine] = {
        uid: createUid(run, 'beacon'),
        defId: def.id,
        level: 1,
        upgradeProgress: 0,
        paidCost: offer.price,
        ...(offer.beaconTag ? { beaconTag: offer.beaconTag } : {}),
        runtime: def.initRuntime ? def.initRuntime() : {}
      }
      return { ok: true }
    }
    // V6 UX #5: Enter direct perimeter slot picker after purchase.
    run.coins -= offer.price
    run.coinsSpent += offer.price
    offer.sold = true
    run.shop.purchasesMade += 1
    run.shop.consecutiveRerolls = 0
    run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + offer.price
    run.shop.pendingBeaconDefId = def.id
    run.shop.pendingBeaconTag = offer.beaconTag ?? null
    run.shop.pendingBeaconOfferUid = offer.uid
    run.shop.pendingBeaconPrice = offer.price
    return { ok: true }
  }

  return { ok: false, error: 'Unsupported offer kind' }
}

export function buyAndOpenPack(run: RunState, packUid: string): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop) return { ok: false, error: 'Not in shop' }
  if (run.shop.openPack) return { ok: false, error: 'A pack is already open' }
  if (run.shop.pendingTileDefId || run.shop.pendingBeaconDefId) {
    return { ok: false, error: 'Install your pending upgrade first' }
  }
  const pack = run.shop.packOffers.find(p => p.uid === packUid)
  if (!pack || pack.sold) return { ok: false, error: 'Pack unavailable' }
  if (run.coins < pack.price) return { ok: false, error: 'Not enough $' }

  const config = getEffectiveConfig(run.difficultyTier, run.setId)

  const options: PackOption[] = []

  if (pack.packKind === 'piece' || pack.packKind === 'large_piece') {
    const count = pack.packKind === 'large_piece' ? 5 : config.shop.packOfferCount
    let plainCount = 0
    for (let i = 0; i < count; i++) {
      let piece = rollPiecePackPiece(run, config)
      let isPlain = !piece.material && !piece.engraving
      while (isPlain && plainCount >= 1) {
        piece = rollPiecePackPiece(run, config)
        isPlain = !piece.material && !piece.engraving
      }
      if (isPlain) plainCount += 1
      const matDef = getPieceUpgrade(piece.material)
      const engDef = getPieceUpgrade(piece.engraving)
      const label = [engDef?.name, matDef?.name].filter(Boolean).join(' ') || 'Plain X'
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'new_permanent_piece',
        defId: piece.material ?? piece.engraving ?? 'piece',
        label,
        piece
      })
    }
  } else if (pack.packKind === 'volatile' || pack.packKind === 'large_volatile') {
    const count = pack.packKind === 'large_volatile' ? 5 : config.shop.packOfferCount
    const mats = Array.from(pieceUpgradeRegistry.values()).filter(
      u => u.slot === 'material' && !u.volatileOnly && !u.excludeFromVolatile
    )
    const engs = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'engraving' && !u.volatileOnly)
    const vols = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'volatile')
    const seenKeys = new Set<string>()
    let attempts = 0
    const maxAttempts = count * 25
    while (options.length < count && attempts < maxAttempts) {
      attempts += 1
      const mat = pickRandom(mats, run.rngState)
      const eng = pickRandom(engs, run.rngState)
      const vol = pickRandom(vols, run.rngState)
      const key = `${vol?.id ?? ''}|${mat?.id ?? ''}|${eng?.id ?? ''}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      const piece = createVolatilePiece(run, config, {
        material: mat?.id as MaterialId | undefined,
        engraving: eng?.id as EngravingId | undefined,
        volatileTrait: vol?.id as VolatileId | undefined,
        rngState: run.rngState
      })
      const pMatDef = getPieceUpgrade(piece.material)
      const pEngDef = getPieceUpgrade(piece.engraving)
      const parts = [vol?.name, pEngDef?.name, pMatDef?.name].filter(Boolean)
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'volatile_piece',
        defId: vol?.id ?? piece.material ?? 'volatile',
        label: parts.join(' ') || 'Volatile X',
        piece
      })
    }
  } else if (pack.packKind === 'tile' || pack.packKind === 'large_tile') {
    const count = pack.packKind === 'large_tile' ? 5 : config.shop.packOfferCount
    const pool = Array.from(tileRegistry.values())
    shuffleInPlace(pool, run.rngState)
    const distinctTiles = pool.slice(0, Math.min(count, pool.length))
    for (const t of distinctTiles) {
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'tile',
        defId: t.id,
        label: t.name
      })
    }
  } else if (pack.packKind === 'beacon') {
    const unlocks = getUnlockStatus()
    const boostIds = hasSignalRegistry(run) ? getNonMaxedOwnedBeaconIds(run) : undefined
    const unlockedBeacons = Array.from(beaconRegistry.values()).filter(b => unlocks.isBeaconUnlocked(b.id))
    const distinctBeacons = pickDistinctByRarity(
      run,
      unlockedBeacons,
      config.shop.packOfferCount,
      boostIds
    )
    for (const b of distinctBeacons) {
      const beaconTag = rollBeaconTag(run, config)
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'beacon',
        defId: b.id,
        label: b.name,
        ...(beaconTag ? { beaconTag } : {})
      })
    }
  } else if (pack.packKind === 'charm' || pack.packKind === 'rare_charm') {
    const unlocks = getUnlockStatus()
    const ownedIds = new Set(run.charms.map(c => c.defId))
    const setExcluded = new Set(getSetDef(run.setId).excludedCharmIds ?? [])
    const shelfCharmIds = getShopShelfCharmIds(run.shop)
    const baseUnowned = Array.from(charmRegistry.values()).filter(d =>
      d.rarity !== 'mythic'
      && unlocks.isCharmUnlocked(d.id)
      && (!ownedIds.has(d.id) || Boolean(d.allowDuplicates))
      && !setExcluded.has(d.id)
    )
    if (baseUnowned.length === 0) {
      return { ok: false, error: 'All Charms already owned' }
    }
    const withoutShelf = baseUnowned.filter(d => !shelfCharmIds.has(d.id))
    const unowned = withoutShelf.length > 0 ? withoutShelf : baseUnowned
    const weightsOverride = getEffectiveRarityWeights(run, {
      isRareCharmPack: pack.packKind === 'rare_charm'
    })
    const distinctCharms = pickDistinctByRarity(run, unowned, config.shop.packOfferCount, undefined, weightsOverride)
    if (pack.packKind === 'rare_charm' && unlocks.areMythicsUnlocked() && distinctCharms.length > 0) {
      const unownedMythics = Array.from(charmRegistry.values()).filter(
        d => d.rarity === 'mythic' && !ownedIds.has(d.id)
      )
      if (unownedMythics.length > 0 && nextFloat(run.rngState) < 0.003) {
        const mythicDef = pickRandom(unownedMythics, run.rngState)
        if (mythicDef) {
          distinctCharms[nextInt(run.rngState, distinctCharms.length)] = mythicDef
        }
      }
    }
    for (const c of distinctCharms) {
      let charmTag = rollCharmTag(run, config)
      if (c.rarity === 'mythic') {
        charmTag = undefined
      }
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'charm',
        defId: c.id,
        label: c.name,
        ...(charmTag ? { charmTag } : {})
      })
    }
  } else if (pack.packKind === 'general_tricks' || pack.packKind === 'big_tricks' || pack.packKind === 'upgrade_tricks') {
    const allTricks = Array.from(trickRegistry.values())
    const pool = pack.packKind === 'general_tricks'
      ? allTricks.filter(t => t.trickGroup === 'utility')
      : pack.packKind === 'upgrade_tricks'
        ? allTricks.filter(t => t.trickGroup === 'material_imbue' || t.trickGroup === 'engraving_imbue')
        : allTricks
    const count = pack.packKind === 'general_tricks' ? 2 : pack.packKind === 'big_tricks' ? 4 : 3
    const distinctTricks = pickDistinctByRarity(run, pool, count)
    for (const t of distinctTricks) {
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'trick',
        defId: t.id,
        label: t.name
      })
    }
  }

  run.coins -= pack.price
  run.coinsSpent += pack.price
  pack.sold = true
  run.shop.purchasesMade += 1
  run.shop.consecutiveRerolls = 0
  run.shop.spentThisVisit = (run.shop.spentThisVisit ?? 0) + pack.price

  run.shop.openPack = {
    packUid: pack.uid,
    packKind: pack.packKind,
    options,
    picksRemaining: 1
  }
  const seen = new Set(run.shop.seenPackCharmIds ?? [])
  for (const opt of options) {
    if (opt.kind === 'charm') seen.add(opt.defId)
  }
  run.shop.seenPackCharmIds = Array.from(seen)
  run.phase = 'SHOP'
  return { ok: true }
}

export function pickPackOption(
  run: RunState,
  optionUid: string,
  target?: { pieceUid?: string; cell?: CellIndex; targetBeaconLine?: LineId }
): { ok: boolean; error?: string } {
  if ((run.phase !== 'SHOP' && run.phase !== 'PACK_OPEN') || !run.shop?.openPack) {
    return { ok: false, error: 'No pack open' }
  }
  const pack = run.shop.openPack
  const opt = pack.options.find(o => o.uid === optionUid)
  if (!opt) return { ok: false, error: 'Option not found' }

  const config = getEffectiveConfig(run.difficultyTier, run.setId)

  if (opt.kind === 'new_permanent_piece') {
    if (!opt.piece) return { ok: false, error: 'Missing permanent piece' }
    run.permanentBag.push(opt.piece)
    if (opt.piece.engraving) {
      for (const charm of run.charms) {
        getCharmDef(charm.defId)?.onEngravingApplied?.({ run, state: null, item: charm })
      }
    }
  } else if (opt.kind === 'volatile_piece') {
    if (!opt.piece) return { ok: false, error: 'Missing volatile piece' }
    const cap = getVolatileTrayCap({ charms: run.charms }, config)
    if (run.volatileTray.length >= cap) {
      return { ok: false, error: 'Volatile Tray is full' }
    }
    run.volatileTray.push(opt.piece)
    if (opt.piece.engraving) {
      for (const charm of run.charms) {
        getCharmDef(charm.defId)?.onEngravingApplied?.({ run, state: null, item: charm })
      }
    }
  } else if (opt.kind === 'tile') {
    if (typeof target?.cell !== 'number') {
      run.shop.pendingTileDefId = opt.defId
      return { ok: true }
    }
    const def = getTileDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown tile' }
    run.tiles[target.cell] = {
      uid: createUid(run, 'tile'),
      defId: def.id,
      runtime: def.initRuntime ? def.initRuntime() : {}
    }
    run.tilesInstalledThisRun = true
  } else if (opt.kind === 'beacon') {
    const def = getBeaconDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown beacon' }
    const hasEmpty = LINE_ORDER.some(l => run.beacons[l] === null)
    const hasUpgradeTarget = LINE_ORDER.some(l => {
      const b = run.beacons[l]
      return b !== null && b.defId === def.id && !isBeaconMaxed(b, def)
    })
    if (!hasEmpty && !hasUpgradeTarget) {
      return { ok: false, error: 'All Beacon slots full — sell a Beacon first' }
    }
    if (!target?.targetBeaconLine) {
      run.shop.pendingBeaconDefId = opt.defId
      run.shop.pendingBeaconTag = opt.beaconTag ?? null
      run.shop.openPack = null
      run.phase = 'SHOP'
      return { ok: true }
    }
    const existing = run.beacons[target.targetBeaconLine]
    if (existing !== null) {
      if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
        addBeaconUpgradeStep(existing, def)
      } else {
        return { ok: false, error: 'Target Beacon slot is occupied — sell it first' }
      }
    } else {
      run.beacons[target.targetBeaconLine] = {
        uid: createUid(run, 'beacon'),
        defId: def.id,
        level: 1,
        upgradeProgress: 0,
        paidCost: def.cost,
        ...(opt.beaconTag ? { beaconTag: opt.beaconTag } : {}),
        runtime: def.initRuntime ? def.initRuntime() : {}
      }
    }
  } else if (opt.kind === 'charm') {
    if (run.charms.length >= config.charmCap) {
      return { ok: false, error: 'Charm slots full' }
    }
    const def = getCharmDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown charm' }
    const effectivePaid = opt.charmTag === 'rental' ? Math.max(1, Math.floor(def.cost / 2)) : def.cost
    run.charms.push({
      uid: createUid(run, 'charm'),
      defId: def.id,
      paidCost: effectivePaid,
      ...(opt.charmTag ? { charmTag: opt.charmTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {}
    })
    if (run.charms.length > (run.maxCharmsHeldThisRun ?? 0)) {
      run.maxCharmsHeldThisRun = run.charms.length
    }
  } else if (opt.kind === 'trick') {
    if (run.tricks.length >= config.trickCap) {
      return { ok: false, error: 'Trick slots full' }
    }
    const def = getTrickDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown trick' }
    run.tricks.push({
      uid: createUid(run, 'trick'),
      defId: def.id,
      paidCost: def.cost,
      runtime: {}
    })
  }

  pack.picksRemaining -= 1
  run.shop.consecutiveRerolls = 0
  if (pack.picksRemaining <= 0) {
    run.shop.openPack = null
    run.phase = 'SHOP'
  }
  return { ok: true }
}

export function installPendingTile(run: RunState, cell: CellIndex): { ok: boolean; error?: string } {
  if ((run.phase !== 'SHOP' && run.phase !== 'PACK_OPEN') || !run.shop?.pendingTileDefId) {
    return { ok: false, error: 'No pending tile to install' }
  }
  const def = getTileDef(run.shop.pendingTileDefId)
  if (!def) return { ok: false, error: 'Unknown tile' }
  run.tiles[cell] = {
    uid: createUid(run, 'tile'),
    defId: def.id,
    runtime: def.initRuntime ? def.initRuntime() : {}
  }
  run.tilesInstalledThisRun = true
  run.shop.pendingTileDefId = null
  if (run.shop.openPack) {
    run.shop.openPack = null
    run.phase = 'SHOP'
  }
  return { ok: true }
}

export function useTrickInShop(
  run: RunState,
  trickUid: string,
  target?: TrickTargetPayload
): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop) {
    return { ok: false, error: 'Not in shop' }
  }
  const idx = run.tricks.findIndex(t => t.uid === trickUid)
  if (idx < 0) return { ok: false, error: 'Trick not found' }
  const trick = run.tricks[idx]!
  const def = getTrickDef(trick.defId)
  if (!def) return { ok: false, error: 'Unknown trick' }
  if (!def.usableInShop || !def.executeInShop) {
    return { ok: false, error: `${def.name} can only be used in Combat` }
  }
  const can = def.canUse(run, target)
  if (!can.ok) return { ok: false, error: can.reason ?? 'Cannot use trick' }
  const res = def.executeInShop(run, target)
  if (!res.ok) return res
  run.tricks.splice(idx, 1)
  run.tricksPlayed += 1
  for (const charm of run.charms) {
    if (def.trickGroup === 'engraving_imbue') {
      getCharmDef(charm.defId)?.onEngravingApplied?.({ run, state: null, item: charm })
    }
  }
  if (def.trickGroup === 'engraving_imbue') {
    run.engravingImbuesThisRun = (run.engravingImbuesThisRun ?? 0) + 1
  }
  return { ok: true }
}

export function installPendingBeacon(run: RunState, lineId: LineId): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop?.pendingBeaconDefId) {
    return { ok: false, error: 'No pending beacon to install' }
  }
  const def = getBeaconDef(run.shop.pendingBeaconDefId)
  if (!def) return { ok: false, error: 'Unknown beacon' }
  const existing = run.beacons[lineId]
  if (existing !== null) {
    if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
      if (!areBeaconTagsMergeCompatible(existing.beaconTag, run.shop.pendingBeaconTag)) {
        return { ok: false, error: 'Fragile and Anchoring Beacons cannot be merged' }
      }
      addBeaconUpgradeStep(existing, def)
      const mergedTag = resolveMergedBeaconTag(existing.beaconTag, run.shop.pendingBeaconTag)
      if (mergedTag) existing.beaconTag = mergedTag
      run.shop.pendingBeaconDefId = null
      run.shop.pendingBeaconTag = null
      run.shop.pendingBeaconOfferUid = null
      run.shop.pendingBeaconPrice = null
      return { ok: true }
    }
    return { ok: false, error: 'Beacons cannot overwrite different Beacons. Sell one first.' }
  }
  const beaconTag = run.shop.pendingBeaconTag ?? undefined
  run.beacons[lineId] = {
    uid: createUid(run, 'beacon'),
    defId: def.id,
    level: 1,
    upgradeProgress: 0,
    paidCost: run.shop.pendingBeaconPrice ?? def.cost,
    ...(beaconTag ? { beaconTag } : {}),
    runtime: def.initRuntime ? def.initRuntime() : {}
  }
  run.shop.pendingBeaconDefId = null
  run.shop.pendingBeaconTag = null
  run.shop.pendingBeaconOfferUid = null
  run.shop.pendingBeaconPrice = null
  return { ok: true }
}

export function cancelPendingBeacon(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop?.pendingBeaconDefId) {
    return { ok: false, error: 'No pending beacon to cancel' }
  }
  const offerUid = run.shop.pendingBeaconOfferUid
  const def = getBeaconDef(run.shop.pendingBeaconDefId)
  const refund = run.shop.pendingBeaconPrice ?? def?.cost ?? 0
  if (refund > 0) {
    run.coins += refund
    run.coinsSpent = Math.max(0, run.coinsSpent - refund)
    run.shop.spentThisVisit = Math.max(0, (run.shop.spentThisVisit ?? 0) - refund)
  }
  if (offerUid) {
    const offer = run.shop.itemOffers.find(o => o.uid === offerUid)
    if (offer) offer.sold = false
  }
  run.shop.purchasesMade = Math.max(0, run.shop.purchasesMade - 1)
  run.shop.pendingBeaconDefId = null
  run.shop.pendingBeaconTag = null
  run.shop.pendingBeaconOfferUid = null
  run.shop.pendingBeaconPrice = null
  return { ok: true }
}

export function skipPack(run: RunState): { ok: boolean; error?: string } {
  if ((run.phase !== 'SHOP' && run.phase !== 'PACK_OPEN') || !run.shop?.openPack) {
    return { ok: false, error: 'No pack open' }
  }
  run.shop.openPack = null
  run.shop.pendingTileDefId = null
  run.phase = 'SHOP'
  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onPackSkipped?.({
      run,
      config,
      rngState: run.rngState,
      item: charm
    })
  }
  return { ok: true }
}

export function sellOwnedItem(
  run: RunState,
  kind: 'charm' | 'beacon' | 'trick' | 'volatile',
  uid: string
): { ok: boolean; error?: string; coinsGained?: number; events: GameEvent[] } {
  const inCombat = run.phase === 'COMBAT' && run.combat !== null
  if (inCombat) {
    if (run.combat!.subPhase !== 'PLAYER_INPUT') {
      return { ok: false, error: 'Can only sell on player turn', events: [] }
    }
  } else if (run.phase !== 'SHOP' && run.phase !== 'ROUND_PREP' && run.phase !== 'PACK_OPEN') {
    return { ok: false, error: 'Cannot sell right now', events: [] }
  }

  const config = getEffectiveConfig(run.difficultyTier, run.setId)
  const events: GameEvent[] = []
  const state = run.combat
  const charmList = inCombat ? state!.charms : run.charms

  const fireItemSoldHooks = (soldKind: 'volatile' | 'trick' | 'charm' | 'beacon') => {
    for (const c of charmList) {
      if (inCombat && !isCharmActive(state!, c.uid)) continue
      getCharmDef(c.defId)?.onItemSold?.({ run, state, item: c, kind: soldKind, events })
    }
  }

  const creditCoins = (value: number, name: string, soldKind: 'volatile' | 'trick' | 'charm' | 'beacon') => {
    if (inCombat && state) {
      state.coins += value
      run.coins = state.coins
      run.mostCoinsHeld = Math.max(run.mostCoinsHeld, state.coins)
      events.push({ type: 'COINS_CHANGED', delta: value, total: state.coins, source: `Sold ${name}` })
    } else {
      run.coins += value
      run.mostCoinsHeld = Math.max(run.mostCoinsHeld, run.coins)
    }
    events.push({ type: 'ITEM_SOLD', kind: soldKind, name, payout: value })
    fireItemSoldHooks(soldKind)
  }

  if (kind === 'charm') {
    const idx = charmList.findIndex(c => c.uid === uid)
    if (idx < 0) return { ok: false, error: 'Charm not found', events: [] }
    const item = charmList[idx]!
    if (!canSellCharm(item)) {
      return { ok: false, error: 'Everlasting charm cannot be sold', events: [] }
    }
    if (item.locked || (inCombat && state!.lockedCharmUids.includes(item.uid))) {
      return { ok: false, error: 'Locked charm cannot be sold', events: [] }
    }
    const def = getCharmDef(item.defId)
    const value = getSellValueForCharm(item, config)
    charmList.splice(idx, 1)
    if (inCombat) run.charms = [...state!.charms]
    creditCoins(value, def?.name ?? item.defId, 'charm')
    return { ok: true, coinsGained: value, events }
  }

  const findRecycleBin = () =>
    charmList.find(
      c => c.defId === 'recycle_bin'
        && (!inCombat || isCharmActive(state!, c.uid))
        && Number(c.runtime.usedThisRound ?? 0) < 2
    )

  if (kind === 'trick') {
    const trickList = inCombat ? state!.tricks : run.tricks
    const idx = trickList.findIndex(t => t.uid === uid)
    if (idx < 0) return { ok: false, error: 'Trick not found', events: [] }
    const item = trickList[idx]!
    const def = getTrickDef(item.defId)
    let value = getSellValueForTrick(def)
    trickList.splice(idx, 1)
    const recycle = findRecycleBin()
    if (recycle) {
      recycle.runtime.usedThisRound = Number(recycle.runtime.usedThisRound ?? 0) + 1
      value = 0
      const allTricks = Array.from(trickRegistry.values())
      const picked = pickRandom(allTricks, run.rngState)
      if (picked) {
        trickList.push({ uid: createUid(run, 'trick'), defId: picked.id, runtime: {} })
        events.push({ type: 'TRIGGER_BADGE', source: 'Recycle Bin', label: `→ ${picked.name}`, tone: 'count' })
      }
    }
    if (inCombat) run.tricks = [...state!.tricks]
    creditCoins(value, def?.name ?? item.defId, 'trick')
    return { ok: true, coinsGained: value, events }
  }

  if (kind === 'volatile') {
    const tray = inCombat ? state!.volatileTray : run.volatileTray
    const idx = tray.findIndex(v => v.uid === uid)
    if (idx < 0) return { ok: false, error: 'Volatile not found', events: [] }
    const item = tray[idx]!
    let value = getSellValueForVolatile()
    tray.splice(idx, 1)
    const recycle = findRecycleBin()
    if (recycle) {
      recycle.runtime.usedThisRound = Number(recycle.runtime.usedThisRound ?? 0) + 1
      value = 0
      const replacement = createVolatilePiece(run, config, { rngState: run.rngState })
      if (tray.length < getVolatileTrayCap({ charms: charmList }, config)) {
        tray.push(replacement)
      }
      const rDef = getPieceUpgrade(replacement.volatileTrait)
      events.push({ type: 'TRIGGER_BADGE', source: 'Recycle Bin', label: `→ ${rDef?.name ?? 'Volatile'}`, tone: 'count' })
    }
    if (inCombat) run.volatileTray = [...state!.volatileTray]
    const vDef = getPieceUpgrade(item.volatileTrait)
    creditCoins(value, vDef?.name ?? 'Volatile', 'volatile')
    return { ok: true, coinsGained: value, events }
  }

  const beaconMap = inCombat && state ? state.beacons : run.beacons
  for (const lineId of LINE_ORDER) {
    const b = beaconMap[lineId]
    if (b && b.uid === uid) {
      if (!canSellOrMoveBeacon(b)) {
        return { ok: false, error: 'Anchoring beacon cannot be sold', events: [] }
      }
      if (b.locked) return { ok: false, error: 'Locked beacon cannot be sold', events: [] }
      const def = getBeaconDef(b.defId)
      const value = getSellValueForBeacon(b, config)
      beaconMap[lineId] = null
      if (inCombat) run.beacons[lineId] = null
      creditCoins(value, def?.name ?? b.defId, 'beacon')
      return { ok: true, coinsGained: value, events }
    }
  }
  return { ok: false, error: 'Item not found', events: [] }
}

export function sellBeacon(
  run: RunState,
  lineId: LineId
): { ok: boolean; error?: string; coinsGained?: number; events: GameEvent[] } {
  const beaconMap = run.combat ? run.combat.beacons : run.beacons
  const b = beaconMap[lineId]
  if (!b) return { ok: false, error: 'No beacon in that slot', events: [] }
  return sellOwnedItem(run, 'beacon', b.uid)
}
