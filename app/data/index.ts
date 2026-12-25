// Side-effect barrel importing all declarative registries once so factories populate deterministically.
import './materials'
import './engravings'
import './volatiles'
import './tiles'
import './beacons'
import './charms'
import './tricks'
import './bosses'

export { MATERIALS } from './materials'
export { ENGRAVINGS } from './engravings'
export { VOLATILES } from './volatiles'
export { TILES } from './tiles'
export { BEACONS } from './beacons'
export { CHARMS } from './charms'
export { TRICKS } from './tricks'
export { BOSS_RULES } from './bosses'
export { DIFFICULTY_TIERS, getDifficultyTierDef } from './difficultyTiers'
export { SETS, SET_ORDER, MOSAIC_TILE_POOL, getSetDef, type SetDefinition } from './sets'
export {
  ACHIEVEMENTS,
  ACHIEVEMENT_STAT_KEYS,
  MYTHIC_PRESTIGE_REQUIREMENT,
  getAchievementDef,
  getUnlockAchievementForCharm,
  getUnlockAchievementForBeacon,
  type AchievementCategory,
  type AchievementDef,
  type AchievementStatKey
} from './achievements'
