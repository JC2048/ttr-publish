import { useMetaStore } from '~/stores/useMetaStore'

let sharedAudioCtx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx()
    } catch {
      return null
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

function playTone(opts: {
  freq: number
  endFreq?: number
  duration: number
  type?: OscillatorType
  volume?: number
}) {
  const metaStore = useMetaStore()
  if (metaStore.meta.muted) return
  const ctx = getCtx()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = opts.type ?? 'triangle'
  osc.frequency.setValueAtTime(opts.freq, now)
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + opts.duration)
  }

  const vol = opts.volume ?? 0.08
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(vol, now + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + opts.duration + 0.02)
}

export function useSoundEffects() {
  return {
    playPlacementClack() {
      playTone({ freq: 240, endFreq: 110, duration: 0.08, type: 'triangle', volume: 0.09 })
    },
    playScorePop(stepIndex = 0) {
      const pitch = 290 * Math.pow(1.06, Math.min(18, stepIndex))
      playTone({ freq: pitch, endFreq: pitch * 1.18, duration: 0.11, type: 'sine', volume: 0.075 })
    },
    playDamageSlam() {
      playTone({ freq: 170, endFreq: 52, duration: 0.22, type: 'sawtooth', volume: 0.09 })
    },
    playWipeThud() {
      playTone({ freq: 115, endFreq: 38, duration: 0.34, type: 'sawtooth', volume: 0.12 })
    },
    playBossIntro(isMajor = false) {
      playTone({ freq: isMajor ? 82 : 110, endFreq: isMajor ? 52 : 70, duration: 0.45, type: 'sawtooth', volume: isMajor ? 0.076 : 0.059 })
      playTone({ freq: isMajor ? 123 : 165, endFreq: isMajor ? 92 : 124, duration: 0.38, type: 'triangle', volume: isMajor ? 0.055 : 0.041 })
    },
    playBossDock() {
      playTone({ freq: 185, endFreq: 90, duration: 0.16, type: 'triangle', volume: 0.055 })
    }
  }
}
