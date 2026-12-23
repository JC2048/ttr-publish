import { animate, spring } from 'animejs'

export function animateFlyClone(
  sourceEl: HTMLElement | null,
  targetEl: HTMLElement | null,
  opts: { endScale?: number; duration?: number; onArrive?: () => void } = {}
): void {
  if (typeof window === 'undefined' || !sourceEl || !targetEl) {
    opts.onArrive?.()
    return
  }
  const sRect = sourceEl.getBoundingClientRect()
  const tRect = targetEl.getBoundingClientRect()
  if (sRect.width === 0 || tRect.width === 0) {
    opts.onArrive?.()
    return
  }

  const clone = sourceEl.cloneNode(true) as HTMLElement
  clone.style.position = 'fixed'
  clone.style.left = `${sRect.left}px`
  clone.style.top = `${sRect.top}px`
  clone.style.width = `${sRect.width}px`
  clone.style.height = `${sRect.height}px`
  clone.style.margin = '0'
  clone.style.pointerEvents = 'none'
  clone.style.zIndex = '9999'
  document.body.appendChild(clone)

  const dx = (tRect.left + tRect.width / 2) - (sRect.left + sRect.width / 2)
  const dy = (tRect.top + tRect.height / 2) - (sRect.top + sRect.height / 2)

  animate(clone, {
    x: dx,
    y: dy,
    scale: [1, opts.endScale ?? 0.25],
    opacity: [1, 0.2],
    duration: opts.duration ?? 280,
    ease: 'inOutCubic',
    onComplete: () => {
      clone.remove()
      opts.onArrive?.()
    }
  })
}

export function animateTargetJump(targetEl: HTMLElement | null): void {
  if (!targetEl) return
  animate(targetEl, {
    scale: [1, 1.18, 1],
    y: [0, -6, 0],
    duration: 320,
    ease: spring({ stiffness: 380, damping: 16 })
  })
}
