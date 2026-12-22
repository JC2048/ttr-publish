import { getEffectiveConfig, type GameConfig } from './config'
import {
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
  isCharmActive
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
  if (!config.everlastingEnabled && !config.rentalEnabled) return undefined
  const r = nextFloat(run.rngState)
  if (config.everlastingEnabled && config.rentalEnabled) {
    if (r < 0.25) return 'everlasting'
    if (r < 0.5) return 'rental'
    return undefined
  }
  if (config.everlastingEnabled && r < 0.25) return 'everlasting'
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

export function getEffectiveRarityWeights(run: RunState): { common: number; uncommon: number; rare: number } {
  const hasRabbitsFoot = run.charms.some(c => c.defId === 'rabbits_foot' && !c.locked)
  if (hasRabbitsFoot) {
    return { common: 50, uncommon: 35, rare: 15 }
  }
  return getEffectiveConfig(run.difficultyTier).shop.rarityWeights
}

function rollRarity(run: RunState, forceRare = false): Rarity {
  if (forceRare) return 'rare'
  const weights = getEffectiveRarityWeights(run)
  const total = weights.common + weights.uncommon + weights.rare
  const r = nextInt(run.rngState, total)
  if (r < weights.common) return 'common'
  if (r < weights.common + weights.uncommon) return 'uncommon'
  return 'rare'
}

function pickDistinctByRarity<T extends { id: string; rarity: Rarity }>(
  run: RunState,
  pool: readonly T[],
  count: number
): T[] {
  const remaining = [...pool]
  const picked: T[] = []
  while (picked.length < count && remaining.length > 0) {
    const targetRarity = rollRarity(run, false)
    const rarityPool = remaining.filter(item => item.rarity === targetRarity)
    const chosen = pickRandom(rarityPool.length > 0 ? rarityPool : remaining, run.rngState)
    if (!chosen) break
    picked.push(chosen)
    const idx = remaining.findIndex(item => item.id === chosen.id)
    if (idx >= 0) remaining.splice(idx, 1)
  }
  return picked
}

export function getShopRerollCost(run: RunState): number {
  const config = getEffectiveConfig(run.difficultyTier)
  const base = Math.max(1, config.economy.baseRerollCost - run.wholesaleDiscounts)
  const used = run.shop?.rerollsUsed ?? 0
  return base + used * config.economy.rerollIncrement
}

function pickOfferForKind(
  run: RunState,
  kind: 'charm' | 'beacon',
  forceRare: boolean,
  excludedCharmIds?: ReadonlySet<string>
): ShopItemOffer | null {
  const targetRarity = rollRarity(run, forceRare)
  const config = getEffectiveConfig(run.difficultyTier)

  if (kind === 'charm') {
    const ownedIds = new Set(run.charms.map(c => c.defId))
    const all = Array.from(charmRegistry.values()).filter(d =>
      !ownedIds.has(d.id)
      && !excludedCharmIds?.has(d.id)
    )
    const pool = all.filter(d => d.rarity === targetRarity)
    const def = pickRandom(pool.length > 0 ? pool : all, run.rngState)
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
    const all = Array.from(beaconRegistry.values())
    const pool = all.filter(d => d.rarity === targetRarity)
    const def = pickRandom(pool.length > 0 ? pool : all, run.rngState)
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

const ALL_PACK_KINDS: readonly PackKind[] = ['piece', 'volatile', 'tile', 'beacon', 'charm'] as const

function populateShopOffers(run: RunState, guaranteeRare = false): { itemOffers: ShopItemOffer[]; packOffers: ShopPackOffer[] } {
  const config = getEffectiveConfig(run.difficultyTier)
  const totalSlots = config.shop.charmBeaconSlots + run.wholesaleBonusSlots
  const itemOffers: ShopItemOffer[] = []
  const rolledCharmIds = new Set<string>()

  for (let i = 0; i < totalSlots; i++) {
    const kind: 'charm' | 'beacon' = i % 2 === 0 ? 'charm' : 'beacon'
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

  // Reworked Packs shelf: 3 packs rolled from the 5 types (repeats allowed)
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

function rollUpgradedPermanentPiece(run: RunState, config: GameConfig): PieceInstance {
  const mats = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'material' && !u.volatileOnly)
  const engs = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'engraving' && !u.volatileOnly)
  const roll = nextInt(run.rngState, 5) // 0-1: Material, 2-3: Engraving, 4: Both
  const mat = roll === 0 || roll === 1 || roll === 4 ? pickRandom(mats, run.rngState) : undefined
  const eng = roll === 2 || roll === 3 || roll === 4 ? pickRandom(engs, run.rngState) : undefined
  return createPieceInstance({
    uid: createUid(run, 'piece'),
    owner: 'player',
    baseValue: config.basePieceValue,
    material: mat?.id as MaterialId | undefined,
    engraving: eng?.id as EngravingId | undefined
  })
}

export function generateShop(run: RunState, guaranteeRare = false): ShopState {
  const config = getEffectiveConfig(run.difficultyTier)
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
    pendingBeaconTag: null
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
  const cost = getShopRerollCost(run)
  if (run.coins < cost) return { ok: false, error: 'Not enough coins' }
  const config = getEffectiveConfig(run.difficultyTier)
  run.coins -= cost
  run.coinsSpent += cost
  run.shop.rerollsUsed += 1
  for (const charm of run.charms) {
    getCharmDef(charm.defId)?.onShopReroll?.({ run, config, rngState: run.rngState, item: charm })
  }
  const fresh = populateShopOffers(run, false)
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
  if (run.coins < offer.price) return { ok: false, error: 'Not enough coins' }

  const config = getEffectiveConfig(run.difficultyTier)

  if (offer.kind === 'charm') {
    if (run.charms.length >= config.charmCap) return { ok: false, error: 'Charm slots full' }
    const def = getCharmDef(offer.defId)
    if (!def) return { ok: false, error: 'Unknown charm' }
    run.coins -= offer.price
    run.coinsSpent += offer.price
    offer.sold = true
    run.shop.purchasesMade += 1
    run.charms.push({
      uid: createUid(run, 'charm'),
      defId: def.id,
      paidCost: offer.price,
      ...(offer.charmTag ? { charmTag: offer.charmTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {}
    })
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
    // V5 Rule 6C: Beacons cannot overwrite existing Beacons. Only empty slots are valid.
    const hasEmpty = LINE_ORDER.some(l => run.beacons[l] === null)
    if (!hasEmpty) {
      return { ok: false, error: 'All Beacon slots full — sell a Beacon first' }
    }
    if (opts?.targetBeaconLine) {
      if (run.beacons[opts.targetBeaconLine] !== null) {
        return { ok: false, error: 'Target Beacon slot is occupied — sell it first' }
      }
      run.coins -= offer.price
      run.coinsSpent += offer.price
      offer.sold = true
      run.shop.purchasesMade += 1
      run.beacons[opts.targetBeaconLine] = {
        uid: createUid(run, 'beacon'),
        defId: def.id,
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
    run.shop.pendingBeaconDefId = def.id
    run.shop.pendingBeaconTag = offer.beaconTag ?? null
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
  if (run.coins < pack.price) return { ok: false, error: 'Not enough coins' }

  const config = getEffectiveConfig(run.difficultyTier)

  if (pack.packKind === 'charm' && run.charms.length >= config.charmCap) {
    return { ok: false, error: 'Charm slots full' }
  }
  if (pack.packKind === 'volatile' && run.volatileTray.length >= getVolatileTrayCap({ charms: run.charms }, config)) {
    return { ok: false, error: 'Volatile Tray is full' }
  }

  const options: PackOption[] = []

  if (pack.packKind === 'piece') {
    for (let i = 0; i < config.shop.packOfferCount; i++) {
      const piece = rollUpgradedPermanentPiece(run, config)
      const matDef = getPieceUpgrade(piece.material)
      const engDef = getPieceUpgrade(piece.engraving)
      const label = [engDef?.name, matDef?.name].filter(Boolean).join(' ') || 'Upgraded X'
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'new_permanent_piece',
        defId: piece.material ?? piece.engraving ?? 'piece',
        label,
        piece
      })
    }
  } else if (pack.packKind === 'volatile') {
    const mats = Array.from(pieceUpgradeRegistry.values()).filter(
      u => u.slot === 'material' && !u.volatileOnly && !u.excludeFromVolatile
    )
    const engs = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'engraving' && !u.volatileOnly)
    const vols = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'volatile')
    for (let i = 0; i < config.shop.packOfferCount; i++) {
      const mat = pickRandom(mats, run.rngState)
      const eng = nextInt(run.rngState, 2) === 0 ? pickRandom(engs, run.rngState) : null
      const vol = pickRandom(vols, run.rngState)
      const piece = createVolatilePiece(run, config, {
        material: mat?.id as MaterialId | undefined,
        engraving: eng?.id as EngravingId | undefined,
        volatileTrait: vol?.id as VolatileId | undefined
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
  } else if (pack.packKind === 'tile') {
    const distinctTiles = pickDistinctByRarity(
      run,
      Array.from(tileRegistry.values()),
      config.shop.packOfferCount
    )
    for (const t of distinctTiles) {
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'tile',
        defId: t.id,
        label: t.name
      })
    }
  } else if (pack.packKind === 'beacon') {
    const distinctBeacons = pickDistinctByRarity(
      run,
      Array.from(beaconRegistry.values()),
      config.shop.packOfferCount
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
  } else if (pack.packKind === 'charm') {
    const ownedIds = new Set(run.charms.map(c => c.defId))
    const unowned = Array.from(charmRegistry.values()).filter(d =>
      !ownedIds.has(d.id)
    )
    if (unowned.length === 0) {
      return { ok: false, error: 'All Charms already owned' }
    }
    const distinctCharms = pickDistinctByRarity(run, unowned, config.shop.packOfferCount)
    for (const c of distinctCharms) {
      const charmTag = rollCharmTag(run, config)
      options.push({
        uid: createUid(run, 'popt'),
        kind: 'charm',
        defId: c.id,
        label: c.name,
        ...(charmTag ? { charmTag } : {})
      })
    }
  }

  run.coins -= pack.price
  run.coinsSpent += pack.price
  pack.sold = true
  run.shop.purchasesMade += 1

  run.shop.openPack = {
    packUid: pack.uid,
    packKind: pack.packKind,
    options,
    picksRemaining: 1
  }
  run.phase = 'PACK_OPEN'
  return { ok: true }
}

export function pickPackOption(
  run: RunState,
  optionUid: string,
  target?: { pieceUid?: string; cell?: CellIndex; targetBeaconLine?: LineId }
): { ok: boolean; error?: string } {
  if (run.phase !== 'PACK_OPEN' || !run.shop?.openPack) {
    return { ok: false, error: 'No pack open' }
  }
  const pack = run.shop.openPack
  const opt = pack.options.find(o => o.uid === optionUid)
  if (!opt) return { ok: false, error: 'Option not found' }

  const config = getEffectiveConfig(run.difficultyTier)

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
      run.shop.openPack = null
      run.phase = 'SHOP'
      return { ok: true }
    }
    const def = getTileDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown tile' }
    run.tiles[target.cell] = {
      uid: createUid(run, 'tile'),
      defId: def.id,
      runtime: def.initRuntime ? def.initRuntime() : {}
    }
  } else if (opt.kind === 'beacon') {
    const def = getBeaconDef(opt.defId)
    if (!def) return { ok: false, error: 'Unknown beacon' }
    const hasEmpty = LINE_ORDER.some(l => run.beacons[l] === null)
    if (!hasEmpty) {
      return { ok: false, error: 'All Beacon slots full — sell a Beacon first' }
    }
    if (!target?.targetBeaconLine) {
      run.shop.pendingBeaconDefId = opt.defId
      run.shop.pendingBeaconTag = opt.beaconTag ?? null
      run.shop.openPack = null
      run.phase = 'SHOP'
      return { ok: true }
    }
    if (run.beacons[target.targetBeaconLine] !== null) {
      return { ok: false, error: 'Target Beacon slot is occupied — sell it first' }
    }
    run.beacons[target.targetBeaconLine] = {
      uid: createUid(run, 'beacon'),
      defId: def.id,
      paidCost: def.cost,
      ...(opt.beaconTag ? { beaconTag: opt.beaconTag } : {}),
      runtime: def.initRuntime ? def.initRuntime() : {}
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
  }

  pack.picksRemaining -= 1
  if (pack.picksRemaining <= 0) {
    run.shop.openPack = null
    run.phase = 'SHOP'
  }
  return { ok: true }
}

export function installPendingTile(run: RunState, cell: CellIndex): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop?.pendingTileDefId) {
    return { ok: false, error: 'No pending tile to install' }
  }
  const def = getTileDef(run.shop.pendingTileDefId)
  if (!def) return { ok: false, error: 'Unknown tile' }
  run.tiles[cell] = {
    uid: createUid(run, 'tile'),
    defId: def.id,
    runtime: def.initRuntime ? def.initRuntime() : {}
  }
  run.shop.pendingTileDefId = null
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
  return { ok: true }
}

export function installPendingBeacon(run: RunState, lineId: LineId): { ok: boolean; error?: string } {
  if (run.phase !== 'SHOP' || !run.shop?.pendingBeaconDefId) {
    return { ok: false, error: 'No pending beacon to install' }
  }
  if (run.beacons[lineId] !== null) {
    return { ok: false, error: 'Beacons cannot overwrite existing Beacons. Sell one first.' }
  }
  const def = getBeaconDef(run.shop.pendingBeaconDefId)
  if (!def) return { ok: false, error: 'Unknown beacon' }
  const beaconTag = run.shop.pendingBeaconTag ?? undefined
  run.beacons[lineId] = {
    uid: createUid(run, 'beacon'),
    defId: def.id,
    paidCost: def.cost,
    ...(beaconTag ? { beaconTag } : {}),
    runtime: def.initRuntime ? def.initRuntime() : {}
  }
  run.shop.pendingBeaconDefId = null
  run.shop.pendingBeaconTag = null
  return { ok: true }
}

export function skipPack(run: RunState): { ok: boolean; error?: string } {
  if (run.phase !== 'PACK_OPEN' || !run.shop?.openPack) {
    return { ok: false, error: 'No pack open' }
  }
  run.shop.openPack = null
  run.phase = 'SHOP'
  const config = getEffectiveConfig(run.difficultyTier)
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

  const config = getEffectiveConfig(run.difficultyTier)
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

  if (kind === 'trick') {
    const trickList = inCombat ? state!.tricks : run.tricks
    const idx = trickList.findIndex(t => t.uid === uid)
    if (idx < 0) return { ok: false, error: 'Trick not found', events: [] }
    const item = trickList[idx]!
    const def = getTrickDef(item.defId)
    const value = getSellValueForTrick(def)
    trickList.splice(idx, 1)
    if (inCombat) run.tricks = [...state!.tricks]
    creditCoins(value, def?.name ?? item.defId, 'trick')
    return { ok: true, coinsGained: value, events }
  }

  if (kind === 'volatile') {
    const tray = inCombat ? state!.volatileTray : run.volatileTray
    const idx = tray.findIndex(v => v.uid === uid)
    if (idx < 0) return { ok: false, error: 'Volatile not found', events: [] }
    const item = tray[idx]!
    const value = getSellValueForVolatile()
    tray.splice(idx, 1)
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
