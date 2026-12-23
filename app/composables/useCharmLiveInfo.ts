import { getEffectiveSpeeds } from '~/engine/actionGauge'
import type { GameConfig } from '~/engine/config'
import {
  countPermanentMaterial,
  getEffectivePermanentBagSize,
  getMaterialMatches,
  getSellValueForCharm,
  getVolatileTrayCap,
  isCharmActive,
  isPlainPiece
} from '~/engine/effects'
import { getBeaconDef, getCharmDef } from '~/engine/factories'
import { resolveCopySnapshots } from '~/engine/scoringPipeline'
import {
  LINE_ORDER,
  formatScoreNumber,
  type CombatState,
  type OwnedItemState,
  type RunState
} from '~/engine/types'

function numRuntime(item: OwnedItemState, key: string): number {
  const v = item.runtime[key]
  return typeof v === 'number' ? v : 0
}

export function getCharmDynamicValueSuffix(
  charm: OwnedItemState,
  run: RunState | null,
  combat: CombatState | null,
  config: GameConfig
): string | null {
  const id = charm.defId
  const coins = combat ? combat.coins : (run?.coins ?? 0)
  const charms = combat ? combat.charms : (run?.charms ?? [])
  const beacons = combat ? combat.beacons : run?.beacons
  const volatileTray = combat ? combat.volatileTray : (run?.volatileTray ?? [])

  switch (id) {
    // Growth Charms (19)
    case 'phoenix_ash':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    case 'volatile_foundry':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    case 'pendulum_weight':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'pawn_ticket':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'amber_censer':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult})`
    case 'merchants_receipt':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult})`
    case 'stopwatch_chain':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'trident_crest':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'multBonus'))} Mult})`
    case 'shatter_jar':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'multBonus'))} Mult})`
    case 'resin_vial':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'etchers_loupe':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult})`
    case 'vulture_claw':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'pumice_block':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'multBonus'))} Mult})`
    case 'kaleidoscope': {
      const cat = typeof charm.runtime.targetCategory === 'string' ? charm.runtime.targetCategory : 'radiant'
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult} · Target: ${cat})`
    }
    case 'scarlet_core':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    case 'jetstream_dial': {
      const adv = combat
        ? Math.max(0, Math.floor(
            getEffectiveSpeeds(combat, config.globalEnemySlowCap).playerSpeed
            - getEffectiveSpeeds(combat, config.globalEnemySlowCap).enemySpeed
          ))
        : 0
      return `(Current: {base:+${formatScoreNumber(adv)} Base})`
    }
    case 'assay_mark':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'arc_relay':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult})`
    case 'brass_piggybank': {
      const banked = numRuntime(charm, 'bankedCoins')
      const sellVal = getSellValueForCharm(charm, config)
      return `(Banked {coins:$${banked}} · Sell {coins:$${sellVal}})`
    }

    // State / Progress Charms (5)
    case 'aegis_generator':
      return `(Progress: {count:${numRuntime(charm, 'linesCount')} / 2 lines})`
    case 'runic_tablet': {
      const eng = combat?.runicTabletEngraving ?? (typeof charm.runtime.activeEngraving === 'string' ? charm.runtime.activeEngraving : 'None')
      return `(Target: ${eng})`
    }
    case 'weighted_coin':
      return `(Pity: {chance:+${combat?.weightedCoinPity ?? 0}})`
    case 'gilded_compass':
      return `(Banked: {count:${run?.bankedFreeRerolls ?? 0} / 3 rerolls})`
    case 'blueprint_prism': {
      const idx = charms.findIndex(c => c.uid === charm.uid)
      let targetName: string | null = null
      if (idx >= 0) {
        let cursor = idx + 1
        while (cursor < charms.length) {
          const cand = charms[cursor]!
          if (combat && !isCharmActive(combat, cand.uid)) break
          if (cand.defId === 'blueprint_prism') {
            cursor += 1
            continue
          }
          const def = getCharmDef(cand.defId)
          if (def && def.copyable && !def.blacklistedForCopy) {
            targetName = def.name
          }
          break
        }
      }
      return `{count:(Currently Copying: ${targetName ?? 'None'})}`
    }

    // Live Computed Charms (14)
    case 'wooden_cross': {
      const count = combat
        ? combat.grid.filter(p => p && p.owner === 'player' && isPlainPiece(p)).length
        : 0
      return `(Current: {base:+${formatScoreNumber(15 * count)} Base})`
    }
    case 'solar_dial': {
      const lineId = combat?.solarDialLineId ?? run?.solarDialLineId ?? null
      const turns = combat?.solarDialTurns ?? run?.solarDialTurns ?? 0
      const multStr = formatScoreNumber(1 + 0.5 * turns)
      return `(Currently scoring ${lineId ?? 'None'} · {mult:×${multStr} Mult})`
    }
    case 'collectors_tray': {
      const unique = run ? new Set(run.permanentBag.filter(p => p.engraving).map(p => p.engraving)).size : 0
      return `(Current: {base:+${formatScoreNumber(10 * unique)} Base})`
    }
    case 'bullion_bar':
      return `(Current: {base:+${formatScoreNumber(coins)} Base})`
    case 'gilded_boot':
      return `(Current: {mult:×${formatScoreNumber(1 + 0.1 * Math.floor(coins / 3))} Mult})`
    case 'tachometer_dial': {
      const diff = combat
        ? (() => {
            const s = getEffectiveSpeeds(combat, config.globalEnemySlowCap)
            return Math.max(0, s.playerSpeed - s.enemySpeed)
          })()
        : 0
      return `(Current: {mult:+${formatScoreNumber(2 * Math.floor(diff / 15))} Mult})`
    }
    case 'crystal_goblet': {
      const count = run ? countPermanentMaterial(run, 'glass') : 0
      return `(Current: {mult:+${formatScoreNumber(count)} Mult})`
    }
    case 'iron_ingot': {
      const hand = combat ? combat.hand : (run?.shop?.previewHand ?? [])
      const count = hand.filter(p => p && getMaterialMatches(p, ['steel'])).length
      return `(Current: {base:+${formatScoreNumber(3 * count)} Base})`
    }
    case 'imperial_pendant': {
      const count = run ? countPermanentMaterial(run, 'jade') : 0
      return `(Current: {mult:×${formatScoreNumber(1 + 0.2 * count)} Mult})`
    }
    case 'empty_holster': {
      const cap = getVolatileTrayCap({ charms }, config)
      const empty = Math.max(0, cap - volatileTray.length)
      return `(Current: {mult:×${formatScoreNumber(Math.max(1, empty))} Mult})`
    }
    case 'appraisers_scale': {
      const sum = charms
        .filter(c => c.uid !== charm.uid)
        .reduce((acc, c) => acc + getSellValueForCharm(c, config), 0)
      return `(Current: {base:+${formatScoreNumber(sum)} Base})`
    }
    case 'minimalist_box': {
      const empty = Math.max(0, config.charmCap - charms.length)
      return `(Current: {mult:+${formatScoreNumber(5 * empty)} Mult})`
    }
    case 'ruby_brooch': {
      const count = beacons
        ? LINE_ORDER.filter(id => {
            const b = beacons[id]
            return b && getBeaconDef(b.defId)?.beaconCategory === 'radiant'
          }).length
        : 0
      return `(Current: {mult:+${formatScoreNumber(count)} Mult})`
    }
    case 'granite_lens': {
      const count = beacons
        ? LINE_ORDER.filter(id => {
            const b = beacons[id]
            return b && getBeaconDef(b.defId)?.beaconCategory === 'vanguard'
          }).length
        : 0
      return `(Current: {base:+${formatScoreNumber(10 * count)} Base})`
    }

    // Once / Limit Charms (10)
    case 'coin_purse': {
      if (!combat) return null
      const used = combat.capUsage[`coin_purse_${charm.uid}`] ?? combat.capUsage['coin_purse'] ?? 0
      return `(Remaining: {count:${Math.max(0, 3 - used)} / 3 left})`
    }
    case 'split_coin': {
      if (!combat) return null
      const used = combat.capUsage[`split_coin_money_${charm.uid}`] ?? combat.capUsage['split_coin_money'] ?? 0
      return `(Remaining: {count:${Math.max(0, 2 - used)} / 2 left})`
    }
    case 'midas_ring': {
      if (!combat) return null
      const used = combat.capUsage[`midas_ring_${charm.uid}`] ?? combat.capUsage['midas_ring'] ?? 0
      return `(Remaining: {count:${Math.max(0, 2 - used)} / 2 left})`
    }
    case 'tariff_stamp': {
      if (!combat) return null
      const used = combat.capUsage[`tariff_stamp_${charm.uid}`] ?? 0
      return `(Remaining: {count:${Math.max(0, 3 - used)} / 3 left})`
    }
    case 'censors_seal':
      if (!combat) return null
      return `(${combat.censorsSealUsedThisRound ? 'Spent' : 'Ready'})`
    case 'apothecarys_cauldron':
      if (!combat) return null
      return `(${(combat.capUsage[`apothecarys_cauldron_${charm.uid}`] ?? 0) >= 1 ? 'Spent' : 'Ready'})`
    case 'bloodstone_ring':
      if (!combat) return null
      return `(${(combat.capUsage[`bloodstone_ring_${charm.uid}`] ?? 0) >= 1 ? 'Spent' : 'Ready'})`
    case 'static_ward':
      if (!combat) return null
      return `(${(combat.capUsage[`static_ward_${charm.uid}`] ?? 0) >= 1 ? 'Spent' : 'Ready'})`
    case 'pillar_pin':
      if (!combat) return null
      return `(${(combat.pillarPinUsedByUid?.includes(charm.uid) || combat.pillarPinUsedThisSession) ? 'Spent' : 'Ready'})`
    case 'focal_battery':
      if (!combat) return null
      return `(${combat.focalBatteryUsedThisSession ? 'Spent' : 'Ready'})`

    default:
      return null
  }
}

export function isCharmGlowing(
  charmIndex: number,
  combat: CombatState | null,
  run: RunState | null
): boolean {
  if (!combat || !run) return false
  const item = combat.charms[charmIndex]
  if (!item || !isCharmActive(combat, item.uid)) return false

  switch (item.defId) {
    case 'abyssal_kiln':
      return (!item.runtime.usedThisRound && (getEffectivePermanentBagSize(run) >= 9 || combat.volatileTray.length > 0))
        || Boolean(item.runtime.activeThisRound)
    case 'corner_mirror':
      return !item.runtime.usedThisRound
    case 'tribute_chute':
      return !item.runtime.usedThisRound && (getEffectivePermanentBagSize(run) >= 9 || combat.volatileTray.length > 0)
    case 'scribes_nib':
      return !item.runtime.usedThisRound
    case 'slipstream_boot':
      return combat.consecutivePlayerActions >= 2
    case 'sandglass_pendant':
      return combat.enemyChillStacks > 0
    case 'aegis_generator':
      return item.runtime.linesCount === 1
    case 'solar_dial':
      return combat.solarDialLineId !== null && combat.solarDialTurns > 0
    case 'coin_purse':
      return combat.coins <= 15
        && (combat.capUsage[`coin_purse_${item.uid}`] ?? combat.capUsage['coin_purse'] ?? 0) < 3
        && !combat.fatigueActive
    case 'luxury_monogram':
      return combat.coins >= 2
    case 'bloodstone_ring':
      return (combat.capUsage[`bloodstone_ring_${item.uid}`] ?? 0) < 1
        && combat.playerHp < combat.playerMaxHp
        && !combat.fatigueActive
    case 'apothecarys_cauldron':
      return (combat.capUsage[`apothecarys_cauldron_${item.uid}`] ?? 0) < 1
    case 'static_ward':
      return (combat.capUsage[`static_ward_${item.uid}`] ?? 0) < 1
    case 'blueprint_prism': {
      const snaps = resolveCopySnapshots(combat)
      const target = snaps.charmCopies.get(charmIndex)
      if (!target) return false
      const targetIdx = combat.charms.findIndex(c => c.uid === target.uid)
      if (targetIdx < 0 || targetIdx === charmIndex) return false
      return isCharmGlowing(targetIdx, combat, run)
    }
    default:
      return false
  }
}
