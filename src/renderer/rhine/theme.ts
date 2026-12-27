// Rhine theme state for LX. Only localStorage keys prefixed `rhine.` are used;
// no LX setting keys (src/common/defaultSetting.ts) are read or written.
import { reactive, watch } from '@common/utils/vueTools'

export type RhineAppearance = 'light' | 'dark'

const KEY_ENABLED = 'rhine.enabled'
const KEY_APPEARANCE = 'rhine.appearance'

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

// Defaults (approved D1 / E1): Rhine ON, dark theme.
export const rhineState = reactive({
  enabled: readStorage(KEY_ENABLED) !== '0',
  appearance: (readStorage(KEY_APPEARANCE) === 'light' ? 'light' : 'dark') as RhineAppearance,
})

export function applyRhineDom() {
  const root = document.documentElement
  if (rhineState.enabled) root.setAttribute('data-rhine', rhineState.appearance)
  else root.removeAttribute('data-rhine')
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

watch(() => [rhineState.enabled, rhineState.appearance], () => {
  writeStorage(KEY_ENABLED, rhineState.enabled ? '1' : '0')
  writeStorage(KEY_APPEARANCE, rhineState.appearance)
  applyRhineDom()
}, { flush: 'sync' })

/** Call once before mounting the app (see src/renderer/main.ts). */
export function initRhineTheme() {
  applyRhineDom()
}
