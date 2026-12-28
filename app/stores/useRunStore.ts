import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import '~/data'
import { advancePlayerGauge, predictNextActors } from '~/engine/actionGauge'
import {
  discardAllHand as engineDiscardAllHand,
  finishCombatDefeat,
  finishCombatVictory,
  placePlayerPiece,
  reorderCharms as engineReorderCharms,
  resolveAiTurn,
  resolveBoardWipe,
  mergeBeacons as engineMergeBeacons,
  swapBeacons as engineSwapBeacons,
  useTrick as engineUseTrick
} from '~/engine/combatResolver'
import { getEffectiveConfig } from '~/engine/config'
import {
  addBeaconUpgradeStep,
  calculateWipePreview,
  createPieceInstance,
  createUid,
  createVolatilePiece,
  getVolatileTrayCap,
  isBeaconMaxed
} from '~/engine/effects'
import {
  ALL_PACK_KINDS,
  FORGE_SECTION_META,
  GREAT_MAGICIAN_SPELL_META,
  buyAndOpenPack,
  buyShopOffer,
  cancelPendingBeacon,
  generateShop,
  getEligibleGreatMagicianSpells,
  installPendingBeacon,
  installPendingTile,
  pickPackOption,
  rerollForgeSlots as engineRerollForgeSlots,
  rerollShop,
  sellBeacon as engineSellBeacon,
  sellOwnedItem,
  skipPack,
  useForgeSlot as engineUseForgeSlot,
  useTrickInShop as engineUseTrickInShop
} from '~/engine/shopGenerator'
import { pickRandom } from '~/engine/rng'
import {
  beginRoundCombat,
  completeRoundClear,
  createNewRun,
  exitShopToNextRound,
  finalizeCombatStart,
  getNextBossRoundFrom,
  isStableCheckpointPhase,
  startEndlessFromVictory
} from '~/engine/stateMachine'
import { evaluateAchievements, type AchievementEvalContext } from '~/engine/achievementTracker'
import { getBeaconDef, getBossRuleDef, getCharmDef, getTileDef, getTrickDef } from '~/engine/factories'
import {
  LINE_ORDER,
  type BeaconTag,
  type CellIndex,
  type CharmTag,
  type CombatState,
  type EngravingId,
  type ForgeSectionKind,
  type ForgeSlotState,
  type ForgeUsePayload,
  type GameEvent,
  type GreatMagicianSpellId,
  type JsonRecord,
  type LineId,
  type MaterialId,
  type OwnedItemState,
  type PackKind,
  type PieceInstance,
  type RunState,
  type SetId,
  type TrickTargetPayload,
  type VolatileId,
  type WipePreview
} from '~/engine/types'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useHoverInspector } from '~/composables/useHoverInspector'
import { useMetaStore } from './useMetaStore'
import { usePlaybackStore } from './usePlaybackStore'

export const useRunStore = defineStore('run', () => {
  const run = ref<RunState | null>(null)
  const lastError = ref<string | null>(null)
  const selectedDifficultyTier = ref<number>(0)
  const selectedSetId = ref<SetId>('standard')
  const sceneTransition = ref<'none' | 'to_combat' | 'to_shop'>('none')
  const pendingBossIntro = ref(false)
  let pendingBossStartEvents: GameEvent[] = []

  const metaStore = useMetaStore()
  const playbackStore = usePlaybackStore()
  const interaction = useBoardInteraction()
  const hoverInspector = useHoverInspector()

  const savedRun = computed<RunState | null>({
    get: () => {
      const value = metaStore.activeRun
      return value && typeof value === 'object' && value.version === 1 ? value : null
    },
    set: (val) => {
      metaStore.activeRun = val
    }
  })

  watch(
    () => metaStore.activeSlot,
    () => {
      if (!metaStore.isSetUnlocked(selectedSetId.value)) {
        selectedSetId.value = 'standard'
      }
      if (!metaStore.isTierUnlocked(selectedDifficultyTier.value, selectedSetId.value)) {
        let highest = 0
        for (let t = 12; t >= 0; t--) {
          if (metaStore.isTierUnlocked(t, selectedSetId.value)) {
            highest = t
            break
          }
        }
        selectedDifficultyTier.value = highest
      }
    }
  )

  const hasSavedRun = computed(() => savedRun.value !== null && savedRun.value.version === 1)

  const effectiveConfig = computed(() => {
    return getEffectiveConfig(
      run.value?.difficultyTier ?? selectedDifficultyTier.value,
      run.value?.setId ?? selectedSetId.value
    )
  })

  const trayCap = computed(() => {
    if (!run.value) return effectiveConfig.value.volatileTrayCap
    if (run.value.combat) return getVolatileTrayCap(run.value.combat, effectiveConfig.value)
    return getVolatileTrayCap({ charms: run.value.charms }, effectiveConfig.value)
  })

  const wipePreview = computed<WipePreview | null>(() => {
    if (!run.value?.combat) return null
    return calculateWipePreview(run.value.combat, effectiveConfig.value)
  })

  const canSwapBeacons = computed(() => {
    if (run.value?.phase === 'SHOP' || run.value?.phase === 'ROUND_PREP') return true
    if (
      metaStore.effectiveUnlockBeaconLockingInCombat
      && run.value?.phase === 'COMBAT'
      && run.value?.combat?.subPhase === 'PLAYER_INPUT'
    ) {
      return true
    }
    return false
  })

  const canSellBeacons = computed(() => {
    const p = run.value?.phase
    if (p === 'SHOP' || p === 'ROUND_PREP' || p === 'PACK_OPEN') return true
    if (p === 'COMBAT' && run.value?.combat?.subPhase === 'PLAYER_INPUT') return true
    return false
  })

  const upcomingBoss = computed<{ round: number; ruleId: string } | null>(() => {
    if (!run.value) return null
    const nextBoss = getNextBossRoundFrom(run.value.round, effectiveConfig.value)
    const ruleId = run.value.bossSchedule[nextBoss]
    return ruleId ? { round: nextBoss, ruleId } : null
  })

  function setError(msg: string | null) {
    lastError.value = msg
    if (msg) {
      setTimeout(() => {
        if (lastError.value === msg) lastError.value = null
      }, 2600)
    }
  }

  function runAchievementEval(
    events: GameEvent[] = [],
    extra?: Omit<AchievementEvalContext, 'run' | 'events' | 'meta'>
  ) {
    if (!run.value) return
    evaluateAchievements({
      run: run.value,
      events,
      meta: {
        unlockAchievement: (id) => metaStore.unlockAchievement(id),
        incrementAchievementStat: (key, delta) => metaStore.incrementAchievementStat(key, delta),
        setHighestTierCleared: metaStore.meta.setHighestTierCleared
      },
      ...extra
    })
  }

  function checkpointIfStable() {
    if (!run.value) return
    if (run.value.phase === 'RUN_DEFEAT') {
      savedRun.value = null
      metaStore.touchSaveUpdatedAt()
      return
    }
    if (isStableCheckpointPhase(run.value)) {
      savedRun.value = JSON.parse(JSON.stringify(run.value)) as RunState
      metaStore.touchSaveUpdatedAt()
    }
  }

  function migrateLoadedRun(loaded: RunState): RunState {
    if (!Array.isArray(loaded.chaoticGridKeyMap) || loaded.chaoticGridKeyMap.length !== 9) {
      loaded.chaoticGridKeyMap = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    }
    if (typeof loaded.difficultyTier !== 'number') loaded.difficultyTier = 0
    if (!loaded.setId) loaded.setId = 'standard'
    if (typeof loaded.totalTurns !== 'number') loaded.totalTurns = 0
    if (typeof loaded.biggestFork !== 'number') loaded.biggestFork = 0
    if (typeof loaded.mostCoinsHeld !== 'number') loaded.mostCoinsHeld = loaded.coins ?? 0
    if (typeof loaded.forksTriggered !== 'number') loaded.forksTriggered = 0
    if (typeof loaded.wipesSurvived !== 'number') loaded.wipesSurvived = 0
    if (typeof loaded.piecesPlaced !== 'number') loaded.piecesPlaced = 0
    if (typeof loaded.volatilesConsumed !== 'number') loaded.volatilesConsumed = 0
    if (typeof loaded.tricksPlayed !== 'number') loaded.tricksPlayed = 0
    if (typeof loaded.coinsSpent !== 'number') loaded.coinsSpent = 0
    if (loaded.solarDialLineId === undefined) loaded.solarDialLineId = null
    if (typeof loaded.solarDialTurns !== 'number') loaded.solarDialTurns = 0
    if (typeof loaded.tookHpDamageThisRun !== 'boolean') loaded.tookHpDamageThisRun = false
    if (typeof loaded.maxCharmsHeldThisRun !== 'number') loaded.maxCharmsHeldThisRun = loaded.charms?.length ?? 0
    if (typeof loaded.tilesInstalledThisRun !== 'boolean') loaded.tilesInstalledThisRun = Array.isArray(loaded.tiles) && loaded.tiles.some(t => t !== null)
    if (typeof loaded.enemyPiecesDestroyedUnscoredThisRun !== 'number') loaded.enemyPiecesDestroyedUnscoredThisRun = 0
    if (typeof loaded.piecesDestroyedOrVanishedThisRun !== 'number') loaded.piecesDestroyedOrVanishedThisRun = 0
    if (typeof loaded.engravingImbuesThisRun !== 'number') loaded.engravingImbuesThisRun = 0
    if (!Array.isArray(loaded.scoredStandardLinesThisRun)) loaded.scoredStandardLinesThisRun = []
    if (!Array.isArray(loaded.focalTypesTriggeredThisRun)) loaded.focalTypesTriggeredThisRun = []
    if (typeof loaded.friendlyRollsPassedThisRun !== 'number') loaded.friendlyRollsPassedThisRun = 0
    if (typeof loaded.forgeSpeedBonus !== 'number') loaded.forgeSpeedBonus = 0
    if (typeof loaded.forgeSpeedPurchases !== 'number') loaded.forgeSpeedPurchases = 0
    if (typeof loaded.forgeChargeCapBonus !== 'number') loaded.forgeChargeCapBonus = 0
    if (typeof loaded.bloodTemperStacks !== 'number') loaded.bloodTemperStacks = 0
    if (loaded.combat) {
      if (typeof loaded.combat.enemyStaggerRemaining !== 'number') loaded.combat.enemyStaggerRemaining = 0
      if (typeof loaded.combat.tookHpDamageThisCombat !== 'boolean') loaded.combat.tookHpDamageThisCombat = false
      if (typeof loaded.combat.forgeChargeCapBonus !== 'number') loaded.combat.forgeChargeCapBonus = loaded.forgeChargeCapBonus ?? 0
      if (!loaded.combat.setId) loaded.combat.setId = loaded.setId
      const cfg = getEffectiveConfig(loaded.difficultyTier, loaded.setId)
      while (loaded.combat.hand.length < cfg.handSize) loaded.combat.hand.push(null)
      if (typeof loaded.combat.difficultyTier !== 'number') loaded.combat.difficultyTier = loaded.difficultyTier
      if (typeof loaded.combat.chronophageStacks !== 'number') loaded.combat.chronophageStacks = 0
      if (typeof loaded.combat.enemyChillStacks !== 'number') loaded.combat.enemyChillStacks = 0
      if (typeof loaded.combat.discardsRemaining !== 'number') loaded.combat.discardsRemaining = cfg.baseDiscardsPerRound
      if (loaded.combat.solarDialLineId === undefined) loaded.combat.solarDialLineId = null
      if (typeof loaded.combat.solarDialTurns !== 'number') loaded.combat.solarDialTurns = 0
      if (typeof loaded.combat.usedOnlyPlainPiecesThisFight !== 'boolean') loaded.combat.usedOnlyPlainPiecesThisFight = true
      if (typeof loaded.combat.usedOnlyVolatilesThisFight !== 'boolean') loaded.combat.usedOnlyVolatilesThisFight = true
      if (typeof loaded.combat.obsidianSurvivesThisCombat !== 'number') loaded.combat.obsidianSurvivesThisCombat = 0
      if (typeof loaded.combat.damageBlockedThisCombat !== 'number') loaded.combat.damageBlockedThisCombat = 0
      if (typeof loaded.combat.goldCoinsEarnedThisCombat !== 'number') loaded.combat.goldCoinsEarnedThisCombat = 0
      if (typeof loaded.combat.fullChargeReachedThisCombat !== 'number') loaded.combat.fullChargeReachedThisCombat = 0
      if (typeof loaded.combat.friendlyRollsPassedThisCombat !== 'number') loaded.combat.friendlyRollsPassedThisCombat = 0
      if (typeof loaded.combat.friendlyRollsFailedThisCombat !== 'number') loaded.combat.friendlyRollsFailedThisCombat = 0
      if (typeof loaded.combat.friendlyRollsPassedAccounted !== 'number') loaded.combat.friendlyRollsPassedAccounted = 0
      if (typeof loaded.combat.friendlyRollsFailedAccounted !== 'number') loaded.combat.friendlyRollsFailedAccounted = 0
      if (typeof loaded.combat.discardsUsedThisRound !== 'number') loaded.combat.discardsUsedThisRound = 0
      if (typeof loaded.combat.volatilesPlayedThisTurn !== 'number') loaded.combat.volatilesPlayedThisTurn = 0
      if (typeof loaded.combat.tricksPlayedThisTurn !== 'number') loaded.combat.tricksPlayedThisTurn = 0
      if (typeof loaded.combat.retriggersThisSession !== 'number') loaded.combat.retriggersThisSession = 0
      if (typeof loaded.combat.coinsEarnedThisRound !== 'number') loaded.combat.coinsEarnedThisRound = 0
      if (typeof loaded.combat.paperLanternBurnedThisSession !== 'boolean') loaded.combat.paperLanternBurnedThisSession = false
      if (typeof loaded.combat.copperOutOfLineTileTriggered !== 'boolean') loaded.combat.copperOutOfLineTileTriggered = false
      if (typeof loaded.combat.copperChainTilesThisScore !== 'number') loaded.combat.copperChainTilesThisScore = 0
      if (typeof loaded.combat.conveyorToConveyorTriggered !== 'boolean') loaded.combat.conveyorToConveyorTriggered = false
      if (typeof loaded.combat.fossilizedNineAmberTriggered !== 'boolean') loaded.combat.fossilizedNineAmberTriggered = false
      if (typeof loaded.combat.liveWireTriggered !== 'boolean') loaded.combat.liveWireTriggered = false
      if (typeof loaded.combat.machGridTriggered !== 'boolean') loaded.combat.machGridTriggered = false
      if (typeof loaded.combat.maxChargeHeldThisCombat !== 'number') loaded.combat.maxChargeHeldThisCombat = loaded.combat.charge ?? 0
      if (typeof loaded.combat.maxRadiantLv3TriggersInSession !== 'number') loaded.combat.maxRadiantLv3TriggersInSession = 0
      if (typeof loaded.combat.defeatedDuringAiTurn !== 'boolean') loaded.combat.defeatedDuringAiTurn = false
      if (typeof loaded.combat.misdirectionStacks !== 'number') {
        loaded.combat.misdirectionStacks = loaded.combat.misdirectionActive ? 1 : 0
      }
      delete loaded.combat.misdirectionActive
      delete loaded.combat.misdirectionUsedLastTurn
      if (!Array.isArray(loaded.combat.lineSnapshotsThisAction)) loaded.combat.lineSnapshotsThisAction = []
    }
    if (loaded.shop) {
      if (loaded.shop.pendingBeaconDefId === undefined) loaded.shop.pendingBeaconDefId = null
      if (loaded.shop.pendingBeaconTag === undefined) loaded.shop.pendingBeaconTag = null
      if (typeof loaded.shop.consecutiveRerolls !== 'number') loaded.shop.consecutiveRerolls = 0
      if (typeof loaded.shop.spentThisVisit !== 'number') loaded.shop.spentThisVisit = 0
      if (!Array.isArray(loaded.shop.previewHand)) {
        loaded.shop.previewHand = loaded.permanentBag.slice(0, getEffectiveConfig(loaded.difficultyTier, loaded.setId).handSize)
      }
      if (!Array.isArray(loaded.shop.forgeSlots)) {
        loaded.shop.forgeSlots = []
      }
      if (typeof loaded.shop.forgeRerolled !== 'boolean') {
        loaded.shop.forgeRerolled = false
      }
    }
    const cfg = getEffectiveConfig(loaded.difficultyTier, loaded.setId)
    if (loaded.phase === 'RUN_VICTORY' && !loaded.isEndless && loaded.round < cfg.totalRounds) {
      loaded.phase = 'SHOP'
      loaded.victoryRecorded = false
      if (!loaded.shop) {
        generateShop(loaded, false)
      }
    }
    return loaded
  }

  function selectSet(setId: SetId) {
    selectedSetId.value = setId
    if (!metaStore.isTierUnlocked(selectedDifficultyTier.value, setId)) {
      let highest = 0
      for (let t = 12; t >= 0; t--) {
        if (metaStore.isTierUnlocked(t, setId)) {
          highest = t
          break
        }
      }
      selectedDifficultyTier.value = highest
    }
  }

  async function startNewRun(seed?: number) {
    const setId: SetId = metaStore.isSetUnlocked(selectedSetId.value) ? selectedSetId.value : 'standard'
    selectedSetId.value = setId
    const tier = metaStore.isTierUnlocked(selectedDifficultyTier.value, setId) ? selectedDifficultyTier.value : 0
    selectedDifficultyTier.value = tier
    const chosenSeed = seed ?? ((Date.now() ^ 0x5f3759df) >>> 0)
    const fresh = createNewRun(chosenSeed, tier, setId)
    run.value = fresh
    metaStore.recordRunStart()
    playbackStore.clearCombatFeed()
    interaction.clearSelection()
    interaction.cancelTrick()
    setError(null)
    // Skip Round Prep screen: go directly into Round 1 combat
    await startCombat()
  }

  function resumeSavedRun() {
    if (!savedRun.value) return
    const loaded = migrateLoadedRun(JSON.parse(JSON.stringify(savedRun.value)) as RunState)
    run.value = loaded
    pendingBossIntro.value = false
    pendingBossStartEvents = []
    playbackStore.clearCombatFeed()
    if (run.value.combat) {
      playbackStore.rollEnemyHpTo(run.value.combat.enemyHp, true)
    }
    interaction.clearSelection()
    interaction.cancelTrick()
    hoverInspector.clearInspected()
    setError(null)
  }

  function getExportableRun(): RunState | null {
    if (run.value && isStableCheckpointPhase(run.value)) {
      return JSON.parse(JSON.stringify(run.value)) as RunState
    }
    if (savedRun.value) {
      return JSON.parse(JSON.stringify(savedRun.value)) as RunState
    }
    return null
  }

  function applyImportedRun(imported: RunState | null) {
    if (!imported) {
      savedRun.value = null
      return
    }
    const loaded = migrateLoadedRun(JSON.parse(JSON.stringify(imported)) as RunState)
    savedRun.value = loaded.phase === 'RUN_DEFEAT' ? null : loaded
  }

  function clearSavedRun() {
    savedRun.value = null
    selectedDifficultyTier.value = 0
  }

  function returnToTitle() {
    run.value = null
    pendingBossIntro.value = false
    pendingBossStartEvents = []
    playbackStore.clearCombatFeed()
    interaction.clearSelection()
    interaction.cancelTrick()
    hoverInspector.clearInspected()
    setError(null)
  }

  async function startCombat() {
    if (!run.value) return
    const willBossIntro = Boolean(run.value.bossSchedule[run.value.round]) && !metaStore.meta.skipBossAnimation
    const res = beginRoundCombat(run.value, willBossIntro ? { deferStartHooks: true } : undefined)
    if (!res.ok) {
      setError(res.error ?? 'Could not start combat')
      return
    }
    // Discover Boss encounter in Compendium
    if (run.value.combat?.bossRule) {
      metaStore.discoverItem('bosses', run.value.combat.bossRule)
    }
    if (willBossIntro) {
      hoverInspector.clearInspected()
      interaction.clearSelection()
      interaction.cancelTrick()
      playbackStore.rollEnemyHpTo(run.value.combat!.enemyHp, true)
      pendingBossStartEvents = [...res.events]
      pendingBossIntro.value = true
      return
    }
    await playbackStore.enqueue(res.events)
    if (run.value.combat?.subPhase === 'AI_THINKING') {
      await runAiStep()
    }
    checkpointIfStable()
  }

  async function completeBossIntro() {
    if (!run.value || run.value.combat?.subPhase !== 'COMBAT_INIT') {
      pendingBossIntro.value = false
      pendingBossStartEvents = []
      return
    }
    pendingBossIntro.value = false
    const hookRes = finalizeCombatStart(run.value)
    const combinedEvents = [...pendingBossStartEvents, ...hookRes.events]
    pendingBossStartEvents = []
    if (!hookRes.ok) {
      setError(hookRes.error ?? 'Could not finalize boss combat start')
      return
    }
    if (combinedEvents.length > 0) {
      await playbackStore.enqueue(combinedEvents)
    }
    const nextSubPhase = run.value.combat?.subPhase as CombatState['subPhase'] | undefined
    if (nextSubPhase === 'AI_THINKING') {
      await runAiStep()
    }
    checkpointIfStable()
  }

  function snapshotCombatForPlayback(combat: CombatState | null | undefined, opts?: { includeHand?: boolean }) {
    if (!combat) return undefined
    const pieceLookup: Record<string, PieceInstance> = {}
    for (const p of combat.grid) {
      if (p) pieceLookup[p.uid] = { ...p }
    }
    for (const p of combat.hand) {
      if (p) pieceLookup[p.uid] = { ...p }
    }
    for (const p of combat.volatileTray) pieceLookup[p.uid] = { ...p }

    const charmNames: Record<string, number> = {}
    combat.charms.forEach((c, idx) => {
      const def = getCharmDef(c.defId)
      if (def) charmNames[def.name] = idx
    })

    const beaconNames: Record<string, LineId> = {}
    for (const lineId of LINE_ORDER) {
      const b = combat.beacons[lineId]
      if (!b) continue
      const def = getBeaconDef(b.defId)
      if (def) beaconNames[def.name] = lineId
    }

    return {
      initialGrid: combat.grid.map(p => (p ? { ...p } : null)),
      ...(opts?.includeHand ? { initialHand: combat.hand.map(p => (p ? { ...p } : null)) } : {}),
      pieceLookup,
      initialPlayerGauge: combat.playerGauge,
      initialEnemyGauge: combat.enemyGauge,
      initialCoins: combat.coins,
      initialPlayerHp: combat.playerHp,
      initialAegis: combat.aegisStacks,
      initialVolatileCount: combat.volatileTray.length,
      charmNames,
      beaconNames
    }
  }

  async function runAiStep() {
    let safety = 0
    while (safety < 10) {
      const current = run.value
      if (!current || current.phase !== 'COMBAT' || current.combat?.subPhase !== 'AI_THINKING') break
      safety += 1
      const snap = snapshotCombatForPlayback(current.combat)
      const aiRes = resolveAiTurn(current)
      if (!aiRes.ok) {
        setError(aiRes.error ?? 'AI turn error')
        return
      }
      runAchievementEval(aiRes.events)
      if (run.value?.phase === 'ROUND_CLEAR' && run.value.lastRoundClear?.isBossRound) {
        checkpointIfStable()
      }
      const isSimpleAiPlacement =
        run.value?.phase === 'COMBAT'
        && run.value.combat?.subPhase === 'PLAYER_INPUT'
        && !aiRes.events.some(e => e.type === 'BOARD_WIPED' || e.type === 'ROUND_ENDED' || e.type === 'PLAYER_DAMAGED')
      await playbackStore.enqueue(aiRes.events, snap, { allowEarlyInput: isSimpleAiPlacement })
      const after = run.value
      if (!after || after.phase !== 'COMBAT') {
        if (after && after.phase === 'RUN_DEFEAT') {
          metaStore.recordRunEnd(after, Boolean(after.victoryRecorded))
        }
        break
      }
    }
    checkpointIfStable()
  }

  async function playPieceOnCell(targetCell: CellIndex) {
    if (!run.value?.combat) return
    if (playbackStore.isPlaying) {
      if (!playbackStore.allowEarlyInput) return
      playbackStore.skipCurrentPlayback()
    }
    const sel = interaction.selectedPiece.value
    if (!sel) return

    const snap = snapshotCombatForPlayback(run.value.combat, { includeHand: true })
    const pieceRef = sel.source === 'hand'
      ? run.value.combat.hand.find(p => p?.uid === sel.uid)
      : run.value.combat.volatileTray.find(p => p.uid === sel.uid)
    const res = placePlayerPiece(run.value, sel.source, sel.uid, targetCell)
    if (!res.ok) {
      setError(res.error ?? 'Invalid placement')
      return
    }
    if (snap && run.value.combat) {
      for (const p of run.value.combat.hand) {
        if (p) snap.pieceLookup[p.uid] = { ...p }
      }
    }
    if (pieceRef) metaStore.discoverPieceUpgrades(pieceRef)
    metaStore.recordRunProgress(run.value)
    runAchievementEval(res.events)

    if (run.value.phase === 'ROUND_CLEAR' && run.value.lastRoundClear?.isBossRound) {
      checkpointIfStable()
    }
    interaction.clearSelection()
    await playbackStore.enqueue(res.events, snap)

    if (run.value.phase === 'RUN_DEFEAT') {
      metaStore.recordRunEnd(run.value, Boolean(run.value.victoryRecorded))
      checkpointIfStable()
      return
    }
    if (run.value.phase === 'ROUND_CLEAR') {
      checkpointIfStable()
      return
    }

    if (run.value.combat?.subPhase === 'AI_THINKING') {
      await runAiStep()
    } else {
      checkpointIfStable()
    }
  }

  async function activateTrick(trickUid: string, target?: TrickTargetPayload) {
    if (!run.value) return
    const clonePieceSnap = (p: PieceInstance): PieceInstance => ({
      ...p,
      runtime: p.runtime ? { ...p.runtime } : undefined
    })
    if (run.value.phase === 'SHOP') {
      const trickRef = run.value.tricks.find(t => t.uid === trickUid)
      const beforeHandByUid = new Map<string, PieceInstance>()
      const beforeSlot1 = run.value.shop?.previewHand[0]
        ? clonePieceSnap(run.value.shop.previewHand[0])
        : null
      for (const p of run.value.shop?.previewHand ?? []) {
        beforeHandByUid.set(p.uid, clonePieceSnap(p))
      }
      const res = engineUseTrickInShop(run.value, trickUid, target)
      if (!res.ok) {
        setError(res.error ?? 'Trick failed')
        return
      }
      if (trickRef) {
        metaStore.discoverItem('tricks', trickRef.defId)
        metaStore.incrementItemUsage('tricks', trickRef.defId)
      }
      const selectedHandUid = interaction.selectedPiece.value?.source === 'hand'
        ? interaction.selectedPiece.value.uid
        : null
      interaction.cancelTrick()
      if (typeof target?.cell === 'number') {
        playbackStore.triggerTileTransform(target.cell)
      }
      if (target?.pieceUid && trickRef?.defId.startsWith('imbue_')) {
        const before = beforeHandByUid.get(target.pieceUid)
        if (before) {
          playbackStore.triggerHandPieceModify([{
            uid: target.pieceUid,
            before,
            wasSelected: selectedHandUid === target.pieceUid
          }])
        }
      } else if (trickRef?.defId === 'mirror_palm' && beforeSlot1) {
        playbackStore.triggerHandPieceModify([{
          uid: beforeSlot1.uid,
          before: beforeSlot1,
          wasSelected: selectedHandUid === beforeSlot1.uid
        }])
      }
      if (selectedHandUid && !run.value.shop?.previewHand.some(p => p.uid === selectedHandUid)) {
        interaction.clearSelection()
      }
      runAchievementEval([])
      checkpointIfStable()
      return
    }
    if (!run.value.combat) return
    if (playbackStore.isPlaying) {
      if (!playbackStore.allowEarlyInput) return
      playbackStore.skipCurrentPlayback()
    }
    const trickRef = run.value.combat.tricks.find(t => t.uid === trickUid)
    const beforeHandByUid = new Map<string, PieceInstance>()
    const beforeSlot1 = run.value.combat.hand[0]
      ? clonePieceSnap(run.value.combat.hand[0])
      : null
    for (const p of run.value.combat.hand) {
      if (p) beforeHandByUid.set(p.uid, clonePieceSnap(p))
    }
    const snap = snapshotCombatForPlayback(run.value.combat)
    const res = engineUseTrick(run.value, trickUid, target)
    if (!res.ok) {
      setError(res.error ?? 'Trick failed')
      return
    }
    if (trickRef) {
      metaStore.discoverItem('tricks', trickRef.defId)
      metaStore.incrementItemUsage('tricks', trickRef.defId)
    }
    const selectedHandUid = interaction.selectedPiece.value?.source === 'hand'
      ? interaction.selectedPiece.value.uid
      : null
    interaction.cancelTrick()
    if (target?.pieceUid && res.events.some(e => e.type === 'TRICK_USED' && e.defId.startsWith('imbue_'))) {
      const before = beforeHandByUid.get(target.pieceUid)
      if (before) {
        playbackStore.triggerHandPieceModify([{
          uid: target.pieceUid,
          before,
          wasSelected: selectedHandUid === target.pieceUid
        }])
      }
    } else if (trickRef?.defId === 'mirror_palm' && beforeSlot1) {
      playbackStore.triggerHandPieceModify([{
        uid: beforeSlot1.uid,
        before: beforeSlot1,
        wasSelected: selectedHandUid === beforeSlot1.uid
      }])
    }
    runAchievementEval(res.events)
    await playbackStore.enqueue(res.events, snap)
    checkpointIfStable()
  }

  async function discardAllHandAction() {
    if (!run.value?.combat || playbackStore.isPlaying) return
    const res = engineDiscardAllHand(run.value)
    if (!res.ok) {
      setError(res.error ?? 'Cannot discard hand')
      return
    }
    interaction.clearSelection()
    interaction.cancelTrick()
    playbackStore.triggerHandDiscard()
    runAchievementEval(res.events)
    await playbackStore.enqueue(res.events)
    checkpointIfStable()
  }

  function reorderCharms(fromIndex: number, toIndex: number, commit = true) {
    if (!run.value) return
    const res = engineReorderCharms(run.value, fromIndex, toIndex)
    if (!res.ok) setError(res.error ?? 'Cannot reorder charms')
    else if (commit) checkpointIfStable()
  }

  function reorderHand(fromIndex: number, toIndex: number) {
    if (!run.value) return
    const list = run.value.combat ? run.value.combat.hand : run.value.shop?.previewHand
    if (!list) return
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return
    const [moved] = list.splice(fromIndex, 1)
    if (moved === undefined) return
    list.splice(toIndex, 0, moved as never)
  }

  function reorderVolatiles(fromIndex: number, toIndex: number, commit = true) {
    if (!run.value) return
    const list = run.value.combat ? run.value.combat.volatileTray : run.value.volatileTray
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return
    const [moved] = list.splice(fromIndex, 1)
    if (!moved) return
    list.splice(toIndex, 0, moved)
    if (run.value.combat) run.value.volatileTray = [...run.value.combat.volatileTray]
    if (commit) checkpointIfStable()
  }

  function reorderTricks(fromIndex: number, toIndex: number, commit = true) {
    if (!run.value) return
    const list = run.value.combat ? run.value.combat.tricks : run.value.tricks
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return
    const [moved] = list.splice(fromIndex, 1)
    if (!moved) return
    list.splice(toIndex, 0, moved)
    if (run.value.combat) run.value.tricks = [...run.value.combat.tricks]
    if (commit) checkpointIfStable()
  }

  function swapBeacons(fromLine: LineId, toLine: LineId) {
    if (!run.value) return
    const res = engineSwapBeacons(run.value, fromLine, toLine)
    if (!res.ok) setError(res.error ?? 'Cannot move Beacon')
    else checkpointIfStable()
  }

  function mergeBeacons(fromLine: LineId, toLine: LineId) {
    if (!run.value) return
    const res = engineMergeBeacons(run.value, fromLine, toLine)
    if (!res.ok) setError(res.error ?? 'Cannot upgrade Beacon')
    else checkpointIfStable()
  }

  async function proceedFromRoundClear() {
    if (!run.value) return
    sceneTransition.value = 'to_shop'
    await new Promise(resolve => setTimeout(resolve, 260))
    const combatCoinsEarned = run.value.combat?.coinsEarnedThisRound ?? 0
    const res = completeRoundClear(run.value)
    if (!res.ok) {
      sceneTransition.value = 'none'
      setError(res.error ?? 'Cannot proceed')
      return
    }
    metaStore.recordRunProgress(run.value)
    if (run.value.phase === 'RUN_VICTORY') {
      run.value.victoryRecorded = true
      metaStore.recordRunVictory(run.value)
      metaStore.recordRunEnd(run.value, true)
    } else if (run.value.phase === 'RUN_DEFEAT') {
      metaStore.recordRunEnd(run.value, Boolean(run.value.victoryRecorded))
    }
    runAchievementEval([], {
      roundCombatCoinsEarned: combatCoinsEarned,
      roundClearTotalReward: run.value.lastRoundClear?.totalReward
    })
    checkpointIfStable()
    setTimeout(() => { sceneTransition.value = 'none' }, 420)
  }

  function shopReroll() {
    if (!run.value) return
    const prevSpent = run.value.coinsSpent
    const res = rerollShop(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot reroll')
    else {
      runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
      checkpointIfStable()
    }
  }

  function shopBuyOffer(offerUid: string, targetBeaconLine?: LineId) {
    if (!run.value?.shop) return
    const offer = run.value.shop.itemOffers.find(o => o.uid === offerUid)
    const prevSpent = run.value.coinsSpent
    const res = buyShopOffer(run.value, offerUid, { targetBeaconLine })
    if (!res.ok) {
      setError(res.error ?? 'Purchase failed')
      return
    }
    if (offer) {
      if (offer.kind === 'charm') {
        metaStore.discoverItem('charms', offer.defId)
        metaStore.incrementItemUsage('charms', offer.defId)
      } else if (offer.kind === 'beacon') {
        metaStore.discoverItem('beacons', offer.defId)
        metaStore.incrementItemUsage('beacons', offer.defId)
      } else if (offer.kind === 'trick') {
        metaStore.discoverItem('tricks', offer.defId)
      }
    }
    runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
    checkpointIfStable()
  }

  function shopOpenPack(packUid: string) {
    if (!run.value) return
    const prevSpent = run.value.coinsSpent
    const res = buyAndOpenPack(run.value, packUid)
    if (!res.ok) setError(res.error ?? 'Cannot open pack')
    else runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
  }

  function shopPickPackOption(optionUid: string, target?: { pieceUid?: string; cell?: CellIndex }) {
    if (!run.value?.shop?.openPack) return
    const opt = run.value.shop.openPack.options.find(o => o.uid === optionUid)
    const res = pickPackOption(run.value, optionUid, target)
    if (!res.ok) {
      setError(res.error ?? 'Cannot pick option')
      return
    }
    if (opt) {
      if (opt.kind === 'new_permanent_piece' || opt.kind === 'volatile_piece') {
        metaStore.discoverPieceUpgrades(opt.piece)
      } else if (opt.kind === 'tile') {
        metaStore.discoverItem('tiles', opt.defId)
        metaStore.incrementItemUsage('tiles', opt.defId)
      } else if (opt.kind === 'beacon') {
        metaStore.discoverItem('beacons', opt.defId)
        metaStore.incrementItemUsage('beacons', opt.defId)
      } else if (opt.kind === 'charm') {
        metaStore.discoverItem('charms', opt.defId)
        metaStore.incrementItemUsage('charms', opt.defId)
      }
    }
    runAchievementEval([])
    checkpointIfStable()
  }

  function shopInstallPendingTile(cell: CellIndex) {
    if (!run.value?.shop?.pendingTileDefId) return
    const defId = run.value.shop.pendingTileDefId
    const res = installPendingTile(run.value, cell)
    if (!res.ok) setError(res.error ?? 'Cannot install tile')
    else {
      metaStore.discoverItem('tiles', defId)
      metaStore.incrementItemUsage('tiles', defId)
      playbackStore.triggerTileTransform(cell)
      runAchievementEval([])
      checkpointIfStable()
    }
  }

  function shopInstallPendingBeacon(lineId: LineId) {
    if (!run.value?.shop?.pendingBeaconDefId) return
    const defId = run.value.shop.pendingBeaconDefId
    const res = installPendingBeacon(run.value, lineId)
    if (!res.ok) setError(res.error ?? 'Cannot install beacon')
    else {
      metaStore.discoverItem('beacons', defId)
      metaStore.incrementItemUsage('beacons', defId)
      runAchievementEval([])
      checkpointIfStable()
    }
  }

  function shopCancelPendingBeacon() {
    if (!run.value?.shop?.pendingBeaconDefId) return
    const prevSpent = run.value.coinsSpent
    const res = cancelPendingBeacon(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot cancel beacon purchase')
    else {
      runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
      checkpointIfStable()
    }
  }

  function shopSkipPack() {
    if (!run.value) return
    const res = skipPack(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot skip pack')
    else checkpointIfStable()
  }

  function shopRerollForge(): boolean {
    if (!run.value) return false
    const prevSpent = run.value.coinsSpent
    const res = engineRerollForgeSlots(run.value)
    if (!res.ok) {
      setError(res.error ?? 'Cannot reroll Forge')
      return false
    }
    interaction.cancelForgeTargeting()
    runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
    checkpointIfStable()
    return true
  }

  function shopUseForgeSlot(slotIndex: number, payload?: ForgeUsePayload): { ok: boolean; message?: string } {
    if (!run.value) return { ok: false }
    const prevSpent = run.value.coinsSpent
    const prevCharmIds = new Set(run.value.charms.map(c => c.defId))
    const prevTileIds = new Set(run.value.tiles.filter(Boolean).map(t => t!.defId))
    const slotBefore = run.value.shop?.forgeSlots[slotIndex]
    const beforePreviewHand: PieceInstance[] = (run.value.shop?.previewHand ?? []).map(p => ({
      ...p,
      runtime: p.runtime ? { ...p.runtime } : undefined
    }))
    const res = engineUseForgeSlot(run.value, slotIndex, payload)
    if (!res.ok) {
      setError(res.error ?? 'Forge action failed')
      return { ok: false }
    }
    for (const c of run.value.charms) {
      if (!prevCharmIds.has(c.defId)) {
        metaStore.discoverItem('charms', c.defId)
        metaStore.incrementItemUsage('charms', c.defId)
      }
    }
    for (const t of run.value.tiles) {
      if (t && !prevTileIds.has(t.defId)) {
        metaStore.discoverItem('tiles', t.defId)
        metaStore.incrementItemUsage('tiles', t.defId)
      }
    }
    const slot = run.value.shop?.forgeSlots[slotIndex]
    if (!slot || slot.usedCount >= slot.maxUses) {
      interaction.cancelForgeTargeting()
    }
    // Trigger piece-modification animations
    const selectedHandUid = interaction.selectedPiece.value?.source === 'hand'
      ? interaction.selectedPiece.value.uid
      : null
    if (slotBefore?.kind === 'piece_tempering' && payload?.pieceUid) {
      const before = beforePreviewHand.find(p => p.uid === payload.pieceUid)
      if (before) {
        playbackStore.triggerHandPieceModify([{
          uid: payload.pieceUid,
          before,
          wasSelected: selectedHandUid === payload.pieceUid
        }])
      }
    } else if (
      slotBefore?.kind === 'great_magician' &&
      (slotBefore.spellId === 'convert_hand_engraving' || slotBefore.spellId === 'convert_hand_material')
    ) {
      const items = beforePreviewHand.map(before => ({
        uid: before.uid,
        before,
        wasSelected: selectedHandUid === before.uid
      }))
      if (items.length > 0) {
        playbackStore.triggerHandPieceModify(items)
      }
    } else if (
      slotBefore?.kind === 'great_magician' &&
      slotBefore.spellId === 'randomize_half_bag' &&
      res.randomizedPieces &&
      res.randomizedPieces.length > 0
    ) {
      playbackStore.triggerShuffleOfFate(res.randomizedPieces)
    }
    runAchievementEval([], { shopSpendDelta: run.value.coinsSpent - prevSpent })
    checkpointIfStable()
    return { ok: true, message: res.message }
  }

  async function shopSell(kind: 'charm' | 'beacon' | 'trick' | 'volatile', uid: string) {
    if (!run.value) return
    const res = sellOwnedItem(run.value, kind, uid)
    if (!res.ok) {
      setError(res.error ?? 'Cannot sell item')
      return
    }
    runAchievementEval(res.events)
    if (run.value.phase === 'COMBAT' && res.events.length > 0) {
      await playbackStore.enqueue(res.events)
    }
    checkpointIfStable()
  }

  async function sellBeaconAt(lineId: LineId) {
    if (!run.value) return
    const res = engineSellBeacon(run.value, lineId)
    if (!res.ok) {
      setError(res.error ?? 'Cannot sell Beacon')
      return
    }
    runAchievementEval(res.events)
    if (run.value.phase === 'COMBAT' && res.events.length > 0) {
      await playbackStore.enqueue(res.events)
    }
    checkpointIfStable()
  }

  async function shopNextRound() {
    if (!run.value) return
    sceneTransition.value = 'to_combat'
    await new Promise(resolve => setTimeout(resolve, 340))
    const shopExitSnapshot = run.value.shop
      ? { spentThisVisit: run.value.shop.spentThisVisit ?? 0, coinsAtExit: run.value.coins }
      : undefined
    const res = exitShopToNextRound(run.value)
    if (!res.ok) {
      sceneTransition.value = 'none'
      setError(res.error ?? 'Finish shop actions first')
      return
    }
    runAchievementEval([], { shopExitSnapshot })
    // Skip Round Prep screen: enter combat directly
    await startCombat()
    setTimeout(() => { sceneTransition.value = 'none' }, 420)
  }

  function continueEndless() {
    if (!run.value) return
    const res = startEndlessFromVictory(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot enter endless')
    else checkpointIfStable()
  }

  // ── Dev Mode Cheat Actions ──────────────────────────────────────────────────

  interface DevActionResult {
    ok: boolean
    message: string
  }

  interface DevPieceConfig {
    isVolatile: boolean
    baseValue: number
    bonusBase: number
    bonusMult: number
    jadeMult: number
    wanderingBase: number
    material?: MaterialId
    engraving?: EngravingId
    volatileTrait?: VolatileId
    isAnchor?: boolean
    isVanishing?: boolean
    obsidianSurviveUsed?: boolean
  }

  type DevPieceZone = 'hand' | 'draw' | 'discard' | 'board' | 'bag'

  interface DevTileEditConfig {
    defId: string
    runtime: JsonRecord
    /** Optional combat activation override (true = dormant/used, false = ready). */
    capDormant?: boolean
  }

  function requireDevRun(): { ok: true; run: RunState } | { ok: false; message: string } {
    if (!metaStore.devModeEnabled) return { ok: false, message: 'Dev mode is disabled' }
    if (!run.value) return { ok: false, message: 'No active run' }
    return { ok: true, run: run.value }
  }

  function syncDevQueuePreview(combat: CombatState) {
    playbackStore.nextQueuePreview = predictNextActors(combat, 3, effectiveConfig.value.actionGaugeGoal)
  }

  function devInsertExtraTurn(count = 1): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const n = Math.max(1, Math.floor(count))
    combat.queuedPlayerTurns += n
    syncDevQueuePreview(combat)
    return { ok: true, message: `Queued +${n} player turn${n > 1 ? 's' : ''} (total: ${combat.queuedPlayerTurns})` }
  }

  function devRemoveExtraTurn(count = 1): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const n = Math.max(1, Math.floor(count))
    combat.queuedPlayerTurns = Math.max(0, combat.queuedPlayerTurns - n)
    syncDevQueuePreview(combat)
    return { ok: true, message: `Queued player turns: ${combat.queuedPlayerTurns}` }
  }

  function devInsertExtraBossTurn(count = 1): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const n = Math.max(1, Math.floor(count))
    combat.queuedEnemyTurns = (combat.queuedEnemyTurns ?? 0) + n
    syncDevQueuePreview(combat)
    return { ok: true, message: `Queued +${n} boss turn${n > 1 ? 's' : ''} (total: ${combat.queuedEnemyTurns})` }
  }

  function devRemoveExtraBossTurn(count = 1): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const n = Math.max(1, Math.floor(count))
    combat.queuedEnemyTurns = Math.max(0, (combat.queuedEnemyTurns ?? 0) - n)
    syncDevQueuePreview(combat)
    return { ok: true, message: `Queued boss turns: ${combat.queuedEnemyTurns}` }
  }

  function devAdvancePlayerGauge(amount: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.round(amount)
    if (!Number.isFinite(val) || val <= 0) return { ok: false, message: 'Amount must be greater than 0' }
    const events: GameEvent[] = []
    const applied = advancePlayerGauge(combat, val, effectiveConfig.value, events, 'Dev cheat', {
      run: check.run
    })
    playbackStore.displayPlayerGauge = combat.playerGauge
    playbackStore.playerGaugePunchSeq += 1
    syncDevQueuePreview(combat)
    const surge = Math.round(combat.playerSpeedSurgeRemaining ?? 0)
    const surgeSuffix = surge > 0 ? ` · Surge: ${surge}%` : ''
    return {
      ok: true,
      message: `Action advancing +${applied}% (Gauge: ${Math.round(combat.playerGauge)}%${surgeSuffix})`
    }
  }

  function devRemovePlayerGauge(amount: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.round(amount)
    if (!Number.isFinite(val) || val <= 0) return { ok: false, message: 'Amount must be greater than 0' }
    let remaining = val
    const currentSurge = Math.max(0, combat.playerSpeedSurgeRemaining ?? 0)
    if (currentSurge > 0) {
      const drainedSurge = Math.min(currentSurge, remaining)
      combat.playerSpeedSurgeRemaining = Number((currentSurge - drainedSurge).toFixed(2))
      remaining -= drainedSurge
    }
    if (remaining > 0) {
      combat.playerGauge = Number(Math.max(0, combat.playerGauge - remaining).toFixed(2))
    }
    playbackStore.displayPlayerGauge = combat.playerGauge
    playbackStore.playerGaugePunchSeq += 1
    syncDevQueuePreview(combat)
    const surge = Math.round(combat.playerSpeedSurgeRemaining ?? 0)
    const surgeSuffix = surge > 0 ? ` · Surge: ${surge}%` : ''
    return {
      ok: true,
      message: `Action advancing -${val}% (Gauge: ${Math.round(combat.playerGauge)}%${surgeSuffix})`
    }
  }

  function devSetPlayerBaseSpeed(speed: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(10, Math.round(speed))
    combat.playerBaseSpeed = val
    syncDevQueuePreview(combat)
    return { ok: true, message: `Player base speed set to ${val}` }
  }

  function devSetEnemyBaseSpeed(speed: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(1, Math.round(speed))
    combat.enemyBaseSpeed = val
    syncDevQueuePreview(combat)
    return { ok: true, message: `Boss base speed set to ${val}` }
  }

  function devSetBossMaxHp(maxHp: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(1, Math.round(maxHp))
    combat.enemyMaxHp = val
    if (combat.enemyHp > val) {
      combat.enemyHp = val
      playbackStore.displayedEnemyHp = val
    }
    return { ok: true, message: `Boss max HP set to ${val}` }
  }

  function devSetBossHp(hp: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(1, Math.min(combat.enemyMaxHp, Math.round(hp)))
    combat.enemyHp = val
    playbackStore.displayedEnemyHp = val
    return { ok: true, message: `Boss HP set to ${val}/${combat.enemyMaxHp}` }
  }

  function devGrantAegis(delta: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const add = Math.round(delta)
    combat.aegisStacks = Math.max(0, combat.aegisStacks + add)
    playbackStore.displayAegis = combat.aegisStacks
    return { ok: true, message: `Aegis: ${combat.aegisStacks}` }
  }

  function devSetPlayerStatus(key: 'smoke' | 'fatigue' | 'surge', value: boolean | number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    if (key === 'smoke') {
      combat.smokeActive = Boolean(value)
      return { ok: true, message: `Smoke & Mirrors: ${combat.smokeActive ? 'ON' : 'OFF'}` }
    }
    if (key === 'fatigue') {
      combat.fatigueActive = Boolean(value)
      return { ok: true, message: `Fatigue: ${combat.fatigueActive ? 'ON' : 'OFF'}` }
    }
    combat.playerSpeedSurgeRemaining = Number(Math.max(0, Number(value) || 0).toFixed(2))
    syncDevQueuePreview(combat)
    return { ok: true, message: `2× Speed Surge: ${Math.round(combat.playerSpeedSurgeRemaining)}%` }
  }

  function devSetEnemyDebuff(
    key: 'misdirection' | 'chill' | 'slowPct' | 'slowActions',
    value: number
  ): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    if (key === 'misdirection') {
      combat.misdirectionStacks = Math.max(0, Math.round(value))
      syncDevQueuePreview(combat)
      return { ok: true, message: `Misdirection: ${combat.misdirectionStacks}` }
    }
    if (key === 'chill') {
      combat.enemyChillStacks = Math.max(0, Math.round(value))
      syncDevQueuePreview(combat)
      return { ok: true, message: `Chill: ${combat.enemyChillStacks} (-${Math.min(80, combat.enemyChillStacks * 10)}%)` }
    }
    if (key === 'slowPct') {
      combat.enemySlowPctUntilNextMove = Number(Math.max(0, Math.min(0.8, value)).toFixed(2))
      syncDevQueuePreview(combat)
      return { ok: true, message: `Slow %: -${Math.round(combat.enemySlowPctUntilNextMove * 100)}%` }
    }
    combat.enemySlowActionsRemaining = Math.max(0, Math.round(value))
    syncDevQueuePreview(combat)
    return { ok: true, message: `Slow Motion: ${combat.enemySlowActionsRemaining}` }
  }

  function devSetBossRule(ruleId: string | null): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const nextId = ruleId || null
    const def = nextId ? getBossRuleDef(nextId) : undefined
    if (nextId && !def) return { ok: false, message: `Unknown boss rule: ${nextId}` }
    combat.bossRule = nextId
    combat.wipeBossPctOverride = def?.wipeBossPctOverride ?? null
    syncDevQueuePreview(combat)
    return { ok: true, message: def ? `Boss ability set to ${def.name}` : 'Boss ability cleared' }
  }

  function devDealDamageToBoss(amount: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const dmg = Math.max(1, Math.round(amount))
    combat.enemyHp = Math.max(0, combat.enemyHp - dmg)
    playbackStore.displayedEnemyHp = combat.enemyHp
    if (combat.enemyHp <= 0) {
      const events: GameEvent[] = []
      finishCombatVictory(check.run, combat, events, 'Dev cheat lethal damage')
      checkpointIfStable()
      return { ok: true, message: `Dealt ${dmg} damage — Boss defeated!` }
    }
    return { ok: true, message: `Dealt ${dmg} damage to Boss (${combat.enemyHp} HP left)` }
  }

  function devDealDamageToPlayer(amount: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const dmg = Math.max(1, Math.round(amount))
    const combat = check.run.combat
    if (check.run.phase === 'COMBAT' && combat) {
      combat.playerHp = Math.max(0, combat.playerHp - dmg)
      check.run.playerHp = combat.playerHp
      playbackStore.displayPlayerHp = combat.playerHp
      if (combat.playerHp <= 0) {
        const events: GameEvent[] = []
        finishCombatDefeat(check.run, combat, events, 'Dev cheat lethal damage')
        checkpointIfStable()
        return { ok: true, message: `Dealt ${dmg} damage — Player defeated` }
      }
      return { ok: true, message: `Dealt ${dmg} damage to Player (${combat.playerHp} HP left)` }
    }
    check.run.playerHp = Math.max(1, check.run.playerHp - dmg)
    checkpointIfStable()
    return { ok: true, message: `Dealt ${dmg} damage to Player (${check.run.playerHp} HP left)` }
  }

  function devSetCoins(amount: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const val = Math.round(amount)
    check.run.coins = val
    if (check.run.combat) check.run.combat.coins = val
    playbackStore.displayCoins = val
    checkpointIfStable()
    return { ok: true, message: `Coins set to $${val}` }
  }

  function devAddCoins(delta: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const current = check.run.combat ? check.run.combat.coins : check.run.coins
    return devSetCoins(current + Math.round(delta))
  }

  function devSetPlayerHp(hp: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const maxHp = check.run.combat?.playerMaxHp ?? check.run.playerMaxHp
    const val = Math.max(1, Math.min(maxHp, Math.round(hp)))
    check.run.playerHp = val
    if (check.run.combat) {
      check.run.combat.playerHp = val
      playbackStore.displayPlayerHp = val
    }
    checkpointIfStable()
    return { ok: true, message: `Player HP set to ${val}/${maxHp}` }
  }

  function devSetAegis(stacks: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(0, Math.round(stacks))
    combat.aegisStacks = val
    playbackStore.displayAegis = val
    return { ok: true, message: `Aegis set to ${val}` }
  }

  function devSetCharge(charge: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(0, Math.round(charge))
    combat.charge = val
    return { ok: true, message: `Charge set to ${val}` }
  }

  function devSkipToRoundClear(): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    combat.enemyHp = 0
    playbackStore.displayedEnemyHp = 0
    const events: GameEvent[] = []
    finishCombatVictory(check.run, combat, events, 'Dev skip to round clear')
    checkpointIfStable()
    return { ok: true, message: `Cleared Round ${check.run.round}` }
  }

  function devSkipToShop(): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    if (check.run.phase === 'SHOP') return { ok: true, message: 'Already in Shop' }
    if (check.run.phase === 'COMBAT' && check.run.combat) {
      check.run.combat.enemyHp = 0
      playbackStore.displayedEnemyHp = 0
      const events: GameEvent[] = []
      finishCombatVictory(check.run, check.run.combat, events, 'Dev skip to shop')
    }
    if (check.run.phase === 'ROUND_CLEAR') {
      const res = completeRoundClear(check.run)
      if (!res.ok) return { ok: false, message: res.error ?? 'Failed to enter shop' }
      checkpointIfStable()
      return { ok: true, message: `Entered Shop (R${check.run.round})` }
    }
    if (check.run.phase === 'ROUND_PREP') {
      check.run.shop = generateShop(check.run)
      check.run.phase = 'SHOP'
      checkpointIfStable()
      return { ok: true, message: `Entered Shop (R${check.run.round})` }
    }
    return { ok: false, message: `Cannot skip to shop from ${check.run.phase}` }
  }

  function devSetForgeSlot(
    slotIndex: number,
    kind: ForgeSectionKind,
    opts?: { packKind?: PackKind | 'random'; spellId?: GreatMagicianSpellId | 'random' }
  ): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    if (check.run.phase !== 'SHOP' || !check.run.shop) {
      return { ok: false, message: 'Enter Shop first to edit Forge slots' }
    }
    if (slotIndex < 0 || slotIndex > 1) {
      return { ok: false, message: 'Invalid Forge slot index' }
    }
    const cfg = effectiveConfig.value
    const slot: ForgeSlotState = {
      uid: createUid(check.run, 'forge'),
      kind,
      usedCount: 0,
      maxUses: kind === 'piece_tempering' ? 3 : kind === 'beacon_calibration' ? 2 : 1,
      rerolled: false
    }
    if (kind === 'pack_discount') {
      const chosenPk = opts?.packKind && opts.packKind !== 'random'
        ? opts.packKind
        : (pickRandom(ALL_PACK_KINDS, check.run.rngState) ?? 'piece')
      slot.packKind = chosenPk
      slot.packPrice = Math.max(1, Math.floor(cfg.shop.packPrices[chosenPk] / 2))
    } else if (kind === 'great_magician') {
      if (opts?.spellId && opts.spellId !== 'random') {
        slot.spellId = opts.spellId
      } else {
        const eligible = getEligibleGreatMagicianSpells(check.run)
        const allSpells = Object.keys(GREAT_MAGICIAN_SPELL_META) as GreatMagicianSpellId[]
        slot.spellId = eligible.length > 0
          ? (pickRandom(eligible, check.run.rngState)?.spellId ?? allSpells[0]!)
          : (pickRandom(allSpells, check.run.rngState) ?? 'convert_hand_material')
      }
    }
    interaction.cancelForgeTargeting()
    check.run.shop.forgeSlots[slotIndex] = slot
    checkpointIfStable()
    const detail = slot.spellId
      ? ` (${GREAT_MAGICIAN_SPELL_META[slot.spellId].name})`
      : slot.packKind
        ? ` (${slot.packKind})`
        : ''
    return { ok: true, message: `Forge ${slotIndex + 1} → ${FORGE_SECTION_META[kind].name}${detail}` }
  }

  function devResetForgeReroll(slotIndex?: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    if (check.run.phase !== 'SHOP' || !check.run.shop) {
      return { ok: false, message: 'Enter Shop first to reset Forge reroll' }
    }
    const indices = slotIndex !== undefined ? [slotIndex] : [0, 1]
    let resetCount = 0
    for (const idx of indices) {
      const slot = check.run.shop.forgeSlots[idx]
      if (!slot) continue
      slot.rerolled = false
      slot.usedCount = 0
      resetCount += 1
    }
    if (resetCount === 0) return { ok: false, message: 'No Forge slot to reset' }
    check.run.shop.forgeRerolled = false
    interaction.cancelForgeTargeting()
    checkpointIfStable()
    return {
      ok: true,
      message: slotIndex !== undefined
        ? `Reset Forge ${slotIndex + 1} reroll & uses`
        : 'Reset both Forge slots reroll & uses'
    }
  }

  function devClearBoard(): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    for (let i = 0; i < 9; i++) {
      const p = combat.grid[i]
      if (p && p.owner === 'player' && !p.isVolatile && !p.isVanishing) {
        combat.discardPile.push(p)
      }
      combat.grid[i] = null
    }
    return { ok: true, message: 'Cleared all pieces from the board' }
  }

  async function devTriggerBoardWipe(): Promise<DevActionResult> {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const res = resolveBoardWipe(check.run, 'player')
    if (!res.ok) return { ok: false, message: res.error ?? 'Board wipe failed' }
    playbackStore.displayedEnemyHp = combat.enemyHp
    if (res.events.length > 0) {
      await playbackStore.enqueue(res.events)
    }
    checkpointIfStable()
    return { ok: true, message: 'Triggered Board Wipe' }
  }

  function devGrantCharm(defId: string, opts?: { charmTag?: CharmTag }): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const def = getCharmDef(defId)
    if (!def) return { ok: false, message: `Unknown charm: ${defId}` }
    const cfg = getEffectiveConfig(check.run.difficultyTier, check.run.setId)
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const list = inCombat ? check.run.combat!.charms : check.run.charms
    if (list.length >= cfg.charmCap) {
      return { ok: false, message: `Charm slots full (${list.length}/${cfg.charmCap})` }
    }
    const item: OwnedItemState = {
      uid: createUid(check.run, 'chm'),
      defId: def.id,
      ...(opts?.charmTag ? { charmTag: opts.charmTag } : {}),
      runtime: {}
    }
    list.push(item)
    if (inCombat) check.run.charms = [...list]
    checkpointIfStable()
    return { ok: true, message: `Granted Charm: ${def.name}` }
  }

  function devGrantTrick(defId: string): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const def = getTrickDef(defId)
    if (!def) return { ok: false, message: `Unknown trick: ${defId}` }
    const cfg = getEffectiveConfig(check.run.difficultyTier, check.run.setId)
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const list = inCombat ? check.run.combat!.tricks : check.run.tricks
    if (list.length >= cfg.trickCap) {
      return { ok: false, message: `Trick slots full (${list.length}/${cfg.trickCap})` }
    }
    const item: OwnedItemState = {
      uid: createUid(check.run, 'trk'),
      defId: def.id,
      runtime: {}
    }
    list.push(item)
    if (inCombat) check.run.tricks = [...list]
    checkpointIfStable()
    return { ok: true, message: `Granted Trick: ${def.name}` }
  }

  function devGrantBeacon(
    defId: string,
    opts?: { beaconTag?: BeaconTag; level?: number; targetLine?: LineId | 'auto' }
  ): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const def = getBeaconDef(defId)
    if (!def) return { ok: false, message: `Unknown beacon: ${defId}` }
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const activeBeacons = inCombat ? check.run.combat!.beacons : check.run.beacons

    let lineId: LineId | null = null
    if (!opts?.targetLine || opts.targetLine === 'auto') {
      lineId = LINE_ORDER.find(l => !activeBeacons[l]) ?? null
      if (!lineId) return { ok: false, message: 'All 8 Beacon lines are occupied' }
    } else {
      lineId = opts.targetLine
      const existing = activeBeacons[lineId]
      if (existing) {
        if (existing.defId === def.id && !isBeaconMaxed(existing, def)) {
          addBeaconUpgradeStep(existing, def)
          if (inCombat) check.run.beacons[lineId] = existing
          checkpointIfStable()
          return { ok: true, message: `Upgraded ${def.name} on ${lineId} (Lv ${existing.level ?? 1})` }
        }
        return { ok: false, message: `Line ${lineId} is already occupied` }
      }
    }

    const level = Math.max(1, Math.min(3, Math.round(opts?.level ?? 1)))
    const item: OwnedItemState = {
      uid: createUid(check.run, 'bcn'),
      defId: def.id,
      level,
      upgradeProgress: 0,
      ...(opts?.beaconTag ? { beaconTag: opts.beaconTag } : {}),
      runtime: {}
    }
    activeBeacons[lineId] = item
    if (inCombat) check.run.beacons[lineId] = item
    checkpointIfStable()
    return { ok: true, message: `Installed ${def.name} (Lv ${level}) on ${lineId}` }
  }

  function applyPieceConfig(target: PieceInstance, cfg: DevPieceConfig): void {
    target.baseValue = Math.max(0, Math.round(cfg.baseValue))
    target.bonusBase = Math.round(cfg.bonusBase)
    target.bonusMult = Number(cfg.bonusMult.toFixed(2))
    target.jadeMult = cfg.jadeMult > 0 ? Number(cfg.jadeMult.toFixed(2)) : 0
    target.wanderingBase = cfg.wanderingBase > 0 ? Math.round(cfg.wanderingBase) : 0
    target.material = cfg.material || undefined
    target.engraving = cfg.engraving || undefined
    target.volatileTrait = cfg.isVolatile ? (cfg.volatileTrait || undefined) : undefined
    target.isVolatile = cfg.isVolatile ? true : undefined
    if (cfg.isAnchor !== undefined) {
      target.isAnchor = cfg.isAnchor ? true : undefined
    }
    target.isVanishing = cfg.isVanishing ? true : undefined
    if (cfg.obsidianSurviveUsed !== undefined) {
      target.obsidianSurviveUsed = cfg.obsidianSurviveUsed
    }
  }

  function devAddPieceToBag(cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const piece = createPieceInstance({
      uid: createUid(check.run, 'piece'),
      owner: 'player',
      baseValue: Math.max(0, Math.round(cfg.baseValue)),
      material: cfg.material,
      engraving: cfg.engraving,
      isAnchor: cfg.isAnchor
    })
    applyPieceConfig(piece, { ...cfg, isVolatile: false })
    check.run.permanentBag.push(piece)
    if (check.run.phase === 'COMBAT' && check.run.combat) {
      check.run.combat.drawPile.push(JSON.parse(JSON.stringify(piece)) as PieceInstance)
    }
    checkpointIfStable()
    return { ok: true, message: `Added piece (Base ${piece.baseValue}) to Bag` }
  }

  function devAddVolatileToTray(cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    if (!cfg.volatileTrait) {
      return { ok: false, message: 'Select a Volatile trait first' }
    }
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const tray = inCombat ? check.run.combat!.volatileTray : check.run.volatileTray
    const cap = trayCap.value
    if (tray.length >= cap) {
      return { ok: false, message: `Volatile Tray full (${tray.length}/${cap})` }
    }
    const piece = createPieceInstance({
      uid: createUid(check.run, 'vpiece'),
      owner: 'player',
      baseValue: Math.max(0, Math.round(cfg.baseValue)),
      isVolatile: true,
      material: cfg.material,
      engraving: cfg.engraving,
      volatileTrait: cfg.volatileTrait
    })
    applyPieceConfig(piece, { ...cfg, isVolatile: true })
    tray.push(piece)
    if (inCombat) {
      check.run.volatileTray = [...tray]
    }
    checkpointIfStable()
    return { ok: true, message: `Added Volatile (${cfg.volatileTrait}) to Tray` }
  }

  function cloneJsonRecord(record: JsonRecord | undefined): JsonRecord {
    return JSON.parse(JSON.stringify(record ?? {})) as JsonRecord
  }

  function clonePieceWithNewUid(source: PieceInstance, newUid: string): PieceInstance {
    const clone = JSON.parse(JSON.stringify(source)) as PieceInstance
    clone.uid = newUid
    delete clone.placedThisTurn
    delete clone.movedThisTurn
    delete clone.placedTurn
    delete clone.obsidianSurviveUsed
    return clone
  }

  function findPieceInZone(runState: RunState, zone: DevPieceZone, uid: string): PieceInstance | null {
    const combat = runState.phase === 'COMBAT' ? runState.combat : null
    if (combat) {
      if (zone === 'hand') return combat.hand.find(p => p?.uid === uid) ?? null
      if (zone === 'draw') return combat.drawPile.find(p => p.uid === uid) ?? null
      if (zone === 'discard') return combat.discardPile.find(p => p.uid === uid) ?? null
      if (zone === 'board') {
        return combat.grid.find(p => p?.uid === uid && p.owner === 'player') ?? null
      }
    }
    if (runState.phase === 'SHOP' && runState.shop && zone === 'hand') {
      return runState.shop.previewHand.find(p => p.uid === uid) ?? null
    }
    return runState.permanentBag.find(p => p.uid === uid) ?? null
  }

  function devUpdatePiece(zone: DevPieceZone, uid: string, cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const target = findPieceInZone(check.run, zone, uid)
    if (!target) return { ok: false, message: `Piece not found in ${zone}` }
    const normalized: DevPieceConfig = target.isVolatile
      ? { ...cfg, isVolatile: true, volatileTrait: cfg.volatileTrait ?? target.volatileTrait }
      : { ...cfg, isVolatile: false }
    applyPieceConfig(target, normalized)
    const bagPiece = check.run.permanentBag.find(p => p.uid === uid)
    if (bagPiece && bagPiece !== target) {
      applyPieceConfig(bagPiece, normalized)
    }
    if (check.run.phase === 'SHOP' && check.run.shop) {
      const handMatch = check.run.shop.previewHand.find(p => p.uid === uid)
      if (handMatch && handMatch !== target) {
        applyPieceConfig(handMatch, normalized)
      }
    }
    // If updated via 'bag' while in combat, keep any active combat instance synced.
    if (zone === 'bag' && check.run.phase === 'COMBAT' && check.run.combat) {
      const combat = check.run.combat
      const combatMatch =
        combat.hand.find(p => p?.uid === uid)
        ?? combat.drawPile.find(p => p.uid === uid)
        ?? combat.discardPile.find(p => p.uid === uid)
        ?? combat.grid.find(p => p?.uid === uid && p.owner === 'player')
      if (combatMatch && combatMatch !== target) {
        applyPieceConfig(combatMatch, normalized)
      }
    }
    checkpointIfStable()
    return { ok: true, message: `Updated piece (Base ${target.baseValue})` }
  }

  function devDeletePiece(zone: DevPieceZone, uid: string): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    let removed = false

    if (inCombat && check.run.combat) {
      const combat = check.run.combat
      if (zone === 'hand') {
        const idx = combat.hand.findIndex(p => p?.uid === uid)
        if (idx >= 0) {
          combat.hand[idx] = null
          removed = true
        }
      } else if (zone === 'board') {
        const idx = combat.grid.findIndex(p => p?.uid === uid && p.owner === 'player')
        if (idx >= 0) {
          combat.grid[idx] = null
          removed = true
        }
      } else if (zone === 'draw') {
        const idx = combat.drawPile.findIndex(p => p.uid === uid)
        if (idx >= 0) {
          combat.drawPile.splice(idx, 1)
          removed = true
        }
      } else if (zone === 'discard') {
        const idx = combat.discardPile.findIndex(p => p.uid === uid)
        if (idx >= 0) {
          combat.discardPile.splice(idx, 1)
          removed = true
        }
      } else if (zone === 'bag') {
        const handIdx = combat.hand.findIndex(p => p?.uid === uid)
        if (handIdx >= 0) { combat.hand[handIdx] = null; removed = true }
        const gridIdx = combat.grid.findIndex(p => p?.uid === uid && p.owner === 'player')
        if (gridIdx >= 0) { combat.grid[gridIdx] = null; removed = true }
        const drawIdx = combat.drawPile.findIndex(p => p.uid === uid)
        if (drawIdx >= 0) { combat.drawPile.splice(drawIdx, 1); removed = true }
        const discardIdx = combat.discardPile.findIndex(p => p.uid === uid)
        if (discardIdx >= 0) { combat.discardPile.splice(discardIdx, 1); removed = true }
      }
    }

    if (check.run.phase === 'SHOP' && check.run.shop) {
      const handIdx = check.run.shop.previewHand.findIndex(p => p.uid === uid)
      if (handIdx >= 0) {
        check.run.shop.previewHand.splice(handIdx, 1)
        removed = true
      }
    }

    const bagIdx = check.run.permanentBag.findIndex(p => p.uid === uid)
    if (bagIdx >= 0) {
      check.run.permanentBag.splice(bagIdx, 1)
      removed = true
    }

    if (!removed) return { ok: false, message: `Piece not found in ${zone}` }
    checkpointIfStable()
    return { ok: true, message: 'Deleted piece from Bag' }
  }

  function devDuplicatePiece(zone: DevPieceZone, uid: string): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const source = findPieceInZone(check.run, zone, uid)
    if (!source) return { ok: false, message: `Piece not found in ${zone}` }
    const newUid = createUid(check.run, 'piece')
    const clone = clonePieceWithNewUid(source, newUid)
    clone.isVolatile = undefined
    clone.volatileTrait = undefined
    check.run.permanentBag.push(clone)
    if (check.run.phase === 'COMBAT' && check.run.combat) {
      check.run.combat.drawPile.push(JSON.parse(JSON.stringify(clone)) as PieceInstance)
    }
    checkpointIfStable()
    return { ok: true, message: `Duplicated piece to Bag${check.run.phase === 'COMBAT' ? ' & Draw Pile' : ''}` }
  }

  function devUpdateVolatile(uid: string, cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    if (!cfg.volatileTrait) {
      return { ok: false, message: 'Select a Volatile trait first' }
    }
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const tray = inCombat ? check.run.combat!.volatileTray : check.run.volatileTray
    const target = tray.find(p => p.uid === uid)
    if (!target) return { ok: false, message: 'Volatile piece not found in Tray' }
    applyPieceConfig(target, { ...cfg, isVolatile: true })
    if (inCombat) {
      check.run.volatileTray = [...tray]
    }
    checkpointIfStable()
    return { ok: true, message: `Updated Volatile (${cfg.volatileTrait})` }
  }

  function devDeleteVolatile(uid: string): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const tray = inCombat ? check.run.combat!.volatileTray : check.run.volatileTray
    const idx = tray.findIndex(p => p.uid === uid)
    if (idx < 0) return { ok: false, message: 'Volatile piece not found in Tray' }
    const [removed] = tray.splice(idx, 1)
    if (inCombat) {
      check.run.volatileTray = [...tray]
    }
    checkpointIfStable()
    return { ok: true, message: `Deleted Volatile (${removed?.volatileTrait ?? 'unknown'})` }
  }

  function devDuplicateVolatile(uid: string): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const tray = inCombat ? check.run.combat!.volatileTray : check.run.volatileTray
    const cap = trayCap.value
    if (tray.length >= cap) {
      return { ok: false, message: `Volatile Tray full (${tray.length}/${cap})` }
    }
    const source = tray.find(p => p.uid === uid)
    if (!source) return { ok: false, message: 'Volatile piece not found in Tray' }
    const clone = clonePieceWithNewUid(source, createUid(check.run, 'vpiece'))
    clone.isVolatile = true
    tray.push(clone)
    if (inCombat) {
      check.run.volatileTray = [...tray]
    }
    checkpointIfStable()
    return { ok: true, message: `Duplicated Volatile (${clone.volatileTrait ?? 'unknown'})` }
  }

  function clearTileCapUsage(combat: CombatState, item: OwnedItemState | null): void {
    if (!item) return
    delete combat.capUsage[`mint_${item.uid}`]
    delete combat.capUsage[`aegis_${item.uid}`]
    delete combat.capUsage[`fab_${item.uid}`]
    const tempoPrefix = `tempo_${item.uid}_`
    const capPrefix = `cap_tile_${item.uid}_`
    for (const key of Object.keys(combat.capUsage)) {
      if (key.startsWith(tempoPrefix) || key.startsWith(capPrefix)) {
        delete combat.capUsage[key]
      }
    }
  }

  function applyTileCapDormant(combat: CombatState, item: OwnedItemState, dormant: boolean): void {
    if (item.defId === 'mint_tile') {
      const key = `mint_${item.uid}`
      if (dormant) combat.capUsage[key] = 1
      else delete combat.capUsage[key]
      item.runtime.usedThisRound = dormant
    } else if (item.defId === 'aegis_tile') {
      const key = `aegis_${item.uid}`
      if (dormant) combat.capUsage[key] = 1
      else delete combat.capUsage[key]
    } else if (item.defId === 'fabricator_tile') {
      const key = `fab_${item.uid}`
      if (dormant) combat.capUsage[key] = 1
      else delete combat.capUsage[key]
    } else if (item.defId === 'tempo_tile') {
      const key = `tempo_${item.uid}_t${combat.turn}`
      if (dormant) combat.capUsage[key] = 1
      else delete combat.capUsage[key]
    } else if (item.defId === 'capacitor_tile') {
      const key = `cap_tile_${item.uid}_s${combat.scoringSessions}`
      if (dormant) combat.capUsage[key] = 1
      else delete combat.capUsage[key]
    } else if (item.defId === 'lightning_rod_tile') {
      item.runtime.used = dormant
    }
  }

  function devSetTile(cell: CellIndex, cfg: DevTileEditConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const def = getTileDef(cfg.defId)
    if (!def) return { ok: false, message: `Unknown tile: ${cfg.defId}` }

    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const combat = inCombat ? check.run.combat! : null
    const existing = combat ? combat.tiles[cell] : check.run.tiles[cell]
    const sameDef = existing?.defId === def.id
    const uid = sameDef && existing ? existing.uid : createUid(check.run, 'tile')

    if (combat && existing && !sameDef) {
      clearTileCapUsage(combat, existing)
    }

    const baseRuntime = cloneJsonRecord(cfg.runtime)
    const combatItem: OwnedItemState = {
      uid,
      defId: def.id,
      runtime: cloneJsonRecord(baseRuntime)
    }

    if (combat && cfg.capDormant !== undefined) {
      applyTileCapDormant(combat, combatItem, cfg.capDormant)
    } else if (!combat && cfg.capDormant !== undefined) {
      if (def.id === 'mint_tile') combatItem.runtime.usedThisRound = cfg.capDormant
      if (def.id === 'lightning_rod_tile') combatItem.runtime.used = cfg.capDormant
    }

    check.run.tiles[cell] = {
      uid,
      defId: def.id,
      runtime: cloneJsonRecord(combatItem.runtime)
    }
    if (combat) {
      combat.tiles[cell] = combatItem
    }

    checkpointIfStable()
    return {
      ok: true,
      message: `${sameDef ? 'Updated' : 'Placed'} ${def.name} on cell #${cell}`
    }
  }

  function devRemoveTile(cell: CellIndex): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const inCombat = check.run.phase === 'COMBAT' && Boolean(check.run.combat)
    const combat = inCombat ? check.run.combat! : null
    const existing = combat ? combat.tiles[cell] : check.run.tiles[cell]
    if (!existing && !check.run.tiles[cell]) {
      return { ok: false, message: `Cell #${cell} has no tile` }
    }
    if (combat) {
      clearTileCapUsage(combat, existing ?? null)
      clearTileCapUsage(combat, check.run.tiles[cell] ?? null)
      combat.tiles[cell] = null
    }
    check.run.tiles[cell] = null
    checkpointIfStable()
    return { ok: true, message: `Removed tile from cell #${cell}` }
  }

  function devClearAllTiles(): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.phase === 'COMBAT' ? check.run.combat : null
    let cleared = 0
    for (let i = 0; i < 9; i++) {
      const cell = i as CellIndex
      if (check.run.tiles[cell] || combat?.tiles[cell]) cleared++
      if (combat) {
        clearTileCapUsage(combat, combat.tiles[cell] ?? null)
        clearTileCapUsage(combat, check.run.tiles[cell] ?? null)
        combat.tiles[cell] = null
      }
      check.run.tiles[cell] = null
    }
    checkpointIfStable()
    return {
      ok: true,
      message: cleared > 0 ? `Cleared ${cleared} tile${cleared === 1 ? '' : 's'}` : 'All tiles were already empty'
    }
  }

  function devUpdateHandPiece(handIndex: number, cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const piece = combat.hand[handIndex]
    if (!piece) return { ok: false, message: `Hand slot ${handIndex + 1} is empty` }
    return devUpdatePiece('hand', piece.uid, cfg)
  }

  return {
    run,
    savedRun,
    hasSavedRun,
    selectedDifficultyTier,
    selectedSetId,
    selectSet,
    lastError,
    sceneTransition,
    pendingBossIntro,
    effectiveConfig,
    trayCap,
    wipePreview,
    canSwapBeacons,
    canSellBeacons,
    upcomingBoss,
    startNewRun,
    resumeSavedRun,
    getExportableRun,
    applyImportedRun,
    clearSavedRun,
    returnToTitle,
    startCombat,
    completeBossIntro,
    playPieceOnCell,
    activateTrick,
    discardAllHandAction,
    reorderCharms,
    reorderHand,
    reorderVolatiles,
    reorderTricks,
    checkpointIfStable,
    swapBeacons,
    mergeBeacons,
    proceedFromRoundClear,
    shopReroll,
    shopBuyOffer,
    shopOpenPack,
    shopPickPackOption,
    shopInstallPendingTile,
    shopInstallPendingBeacon,
    shopCancelPendingBeacon,
    shopSkipPack,
    shopRerollForge,
    shopUseForgeSlot,
    shopSell,
    sellBeaconAt,
    shopNextRound,
    continueEndless,
    devInsertExtraTurn,
    devRemoveExtraTurn,
    devInsertExtraBossTurn,
    devRemoveExtraBossTurn,
    devAdvancePlayerGauge,
    devRemovePlayerGauge,
    devSetPlayerBaseSpeed,
    devSetEnemyBaseSpeed,
    devSetBossMaxHp,
    devSetBossHp,
    devDealDamageToBoss,
    devDealDamageToPlayer,
    devSetCoins,
    devAddCoins,
    devSetPlayerHp,
    devSetAegis,
    devGrantAegis,
    devSetCharge,
    devSetPlayerStatus,
    devSetEnemyDebuff,
    devSetBossRule,
    devSkipToRoundClear,
    devSkipToShop,
    devSetForgeSlot,
    devResetForgeReroll,
    devClearBoard,
    devTriggerBoardWipe,
    devGrantCharm,
    devGrantTrick,
    devGrantBeacon,
    devAddPieceToBag,
    devAddVolatileToTray,
    devUpdateHandPiece,
    devUpdatePiece,
    devDeletePiece,
    devDuplicatePiece,
    devUpdateVolatile,
    devDeleteVolatile,
    devDuplicateVolatile,
    devSetTile,
    devRemoveTile,
    devClearAllTiles
  }
})
