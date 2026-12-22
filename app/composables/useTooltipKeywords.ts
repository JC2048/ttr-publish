import { pieceUpgradeRegistry } from '~/engine/factories'

export interface KeywordTooltipCard {
  key: string
  title: string
  tag: string
  headerClass: string
  description: string
}

interface KeywordSpec {
  key: string
  pattern: RegExp
  title: string
  tag: string
  headerClass: string
  description: string
  skipIfTitleIncludes?: boolean
}

const CORE_KEYWORDS: readonly KeywordSpec[] = [
  {
    key: 'volatile',
    pattern: /\bVolatiles?\b/g,
    title: 'Volatile',
    tag: 'Keyword',
    headerClass: 'text-orange-400',
    description: 'Single-use piece from the Volatile Tray. Destroyed when cleared or Wiped.'
  },
  {
    key: 'aegis',
    pattern: /\bAegis\b/g,
    title: 'Aegis',
    tag: 'Keyword',
    headerClass: 'text-cyan-300',
    description: 'Blocks the next HP damage hit or Board Wipe (max {count:2} charges).'
  },
  {
    key: 'board_wipe',
    pattern: /\bBoard Wipes?\b|\bWipes?\b/g,
    title: 'Board Wipe',
    tag: 'Keyword',
    headerClass: 'text-orange-400',
    description: 'When all 9 cells fill, clears the board and deals escalating damage to both sides.'
  },
  {
    key: 'fatigue',
    pattern: /\bFatigue\b/g,
    title: 'Fatigue',
    tag: 'Keyword',
    headerClass: 'text-amber-300',
    description: 'Triggers at Wipe {count:#4} or Turn {count:20}. Disables Coin gains and permanent growth.'
  },
  {
    key: 'discard_all',
    pattern: /\bDiscard All\b/g,
    title: 'Discard All',
    tag: 'Keyword',
    headerClass: 'text-sky-300',
    description: 'Sends your current Hand to Discard and draws a fresh Hand ({count:1}/round).'
  },
  {
    key: 'discard_pile',
    pattern: /\b[Dd]iscard [Pp]ile\b/g,
    title: 'Discard Pile',
    tag: 'Keyword',
    headerClass: 'text-np-sora',
    description: 'Cleared permanent pieces go here. When your draw pile empties, it reshuffles back into your draw pile.'
  },
  {
    key: 'advance_action',
    pattern: /\bAdvance action\b/gi,
    title: 'Advance action',
    tag: 'Keyword',
    headerClass: 'text-np-sora',
    description: 'Adds progress directly to your Action Gauge. Every {count:100%} overflows into an extra queued turn (max {count:300%}/score).'
  },
  {
    key: 'vanishing',
    pattern: /\bVanishing\b(?! Act)/g,
    title: 'Vanishing',
    tag: 'Keyword',
    headerClass: 'text-np-usugaki',
    description: 'Marked semi-transparent on the board. Permanently removed on clear, Wipe, or round end instead of returning to your Discard Pile.'
  },
  {
    key: 'material',
    pattern: /\bMaterials?\b/g,
    title: 'Material',
    tag: 'Upgrade Slot',
    headerClass: 'text-amber-300',
    description: 'Piece slot that alters its base behavior. Overwriting a Material resets its grown Mult.'
  },
  {
    key: 'engraving',
    pattern: /\bEngravings?\b/g,
    title: 'Engraving',
    tag: 'Upgrade Slot',
    headerClass: 'text-sky-300',
    description: 'Piece slot adding an independent symbol effect alongside its Material.'
  },
  {
    key: 'everlasting',
    pattern: /\bEverlasting\b/g,
    title: 'Everlasting',
    tag: 'Charm Tag',
    headerClass: 'text-purple-300',
    description: 'Cannot be sold or destroyed by any effect.'
  },
  {
    key: 'rental',
    pattern: /\bRental\b/g,
    title: 'Rental',
    tag: 'Charm Tag',
    headerClass: 'text-amber-300',
    description: 'Costs {coins:50%} upfront. Deducts {coins:-$2} upkeep after each round before Interest and payouts.'
  },
  {
    key: 'anchoring',
    pattern: /\bAnchoring\b/g,
    title: 'Anchoring',
    tag: 'Beacon Tag',
    headerClass: 'text-cyan-300',
    description: 'Cannot be moved, sold, or overwritten.'
  },
  {
    key: 'fragile',
    pattern: /\bFragile\b/g,
    title: 'Fragile',
    tag: 'Beacon Tag',
    headerClass: 'text-rose-300',
    description: '{chance:1-in-5} hazardous chance to break whenever it scores or is triggered externally.'
  },
  {
    key: 'fork',
    pattern: /\bForks?\b/g,
    title: 'Fork',
    tag: 'Keyword',
    headerClass: 'text-indigo-300',
    description: 'Completing {count:2} or more lines simultaneously with a single placement. Grants a cumulative Fork multiplier bonus ({mult:×1.5} for 2 lines, {mult:×2.0} for 3 lines).'
  }
]

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function getAllKeywordSpecs(): KeywordSpec[] {
  const upgradeSpecs: KeywordSpec[] = []
  for (const def of pieceUpgradeRegistry.values()) {
    // Only match distinct upgrade names >= 4 chars to avoid false positives
    if (def.name.length < 4) continue
    upgradeSpecs.push({
      key: `upg_${def.id}`,
      pattern: new RegExp(`\\b${escapeRegex(def.name)}\\b`, 'g'),
      title: def.name,
      tag: def.slot === 'material'
        ? (def.volatileOnly ? 'Volatile Material' : 'Material')
        : def.slot === 'engraving'
          ? (def.volatileOnly ? 'Volatile Engraving' : 'Engraving')
          : 'Volatile',
      headerClass: def.visual.iconColorClass || 'text-sky-300',
      description: def.description,
      skipIfTitleIncludes: true
    })
  }
  // Longer names first so "Clear Jade" matches before "Jade"
  upgradeSpecs.sort((a, b) => b.title.length - a.title.length)
  return [...upgradeSpecs, ...CORE_KEYWORDS]
}

export function getKeywordColorClass(text: string): string | null {
  for (const spec of getAllKeywordSpecs()) {
    spec.pattern.lastIndex = 0
    if (spec.pattern.test(text)) {
      return spec.headerClass
    }
  }
  return null
}

export function getCombinedKeywordRegex(): RegExp {
  const parts: string[] = []
  for (const spec of getAllKeywordSpecs()) {
    parts.push(spec.pattern.source)
  }
  return new RegExp(`(${parts.join('|')})`, 'g')
}

/**
 * Resolves depth-1 referenced keyword/upgrade tooltip cards for any item.
 * Never recurses beyond depth 1.
 */
export function resolveReferencedTooltips(
  texts: readonly string[],
  excludeTitles: readonly string[] = []
): KeywordTooltipCard[] {
  const excluded = new Set(excludeTitles.map(t => t.toLowerCase()))
  const found: KeywordTooltipCard[] = []
  const seenKeys = new Set<string>()
  const combinedText = texts.filter(Boolean).join(' ')
  if (!combinedText) return found

  const specs = getAllKeywordSpecs()
  for (const spec of specs) {
    if (seenKeys.has(spec.key)) continue
    if (excluded.has(spec.title.toLowerCase())) continue
    spec.pattern.lastIndex = 0
    if (spec.pattern.test(combinedText)) {
      seenKeys.add(spec.key)
      found.push({
        key: spec.key,
        title: spec.title,
        tag: spec.tag,
        headerClass: spec.headerClass,
        description: spec.description
      })
    }
  }

  return found
}

export function useTooltipKeywords() {
  return { resolveReferencedTooltips }
}
