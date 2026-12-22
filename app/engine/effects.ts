import type { GameConfig } from './config'
import { getBeaconDef, getBossRuleDef, getCharmDef, type TrickDef } from './factories'
import type {
  CellIndex,
  CombatState,
  EngravingId,
  GameEvent,
  LineId,
  MaterialId,
  OwnedItemState,
  PieceInstance,
  RunState,
  VolatileId,
  WipePreview
} from './types'
import { STANDARD_LINES } from './types'

export const VOLATILE_MATERIAL_SUBS: Partial<Record<MaterialId, MaterialId>> = {
  jade: 'clear_jade',
  glass: 'fiberglass'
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
  run: { uidCounter: number },
  config: GameConfig,
  opts: {
    material?: MaterialId
    engraving?: EngravingId
    volatileTrait?: VolatileId
  }
): PieceInstance {
  const sub = substituteForVolatile({ material: opts.material, engraving: opts.engraving })
  return createPieceInstance({
    uid: createUid(run, 'vpiece'),
    owner: 'player',
    baseValue: config.basePieceValue,
    isVolatile: true,
    material: sub.material,
    engraving: sub.engraving,
    volatileTrait: opts.volatileTrait
  })
}

/**
 * Centralized Material overwrite helper (V4 Rule 3.1):
 * Replacing a piece's Material resets any grown Material stat bonus (bonusMult = 0).
 */
export function applyMaterialToPiece(piece: PieceInstance, newMaterial: MaterialId): void {
  if (piece.material !== undefined) {
    piece.bonusMult = 0
  }
  piece.material = newMaterial
}

export function getMaterialMatches(piece: PieceInstance, targets: readonly MaterialId[]): boolean {
  const eff = getEffectiveMaterial(piece)
  if (!eff) return false
  if (eff === 'neon') return true
  if (targets.includes(eff)) return true
  if (eff === 'fiberglass' && targets.includes('glass')) return true
  return false
}

export function getSellValueForVolatile(): number {
  return 2
}

export function getSellValueForTrick(def: TrickDef | undefined): number {
  return Math.floor((def?.cost ?? 0) / 2)
}

export function canSellCharm(item: OwnedItemState): boolean {
  return item.charmTag !== 'everlasting'
}

export function canDestroyCharm(item: OwnedItemState): boolean {
  return item.charmTag !== 'everlasting'
}

export function canSellOrMoveBeacon(item: OwnedItemState): boolean {
  return item.beaconTag !== 'anchoring'
}

export function getSellValueForCharm(item: OwnedItemState, config: GameConfig): number {
  const def = getCharmDef(item.defId)
  if (def?.getSellValue) {
    return def.getSellValue(item, config)
  }
  if (item.charmTag === 'rental' && typeof item.paidCost === 'number') {
    return Math.max(config.economy.minSellValue, Math.floor(item.paidCost * config.economy.sellRatio))
  }
  return Math.max(config.economy.minSellValue, Math.floor((def?.cost ?? 2) * config.economy.sellRatio))
}

export function getSellValueForBeacon(item: OwnedItemState, config: GameConfig): number {
  const def = getBeaconDef(item.defId)
  const base = typeof item.paidCost === 'number' ? item.paidCost : (def?.cost ?? 2)
  return Math.max(config.economy.minSellValue, Math.floor(base * config.economy.sellRatio))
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
  material?: MaterialId
  engraving?: EngravingId
  volatileTrait?: VolatileId
}): PieceInstance {
  return {
    uid: opts.uid,
    owner: opts.owner ?? 'player',
    baseValue: opts.baseValue ?? 25,
    bonusBase: 0,
    bonusMult: 0,
    ...(opts.isAnchor ? { isAnchor: true } : {}),
    ...(opts.isVolatile ? { isVolatile: true } : {}),
    ...(opts.material ? { material: opts.material } : {}),
    ...(opts.engraving ? { engraving: opts.engraving } : {}),
    ...(opts.volatileTrait ? { volatileTrait: opts.volatileTrait } : {}),
    runtime: {}
  }
}

export function createStarterBag(run: RunState, config: GameConfig): PieceInstance[] {
  const bag: PieceInstance[] = []
  for (let i = 0; i < config.starterBagCount; i++) {
    bag.push(createPieceInstance({
      uid: createUid(run, 'piece'),
      owner: 'player',
      baseValue: config.basePieceValue
    }))
  }
  return bag
}

export function getEffectiveMaterial(piece: PieceInstance): MaterialId | undefined {
  return piece.tempMaterial ?? piece.material
}

export function isPlainPiece(piece: PieceInstance): boolean {
  return !piece.isAnchor && !getEffectiveMaterial(piece) && !piece.engraving && !piece.volatileTrait
}

export function isCharmActive(state: CombatState, charmUid: string): boolean {
  if (state.lockedCharmUids.includes(charmUid)) return false
  const charm = state.charms.find(c => c.uid === charmUid)
  if (!charm) return false
  if (typeof charm.brittleRoundsLeft === 'number' && charm.brittleRoundsLeft <= 0) return false
  return true
}

export function getEffectiveBossRuleId(state: CombatState): string | null {
  if (!state.bossRule) return null
  if (hasActiveCharm(state, 'hecklers_mask')) {
    const def = getBossRuleDef(state.bossRule)
    if (def?.bossClass === 'minor') return null
  }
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
  events.push({
    type: 'TRIGGER_BADGE',
    source: "Censor's Seal",
    label: `Negated ${reason}`,
    tone: 'coins',
    value: 3
  })
  return true
}

export function notifyEnemyRemovedUnscored(
  run: RunState,
  state: CombatState,
  config: GameConfig,
  events: GameEvent[]
): void {
  const ctx = { run, state, config, rngState: run.rngState, events }
  for (const charm of state.charms) {
    if (!isCharmActive(state, charm.uid)) continue
    getCharmDef(charm.defId)?.onEnemyRemovedUnscored?.(ctx, charm)
  }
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
      if (!getMaterialMatches(p, ['copper'])) continue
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
  opts: { respectFatigue?: boolean } = {}
): boolean {
  if (opts.respectFatigue && state.fatigueActive) return false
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
  allowInFatigue = false
): number {
  if (amount === 0) return 0
  if (amount > 0 && getEffectiveBossRuleId(state) === 'taxman') {
    events.push({ type: 'BOSS_EVENT', bossRule: 'taxman', message: `${source}: $0 (Taxman)` })
    return 0
  }
  if (amount > 0 && state.fatigueActive && !allowInFatigue) {
    events.push({ type: 'TRIGGER_BADGE', source, label: 'Fatigued (0c)', tone: 'coins', value: 0 })
    return 0
  }
  state.coins += amount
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

export function calculateWipePreview(state: CombatState, config: GameConfig): WipePreview {
  const nextWipeNumber = state.wipeCountThisFight + 1
  const bossPct = state.wipeBossPctOverride ?? config.defaultBossWipePct
  const rawBossDmg = state.bossRule === 'auditor' || state.bossRule === 'chronophage'
    ? 0
    : Math.floor(state.enemyMaxHp * bossPct)

  const basePlayerDmg = state.wipeBasePlayerOverride ?? config.defaultWipeBasePlayerDmg
  let rawPlayerDmg = basePlayerDmg * Math.pow(2, nextWipeNumber - 1)

  const negatedBySmoke = state.smokeActive
  if (negatedBySmoke) {
    rawPlayerDmg = 0
  } else if (hasActiveCharm(state, 'hardened_shell')) {
    rawPlayerDmg = Math.min(2, rawPlayerDmg)
  }

  const blockedByAegis = !negatedBySmoke && rawPlayerDmg > 0 && state.aegisStacks > 0
  const playerDamage = blockedByAegis
    ? Math.min(config.aegisCap, Math.max(0, rawPlayerDmg - config.aegisAbsorb))
    : rawPlayerDmg

  return {
    bossDamage: rawBossDmg,
    playerDamage,
    blockedByAegis,
    negatedBySmoke,
    nextWipeNumber,
    fatigueWillTrigger: nextWipeNumber >= config.fatigueWipeThreshold || state.turn >= config.fatigueTurnThreshold
  }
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
