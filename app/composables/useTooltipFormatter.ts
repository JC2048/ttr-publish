import { isCharmActive } from '~/engine/effects'
import { useRunStore } from '~/stores/useRunStore'

export type SemanticTone =
  | 'plain'
  | 'trigger'
  | 'important'
  | 'base'
  | 'mult'
  | 'coins'
  | 'hp'
  | 'dmg'
  | 'chance'
  | 'count'
  | 'shield'
  | 'advance'
  | 'stagger'
  | 'tension'
  | 'rage'
  | 'break'
  | 'remove'
  | 'discard'
  | 'fork'
  | 'wipe'
  | 'vanishing'
  | 'protected'
  | 'disabled'
  | 'volatile'
  | 'formation'
  | 'vertical'
  | 'horizontal'
  | 'cross'
  | 'diagonal'
  | 'bent'
  | 'trick'
  | 'plain_piece'
  | 'material'
  | 'engraving'
  | 'tile'
  | 'beacon'
  | 'charm'
  | 'retrigger'
  | 'radiant'
  | 'vanguard'
  | 'kinetic'
  | 'fortune'
  | 'steel'
  | 'gold'
  | 'glass'
  | 'jade'
  | 'obsidian'
  | 'amber'
  | 'copper'
  | 'neon'
  | 'clear_jade'
  | 'fiberglass'
  | 'blazing'
  | 'wandering'
  | 'vampiric'
  | 'resonant'
  | 'fated'
  | 'swift'
  | 'chilling'
  | 'destined'
  | 'seasoned'
  | 'crowning'
  | 'warding'

export interface TooltipSegment {
  text: string
  className: string
  tone: SemanticTone
  wave?: boolean
  glow?: boolean
}

export interface ChanceModifierContext {
  loadedDieCount: number
  hasGuidingStar: boolean
  isHazard?: boolean
}

const TONE_CLASS_MAP: Record<SemanticTone, string> = {
  plain: 'text-slate-300',
  trigger: 'text-slate-200 font-semibold',
  important: 'text-yellow-200 font-semibold underline underline-offset-2',
  base: 'text-sky-400 font-semibold',
  mult: 'text-rose-500 font-semibold',
  coins: 'text-amber-400 font-semibold',
  hp: 'text-emerald-400 font-semibold',
  dmg: 'text-orange-400 font-semibold',
  chance: 'text-purple-400 font-semibold',
  count: 'text-slate-50 font-semibold',
  shield: 'text-cyan-300 font-semibold',
  advance: 'text-np-sora font-semibold',
  stagger: 'text-blue-300 font-semibold',
  tension: 'text-amber-300 font-semibold',
  rage: 'text-amber-300 font-semibold',
  break: 'text-orange-400 font-semibold',
  remove: 'text-rose-400 font-semibold',
  discard: 'text-sky-300 font-semibold',
  fork: 'text-indigo-300 font-semibold',
  wipe: 'text-orange-400 font-semibold',
  vanishing: 'text-np-usugaki font-semibold',
  protected: 'text-np-fuji font-semibold',
  disabled: 'text-rose-400 font-semibold',
  volatile: 'text-orange-400 font-semibold',
  trick: 'text-np-fuji font-semibold',
  plain_piece: 'text-slate-100 font-semibold',
  material: 'text-amber-300 font-semibold',
  engraving: 'text-sky-300 font-semibold',
  tile: 'text-emerald-300 font-semibold',
  beacon: 'text-np-fuji font-semibold',
  charm: 'text-np-nadeshiko font-semibold',
  retrigger: 'text-np-benimidori font-semibold',
  radiant: 'text-np-imayoh font-semibold',
  vanguard: 'text-np-sora font-semibold',
  kinetic: 'text-np-rokusyoh font-semibold',
  fortune: 'text-np-yamabuki font-semibold',
  // Materials (10)
  steel: 'text-np-sora font-semibold',
  gold: 'text-np-yamabuki font-semibold',
  glass: 'text-np-mizu font-semibold',
  jade: 'text-np-byakuroku font-semibold',
  obsidian: 'text-np-fuji font-semibold',
  amber: 'text-np-usugaki font-semibold',
  copper: 'text-np-rokusyoh font-semibold',
  neon: 'text-np-nadeshiko font-semibold',
  clear_jade: 'text-np-byakuroku font-semibold',
  fiberglass: 'text-np-mizu font-semibold',
  // Engravings (11)
  blazing: 'text-np-imayoh font-semibold',
  wandering: 'text-np-sora font-semibold',
  vampiric: 'text-np-wakatake font-semibold',
  resonant: 'text-np-benimidori font-semibold',
  fated: 'text-np-fuji font-semibold',
  swift: 'text-np-yamabuki font-semibold',
  chilling: 'text-np-mizu font-semibold',
  destined: 'text-np-nadeshiko font-semibold',
  seasoned: 'text-np-byakuroku font-semibold',
  crowning: 'text-np-yamabuki font-semibold',
  warding: 'text-np-wakatake font-semibold',
  formation: 'text-indigo-300 font-semibold',
  vertical: 'text-indigo-300 font-semibold',
  horizontal: 'text-indigo-300 font-semibold',
  cross: 'text-indigo-300 font-semibold',
  diagonal: 'text-indigo-300 font-semibold',
  bent: 'text-indigo-300 font-semibold',
}

const TOKEN_PATTERN =
  /\{(trigger|important|base|mult|coins|hp|dmg|chance|count|shield|advance|stagger|tension|rage|break|remove|discard|fork|wipe|vanishing|protected|disabled|volatile|trick|plain_piece|material|engraving|tile|beacon|charm|retrigger|radiant|vanguard|kinetic|fortune|formation|vertical|horizontal|cross|diagonal|bent|steel|gold|glass|jade|obsidian|amber|copper|neon|clear_jade|fiberglass|blazing|wandering|vampiric|resonant|fated|swift|chilling|destined|seasoned|crowning|warding):([^}]+)\}/g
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
    return { text: `${baseNum}/${den}`, modified: false }
  }

  const lower = (sourceHint ?? '').toLowerCase()
  const isHazard = ctx.isHazard ?? (
    lower.includes('hazardous')
    || lower.includes('chance to shatter')
    || lower.includes('chance to break')
    || lower.includes('chance to burn')
    || lower.includes('hazard')
    || (!lower.includes('chance to ') && !lower.includes('chance for ') && (lower.includes('shatter') || lower.includes('break') || lower.includes('burn')))
  )

  let effNum = baseNum
  if (ctx.loadedDieCount > 0) effNum *= Math.pow(2, ctx.loadedDieCount)

  const baseProb = Math.min(1, Math.max(0, baseNum / den))
  const singleProb = Math.min(1, Math.max(0, effNum / den))
  const finalProb = (!isHazard && ctx.hasGuidingStar) ? (1 - Math.pow(1 - singleProb, 2)) : singleProb
  const modified = effNum !== baseNum || Math.abs(finalProb - baseProb) > 1e-6

  const label = (!isHazard && ctx.hasGuidingStar && effNum < den && Math.abs(finalProb - singleProb) > 1e-6)
    ? `${effNum}/${den}★`
    : `${effNum}/${den}`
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
      const hasGuidingStar = Object.values(combat.beacons).some(b => b?.defId === 'guiding_star')
      return {
        loadedDieCount,
        hasGuidingStar
      }
    }
    const loadedDieCount = run.charms.filter(c => c.defId === 'loaded_die' && !c.locked).length
    const hasGuidingStar = Object.values(run.beacons).some(b => b?.defId === 'guiding_star')
    return {
      loadedDieCount,
      hasGuidingStar
    }
  } catch {
    return null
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

  let prefix = ''
  let firstVal = parts[0]!
  const leadMatch = /^([×x]?\([^)]*[+\s]+)([+\-$]?\d.*)$/i.exec(firstVal)
  if (leadMatch) {
    prefix = leadMatch[1]!
    firstVal = leadMatch[2]!
  }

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
      segments.push({ text: '/', className: FADED_STEP_CLASS, tone: 'plain' })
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
  _highlightKeywords = false,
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
      segments.push({
        text: input.slice(lastIdx, match.index),
        className: TONE_CLASS_MAP.plain,
        tone: 'plain'
      })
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
    segments.push({
      text: input.slice(lastIdx),
      className: TONE_CLASS_MAP.plain,
      tone: 'plain'
    })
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
