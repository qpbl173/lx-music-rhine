import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

interface NodeRequire {
  (id: string): any
  fs?: any
}

/**
 * Reads a GLB into an ArrayBuffer. Dev serves the asset over HTTP; packaged
 * builds may run from file:// (including Windows paths with CJK characters),
 * where fetch() is unreliable — fall back to Electron's fs.promises.readFile.
 */
async function readGlbBuffer(url: string): Promise<ArrayBuffer> {
  const isFile = /^file:/i.test(url) || window.location.protocol === 'file:'
  if (isFile) {
    const req = (window as unknown as { require?: NodeRequire }).require
    if (req) {
      const fs = req.fs ?? req('fs')
      const path = req('path')
      const urlMod = req('url')
      const pageUrl = window.location.href.split(/[?#]/)[0]
      const baseDir = path.dirname(urlMod.fileURLToPath(pageUrl))
      const fileUrl = /^file:/i.test(url) ? url : new URL(url, `file://${baseDir.replace(/\\/g, '/')}/`).href
      const filePath = urlMod.fileURLToPath(fileUrl)
      const buf: Uint8Array = await fs.promises.readFile(filePath)
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
    }
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GLB load failed (${response.status}): ${url}`)
  return await response.arrayBuffer()
}

export async function loadGlb(url: string): Promise<GLTF> {
  const loader = new GLTFLoader()
  const data = await readGlbBuffer(url)
  return await new Promise<GLTF>((resolve, reject) => {
    loader.parse(data, '', resolve, reject)
  })
}

/** Relative-time exponential smoother (frame-rate independent). */
export function damp(state: { value: number, velocity: number }, target: number, rate: number, dt: number) {
  const delta = state.value - target
  const impulse = state.velocity + rate * delta
  const decay = Math.exp(-rate * Math.max(0, dt))
  state.value = target + (delta + impulse * dt) * decay
  state.velocity = (state.velocity - rate * impulse * dt) * decay
  if (Math.abs(state.value - target) < 1e-5 && Math.abs(state.velocity) < 1e-4) {
    state.value = target
    state.velocity = 0
  }
}
