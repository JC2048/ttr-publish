import { animate, spring } from 'animejs'
import { formatScoreNumber } from '~/engine/types'

export interface FormationLevelUpPopupPayload {
  name: string
  fromLevel: number
  toLevel: number
  fromBase: number
  toBase: number
  fromMult: number
  toMult: number
  baseDelta: number
  multDelta: number
}

export function animateFormationLevelUpPopup(
  sourceEl: HTMLElement | null,
  payload: FormationLevelUpPopupPayload
): void {
  if (typeof window === 'undefined' || !sourceEl) return
  const rect = sourceEl.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return

  const anchor = document.createElement('div')
  anchor.style.position = 'fixed'
  const shopGridRect = sourceEl.closest('.grid-rows-2')?.getBoundingClientRect()
  const topY = Math.max(80, Math.round(shopGridRect ? shopGridRect.top - 12 : rect.top - 72))
  anchor.style.left = '50%'
  anchor.style.top = `${topY}px`
  anchor.style.transform = 'translate(-50%, -100%)'
  anchor.style.pointerEvents = 'none'
  anchor.style.zIndex = '9999'

  const wrap = document.createElement('div')
  wrap.className =
    'rounded-xl border border-indigo-400/85 bg-slate-950/95 px-3 py-2 shadow-[0_8px_28px_rgba(15,23,42,0.9),0_0_16px_rgba(99,102,241,0.45)] backdrop-blur-md flex flex-col items-center gap-1 whitespace-nowrap'

  const header = document.createElement('div')
  header.className = 'flex items-center gap-1.5 text-xs leading-none'
  const nameEl = document.createElement('span')
  nameEl.className = 'font-black text-indigo-100'
  nameEl.textContent = payload.name
  const lvlEl = document.createElement('span')
  lvlEl.className =
    'rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200 tabular-nums'
  lvlEl.textContent = `Lv ${payload.fromLevel} → ${payload.toLevel}`
  header.append(nameEl, lvlEl)

  const stats = document.createElement('div')
  stats.className = 'flex items-center gap-2 text-[11px] font-extrabold tabular-nums leading-none'

  const baseWrap = document.createElement('span')
  baseWrap.className = 'text-sky-400 inline-flex items-baseline gap-1'
  const baseVal = document.createElement('span')
  baseVal.textContent = `+${formatScoreNumber(payload.fromBase)}`
  const baseLbl = document.createElement('span')
  baseLbl.className = 'text-[9px] uppercase text-sky-300/85'
  baseLbl.textContent = `Base (+${formatScoreNumber(payload.baseDelta)})`
  baseWrap.append(baseVal, baseLbl)

  const sep = document.createElement('span')
  sep.className = 'text-slate-600'
  sep.textContent = '·'

  const multWrap = document.createElement('span')
  multWrap.className = 'text-rose-400 inline-flex items-baseline gap-1'
  const multVal = document.createElement('span')
  multVal.textContent = `+${formatScoreNumber(payload.fromMult)}`
  const multLbl = document.createElement('span')
  multLbl.className = 'text-[9px] uppercase text-rose-300/85'
  multLbl.textContent = `Mult (+${formatScoreNumber(payload.multDelta)})`
  multWrap.append(multVal, multLbl)

  stats.append(baseWrap, sep, multWrap)
  wrap.append(header, stats)
  anchor.appendChild(wrap)
  document.body.appendChild(anchor)

  const baseProxy = { value: payload.fromBase }
  const multProxy = { value: payload.fromMult }
  const multDecimals = Number.isInteger(payload.toMult) && Number.isInteger(payload.fromMult) ? 0 : 1

  animate(wrap, {
    opacity: [0, 1],
    y: [10, -14],
    scale: [0.84, 1.05, 1],
    duration: 185,
    ease: 'outCubic',
    onComplete: () => {
      animate(baseProxy, {
        value: payload.toBase,
        duration: 250,
        ease: 'outQuart',
        onUpdate: () => {
          baseVal.textContent = `+${formatScoreNumber(Math.round(baseProxy.value))}`
        },
        onComplete: () => {
          baseVal.textContent = `+${formatScoreNumber(payload.toBase)}`
        }
      })
      animate(multProxy, {
        value: payload.toMult,
        duration: 250,
        ease: 'outQuart',
        onUpdate: () => {
          const rounded = multDecimals === 0
            ? Math.round(multProxy.value)
            : Number(multProxy.value.toFixed(multDecimals))
          multVal.textContent = `+${formatScoreNumber(rounded)}`
        },
        onComplete: () => {
          multVal.textContent = `+${formatScoreNumber(payload.toMult)}`
        }
      })
      animate([baseWrap, multWrap], {
        scale: [1, 1.16, 1],
        duration: 225,
        ease: spring({ stiffness: 360, damping: 16 })
      })
      animate(wrap, {
        opacity: [1, 0],
        y: [-14, -40],
        delay: 520,
        duration: 250,
        ease: 'inCubic',
        onComplete: () => {
          anchor.remove()
        }
      })
    }
  })
}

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

export function animateLeaveUpFade(
  sourceEl: HTMLElement | null,
  onDone?: () => void
): void {
  if (typeof window === 'undefined' || !sourceEl) {
    onDone?.()
    return
  }
  const rect = sourceEl.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) {
    onDone?.()
    return
  }

  const clone = sourceEl.cloneNode(true) as HTMLElement
  clone.style.position = 'fixed'
  clone.style.left = `${rect.left}px`
  clone.style.top = `${rect.top}px`
  clone.style.width = `${rect.width}px`
  clone.style.height = `${rect.height}px`
  clone.style.margin = '0'
  clone.style.pointerEvents = 'none'
  clone.style.zIndex = '9999'
  document.body.appendChild(clone)
  sourceEl.style.opacity = '0'

  animate(clone, {
    y: -28,
    opacity: [1, 0],
    duration: 360,
    ease: 'outCubic',
    onComplete: () => {
      clone.remove()
      sourceEl.style.opacity = ''
      onDone?.()
    }
  })
}

export function animateArriveFromTop(targetEl: HTMLElement | null, playbackRate = 1): void {
  if (!targetEl) return
  animate(targetEl, {
    opacity: [0, 1],
    y: [-28, 0],
    duration: 280,
    ease: 'outCubic',
    playbackRate
  })
}

export function animateBagCountBump(bagBtn: HTMLElement | null): void {
  if (!bagBtn) return
  animateTargetJump(bagBtn)
  const countEl = bagBtn.querySelector('[data-bag-count]') as HTMLElement | null
  if (!countEl) return
  animate(countEl, {
    scale: [1, 1.35, 1],
    y: [0, -5, 0],
    duration: 320,
    ease: spring({ stiffness: 420, damping: 14 })
  })
}
