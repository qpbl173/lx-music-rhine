export interface ArchiveTrackInfo {
  index: number
  name: string
  singer: string
  album: string
  source: string
  coverUrl?: string | null
}

const FONT = '"MiSans", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif'

export function archiveNumber(index: number) {
  return String(Math.max(1, Math.round(index))).padStart(3, '0')
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let value = text
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1)
  return `${value}…`
}

export type CoverSource = HTMLImageElement | ImageBitmap

function isCoverReady(cover?: CoverSource | null): cover is CoverSource {
  if (!cover) return false
  if (typeof ImageBitmap !== 'undefined' && cover instanceof ImageBitmap) {
    return cover.width > 0 && cover.height > 0
  }
  const img = cover as HTMLImageElement
  return img.complete && img.naturalWidth > 0
}

function getCoverDimensions(cover: CoverSource): { width: number, height: number } {
  if (typeof ImageBitmap !== 'undefined' && cover instanceof ImageBitmap) {
    return { width: cover.width, height: cover.height }
  }
  const img = cover as HTMLImageElement
  return { width: img.naturalWidth, height: img.naturalHeight }
}

export function drawArchiveLabel(
  canvas: HTMLCanvasElement,
  info: ArchiveTrackInfo,
  cover?: CoverSource | null,
  fastMode = false,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = 1024
  const H = 440
  const ink = '#1d2223'
  const muted = '#5c5d55'
  ctx.save()
  ctx.scale(canvas.width / W, canvas.height / H)
  ctx.fillStyle = '#e5e2d9'
  ctx.fillRect(0, 0, W, H)
  // Paper grain lines (skipped in overview fastMode)
  if (!fastMode) {
    ctx.fillStyle = 'rgba(29,34,35,0.035)'
    for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 1)
  }

  ctx.fillStyle = ink
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 68px ${FONT}`
  ctx.fillText('RHINE LAB, LLC.', 24, 104)
  ctx.font = `500 27px ${FONT}`
  ctx.fillText('INTERNAL DATABASE', 28, 148)

  // Right hand INFO block
  ctx.textAlign = 'right'
  ctx.font = `700 34px ${FONT}`
  ctx.fillText('INFO', W - 26, 96)
  ctx.font = `500 22px ${FONT}`
  ctx.fillStyle = muted
  ctx.fillText('AUDIO / ARCHIVE', W - 26, 132)
  ctx.textAlign = 'left'

  // Hairline
  ctx.fillStyle = 'rgba(29,34,35,0.5)'
  ctx.fillRect(26, 168, W - 52, 2)

  // Archive number
  ctx.fillStyle = ink
  ctx.font = `700 112px ${FONT}`
  const num = `NO.${archiveNumber(info.index)}`
  ctx.fillText(num, 20, 310)

  // Song title + artist
  ctx.font = `700 33px ${FONT}`
  ctx.fillText(fitText(ctx, info.name || 'UNTITLED ARCHIVE', 600), 26, 360)
  ctx.font = `500 25px ${FONT}`
  ctx.fillStyle = muted
  ctx.fillText(fitText(ctx, info.singer || 'UNKNOWN SOURCE', 600), 26, 398)

  // Cover print layer (subdued warm wash — avoids expensive CPU ctx.filter)
  const cx = W - 200
  const cy = 184
  const size = 154
  if (isCoverReady(cover)) {
    try {
      ctx.save()
      ctx.globalAlpha = 0.72
      ctx.drawImage(cover, cx, cy, size, size)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(229, 226, 217, 0.38)'
      ctx.fillRect(cx, cy, size, size)
      ctx.restore()
    } catch {}
  } else {
    ctx.strokeStyle = 'rgba(29,34,35,0.55)'
    ctx.lineWidth = 2
    ctx.strokeRect(cx, cy, size, size)
    ctx.fillStyle = ink
    ctx.font = `700 44px ${FONT}`
    ctx.textAlign = 'center'
    ctx.fillText('RL', cx + size / 2, cy + 74)
    ctx.font = `500 22px ${FONT}`
    ctx.fillText('ARCHIVE', cx + size / 2, cy + 112)
    ctx.textAlign = 'left'
  }
  ctx.strokeStyle = 'rgba(29,34,35,0.34)'
  ctx.lineWidth = 2
  ctx.strokeRect(cx, cy, size, size)

  // Bottom-right micro caption
  ctx.fillStyle = muted
  ctx.font = `500 21px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(`SOURCE / ${(info.source || 'LX').toUpperCase()}`, W - 26, 402)
  ctx.textAlign = 'left'

  // Bottom baseline
  ctx.fillStyle = 'rgba(29,34,35,0.72)'
  ctx.fillRect(26, 418, W - 52, 2)
  ctx.restore()
}

const coverCache = new Map<string, Promise<HTMLImageElement | null>>()
const coverLoaded = new Map<string, HTMLImageElement | null>()

const PREVIEW_LRU_MAX = 48
const previewCache = new Map<string, Promise<CoverSource | null>>()
const previewLoaded = new Map<string, CoverSource | null>()

function touchPreviewLru(url: string, value: CoverSource | null) {
  if (previewLoaded.has(url)) previewLoaded.delete(url)
  previewLoaded.set(url, value)
  while (previewLoaded.size > PREVIEW_LRU_MAX) {
    const oldestKey = previewLoaded.keys().next().value
    if (oldestKey === undefined) break
    const evicted = previewLoaded.get(oldestKey)
    previewLoaded.delete(oldestKey)
    previewCache.delete(oldestKey)
    if (evicted && typeof ImageBitmap !== 'undefined' && evicted instanceof ImageBitmap) {
      try { evicted.close() } catch { /* already closed */ }
    }
  }
}

export function getCachedCoverPreview(url?: string | null): CoverSource | null | undefined {
  if (!url) return null
  if (!previewLoaded.has(url)) return undefined
  const value = previewLoaded.get(url) ?? null
  touchPreviewLru(url, value)
  return value
}

export function getCachedCover(url?: string | null): HTMLImageElement | null | undefined {
  if (!url) return null
  return coverLoaded.has(url) ? (coverLoaded.get(url) ?? null) : undefined
}

function upgradeCoverUrl(url: string): string | null {
  // Kuwo low-res album covers: /star/albumcover/120/ -> /500/
  if (/star\/albumcover\/(100|120|150|240)\//i.test(url)) {
    return url.replace(/star\/albumcover\/(100|120|150|240)\//i, 'star/albumcover/500/')
  }
  // NetEase low-res thumbnails: ?param=130y130 -> ?param=1000y1000
  if (/[?&]param=\d+y\d+/i.test(url)) {
    const upgraded = url.replace(/([?&]param=)\d+y\d+/i, '$11000y1000')
    return upgraded !== url ? upgraded : null
  }
  return null
}

async function loadImageOnce(src: string): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      if (typeof img.decode === 'function') {
        void img.decode().catch(() => undefined).finally(() => { resolve(img) })
      } else {
        resolve(img)
      }
    }
    img.onerror = () => { resolve(null) }
    img.src = src
  })
}

/**
 * Lightweight off-main-thread preview decoder for overview drawer covers.
 * Uses the raw URL (no HD upgrade) + createImageBitmap resizing in a worker
 * thread with LRU eviction. Falls back to async Image.decode() if needed.
 */
export async function loadCoverPreview(url?: string | null): Promise<CoverSource | null> {
  if (!url) return null
  const cached = getCachedCoverPreview(url)
  if (cached !== undefined) return cached
  let task = previewCache.get(url)
  if (!task) {
    task = (async() => {
      if (typeof fetch === 'function' && typeof createImageBitmap === 'function') {
        try {
          const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
          if (res.ok) {
            const blob = await res.blob()
            const bitmap = await createImageBitmap(blob, {
              resizeWidth: 384,
              resizeHeight: 384,
              resizeQuality: 'medium',
            })
            touchPreviewLru(url, bitmap)
            return bitmap
          }
        } catch {
          // Fall through to standard Image decode path (e.g. CORS/local protocol).
        }
      }
      const img = await loadImageOnce(url)
      touchPreviewLru(url, img)
      return img
    })()
    previewCache.set(url, task)
  }
  return task
}

export async function loadCover(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null)
  if (coverLoaded.has(url)) return coverLoaded.get(url) ?? null
  let task = coverCache.get(url)
  if (!task) {
    task = (async() => {
      const hdUrl = upgradeCoverUrl(url)
      if (hdUrl && hdUrl !== url) {
        const hdImg = await loadImageOnce(hdUrl)
        if (hdImg && hdImg.naturalWidth > 0) {
          coverLoaded.set(url, hdImg)
          return hdImg
        }
      }
      const img = await loadImageOnce(url)
      coverLoaded.set(url, img)
      return img
    })()
    coverCache.set(url, task)
  }
  return task
}

/**
 * Full-bleed album-emulsion substrate. Sits inside the archival cassette behind
 * the optical rings and frosted cover: cover-fit crop, muted Rhine paper tint,
 * soft edge vignette, and a restrained top-left lab stamp. Without a cover it
 * falls back to the original warm-grey paper plate.
 */
export function drawCoverSubstrate(
  canvas: HTMLCanvasElement,
  info: ArchiveTrackInfo,
  cover?: CoverSource | null,
  fastMode = false,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width
  const H = canvas.height
  ctx.save()
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#dcd5ca'
  ctx.fillRect(0, 0, W, H)

  if (isCoverReady(cover)) {
    const { width: iw, height: ih } = getCoverDimensions(cover)
    const scale = Math.max(W / iw, H / ih)
    const dw = iw * scale
    const dh = ih * scale
    const dx = (W - dw) / 2
    const dy = (H - dh) / 2
    ctx.save()
    // Skip expensive CPU Skia ctx.filter and gradients for frosted overview previews.
    if (!fastMode) {
      try { ctx.filter = 'saturate(0.90) contrast(0.97) brightness(1.02) sepia(0.03)' } catch { /* older canvas */ }
    }
    ctx.drawImage(cover, dx, dy, dw, dh)

    if (!fastMode) ctx.filter = 'none'
    ctx.fillStyle = 'rgba(234, 229, 221, 0.10)'
    ctx.fillRect(0, 0, W, H)

    if (!fastMode) {
      // Soft top light + bottom shade: gives the flat print plate depth.
      const vertical = ctx.createLinearGradient(0, 0, 0, H)
      vertical.addColorStop(0, 'rgba(255, 252, 246, 0.08)')
      vertical.addColorStop(0.55, 'rgba(234, 229, 221, 0)')
      vertical.addColorStop(1, 'rgba(36, 31, 26, 0.18)')
      ctx.fillStyle = vertical
      ctx.fillRect(0, 0, W, H)

      // Subtle edge vignette keeps focus across the glass plate.
      const vignette = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.24, W * 0.5, H * 0.5, Math.max(W, H) * 0.66)
      vignette.addColorStop(0, 'rgba(20, 18, 15, 0)')
      vignette.addColorStop(0.75, 'rgba(20, 18, 15, 0.05)')
      vignette.addColorStop(1, 'rgba(20, 18, 15, 0.24)')
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, W, H)
    }
    ctx.restore()
  } else if (fastMode) {
    ctx.fillStyle = '#ddd5ca'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(29, 34, 35, 0.055)'
    ctx.font = `700 ${Math.round(W * 0.13)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('RHINE LAB', W * 0.5, H * 0.52)
  } else {
    // Warm grey paper plate fallback (no cover): keep it tactile, never blank.
    const paper = ctx.createLinearGradient(0, 0, W, H)
    paper.addColorStop(0, '#e4ded4')
    paper.addColorStop(0.55, '#ddd5ca')
    paper.addColorStop(1, '#d2c9bc')
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(29, 34, 35, 0.06)'
    ctx.lineWidth = 2
    for (let x = 48; x < W; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
    }
    for (let y = 48; y < H; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
    }
    ctx.fillStyle = 'rgba(29, 34, 35, 0.055)'
    ctx.font = `700 ${Math.round(W * 0.13)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('RHINE LAB', W * 0.5, H * 0.52)
    const fallbackVignette = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.68)
    fallbackVignette.addColorStop(0, 'rgba(20, 18, 15, 0)')
    fallbackVignette.addColorStop(1, 'rgba(20, 18, 15, 0.24)')
    ctx.fillStyle = fallbackVignette
    ctx.fillRect(0, 0, W, H)
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // Paper grain: fine horizontal print lines (skipped in overview fastMode).
  if (!fastMode) {
    ctx.fillStyle = 'rgba(29, 34, 35, 0.03)'
    for (let y = 0; y < H; y += 7) ctx.fillRect(0, y, W, 1)
  }

  // Plate registration frame + corner brackets.
  ctx.strokeStyle = 'rgba(236, 231, 223, 0.34)'
  ctx.lineWidth = 2
  ctx.strokeRect(W * 0.034, H * 0.048, W * 0.932, H * 0.904)
  ctx.strokeStyle = 'rgba(22, 24, 22, 0.24)'
  ctx.lineWidth = 2
  const corner = fastMode ? 12 : 26
  const x0 = W * 0.034
  const y0 = H * 0.048
  const x1 = x0 + W * 0.932
  const y1 = y0 + H * 0.904
  const bracket = (cx: number, cy: number, sx: number, sy: number) => {
    ctx.beginPath()
    ctx.moveTo(cx + sx * corner, cy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx, cy + sy * corner)
    ctx.stroke()
  }
  bracket(x0, y0, 1, 1)
  bracket(x1, y0, -1, 1)
  bracket(x0, y1, 1, -1)
  bracket(x1, y1, -1, -1)

  ctx.restore()
}
