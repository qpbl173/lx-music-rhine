import type { DecryptionFrame } from '../three/decryption'

interface Cover {
  window: HTMLElement
  ink: HTMLElement
  order: number
}

const DECRYPT_DURATION = 0.95
const HARD_FALLBACK_MS = 1400
const SETTLE_ON_BLUR_SECONDS = 0.58

/**
 * Decorative redaction bars over the archive document text, revealed line by
 * line once the frosted glass starts turning clear (clarity > 0).
 * Ported from RhineLabUI `document-decryption.ts` (MIT, LBEILC), extended with
 * an independent clock + hard 1.4s fallback so a paused WebGL loop (window
 * blur, visibility change, dropped frame) can never strand a black bar on text.
 */
export class DocumentDecryption {
  private root: HTMLElement | null = null
  private covers: Cover[] = []
  private started: number | null = null
  private progress = 0
  private reduced = false
  private tickTimer = 0
  private hardTimer = 0
  private listenersBound = false

  reset(root: HTMLElement, clear: boolean) {
    this.clearTimers()
    this.remove()
    this.root = root
    this.started = null
    this.progress = clear ? 1 : 0
    this.reduced = false
    this.bindWindowSettle()
    this.refresh()
    if (clear) this.remove()
  }

  refresh() {
    this.remove()
    if (!this.root || this.progress === 1) return
    const targets = this.root.querySelectorAll<HTMLElement>(
      'h2, .detail-title-cn, .metadata dd, .tab-panel p, .research-notes li, .log-row',
    )
    targets.forEach((target) => {
      target.classList.add('document-redacted')
      const bounds = target.getBoundingClientRect()
      const scale = bounds.width / target.offsetWidth
      if (!scale || !Number.isFinite(scale)) return
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
      const lines: Array<{ x: number, y: number, right: number, bottom: number }> = []
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue
          const x = (rect.left - bounds.left) / scale
          const y = (rect.top - bounds.top) / scale
          const right = (rect.right - bounds.left) / scale
          const bottom = (rect.bottom - bounds.top) / scale
          const line = lines.find((entry) => Math.abs(entry.y - y) < 6)
          if (line) {
            line.x = Math.min(line.x, x)
            line.y = Math.min(line.y, y)
            line.right = Math.max(line.right, right)
            line.bottom = Math.max(line.bottom, bottom)
          } else lines.push({ x, y, right, bottom })
        }
      }
      for (const line of lines) {
        const win = document.createElement('span')
        win.className = 'document-redaction-window'
        win.setAttribute('aria-hidden', 'true')
        const left = Math.max(0, line.x - 1)
        const right = Math.min(target.clientWidth, line.right + 1)
        win.style.cssText = `left:${left}px;top:${line.y - 1}px;width:${right - left}px;height:${line.bottom - line.y + 2}px`
        const ink = document.createElement('span')
        ink.className = 'document-redaction-ink'
        win.append(ink)
        target.append(win)
        this.covers.push({ window: win, ink, order: this.covers.length })
      }
    })
    this.paint()
  }

  /** `now` is in seconds (performance.now() / 1000). */
  update(now: number, frame: DecryptionFrame, reduced: boolean) {
    if (!this.root || this.progress === 1) return
    this.reduced = reduced
    if (reduced) {
      this.finish()
      return
    }
    if (this.started === null && frame.clarity > 0) this.start(now)
    if (this.started !== null) this.advance(now)
  }

  /**
   * Called from window blur/focus. If the reveal has already had time to play
   * (or the clock says it is done), snap it closed immediately so returning to
   * the window never shows a half-erased bar.
   */
  settle(now = performance.now() / 1000) {
    if (!this.root || this.progress === 1 || this.started === null) return
    if (now - this.started >= SETTLE_ON_BLUR_SECONDS) this.finish()
  }

  finish() {
    this.progress = 1
    this.clearTimers()
    this.remove()
  }

  destroy() {
    this.clearTimers()
    this.unbindWindowSettle()
    this.remove()
    this.root = null
    this.started = null
  }

  private start(now: number) {
    this.started = now
    this.clearTimers()
    // Independent lightweight advance: survives a paused WebGL rAF loop.
    this.tickTimer = window.setInterval(() => {
      this.advance(performance.now() / 1000)
    }, 40)
    // Hard safety net: never allow redaction bars to outlive 1.4s.
    this.hardTimer = window.setTimeout(() => { this.finish() }, HARD_FALLBACK_MS)
  }

  private advance(now: number) {
    if (this.started === null || this.progress === 1) return
    this.progress = Math.min(1, Math.max(0, (now - this.started) / DECRYPT_DURATION))
    if (this.progress >= 1 || this.reduced) this.finish()
    else this.paint()
  }

  private clearTimers() {
    if (this.tickTimer) {
      window.clearInterval(this.tickTimer)
      this.tickTimer = 0
    }
    if (this.hardTimer) {
      window.clearTimeout(this.hardTimer)
      this.hardTimer = 0
    }
  }

  private readonly onWindowSettle = () => { this.settle() }
  private bindWindowSettle() {
    if (this.listenersBound) return
    this.listenersBound = true
    window.addEventListener('blur', this.onWindowSettle)
    window.addEventListener('focus', this.onWindowSettle)
  }

  private unbindWindowSettle() {
    if (!this.listenersBound) return
    this.listenersBound = false
    window.removeEventListener('blur', this.onWindowSettle)
    window.removeEventListener('focus', this.onWindowSettle)
  }

  private paint() {
    const count = Math.max(1, this.covers.length - 1)
    for (const cover of this.covers) {
      const delay = (cover.order / count) * 0.22
      const t = Math.min(1, Math.max(0, (this.progress - delay) / 0.78))
      const eased = t < 0.2
        ? 0.4 * Math.pow(t / 0.2, 2)
        : 1 - 0.6 * Math.pow((1 - t) / 0.8, 16 / 3)
      cover.ink.style.transform = `translateX(${eased * 101}%)`
    }
  }

  private remove() {
    for (const cover of this.covers) cover.window.remove()
    this.covers = []
    this.root?.querySelectorAll('.document-redacted').forEach(el => { el.classList.remove('document-redacted') })
  }
}
