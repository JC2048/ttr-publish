import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import '~/data'
import {
  discardAllHand as engineDiscardAllHand,
  placePlayerPiece,
  reorderCharms as engineReorderCharms,
  resolveAiTurn,
  mergeBeacons as engineMergeBeacons,
  swapBeacons as engineSwapBeacons,
  useTrick as engineUseTrick
} from '~/engine/combatResolver'
import { getEffectiveConfig } from '~/engine/config'
import { calculateWipePreview, getVolatileTrayCap } from '~/engine/effects'
import {
  buyAndOpenPack,
  buyShopOffer,
  cancelPendingBeacon,
  generateShop,
  installPendingBeacon,
  installPendingTile,
  pickPackOption,
  rerollShop,
  sellBeacon as engineSellBeacon,
  sellOwnedItem,
  skipPack,
  useTrickInShop as engineUseTrickInShop
} from '~/engine/shopGenerator'
import {
  beginRoundCombat,
  completeRoundClear,
  createNewRun,
  exitShopToNextRound,
  getNextBossRoundFrom,
  isStableCheckpointPhase,
  startEndlessFromVictory
} from '~/engine/stateMachine'
import { getBeaconDef, getCharmDef } from '~/engine/factories'
import {
  LINE_ORDER,
  type CellIndex,
  type CombatState,
  type LineId,
  type PieceInstance,
  type RunState,
  type SetId,
  type TrickTargetPayload,
  type WipePreview
} from '~/engine/types'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { useMetaStore } from './useMetaStore'
import { usePlaybackStore } from './usePlaybackStore'

export const useRunStore = defineStore('run', () => {
  const savedRun = useLocalStorage<RunState | null>('current run', null, {
    serializer: {
      read: (raw: string): RunState | null => {
        try {
          const parsed = JSON.parse(raw) as RunState | null
          return parsed && typeof parsed === 'object' && parsed.version === 1 ? parsed : null
        } catch {
          return null
        }
      },
      write: (val: RunState | null): string => JSON.stringify(val)
    }
  })
  const run = ref<RunState | null>(null)
  const lastError = ref<string | null>(null)
  const selectedDifficultyTier = ref<number>(0)
  const selectedSetId = ref<SetId>('standard')
  const sceneTransition = ref<'none' | 'to_combat' | 'to_shop'>('none')

  const metaStore = useMetaStore()
  const playbackStore = usePlaybackStore()
  const interaction = useBoardInteraction()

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
    return run.value?.phase === 'SHOP' || run.value?.phase === 'ROUND_PREP'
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
    if (loaded.combat) {
      if (!loaded.combat.setId) loaded.combat.setId = loaded.setId
      const cfg = getEffectiveConfig(loaded.difficultyTier, loaded.setId)
      while (loaded.combat.hand.length < cfg.handSize) loaded.combat.hand.push(null)
      if (typeof loaded.combat.difficultyTier !== 'number') loaded.combat.difficultyTier = loaded.difficultyTier
      if (typeof loaded.combat.chronophageStacks !== 'number') loaded.combat.chronophageStacks = 0
      if (typeof loaded.combat.enemyChillStacks !== 'number') loaded.combat.enemyChillStacks = 0
      if (typeof loaded.combat.discardsRemaining !== 'number') loaded.combat.discardsRemaining = cfg.baseDiscardsPerRound
      if (loaded.combat.solarDialLineId === undefined) loaded.combat.solarDialLineId = null
      if (typeof loaded.combat.solarDialTurns !== 'number') loaded.combat.solarDialTurns = 0
    }
    if (loaded.shop) {
      if (loaded.shop.pendingBeaconDefId === undefined) loaded.shop.pendingBeaconDefId = null
      if (loaded.shop.pendingBeaconTag === undefined) loaded.shop.pendingBeaconTag = null
      if (!Array.isArray(loaded.shop.previewHand)) {
        loaded.shop.previewHand = loaded.permanentBag.slice(0, getEffectiveConfig(loaded.difficultyTier, loaded.setId).handSize)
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
    playbackStore.clearCombatFeed()
    if (run.value.combat) {
      playbackStore.rollEnemyHpTo(run.value.combat.enemyHp, true)
    }
    interaction.clearSelection()
    interaction.cancelTrick()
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
    playbackStore.clearCombatFeed()
    interaction.clearSelection()
    interaction.cancelTrick()
    setError(null)
  }

  async function startCombat() {
    if (!run.value) return
    const res = beginRoundCombat(run.value)
    if (!res.ok) {
      setError(res.error ?? 'Could not start combat')
      return
    }
    // Discover Boss encounter in Compendium
    if (run.value.combat?.bossRule) {
      metaStore.discoverItem('bosses', run.value.combat.bossRule)
    }
    await playbackStore.enqueue(res.events)
    if (run.value.combat?.subPhase === 'AI_THINKING') {
      await runAiStep()
    }
    checkpointIfStable()
  }

  function snapshotCombatForPlayback(combat: CombatState | null | undefined) {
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

    const snap = snapshotCombatForPlayback(run.value.combat)
    const pieceRef = sel.source === 'hand'
      ? run.value.combat.hand.find(p => p?.uid === sel.uid)
      : run.value.combat.volatileTray.find(p => p.uid === sel.uid)
    const res = placePlayerPiece(run.value, sel.source, sel.uid, targetCell)
    if (!res.ok) {
      setError(res.error ?? 'Invalid placement')
      return
    }
    if (pieceRef) metaStore.discoverPieceUpgrades(pieceRef)
    metaStore.recordRunProgress(run.value)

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
    if (run.value.phase === 'SHOP') {
      const trickRef = run.value.tricks.find(t => t.uid === trickUid)
      const res = engineUseTrickInShop(run.value, trickUid, target)
      if (!res.ok) {
        setError(res.error ?? 'Trick failed')
        return
      }
      if (trickRef) {
        metaStore.discoverItem('tricks', trickRef.defId)
        metaStore.incrementItemUsage('tricks', trickRef.defId)
      }
      interaction.cancelTrick()
      interaction.clearSelection()
      if (typeof target?.cell === 'number') {
        playbackStore.triggerTileTransform(target.cell)
      }
      if (target?.pieceUid) {
        playbackStore.triggerHandPieceTransform(target.pieceUid)
      }
      checkpointIfStable()
      return
    }
    if (!run.value.combat) return
    if (playbackStore.isPlaying) {
      if (!playbackStore.allowEarlyInput) return
      playbackStore.skipCurrentPlayback()
    }
    const trickRef = run.value.combat.tricks.find(t => t.uid === trickUid)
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
    interaction.cancelTrick()
    if (target?.pieceUid && res.events.some(e => e.type === 'TRICK_USED' && e.defId.startsWith('imbue_'))) {
      playbackStore.triggerHandPieceTransform(target.pieceUid)
    }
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
    await playbackStore.enqueue(res.events)
    checkpointIfStable()
  }

  function reorderCharms(fromIndex: number, toIndex: number) {
    if (!run.value) return
    const res = engineReorderCharms(run.value, fromIndex, toIndex)
    if (!res.ok) setError(res.error ?? 'Cannot reorder charms')
    else checkpointIfStable()
  }

  function reorderHand(fromIndex: number, toIndex: number) {
    if (!run.value) return
    const list = run.value.combat ? run.value.combat.hand : run.value.shop?.previewHand
    if (!list) return
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return
    const tmp = list[fromIndex]
    list[fromIndex] = list[toIndex]!
    list[toIndex] = tmp!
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
    checkpointIfStable()
    setTimeout(() => { sceneTransition.value = 'none' }, 420)
  }

  function shopReroll() {
    if (!run.value) return
    const res = rerollShop(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot reroll')
    else checkpointIfStable()
  }

  function shopBuyOffer(offerUid: string, targetBeaconLine?: LineId) {
    if (!run.value?.shop) return
    const offer = run.value.shop.itemOffers.find(o => o.uid === offerUid)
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
    checkpointIfStable()
  }

  function shopOpenPack(packUid: string) {
    if (!run.value) return
    const res = buyAndOpenPack(run.value, packUid)
    if (!res.ok) setError(res.error ?? 'Cannot open pack')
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
      checkpointIfStable()
    }
  }

  function shopCancelPendingBeacon() {
    if (!run.value?.shop?.pendingBeaconDefId) return
    const res = cancelPendingBeacon(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot cancel beacon purchase')
    else checkpointIfStable()
  }

  function shopSkipPack() {
    if (!run.value) return
    const res = skipPack(run.value)
    if (!res.ok) setError(res.error ?? 'Cannot skip pack')
    else checkpointIfStable()
  }

  async function shopSell(kind: 'charm' | 'beacon' | 'trick' | 'volatile', uid: string) {
    if (!run.value) return
    const res = sellOwnedItem(run.value, kind, uid)
    if (!res.ok) {
      setError(res.error ?? 'Cannot sell item')
      return
    }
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
    if (run.value.phase === 'COMBAT' && res.events.length > 0) {
      await playbackStore.enqueue(res.events)
    }
    checkpointIfStable()
  }

  async function shopNextRound() {
    if (!run.value) return
    sceneTransition.value = 'to_combat'
    await new Promise(resolve => setTimeout(resolve, 340))
    const res = exitShopToNextRound(run.value)
    if (!res.ok) {
      sceneTransition.value = 'none'
      setError(res.error ?? 'Finish shop actions first')
      return
    }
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

  return {
    run,
    savedRun,
    hasSavedRun,
    selectedDifficultyTier,
    selectedSetId,
    selectSet,
    lastError,
    sceneTransition,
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
    playPieceOnCell,
    activateTrick,
    discardAllHandAction,
    reorderCharms,
    reorderHand,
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
    shopSell,
    sellBeaconAt,
    shopNextRound,
    continueEndless
  }
})
