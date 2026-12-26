import { getEffectiveSpeeds } from '~/engine/actionGauge'
import type { GameConfig } from '~/engine/config'
import {
  countPermanentBagPieces,
  countPermanentMaterial,
  getEffectiveBeaconLevel,
  getEffectiveMaterial,
  getMaterialMatches,
  getSellValueForCharm,
  hasActiveCharm,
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
    case 'trident_crest': {
      const lineId = typeof charm.runtime.targetLineId === 'string'
        ? charm.runtime.targetLineId
        : (combat?.tridentCrestLineId ?? 'None')
      return `(Line: ${lineId} · {mult:×${formatScoreNumber(1 + numRuntime(charm, 'multBonus'))} Mult})`
    }
    case 'shatter_jar':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    case 'etchers_loupe': {
      const permPieces = combat
        ? [
            ...combat.drawPile,
            ...combat.discardPile,
            ...combat.hand.filter((p): p is NonNullable<typeof p> => p !== null),
            ...combat.grid.filter(
              (p): p is NonNullable<typeof p> =>
                p !== null && p.owner === 'player' && !p.isAnchor && !p.isVolatile
            )
          ]
        : (run?.permanentBag ?? [])
      const count = permPieces.filter(p => Boolean(p.engraving)).length
      return `(Current: {mult:+${formatScoreNumber(count * 3)} Mult})`
    }
    case 'vulture_claw':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'pumice_block':
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'multBonus'))} Mult})`
    case 'kaleidoscope': {
      const cat = typeof charm.runtime.targetCategory === 'string' ? charm.runtime.targetCategory : 'radiant'
      return `(Current: {mult:+${formatScoreNumber(numRuntime(charm, 'bonusMult'))} Mult} · Target: ${cat})`
    }
    case 'scarlet_core': {
      const astrolabeBonus = combat && hasActiveCharm(combat, 'astrolabe') ? 1 : 0
      const crowned = Boolean(combat?.crowningActiveThisSession)
      let totalLevels = 0
      if (beacons) {
        for (const lineId of LINE_ORDER) {
          const b = beacons[lineId]
          if (!b) continue
          const bDef = getBeaconDef(b.defId)
          if (!bDef || bDef.beaconCategory !== 'radiant') continue
          totalLevels += getEffectiveBeaconLevel(b, bDef, crowned, astrolabeBonus)
        }
      }
      return `(Current: {mult:×${formatScoreNumber(1 + 0.1 * totalLevels)} Mult} · ${totalLevels} Radiant Lv)`
    }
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
      const multStr = formatScoreNumber(1 + 0.25 * turns)
      return `(Currently scoring ${lineId ?? 'None'} · {mult:×${multStr} Mult})`
    }
    case 'collectors_tray': {
      const unique = run ? new Set(run.permanentBag.filter(p => p.engraving).map(p => p.engraving)).size : 0
      return `(Current: {base:+${formatScoreNumber(10 * unique)} Base})`
    }
    case 'bullion_bar':
      return `(Current: {base:+${formatScoreNumber(coins)} Base})`
    case 'gilded_boot':
      return `(Current: {mult:×${formatScoreNumber(1 + 0.1 * Math.floor(coins / 6))} Mult})`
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
      return `(Current: {mult:+${formatScoreNumber(3 * count)} Mult})`
    }
    case 'imperial_pendant': {
      const count = run ? countPermanentMaterial(run, 'jade') : 0
      return `(Current: {mult:×${formatScoreNumber(1 + 0.2 * count)} Mult})`
    }
    case 'empty_holster': {
      const active = volatileTray.length === 0
      return active ? '(Active: {mult:×2.5 Mult})' : '(Inactive: Tray not empty)'
    }
    case 'hecklers_mask': {
      const rem = typeof charm.runtime.chargesRemaining === 'number' ? charm.runtime.chargesRemaining : 3
      return `(Remaining: {count:${Math.max(0, rem)} / 3})`
    }
    case 'paper_lantern': {
      const cur = typeof charm.runtime.currentMult === 'number' ? charm.runtime.currentMult : 2.0
      return `(Current: {mult:×${formatScoreNumber(cur)} Mult})`
    }
    case 'chalk_slate': {
      const disc = combat ? Math.max(0, combat.discardsRemaining) : 0
      return `(Current: {base:+${formatScoreNumber(disc * 25)} Base})`
    }
    case 'bottom_of_the_bag': {
      const extra = run ? Math.max(0, countPermanentBagPieces(run) - 16) : 0
      return `(Current: {mult:+${formatScoreNumber(extra * 2)} Mult})`
    }
    case 'against_the_wall': {
      const enemyCount = combat ? combat.grid.filter(p => p?.owner === 'enemy').length : 0
      const bonus = enemyCount >= 1 ? 2 * Math.pow(2, enemyCount - 1) : 0
      return `(Current: {mult:+${formatScoreNumber(bonus)} Mult})`
    }
    case 'kindling_core': {
      const rmx = numRuntime(charm, 'roundMultX')
      return `(Current: {mult:×${formatScoreNumber(1 + rmx)} Mult})`
    }
    case 'appraisers_scale': {
      const sum = charms
        .filter(c => c.uid !== charm.uid)
        .reduce((acc, c) => acc + getSellValueForCharm(c, config), 0)
      return `(Current: {base:+${formatScoreNumber(sum)} Base})`
    }
    case 'minimalist_box': {
      const empty = Math.max(0, config.charmCap - charms.length)
      return `(Current: {mult:+${formatScoreNumber(8 * empty)} Mult})`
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

    // Once / Limit Charms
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
    case 'fuse_box':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'arc_welder':
      return `(Current: {base:+${formatScoreNumber((combat?.charge ?? 0) * 3)} Base})`
    case 'overclock_relay':
      return `(Current: {count:+${(combat?.charge ?? 0) * 6} Speed})`
    case 'static_coin':
      return `(Current: {coins:+$${combat?.charge ?? 0}})`
    case 'inductor_coil': {
      if (!combat) return null
      const used = combat.capUsage[`inductor_coil_${charm.uid}`] ?? 0
      return `(Remaining: {count:${Math.max(0, 4 - used)} / 4 left})`
    }
    case 'volatile_fuse': {
      if (!combat) return null
      const used = combat.capUsage[`volatile_fuse_${charm.uid}`] ?? 0
      return `(Remaining: {count:${Math.max(0, 2 - used)} / 2 left})`
    }
    case 'grounding_rod': {
      if (!combat) return null
      const used = combat.capUsage[`grounding_rod_${charm.uid}`] ?? 0
      return `(Remaining: {count:${Math.max(0, 2 - used)} / 2 left})`
    }
    case 'recycle_bin': {
      const used = numRuntime(charm, 'usedThisRound')
      return `(Remaining: {count:${Math.max(0, 2 - used)} / 2 left})`
    }
    case 'magnetic_rail': {
      if (!combat) return null
      const cd = numRuntime(charm, 'cooldownScorings')
      return cd > 0 ? `(Cooldown: {count:${cd} scoring(s)})` : '(Ready)'
    }
    case 'reserve_weight': {
      const hand = combat ? combat.hand : (run?.shop?.previewHand ?? [])
      const unique = new Set<string>()
      for (const p of hand) {
        if (!p) continue
        const mat = getEffectiveMaterial(p)
        if (mat) unique.add(`m:${mat}`)
        if (p.engraving) unique.add(`e:${p.engraving}`)
      }
      return `(Current: {mult:×${formatScoreNumber(1 + unique.size * 0.25)} Mult})`
    }
    case 'catalyst_core': {
      const cat = typeof charm.runtime.targetCategory === 'string' ? charm.runtime.targetCategory : 'radiant'
      return `(Target: ${cat} · {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    }
    case 'tally_chalk':
      return `(Current: {base:+${formatScoreNumber(numRuntime(charm, 'bonusBase'))} Base})`
    case 'ice_cube':
      return `(Remaining: {base:+${formatScoreNumber(numRuntime(charm, 'remainingBase'))} Base})`
    case 'wax_candle':
      return `(Starting: {charge:+${numRuntime(charm, 'remainingCharge')} Charge})`
    case 'counterweight': {
      const count = combat
        ? combat.grid.filter(p => p?.owner === 'enemy').length
        : 0
      return `(Current: {base:+${formatScoreNumber(count * 8)} Base})`
    }
    case 'quicksilver_vial': {
      if (!combat) return null
      const used = combat.capUsage[`quicksilver_${charm.uid}_s${combat.scoringSessions}`] ?? 0
      return `(${used >= 1 ? 'Spent' : 'Ready'})`
    }
    case 'scrap_compactor':
      return `(Current: {mult:×${formatScoreNumber(1 + numRuntime(charm, 'bonusMultX'))} Mult})`
    case 'ossuary': {
      const bonusMultX = Number(charm.runtime.bonusMultX ?? 1)
      const piecesRemoved = numRuntime(charm, 'piecesRemoved')
      return `Current: {mult:×${formatScoreNumber(bonusMultX)} Mult} · Progress: {count:${piecesRemoved} / 6}`
    }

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
    case 'hecklers_mask':
      return Boolean(combat.minorBossDisabledByMask)
    case 'abyssal_kiln':
      return !item.runtime.usedThisRound || Boolean(item.runtime.activeThisRound)
    case 'corner_mirror':
      return !item.runtime.usedThisRound
    case 'tribute_chute':
      return !item.runtime.usedThisRound
    case 'scribes_nib':
      return !item.runtime.usedThisRound
    case 'slipstream_boot':
      return combat.consecutivePlayerActions >= 2
    case 'sandglass_pendant':
      return combat.enemyChillStacks > 0
    case 'aegis_generator':
      return item.runtime.linesCount === 1
    case 'coin_purse':
      return combat.coins < 10 && !combat.fatigueActive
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
