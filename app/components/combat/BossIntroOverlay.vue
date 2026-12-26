<script setup lang="ts">
import { animate } from 'animejs'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useSoundEffects } from '~/composables/useSoundEffects'
import type { BossRuleDef } from '~/engine/factories'

const props = defineProps<{
  bossDef: BossRuleDef
  getDockTargetRect: () => DOMRect | null
}>()

const emit = defineEmits<{
  dockReveal: []
  complete: []
}>()

type IntroPhase = 'entering' | 'waiting' | 'fading_button' | 'docking'

const phase = ref<IntroPhase>('entering')
const backdropRef = ref<HTMLElement | null>(null)
const cardWrapRef = ref<HTMLElement | null>(null)
const startBtnWrapRef = ref<HTMLElement | null>(null)
const sfx = useSoundEffects()

let crossfadeTimer: ReturnType<typeof setTimeout> | null = null
let isUnmounted = false

function onKeyDown(ev: KeyboardEvent) {
  if (phase.value !== 'waiting') return
  if (ev.key === ' ' || ev.key === 'Enter') {
    ev.preventDefault()
    ev.stopPropagation()
    void confirmStart()
  }
}

async function confirmStart() {
  if (phase.value !== 'waiting') return
  phase.value = 'fading_button'

  // Step 1: fade out the Start button
  if (startBtnWrapRef.value) {
    await animate(startBtnWrapRef.value, {
      opacity: [1, 0],
      duration: 220,
      ease: 'outQuad'
    })
  }
  if (isUnmounted) return

  // Step 2: shrink & move box to vertical center of left description section while removing dim
  phase.value = 'docking'
  await nextTick()
  const cardEl = cardWrapRef.value
  const backdropEl = backdropRef.value
  const toRect = props.getDockTargetRect()

  if (!cardEl || !toRect) {
    emit('dockReveal')
    if (backdropEl) {
      await animate(backdropEl, { opacity: [1, 0], duration: 280, ease: 'outQuad' })
    }
    if (!isUnmounted) emit('complete')
    return
  }

  const fromRect = cardEl.getBoundingClientRect()
  const fromCx = fromRect.left + fromRect.width / 2
  const fromCy = fromRect.top + fromRect.height / 2
  const toCx = toRect.left + toRect.width / 2
  const toCy = toRect.top + toRect.height / 2
  const dx = toCx - fromCx
  const dy = toCy - fromCy
  const targetScale = Math.max(0.28, Math.min(1, toRect.width / fromRect.width))

  const dockDuration = 560
  const dimAnim = backdropEl
    ? animate(backdropEl, { opacity: [1, 0], duration: dockDuration, ease: 'outCubic' })
    : Promise.resolve()

  const moveAnim = animate(cardEl, {
    x: [0, dx],
    y: [0, dy],
    scale: [1, targetScale],
    duration: dockDuration,
    ease: 'inOutCubic'
  })

  // Crossfade popup card into the compact docked card during the final 200ms
  crossfadeTimer = setTimeout(() => {
    if (isUnmounted) return
    emit('dockReveal')
    sfx.playBossDock()
    if (cardWrapRef.value) {
      animate(cardWrapRef.value, {
        opacity: [1, 0],
        duration: 200,
        ease: 'outQuad'
      })
    }
  }, dockDuration - 200)

  await Promise.all([dimAnim, moveAnim])
  if (!isUnmounted) {
    emit('complete')
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown, true)
  await nextTick()
  if (isUnmounted) return

  sfx.playBossIntro(props.bossDef.bossClass === 'major')

  const anims: Promise<unknown>[] = []
  if (backdropRef.value) {
    anims.push(animate(backdropRef.value, {
      opacity: [0, 1],
      duration: 260,
      ease: 'outQuad'
    }))
  }
  if (cardWrapRef.value) {
    anims.push(animate(cardWrapRef.value, {
      opacity: [0, 1],
      scale: [0.88, 1],
      duration: 360,
      ease: 'outBack(1.3)'
    }))
  }
  if (startBtnWrapRef.value) {
    anims.push(animate(startBtnWrapRef.value, {
      opacity: [0, 1],
      y: [10, 0],
      duration: 320,
      delay: 120,
      ease: 'outCubic'
    }))
  }
  await Promise.all(anims)
  if (!isUnmounted) {
    phase.value = 'waiting'
  }
})

onBeforeUnmount(() => {
  isUnmounted = true
  window.removeEventListener('keydown', onKeyDown, true)
  if (crossfadeTimer) {
    clearTimeout(crossfadeTimer)
    crossfadeTimer = null
  }
})
</script>

<template>
  <!-- Full 16:9 interaction blocker overlay -->
  <div
    class="absolute inset-0 z-[60] flex flex-col items-center justify-center"
    role="dialog"
    aria-modal="true"
    :aria-label="`${bossDef.name} boss encounter`"
  >
    <!-- Gradual screen dim -->
    <div
      ref="backdropRef"
      class="absolute inset-0 bg-slate-950/80 backdrop-blur-[2px]"
      style="opacity: 0;"
    />

    <!-- Centered boss box + Start button below it -->
    <div class="relative z-10 flex flex-col items-center gap-6">
      <div
        ref="cardWrapRef"
        class="will-change-transform"
        style="opacity: 0; transform-origin: center center;"
      >
        <CombatBossInfoCard :boss-def="bossDef" variant="popup" />
      </div>

      <div ref="startBtnWrapRef" style="opacity: 0;">
        <UButton
          size="lg"
          color="error"
          variant="solid"
          icon="i-material-symbols-swords"
          class="px-8 font-black uppercase tracking-wider ttr-bloom-btn ttr-bloom-error"
          :disabled="phase !== 'waiting'"
          @click="confirmStart"
        >
          Start
        </UButton>
      </div>
    </div>
  </div>
</template>
