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
  const W = canvas.width
  const H = canvas.height
  const ink = '#1d2223'
  const muted = '#5c5d55'
  ctx.save()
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

export async function loadCover(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null)
  let task = coverCache.get(url)
  if (!task) {
    task = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.decoding = 'async'
      img.onload = () => { resolve(img) }
      img.onerror = () => { resolve(null) }
      img.src = url
    })
    coverCache.set(url, task)
  }
  return task
}
