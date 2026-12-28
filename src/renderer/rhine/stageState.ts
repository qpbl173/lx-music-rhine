// Cross-component UI state for Phase 3B: the persistent unified 3D stage, the
// ARCHIVE INDEX 2D drawer, and document-level stage attributes used by CSS.
import { reactive, computed, watch } from '@common/utils/vueTools'
import { isShowPlayerDetail } from '@renderer/store/player/state'
import { rhineState } from './theme'

export type DrawerPhase = 'closed' | 'opening' | 'open' | 'closing'
export type BootMode = 'none' | 'strip' | 'full'

const DRAWER_CLOSE_MS = 200

export const stageUI = reactive({
  drawerPhase: 'closed' as DrawerPhase,
  drawerPath: '',
  drawerNonce: 0,
  focusSearch: false,
  viewerOpen: false,
  fallback2d: false,
  fallbackNotice: '',
  reloadNonce: 0,
  stageReady: false,
  // 3D stage mount/dispose mutex: locks perf2d / return-3D controls to prevent
  // overlapping WebGL2 context creation while a stage transition is in flight.
  stageTransitioning: false,
  bootMode: 'none' as BootMode,
  bootNonce: 0,
})

export const STAGE_SWITCH_DEBOUNCE_MS = 500
let stageSwitchDebounceTimer = 0

/**
 * Hold the reactive stage transition lock for the full 500ms switch-debounce
 * window when perf2d unmounts the 3D stage (and no mountStage() will run).
 */
export function startStageSwitchDebounce() {
  if (stageUI.stageTransitioning) return
  if (stageSwitchDebounceTimer) window.clearTimeout(stageSwitchDebounceTimer)
  stageUI.stageTransitioning = true
  stageSwitchDebounceTimer = window.setTimeout(() => {
    stageSwitchDebounceTimer = 0
    stageUI.stageTransitioning = false
  }, STAGE_SWITCH_DEBOUNCE_MS)
}

export function clearStageSwitchDebounce() {
  if (!stageSwitchDebounceTimer) return
  window.clearTimeout(stageSwitchDebounceTimer)
  stageSwitchDebounceTimer = 0
  stageUI.stageTransitioning = false
}

export function triggerBootStrip() {
  stageUI.bootMode = 'strip'
  stageUI.bootNonce++
}

export function triggerFullBootReplay() {
  stageUI.bootMode = 'full'
  stageUI.bootNonce++
}

export function clearBootOverlay() {
  stageUI.bootMode = 'none'
}

export const drawerOpen = computed(() => stageUI.drawerPhase !== 'closed')

let openTimer = 0
let closeTimer = 0
let closeCallback: (() => void) | null = null

export function openArchiveDrawer(path = '', focusSearch = false) {
  if (closeTimer) {
    window.clearTimeout(closeTimer)
    closeTimer = 0
  }
  closeCallback = null
  if (path) {
    stageUI.drawerPath = path
    stageUI.drawerNonce++
    stageUI.focusSearch = focusSearch
  } else if (focusSearch) {
    stageUI.focusSearch = true
  }
  if (stageUI.drawerPhase === 'open' || stageUI.drawerPhase === 'opening') return
  stageUI.drawerPhase = 'opening'
  if (openTimer) window.clearTimeout(openTimer)
  openTimer = window.setTimeout(() => {
    openTimer = 0
    if (stageUI.drawerPhase === 'opening') stageUI.drawerPhase = 'open'
  }, 32)
}

export function closeArchiveDrawer(then?: () => void) {
  if (then) closeCallback = then
  if (stageUI.drawerPhase === 'closed') {
    const cb = closeCallback
    closeCallback = null
    cb?.()
    return
  }
  if (openTimer) {
    window.clearTimeout(openTimer)
    openTimer = 0
  }
  if (stageUI.drawerPhase === 'closing') return
  stageUI.drawerPhase = 'closing'
  if (closeTimer) window.clearTimeout(closeTimer)
  closeTimer = window.setTimeout(() => {
    closeTimer = 0
    stageUI.drawerPhase = 'closed'
    stageUI.focusSearch = false
    const cb = closeCallback
    closeCallback = null
    cb?.()
  }, DRAWER_CLOSE_MS)
}

export function toggleArchiveDrawer() {
  if (drawerOpen.value) closeArchiveDrawer()
  else openArchiveDrawer()
}

export function triggerStageFallback(message: string) {
  stageUI.fallback2d = true
  stageUI.fallbackNotice = message
  stageUI.viewerOpen = false
  stageUI.stageReady = false
}

export function retryStage3d() {
  stageUI.fallback2d = false
  stageUI.fallbackNotice = ''
  stageUI.reloadNonce++
}

function applyStageDom() {
  const root = document.documentElement
  if (!rhineState.enabled) {
    delete root.dataset.rhineStage
    delete root.dataset.rhineDrawer
    return
  }
  let stage: 'overview' | 'detail' | 'drawer' | 'fixed2d' | 'perf2d' = 'overview'
  if (rhineState.perf2d) stage = 'perf2d'
  else if (rhineState.fixed2d) stage = 'fixed2d'
  else if (drawerOpen.value) stage = 'drawer'
  else if (isShowPlayerDetail.value) stage = 'detail'
  root.dataset.rhineStage = stage
  if (stage === 'drawer') root.dataset.rhineDrawer = stageUI.drawerPhase
  else delete root.dataset.rhineDrawer
}

watch(
  () => rhineState.perf2d,
  (perf2d, prevPerf2d) => {
    // Entering pure 2D unmounts <RhineStage>; hold the lock for 500ms so the
    // return-to-3D control cannot be spammed before the WebGL stage is rebuilt.
    if (perf2d && !prevPerf2d) startStageSwitchDebounce()
    else if (!perf2d && prevPerf2d) clearStageSwitchDebounce()
  },
  { flush: 'sync' },
)

watch(
  () => [rhineState.enabled, rhineState.perf2d, rhineState.fixed2d, isShowPlayerDetail.value, stageUI.drawerPhase],
  () => { applyStageDom() },
  { flush: 'sync', immediate: true },
)
