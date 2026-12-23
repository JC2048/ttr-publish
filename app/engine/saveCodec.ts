import type { MetaSaveData } from '~/stores/useMetaStore'
import type { RunState } from '~/engine/types'

export const SAVE_FORMAT = 'ttr-save' as const
export const SAVE_CODEC_VERSION = 1 as const

export interface SavePayload {
  format: typeof SAVE_FORMAT
  version: typeof SAVE_CODEC_VERSION
  exportedAt: string
  meta: MetaSaveData
  run: RunState | null
}

export type SaveDecodeResult =
  | { ok: true; payload: SavePayload }
  | { ok: false; error: string }

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function encodeSavePayload(payload: SavePayload): string {
  const json = JSON.stringify(payload)
  return bytesToBase64(new TextEncoder().encode(json))
}

export function decodeSavePayload(encoded: string): SaveDecodeResult {
  const trimmed = encoded.trim()
  if (!trimmed) return { ok: false, error: 'Save string is empty.' }

  let json: string
  try {
    json = new TextDecoder().decode(base64ToBytes(trimmed))
  } catch {
    return { ok: false, error: 'Save string is not valid base64.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Save string does not contain valid JSON.' }
  }

  if (!isRecord(parsed)) return { ok: false, error: 'Save payload must be an object.' }
  if (parsed.format !== SAVE_FORMAT) return { ok: false, error: 'Save format is not recognized.' }
  if (parsed.version !== SAVE_CODEC_VERSION) return { ok: false, error: 'Save version is not supported.' }
  if (typeof parsed.exportedAt !== 'string') return { ok: false, error: 'Save is missing an export timestamp.' }
  if (!isRecord(parsed.meta)) return { ok: false, error: 'Save is missing meta progress.' }

  if (parsed.run !== null) {
    if (!isRecord(parsed.run) || parsed.run.version !== 1) {
      return { ok: false, error: 'Save run data is invalid.' }
    }
  }

  return {
    ok: true,
    payload: {
      format: SAVE_FORMAT,
      version: SAVE_CODEC_VERSION,
      exportedAt: parsed.exportedAt,
      meta: parsed.meta as unknown as MetaSaveData,
      run: parsed.run as RunState | null
    }
  }
}
