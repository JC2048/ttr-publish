<script setup lang="ts">
import { computed, ref } from 'vue'
import { buildPieceTooltip } from '~/composables/usePieceTooltip'
import { getPieceGrowthBadges } from '~/composables/useGrowthBadges'
import { isPieceDisabled } from '~/engine/effects'
import { getPieceUpgrade } from '~/engine/factories'
import { useRunStore } from '~/stores/useRunStore'
import type { PieceInstance } from '~/engine/types'

const open = defineModel<boolean>('open', { default: false })
const runStore = useRunStore()
const sortMode = ref<'material' | 'engraving'>('material')

function sortPieces(list: PieceInstance[]): PieceInstance[] {
  // Always sort a shallow copy so drawPile order is never mutated.
  return [...list].sort((a, b) => {
    const aMat = a.material ? (getPieceUpgrade(a.material)?.name ?? a.material) : ''
    const bMat = b.material ? (getPieceUpgrade(b.material)?.name ?? b.material) : ''
    const aEng = a.engraving ? (getPieceUpgrade(a.engraving)?.name ?? a.engraving) : ''
    const bEng = b.engraving ? (getPieceUpgrade(b.engraving)?.name ?? b.engraving) : ''
    const aUpgraded = Boolean(aMat || aEng)
    const bUpgraded = Boolean(bMat || bEng)
    if (aUpgraded !== bUpgraded) return aUpgraded ? -1 : 1

    if (sortMode.value === 'material') {
      if (Boolean(aMat) !== Boolean(bMat)) return aMat ? -1 : 1
      const matCmp = aMat.localeCompare(bMat)
      if (matCmp !== 0) return matCmp
      const engCmp = aEng.localeCompare(bEng)
      if (engCmp !== 0) return engCmp
    } else {
      if (Boolean(aEng) !== Boolean(bEng)) return aEng ? -1 : 1
      const engCmp = aEng.localeCompare(bEng)
      if (engCmp !== 0) return engCmp
      const matCmp = aMat.localeCompare(bMat)
      if (matCmp !== 0) return matCmp
    }
    return a.uid.localeCompare(b.uid)
  })
}

const sections = computed(() => {
  const run = runStore.run
  if (!run) return []

  if (run.combat) {
    const c = run.combat
    const onHand = sortPieces(c.hand.filter((p): p is PieceInstance => p !== null))
    const inBag = sortPieces(c.drawPile)
    const onBoard = sortPieces(
      c.grid.filter((p): p is PieceInstance => p !== null && p.owner === 'player' && !p.isAnchor && !p.isVolatile)
    )
    const inDiscard = sortPieces(c.discardPile)
    return [
      { key: 'hand', title: 'On Hand', pieces: onHand },
      { key: 'bag', title: 'In Bag', pieces: inBag },
      { key: 'board', title: 'On Board', pieces: onBoard },
      { key: 'discard', title: 'In Discard', pieces: inDiscard }
    ]
  }

  if (run.shop) {
    const onHandPieces = run.shop.previewHand
    const onHandUids = new Set(onHandPieces.map(p => p.uid))
    const inBagPieces = run.permanentBag.filter(p => !onHandUids.has(p.uid))
    return [
      { key: 'hand', title: 'On Hand', pieces: sortPieces(onHandPieces) },
      { key: 'bag', title: 'In Bag', pieces: sortPieces(inBagPieces) },
      { key: 'board', title: 'On Board', pieces: [] },
      { key: 'discard', title: 'In Discard', pieces: [] }
    ]
  }

  return [
    { key: 'hand', title: 'On Hand', pieces: [] },
    { key: 'bag', title: 'In Bag', pieces: sortPieces(run.permanentBag) },
    { key: 'board', title: 'On Board', pieces: [] },
    { key: 'discard', title: 'In Discard', pieces: [] }
  ]
})

const totalCount = computed(() =>
  sections.value.reduce((sum, sec) => sum + sec.pieces.length, 0)
)
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Permanent Bag"
    :description="`${totalCount} pieces (floor: ${runStore.effectiveConfig.minBagFloor})`"
    :ui="{ content: 'max-w-lg', body: 'p-4' }"
  >
    <template #body>
      <div class="flex flex-col items-stretch justify-start gap-4 p-1">
        <!-- Sort Toggle -->
        <div class="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sort</span>
          <div class="flex items-center gap-1.5">
            <UButton
              size="xs"
              :color="sortMode === 'material' ? 'primary' : 'neutral'"
              :variant="sortMode === 'material' ? 'solid' : 'outline'"
              @click="sortMode = 'material'"
            >
              By Material
            </UButton>
            <UButton
              size="xs"
              :color="sortMode === 'engraving' ? 'primary' : 'neutral'"
              :variant="sortMode === 'engraving' ? 'solid' : 'outline'"
              @click="sortMode = 'engraving'"
            >
              By Engraving
            </UButton>
          </div>
        </div>

        <!-- 4 Distinct Sections -->
        <template v-for="(sec, sIdx) in sections" :key="sec.key">
          <hr v-if="sIdx > 0" class="w-full border-slate-800" />
          <div class="w-full">
            <div class="text-xs font-extrabold uppercase tracking-wider text-slate-300 mb-1">
              {{ sec.title }}: {{ sec.pieces.length }}
            </div>
            <div v-if="sec.pieces.length > 0" class="flex max-h-[18rem] flex-wrap gap-3.5 overflow-y-auto px-2.5 py-3">
              <CommonAppIcon
                v-for="piece in sec.pieces"
                :key="piece.uid"
                kind="piece"
                :visual="buildPieceTooltip(piece).visual"
                :name="buildPieceTooltip(piece).name"
                :category="buildPieceTooltip(piece).category"
                :description="buildPieceTooltip(piece).description"
                :sections="buildPieceTooltip(piece).sections"
                :live-value="buildPieceTooltip(piece).liveValue"
                :growth-badges="getPieceGrowthBadges(piece)"
                :disabled-piece="isPieceDisabled(piece)"
                size="md"
              />
            </div>
            <div v-else class="text-xs text-slate-600 italic">None</div>
          </div>
        </template>
      </div>
    </template>
  </USlideover>
</template>
