<script setup lang="ts">
import { onBeforeUnmount, watchEffect } from 'vue'
import { useBoardInteraction } from '~/composables/useBoardInteraction'

const { isDraggingAny } = useBoardInteraction()

watchEffect(() => {
  if (typeof document === 'undefined') return
  document.body.classList.toggle('ttr-dragging', isDraggingAny.value)
})

onBeforeUnmount(() => {
  if (typeof document === 'undefined') return
  document.body.classList.remove('ttr-dragging')
})
</script>

<template>
  <UApp>
    <div class="select-none h-full w-full">
      <NuxtPage />
    </div>
    <CommonAchievementToastStack />
  </UApp>
</template>
