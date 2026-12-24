import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import '~/data'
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
import { getBeaconDef, getCharmDef, getTrickDef } from '~/engine/factories'
import {
  LINE_ORDER,
  type BeaconTag,
  type CellIndex,
  type CharmTag,
  type CombatState,
  type EngravingId,
  type GameEvent,
  type LineId,
  type MaterialId,
  type OwnedItemState,
  type PieceInstance,
  type RunState,
  type SetId,
  type TrickTargetPayload,
  type VolatileId,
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
  }

  function requireDevRun(): { ok: true; run: RunState } | { ok: false; message: string } {
    if (!metaStore.devModeEnabled) return { ok: false, message: 'Dev mode is disabled' }
    if (!run.value) return { ok: false, message: 'No active run' }
    return { ok: true, run: run.value }
  }

  function devInsertExtraTurn(count = 1): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const n = Math.max(1, Math.floor(count))
    combat.queuedPlayerTurns += n
    return { ok: true, message: `Queued +${n} extra turn${n > 1 ? 's' : ''} (total: ${combat.queuedPlayerTurns})` }
  }

  function devSetPlayerBaseSpeed(speed: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(10, Math.round(speed))
    combat.playerBaseSpeed = val
    return { ok: true, message: `Player base speed set to ${val}` }
  }

  function devSetEnemyBaseSpeed(speed: number): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const val = Math.max(1, Math.round(speed))
    combat.enemyBaseSpeed = val
    return { ok: true, message: `Boss base speed set to ${val}` }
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
    target.isAnchor = cfg.isAnchor ? true : undefined
    target.isVanishing = cfg.isVanishing ? true : undefined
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

  function devUpdateHandPiece(handIndex: number, cfg: DevPieceConfig): DevActionResult {
    const check = requireDevRun()
    if (!check.ok) return check
    const combat = check.run.combat
    if (check.run.phase !== 'COMBAT' || !combat) return { ok: false, message: 'Must be in combat' }
    const piece = combat.hand[handIndex]
    if (!piece) return { ok: false, message: `Hand slot ${handIndex + 1} is empty` }
    applyPieceConfig(piece, { ...cfg, isVolatile: false })
    const bagPiece = check.run.permanentBag.find(p => p.uid === piece.uid)
    if (bagPiece) {
      applyPieceConfig(bagPiece, { ...cfg, isVolatile: false })
    }
    return { ok: true, message: `Updated Hand Slot #${handIndex + 1}` }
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
    shopSell,
    sellBeaconAt,
    shopNextRound,
    continueEndless,
    devInsertExtraTurn,
    devSetPlayerBaseSpeed,
    devSetEnemyBaseSpeed,
    devDealDamageToBoss,
    devDealDamageToPlayer,
    devSetCoins,
    devAddCoins,
    devSetPlayerHp,
    devSetAegis,
    devSetCharge,
    devSkipToRoundClear,
    devSkipToShop,
    devClearBoard,
    devTriggerBoardWipe,
    devGrantCharm,
    devGrantTrick,
    devGrantBeacon,
    devAddPieceToBag,
    devAddVolatileToTray,
    devUpdateHandPiece
  }
})
