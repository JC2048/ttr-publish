import { isCharmActive } from './effects'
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
  opts: {
    isHazard?: boolean
    hasGuidingStar?: boolean
    guidingStarRolls?: number
    rabbitsFootMode?: 'positive_reroll' | 'prevent_hazard'
  } = {}
): boolean {
  if (denominator <= 0) return false
  const loadedDieCount = state.charms.filter(c => c.defId === 'loaded_die' && isCharmActive(state, c.uid)).length
  const weightedCoinCount = state.charms.filter(c => c.defId === 'weighted_coin' && isCharmActive(state, c.uid)).length
  const rabbitsFootCount = state.charms.filter(c => c.defId === 'rabbits_foot' && isCharmActive(state, c.uid)).length

  let num = numerator

  // Loaded Die doubles ALL probability numerators (including hazards like Glass shatter).
  if (loadedDieCount > 0) num *= Math.pow(2, loadedDieCount)

  // Weighted Coin adds pity stacks ONLY to friendly (!isHazard) rolls.
  if (!opts.isHazard && weightedCoinCount > 0) {
    num += state.weightedCoinPity
  }

  const prob = Math.min(1, Math.max(0, num / denominator))
  const rollOnce = () => nextFloat(rngState) < prob
  const friendlyRolls = opts.isHazard
    ? 1
    : Math.max(1, opts.guidingStarRolls ?? (opts.hasGuidingStar ? 2 : 1))
  const rollFriendly = () => {
    let hit = false
    for (let i = 0; i < friendlyRolls; i++) {
      if (rollOnce()) hit = true
    }
    return hit
  }
  let success = rollFriendly()

  // Rabbit's Foot (hidden): 25% chance per copy to reroll failed Fated/Destined/Roulette rolls
  // and take the better result, or 25% chance per copy to prevent a Glass shatter roll.
  if (rabbitsFootCount > 0) {
    if (opts.rabbitsFootMode === 'positive_reroll' && !success) {
      for (let i = 0; i < rabbitsFootCount; i++) {
        if (nextFloat(rngState) < 0.25) {
          success = rollFriendly()
          if (success) break
        }
      }
    } else if (opts.rabbitsFootMode === 'prevent_hazard' && success) {
      for (let i = 0; i < rabbitsFootCount; i++) {
        if (nextFloat(rngState) < 0.25) {
          success = false
          break
        }
      }
    }
  }

  if (!opts.isHazard && weightedCoinCount > 0) {
    state.weightedCoinPity = success ? 0 : state.weightedCoinPity + 1
  }

  return success
}
