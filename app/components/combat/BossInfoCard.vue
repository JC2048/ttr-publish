<script setup lang="ts">
import { computed } from 'vue'
import type { BossRuleDef } from '~/engine/factories'

const props = withDefaults(defineProps<{
  bossDef: BossRuleDef
  variant?: 'popup' | 'docked' | 'banner'
  roundLabel?: string
  hpLabel?: string
  speedLabel?: string
}>(), {
  variant: 'popup'
})

const isMajor = computed(() => props.bossDef.bossClass === 'major')
const isPopup = computed(() => props.variant === 'popup')

const cardSurfaceClass = computed(() => {
  if (isMajor.value) {
    const glow = isPopup.value
      ? 'shadow-[0_0_38px_rgba(208,90,110,0.55),inset_0_0_24px_rgba(159,53,58,0.28)]'
      : 'shadow-[inset_0_0_18px_rgba(208,90,110,0.22)]'
    return `bg-gradient-to-br from-np-kachi/95 via-np-kuwazome/95 to-red-950/95 border-2 border-np-imayoh ${glow}`
  }
  const shadow = isPopup.value
    ? 'shadow-[0_0_28px_rgba(159,53,58,0.45)]'
    : 'shadow-md'
  return `bg-red-950 border-2 border-np-enji ${shadow}`
})

const emblemClass = computed(() => [
  props.bossDef.visual.bgClass,
  props.bossDef.visual.borderClass,
  isMajor.value
    ? isPopup.value
      ? 'shadow-[0_0_22px_rgba(208,90,110,0.5)] ring-2 ring-np-imayoh/40'
      : 'ring-2 ring-np-imayoh/40'
    : isPopup.value
      ? 'shadow-[0_0_16px_rgba(159,53,58,0.4)] ring-1 ring-np-enji/50'
      : 'ring-1 ring-np-enji/50'
])
</script>

<template>
  <!-- Popup variant: matches sketch (wide rounded card, circle left, name + ability right) -->
  <div
    v-if="variant === 'popup'"
    class="w-[540px] max-w-[82vw] rounded-[2rem] px-7 py-6 flex items-center gap-6 select-none"
    :class="cardSurfaceClass"
  >
    <div
      class="shrink-0 h-24 w-24 rounded-full border-2 flex items-center justify-center"
      :class="emblemClass"
    >
      <UIcon
        :name="bossDef.visual.icon"
        class="text-5xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
        :class="bossDef.visual.iconColorClass"
      />
    </div>

    <div class="min-w-0 flex-1 flex flex-col justify-center gap-2">
      <div class="flex items-center gap-2.5 flex-wrap">
        <h2
          class="text-2xl font-black tracking-wide leading-tight"
          :class="isMajor ? 'text-rose-300 drop-shadow-[0_0_10px_rgba(244,63,94,0.45)]' : 'text-red-400'"
        >
          {{ bossDef.name }}
        </h2>
        <span
          v-if="isMajor"
          class="shrink-0 rounded-full border border-np-imayoh/80 bg-np-enji/50 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-100 shadow-sm"
        >
          Major Boss
        </span>
      </div>
      <div class="text-[15px] leading-relaxed text-slate-100">
        <CommonSemanticText :text="bossDef.description" />
      </div>
    </div>
  </div>

  <!-- Banner variant: horizontal compact card for Shop next-encounter bar -->
  <div
    v-else-if="variant === 'banner'"
    class="rounded-2xl px-3 py-2 flex items-center gap-3 select-none"
    :class="cardSurfaceClass"
  >
    <div
      class="shrink-0 h-10 w-10 rounded-full border-2 flex items-center justify-center"
      :class="emblemClass"
    >
      <UIcon
        :name="bossDef.visual.icon"
        class="text-xl drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
        :class="bossDef.visual.iconColorClass"
      />
    </div>
    <div class="min-w-0 flex-1 flex flex-col justify-center">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 min-w-0">
          <span
            class="text-xs font-black uppercase tracking-wider truncate"
            :class="isMajor ? 'text-rose-300' : 'text-red-400'"
          >
            <template v-if="roundLabel">{{ roundLabel }} · </template>{{ bossDef.name }}
          </span>
          <span
            v-if="isMajor"
            class="shrink-0 rounded-full border border-np-imayoh/80 bg-np-enji/50 px-1.5 py-px text-[8px] font-black uppercase tracking-widest text-rose-100"
          >
            Major Boss
          </span>
        </div>
        <div
          v-if="hpLabel || speedLabel"
          class="flex items-center gap-2 shrink-0 tabular-nums"
        >
          <span
            v-if="speedLabel"
            class="text-[11px] font-bold text-amber-300"
          >
            {{ speedLabel }}
          </span>
          <span
            v-if="hpLabel"
            class="text-xs font-black text-sky-400"
          >
            {{ hpLabel }}
          </span>
        </div>
      </div>
      <div class="mt-0.5 text-[11px] leading-snug text-slate-100 line-clamp-2">
        <CommonSemanticText :text="bossDef.description" />
      </div>
    </div>
  </div>

  <!-- Docked variant: compact inside w-56 left description column -->
  <div
    v-else
    class="w-full rounded-2xl p-3 select-none"
    :class="cardSurfaceClass"
  >
    <div class="flex items-center gap-2.5">
      <div
        class="shrink-0 h-11 w-11 rounded-full border-2 flex items-center justify-center"
        :class="emblemClass"
      >
        <UIcon
          :name="bossDef.visual.icon"
          class="text-2xl drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
          :class="bossDef.visual.iconColorClass"
        />
      </div>
      <div class="min-w-0 flex-1 flex flex-col gap-0.5">
        <div
          class="text-sm font-black tracking-wide leading-tight"
          :class="isMajor ? 'text-rose-300' : 'text-red-400'"
        >
          {{ bossDef.name }}
        </div>
        <span
          v-if="isMajor"
          class="self-start rounded-full border border-np-imayoh/80 bg-np-enji/50 px-1.5 py-px text-[8px] font-black uppercase tracking-widest text-rose-100"
        >
          Major Boss
        </span>
      </div>
    </div>
    <div
      class="mt-2 pt-2 border-t text-xs leading-snug text-slate-100"
      :class="isMajor ? 'border-np-imayoh/35' : 'border-np-enji/40'"
    >
      <CommonSemanticText :text="bossDef.description" />
    </div>
  </div>
</template>
