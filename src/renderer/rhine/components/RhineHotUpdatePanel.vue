<template>
  <section class="rhine-hotupdate">
    <div class="rhine-hotupdate__header">
      <h3>热更新管理（免重装升级前端）</h3>
      <span class="rhine-hotupdate__badge" :class="{ 'is-hot': hotStatus.mode === 'hot' }">
        {{ hotStatus.mode === 'hot' ? `热更已激活 · v${hotStatus.activeVersion}` : '内置出厂版' }}
      </span>
    </div>

    <div class="rhine-hotupdate__row">
      <div class="rhine-hotupdate__label">
        <b>当前运行状态</b>
        <span>
          内置版本 v{{ hotStatus.builtinVersion || '—' }}<template v-if="hotStatus.builtinCommit"> · Commit {{ hotStatus.builtinCommit }}</template>
          <template v-if="hotStatus.activeAt"> · 激活于 {{ formatHotTime(hotStatus.activeAt) }}</template>
        </span>
        <span v-if="hotStatus.pendingVerify" class="rhine-hotupdate__hint">
          补丁已应用，等待点击「立即热重载生效」完成验证（12 秒内未就绪会自动回滚内置版）。
        </span>
        <span v-if="hotStatus.lastError" class="rhine-hotupdate__error">最近状态：{{ hotStatus.lastError }}</span>
      </div>
      <button type="button" class="rhine-hotupdate__btn" :disabled="hotBusy || hotApplying" @click="refreshHotStatus(true)">刷新状态</button>
    </div>

    <div class="rhine-hotupdate__row">
      <div class="rhine-hotupdate__label">
        <b>远程更新源（rhine-manifest.json）</b>
        <span>支持 GitHub Release / 任意 HTTPS / HTTP / 局域网地址；留空并保存可清除。</span>
      </div>
      <div class="rhine-hotupdate__source-row">
        <input
          v-model="manifestInput"
          type="url"
          class="rhine-hotupdate__input"
          spellcheck="false"
          placeholder="https://github.com/qpbl173/lx-music-rhine/releases/latest/download/rhine-manifest.json"
          :disabled="hotBusy || hotApplying"
          @keyup.enter="saveManifestUrl(true)"
        />
        <button type="button" class="rhine-hotupdate__btn" :disabled="hotBusy || hotApplying" @click="saveManifestUrl(true)">保存地址</button>
      </div>
    </div>

    <div class="rhine-hotupdate__row">
      <div class="rhine-hotupdate__label">
        <b>检查远程热更新</b>
        <span>下载后严格校验 SHA-256、Zip Slip 路径与 index.html / renderer.js 完整性，校验通过才会切换 active。</span>
      </div>
      <div class="rhine-hotupdate__actions">
        <button type="button" class="rhine-hotupdate__btn rhine-hotupdate__btn--primary" :disabled="hotBusy || hotApplying" @click="checkRemoteHotUpdate">
          {{ hotChecking ? '检查中…' : '检查远程热更新' }}
        </button>
      </div>
    </div>

    <div v-if="hasRemoteInfo" class="rhine-hotupdate__panel">
      <div class="rhine-hotupdate__panel-head">
        <b>{{ remoteInfo.hasUpdate ? `发现新版本 v${remoteInfo.manifest.version}` : (remoteInfo.compatible ? '已是最新版本' : '主程序壳版本不兼容') }}</b>
        <span>要求壳 ≥ v{{ remoteInfo.manifest.minShellVersion }} · 当前 v{{ hotStatus.builtinVersion || '—' }}</span>
      </div>
      <p class="rhine-hotupdate__notes">{{ remoteInfo.manifest.notes || '（无更新说明）' }}</p>
      <div class="rhine-hotupdate__meta">
        <span>版本 {{ remoteInfo.manifest.version }}</span>
        <span>补丁体积 {{ formatHotBytes(remoteInfo.manifest.size) }}</span>
        <span v-if="remoteInfo.manifest.publishedAt">发布 {{ remoteInfo.manifest.publishedAt }}</span>
        <span>SHA-256 {{ remoteInfo.manifest.sha256.slice(0, 12) }}…</span>
      </div>
      <p v-if="!remoteInfo.compatible" class="rhine-hotupdate__error">{{ remoteInfo.message }}</p>
      <div v-if="remoteInfo.hasUpdate" class="rhine-hotupdate__actions">
        <button type="button" class="rhine-hotupdate__btn rhine-hotupdate__btn--primary" :disabled="hotBusy || hotApplying" @click="applyRemoteHotUpdate">
          {{ hotApplying ? `下载并应用中… ${hotProgress}%` : '下载并应用热更新' }}
        </button>
      </div>
      <div v-if="hotApplying || hotProgress > 0" class="rhine-hotupdate__progress" role="progressbar" :aria-valuenow="hotProgress">
        <div class="rhine-hotupdate__progress-bar" :style="{ width: `${hotProgress}%` }"></div>
      </div>
    </div>

    <div class="rhine-hotupdate__row">
      <div class="rhine-hotupdate__label">
        <b>离线补丁与生效控制</b>
        <span>支持导入本地 rhine-hot-patch-*.zip；应用后点击「立即热重载生效」无需退出重开 EXE。</span>
      </div>
      <div class="rhine-hotupdate__actions">
        <button type="button" class="rhine-hotupdate__btn" :disabled="hotBusy || hotApplying" @click="importLocalHotUpdate">导入本地补丁包 (.zip)</button>
        <button
          type="button"
          class="rhine-hotupdate__btn"
          :class="{ 'rhine-hotupdate__btn--primary': hotStatus.pendingVerify, 'rhine-hotupdate__pulse': hotStatus.pendingVerify }"
          :disabled="hotBusy || hotApplying || !hotStatus.activeVersion"
          @click="reloadHotUpdateWindow"
        >立即热重载生效</button>
        <button
          type="button"
          class="rhine-hotupdate__btn rhine-hotupdate__danger"
          :disabled="hotBusy || hotApplying || !hotStatus.activeVersion"
          @click="rollbackToBuiltin"
        >恢复内置出厂版</button>
      </div>
    </div>

    <p v-if="hotMessage" class="rhine-hotupdate__message">{{ hotMessage }}</p>
    <p v-if="hotStatus.storagePath" class="rhine-hotupdate__path">热更目录：{{ hotStatus.storagePath }}</p>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from '@common/utils/vueTools'
import { playRhineSfx } from '../audio/sfx'

interface RhineHotStatus {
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

interface RhineHotManifest {
  version: string
  minShellVersion: string
  publishedAt: string
  notes: string
  patchUrl: string
  sha256: string
  size: number
}

interface RhineHotRemoteInfo {
  ok: boolean
  compatible: boolean
  hasUpdate: boolean
  currentVersion: string
  manifest: RhineHotManifest
  message: string
  status?: RhineHotStatus
}

interface RhineHotProgress {
  percent: number
  transferred: number
  total: number
}

interface IpcRendererLike {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
  on: (channel: string, listener: (event: unknown, payload: unknown) => void) => void
  removeListener: (channel: string, listener: (event: unknown, payload: unknown) => void) => void
}

const createDefaultHotStatus = (): RhineHotStatus => ({
  mode: 'builtin',
  builtinVersion: '',
  builtinCommit: '',
  activeVersion: null,
  activeSha256: null,
  activeAt: null,
  manifestUrl: '',
  pendingVerify: false,
  lastError: null,
  storagePath: '',
})

const getIpcRenderer = (): IpcRendererLike | null => {
  try {
    const requireFn = (window as unknown as { require?: (name: string) => { ipcRenderer?: IpcRendererLike } }).require
    return requireFn?.('electron')?.ipcRenderer ?? null
  } catch {
    return null
  }
}

const invokeHotUpdate = async<T>(channel: string, ...args: unknown[]): Promise<T> => {
  const ipc = getIpcRenderer()
  if (!ipc) throw new Error('当前环境无法访问 Electron IPC（仅桌面端可用）')
  return await ipc.invoke(channel, ...args) as T
}

const getHotErrorText = (error: unknown) => {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
}

const formatHotBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知'
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MiB`
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`
}

const formatHotTime = (iso: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const createEmptyRemoteInfo = (): RhineHotRemoteInfo => ({
  ok: false,
  compatible: true,
  hasUpdate: false,
  currentVersion: '',
  manifest: {
    version: '',
    minShellVersion: '',
    publishedAt: '',
    notes: '',
    patchUrl: '',
    sha256: '',
    size: 0,
  },
  message: '',
})

const hotStatus = ref<RhineHotStatus>(createDefaultHotStatus())
const manifestInput = ref('')
const hotBusy = ref(false)
const hotChecking = ref(false)
const hotApplying = ref(false)
const hotProgress = ref(0)
const hotMessage = ref('')
const remoteInfo = ref<RhineHotRemoteInfo>(createEmptyRemoteInfo())
const hasRemoteInfo = ref(false)

const clearRemoteInfo = () => {
  remoteInfo.value = createEmptyRemoteInfo()
  hasRemoteInfo.value = false
}

const refreshHotStatus = async(syncInput = true) => {
  try {
    const status = await invokeHotUpdate<RhineHotStatus>('rhine:hotUpdate:getStatus')
    hotStatus.value = status
    if (syncInput) manifestInput.value = status.manifestUrl
  } catch (error) {
    if (syncInput) hotMessage.value = getHotErrorText(error)
  }
}

const saveManifestUrl = async(showMessage = true) => {
  hotBusy.value = true
  try {
    const status = await invokeHotUpdate<RhineHotStatus>('rhine:hotUpdate:setManifestUrl', manifestInput.value.trim())
    hotStatus.value = status
    manifestInput.value = status.manifestUrl
    if (showMessage) {
      hotMessage.value = status.manifestUrl ? '远程更新源已保存' : '已清除远程更新源'
      clearRemoteInfo()
    }
    return true
  } catch (error) {
    hotMessage.value = getHotErrorText(error)
    return false
  } finally {
    hotBusy.value = false
  }
}

const checkRemoteHotUpdate = async() => {
  hotBusy.value = true
  hotChecking.value = true
  hotMessage.value = ''
  hotProgress.value = 0
  try {
    const url = manifestInput.value.trim()
    if (!url) throw new Error('请先填写远程热更新清单地址')
    if (url !== hotStatus.value.manifestUrl) {
      hotStatus.value = await invokeHotUpdate<RhineHotStatus>('rhine:hotUpdate:setManifestUrl', url)
      manifestInput.value = hotStatus.value.manifestUrl
    }
    const result = await invokeHotUpdate<RhineHotRemoteInfo>('rhine:hotUpdate:checkRemote')
    remoteInfo.value = result
    hasRemoteInfo.value = true
    if (result.status) hotStatus.value = result.status
    hotMessage.value = result.message
    playRhineSfx(result.hasUpdate ? 'confirm' : 'tick')
  } catch (error) {
    clearRemoteInfo()
    hotMessage.value = getHotErrorText(error)
    await refreshHotStatus(false)
  } finally {
    hotBusy.value = false
    hotChecking.value = false
  }
}

const applyRemoteHotUpdate = async() => {
  if (!hasRemoteInfo.value || !remoteInfo.value.hasUpdate) return
  hotBusy.value = true
  hotApplying.value = true
  hotProgress.value = 0
  hotMessage.value = '正在下载并校验热更新补丁…'
  try {
    const result = await invokeHotUpdate<{ ok: boolean, status: RhineHotStatus, manifest: RhineHotManifest }>('rhine:hotUpdate:applyRemote')
    hotStatus.value = result.status
    hotProgress.value = 100
    hotMessage.value = `热更新 v${result.manifest.version} 已下载并校验通过，点击「立即热重载生效」完成切换。`
    playRhineSfx('confirm')
  } catch (error) {
    hotMessage.value = getHotErrorText(error)
    hotProgress.value = 0
    await refreshHotStatus(false)
  } finally {
    hotBusy.value = false
    hotApplying.value = false
  }
}

const importLocalHotUpdate = async() => {
  hotBusy.value = true
  hotMessage.value = '等待选择本地补丁包…'
  try {
    const result = await invokeHotUpdate<{ ok: boolean, canceled: boolean, version?: string, status: RhineHotStatus }>('rhine:hotUpdate:importLocal')
    if (result.status) hotStatus.value = result.status
    if (result.canceled) {
      hotMessage.value = '已取消导入本地补丁包'
    } else {
      clearRemoteInfo()
      hotMessage.value = `本地补丁${result.version ? ` v${result.version}` : ''}已导入并校验通过，点击「立即热重载生效」完成切换。`
      playRhineSfx('confirm')
    }
  } catch (error) {
    hotMessage.value = getHotErrorText(error)
    await refreshHotStatus(false)
  } finally {
    hotBusy.value = false
  }
}

const reloadHotUpdateWindow = async() => {
  hotBusy.value = true
  hotMessage.value = '正在热重载生效…'
  try {
    await invokeHotUpdate('rhine:hotUpdate:reloadWindow')
    window.setTimeout(() => { hotBusy.value = false }, 4000)
  } catch (error) {
    hotMessage.value = getHotErrorText(error)
    hotBusy.value = false
  }
}

const rollbackToBuiltin = async() => {
  hotBusy.value = true
  hotMessage.value = '正在恢复内置出厂版…'
  try {
    await invokeHotUpdate('rhine:hotUpdate:rollbackBuiltin')
    window.setTimeout(() => { hotBusy.value = false }, 4000)
  } catch (error) {
    hotMessage.value = getHotErrorText(error)
    hotBusy.value = false
  }
}

const onHotUpdateProgress = (_event: unknown, payload: unknown) => {
  const progress = payload as RhineHotProgress
  if (typeof progress?.percent !== 'number') return
  hotProgress.value = Math.max(0, Math.min(100, Math.round(progress.percent)))
}

onMounted(() => {
  getIpcRenderer()?.on('rhine:hotUpdate:progress', onHotUpdateProgress)
  void refreshHotStatus(true)
})

onBeforeUnmount(() => {
  getIpcRenderer()?.removeListener('rhine:hotUpdate:progress', onHotUpdateProgress)
})
</script>

<style lang="less">
.rhine-hotupdate {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px 14px;
  margin-bottom: 16px;
  border: 1px solid rgba(127, 127, 127, .32);
  background: rgba(127, 127, 127, .04);
  font-size: 13px;
  line-height: 1.45;
  color: inherit;
}
.rhine-hotupdate__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(127, 127, 127, .24);
  h3 {
    margin: 0;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: .12em;
    opacity: .84;
  }
}
.rhine-hotupdate__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.rhine-hotupdate__label {
  min-width: 220px;
  flex: 1 1 260px;
  b { display: block; font-size: 13px; font-weight: 600; }
  span { display: block; margin-top: 2px; font-size: 11.5px; opacity: .68; }
}
.rhine-hotupdate__btn {
  appearance: none;
  border: 1px solid rgba(127, 127, 127, .42);
  border-radius: 0;
  background: transparent;
  color: inherit;
  padding: 6px 12px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: .06em;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
  &:hover:not(:disabled) { border-color: currentColor; }
  &:disabled {
    opacity: .42;
    cursor: not-allowed;
  }
}
.rhine-hotupdate__btn--primary {
  background: var(--rhine-ink, var(--color-primary, #080a08));
  color: var(--rhine-paper, #ffffff);
  border-color: var(--rhine-ink, var(--color-primary, #080a08));
  &:hover:not(:disabled) {
    background: var(--rhine-accent, var(--color-primary-dark-100, #9b7247));
    border-color: var(--rhine-accent, var(--color-primary-dark-100, #9b7247));
    color: #fff;
  }
}
.rhine-hotupdate__badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border: 1px solid rgba(127, 127, 127, .42);
  font-size: 11.5px;
  letter-spacing: .04em;
  &.is-hot {
    background: var(--rhine-ink, var(--color-primary, #080a08));
    color: var(--rhine-paper, #ffffff);
    border-color: var(--rhine-ink, var(--color-primary, #080a08));
  }
}
.rhine-hotupdate__hint {
  color: var(--rhine-accent, #9b7247) !important;
  opacity: 1 !important;
  font-weight: 600;
}
.rhine-hotupdate__error {
  color: #b44a3c !important;
  opacity: 1 !important;
}
.rhine-hotupdate__source-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 420px;
  min-width: 260px;
}
.rhine-hotupdate__input {
  flex: 1;
  min-width: 180px;
  appearance: none;
  border: 1px solid rgba(127, 127, 127, .42);
  border-radius: 0;
  background: transparent;
  color: inherit;
  padding: 6px 10px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  outline: none;
  &:focus { border-color: var(--rhine-accent, var(--color-primary, #9b7247)); }
  &::placeholder { opacity: .45; }
  &:disabled { opacity: .5; }
}
.rhine-hotupdate__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.rhine-hotupdate__panel {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px;
  border: 1px solid rgba(127, 127, 127, .32);
  background: rgba(127, 127, 127, .05);
}
.rhine-hotupdate__panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  b { font-size: 12.5px; font-weight: 700; }
  span { font-size: 10.5px; opacity: .65; }
}
.rhine-hotupdate__notes {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  opacity: .85;
}
.rhine-hotupdate__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10px;
  opacity: .62;
}
.rhine-hotupdate__progress {
  height: 4px;
  overflow: hidden;
  background: rgba(127, 127, 127, .22);
}
.rhine-hotupdate__progress-bar {
  height: 100%;
  background: var(--rhine-ink, var(--color-primary, #080a08));
  transition: width 100ms linear;
}
.rhine-hotupdate__pulse {
  box-shadow: 0 0 0 1px var(--rhine-accent, var(--color-primary, #9b7247));
}
.rhine-hotupdate__danger:hover:not(:disabled) {
  border-color: #b44a3c !important;
  color: #b44a3c;
  background: transparent !important;
}
.rhine-hotupdate__message {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--rhine-accent, var(--color-primary, #9b7247));
  opacity: 1 !important;
}
.rhine-hotupdate__path {
  margin: 0;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 9.5px;
  opacity: .45;
  word-break: break-all;
}
</style>
