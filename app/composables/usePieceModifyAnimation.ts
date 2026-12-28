import { createTimeline } from 'animejs'

export const PIECE_MODIFY_LINGER_MS = 960
export const PIECE_MODIFY_TOTAL_MS = Math.round(PIECE_MODIFY_LINGER_MS * 0.78)
export const PIECE_MODIFY_STAGGER_MS = 180

export interface PieceModifyJumpOptions {
  /** Playback speed multiplier (defaults to 1). */
  rate?: number
  /** Springy upward jump distance in px (defaults to 17). */
  bumpPx?: number
  /** Called at the start of the jump to swap the displayed piece to its modified state. */
  onSwap?: () => void
  /** Called once the piece has finished settling back down. */
  onComplete?: () => void
}

/**
 * Plays the universal piece-modification animation:
 * Swap visual immediately and perform a springy upward jump and settle back to base height (no flash/scale).
 */
export function playPieceModifyJump(
  el: HTMLElement | null | undefined,
  opts: PieceModifyJumpOptions = {}
): Promise<void> {
  if (!el) {
    opts.onSwap?.()
    opts.onComplete?.()
    return Promise.resolve()
  }

  const rate = Math.max(0.25, opts.rate ?? 1)
  const lingerMs = Math.max(80, Math.round(PIECE_MODIFY_LINGER_MS / rate))
  const bumpPx = Math.max(6, opts.bumpPx ?? 17)
  const bumpUpMs = Math.max(45, Math.round(lingerMs * 0.22))
  const bumpDownMs = Math.max(65, Math.round(lingerMs * 0.34))
  const bumpSettleMs = Math.max(45, Math.round(lingerMs * 0.22))

  let swapped = false
  const doSwap = () => {
    if (swapped) return
    swapped = true
    opts.onSwap?.()
  }

  return new Promise<void>((resolve) => {
    const tl = createTimeline({
      onComplete: () => {
        doSwap()
        opts.onComplete?.()
        resolve()
      }
    })

    tl.call(doSwap, 0)
    tl.add(
      el,
      {
        y: [
          { to: -bumpPx, duration: bumpUpMs, ease: 'outCubic' },
          { to: 3, duration: bumpDownMs, ease: 'inOutCubic' },
          { to: 0, duration: bumpSettleMs, ease: 'outCubic' }
        ]
      },
      0
    )
  })
}
