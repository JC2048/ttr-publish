<script setup lang="ts">
import { animate } from 'animejs'
import { computed, ref } from 'vue'
import { buildPieceTooltip, buildTrickTooltip, type TooltipSection } from '~/composables/usePieceTooltip'
import { getBeaconDef, getCharmDef, getTileDef, getTrickDef } from '~/engine/factories'
import type { PackOption, VisualToken } from '~/engine/types'
import { useRunStore } from '~/stores/useRunStore'

const runStore = useRunStore()
const openPack = computed(() => runStore.run?.shop?.openPack ?? null)
const pickedOptionUid = ref<string | null>(null)

const fallbackVisual: VisualToken = {
  icon: 'i-material-symbols-auto-awesome',
  bgClass: 'bg-slate-800',
  borderClass: 'border-slate-400',
  iconColorClass: 'text-slate-200'
}

function optionMeta(opt: PackOption): {
  name: string
  category: string
  description: string
  sections?: TooltipSection[]
  visual: VisualToken
  iconKind: 'piece' | 'volatile' | 'tile' | 'beacon' | 'charm' | 'trick'
  plainRect?: boolean
} {
  if (opt.kind === 'tile') {
    const def = getTileDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def?.category ?? 'Tile',
      description: def?.description ?? '',
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'tile'
    }
  }
  if (opt.kind === 'beacon') {
    const def = getBeaconDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def?.category ?? 'Beacon',
      description: def?.description ?? '',
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'beacon'
    }
  }
  if (opt.kind === 'charm') {
    const def = getCharmDef(opt.defId)
    return {
      name: def?.name ?? opt.label,
      category: def?.category ?? 'Charm',
      description: def?.description ?? '',
      visual: def?.visual ?? fallbackVisual,
      iconKind: 'charm'
    }
  }
  if (opt.kind === 'trick') {
    const def = getTrickDef(opt.defId)
    if (def) {
      const tip = buildTrickTooltip(def)
      return {
        ...tip,
        iconKind: 'trick',
        plainRect: def.trickGroup === 'material_imbue'
      }
    }
    return {
      name: opt.label,
      category: 'Trick',
      description: '',
      visual: fallbackVisual,
      iconKind: 'trick'
    }
  }
  if (opt.piece) {
    const pm = buildPieceTooltip(opt.piece)
    return {
      ...pm,
      iconKind: opt.kind === 'volatile_piece' ? 'volatile' : 'piece'
    }
  }
  return {
    name: opt.label,
    category: 'Pack Option',
    description: '',
    visual: fallbackVisual,
    iconKind: 'piece'
  }
}

function onSelectOption(opt: PackOption) {
  if (pickedOptionUid.value) return
  pickedOptionUid.value = opt.uid
  const el = document.querySelector(`[data-pack-opt-uid="${opt.uid}"]`)
  if (el) {
    animate(el, {
      opacity: [0.35, 1],
      scale: [0.88, 1.18, 1],
      duration: 460,
      ease: 'outQuart'
    })
  }
  // +500ms hold after the pick/upgrade animation completes before closing modal (V4 1.C)
  setTimeout(() => {
    runStore.shopPickPackOption(opt.uid)
    pickedOptionUid.value = null
  }, 960)
}
</script>

<template>
  <div v-if="openPack" class="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm">
    <div class="min-w-[560px] max-w-[820px] rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl flex flex-col gap-5">
      <div class="flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-sky-400 capitalize">
            {{ openPack.packKind.replace(/_/g, ' ') }} Pack
          </div>
          <h2 class="text-xl font-black text-slate-50">
            Choose 1 Option
          </h2>
        </div>
        <UButton size="xs" color="neutral" variant="ghost" :disabled="Boolean(pickedOptionUid)" @click="runStore.shopSkipPack()">
          Skip Pack
        </UButton>
      </div>

      <!-- Option Selection -->
      <div class="flex justify-center flex-wrap gap-6 py-4">
        <div
          v-for="opt in openPack.options"
          :key="opt.uid"
          :data-pack-opt-uid="opt.uid"
          class="relative flex flex-col items-center gap-2 cursor-pointer transition-opacity"
          :class="pickedOptionUid && pickedOptionUid !== opt.uid ? 'opacity-30' : ''"
          @click="onSelectOption(opt)"
        >
          <CommonAppIcon
            :kind="optionMeta(opt).iconKind"
            :visual="optionMeta(opt).visual"
            :name="optionMeta(opt).name"
            :category="optionMeta(opt).category"
            :description="optionMeta(opt).description"
            :sections="optionMeta(opt).sections"
            :volatile="opt.kind === 'volatile_piece'"
            :plain-rect="optionMeta(opt).plainRect"
            :item-tag="opt.charmTag ?? opt.beaconTag"
            size="lg"
          />
          <span class="text-xs font-bold text-slate-200 text-center max-w-[120px]">{{ opt.label }}</span>
          <div
            v-if="pickedOptionUid === opt.uid"
            class="ttr-transform-flash pointer-events-none absolute -inset-2 rounded-2xl bg-gradient-to-tr from-sky-400/35 via-amber-200/50 to-white/40"
          />
        </div>
      </div>
    </div>
  </div>
</template>
