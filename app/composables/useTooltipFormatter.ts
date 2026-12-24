import { isCharmActive } from '~/engine/effects'
import { useRunStore } from '~/stores/useRunStore'
import { getCombinedKeywordRegex, getKeywordColorClass } from './useTooltipKeywords'

export type SemanticTone = 'plain' | 'base' | 'mult' | 'coins' | 'hp' | 'dmg' | 'chance' | 'charge' | 'count'

export interface TooltipSegment {
  text: string
  className: string
  tone: SemanticTone
  wave?: boolean
  glow?: boolean
}

export interface ChanceModifierContext {
  loadedDieCount: number
  weightedCoinPity: number
  hasWeightedCoin: boolean
  hasGuidingStar: boolean
  isHazard?: boolean
}

const TONE_CLASS_MAP: Record<SemanticTone, string> = {
  plain: 'text-slate-300',
  base: 'text-sky-400 font-semibold',
  mult: 'text-rose-500 font-semibold',
  coins: 'text-amber-400 font-semibold',
  hp: 'text-emerald-400 font-semibold',
  dmg: 'text-orange-400 font-semibold',
  chance: 'text-purple-400 font-semibold',
  charge: 'text-purple-400 font-semibold',
  count: 'text-slate-50 font-semibold'
}

const TOKEN_PATTERN = /\{(base|mult|coins|hp|dmg|chance|charge|count):([^}]+)\}/g
const CHANCE_RATIO_PATTERN = /^(\d+)\s*(?:-in-|\/)\s*(\d+)$/i

export function resolveChanceDisplay(
  rawText: string,
  ctx: ChanceModifierContext | null,
  sourceHint?: string
): { text: string; modified: boolean } {
  const m = CHANCE_RATIO_PATTERN.exec(rawText.trim())
  if (!m) return { text: rawText, modified: false }

  const baseNum = Number(m[1])
  const den = Number(m[2])
  if (!Number.isFinite(baseNum) || !Number.isFinite(den) || den <= 0) {
    return { text: rawText, modified: false }
  }

  if (!ctx) {
    return { text: `${baseNum} / ${den}`, modified: false }
  }

  const lower = (sourceHint ?? '').toLowerCase()
  const isHazard = ctx.isHazard ?? (
    lower.includes('hazardous')
    || lower.includes('chance to shatter')
    || lower.includes('chance to break')
    || lower.includes('chance to burn up')
    || lower.includes('hazard')
    || (!lower.includes('chance to ') && !lower.includes('chance for ') && (lower.includes('shatter') || lower.includes('break')))
  )

  let effNum = baseNum
  if (ctx.loadedDieCount > 0) effNum *= Math.pow(2, ctx.loadedDieCount)
  if (!isHazard && ctx.hasWeightedCoin && ctx.weightedCoinPity > 0) {
    effNum += ctx.weightedCoinPity
  }

  const baseProb = Math.min(1, Math.max(0, baseNum / den))
  const singleProb = Math.min(1, Math.max(0, effNum / den))
  const finalProb = (!isHazard && ctx.hasGuidingStar) ? (1 - Math.pow(1 - singleProb, 2)) : singleProb
  const modified = Math.abs(finalProb - baseProb) > 1e-6

  const cappedNum = Math.min(den, Math.max(0, effNum))
  const label = (!isHazard && ctx.hasGuidingStar && effNum < den && modified)
    ? `${cappedNum} / ${den}★`
    : `${modified ? cappedNum : baseNum} / ${den}`
  return { text: label, modified }
}

function getActiveChanceContext(): ChanceModifierContext | null {
  try {
    const runStore = useRunStore()
    const run = runStore.run
    if (!run) return null
    const combat = run.combat
    if (combat) {
      const loadedDieCount = combat.charms.filter(c => c.defId === 'loaded_die' && isCharmActive(combat, c.uid)).length
      const hasWeightedCoin = combat.charms.some(c => c.defId === 'weighted_coin' && isCharmActive(combat, c.uid))
      const hasGuidingStar = Object.values(combat.beacons).some(b => b?.defId === 'guiding_star')
      return {
        loadedDieCount,
        hasWeightedCoin,
        weightedCoinPity: combat.weightedCoinPity ?? 0,
        hasGuidingStar
      }
    }
    const loadedDieCount = run.charms.filter(c => c.defId === 'loaded_die' && !c.locked).length
    const hasWeightedCoin = run.charms.some(c => c.defId === 'weighted_coin' && !c.locked)
    const hasGuidingStar = Object.values(run.beacons).some(b => b?.defId === 'guiding_star')
    return {
      loadedDieCount,
      hasWeightedCoin,
      weightedCoinPity: 0,
      hasGuidingStar
    }
  } catch {
    return null
  }
}

function pushHighlightedPlain(segments: TooltipSegment[], plain: string): void {
  if (!plain) return
  const kwRegex = getCombinedKeywordRegex()
  let lastIdx = 0
  let kwMatch: RegExpExecArray | null
  kwRegex.lastIndex = 0

  while ((kwMatch = kwRegex.exec(plain)) !== null) {
    if (kwMatch.index > lastIdx) {
      segments.push({
        text: plain.slice(lastIdx, kwMatch.index),
        className: TONE_CLASS_MAP.plain,
        tone: 'plain'
      })
    }
    const word = kwMatch[0]
    const kwColor = getKeywordColorClass(word)
    segments.push({
      text: word,
      className: kwColor ? `${kwColor} font-semibold` : TONE_CLASS_MAP.plain,
      tone: 'plain'
    })
    lastIdx = kwMatch.index + word.length
  }

  if (lastIdx < plain.length) {
    segments.push({
      text: plain.slice(lastIdx),
      className: TONE_CLASS_MAP.plain,
      tone: 'plain'
    })
  }
}

const FADED_STEP_CLASS = 'text-slate-500/60 font-normal'

function pushLevelSplitSegments(
  segments: TooltipSegment[],
  rawText: string,
  tone: SemanticTone,
  activeLevel: number
): boolean {
  if (!rawText.includes(' / ')) return false
  const parts = rawText.split(' / ')
  if (parts.length < 2) return false

  // Extract optional leading wrapper before the first value (e.g. "×(1 + ")
  let prefix = ''
  let firstVal = parts[0]!
  const leadMatch = /^([×x]?\([^)]*[+\s]+)([+\-$]?\d.*)$/i.exec(firstVal)
  if (leadMatch) {
    prefix = leadMatch[1]!
    firstVal = leadMatch[2]!
  }

  // Extract optional trailing unit/wrapper from the last value (e.g. " Mult", " × Charge)")
  let suffix = ''
  let lastVal = parts[parts.length - 1]!
  const trailMatch = /^([+\-$]?\d[\d.,%]*)(\s+.*|\).*)$/.exec(lastVal)
  if (trailMatch) {
    lastVal = trailMatch[1]!
    suffix = trailMatch[2]!
  }

  const values = parts.map((p, i) => (i === 0 ? firstVal : i === parts.length - 1 ? lastVal : p))
  const activeIdx = Math.min(values.length - 1, Math.max(0, Math.floor(activeLevel) - 1))
  const activeClass = TONE_CLASS_MAP[tone]

  if (prefix) {
    segments.push({ text: prefix, className: activeClass, tone })
  }
  values.forEach((val, idx) => {
    if (idx > 0) {
      segments.push({ text: ' / ', className: FADED_STEP_CLASS, tone: 'plain' })
    }
    segments.push({
      text: val,
      className: idx === activeIdx ? activeClass : FADED_STEP_CLASS,
      tone: idx === activeIdx ? tone : 'plain'
    })
  })
  if (suffix) {
    segments.push({ text: suffix, className: activeClass, tone })
  }
  return true
}

export function parseSemanticTooltip(
  input: string,
  highlightKeywords = true,
  chanceContext?: ChanceModifierContext | null,
  activeLevel?: number
): TooltipSegment[] {
  const segments: TooltipSegment[] = []
  const ctx = chanceContext === undefined ? getActiveChanceContext() : chanceContext
  let lastIdx = 0
  let match: RegExpExecArray | null

  TOKEN_PATTERN.lastIndex = 0
  while ((match = TOKEN_PATTERN.exec(input)) !== null) {
    if (match.index > lastIdx) {
      const plain = input.slice(lastIdx, match.index)
      if (highlightKeywords) {
        pushHighlightedPlain(segments, plain)
      } else {
        segments.push({ text: plain, className: TONE_CLASS_MAP.plain, tone: 'plain' })
      }
    }
    const tone = match[1] as SemanticTone
    const rawText = match[2] ?? ''
    if (tone === 'chance') {
      const isRatio = CHANCE_RATIO_PATTERN.test(rawText.trim())
      const isFixed = isRatio && /\bfixed\s+$/.test(input.slice(0, match.index).toLowerCase())
      if (!isRatio && typeof activeLevel === 'number' && pushLevelSplitSegments(segments, rawText, tone, activeLevel)) {
        // Rendered with active level step highlighted
      } else {
        const resolved = isFixed
          ? resolveChanceDisplay(rawText, null, input)
          : resolveChanceDisplay(rawText, ctx, input)
        segments.push({
          text: resolved.text,
          className: resolved.modified
            ? `${TONE_CLASS_MAP.chance} text-purple-300 drop-shadow-[0_0_6px_rgba(192,132,252,0.85)]`
            : TONE_CLASS_MAP.chance,
          tone,
          wave: resolved.modified,
          glow: resolved.modified
        })
      }
    } else if (typeof activeLevel === 'number' && pushLevelSplitSegments(segments, rawText, tone, activeLevel)) {
      // Rendered with active level step highlighted
    } else {
      segments.push({
        text: rawText,
        className: TONE_CLASS_MAP[tone],
        tone
      })
    }
    lastIdx = match.index + match[0].length
  }

  if (lastIdx < input.length) {
    const plain = input.slice(lastIdx)
    if (highlightKeywords) {
      pushHighlightedPlain(segments, plain)
    } else {
      segments.push({ text: plain, className: TONE_CLASS_MAP.plain, tone: 'plain' })
    }
  }

  return segments
}

export function getToneClass(tone: Exclude<SemanticTone, 'plain'>): string {
  return TONE_CLASS_MAP[tone]
}

export function useTooltipFormatter() {
  return {
    parseSemanticTooltip,
    getToneClass
  }
}
