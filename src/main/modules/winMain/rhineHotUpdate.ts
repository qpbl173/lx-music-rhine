import { app, BrowserWindow, dialog, ipcMain, net, type WebContents } from 'electron'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

type RhineDistEntry = 'index.html' | 'lyric.html'

export interface RhineHotUpdateState {
  activeVersion: string | null
  activeSha256: string | null
  activeAt: string | null
  manifestUrl: string
  pendingVerify: boolean
  lastError: string | null
  builtinVersion: string
}

export interface RhinePatchManifest {
  version: string
  minShellVersion: string
  publishedAt: string
  notes: string
  patchUrl: string
  sha256: string
  size: number
}

export interface RhineHotUpdateStatus {
  mode: 'builtin' | 'hot'
  builtinVersion: string
  builtinCommit: string
  activeVersion: string | null
  activeSha256: string | null
  activeAt: string | null
  manifestUrl: string
  pendingVerify: boolean
  lastError: string | null
  storagePath: string
}

interface RhineBuildInfo {
  version?: string
  commit?: string
  builtAt?: string
}

interface RhinePatchMeta {
  version?: string
  commit?: string
  builtAt?: string
  sha256?: string
  size?: number
}

interface RhineHotUpdateProgress {
  percent: number
  transferred: number
  total: number
}

const HOT_ROOT_NAME = 'rhine-hot-update'
const WATCHDOG_TIMEOUT = 12000
const MAX_ZIP_ENTRIES = 20000
const MAX_ZIP_TOTAL_BYTES = 512 * 1024 * 1024

let registered = false
const applyLock = { busy: false }
let mainReloader: (() => void) | null = null
let lyricReloader: (() => void) | null = null
let watchdogSeq = 0
let watchdogCleanup: (() => void) | null = null

const getHotRoot = () => path.join(app.getPath('userData'), HOT_ROOT_NAME)
const getActiveDir = () => path.join(getHotRoot(), 'active')
const getStagingDir = () => path.join(getHotRoot(), 'staging')
const getStateFile = () => path.join(getHotRoot(), 'state.json')

const readJsonFile = <T = Record<string, unknown>>(filePath: string): T | null => {
  try {
    if (!existsSync(filePath)) return null
    return JSON.parse(readFileSync(filePath, 'utf8')) as T
  } catch {
    return null
  }
}

const getBuiltinCommit = () => {
  const info = readJsonFile<RhineBuildInfo>(path.join(__dirname, 'rhine-build-info.json'))
  return typeof info?.commit === 'string' ? info.commit : ''
}

const createDefaultState = (): RhineHotUpdateState => ({
  activeVersion: null,
  activeSha256: null,
  activeAt: null,
  manifestUrl: 'https://github.com/qpbl173/lx-music-rhine/releases/latest/download/rhine-manifest.json',
  pendingVerify: false,
  lastError: null,
  builtinVersion: app.getVersion(),
})

const asString = (value: unknown) => typeof value === 'string' ? value : null

const readState = (): RhineHotUpdateState => {
  const parsed = readJsonFile<Partial<RhineHotUpdateState>>(getStateFile()) ?? {}
  const defaults = createDefaultState()
  return {
    activeVersion: asString(parsed.activeVersion),
    activeSha256: asString(parsed.activeSha256),
    activeAt: asString(parsed.activeAt),
    manifestUrl: asString(parsed.manifestUrl) ?? defaults.manifestUrl,
    pendingVerify: parsed.pendingVerify === true,
    lastError: asString(parsed.lastError),
    builtinVersion: defaults.builtinVersion,
  }
}

const saveState = (state: RhineHotUpdateState) => {
  const root = getHotRoot()
  mkdirSync(root, { recursive: true })
  state.builtinVersion = app.getVersion()
  const stateFile = getStateFile()
  const tempFile = `${stateFile}.tmp`
  writeFileSync(tempFile, JSON.stringify(state, null, 2), 'utf8')
  try {
    renameSync(tempFile, stateFile)
  } catch {
    try {
      rmSync(stateFile, { force: true })
    } catch {}
    renameSync(tempFile, stateFile)
  }
}

const getStatusPayload = (): RhineHotUpdateStatus => {
  const state = readState()
  return {
    mode: state.activeVersion ? 'hot' : 'builtin',
    builtinVersion: app.getVersion(),
    builtinCommit: getBuiltinCommit(),
    activeVersion: state.activeVersion,
    activeSha256: state.activeSha256,
    activeAt: state.activeAt,
    manifestUrl: state.manifestUrl,
    pendingVerify: state.pendingVerify,
    lastError: state.lastError,
    storagePath: getHotRoot(),
  }
}

const getErrorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)

const recordError = (message: string) => {
  const state = readState()
  state.lastError = message
  saveState(state)
}

const clearActiveDir = () => {
  try {
    rmSync(getActiveDir(), { recursive: true, force: true })
  } catch (error) {
    console.error('[rhine-hot-update] clear active failed:', error)
  }
}

export const clearRhineHotUpdateWatchdog = () => {
  watchdogSeq += 1
  const cleanup = watchdogCleanup
  watchdogCleanup = null
  cleanup?.()
}

const deactivateActive = (lastError: string | null) => {
  clearRhineHotUpdateWatchdog()
  clearActiveDir()
  const state = readState()
  state.activeVersion = null
  state.activeSha256 = null
  state.activeAt = null
  state.pendingVerify = false
  state.lastError = lastError
  saveState(state)
}

export const setRhineMainReloader = (reloader: (() => void) | null) => {
  mainReloader = reloader
  if (!reloader) clearRhineHotUpdateWatchdog()
}

export const setRhineLyricReloader = (reloader: (() => void) | null) => {
  lyricReloader = reloader
}

const scheduleReloadWindows = (delay = 80) => {
  if (!mainReloader && !lyricReloader) return
  setTimeout(() => {
    try {
      mainReloader?.()
    } catch (error) {
      console.error('[rhine-hot-update] reload main window failed:', error)
    }
    try {
      lyricReloader?.()
    } catch (error) {
      console.error('[rhine-hot-update] reload lyric window failed:', error)
    }
  }, delay)
}

/**
 * 解析前端入口。
 * - 开发模式：保持原有 webpack-dev-server 地址。
 * - 生产模式：优先使用 userData/rhine-hot-update/active/<file>，否则回退 EXE 内置 dist。
 */
export const resolveDistEntry = (fileName: RhineDistEntry, builtinDir: string): string => {
  if (process.env.NODE_ENV !== 'production') {
    return fileName === 'lyric.html' ? 'http://localhost:9081/lyric.html' : 'http://localhost:9080'
  }
  const state = readState()
  if (state.activeVersion) {
    const activeEntry = path.join(getActiveDir(), fileName)
    if (existsSync(activeEntry)) return pathToFileURL(activeEntry).href
    if (fileName === 'index.html') {
      deactivateActive('热更新目录缺少 index.html，已自动回退内置版本')
    }
  }
  return pathToFileURL(path.join(builtinDir, fileName)).href
}

/**
 * 启动 12 秒防变砖看门狗：等待渲染层 markHealthy 心跳。
 * 页面加载失败、渲染进程崩溃或超时未收到心跳时自动回滚并重载内置版本。
 */
export const startRhineHotUpdateWatchdog = (wc: WebContents) => {
  clearRhineHotUpdateWatchdog()
  const state = readState()
  if (!state.pendingVerify || !state.activeVersion || wc.isDestroyed()) return

  const seq = watchdogSeq
  let failed = false
  const fail = (reason: string) => {
    if (failed || seq !== watchdogSeq) return
    failed = true
    clearRhineHotUpdateWatchdog()
    console.error('[rhine-hot-update] watchdog rollback:', reason)
    deactivateActive(`热更新加载失败，已自动回滚内置版本：${reason}`)
    scheduleReloadWindows(30)
  }

  const timer = setTimeout(() => {
    fail('12 秒内未收到渲染层健康心跳')
  }, WATCHDOG_TIMEOUT)

  const onFailLoad = (_event: Electron.Event, errorCode: number, errorDescription: string, _validatedURL: string, isMainFrame: boolean) => {
    if (!isMainFrame || errorCode === -3) return
    fail(`页面加载失败（${errorCode} ${errorDescription || ''}）`.trim())
  }
  const onGone = (_event: Electron.Event, details: Electron.RenderProcessGoneDetails) => {
    fail(`渲染进程异常退出（${details.reason || 'unknown'}）`)
  }
  const onDestroyed = () => {
    clearRhineHotUpdateWatchdog()
  }

  wc.on('did-fail-load', onFailLoad)
  wc.on('render-process-gone', onGone)
  wc.on('destroyed', onDestroyed)
  watchdogCleanup = () => {
    clearTimeout(timer)
    if (!wc.isDestroyed()) {
      wc.removeListener('did-fail-load', onFailLoad)
      wc.removeListener('render-process-gone', onGone)
      wc.removeListener('destroyed', onDestroyed)
    }
  }
}

const sendProgress = (percent: number, transferred: number, total: number) => {
  const payload: RhineHotUpdateProgress = {
    percent: Math.max(0, Math.min(100, Math.round(percent * 10) / 10)),
    transferred,
    total,
  }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('rhine:hotUpdate:progress', payload)
    }
  }
}

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const normalizeManifest = (raw: unknown): RhinePatchManifest => {
  if (!raw || typeof raw !== 'object') throw new Error('热更新清单格式无效：应为 JSON 对象')
  const obj = raw as Record<string, unknown>
  const version = typeof obj.version === 'string' ? obj.version.trim() : ''
  const minShellVersion = typeof obj.minShellVersion === 'string' && obj.minShellVersion.trim() ? obj.minShellVersion.trim() : app.getVersion()
  const publishedAt = typeof obj.publishedAt === 'string' ? obj.publishedAt : ''
  const notes = typeof obj.notes === 'string' ? obj.notes : ''
  const patchUrl = typeof obj.patchUrl === 'string' ? obj.patchUrl.trim() : ''
  const sha256 = typeof obj.sha256 === 'string' ? obj.sha256.trim().toLowerCase() : ''
  const size = Number(obj.size)
  if (!version) throw new Error('热更新清单缺少 version 字段')
  if (!isHttpUrl(patchUrl)) throw new Error('热更新清单 patchUrl 需为 http:// 或 https:// 地址')
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('热更新清单 sha256 需为 64 位十六进制字符串')
  return {
    version,
    minShellVersion,
    publishedAt,
    notes,
    patchUrl,
    sha256,
    size: Number.isFinite(size) && size > 0 ? Math.floor(size) : 0,
  }
}

const netFetchWithTimeout = async(url: string, timeoutMs: number) => {
  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, timeoutMs)
  try {
    return await net.fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`请求超时（${Math.round(timeoutMs / 1000)} 秒）`)
    throw error
  } finally {
    clearTimeout(timer)
  }
}

const fetchManifest = async(url: string): Promise<RhinePatchManifest> => {
  if (!isHttpUrl(url)) throw new Error('远程热更新地址需为 http:// 或 https:// 开头')
  const res = await netFetchWithTimeout(url, 20000)
  if (!res.ok) throw new Error(`拉取热更新清单失败（HTTP ${res.status}）`)
  let data: unknown
  try {
    data = await res.json()
  } catch {
    throw new Error('热更新清单不是有效的 JSON')
  }
  return normalizeManifest(data)
}

const parseVersionNumbers = (value: string) => value
  .trim()
  .replace(/^v/i, '')
  .split(/[^0-9]+/)
  .filter(Boolean)
  .slice(0, 3)
  .map(Number)

const isShellVersionCompatible = (minShellVersion: string, shellVersion: string) => {
  const min = parseVersionNumbers(minShellVersion)
  const current = parseVersionNumbers(shellVersion)
  if (min.length === 0) return true
  const length = Math.max(min.length, current.length)
  for (let i = 0; i < length; i++) {
    const a = min[i] ?? 0
    const b = current[i] ?? 0
    if (a !== b) return b > a
  }
  return true
}

const writeBufferToFile = async(filePath: string, buffer: Buffer) => {
  await new Promise<void>((resolve, reject) => {
    const stream = createWriteStream(filePath)
    stream.once('error', reject)
    stream.once('finish', resolve)
    stream.end(buffer)
  })
}

const downloadPatch = async(manifest: RhinePatchManifest, destFile: string) => {
  const res = await netFetchWithTimeout(manifest.patchUrl, 5 * 60 * 1000)
  if (!res.ok || !res.body) throw new Error(`下载热更新补丁失败（HTTP ${res.status}）`)
  const headerLength = Number(res.headers.get('content-length'))
  const total = manifest.size > 0 ? manifest.size : Number.isFinite(headerLength) && headerLength > 0 ? headerLength : 0
  const reader = res.body.getReader()
  const hash = createHash('sha256')
  const chunks: Buffer[] = []
  let transferred = 0
  let lastPercent = -1
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    const chunk = Buffer.from(value)
    chunks.push(chunk)
    hash.update(chunk)
    transferred += chunk.length
    if (transferred > MAX_ZIP_TOTAL_BYTES) throw new Error('热更新补丁体积异常，已中止下载')
    const percent = total > 0 ? Math.min(99.9, (transferred / total) * 100) : 0
    if (percent - lastPercent >= 0.5 || transferred === total) {
      lastPercent = percent
      sendProgress(percent, transferred, total)
    }
  }
  const buffer = Buffer.concat(chunks)
  await writeBufferToFile(destFile, buffer)
  sendProgress(100, transferred, total)
  const digest = hash.digest('hex')
  if (manifest.size > 0 && transferred !== manifest.size) {
    throw new Error(`补丁大小校验失败（清单 ${manifest.size} 字节，实际 ${transferred} 字节）`)
  }
  if (digest !== manifest.sha256) {
    throw new Error(`补丁 SHA-256 校验失败（清单 ${manifest.sha256.slice(0, 12)}…，实际 ${digest.slice(0, 12)}…）`)
  }
}

let crcTable: Uint32Array | null = null
const getCrcTable = () => {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  crcTable = table
  return table
}
const crc32 = (buffer: Buffer) => {
  const table = getCrcTable()
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buffer.length; i++) {
    crc = table[(crc ^ buffer[i]) & 0xFF] ^ (crc >>> 8)
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

const resolveSafeZipTarget = (rootDir: string, entryName: string) => {
  const raw = entryName.replace(/\\/g, '/')
  if (!raw || raw.includes('\0')) throw new Error('ZIP 包含非法文件名')
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) throw new Error(`ZIP 包含非法绝对路径：${entryName}`)
  const segments = raw.split('/').filter(seg => seg.length > 0 && seg !== '.')
  if (segments.some(seg => seg === '..')) throw new Error(`ZIP 包含路径穿越条目：${entryName}`)
  const resolvedRoot = path.resolve(rootDir)
  if (segments.length === 0) return { target: resolvedRoot, isDir: true }
  const target = path.resolve(resolvedRoot, ...segments)
  const relative = path.relative(resolvedRoot, target)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`ZIP 条目越出目标目录：${entryName}`)
  }
  return { target, isDir: raw.endsWith('/') }
}

/**
 * 纯 Node 内置 ZIP 解压：支持 store / deflate，逐条校验 Zip Slip 路径穿越与 CRC32。
 */
const extractZipSafely = (zipFile: string, destDir: string) => {
  const zip = readFileSync(zipFile)
  if (zip.length < 22) throw new Error('ZIP 文件损坏：长度不足')
  let eocdOffset = -1
  const minOffset = Math.max(0, zip.length - 65557)
  for (let i = zip.length - 22; i >= minOffset; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP 文件损坏：未找到中央目录')
  const totalEntries = zip.readUInt16LE(eocdOffset + 10)
  const cdSize = zip.readUInt32LE(eocdOffset + 12)
  const cdOffset = zip.readUInt32LE(eocdOffset + 16)
  if (totalEntries === 0xFFFF || cdOffset === 0xFFFFFFFF || cdSize === 0xFFFFFFFF) {
    throw new Error('暂不支持 ZIP64 格式的补丁包')
  }
  if (totalEntries > MAX_ZIP_ENTRIES) throw new Error('ZIP 条目数量异常，已拒绝解压')
  if (cdOffset + cdSize > zip.length) throw new Error('ZIP 文件损坏：中央目录越界')

  let offset = cdOffset
  let totalUncompressed = 0
  let extractedFiles = 0
  for (let index = 0; index < totalEntries; index++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('ZIP 文件损坏：中央目录条目无效')
    }
    const flags = zip.readUInt16LE(offset + 8)
    const method = zip.readUInt16LE(offset + 10)
    const expectedCrc = zip.readUInt32LE(offset + 16)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const uncompressedSize = zip.readUInt32LE(offset + 24)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    if (offset + 46 + nameLength > zip.length) throw new Error('ZIP 文件损坏：文件名越界')
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString(flags & 0x800 ? 'utf8' : 'utf8')
    offset += 46 + nameLength + extraLength + commentLength

    const { target, isDir } = resolveSafeZipTarget(destDir, name)
    if (isDir) {
      mkdirSync(target, { recursive: true })
      continue
    }
    if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`ZIP 文件损坏：条目本地头无效（${name}）`)
    }
    const localNameLength = zip.readUInt16LE(localOffset + 26)
    const localExtraLength = zip.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    if (dataStart + compressedSize > zip.length) throw new Error(`ZIP 文件损坏：条目数据越界（${name}）`)
    if (uncompressedSize > MAX_ZIP_TOTAL_BYTES || totalUncompressed + uncompressedSize > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('ZIP 解压体积异常，已拒绝解压')
    }
    totalUncompressed += uncompressedSize

    const compressed = zip.subarray(dataStart, dataStart + compressedSize)
    let data: Buffer
    if (method === 0) {
      data = Buffer.from(compressed)
    } else if (method === 8) {
      try {
        data = zlib.inflateRawSync(compressed, {
          maxOutputLength: uncompressedSize > 0 ? uncompressedSize : 1,
        })
      } catch {
        throw new Error(`ZIP 条目解压失败（${name}）`)
      }
    } else {
      throw new Error(`不支持的 ZIP 压缩方式 ${method}（${name}）`)
    }
    if (data.length !== uncompressedSize) throw new Error(`ZIP 条目大小校验失败（${name}）`)
    if (crc32(data) !== expectedCrc) throw new Error(`ZIP 条目 CRC32 校验失败（${name}）`)

    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, data)
    extractedFiles += 1
  }
  if (extractedFiles === 0) throw new Error('ZIP 包为空，未包含任何文件')
}

const assertHotPayload = (dir: string) => {
  if (!existsSync(path.join(dir, 'index.html')) || !existsSync(path.join(dir, 'renderer.js'))) {
    throw new Error('热更新包缺少 index.html 或 renderer.js，已拒绝应用')
  }
}

const resetDir = (dir: string) => {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
}

const activateStaging = () => {
  const root = getHotRoot()
  const staging = getStagingDir()
  const active = getActiveDir()
  const backup = path.join(root, 'active-previous')
  rmSync(backup, { recursive: true, force: true })
  let hasOldActive = false
  if (existsSync(active)) {
    renameSync(active, backup)
    hasOldActive = true
  }
  try {
    renameSync(staging, active)
  } catch (error) {
    if (hasOldActive && !existsSync(active)) {
      try {
        renameSync(backup, active)
      } catch {}
    }
    throw error
  }
  if (hasOldActive) {
    try {
      rmSync(backup, { recursive: true, force: true })
    } catch {}
  }
}

const updateStateForActive = (version: string, sha256: string) => {
  const state = readState()
  state.activeVersion = version
  state.activeSha256 = sha256
  state.activeAt = new Date().toISOString()
  state.pendingVerify = true
  state.lastError = null
  saveState(state)
}

const applyManifest = async(manifest: RhinePatchManifest) => {
  if (!isShellVersionCompatible(manifest.minShellVersion, app.getVersion())) {
    throw new Error(`此热更新要求主程序壳版本 ≥ ${manifest.minShellVersion}，当前为 ${app.getVersion()}，请下载新版完整绿色包`)
  }
  const root = getHotRoot()
  mkdirSync(root, { recursive: true })
  const tempZip = path.join(root, 'download.tmp.zip')
  const staging = getStagingDir()
  rmSync(tempZip, { force: true })
  try {
    await downloadPatch(manifest, tempZip)
    resetDir(staging)
    extractZipSafely(tempZip, staging)
    assertHotPayload(staging)
    activateStaging()
  } catch (error) {
    try {
      rmSync(tempZip, { force: true })
      rmSync(staging, { recursive: true, force: true })
    } catch {}
    throw error
  }
  try {
    rmSync(tempZip, { force: true })
  } catch {}
  updateStateForActive(manifest.version, manifest.sha256)
  return getStatusPayload()
}

const importLocalPatch = async(arg?: unknown) => {
  let zipPath = ''
  if (typeof arg === 'string') zipPath = arg.trim()
  else if (arg && typeof arg === 'object' && typeof (arg as { filePath?: unknown }).filePath === 'string') {
    zipPath = (arg as { filePath: string }).filePath.trim()
  }
  if (!zipPath) {
    const options: Electron.OpenDialogOptions = {
      title: '选择 Rhine 热更新补丁包',
      properties: ['openFile'],
      filters: [{ name: 'Rhine 热更新补丁 (*.zip)', extensions: ['zip'] }],
    }
    const win = BrowserWindow.getFocusedWindow()
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true, status: getStatusPayload() }
    zipPath = result.filePaths[0]
  }
  if (!zipPath.toLowerCase().endsWith('.zip')) throw new Error('仅支持导入 .zip 格式的热更新补丁包')
  if (!existsSync(zipPath)) throw new Error('所选热更新补丁包不存在')

  const fileHash = createHash('sha256').update(readFileSync(zipPath)).digest('hex')
  const staging = getStagingDir()
  try {
    resetDir(staging)
    extractZipSafely(zipPath, staging)
    assertHotPayload(staging)

    const innerMeta = readJsonFile<RhinePatchMeta>(path.join(staging, 'rhine-patch-meta.json'))
    const sidecarMeta = readJsonFile<RhinePatchMeta>(path.join(path.dirname(zipPath), 'rhine-patch-meta.json'))
    if (typeof innerMeta?.sha256 === 'string' && innerMeta.sha256.toLowerCase() !== fileHash) {
      throw new Error('本地补丁包内 rhine-patch-meta.json 校验和与文件不一致')
    }
    const sidecarMatches = sidecarMeta && (typeof sidecarMeta.sha256 !== 'string' || !sidecarMeta.sha256 || sidecarMeta.sha256.toLowerCase() === fileHash)
    const meta = sidecarMatches ? sidecarMeta : innerMeta
    const version = typeof meta?.version === 'string' && meta.version.trim()
      ? meta.version.trim()
      : `local-${fileHash.slice(0, 8)}`
    activateStaging()
    updateStateForActive(version, fileHash)
    return { ok: true, canceled: false, version, status: getStatusPayload() }
  } catch (error) {
    try {
      rmSync(staging, { recursive: true, force: true })
    } catch {}
    throw error
  }
}

export const registerRhineHotUpdate = () => {
  mkdirSync(getHotRoot(), { recursive: true })
  if (registered) return
  registered = true

  const replaceHandler = (channel: string, listener: (...args: any[]) => any) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, listener)
  }

  replaceHandler('rhine:hotUpdate:getStatus', () => getStatusPayload())

  replaceHandler('rhine:hotUpdate:setManifestUrl', (_event, url: unknown) => {
    const value = typeof url === 'string' ? url.trim() : ''
    if (value && !isHttpUrl(value)) throw new Error('远程清单地址需为 http:// 或 https:// 开头')
    const state = readState()
    state.manifestUrl = value
    saveState(state)
    return getStatusPayload()
  })

  replaceHandler('rhine:hotUpdate:checkRemote', async() => {
    try {
      const state = readState()
      if (!state.manifestUrl) throw new Error('请先填写并保存远程热更新清单地址')
      const manifest = await fetchManifest(state.manifestUrl)
      const currentVersion = state.activeVersion ?? app.getVersion()
      if (!isShellVersionCompatible(manifest.minShellVersion, app.getVersion())) {
        return {
          ok: true,
          compatible: false,
          hasUpdate: false,
          currentVersion,
          manifest,
          message: `此热更新要求主程序壳版本 ≥ ${manifest.minShellVersion}，当前为 ${app.getVersion()}，请下载新版完整绿色包`,
          status: getStatusPayload(),
        }
      }
      const hasUpdate = manifest.version !== currentVersion && manifest.sha256 !== state.activeSha256
      return {
        ok: true,
        compatible: true,
        hasUpdate,
        currentVersion,
        manifest,
        message: hasUpdate ? `发现新热更新版本 ${manifest.version}` : '当前已是最新版本',
        status: getStatusPayload(),
      }
    } catch (error) {
      const message = getErrorMessage(error)
      recordError(message)
      throw new Error(message)
    }
  })

  replaceHandler('rhine:hotUpdate:applyRemote', async() => {
    if (applyLock.busy) throw new Error('正在应用热更新，请稍候')
    applyLock.busy = true
    try {
      const state = readState()
      if (!state.manifestUrl) throw new Error('请先填写并保存远程热更新清单地址')
      const manifest = await fetchManifest(state.manifestUrl)
      const status = await applyManifest(manifest)
      return { ok: true, status, manifest }
    } catch (error) {
      const message = getErrorMessage(error)
      recordError(message)
      throw new Error(message)
    } finally {
      applyLock.busy = false
    }
  })

  replaceHandler('rhine:hotUpdate:importLocal', async(_event, arg?: unknown) => {
    if (applyLock.busy) throw new Error('正在应用热更新，请稍候')
    applyLock.busy = true
    try {
      return await importLocalPatch(arg)
    } catch (error) {
      const message = getErrorMessage(error)
      recordError(message)
      throw new Error(message)
    } finally {
      applyLock.busy = false
    }
  })

  replaceHandler('rhine:hotUpdate:reloadWindow', () => {
    const state = readState()
    if (!state.activeVersion) throw new Error('当前没有已应用的热更新版本')
    scheduleReloadWindows(80)
    return { ok: true, status: getStatusPayload() }
  })

  replaceHandler('rhine:hotUpdate:rollbackBuiltin', () => {
    deactivateActive(null)
    scheduleReloadWindows(80)
    return { ok: true, status: getStatusPayload() }
  })

  replaceHandler('rhine:hotUpdate:markHealthy', () => {
    const state = readState()
    if (state.pendingVerify) {
      clearRhineHotUpdateWatchdog()
      state.pendingVerify = false
      state.lastError = null
      saveState(state)
    }
    return { ok: true, status: getStatusPayload() }
  })
}
