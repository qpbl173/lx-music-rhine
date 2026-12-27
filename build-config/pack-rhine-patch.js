const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const JSZip = require('jszip')

const projectRoot = path.join(__dirname, '..')
const distDir = path.join(projectRoot, 'dist')
const releaseDir = path.join(projectRoot, '..', 'release')
const pkg = require(path.join(projectRoot, 'package.json'))

const getGitRev = () => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: projectRoot, encoding: 'utf8' }).trim()
  } catch {
    return 'nogit'
  }
}
const isGitDirty = () => {
  try {
    return execSync('git status --porcelain', { cwd: projectRoot, encoding: 'utf8' }).trim().length > 0
  } catch {
    return false
  }
}

const shouldIncludeFile = (relativePath) => {
  const normalized = relativePath.replace(/\\/g, '/')
  const parts = normalized.split('/')
  const fileName = parts[parts.length - 1]
  if (fileName.endsWith('.map')) return false
  if (normalized === '.rhine-build-rev') return false
  if (parts[0] === 'userApi') return false
  if (parts.length === 1) {
    if (fileName === 'main.js' || fileName.startsWith('main.js.')) return false
    if (fileName === 'dbService.worker.js' || fileName.startsWith('dbService.worker.js.')) return false
    if (fileName === 'user-api-preload.js' || fileName.startsWith('user-api-preload.js.')) return false
    if (fileName.startsWith('src_main_utils_')) return false
  }
  return true
}

const collectFiles = (dir, prefix = '') => {
  const result = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      result.push(...collectFiles(fullPath, relative))
    } else if (entry.isFile() && shouldIncludeFile(relative)) {
      result.push(relative)
    }
  }
  return result.sort()
}

const main = async() => {
  if (!fs.existsSync(path.join(distDir, 'index.html')) || !fs.existsSync(path.join(distDir, 'renderer.js'))) {
    throw new Error('dist/ 缺少 index.html 或 renderer.js，请先执行生产构建（node build-config/pack.js）')
  }
  const assetsDir = path.join(distDir, 'rhine-assets')
  const glbFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter(name => name.toLowerCase().endsWith('.glb')) : []
  if (glbFiles.length === 0) {
    throw new Error('dist/rhine-assets/*.glb 缺失，请先执行完整四入口生产构建')
  }
  const fontDir = path.join(distDir, 'rhine-fonts')
  const fontFiles = fs.existsSync(fontDir) ? fs.readdirSync(fontDir).filter(name => name.endsWith('.woff2')) : []
  if (fontFiles.length === 0) throw new Error('dist/rhine-fonts/*.woff2 缺失，请先执行完整四入口生产构建')

  const shortHash = getGitRev()
  const dirty = isGitDirty()
  const builtAt = new Date().toISOString()
  const version = `${pkg.version}-rhine.${shortHash}`
  const zipName = `rhine-hot-patch-v${pkg.version}-${shortHash}.zip`

  const buildInfo = {
    version: pkg.version,
    commit: dirty ? `${shortHash}-dirty` : shortHash,
    builtAt,
  }
  fs.writeFileSync(path.join(distDir, 'rhine-build-info.json'), JSON.stringify(buildInfo, null, 2) + '\n', 'utf8')

  const files = collectFiles(distDir).filter(relative => relative !== 'rhine-patch-meta.json')
  const meta = {
    version,
    commit: shortHash,
    builtinVersion: pkg.version,
    builtAt,
    kind: 'rhine-hot-patch',
  }
  const zip = new JSZip()
  let sourceBytes = 0
  for (const relative of files) {
    const data = fs.readFileSync(path.join(distDir, relative))
    sourceBytes += data.length
    zip.file(relative, data)
  }
  zip.file('rhine-patch-meta.json', JSON.stringify(meta, null, 2) + '\n')
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  })
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
  const size = buffer.length

  fs.mkdirSync(releaseDir, { recursive: true })
  const zipPath = path.join(releaseDir, zipName)
  fs.writeFileSync(zipPath, buffer)

  const sidecarMeta = {
    ...meta,
    sha256,
    size,
    file: zipName,
  }
  fs.writeFileSync(path.join(releaseDir, 'rhine-patch-meta.json'), JSON.stringify(sidecarMeta, null, 2) + '\n', 'utf8')

  const baseUrl = (process.env.RHINE_PATCH_BASE_URL || 'https://github.com/qpbl173/lx-music-rhine/releases/latest/download').replace(/\/+$/, '')
  const manifest = {
    version,
    minShellVersion: pkg.version,
    publishedAt: builtAt,
    notes: `Rhine 前端热更新补丁 ${shortHash}：${files.length} 个前端运行文件（${(sourceBytes / 1024 / 1024).toFixed(1)} MiB 源文件，不含主进程与 .map）`,
    patchUrl: `${baseUrl}/${zipName}`,
    sha256,
    size,
  }
  fs.writeFileSync(path.join(releaseDir, 'rhine-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  console.log('[rhine-patch] version:', version)
  console.log(`[rhine-patch] files: ${files.length}, fonts: ${fontFiles.length}, source: ${(sourceBytes / 1024 / 1024).toFixed(2)} MiB`)
  console.log(`[rhine-patch] zip: ${zipPath} (${(size / 1024 / 1024).toFixed(2)} MiB)`)
  console.log('[rhine-patch] sha256:', sha256)
  console.log('[rhine-patch] manifest:', path.join(releaseDir, 'rhine-manifest.json'))
  console.log('[rhine-patch] meta:', path.join(releaseDir, 'rhine-patch-meta.json'))
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})