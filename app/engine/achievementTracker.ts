import type { AchievementStatKey } from '../data/achievements'
import { SET_ORDER } from '../data/sets'
import { getEffectiveSpeeds } from './actionGauge'
import { getEffectiveConfig } from './config'
import {
  countPermanentBagPieces,
  getUniqueEngravingsInPermanentBag,
  isBeaconMaxed,
  isFullCharge
} from './effects'
import { getBeaconDef } from './factories'
import { isMajorBossRound } from './stateMachine'
import {
  LINE_ORDER,
  type GameEvent,
  type PieceInstance,
  type RunState,
  type ScoreLogNode,
  type ScoredLineSnapshot
} from './types'

export interface MetaAchievementBridge {
  unlockAchievement(id: string): boolean
  incrementAchievementStat(key: AchievementStatKey, delta?: number): void
  setHighestTierCleared?: Readonly<Record<string, number>>
}

export interface AchievementEvalContext {
  run: RunState
  events: GameEvent[]
  meta: MetaAchievementBridge
  /** Net coin change spent in Shop for this action (positive = spent, negative = refunded). */
  shopSpendDelta?: number
  /** Snapshot captured immediately before leaving the Shop (`run.shop` becomes null). */
  shopExitSnapshot?: { spentThisVisit: number; coinsAtExit: number }
  /** Combat coins earned before `completeRoundClear` clears `run.combat`. */
  roundCombatCoinsEarned?: number
  /** Round clear reward total (used with `roundCombatCoinsEarned` for `cash_flow`). */
  roundClearTotalReward?: number
}

function collectBeaconNodesFromLog(node: ScoreLogNode, out: ScoreLogNode[]): void {
  if (node.category === 'beacon_piece' || node.category === 'beacon_line') {
    out.push(node)
  }
  if (node.children) {
    for (const child of node.children) collectBeaconNodesFromLog(child, out)
  }
}

function collectAllPermanentBagPieces(run: RunState): PieceInstance[] {
  if (run.combat) {
    const onBoard = run.combat.grid.filter(
      (p): p is PieceInstance => p !== null && p.owner === 'player' && !p.isAnchor && !p.isVolatile
    )
    const inHand = run.combat.hand.filter((p): p is PieceInstance => p !== null)
    return [...run.combat.drawPile, ...run.combat.discardPile, ...inHand, ...onBoard]
  }
  return [...run.permanentBag]
}

function collectAllPlayerPieces(run: RunState): PieceInstance[] {
  const perm = collectAllPermanentBagPieces(run)
  const vols = run.combat ? run.combat.volatileTray : run.volatileTray
  const boardVolsOrAnchors = run.combat
    ? run.combat.grid.filter((p): p is PieceInstance => p !== null && p.owner === 'player' && (Boolean(p.isAnchor) || Boolean(p.isVolatile)))
    : []
  return [...perm, ...vols, ...boardVolsOrAnchors]
}

function checkSpectrum(snap: ScoredLineSnapshot): boolean {
  if (snap.pieceCount !== 3 || !snap.allHaveMaterial) return false
  if (!snap.pieceMaterials.includes('neon')) return false
  const concrete = snap.pieceMaterials.filter((m): m is NonNullable<typeof m> => Boolean(m) && m !== 'neon')
  const uniqueConcrete = new Set(concrete)
  const allSame = concrete.length === 0 || uniqueConcrete.size === 1
  const allDiff = uniqueConcrete.size === concrete.length
  return allSame || allDiff
}

function checkMatchedSet(snap: ScoredLineSnapshot): boolean {
  if (!snap.finishingMaterial || snap.nonEmptyHandCount <= 0) return false
  const target = snap.finishingMaterial
  return snap.handMaterials.every(m => {
    if (!m) return false
    if (target === 'neon') return true
    return m === target || m === 'neon'
  })
}

function checkAllSteel(snap: ScoredLineSnapshot): boolean {
  return snap.pieceCount === 3 && snap.pieceMaterials.every(m => m === 'steel' || m === 'neon')
}

export function evaluateAchievements(ctx: AchievementEvalContext): void {
  const { run, events, meta } = ctx
  const combat = run.combat
  const config = getEffectiveConfig(run.difficultyTier, run.setId)

  // Keep maxCharmsHeldThisRun synced across any path (including dev grants or shop buys)
  const currentCharmCount = combat ? combat.charms.length : run.charms.length
  if (currentCharmCount > (run.maxCharmsHeldThisRun ?? 0)) {
    run.maxCharmsHeldThisRun = currentCharmCount
  }

  // --- 1. Cross-run achievementStats from events & deltas ---
  if (ctx.shopSpendDelta && ctx.shopSpendDelta !== 0) {
    meta.incrementAchievementStat('coinsSpentInShops', ctx.shopSpendDelta)
  }

  let sessionDamageMax = 0
  let wonByBoardWipe = false
  let sessionHadFork = false

  for (const ev of events) {
    switch (ev.type) {
      case 'PIECE_SHATTERED':
        meta.incrementAchievementStat('glassShattered', 1)
        break
      case 'ITEM_SOLD':
        if (ev.kind === 'volatile' || ev.kind === 'trick') {
          meta.incrementAchievementStat('volatilesAndTricksSold', 1)
        }
        break
      case 'HAND_DISCARDED_ALL':
        if (ev.discardedUids.length > 0) {
          meta.incrementAchievementStat('piecesDiscarded', ev.discardedUids.length)
        }
        break
      case 'CHARGE_CHANGED':
        if (ev.delta > 0) {
          meta.incrementAchievementStat('chargeGained', ev.delta)
        } else if (ev.delta < 0) {
          meta.incrementAchievementStat('chargeSpent', -ev.delta)
        }
        break
      case 'FOCAL_TRIGGERED': {
        const focalList = run.focalTypesTriggeredThisRun ?? (run.focalTypesTriggeredThisRun = [])
        if (!focalList.includes(ev.category)) focalList.push(ev.category)
        if (ev.category === 'radiant') {
          meta.incrementAchievementStat('radiantFocalTriggers', 1)
          if (ev.level >= 2) meta.unlockAchievement('solar_flare')
        }
        break
      }
      case 'SCORE_LOG_COMMITTED': {
        const dmg = ev.sessionNode.totalDamage ?? 0
        if (dmg > sessionDamageMax) sessionDamageMax = dmg
        if (ev.sessionNode.isFork || ev.sessionNode.children?.some(c => c.category === 'fork')) {
          sessionHadFork = true
          meta.incrementAchievementStat('forksTriggered', 1)
        }
        const beaconNodes: ScoreLogNode[] = []
        collectBeaconNodesFromLog(ev.sessionNode, beaconNodes)
        let radiantCount = 0
        let vanguardCount = 0
        for (const bNode of beaconNodes) {
          const def = getBeaconDef(bNode.sourceId)
          if (!def) continue
          if (def.beaconCategory === 'radiant') radiantCount += 1
          if (def.beaconCategory === 'vanguard') vanguardCount += 1
        }
        if (radiantCount > 0) meta.incrementAchievementStat('radiantBeaconTriggers', radiantCount)
        if (vanguardCount > 0) meta.incrementAchievementStat('vanguardBeaconTriggers', vanguardCount)
        break
      }
      case 'ENEMY_DAMAGED':
        if (ev.amount > sessionDamageMax) sessionDamageMax = ev.amount
        break
      case 'ROUND_ENDED':
        if (ev.winner === 'player' && ev.reason.includes('Board Wipe')) {
          wonByBoardWipe = true
        }
        break
    }
  }

  // Drain idempotent friendly chance roll counters from CombatState
  if (combat) {
    const passedTotal = combat.friendlyRollsPassedThisCombat ?? 0
    const passedAccounted = combat.friendlyRollsPassedAccounted ?? 0
    if (passedTotal > passedAccounted) {
      const delta = passedTotal - passedAccounted
      combat.friendlyRollsPassedAccounted = passedTotal
      run.friendlyRollsPassedThisRun = (run.friendlyRollsPassedThisRun ?? 0) + delta
    }

    const failedTotal = combat.friendlyRollsFailedThisCombat ?? 0
    const failedAccounted = combat.friendlyRollsFailedAccounted ?? 0
    if (failedTotal > failedAccounted) {
      const delta = failedTotal - failedAccounted
      combat.friendlyRollsFailedAccounted = failedTotal
      meta.incrementAchievementStat('friendlyRollsFailed', delta)
    }
  }

  // --- 2. Line / Session Checks ---
  if (sessionDamageMax >= 1_000_000) meta.unlockAchievement('seven_figures')
  if (sessionDamageMax >= 100_000_000) meta.unlockAchievement('nine_figures')
  if (sessionDamageMax >= 1_000_000_000) meta.unlockAchievement('beyond_the_scale')
  if (run.biggestFork >= 4) meta.unlockAchievement('starburst')

  if (combat) {
    const snaps = combat.lineSnapshotsThisAction ?? []
    for (const snap of snaps) {
      if (checkAllSteel(snap)) meta.unlockAchievement('full_metal_line')
      if (snap.engravedAmberCount >= 2) meta.unlockAchievement('encased_in_time')
      if (snap.allVolatile) meta.unlockAchievement('flash_in_the_pan')
      if (checkSpectrum(snap)) meta.unlockAchievement('spectrum')
      if (checkMatchedSet(snap)) meta.unlockAchievement('matched_set')
      if (snap.allHaveMaterial && snap.allHaveEngraving) meta.unlockAchievement('full_ensemble')
      if (snap.chargeAtStart >= 6 || snap.chargeAtEnd >= 6) meta.unlockAchievement('charged_beam')
      if (snap.upgradedInHandCount >= 3) meta.unlockAchievement('ace_up_your_sleeve')
      if (snap.engravingTriggersCount >= 4) meta.unlockAchievement('double_imprint')
      if (snap.goldOnMintWithFortuneFocal) meta.unlockAchievement('gold_standard')
      if (snap.allResonantOnAmplifying) meta.unlockAchievement('feedback_loop')
      if (snap.allThreeTilesWatchedByVanguard) meta.unlockAchievement('foundation')
      if (snap.hasDisabledPiece) meta.unlockAchievement('dead_weight')
    }
    combat.lineSnapshotsThisAction = []

    if ((combat.retriggersThisSession ?? 0) >= 8) meta.unlockAchievement('chain_reaction')
    if ((combat.maxRadiantLv3TriggersInSession ?? 0) >= 3) meta.unlockAchievement('blinding_light')
    if ((combat.copperChainTilesThisScore ?? 0) >= 3) meta.unlockAchievement('live_circuit')
    if (sessionHadFork && combat.forksThisRound >= 3) meta.unlockAchievement('crossroads')

    // --- 3. Board / Combat Checks ---
    if ((combat.obsidianSurvivesThisCombat ?? 0) >= 5) meta.unlockAchievement('obsidian_wall')
    if (combat.fossilizedNineAmberTriggered) meta.unlockAchievement('fossilized')
    if (combat.conveyorToConveyorTriggered) meta.unlockAchievement('assembly_line')
    if ((combat.damageBlockedThisCombat ?? 0) >= 4) meta.unlockAchievement('surge_protector')
    if ((combat.goldCoinsEarnedThisCombat ?? 0) >= 10) meta.unlockAchievement('midas_touch')
    if ((combat.fullChargeReachedThisCombat ?? 0) >= 3) meta.unlockAchievement('full_charge')
    if ((combat.maxChargeHeldThisCombat ?? 0) >= 8 || combat.charge >= 8) meta.unlockAchievement('overloaded')
    if ((combat.friendlyRollsPassedThisCombat ?? 0) >= 5) meta.unlockAchievement('lucky_streak')
    if ((combat.discardsUsedThisRound ?? 0) >= 3) meta.unlockAchievement('fresh_draw')
    if (combat.consecutivePlayerActions >= 3) meta.unlockAchievement('time_bender')
    if ((combat.volatilesPlayedThisTurn ?? 0) >= 3) meta.unlockAchievement('chain_ignition')
    if ((combat.tricksPlayedThisTurn ?? 0) >= 5) meta.unlockAchievement('trickster')
    if (combat.focalTriggersThisRound >= 3) meta.unlockAchievement('focal_convergence')
    if ((combat.forksThisRound ?? 0) >= 3) meta.unlockAchievement('crossroads')
    if ((combat.coinsEarnedThisRound ?? 0) >= 30) meta.unlockAchievement('cash_flow')

    const { playerSpeed } = getEffectiveSpeeds(combat, config.globalEnemySlowCap)
    if (playerSpeed >= 150 && isFullCharge(combat, config)) {
      combat.liveWireTriggered = true
    }
    if (playerSpeed >= 200) {
      combat.machGridTriggered = true
    }
    if (combat.liveWireTriggered) meta.unlockAchievement('live_wire')
    if (combat.machGridTriggered) meta.unlockAchievement('mach_grid')

    if (combat.paperLanternBurnedOut) meta.unlockAchievement('going_out_in_style')

    if (run.phase === 'ROUND_CLEAR') {
      const isBoss = Boolean(run.lastRoundClear?.isBossRound)
      if (combat.charge >= 6) meta.unlockAchievement('power_saver')
      if (wonByBoardWipe) meta.unlockAchievement('scorched_earth')
      if (combat.defeatedDuringAiTurn) meta.unlockAchievement('self_destruct')
      if (isBoss) {
        if (run.volatileTray.length === 0) meta.unlockAchievement('light_packing')
        if (combat.usedOnlyPlainPiecesThisFight !== false) meta.unlockAchievement('back_to_basics')
        if (combat.scoringSessions === 0) meta.unlockAchievement('pacifist_grid')
        if (run.round === 24 && run.playerHp === 1) meta.unlockAchievement('on_the_brink')
        if (isMajorBossRound(run.round) && run.tiles.every(t => t === null)) {
          meta.unlockAchievement('clean_floor')
        }
      }
      if (run.round === 24 && combat.scoringSessions === 1) {
        meta.unlockAchievement('coup_de_grace')
      }
      if ((combat.coinsEarnedThisRound ?? 0) + (run.lastRoundClear?.totalReward ?? 0) >= 30) {
        meta.unlockAchievement('cash_flow')
      }
    }
  }

  // `cash_flow` check when leaving ROUND_CLEAR (post-rental/post-interest final total)
  if (ctx.roundClearTotalReward !== undefined || ctx.roundCombatCoinsEarned !== undefined) {
    const combinedRoundCoins = (ctx.roundCombatCoinsEarned ?? 0) + (ctx.roundClearTotalReward ?? 0)
    if (combinedRoundCoins >= 30) meta.unlockAchievement('cash_flow')
  }

  // --- 4. Bag / Build / Shop Checks ---
  if (countPermanentBagPieces(run) >= 20) meta.unlockAchievement('heavy_pouch')
  if (getUniqueEngravingsInPermanentBag(run).length >= 6) meta.unlockAchievement('master_scribe')
  if (run.coins >= 500 || run.mostCoinsHeld >= 500) meta.unlockAchievement('golden_vault')

  const allPlayerPieces = collectAllPlayerPieces(run)
  if (allPlayerPieces.some(p => (p.jadeMult ?? 0) >= 5)) meta.unlockAchievement('heirloom')
  if (allPlayerPieces.some(p => (p.wanderingBase ?? 0) >= 20)) meta.unlockAchievement('well_traveled')

  const comboCounts = new Map<string, number>()
  for (const p of collectAllPermanentBagPieces(run)) {
    if (!p.material && !p.engraving) continue
    const key = `${p.material ?? ''}|${p.engraving ?? ''}`
    const next = (comboCounts.get(key) ?? 0) + 1
    comboCounts.set(key, next)
    if (next >= 5) {
      meta.unlockAchievement('seeing_double')
      break
    }
  }

  const activeBeacons = combat ? combat.beacons : run.beacons
  let maxedBeaconCount = 0
  for (const lineId of LINE_ORDER) {
    const b = activeBeacons[lineId]
    if (!b) continue
    const def = getBeaconDef(b.defId)
    if (def && isBeaconMaxed(b, def)) maxedBeaconCount += 1
  }
  if (maxedBeaconCount >= 1) meta.unlockAchievement('beacon_keeper')
  if (maxedBeaconCount === LINE_ORDER.length) meta.unlockAchievement('constellation')

  if (run.shop && (run.shop.consecutiveRerolls ?? 0) >= 10) {
    meta.unlockAchievement('reroll_addict')
  }
  if (ctx.shopExitSnapshot && ctx.shopExitSnapshot.coinsAtExit === 0 && ctx.shopExitSnapshot.spentThisVisit >= 20) {
    meta.unlockAchievement('zero_sum_game')
  }

  // --- 5. Run / Meta Checks ---
  if ((run.friendlyRollsPassedThisRun ?? 0) >= 15) meta.unlockAchievement('four_leaf_clover')
  if ((run.scoredStandardLinesThisRun?.length ?? 0) >= LINE_ORDER.length) meta.unlockAchievement('around_the_world')
  if ((run.enemyPiecesDestroyedUnscoredThisRun ?? 0) >= 10) meta.unlockAchievement('turncoat')
  if ((run.engravingImbuesThisRun ?? 0) >= 8) meta.unlockAchievement('blank_slate')
  if ((run.piecesDestroyedOrVanishedThisRun ?? 0) >= 5) meta.unlockAchievement('trim_the_fat')
  if (run.isEndless && run.round >= 36) meta.unlockAchievement('endless_horizon')
  if (run.isEndless && run.round >= 48) meta.unlockAchievement('deep_endless')

  if (run.phase === 'RUN_VICTORY') {
    meta.unlockAchievement('first_blood')
    if (run.forksTriggered === 0) meta.unlockAchievement('straight_and_narrow')
    if (run.totalLinesScored < 50) meta.unlockAchievement('surgical_strike')
    if (!run.tookHpDamageThisRun) meta.unlockAchievement('untouchable')
    if (run.wipesSurvived === 0) meta.unlockAchievement('no_wipes_allowed')
    if ((run.maxCharmsHeldThisRun ?? run.charms.length) <= 3) meta.unlockAchievement('minimalist')
    if (run.totalTurns <= 60) meta.unlockAchievement('speedrunner')
    if (run.difficultyTier >= 12) meta.unlockAchievement('ascendant')

    const tiers = meta.setHighestTierCleared ?? {}
    const allSetsWon = SET_ORDER.every(s => (tiers[s] ?? -1) >= 0 || s === run.setId)
    if (allSetsWon) meta.unlockAchievement('set_collector')
    const allSetsTier12 = SET_ORDER.every(s => (tiers[s] ?? -1) >= 12 || (s === run.setId && run.difficultyTier >= 12))
    if (allSetsTier12) meta.unlockAchievement('grand_master')
  }
}
