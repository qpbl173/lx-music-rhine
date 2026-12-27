// Tiny bridge between the persistent unified 3D stage (RhineStage.vue) and the
// detail overlay / viewer (RhinePlayDetail.vue) without importing three.js into
// the sync main chunk.
import type { ArchiveTrackInfo } from './three/label'
import type { DecryptionFrame } from './three/decryption'
import type { RhineQuality } from './theme'

export interface DetailOverlayRefs {
  root: SVGElement | null
  line: SVGPathElement | null
  marks: SVGRectElement[]
  point: SVGCircleElement | null
  text: HTMLElement | null
  textValue: HTMLElement | null
}

export interface UnifiedStageHandle {
  setMode: (mode: 'overview' | 'detail') => void
  restartDecryption: () => void
  setHeroTrack: (info: ArchiveTrackInfo) => void
  setSelection: (lane: number, row: number) => void
  stepSelection: (dLane: number, dRow: number) => void
  setColumnPeriods: (periods: number[]) => void
  setPlayingSlot: (lane: number | null, slot: number | null) => void
  setQuality: (preset: RhineQuality) => void
  setDetailOverlay: (overlay: DetailOverlayRefs | null) => void
  setTheme: (theme: 'light' | 'dark') => void
  setPaused: (paused: boolean) => void
  isReady: () => boolean
}

type FrameListener = (frame: DecryptionFrame, detail: number) => void

let current: UnifiedStageHandle | null = null
const frameListeners = new Set<FrameListener>()

export function setUnifiedStageHandle(handle: UnifiedStageHandle | null) {
  if (current === handle) return
  current = handle
}

export function getUnifiedStageHandle(): UnifiedStageHandle | null {
  return current
}

export function emitUnifiedStageFrame(frame: DecryptionFrame, detail: number) {
  frameListeners.forEach((listener) => {
    try { listener(frame, detail) } catch (error) { console.error('[rhine] stage frame listener failed', error) }
  })
}

export function onUnifiedStageFrame(listener: FrameListener) {
  frameListeners.add(listener)
  return () => { frameListeners.delete(listener) }
}

export interface StageAnchor {
  /** Screen-space (window pixels) position for the focus callout. */
  x: number
  y: number
}

type AnchorListener = (anchor: StageAnchor | null) => void
const anchorListeners = new Set<AnchorListener>()

export function emitStageAnchor(anchor: StageAnchor | null) {
  anchorListeners.forEach((listener) => {
    try { listener(anchor) } catch { /* ignore */ }
  })
}

export function onStageAnchor(listener: AnchorListener) {
  anchorListeners.add(listener)
  return () => { anchorListeners.delete(listener) }
}

export interface HoverTagPayload {
  x: number
  y: number
  lane: number
  slot: number
}

type HoverTagListener = (payload: HoverTagPayload | null) => void
const hoverTagListeners = new Set<HoverTagListener>()

export function emitHoverTag(payload: HoverTagPayload | null) {
  hoverTagListeners.forEach((listener) => {
    try { listener(payload) } catch { /* ignore */ }
  })
}

export function onHoverTag(listener: HoverTagListener) {
  hoverTagListeners.add(listener)
  return () => { hoverTagListeners.delete(listener) }
}
