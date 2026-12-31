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
  speedRate?: number
}

export function animateFormationLevelUpPopup(
  sourceEl: HTMLElement | null,
  payload: FormationLevelUpPopupPayload
): void {
  if (typeof window === 'undefined' || !sourceEl) return
  const rect = sourceEl.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return

  const rate = Math.max(0.25, payload.speedRate ?? 1)
  const scale = (ms: number) => Math.max(40, Math.round(ms / rate))

  const anchor = document.createElement('div')
  anchor.style.position = 'fixed'
  const shopGridRect = sourceEl.closest('[data-shop-grid], .grid-rows-2')?.getBoundingClientRect()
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

  const countUpDuration = scale(220)
  const showToApplyDelayMs = 400
  const applyToCloseDelayMs = 600

  animate(wrap, {
    opacity: [0, 1],
    y: [10, -14],
    scale: [0.84, 1.05, 1],
    duration: scale(220),
    ease: 'outCubic',
    onComplete: () => {
      setTimeout(() => {
        animate(baseProxy, {
          value: payload.toBase,
          duration: countUpDuration,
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
          duration: countUpDuration,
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
          duration: scale(210),
          ease: spring({ stiffness: 360, damping: 16 })
        })
      }, showToApplyDelayMs)

      animate(wrap, {
        opacity: [1, 0],
        y: [-14, -40],
        delay: showToApplyDelayMs + countUpDuration + applyToCloseDelayMs,
        duration: scale(300),
        ease: 'inCubic',
        onComplete: () => {
          anchor.remove()
        }
      })
    }
  })
}

export interface MasterPlanPopupRow extends FormationLevelUpPopupPayload {
  previewCells?: readonly number[]
}

export interface MasterPlanPopupPayload {
  rows: MasterPlanPopupRow[]
  draftingMasteryTriggered?: boolean
  speedRate?: number
}

export function animateMasterPlanPopup(
  sourceEl: HTMLElement | null,
  payload: MasterPlanPopupPayload
): void {
  if (typeof window === 'undefined' || !sourceEl || payload.rows.length === 0) return
  const rate = Math.max(0.25, payload.speedRate ?? 1)
  const scale = (ms: number) => Math.max(40, Math.round(ms / rate))

  const anchor = document.createElement('div')
  anchor.style.position = 'fixed'
  const shopGridRect = sourceEl.closest('[data-shop-grid], .grid-rows-2')?.getBoundingClientRect()
  const rawCenterY = shopGridRect
    ? Math.round(shopGridRect.top + shopGridRect.height * 0.45)
    : Math.round(window.innerHeight * 0.42)
  const clampedY = Math.min(window.innerHeight - 140, Math.max(140, rawCenterY))
  anchor.style.left = '50%'
  anchor.style.top = `${clampedY}px`
  anchor.style.transform = 'translate(-50%, -50%)'
  anchor.style.pointerEvents = 'none'
  anchor.style.zIndex = '9999'

  const wrap = document.createElement('div')
  wrap.className =
    'rounded-2xl border border-purple-400/80 bg-slate-950/95 px-4 py-3 shadow-[0_14px_40px_rgba(15,23,42,0.92),0_0_26px_rgba(168,85,247,0.4)] backdrop-blur-md flex flex-col gap-2 min-w-[290px]'

  // Header
  const header = document.createElement('div')
  header.className = 'flex items-center justify-between gap-3 border-b border-purple-400/25 pb-2'
  const titleWrap = document.createElement('div')
  titleWrap.className = 'flex flex-col leading-tight'
  const eyebrow = document.createElement('span')
  eyebrow.className = 'text-[9px] font-black uppercase tracking-widest text-purple-300/85'
  eyebrow.textContent = 'Great Magician Spell'
  const title = document.createElement('span')
  title.className = 'text-sm font-black text-purple-100'
  title.textContent = 'Master Plan'
  titleWrap.append(eyebrow, title)
  const badge = document.createElement('span')
  badge.className =
    'rounded-md border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-200 tabular-nums whitespace-nowrap'
  badge.textContent = `All ${payload.rows.length} · +1 Lv`
  header.append(titleWrap, badge)
  wrap.appendChild(header)

  // Rows
  const list = document.createElement('div')
  list.className = 'flex flex-col gap-1.5'

  const rowRefs: Array<{
    rowEl: HTMLDivElement
    lvlEl: HTMLSpanElement
    baseWrap: HTMLSpanElement
    baseVal: HTMLSpanElement
    multWrap: HTMLSpanElement
    multVal: HTMLSpanElement
    data: MasterPlanPopupRow
  }> = []

  for (const data of payload.rows) {
    const rowEl = document.createElement('div')
    rowEl.className =
      'flex items-center justify-between gap-3 rounded-lg border border-indigo-400/25 bg-indigo-950/35 px-2.5 py-1.5 whitespace-nowrap'
    rowEl.style.opacity = '0'

    const left = document.createElement('div')
    left.className = 'flex items-center gap-2 min-w-0'

    if (data.previewCells) {
      const mini = document.createElement('div')
      mini.className = 'grid grid-cols-3 gap-[1.5px] w-4 h-4 shrink-0'
      const cellSet = new Set(data.previewCells)
      for (let c = 0; c < 9; c++) {
        const dot = document.createElement('span')
        dot.className = cellSet.has(c)
          ? 'rounded-[1px] bg-indigo-300 shadow-[0_0_4px_rgba(165,180,252,0.8)]'
          : 'rounded-[1px] bg-slate-700/65'
        mini.appendChild(dot)
      }
      left.appendChild(mini)
    }

    const nameEl = document.createElement('span')
    nameEl.className = 'text-xs font-black text-indigo-100'
    nameEl.textContent = data.name
    const lvlEl = document.createElement('span')
    lvlEl.className =
      'rounded border border-amber-400/55 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200 tabular-nums leading-none'
    lvlEl.textContent = `Lv ${data.fromLevel} → ${data.toLevel}`
    left.append(nameEl, lvlEl)

    const stats = document.createElement('div')
    stats.className = 'flex items-center gap-1.5 text-[11px] font-extrabold tabular-nums leading-none'

    const baseWrap = document.createElement('span')
    baseWrap.className = 'text-sky-400 inline-flex items-baseline gap-0.5'
    const baseVal = document.createElement('span')
    baseVal.textContent = `+${formatScoreNumber(data.fromBase)}`
    const baseLbl = document.createElement('span')
    baseLbl.className = 'text-[9px] uppercase text-sky-300/80'
    baseLbl.textContent = `(+${formatScoreNumber(data.baseDelta)})`
    baseWrap.append(baseVal, baseLbl)

    const sep = document.createElement('span')
    sep.className = 'text-slate-600'
    sep.textContent = '·'

    const multWrap = document.createElement('span')
    multWrap.className = 'text-rose-400 inline-flex items-baseline gap-0.5'
    const multVal = document.createElement('span')
    multVal.textContent = `+${formatScoreNumber(data.fromMult)}`
    const multLbl = document.createElement('span')
    multLbl.className = 'text-[9px] uppercase text-rose-300/80'
    multLbl.textContent = `(+${formatScoreNumber(data.multDelta)})`
    multWrap.append(multVal, multLbl)

    stats.append(baseWrap, sep, multWrap)
    rowEl.append(left, stats)
    list.appendChild(rowEl)
    rowRefs.push({ rowEl, lvlEl, baseWrap, baseVal, multWrap, multVal, data })
  }

  wrap.appendChild(list)

  // Optional Drafting Mastery note
  if (payload.draftingMasteryTriggered) {
    const footer = document.createElement('div')
    footer.className =
      'flex items-center justify-center rounded-md border border-rose-400/35 bg-rose-950/35 px-2 py-1 text-[10px] font-bold text-rose-200'
    footer.textContent = 'Drafting Mastery · +1 Mult'
    wrap.appendChild(footer)
  }

  anchor.appendChild(wrap)
  document.body.appendChild(anchor)

  const rowStagger = scale(65)
  const countUpDuration = scale(220)
  const showToApplyDelayMs = 400
  const applyToCloseDelayMs = 600
  const totalCountUpEnd =
    showToApplyDelayMs +
    Math.max(0, rowRefs.length - 1) * rowStagger +
    countUpDuration

  animate(wrap, {
    opacity: [0, 1],
    y: [16, 0],
    scale: [0.88, 1.03, 1],
    duration: scale(220),
    ease: 'outCubic',
    onComplete: () => {
      // Show rows immediately with their "before" values during the pre-apply delay
      rowRefs.forEach((ref, idx) => {
        animate(ref.rowEl, {
          opacity: [0, 1],
          x: [-10, 0],
          delay: idx * scale(35),
          duration: scale(150),
          ease: 'outCubic'
        })
      })

      // Apply count-up animation after fixed 400ms delay
      setTimeout(() => {
        rowRefs.forEach((ref, idx) => {
          const delay = idx * rowStagger
          const { data } = ref
          const baseProxy = { value: data.fromBase }
          const multProxy = { value: data.fromMult }
          const multDecimals = Number.isInteger(data.toMult) && Number.isInteger(data.fromMult) ? 0 : 1

          animate(baseProxy, {
            value: data.toBase,
            delay,
            duration: countUpDuration,
            ease: 'outQuart',
            onUpdate: () => {
              ref.baseVal.textContent = `+${formatScoreNumber(Math.round(baseProxy.value))}`
            },
            onComplete: () => {
              ref.baseVal.textContent = `+${formatScoreNumber(data.toBase)}`
            }
          })
          animate(multProxy, {
            value: data.toMult,
            delay,
            duration: countUpDuration,
            ease: 'outQuart',
            onUpdate: () => {
              const rounded = multDecimals === 0
                ? Math.round(multProxy.value)
                : Number(multProxy.value.toFixed(multDecimals))
              ref.multVal.textContent = `+${formatScoreNumber(rounded)}`
            },
            onComplete: () => {
              ref.multVal.textContent = `+${formatScoreNumber(data.toMult)}`
            }
          })
          animate([ref.lvlEl, ref.baseWrap, ref.multWrap], {
            scale: [1, 1.16, 1],
            delay,
            duration: scale(210),
            ease: spring({ stiffness: 360, damping: 16 })
          })
        })
      }, showToApplyDelayMs)

      // Close modal after fixed 600ms post-apply hold
      animate(wrap, {
        opacity: [1, 0],
        y: [0, -24],
        scale: [1, 0.96],
        delay: totalCountUpEnd + applyToCloseDelayMs,
        duration: scale(300),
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
