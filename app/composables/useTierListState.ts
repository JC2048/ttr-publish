import { computed, ref, watch } from 'vue'

export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const
export type TierId = (typeof TIERS)[number]
export type TierPlacements = Record<TierId, string[]>

export const TIER_LIST_STORAGE_KEY = 'ttr_dev_tierlist_v1'
export const TIER_LIST_COMPACT_PREFIX = 'ttr1:'
const TIER_LIST_COMPACT_VERSION = 1

export interface TierListImportResult {
  ok: boolean
  tiers?: TierPlacements
  importedCount: number
  skippedCount: number
  format?: 'compact' | 'json'
  error?: string
}

function getSortedKeys(validKeys: ReadonlySet<string>): string[] {
  return Array.from(validKeys).sort()
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function computeCatalogHash(sortedKeys: readonly string[]): number {
  return fnv1a32(sortedKeys.join('\n'))
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function base64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padLen = (4 - (base64.length % 4)) % 4
  const binary = atob(base64 + '='.repeat(padLen))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function pushVarint(out: number[], value: number) {
  let n = Math.max(0, Math.floor(value))
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80)
    n >>>= 7
  }
  out.push(n)
}

function readVarint(bytes: Uint8Array, offset: number): { value: number; nextOffset: number } | null {
  let value = 0
  let shift = 0
  let pos = offset
  while (pos < bytes.length) {
    const byte = bytes[pos++]!
    value |= (byte & 0x7f) << shift
    if ((byte & 0x80) === 0) {
      return { value: value >>> 0, nextOffset: pos }
    }
    shift += 7
    if (shift > 28) return null
  }
  return null
}

/**
 * Encodes tier placements into a high-density URL-safe base64 string (`ttr1:...`).
 * Header: [version:u8][indexWidth:u8][catalogHash:u32be][5 tier lengths as varints]
 * Body: packed item indices (1 byte each while catalog <= 256 items, else 2 bytes big-endian).
 */
export function encodeTierListCompact(
  tiers: TierPlacements,
  validKeys: ReadonlySet<string>
): string {
  const sortedKeys = getSortedKeys(validKeys)
  const keyToIndex = new Map<string, number>()
  for (let i = 0; i < sortedKeys.length; i++) {
    keyToIndex.set(sortedKeys[i]!, i)
  }

  const indexWidth = sortedKeys.length <= 256 ? 1 : 2
  const hash = computeCatalogHash(sortedKeys)

  const out: number[] = [
    TIER_LIST_COMPACT_VERSION,
    indexWidth,
    (hash >>> 24) & 0xff,
    (hash >>> 16) & 0xff,
    (hash >>> 8) & 0xff,
    hash & 0xff
  ]

  const seen = new Set<string>()
  const tierIndices: number[][] = TIERS.map((tier) => {
    const indices: number[] = []
    for (const key of tiers[tier]) {
      if (seen.has(key)) continue
      const idx = keyToIndex.get(key)
      if (idx === undefined) continue
      seen.add(key)
      indices.push(idx)
    }
    return indices
  })

  for (const indices of tierIndices) {
    pushVarint(out, indices.length)
  }

  for (const indices of tierIndices) {
    for (const idx of indices) {
      if (indexWidth === 1) {
        out.push(idx & 0xff)
      } else {
        out.push((idx >>> 8) & 0xff, idx & 0xff)
      }
    }
  }

  return `${TIER_LIST_COMPACT_PREFIX}${bytesToBase64Url(new Uint8Array(out))}`
}

export function decodeTierListCompact(
  raw: string,
  validKeys: ReadonlySet<string>
): TierListImportResult {
  const trimmed = raw.trim()
  if (!trimmed.startsWith(TIER_LIST_COMPACT_PREFIX)) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Missing ttr1: prefix.' }
  }

  const payload = trimmed.slice(TIER_LIST_COMPACT_PREFIX.length).replace(/\s+/g, '')
  if (!payload) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Compact string is empty.' }
  }

  let bytes: Uint8Array
  try {
    bytes = base64UrlToBytes(payload)
  } catch {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Invalid base64 string.' }
  }

  if (bytes.length < 6) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Compact string is truncated.' }
  }

  const version = bytes[0]!
  if (version !== TIER_LIST_COMPACT_VERSION) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: `Unsupported compact version: ${version}.` }
  }

  const indexWidth = bytes[1]!
  if (indexWidth !== 1 && indexWidth !== 2) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Invalid index width in header.' }
  }

  const storedHash = (
    ((bytes[2]! << 24) >>> 0)
    | (bytes[3]! << 16)
    | (bytes[4]! << 8)
    | bytes[5]!
  ) >>> 0

  const sortedKeys = getSortedKeys(validKeys)
  const expectedHash = computeCatalogHash(sortedKeys)
  if (storedHash !== expectedHash) {
    return {
      ok: false,
      importedCount: 0,
      skippedCount: 0,
      format: 'compact',
      error: 'Compact code does not match the current item catalog. Export/import as JSON to migrate across updates.'
    }
  }

  let pos = 6
  const counts: number[] = []
  for (let i = 0; i < TIERS.length; i++) {
    const read = readVarint(bytes, pos)
    if (!read) {
      return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Corrupted tier length header.' }
    }
    counts.push(read.value)
    pos = read.nextOffset
  }

  const totalItems = counts.reduce((sum, n) => sum + n, 0)
  const expectedEnd = pos + totalItems * indexWidth
  if (bytes.length !== expectedEnd) {
    return { ok: false, importedCount: 0, skippedCount: 0, format: 'compact', error: 'Compact payload length mismatch.' }
  }

  const tiers = createEmptyTiers()
  const seen = new Set<string>()
  let importedCount = 0
  let skippedCount = 0

  for (let t = 0; t < TIERS.length; t++) {
    const tier = TIERS[t]!
    const count = counts[t]!
    for (let i = 0; i < count; i++) {
      const idx = indexWidth === 1
        ? bytes[pos]!
        : (bytes[pos]! << 8) | bytes[pos + 1]!
      pos += indexWidth
      const key = sortedKeys[idx]
      if (!key || seen.has(key)) {
        skippedCount++
        continue
      }
      seen.add(key)
      tiers[tier].push(key)
      importedCount++
    }
  }

  return { ok: true, tiers, importedCount, skippedCount, format: 'compact' }
}

export function parseTierListInput(
  raw: string,
  validKeys: ReadonlySet<string>
): TierListImportResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, importedCount: 0, skippedCount: 0, error: 'Input is empty.' }
  }
  if (trimmed.startsWith(TIER_LIST_COMPACT_PREFIX)) {
    return decodeTierListCompact(trimmed, validKeys)
  }
  const result = parseTierListJson(trimmed, validKeys)
  return { ...result, format: 'json' }
}

export function createEmptyTiers(): TierPlacements {
  return {
    S: [],
    A: [],
    B: [],
    C: [],
    D: []
  }
}

export function sanitizeTiers(
  raw: unknown,
  validKeys: ReadonlySet<string>
): { tiers: TierPlacements; importedCount: number; skippedCount: number } {
  const tiers = createEmptyTiers()
  const seen = new Set<string>()
  let importedCount = 0
  let skippedCount = 0

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { tiers, importedCount, skippedCount }
  }

  const record = raw as Record<string, unknown>
  for (const tier of TIERS) {
    const arr = record[tier]
    if (!Array.isArray(arr)) continue
    for (const entry of arr) {
      if (typeof entry !== 'string' || !validKeys.has(entry) || seen.has(entry)) {
        skippedCount++
        continue
      }
      seen.add(entry)
      tiers[tier].push(entry)
      importedCount++
    }
  }

  return { tiers, importedCount, skippedCount }
}

export function placeItemInTiers(
  current: TierPlacements,
  key: string,
  targetTier: TierId,
  targetIndex?: number
): TierPlacements {
  const next = createEmptyTiers()
  for (const tier of TIERS) {
    next[tier] = current[tier].filter(k => k !== key)
  }

  const dest = next[targetTier]
  const idx = targetIndex === undefined
    ? dest.length
    : Math.max(0, Math.min(targetIndex, dest.length))
  dest.splice(idx, 0, key)
  return next
}

export function unrankItemFromTiers(
  current: TierPlacements,
  key: string
): TierPlacements {
  const next = createEmptyTiers()
  for (const tier of TIERS) {
    next[tier] = current[tier].filter(k => k !== key)
  }
  return next
}

export function serializeTierList(tiers: TierPlacements): string {
  return JSON.stringify(
    {
      version: 1,
      tiers: {
        S: [...tiers.S],
        A: [...tiers.A],
        B: [...tiers.B],
        C: [...tiers.C],
        D: [...tiers.D]
      }
    },
    null,
    2
  )
}

export function parseTierListJson(
  raw: string,
  validKeys: ReadonlySet<string>
): TierListImportResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, importedCount: 0, skippedCount: 0, error: 'JSON input is empty.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    return {
      ok: false,
      importedCount: 0,
      skippedCount: 0,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON.'
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      importedCount: 0,
      skippedCount: 0,
      error: 'Expected a JSON object with tier arrays.'
    }
  }

  const obj = parsed as Record<string, unknown>
  const source = obj.tiers && typeof obj.tiers === 'object' && !Array.isArray(obj.tiers)
    ? obj.tiers
    : obj

  const hasAnyTierArray = TIERS.some(tier => Array.isArray((source as Record<string, unknown>)[tier]))
  if (!hasAnyTierArray) {
    return {
      ok: false,
      importedCount: 0,
      skippedCount: 0,
      error: 'No valid S/A/B/C/D tier arrays found.'
    }
  }

  const { tiers, importedCount, skippedCount } = sanitizeTiers(source, validKeys)
  return { ok: true, tiers, importedCount, skippedCount }
}

function loadInitialTiers(validKeys: ReadonlySet<string>): TierPlacements {
  if (typeof window === 'undefined') return createEmptyTiers()
  try {
    const raw = window.localStorage.getItem(TIER_LIST_STORAGE_KEY)
    if (!raw) return createEmptyTiers()
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyTiers()
    }
    const obj = parsed as Record<string, unknown>
    const source = obj.tiers && typeof obj.tiers === 'object' && !Array.isArray(obj.tiers)
      ? obj.tiers
      : obj
    return sanitizeTiers(source, validKeys).tiers
  } catch {
    return createEmptyTiers()
  }
}

export function useTierListState(validKeys: ReadonlySet<string>) {
  const tiers = ref<TierPlacements>(loadInitialTiers(validKeys))

  watch(
    tiers,
    (val) => {
      if (typeof window === 'undefined') return
      try {
        window.localStorage.setItem(TIER_LIST_STORAGE_KEY, serializeTierList(val))
      } catch {
        // Ignore storage quota errors in dev tool
      }
    },
    { deep: true }
  )

  const rankedKeySet = computed<Set<string>>(() => {
    const set = new Set<string>()
    for (const tier of TIERS) {
      for (const key of tiers.value[tier]) set.add(key)
    }
    return set
  })

  const totalRankedCount = computed(() => rankedKeySet.value.size)

  function getItemTier(key: string): TierId | null {
    for (const tier of TIERS) {
      if (tiers.value[tier].includes(key)) return tier
    }
    return null
  }

  function placeItem(key: string, targetTier: TierId, targetIndex?: number) {
    if (!validKeys.has(key)) return
    const currentTier = getItemTier(key)
    const currentIdx = currentTier ? tiers.value[currentTier].indexOf(key) : -1
    if (currentTier === targetTier) {
      const clampedTarget = targetIndex === undefined
        ? tiers.value[targetTier].length - 1
        : Math.max(0, Math.min(targetIndex, tiers.value[targetTier].length - 1))
      if (currentIdx === clampedTarget) return
    }
    tiers.value = placeItemInTiers(tiers.value, key, targetTier, targetIndex)
  }

  function unrankItem(key: string) {
    if (!rankedKeySet.value.has(key)) return
    tiers.value = unrankItemFromTiers(tiers.value, key)
  }

  function clearAll() {
    tiers.value = createEmptyTiers()
  }

  function exportJson(): string {
    return serializeTierList(tiers.value)
  }

  function exportCompact(): string {
    return encodeTierListCompact(tiers.value, validKeys)
  }

  function importJson(raw: string): TierListImportResult {
    const result = parseTierListInput(raw, validKeys)
    if (result.ok && result.tiers) {
      tiers.value = result.tiers
    }
    return result
  }

  return {
    tiers,
    rankedKeySet,
    totalRankedCount,
    getItemTier,
    placeItem,
    unrankItem,
    clearAll,
    exportJson,
    exportCompact,
    importJson
  }
}
