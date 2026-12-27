// Standalone Web Audio procedural glass interaction SFX (Redline 3 compliant).
// - Zero BGM / zero external audio files.
// - Completely isolated AudioContext + GainNode; never touches core/player.
// - Default OFF; lazy-initialized only after user interaction.
import { watch } from '@common/utils/vueTools'
import { rhineState } from '../theme'

export type RhineSfxType = 'tick' | 'column' | 'open' | 'back' | 'page-open' | 'page-close' | 'confirm'

let ctx: AudioContext | null = null
let masterGain: GainNode | null = null
const lastPlayed = new Map<RhineSfxType, number>()
let visibilityBound = false

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!ctx) {
      ctx = new Ctor()
      masterGain = ctx.createGain()
      masterGain.gain.value = rhineState.sfxVolume
      masterGain.connect(ctx.destination)
    }
    if (!visibilityBound) {
      visibilityBound = true
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return
        if (document.visibilityState === 'hidden' || !rhineState.sfxEnabled || !rhineState.enabled) {
          void ctx.suspend().catch(() => {})
        }
      })
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    if (masterGain) masterGain.gain.value = Math.max(0, Math.min(1, rhineState.sfxVolume))
    return ctx
  } catch {
    return null
  }
}

function playTone(
  audio: AudioContext,
  dest: AudioNode,
  fromFreq: number,
  toFreq: number,
  peak: number,
  duration: number,
  delay = 0,
  wave: OscillatorType = 'sine',
) {
  const start = audio.currentTime + delay
  const osc = audio.createOscillator()
  const env = audio.createGain()
  osc.type = wave
  osc.frequency.setValueAtTime(fromFreq, start)
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), start + duration)

  env.gain.setValueAtTime(0, start)
  env.gain.linearRampToValueAtTime(peak, start + Math.min(0.008, duration * 0.25))
  env.gain.exponentialRampToValueAtTime(0.00001, start + duration)
  env.gain.linearRampToValueAtTime(0, start + duration + 0.012)

  osc.connect(env)
  env.connect(dest)
  osc.onended = () => {
    try {
      osc.disconnect()
      env.disconnect()
    } catch { /* ignore */ }
  }
  osc.start(start)
  osc.stop(start + duration + 0.015)
}

export function playRhineSfx(type: RhineSfxType, force = false) {
  if (!force && (!rhineState.enabled || !rhineState.sfxEnabled)) return
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  const nowMs = performance.now()
  const prev = lastPlayed.get(type) ?? 0
  if (!force && nowMs - prev < 42) return
  lastPlayed.set(type, nowMs)

  const audio = ensureContext()
  if (!audio || !masterGain) return

  const out = masterGain
  try {
    switch (type) {
      case 'tick':
        playTone(audio, out, 1680, 980, 0.08, 0.055, 0, 'triangle')
        playTone(audio, out, 2860, 1920, 0.025, 0.035, 0, 'sine')
        break
      case 'column':
        playTone(audio, out, 320, 190, 0.12, 0.11, 0, 'sine')
        playTone(audio, out, 780, 520, 0.05, 0.07, 0.012, 'triangle')
        break
      case 'open':
        playTone(audio, out, 520, 1180, 0.1, 0.16, 0, 'sine')
        playTone(audio, out, 1040, 2080, 0.045, 0.22, 0.03, 'triangle')
        break
      case 'back':
        playTone(audio, out, 840, 340, 0.1, 0.16, 0, 'sine')
        playTone(audio, out, 420, 210, 0.05, 0.14, 0.02, 'triangle')
        break
      case 'page-open':
        playTone(audio, out, 440, 880, 0.09, 0.1, 0, 'sine')
        playTone(audio, out, 660, 1320, 0.05, 0.12, 0.035, 'triangle')
        break
      case 'page-close':
        playTone(audio, out, 820, 410, 0.08, 0.095, 0, 'sine')
        playTone(audio, out, 520, 260, 0.04, 0.1, 0.02, 'triangle')
        break
      case 'confirm':
        playTone(audio, out, 980, 980, 0.085, 0.06, 0, 'sine')
        playTone(audio, out, 1470, 1470, 0.095, 0.09, 0.065, 'sine')
        break
    }
  } catch { /* silent fallback */ }
}

watch(
  () => [rhineState.enabled, rhineState.sfxEnabled, rhineState.sfxVolume],
  () => {
    if (masterGain) masterGain.gain.value = Math.max(0, Math.min(1, rhineState.sfxVolume))
    if (ctx && (!rhineState.enabled || !rhineState.sfxEnabled)) {
      void ctx.suspend().catch(() => {})
    }
  },
)
