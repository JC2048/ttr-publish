import type { SetDefinition } from '../data/sets'
import type { GameConfig } from './config'
import { getDevCheats } from './devCheats'
import { getBeaconDef, getBossRuleDef, getCharmDef, getTileDef, pieceUpgradeRegistry, type BeaconDef, type TrickDef } from './factories'
import { pickRandom, rollChance } from './rng'
import type {
  CellIndex,
  CombatState,
  CompletedLine,
  EngravingId,
  GameEvent,
  JsonRecord,
  LineId,
  MaterialId,
  OwnedItemState,
  PieceInstance,
  RngState,
  RunState,
  TypedBeaconCategory,
  VolatileId,
  WipePreview
} from './types'
import { LINE_ORDER, STANDARD_LINES } from './types'

export const VOLATILE_MATERIAL_SUBS: Partial<Record<MaterialId, MaterialId>> = {
  jade: 'clear_jade',
  glass: 'fiberglass'
}

export function normalizeVolatileMaterial(mat: MaterialId): MaterialId {
  if (mat === 'clear_jade') return 'jade'
  if (mat === 'fiberglass') return 'glass'
  return mat
}

export const VOLATILE_ENGRAVING_SUBS: Partial<Record<EngravingId, EngravingId>> = {
  fated: 'destined',
  wandering: 'seasoned'
}

export function substituteForVolatile(opts: {
  material?: MaterialId
  engraving?: EngravingId
}): { material?: MaterialId; engraving?: EngravingId } {
  return {
    material: opts.material ? (VOLATILE_MATERIAL_SUBS[opts.material] ?? opts.material) : undefined,
    engraving: opts.engraving ? (VOLATILE_ENGRAVING_SUBS[opts.engraving] ?? opts.engraving) : undefined
  }
}

export function createVolatilePiece(
  run: { uidCounter: number; rngState?: RngState },
  config: GameConfig,
  opts: {
    material?: MaterialId
    engraving?: EngravingId
    volatileTrait?: VolatileId
    rngState?: RngState
  } = {}
): PieceInstance {
  const rng = opts.rngState ?? run.rngState
  let matId = opts.material
  let engId = opts.engraving
  let volId = opts.volatileTrait

  if (!matId && rng) {
    const mats = Array.from(pieceUpgradeRegistry.values()).filter(
      u => u.slot === 'material' && !u.volatileOnly && !u.excludeFromVolatile
    )
    matId = pickRandom(mats, rng)?.id as MaterialId | undefined
  }
  if (!engId && rng) {
    const engs = Array.from(pieceUpgradeRegistry.values()).filter(
      u => u.slot === 'engraving' && !u.volatileOnly
    )
    engId = pickRandom(engs, rng)?.id as EngravingId | undefined
  }
  if (!volId && rng) {
    const vols = Array.from(pieceUpgradeRegistry.values()).filter(u => u.slot === 'volatile')
    volId = pickRandom(vols, rng)?.id as VolatileId | undefined
  }

  const sub = substituteForVolatile({ material: matId, engraving: engId })
  return createPieceInstance({
    uid: createUid(run, 'vpiece'),
    owner: 'player',
    baseValue: config.basePieceValue,
    isVolatile: true,
    material: sub.material,
    engraving: sub.engraving,
    volatileTrait: volId
  })
}

/**
 * Centralized Material overwrite helper:
 * Replacing a piece's Material resets only its Material growth state (jadeMult = 0).
 */
export function applyMaterialToPiece(piece: PieceInstance, newMaterial: MaterialId): void {
  if (piece.material !== undefined && piece.material !== newMaterial) {
    piece.jadeMult = 0
  }
  piece.material = newMaterial
}

/**
 * Centralized Engraving overwrite helper:
 * Replacing a piece's Engraving resets only its Engraving growth state (wanderingBase = 0).
 */
export function applyEngravingToPiece(piece: PieceInstance, newEngraving: EngravingId): void {
  if (piece.engraving !== undefined && piece.engraving !== newEngraving) {
    piece.wanderingBase = 0
  }
  piece.engraving = newEngraving
}

export function getMaterialMatches(piece: PieceInstance, targets: readonly MaterialId[]): boolean {
  const eff = getEffectiveMaterial(piece)
  if (!eff) return false
  if (eff === 'neon') return true
  if (targets.includes(eff)) return true
  if (eff === 'fiberglass' && targets.includes('glass')) return true
  return false
}

export function areTilesDisabledByShroud(state: Pick<CombatState, 'bossRule' | 'shroudClearedThisFight'>): boolean {
  const effectiveBoss = getEffectiveBossRuleId(state as CombatState)
  if (!effectiveBoss) return false
  const def = getBossRuleDef(effectiveBoss)
  return Boolean(def?.disablesTilesUntilWipe && !state.shroudClearedThisFight)
}

export function isTileDisabled(tile: OwnedItemState | null | undefined): boolean {
  return Boolean(tile?.runtime?.disabledThisRound)
}

export function getActiveCharmCountWithPrism(state: CombatState, defId: string): number {
  let count = 0
  for (let i = 0; i < state.charms.length; i++) {
    const charm = state.charms[i]!
    if (!isCharmActive(state, charm.uid)) continue
    if (charm.defId === defId) {
      count += 1
      continue
    }
    if (charm.defId === 'blueprint_prism') {
      let cursor = i + 1
      const visited = new Set<number>([i])
      while (cursor < state.charms.length) {
        if (visited.has(cursor)) break
        visited.add(cursor)
        const target = state.charms[cursor]!
        if (!isCharmActive(state, target.uid)) break
        if (target.defId === 'blueprint_prism') {
          cursor += 1
          continue
        }
        const def = getCharmDef(target.defId)
        if (!def || !def.copyable || def.blacklistedForCopy) break
        if (target.defId === defId) count += 1
        break
      }
    }
  }
  return count
}

export function growWanderingPiece(
  piece: PieceInstance,
  state: CombatState,
  events: GameEvent[],
  cell?: CellIndex
): number {
  const compassCount = getActiveCharmCountWithPrism(state, 'drafting_compass')
  const gain = 2 + 4 * compassCount
  piece.wanderingBase = (piece.wanderingBase ?? 0) + gain
  events.push({
    type: 'TRIGGER_BADGE',
    source: 'Wandering',
    label: `Grew +${gain} Base`,
    cell,
    value: gain,
    tone: 'base'
  })
  return gain
}

export function notifyGamblersLedger(
  state: CombatState,
  events: GameEvent[],
  kind: 'base' | 'coins',
  cell?: CellIndex
): void {
  for (const charm of state.charms) {
    if (charm.defId !== 'gamblers_ledger' || !isCharmActive(state, charm.uid)) continue
    const cur = typeof charm.runtime.bonusMult === 'number' ? charm.runtime.bonusMult : 0
    if (kind === 'base') {
      const next = cur + 3
      charm.runtime.bonusMult = next
      events.push({
        type: 'TRIGGER_BADGE',
        source: "Gambler's Ledger",
        label: '+3 Mult',
        cell,
        value: 3,
        tone: 'mult'
      })
    } else {
      const next = Math.max(0, cur - 2)
      charm.runtime.bonusMult = next
      if (cur > 0) {
        events.push({
          type: 'TRIGGER_BADGE',
          source: "Gambler's Ledger",
          label: '-2 Mult',
          cell,
          value: -2,
          tone: 'mult'
        })
      }
    }
  }
}

export function getMirroredMaterialForCell(
  state: Pick<CombatState, 'grid' | 'tiles'> & Partial<Pick<CombatState, 'bossRule' | 'shroudClearedThisFight'>>,
  cell: CellIndex
): MaterialId | null {
  if (cell === 4) return null
  if (state.bossRule !== undefined && areTilesDisabledByShroud(state as Pick<CombatState, 'bossRule' | 'shroudClearedThisFight'>)) {
    return null
  }
  const tile = state.tiles[cell]
  if (tile?.defId !== 'mirror_tile' || isTileDisabled(tile)) return null
  const occupant = state.grid[cell]
  if (!occupant || occupant.owner !== 'player' || isPieceDisabled(occupant)) return null
  const center = state.grid[4]
  if (!center || center.owner !== 'player' || isPieceDisabled(center)) return null
  const rawMat = getEffectiveMaterial(center)
  if (!rawMat) return null
  if (getEffectiveMaterial(occupant) === rawMat) return null
  return rawMat
}

export function getMaterialMatchesAt(
  state: Pick<CombatState, 'grid' | 'tiles'>,
  cell: CellIndex,
  piece: PieceInstance,
  targets: readonly MaterialId[]
): boolean {
  if (getMaterialMatches(piece, targets)) return true
  const mirrored = getMirroredMaterialForCell(state, cell)
  if (!mirrored) return false
  if (mirrored === 'neon') return true
  if (targets.includes(mirrored)) return true
  if (mirrored === 'fiberglass' && targets.includes('glass')) return true
  return false
}

export function getSellValueForVolatile(): number {
  return 1
}

export function getSellValueForTrick(def: TrickDef | undefined): number {
  return Math.floor((def?.cost ?? 0) / 2)
}

export function canSellCharm(item: OwnedItemState): boolean {
  if (getDevCheats().disableEverlasting) return true
  return item.charmTag !== 'everlasting'
}

export function canDestroyCharm(item: OwnedItemState): boolean {
  if (getDevCheats().disableEverlasting) return true
  return item.charmTag !== 'everlasting'
}

export const UNREMOVABLE_EVERLASTING_CHARM_IDS: readonly string[] = [] as const

export function isItemPurifiable(item: OwnedItemState, kind: 'charm' | 'beacon'): boolean {
  if (kind === 'charm') {
    return (
      item.charmTag === 'rental'
      || (item.charmTag === 'everlasting' && !UNREMOVABLE_EVERLASTING_CHARM_IDS.includes(item.defId))
    )
  }
  return item.beaconTag === 'fragile' || item.beaconTag === 'anchoring'
}

export function canSellOrMoveBeacon(item: OwnedItemState): boolean {
  if (getDevCheats().unlockBeaconLockingInCombat) return true
  return item.beaconTag !== 'anchoring' && !item.locked
}

export function getSellValueForCharm(item: OwnedItemState, config: GameConfig): number {
  const def = getCharmDef(item.defId)
  if (def?.getSellValue) {
    return def.getSellValue(item, config)
  }
  if (def?.rarity === 'mythic') {
    return 7
  }
  if (item.charmTag === 'rental' && typeof item.paidCost === 'number') {
    return Math.max(config.economy.minSellValue, Math.floor(item.paidCost * config.economy.sellRatio))
  }
  return Math.max(config.economy.minSellValue, Math.floor((def?.cost ?? 2) * config.economy.sellRatio))
}

export function getBeaconLevel(item: OwnedItemState): number {
  const lvl = item.level ?? 1
  return Math.max(1, Math.floor(lvl))
}

export function getBeaconMaxUpgradeLevel(_def: BeaconDef): number {
  return 3
}

export function getBeaconMaxEffectLevel(_def: BeaconDef): number {
  return 4
}

export function getBeaconStepsToNextLevel(def: BeaconDef, level: number): number {
  const maxLvl = getBeaconMaxUpgradeLevel(def)
  if (level >= maxLvl) return 0
  // Standard: Lv 1 -> Lv 2 requires 1 copy; Lv 2 -> Lv 3 requires 2 copies
  return level === 1 ? 1 : 2
}

export function getEffectiveBeaconLevel(
  item: OwnedItemState,
  def: BeaconDef,
  crowned = false,
  astrolabeBonus = 0
): number {
  const base = getBeaconLevel(item)
  const boosted = base + (crowned ? 1 : 0) + Math.max(0, astrolabeBonus)
  return Math.max(1, Math.min(getBeaconMaxEffectLevel(def), boosted))
}

export function isBeaconMaxed(item: OwnedItemState, def: BeaconDef): boolean {
  return getBeaconLevel(item) >= getBeaconMaxUpgradeLevel(def)
}

export function areBeaconTagsMergeCompatible(
  tagA: OwnedItemState['beaconTag'] | null | undefined,
  tagB: OwnedItemState['beaconTag'] | null | undefined
): boolean {
  if ((tagA === 'fragile' && tagB === 'anchoring') || (tagA === 'anchoring' && tagB === 'fragile')) {
    return false
  }
  return true
}

export function resolveMergedBeaconTag(
  tagA: OwnedItemState['beaconTag'] | null | undefined,
  tagB: OwnedItemState['beaconTag'] | null | undefined
): OwnedItemState['beaconTag'] | undefined {
  if (tagA === 'fragile' || tagB === 'fragile') return 'fragile'
  if (tagA === 'anchoring' || tagB === 'anchoring') return 'anchoring'
  return undefined
}

export function rollFragileBeaconBreak(
  state: CombatState,
  lineId: LineId,
  rngState: RngState,
  events: GameEvent[]
): boolean {
  if (getDevCheats().disableBeaconShattering) return false
  const bItem = state.beacons[lineId]
  if (!bItem || bItem.beaconTag !== 'fragile') return false
  if (rollChance(1, 5, state, rngState, { isHazard: true })) {
    state.beacons[lineId] = null
    events.push({
      type: 'BEACON_BROKEN',
      lineId,
      defId: bItem.defId,
      reason: 'Fragile Beacon shattered!'
    })
    return true
  }
  return false
}

export function getBeaconTotalCopiesInvested(item: OwnedItemState, def: BeaconDef): number {
  const level = getBeaconLevel(item)
  let total = 1
  for (let l = 1; l < level; l++) {
    total += getBeaconStepsToNextLevel(def, l)
  }
  total += Math.max(0, item.upgradeProgress ?? 0)
  return total
}

export function addBeaconUpgradeStep(
  item: OwnedItemState,
  def: BeaconDef
): { upgraded: boolean; newLevel: number; progress: number; required: number } {
  const level = getBeaconLevel(item)
  const maxLvl = getBeaconMaxUpgradeLevel(def)
  if (level >= maxLvl) {
    return { upgraded: false, newLevel: level, progress: 0, required: 0 }
  }
  const required = getBeaconStepsToNextLevel(def, level)
  const nextProgress = (item.upgradeProgress ?? 0) + 1
  if (nextProgress >= required) {
    const newLevel = level + 1
    item.level = newLevel
    item.upgradeProgress = 0
    return {
      upgraded: true,
      newLevel,
      progress: 0,
      required: getBeaconStepsToNextLevel(def, newLevel)
    }
  }
  item.level = level
  item.upgradeProgress = nextProgress
  return {
    upgraded: false,
    newLevel: level,
    progress: nextProgress,
    required
  }
}

export function getSellValueForBeacon(item: OwnedItemState, config: GameConfig): number {
  const def = getBeaconDef(item.defId)
  const base = typeof item.paidCost === 'number' ? item.paidCost : (def?.cost ?? 2)
  const baseSell = Math.max(config.economy.minSellValue, Math.floor(base * config.economy.sellRatio))
  return baseSell * getBeaconLevel(item)
}

// --- Typed Beacon Categories ---

export const NON_VOLTAIC_BEACON_CATEGORIES: readonly TypedBeaconCategory[] = [
  'radiant',
  'vanguard',
  'kinetic',
  'fortune'
] as const

export function notifyFortuneBeaconCoins(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  coinsGained: number,
  events: GameEvent[]
): void {
  const ctx = { run, state, config, rngState: run.rngState, events }
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    getCharmDef(charm.defId)?.onFortuneBeaconCoins?.(ctx, coinsGained, charm)
  }
}

export function getUniqueEngravingsInPermanentBag(run: RunState): EngravingId[] {
  const set = new Set<EngravingId>()
  const list = run.combat
    ? [
        ...run.combat.drawPile,
        ...run.combat.discardPile,
        ...run.combat.hand.filter((p): p is PieceInstance => p !== null),
        ...run.combat.grid.filter((p): p is PieceInstance => p !== null && p.owner === 'player' && !p.isAnchor && !p.isVolatile)
      ]
    : run.permanentBag
  for (const p of list) {
    if (p.engraving) set.add(p.engraving)
  }
  return Array.from(set)
}

export function createUid(run: { uidCounter: number }, prefix: string): string {
  run.uidCounter += 1
  return `${prefix}_${run.uidCounter}`
}

export function createPieceInstance(opts: {
  uid: string
  owner?: 'player' | 'enemy'
  baseValue?: number
  isAnchor?: boolean
  isVolatile?: boolean
  disabledThisRound?: boolean
  material?: MaterialId
  engraving?: EngravingId
  volatileTrait?: VolatileId
}): PieceInstance {
  return {
    uid: opts.uid,
    owner: opts.owner ?? 'player',
    baseValue: opts.baseValue ?? 20,
    bonusBase: 0,
    bonusMult: 0,
    ...(opts.isAnchor ? { isAnchor: true } : {}),
    ...(opts.isVolatile ? { isVolatile: true } : {}),
    ...(opts.disabledThisRound ? { disabledThisRound: true } : {}),
    ...(opts.material ? { material: opts.material } : {}),
    ...(opts.engraving ? { engraving: opts.engraving } : {}),
    ...(opts.volatileTrait ? { volatileTrait: opts.volatileTrait } : {}),
    runtime: {}
  }
}

export function createStarterBag(run: RunState, config: GameConfig, setDef?: SetDefinition): PieceInstance[] {
  const bag: PieceInstance[] = []
  for (let i = 0; i < config.starterBagCount; i++) {
    bag.push(createPieceInstance({
      uid: createUid(run, 'piece'),
      owner: 'player',
      baseValue: config.basePieceValue
    }))
  }
  if (setDef?.startingMaterials) {
    let idx = 0
    for (const [matId, count] of Object.entries(setDef.startingMaterials) as Array<[MaterialId, number | undefined]>) {
      const n = count ?? 0
      for (let i = 0; i < n && idx < bag.length; i += 1, idx += 1) {
        bag[idx]!.material = matId
      }
    }
  }
  return bag
}

export function isPieceDisabled(piece: PieceInstance | null | undefined): boolean {
  if (!piece || piece.isVolatile) return false
  return Boolean(piece.disabledThisRound)
}

export function getEffectiveMaterial(piece: PieceInstance): MaterialId | undefined {
  if (isPieceDisabled(piece)) return undefined
  return piece.tempMaterial ?? piece.material
}

export function isPlainPiece(piece: PieceInstance): boolean {
  if (isPieceDisabled(piece)) return false
  return !piece.isAnchor && !getEffectiveMaterial(piece) && !piece.engraving && !piece.volatileTrait
}

export function getPermanentPlayerPieces(run: RunState, state?: CombatState | null): PieceInstance[] {
  if (state) {
    const onBoard = state.grid.filter(
      (p): p is PieceInstance => Boolean(p && p.owner === 'player' && !p.isAnchor && !p.isVolatile)
    )
    const inHand = state.hand.filter((p): p is PieceInstance => p !== null)
    return [...state.drawPile, ...state.discardPile, ...inHand, ...onBoard]
  }
  return run.permanentBag
}

export function getClearJadeMultValue(run: RunState, state?: CombatState | null): number {
  const round = state?.round ?? run.round
  let roundMult = 1
  const charms = state?.charms ?? run.charms
  for (const c of charms) {
    if (state && !isCharmActive(state, c.uid)) continue
    const rm = getCharmDef(c.defId)?.clearJadeRoundMult
    if (rm && rm > roundMult) roundMult = rm
  }
  return Number((5 + 0.5 * roundMult * round).toFixed(2))
}

export function getSeasonedBaseValue(run: RunState, state?: CombatState | null): number {
  const round = state?.round ?? run.round
  const charms = state?.charms ?? run.charms
  const hasCompass = charms.some(
    c => c.defId === 'drafting_compass' && (!state || isCharmActive(state, c.uid))
  )
  return 50 + (hasCompass ? 8 : 4) * round
}

export function isCharmActive(state: CombatState, charmUid: string): boolean {
  if (state.lockedCharmUids.includes(charmUid)) return false
  if (state.titheDisabledCharmUid === charmUid) return false
  const charm = state.charms.find(c => c.uid === charmUid)
  if (!charm) return false
  if (typeof charm.brittleRoundsLeft === 'number' && charm.brittleRoundsLeft <= 0) return false
  return true
}

export function getEffectiveBossRuleId(state: CombatState): string | null {
  if (!state.bossRule) return null
  return state.bossRule
}

export function tryNegateBossSealCrackLock(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[],
  reason: string
): boolean {
  if (state.censorsSealUsedThisRound) return false
  const seal = state.charms.find(
    c => isCharmActive(state, c.uid) && getCharmDef(c.defId)?.negatesBossSealCrackLock
  )
  if (!seal) return false
  state.censorsSealUsedThisRound = true
  addCoins(state, 3, events, "Censor's Seal")
  addAegis(state, config, 1, events, "Censor's Seal")
  events.push({
    type: 'TRIGGER_BADGE',
    source: "Censor's Seal",
    label: `Negated ${reason}`,
    tone: 'coins',
    value: 3
  })
  return true
}

export function notifyEnemyRemoved(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[]
): void {
  const ctx = { run, state, config, rngState: run.rngState, events }
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    getCharmDef(charm.defId)?.onEnemyRemoved?.(ctx, charm)
  }
}

export function notifyEnemyRemovedUnscored(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[]
): void {
  run.enemyPiecesDestroyedUnscoredThisRun = (run.enemyPiecesDestroyedUnscoredThisRun ?? 0) + 1
  const ctx = { run, state, config, rngState: run.rngState, events }
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    getCharmDef(charm.defId)?.onEnemyRemovedUnscored?.(ctx, charm)
  }
  notifyEnemyRemoved(run, state, config, events)
}

export function notifyGlassShattered(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[]
): void {
  const ctx = { run, state, config, rngState: run.rngState, events }
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    getCharmDef(charm.defId)?.onGlassShattered?.(ctx, charm)
  }
}

export function hasActiveCharm(state: CombatState, defId: string): boolean {
  return state.charms.some(c => c.defId === defId && isCharmActive(state, c.uid))
}

export function getDiscardCap(state: { charms: { defId: string; uid: string; brittleRoundsLeft?: number }[]; lockedCharmUids?: string[] }, config: GameConfig): number {
  const locked = state.lockedCharmUids ?? []
  let bonus = 0
  for (const c of state.charms) {
    if (locked.includes(c.uid)) continue
    if (typeof c.brittleRoundsLeft === 'number' && c.brittleRoundsLeft <= 0) continue
    const def = getCharmDef(c.defId)
    if (def?.discardBonus) bonus += def.discardBonus
  }
  return config.baseDiscardsPerRound + bonus
}

export function getCombinedOwnedSellValue(
  state: { charms: OwnedItemState[]; beacons: Record<LineId, OwnedItemState | null> },
  config: GameConfig
): number {
  let total = 0
  for (const c of state.charms) {
    total += getSellValueForCharm(c, config)
  }
  for (const key of Object.keys(state.beacons) as LineId[]) {
    const b = state.beacons[key]
    if (b) total += getSellValueForBeacon(b, config)
  }
  return total
}

export function countPermanentMaterial(
  run: RunState,
  target: MaterialId
): number {
  const list = run.combat
    ? [
        ...run.combat.drawPile,
        ...run.combat.discardPile,
        ...run.combat.hand.filter((p): p is PieceInstance => p !== null),
        ...run.combat.grid.filter((p): p is PieceInstance => p !== null && p.owner === 'player' && !p.isAnchor && !p.isVolatile)
      ]
    : run.permanentBag
  return list.filter(p => getMaterialMatches(p, [target])).length
}

export function getConnectedCopperTileCells(state: CombatState, startCell: CellIndex): CellIndex[] {
  const visited = new Set<number>([startCell])
  const queue: CellIndex[] = [startCell]
  const result: CellIndex[] = []
  while (queue.length > 0) {
    const cur = queue.shift()!
    for (const next of getOrthogonalNeighbors(cur)) {
      if (visited.has(next)) continue
      const p = state.grid[next]
      if (!p || p.owner !== 'player') continue
      if (!getMaterialMatchesAt(state, next, p, ['copper'])) continue
      visited.add(next)
      queue.push(next)
      if (state.tiles[next] !== null) {
        result.push(next)
      }
    }
  }
  result.sort((a, b) => a - b)
  return result
}

export function getVolatileTrayCap(state: { charms: { defId: string; uid: string; brittleRoundsLeft?: number }[]; lockedCharmUids?: string[] }, config: GameConfig): number {
  const locked = state.lockedCharmUids ?? []
  const extra = state.charms.some(c =>
    c.defId === 'smugglers_pocket'
    && !locked.includes(c.uid)
    && (typeof c.brittleRoundsLeft !== 'number' || c.brittleRoundsLeft > 0)
  )
    ? 3
    : 0
  return config.volatileTrayCap + extra
}

export function withPerRoundCap(
  state: CombatState,
  key: string,
  maxPerRound: number,
  fn: () => void,
  _opts: { respectFatigue?: boolean } = {}
): boolean {
  const used = state.capUsage[key] ?? 0
  if (used >= maxPerRound) return false
  state.capUsage[key] = used + 1
  fn()
  return true
}

export function addCoins(
  state: CombatState,
  amount: number,
  events: GameEvent[],
  source: string,
  _allowInFatigue = false
): number {
  if (amount === 0) return 0
  if (amount > 0 && getEffectiveBossRuleId(state) === 'taxman') {
    events.push({ type: 'BOSS_EVENT', bossRule: 'taxman', message: `${source}: $0 (Taxman)` })
    return 0
  }
  state.coins += amount
  if (amount > 0) {
    state.coinsEarnedThisRound = (state.coinsEarnedThisRound ?? 0) + amount
    if (source.startsWith('Gold')) {
      state.goldCoinsEarnedThisCombat = (state.goldCoinsEarnedThisCombat ?? 0) + amount
    }
  }
  events.push({ type: 'COINS_CHANGED', delta: amount, total: state.coins, source })
  return amount
}

export function addVolatileToTray(
  state: CombatState,
  piece: PieceInstance,
  events: GameEvent[],
  config: GameConfig,
  source: string
): boolean {
  const cap = getVolatileTrayCap(state, config)
  if (state.volatileTray.length >= cap) {
    // Lossy overflow guardrail: fizzles with no coin payout and no destroyed trigger.
    events.push({ type: 'VOLATILE_FIZZLED', source })
    return false
  }
  piece.isVolatile = true
  state.volatileTray.push(piece)
  events.push({ type: 'VOLATILE_GAINED', pieceUid: piece.uid, source })
  return true
}

export function addAegis(
  state: CombatState,
  config: GameConfig,
  amount: number,
  events: GameEvent[],
  source: string
): number {
  if (amount <= 0) return 0
  const maxStacks = config.aegisMaxStacks ?? 3
  const before = state.aegisStacks
  state.aegisStacks = Math.min(maxStacks, state.aegisStacks + amount)
  const gained = state.aegisStacks - before
  if (gained > 0) {
    events.push({ type: 'AEGIS_GAINED', total: state.aegisStacks, source })
  }
  return gained
}

export function notifyKaleidoscopeBeaconTriggered(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[],
  beaconItem: OwnedItemState,
  beaconDef: BeaconDef,
  effectiveLevel: number,
  triggeredCell?: CellIndex
): void {
  const noop = () => {}
  const placeholderLine: CompletedLine = { id: 'R0', beaconLineId: null, cells: [0, 1, 2], isDiagonal: false }
  for (const charm of state.charms) {
    if (charm.defId !== 'kaleidoscope') continue
    if (!isCharmActive(state, charm.uid)) continue
    const cDef = getCharmDef(charm.defId)
    if (!cDef?.onBeaconTriggered) continue
    cDef.onBeaconTriggered(
      {
        run,
        state,
        config,
        rngState: run.rngState,
        events,
        line: placeholderLine,
        lineCount: 0,
        pieces: [],
        addBase: noop,
        addMult: noop,
        mulMult: noop,
        addFollowUp: noop,
        healPlayer: noop,
        gainAegis: noop,
        isPrismCopy: false,
        actorUid: charm.uid,
        triggeredCell
      },
      beaconItem,
      beaconDef,
      effectiveLevel,
      charm
    )
  }
}

export function getGuidingStarBeaconLinesForCell(
  state: CombatState,
  cell: CellIndex
): LineId[] {
  const lines: LineId[] = []
  for (const lineId of LINE_ORDER) {
    if (!STANDARD_LINES[lineId].includes(cell)) continue
    const b = state.beacons[lineId]
    if (!b) continue
    const bDef = getBeaconDef(b.defId)
    if (!bDef?.grantsGuidingStar) continue
    lines.push(lineId)
  }
  return lines
}

export function getGuidingStarRollsForCell(
  state: CombatState,
  cell: CellIndex
): number {
  let best = 1
  for (const lineId of getGuidingStarBeaconLinesForCell(state, cell)) {
    const b = state.beacons[lineId]!
    const bDef = getBeaconDef(b.defId)!
    const effLvl = getEffectiveBeaconLevel(
      b,
      bDef,
      state.crowningActiveThisSession,
      hasActiveCharm(state, 'astrolabe') ? 1 : 0
    )
    const rolls = [2, 3, 4, 5][Math.max(0, Math.min(3, effLvl - 1))] ?? 2
    if (rolls > best) best = rolls
  }
  return best
}

export function calculateWipePreview(state: CombatState, config: GameConfig): WipePreview {
  const nextWipeNumber = state.wipeCountThisFight + 1
  const effectiveBoss = getEffectiveBossRuleId(state)
  const bossPct = state.wipeBossPctOverride ?? config.defaultBossWipePct
  const rawBossDmg = effectiveBoss === 'auditor' || effectiveBoss === 'chronophage'
    ? 0
    : Math.floor(state.enemyMaxHp * bossPct)

  const basePlayerDmg = state.wipeBasePlayerOverride ?? config.defaultWipeBasePlayerDmg
  let playerDamage = basePlayerDmg * Math.pow(2, nextWipeNumber - 1)

  const negatedBySmoke = state.smokeActive
  if (negatedBySmoke) {
    playerDamage = 0
  } else {
    if (hasActiveCharm(state, 'hardened_shell')) {
      playerDamage = Math.min(2, playerDamage)
    }
  }

  const blockedByAegis = !negatedBySmoke && playerDamage > 0 && state.aegisStacks > 0
  if (blockedByAegis) {
    const blocked = Math.min(state.aegisStacks, playerDamage)
    playerDamage -= blocked
  }

  return {
    bossDamage: rawBossDmg,
    playerDamage,
    blockedByAegis,
    negatedBySmoke,
    nextWipeNumber
  }
}

export function getInBoundsConveyorDirections(
  cell: CellIndex
): Array<'up' | 'down' | 'left' | 'right'> {
  const { row, col } = getCellCoords(cell)
  const dirs: Array<'up' | 'down' | 'left' | 'right'> = []
  if (row > 0) dirs.push('up')
  if (row < 2) dirs.push('down')
  if (col > 0) dirs.push('left')
  if (col < 2) dirs.push('right')
  return dirs
}

export function buildTileRuntimeForCell(
  def: { id: string; initRuntime?: () => JsonRecord },
  cell: CellIndex,
  rngState: RngState
): JsonRecord {
  const runtime: JsonRecord = def.initRuntime ? { ...def.initRuntime() } : {}
  if (def.id === 'conveyor_tile') {
    runtime.direction = pickRandom(getInBoundsConveyorDirections(cell), rngState) ?? 'right'
  }
  return runtime
}

export function getCellCoords(cell: CellIndex): { row: number; col: number } {
  return { row: Math.floor(cell / 3), col: cell % 3 }
}

export function isOrthogonallyAdjacent(a: CellIndex, b: CellIndex): boolean {
  const ca = getCellCoords(a)
  const cb = getCellCoords(b)
  return Math.abs(ca.row - cb.row) + Math.abs(ca.col - cb.col) === 1
}

export function getOrthogonalNeighbors(cell: CellIndex): CellIndex[] {
  const { row, col } = getCellCoords(cell)
  const result: CellIndex[] = []
  if (row > 0) result.push(((row - 1) * 3 + col) as CellIndex)
  if (row < 2) result.push(((row + 1) * 3 + col) as CellIndex)
  if (col > 0) result.push((row * 3 + (col - 1)) as CellIndex)
  if (col < 2) result.push((row * 3 + (col + 1)) as CellIndex)
  return result
}

export function getLineLabel(lineId: LineId): string {
  const cells = STANDARD_LINES[lineId]
  return `${lineId} (${cells.join('-')})`
}

export function countPermanentBagPieces(run: RunState): number {
  if (run.combat) {
    const onBoard = run.combat.grid.filter(
      p => p && p.owner === 'player' && !p.isAnchor && !p.isVolatile
    ).length
    const inHand = run.combat.hand.filter(p => p !== null).length
    return run.combat.drawPile.length + run.combat.discardPile.length + inHand + onBoard
  }
  return run.permanentBag.length
}

export function getEffectivePermanentBagSize(run: RunState): number {
  if (run.combat) {
    const onBoard = run.combat.grid.filter(
      p => p && p.owner === 'player' && !p.isAnchor && !p.isVolatile && !p.isVanishing
    ).length
    const inHand = run.combat.hand.filter(p => p !== null && !p.isVanishing).length
    return run.combat.drawPile.length + run.combat.discardPile.length + inHand + onBoard
  }
  return run.permanentBag.length
}

export function createEmptyBeacons(): Record<LineId, null> {
  return {
    R0: null,
    R1: null,
    R2: null,
    C0: null,
    C1: null,
    C2: null,
    D0: null,
    D1: null
  }
}
