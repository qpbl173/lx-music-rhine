// E-002 approved helper: persists main window bounds & maximized state into an
// isolated JSON file (`userData/rhine-window-bounds.json`). Never touches LX's
// native `config_v2.json` or `src/common/defaultSetting.ts`.
import { app, screen } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

export interface RhineWindowBounds {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized?: boolean
}

const MIN_WIDTH = 828
const MIN_HEIGHT = 540
const SAVE_DEBOUNCE_MS = 300

let saveTimer: NodeJS.Timeout | null = null
let cachedBounds: RhineWindowBounds | null = null

function getBoundsPath(): string {
  return path.join(app.getPath('userData'), 'rhine-window-bounds.json')
}

function isRectSufficientlyVisible(rect: { x: number, y: number, width: number, height: number }): boolean {
  try {
    const display = screen.getDisplayMatching(rect)
    const wa = display.workArea
    const overlapW = Math.max(0, Math.min(rect.x + rect.width, wa.x + wa.width) - Math.max(rect.x, wa.x))
    const overlapH = Math.max(0, Math.min(rect.y + rect.height, wa.y + wa.height) - Math.max(rect.y, wa.y))
    return overlapW >= rect.width * 0.5 && overlapH >= rect.height * 0.5
  } catch {
    return false
  }
}

export function loadRhineWindowBounds(): RhineWindowBounds | null {
  try {
    const file = getBoundsPath()
    if (!fs.existsSync(file)) return null
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<RhineWindowBounds>
    const width = Number(raw.width)
    const height = Number(raw.height)
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < MIN_WIDTH || height < MIN_HEIGHT) {
      return null
    }
    const result: RhineWindowBounds = {
      width: Math.round(width),
      height: Math.round(height),
      isMaximized: raw.isMaximized === true,
    }
    if (typeof raw.x === 'number' && typeof raw.y === 'number' && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      const candidate = { x: Math.round(raw.x), y: Math.round(raw.y), width: result.width, height: result.height }
      if (isRectSufficientlyVisible(candidate)) {
        result.x = candidate.x
        result.y = candidate.y
      }
    }
    cachedBounds = { ...result }
    return result
  } catch {
    return null
  }
}

function writeBoundsNow(bounds: RhineWindowBounds) {
  try {
    const file = getBoundsPath()
    fs.writeFileSync(file, JSON.stringify(bounds, null, 2), 'utf-8')
  } catch { /* ignore filesystem errors */ }
}

function captureNormalBounds(win: Electron.BrowserWindow): RhineWindowBounds {
  const prev = cachedBounds ?? { width: MIN_WIDTH, height: MIN_HEIGHT, isMaximized: false }
  if (win.isMaximized()) {
    return { ...prev, isMaximized: true }
  }
  if (win.isFullScreen() || win.isMinimized()) {
    return { ...prev }
  }
  const b = win.getBounds()
  if (b.width >= MIN_WIDTH && b.height >= MIN_HEIGHT) {
    return {
      width: Math.round(b.width),
      height: Math.round(b.height),
      x: Math.round(b.x),
      y: Math.round(b.y),
      isMaximized: false,
    }
  }
  return { ...prev, isMaximized: false }
}

export function scheduleSaveRhineWindowBounds(win: Electron.BrowserWindow) {
  if (win.isDestroyed()) return
  cachedBounds = captureNormalBounds(win)
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    if (cachedBounds) writeBoundsNow(cachedBounds)
  }, SAVE_DEBOUNCE_MS)
}

export function saveRhineWindowBoundsNow(win: Electron.BrowserWindow) {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!win.isDestroyed()) {
    cachedBounds = captureNormalBounds(win)
  }
  if (cachedBounds) writeBoundsNow(cachedBounds)
}

export function syncRhineWindowPresetSize(options: Partial<Electron.Rectangle>) {
  const prev = cachedBounds ?? { width: MIN_WIDTH, height: MIN_HEIGHT, isMaximized: false }
  const next: RhineWindowBounds = { ...prev }
  if (typeof options.width === 'number' && options.width >= MIN_WIDTH) next.width = Math.round(options.width)
  if (typeof options.height === 'number' && options.height >= MIN_HEIGHT) next.height = Math.round(options.height)
  if (typeof options.x === 'number') next.x = Math.round(options.x)
  if (typeof options.y === 'number') next.y = Math.round(options.y)
  next.isMaximized = false
  cachedBounds = next
  writeBoundsNow(next)
}
