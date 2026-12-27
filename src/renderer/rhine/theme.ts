// Rhine theme state for LX. Only localStorage keys prefixed `rhine.` are used;
// no LX setting keys (src/common/defaultSetting.ts) are read or written.
import { reactive, watch } from '@common/utils/vueTools'

export type RhineAppearance = 'light' | 'dark'

const KEY_ENABLED = 'rhine.enabled'
const KEY_APPEARANCE = 'rhine.appearance'
const KEY_VERSION = 'rhine.prefsVersion'
const KEY_PERF2D = 'rhine.perf2d'
const KEY_FIXED2D = 'rhine.fixed2d'
// Phase 3A (D2): default appearance flipped to warm-paper light. Older Phase 2
// profiles get a one-off migration so the new default actually shows up; any
// manual toggle afterwards persists normally.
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

if (readStorage(KEY_VERSION) !== PREFS_VERSION) {
  writeStorage(KEY_APPEARANCE, 'light')
  writeStorage(KEY_VERSION, PREFS_VERSION)
}

// Defaults (approved D2 / E1): Rhine ON, warm-paper light theme.
export const rhineState = reactive({
  enabled: readStorage(KEY_ENABLED) !== '0',
  appearance: (readStorage(KEY_APPEARANCE) === 'dark' ? 'dark' : 'light') as RhineAppearance,
  // A2: one-click pure-2D / super-performance downgrade (no WebGL context).
  perf2d: readStorage(KEY_PERF2D) === '1',
  // Phase 3B: pin the full LX 2D library shell instead of the 3D archive array.
  fixed2d: readStorage(KEY_FIXED2D) === '1',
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

export function toggleRhineEnabled() {
  rhineState.enabled = !rhineState.enabled
}

export function toggleRhineAppearance() {
  rhineState.appearance = rhineState.appearance === 'dark' ? 'light' : 'dark'
}

watch(() => [rhineState.enabled, rhineState.appearance, rhineState.perf2d, rhineState.fixed2d], () => {
  writeStorage(KEY_ENABLED, rhineState.enabled ? '1' : '0')
  writeStorage(KEY_APPEARANCE, rhineState.appearance)
  writeStorage(KEY_PERF2D, rhineState.perf2d ? '1' : '0')
  writeStorage(KEY_FIXED2D, rhineState.fixed2d ? '1' : '0')
  writeStorage(KEY_VERSION, PREFS_VERSION)
  applyRhineDom()
}, { flush: 'sync' })

/** Call once before mounting the app (see src/renderer/main.ts). */
export function initRhineTheme() {
  applyRhineDom()
}
