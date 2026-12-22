<script setup lang="ts">
import { animate } from 'animejs'
import { computed, onMounted, ref, watch } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'
import { buildTrickTooltip, type TooltipSection } from '~/composables/usePieceTooltip'
import { useTooltipFormatter } from '~/composables/useTooltipFormatter'
import { getEnemyMaxHpForRun, getRoundSpec } from '~/engine/combatResolver'
import { formatHp } from '~/engine/config'
import { getBeaconDef, getBossRuleDef, getCharmDef, getTileDef, getTrickDef } from '~/engine/factories'
import { getShopRerollCost } from '~/engine/shopGenerator'
import { LINE_ORDER, type LineId, type PackKind, type ShopItemOffer, type VisualToken } from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

const emit = defineEmits<{
  openBag: []
  openRunInfo: []
}>()

const runStore = useRunStore()
const interaction = useBoardInteraction()
const { parseSemanticTooltip } = useTooltipFormatter()
const pendingBeaconOfferUid = ref<string | null>(null)

const shopCenterRef = ref<HTMLElement | null>(null)
const coinsBoxRef = ref<HTMLElement | null>(null)
const boardBoxRef = ref<HTMLElement | null>(null)

const shop = computed(() => runStore.run?.shop ?? null)
const rerollCost = computed(() => runStore.run ? getShopRerollCost(runStore.run) : 2)

// Only show unsold items so remaining items re-center cleanly in each category
const charmAndBeaconOffers = computed(() =>
  shop.value?.itemOffers.filter(o => (o.kind === 'charm' || o.kind === 'beacon') && !o.sold) ?? []
)
const activePackOffers = computed(() =>
  shop.value?.packOffers.filter(p => !p.sold) ?? []
)
const trickOffers = computed(() =>
  shop.value?.itemOffers.filter(o => o.kind === 'trick' && !o.sold) ?? []
)

const pendingTileDef = computed(() => getTileDef(shop.value?.pendingTileDefId ?? undefined))
const pendingBeaconDef = computed(() => getBeaconDef(shop.value?.pendingBeaconDefId ?? undefined))

// Next stage info (displayed in small container beside Next Stage button)
const nextStageInfo = computed(() => {
  const r = runStore.run
  if (!r) return null
  const nextRound = r.round + 1
  const spec = getRoundSpec(nextRound, runStore.effectiveConfig)
  const hp = formatHp(getEnemyMaxHpForRun(nextRound, r.difficultyTier))
  const bossRuleId = r.bossSchedule[nextRound] ?? null
  const bossDef = getBossRuleDef(bossRuleId)
  return {
    round: nextRound,
    isBoss: spec.isBoss,
    name: bossDef ? bossDef.name : spec.label,
    hp,
    skill: bossDef ? bossDef.description : `Standard battle · AI Depth ${spec.aiDepth}`
  }
})

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-help',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-500',
  iconColorClass: 'text-slate-300'
}

function getOfferMeta(offer: ShopItemOffer): {
  name: string
  category: string
  description: string
  sections?: TooltipSection[]
  visual: VisualToken
  isMaterialImbue: boolean
} {
  if (offer.kind === 'charm') {
    const def = getCharmDef(offer.defId)
    return { name: def?.name ?? offer.defId, category: def?.category ?? 'Charm', description: def?.description ?? '', visual: def?.visual ?? fallbackVisual, isMaterialImbue: false }
  }
  if (offer.kind === 'beacon') {
    const def = getBeaconDef(offer.defId)
    return { name: def?.name ?? offer.defId, category: def?.category ?? 'Beacon', description: def?.description ?? '', visual: def?.visual ?? fallbackVisual, isMaterialImbue: false }
  }
  const def = getTrickDef(offer.defId)
  if (!def) {
    return { name: offer.defId, category: 'Trick', description: '', visual: fallbackVisual, isMaterialImbue: false }
  }
  const tip = buildTrickTooltip(def)
  return {
    ...tip,
    isMaterialImbue: def.trickGroup === 'material_imbue'
  }
}

function packVisual(kind: PackKind): { name: string; desc: string; visual: VisualToken } {
  switch (kind) {
    case 'piece':
      return {
        name: 'Piece Pack',
        desc: 'Roll {count:3} random upgraded Permanent Pieces; pick {count:1} to add to your Bag.',
        visual: { icon: 'i-material-symbols-add-circle', bgClass: 'bg-np-chitose/85', borderClass: 'border-np-wakatake', iconColorClass: 'text-np-byakuroku' }
      }
    case 'volatile':
      return {
        name: 'Volatile Pack',
        desc: 'Roll {count:3} Volatiles; pick {count:1} to add to your Tray.',
        visual: { icon: 'i-material-symbols-local-fire-department', bgClass: 'bg-np-kyara/85', borderClass: 'border-np-usugaki border-dashed', iconColorClass: 'text-np-usugaki' }
      }
    case 'tile':
      return {
        name: 'Tile Pack',
        desc: 'Roll {count:3} different Tiles; pick {count:1} to install on the board.',
        visual: { icon: 'i-material-symbols-grid-on', bgClass: 'bg-np-onando/85', borderClass: 'border-np-rokusyoh', iconColorClass: 'text-np-byakuroku' }
      }
    case 'beacon':
      return {
        name: 'Beacon Pack',
        desc: 'Roll {count:3} different Beacons; pick {count:1} to install on the perimeter.',
        visual: { icon: 'i-material-symbols-wb-sunny', bgClass: 'bg-np-noshime/85', borderClass: 'border-np-sora', iconColorClass: 'text-np-sora' }
      }
    case 'charm':
      return {
        name: 'Charm Pack',
        desc: 'Roll {count:3} different unowned Charms; pick {count:1} to keep.',
        visual: { icon: 'i-material-symbols-auto-awesome', bgClass: 'bg-np-tetsukon/90', borderClass: 'border-np-fuji', iconColorClass: 'text-np-nadeshiko' }
      }
  }
}

function onBuyOffer(offer: ShopItemOffer) {
  if (offer.sold) return
  runStore.shopBuyOffer(offer.uid)
}

function onOfferDragStart(offer: ShopItemOffer) {
  if (offer.kind !== 'beacon' || offer.sold || (runStore.run?.coins ?? 0) < offer.price) return
  interaction.draggingShopBeaconOfferUid.value = offer.uid
}

function onOfferDragEnd() {
  interaction.draggingShopBeaconOfferUid.value = null
}

function installBeaconOnSlot(lineId: LineId) {
  if (shop.value?.pendingBeaconDefId) {
    runStore.shopInstallPendingBeacon(lineId)
    return
  }
  if (!pendingBeaconOfferUid.value) return
  runStore.shopBuyOffer(pendingBeaconOfferUid.value, lineId)
  pendingBeaconOfferUid.value = null
}

function onOfferEnter(offer: ShopItemOffer) {
  if (offer.kind === 'beacon') interaction.setShopHoveredKind('beacon')
}

function onPackEnter(packKind: PackKind) {
  if (packKind === 'tile') interaction.setShopHoveredKind('tile')
  if (packKind === 'beacon') interaction.setShopHoveredKind('beacon')
}

// Shop -> Battle exit transition choreography
watch(() => runStore.sceneTransition, (mode) => {
  if (mode !== 'to_combat') return
  if (shopCenterRef.value) {
    animate(shopCenterRef.value, { opacity: [1, 0], scale: [1, 0.96], duration: 300, ease: 'inCubic' })
  }
  if (coinsBoxRef.value) {
    animate(coinsBoxRef.value, { y: [0, -82], scale: [1, 0.72], duration: 320, ease: 'inOutCubic' })
  }
  if (boardBoxRef.value) {
    animate(boardBoxRef.value, { x: [0, -340], scale: [1, 1.24], duration: 320, ease: 'inOutCubic' })
  }
})

// Reverse Battle -> Shop entry transition choreography
onMounted(() => {
  if (runStore.sceneTransition === 'to_shop') {
    if (shopCenterRef.value) {
      animate(shopCenterRef.value, { opacity: [0, 1], scale: [0.96, 1], duration: 340, ease: 'outCubic' })
    }
    if (coinsBoxRef.value) {
      animate(coinsBoxRef.value, { y: [-82, 0], scale: [0.72, 1], duration: 360, ease: 'outCubic' })
    }
    if (boardBoxRef.value) {
      animate(boardBoxRef.value, { x: [-340, 0], scale: [1.24, 1], duration: 360, ease: 'outCubic' })
    }
  }
})
</script>

<template>
  <div class="flex flex-col h-full w-full overflow-hidden">
    <!-- Top Center: Reorderable Charms -->
    <div class="shrink-0 pt-1">
      <CombatCharmAndTrickBar :show-sell="true" />
    </div>

    <!-- Pending Tile or Beacon Slot Picker Banner -->
    <div
      v-if="pendingTileDef"
      class="shrink-0 bg-amber-950/70 border-y border-amber-400/50 px-4 py-1.5 text-xs text-amber-200 flex items-center justify-center gap-2"
    >
      <UIcon name="i-material-symbols-touch-app" class="text-base text-amber-400" />
      <span>Click any cell on the Board to install <strong>{{ pendingTileDef.name }}</strong> (overwrites existing Tile).</span>
    </div>
    <div
      v-else-if="pendingBeaconDef || pendingBeaconOfferUid"
      class="shrink-0 bg-indigo-950/70 border-y border-indigo-400/50 px-4 py-1.5 text-xs text-indigo-200 flex items-center justify-center gap-2"
    >
      <UIcon name="i-material-symbols-touch-app" class="text-base text-indigo-300" />
      <span>Click an empty Beacon slot on the board to install{{ pendingBeaconDef ? ` ${pendingBeaconDef.name}` : '' }}:</span>
      <UButton
        v-for="lineId in LINE_ORDER.filter(l => !runStore.run?.beacons[l])"
        :key="lineId"
        size="xs"
        color="neutral"
        variant="outline"
        @click="installBeaconOnSlot(lineId)"
      >
        {{ lineId }}
      </UButton>
      <UButton v-if="!pendingBeaconDef" size="xs" color="error" variant="ghost" @click="pendingBeaconOfferUid = null">Cancel</UButton>
    </div>

    <!-- Main 3-Column Shop Stage -->
    <main class="flex-1 min-h-0 flex items-center justify-center gap-5 px-5 py-2 overflow-hidden">
      <!-- Left Flank (Consistent with Battle): Run Info + Empty-when-idle Hover Info -->
      <aside class="w-56 shrink-0 flex flex-col gap-2.5 self-start pt-2">
        <UButton
          size="sm"
          color="neutral"
          variant="soft"
          block
          icon="i-material-symbols-info"
          @click="emit('openRunInfo')"
        >
          Run Info
        </UButton>

        <CommonHoverInspectorCard />
      </aside>

      <!-- Center: Coins & Reroll (Top) -> Shelves -> Boss Info & Next Stage (Bottom) -->
      <div class="flex-1 min-w-0 flex flex-col gap-2.5 max-w-lg items-center">
        <!-- Top of Shop: Player HP, Coins & Reroll -->
        <div class="w-full flex items-center justify-center gap-3">
          <div class="rounded-xl border border-emerald-500/50 bg-emerald-950/25 px-3.5 py-1.5 flex items-center gap-2 shadow">
            <UIcon name="i-material-symbols-favorite" class="text-sm text-emerald-400" />
            <span class="text-base font-black text-emerald-300 tabular-nums">
              {{ runStore.run?.playerHp ?? 0 }} / {{ runStore.run?.playerMaxHp ?? 10 }}
            </span>
          </div>

          <div
            ref="coinsBoxRef"
            class="rounded-xl border border-amber-300/80 bg-np-yamabuki px-4 py-1.5 flex items-center gap-3 shadow"
          >
            <span class="text-[11px] font-bold uppercase text-amber-950/80">Coins</span>
            <span class="text-lg font-black text-amber-950 tabular-nums">${{ runStore.run?.coins ?? 0 }}</span>
          </div>

          <UButton
            size="md"
            color="warning"
            variant="soft"
            icon="i-material-symbols-refresh"
            class="font-bold cursor-pointer"
            :disabled="(runStore.run?.coins ?? 0) < rerollCost"
            @click="runStore.shopReroll()"
          >
            Reroll (${{ rerollCost }})
          </UButton>
        </div>

        <!-- Fading Shop Shelves & Next Stage Row -->
        <div ref="shopCenterRef" class="w-full flex flex-col gap-2.5 items-center">
          <!-- Charms & Beacons Shelf (remaining items re-center) -->
          <div class="w-full rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5">
            <div class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
              Charms & Beacons
            </div>
            <div class="flex flex-wrap justify-center gap-5 pb-2 min-h-[76px] items-center">
              <div
                v-for="offer in charmAndBeaconOffers"
                :key="offer.uid"
                @pointerenter="onOfferEnter(offer)"
                @pointerleave="interaction.setShopHoveredKind(null)"
                @dragstart="onOfferDragStart(offer)"
                @dragend="onOfferDragEnd"
                @click="onBuyOffer(offer)"
              >
                <CommonAppIcon
                  :kind="offer.kind === 'beacon' ? 'beacon' : 'charm'"
                  :visual="getOfferMeta(offer).visual"
                  :name="getOfferMeta(offer).name"
                  :category="getOfferMeta(offer).category"
                  :description="getOfferMeta(offer).description"
                  :item-tag="offer.charmTag ?? offer.beaconTag"
                  :price="offer.price"
                  :draggable="offer.kind === 'beacon' && (runStore.run?.coins ?? 0) >= offer.price"
                  :disabled="(runStore.run?.coins ?? 0) < offer.price"
                  size="lg"
                />
              </div>
            </div>
          </div>

          <!-- Packs & Kits (3) + Tricks (2) -->
          <div class="w-full flex items-stretch gap-3">
            <div class="flex-[3] rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5">
              <div class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
                Packs & Kits
              </div>
              <div class="flex items-center justify-center gap-4 pb-2 min-h-[76px]">
                <div
                  v-for="pack in activePackOffers"
                  :key="pack.uid"
                  @pointerenter="onPackEnter(pack.packKind)"
                  @pointerleave="interaction.setShopHoveredKind(null)"
                  @click="runStore.shopOpenPack(pack.uid)"
                >
                  <CommonAppIcon
                    kind="pack"
                    :visual="packVisual(pack.packKind).visual"
                    :name="packVisual(pack.packKind).name"
                    category="Booster Pack"
                    :description="packVisual(pack.packKind).desc"
                    :price="pack.price"
                    :disabled="(runStore.run?.coins ?? 0) < pack.price"
                    size="lg"
                  />
                </div>
              </div>
            </div>

            <div class="flex-[2] rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5">
              <div class="text-center text-xs font-bold uppercase tracking-wider text-slate-300 mb-2.5">
                Tricks
              </div>
              <div class="flex items-center justify-center gap-4 pb-2 min-h-[76px]">
                <div
                  v-for="offer in trickOffers"
                  :key="offer.uid"
                  class="flex items-center justify-center"
                  @click="onBuyOffer(offer)"
                >
                  <CommonAppIcon
                    kind="trick"
                    :visual="getOfferMeta(offer).visual"
                    :name="getOfferMeta(offer).name"
                    :category="getOfferMeta(offer).category"
                    :description="getOfferMeta(offer).description"
                    :sections="getOfferMeta(offer).sections"
                    :price="offer.price"
                    :disabled="(runStore.run?.coins ?? 0) < offer.price"
                    :plain-rect="getOfferMeta(offer).isMaterialImbue"
                    size="lg"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Below Shop: Left = Boss / Next Stage Info · Right = Bigger Next Stage Button -->
          <div class="w-full flex items-stretch gap-3">
            <div
              v-if="nextStageInfo"
              class="flex-1 rounded-xl border px-3.5 py-2 flex flex-col justify-center"
              :class="nextStageInfo.isBoss
                ? 'border-red-500/50 bg-red-950/25'
                : 'border-slate-800 bg-slate-900/70'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-black uppercase tracking-wider truncate" :class="nextStageInfo.isBoss ? 'text-red-300' : 'text-slate-200'">
                  R{{ nextStageInfo.round }} · {{ nextStageInfo.name }}
                </span>
                <span class="text-xs font-black text-sky-400 tabular-nums shrink-0">
                  {{ nextStageInfo.hp }} HP
                </span>
              </div>
              <div class="mt-0.5 text-[11px] text-slate-400 leading-snug line-clamp-2">
                <CommonSemanticText :text="nextStageInfo.skill" />
              </div>
            </div>

            <UButton
              size="xl"
              color="primary"
              trailing-icon="i-material-symbols-arrow-forward"
              class="shrink-0 px-6 font-black text-base shadow-lg shadow-sky-500/20"
              :disabled="Boolean(shop?.pendingTileDefId || shop?.pendingBeaconDefId)"
              @click="runStore.shopNextRound()"
            >
              Next Stage
            </UButton>
          </div>

          <div v-if="runStore.lastError" class="text-xs font-semibold text-rose-400">
            {{ runStore.lastError }}
          </div>
        </div>
      </div>

      <!-- Right Flank: Live Board (glides to center on Next Stage) -->
      <div ref="boardBoxRef" class="shrink-0 flex flex-col items-center rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Board · Drag Beacons to Swap
        </div>
        <BoardGameBoard
          mode="shop"
          :compact="true"
          :tile-install-mode="Boolean(shop?.pendingTileDefId)"
        />
      </div>
    </main>

    <!-- Persistent Bottom Dock: Volatile (Left) · Random Preview Hand + Bag (Center) · Tricks (Right) -->
    <CombatHandAndTray mode="shop" @open-bag="emit('openBag')" />
  </div>
</template>
