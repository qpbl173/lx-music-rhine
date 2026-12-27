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

export function drawArchiveLabel(
  canvas: HTMLCanvasElement,
  info: ArchiveTrackInfo,
  cover?: HTMLImageElement | null,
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
  // Paper grain lines
  ctx.fillStyle = 'rgba(29,34,35,0.035)'
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 1)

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

  // Cover print layer (subdued, semi-transparent — never overpowers the rings)
  const cx = W - 200
  const cy = 184
  const size = 154
  if (cover && cover.complete && cover.naturalWidth > 0) {
    try {
      ctx.save()
      ctx.filter = 'grayscale(0.45) saturate(0.6) contrast(0.96) brightness(1.03)'
      ctx.globalAlpha = 0.66
      ctx.drawImage(cover, cx, cy, size, size)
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
    img.onload = () => { resolve(img) }
    img.onerror = () => { resolve(null) }
    img.src = src
  })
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
  cover?: HTMLImageElement | null,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width
  const H = canvas.height
  ctx.save()
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#dcd5ca'
  ctx.fillRect(0, 0, W, H)

  if (cover && cover.complete && cover.naturalWidth > 0) {
    const iw = cover.naturalWidth
    const ih = cover.naturalHeight
    const scale = Math.max(W / iw, H / ih)
    const dw = iw * scale
    const dh = ih * scale
    const dx = (W - dw) / 2
    const dy = (H - dh) / 2
    ctx.save()
    // Clean full-bleed album substrate (no rings occluding it): richer color & lighter warm wash.
    try { ctx.filter = 'saturate(0.90) contrast(0.97) brightness(1.02) sepia(0.03)' } catch { /* older canvas */ }
    ctx.drawImage(cover, dx, dy, dw, dh)

    // Subtle warm paper wash so covers harmonize with RhineLabUI paper tonality without muddiness.
    ctx.filter = 'none'
    ctx.fillStyle = 'rgba(234, 229, 221, 0.10)'
    ctx.fillRect(0, 0, W, H)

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
    ctx.restore()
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
    ctx.font = `500 ${Math.round(W * 0.028)}px ${FONT}`
    ctx.fillStyle = 'rgba(29, 34, 35, 0.24)'
    ctx.fillText('INTERNAL DATABASE / PAPER PLATE', W * 0.5, H * 0.52 + W * 0.105)
    const fallbackVignette = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.68)
    fallbackVignette.addColorStop(0, 'rgba(20, 18, 15, 0)')
    fallbackVignette.addColorStop(1, 'rgba(20, 18, 15, 0.24)')
    ctx.fillStyle = fallbackVignette
    ctx.fillRect(0, 0, W, H)
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // Paper grain: fine horizontal print lines (top-left stamp removed to avoid
  // ghosting beneath the crisp 3D RhineHeroLabelPlane).
  ctx.fillStyle = 'rgba(29, 34, 35, 0.03)'
  for (let y = 0; y < H; y += 7) ctx.fillRect(0, y, W, 1)

  // Plate registration frame + corner brackets.
  ctx.strokeStyle = 'rgba(236, 231, 223, 0.34)'
  ctx.lineWidth = 2
  ctx.strokeRect(W * 0.034, H * 0.048, W * 0.932, H * 0.904)
  ctx.strokeStyle = 'rgba(22, 24, 22, 0.24)'
  ctx.lineWidth = 2
  const corner = 26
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

  // Bottom-right micro caption.
  ctx.fillStyle = 'rgba(238, 233, 225, 0.78)'
  ctx.font = `600 ${Math.round(W * 0.02)}px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(`SUBSTRATE / ${(info.source || 'LX').toUpperCase()} / ${archiveNumber(info.index)}`, W * 0.942, H * 0.928)
  ctx.textAlign = 'left'
  ctx.restore()
}
