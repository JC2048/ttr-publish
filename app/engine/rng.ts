import type { CombatState, RngState } from './types'

/**
 * Advances a plain JSON Mulberry32 PRNG state and returns a float in [0, 1).
 * Zero global state, fully deterministic.
 */
export function nextFloat(rngState: RngState): number {
  let t = (rngState.s = (rngState.s + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function nextInt(rngState: RngState, maxExclusive: number): number {
  if (maxExclusive <= 0) return 0
  return Math.floor(nextFloat(rngState) * maxExclusive)
}

export function shuffleInPlace<T>(items: T[], rngState: RngState): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(rngState, i + 1)
    const tmp = items[i]!
    items[i] = items[j]!
    items[j] = tmp
  }
  return items
}

export function pickRandom<T>(items: readonly T[], rngState: RngState): T | null {
  if (items.length === 0) return null
  return items[nextInt(rngState, items.length)] ?? null
}

export function rollChance(
  numerator: number,
  denominator: number,
  state: CombatState,
  rngState: RngState,
  opts: { isHazard?: boolean; hasGuidingStar?: boolean } = {}
): boolean {
  if (denominator <= 0) return false
  const hasLoadedDie = state.charms.some(c => c.defId === 'loaded_die' && !state.lockedCharmUids.includes(c.uid))
  const hasWeightedCoin = state.charms.some(c => c.defId === 'weighted_coin' && !state.lockedCharmUids.includes(c.uid))

  let num = numerator

  // Loaded Die doubles ALL probability numerators (including hazards like Glass shatter).
  if (hasLoadedDie) num *= 2

  // Weighted Coin adds pity stacks ONLY to friendly (!isHazard) rolls.
  if (!opts.isHazard && hasWeightedCoin) {
    num += state.weightedCoinPity
  }

  const prob = Math.min(1, Math.max(0, num / denominator))
  const rollOnce = () => nextFloat(rngState) < prob
  const success = opts.hasGuidingStar && !opts.isHazard
    ? (rollOnce() || rollOnce())
    : rollOnce()

  if (!opts.isHazard && hasWeightedCoin) {
    state.weightedCoinPity = success ? 0 : state.weightedCoinPity + 1
  }

  return success
}
