// Rhine theme state for LX. Only localStorage keys prefixed `rhine.` are used;
// no LX setting keys (src/common/defaultSetting.ts) are read or written.
import { reactive, watch } from '@common/utils/vueTools'

export type RhineAppearance = 'light' | 'dark'
export type RhineQuality = 'performance' | 'balanced' | 'high' | 'ultra'

const KEY_ENABLED = 'rhine.enabled'
const KEY_APPEARANCE = 'rhine.appearance'
const KEY_VERSION = 'rhine.prefsVersion'
const KEY_PERF2D = 'rhine.perf2d'
const KEY_FIXED2D = 'rhine.fixed2d'
const KEY_QUALITY = 'rhine.quality'
const KEY_SFX_ENABLED = 'rhine.sfxEnabled'
const KEY_SFX_VOLUME = 'rhine.sfxVolume'
const KEY_BOOT_STRIP = 'rhine.bootStrip'
// Phase 3A (D2): default appearance flipped to warm-paper light.
const PREFS_VERSION = '3a'

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch { /* storage unavailable: keep in-memory only */ }
}

function readQuality(): RhineQuality {
  const raw = readStorage(KEY_QUALITY)
  if (raw === 'performance' || raw === 'balanced' || raw === 'high' || raw === 'ultra') return raw
  return 'high'
}

function readVolume(): number {
  const raw = readStorage(KEY_SFX_VOLUME)
  const parsed = raw === null ? NaN : Number(raw)
  if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed))
  return 0.55
}

if (readStorage(KEY_VERSION) !== PREFS_VERSION) {
  writeStorage(KEY_APPEARANCE, 'light')
  writeStorage(KEY_VERSION, PREFS_VERSION)
}

// Defaults (approved D2 / E1 / Phase 5B): Rhine ON, light theme, high quality, SFX OFF, boot strip ON.
export const rhineState = reactive({
  enabled: readStorage(KEY_ENABLED) !== '0',
  appearance: (readStorage(KEY_APPEARANCE) === 'dark' ? 'dark' : 'light') as RhineAppearance,
  // A2: one-click pure-2D / super-performance downgrade (no WebGL context).
  perf2d: readStorage(KEY_PERF2D) === '1',
  // Phase 3B: pin the full LX 2D library shell instead of the 3D archive array.
  fixed2d: readStorage(KEY_FIXED2D) === '1',
  // Phase 5B: 4-tier 3D quality preset (hot-switchable without restart).
  quality: readQuality(),
  // Phase 5B (Redline 3): isolated Web Audio glass SFX, default OFF, zero BGM.
  sfxEnabled: readStorage(KEY_SFX_ENABLED) === '1',
  sfxVolume: readVolume(),
  // Phase 5B (Decision C1): <=1.5s compact HUD boot strip on startup.
  bootStrip: readStorage(KEY_BOOT_STRIP) !== '0',
})

export function applyRhineDom() {
  const root = document.documentElement
  if (rhineState.enabled) root.setAttribute('data-rhine', rhineState.appearance)
  else root.removeAttribute('data-rhine')
  if (rhineState.enabled && rhineState.perf2d) root.setAttribute('data-rhine-perf', '2d')
  else root.removeAttribute('data-rhine-perf')
  if (rhineState.enabled && rhineState.fixed2d) root.setAttribute('data-rhine-fixed2d', '1')
  else root.removeAttribute('data-rhine-fixed2d')
}

export function setRhineFixed2d(value: boolean) {
  rhineState.fixed2d = value
}

export function toggleRhineFixed2d() {
  rhineState.fixed2d = !rhineState.fixed2d
}

export function setRhinePerf2d(value: boolean) {
  rhineState.perf2d = value
}

export function toggleRhinePerf2d() {
  rhineState.perf2d = !rhineState.perf2d
}

export function setRhineEnabled(enabled: boolean) {
  rhineState.enabled = enabled
}

export function setRhineAppearance(appearance: RhineAppearance) {
  rhineState.appearance = appearance
}

export function setRhineQuality(quality: RhineQuality) {
  rhineState.quality = quality
}

export function setRhineSfxEnabled(enabled: boolean) {
  rhineState.sfxEnabled = enabled
}

export function setRhineSfxVolume(volume: number) {
  rhineState.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.55))
}

export function setRhineBootStrip(enabled: boolean) {
  rhineState.bootStrip = enabled
}

export function toggleRhineEnabled() {
  rhineState.enabled = !rhineState.enabled
}

export function toggleRhineAppearance() {
  rhineState.appearance = rhineState.appearance === 'dark' ? 'light' : 'dark'
}

watch(
  () => [
    rhineState.enabled,
    rhineState.appearance,
    rhineState.perf2d,
    rhineState.fixed2d,
    rhineState.quality,
    rhineState.sfxEnabled,
    rhineState.sfxVolume,
    rhineState.bootStrip,
  ],
  () => {
    writeStorage(KEY_ENABLED, rhineState.enabled ? '1' : '0')
    writeStorage(KEY_APPEARANCE, rhineState.appearance)
    writeStorage(KEY_PERF2D, rhineState.perf2d ? '1' : '0')
    writeStorage(KEY_FIXED2D, rhineState.fixed2d ? '1' : '0')
    writeStorage(KEY_QUALITY, rhineState.quality)
    writeStorage(KEY_SFX_ENABLED, rhineState.sfxEnabled ? '1' : '0')
    writeStorage(KEY_SFX_VOLUME, String(rhineState.sfxVolume.toFixed(2)))
    writeStorage(KEY_BOOT_STRIP, rhineState.bootStrip ? '1' : '0')
    writeStorage(KEY_VERSION, PREFS_VERSION)
    applyRhineDom()
  },
  { flush: 'sync' },
)

/** Call once before mounting the app (see src/renderer/main.ts). */
export function initRhineTheme() {
  applyRhineDom()
}
