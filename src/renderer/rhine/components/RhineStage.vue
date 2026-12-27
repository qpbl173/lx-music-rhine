<template>
  <div
    ref="rootRef"
    class="rhine-stage"
    :class="{ 'is-ready': ready, 'is-detail': isShowPlayerDetail, 'is-fallback': stageUI.fallback2d, 'is-drawer': drawerOpen }"
    :data-state="stageUI.fallback2d ? 'fallback2d' : ready ? 'ready' : 'loading'"
    :data-theme="rhineState.appearance"
    :data-lane="selectedLane"
    :data-row="selectedRow"
  >
    <div ref="hostRef" class="rhine-stage__canvas-host" data-rhine-stage="unified" />
    <div class="rhine-stage__grain" aria-hidden="true" />

    <!-- top HUD: draggable shell, buttons explicitly no-drag -->
    <header class="rhine-stage__top" :aria-hidden="String(isShowPlayerDetail)">
      <div class="rhine-stage__brand" aria-label="Rhine Lab — Synthesize Information — Analysis OS">
        <strong>RHINE LAB</strong>
        <span>SYNTHESIZE INFORMATION</span>
        <em>ANALYSIS <b>OS</b></em>
      </div>
      <div class="rhine-stage__tools">
        <button type="button" class="rhine-stage__tool" title="打开 ARCHIVE INDEX 曲库抽屉（/）" @click="openIndexSearch">
          <i class="rhine-stage__glyph">⌕</i><span>ARCHIVE INDEX</span><kbd>[/]</kbd>
        </button>
        <button type="button" class="rhine-stage__tool" title="打开我的收藏" @click="openSavedDrawer">
          <i class="rhine-stage__glyph">♡</i><span>SAVED</span>
          <RhineRollingNumber :value="savedCount" :digits="2" />
        </button>
        <button type="button" class="rhine-stage__tool" :title="rhineState.appearance === 'dark' ? '切换到亮色模式' : '切换到暗色模式'" @click="toggleRhineAppearance">
          <i class="rhine-stage__glyph">{{ rhineState.appearance === 'dark' ? '◐' : '◑' }}</i>
          <span>{{ rhineState.appearance === 'dark' ? 'DARK' : 'LIGHT' }}</span>
        </button>
        <button type="button" class="rhine-stage__tool" title="纯 2D / 超级性能模式（关闭 WebGL）" @click="toggleRhinePerf2d">
          <i class="rhine-stage__glyph">◫</i><span>2D</span>
        </button>
        <button type="button" class="rhine-stage__tool rhine-stage__tool--icon" title="设置" aria-label="设置" @click="openSettingsDrawer">
          <i class="rhine-stage__glyph">⚙</i><span class="rhine-stage__tool-label">设置</span>
        </button>
        <span class="rhine-stage__winsep" aria-hidden="true" />
        <button type="button" class="rhine-stage__winbtn" aria-label="最小化" title="最小化" @click="minimize">—</button>
        <button type="button" class="rhine-stage__winbtn rhine-stage__winbtn--close" aria-label="关闭" title="关闭" @click="closeApp">✕</button>
      </div>
    </header>

    <!-- focus callout anchored by the selected card's screen projection -->
    <aside
      v-if="ready && !stageUI.fallback2d"
      ref="calloutRef"
      class="rhine-stage__callout"
      :aria-hidden="String(isShowPlayerDetail)"
      aria-live="polite"
    >
      <div class="rhine-stage__callout-kicker">
        <span>{{ columnMeta.en }}</span><i>/</i><span>{{ columnMeta.zh }}</span>
      </div>
      <div class="rhine-stage__callout-file">
        <span>FILE NUMBER:</span>
        <strong>X-<RhineRollingNumber :value="selectedItem.index" :digits="3" :animated="!selectedItem.empty" /></strong>
      </div>
      <div class="rhine-stage__callout-rule" />
      <div :key="selectedItem.key" class="rhine-stage__callout-title">
        <h2 :title="selectedItem.name">{{ selectedItem.name }}</h2>
        <span>REFERENCE AREA</span>
      </div>
      <div class="rhine-stage__callout-sub">
        <span>{{ selectedItem.subtitle }}</span>
        <i>·</i>
        <span>{{ selectedItem.album }}</span>
      </div>
      <button type="button" class="rhine-stage__access" @click="activateSelected">
        <span>ACCESS FILE</span>
        <i>→</i>
      </button>
    </aside>

    <!-- 2D fallback grid when WebGL is lost / unified stage fails to load -->
    <section v-if="stageUI.fallback2d && !isShowPlayerDetail" class="rhine-stage__fallback" aria-label="2D 档案索引兜底">
      <div class="rhine-stage__fallback-head">
        <div>
          <b>3D STAGE OFFLINE / 2D ARCHIVE FALLBACK</b>
          <span>{{ stageUI.fallbackNotice || '3D 主舞台不可用，已切换至 2D 档案索引' }}</span>
        </div>
        <button type="button" @click="retryStage3d">重新载入 3D 舞台 ↗</button>
      </div>
      <div class="rhine-stage__fallback-grid">
        <button
          v-for="item in columnItems"
          :key="item.key"
          type="button"
          class="rhine-stage__fallback-card"
          :class="{ 'is-active': selectedRow === item.slot }"
          @click="selectCell(selectedLane, item.slot)"
          @dblclick="activateSelected"
        >
          <span class="rhine-stage__fallback-cover">
            <img v-if="item.coverUrl" :src="item.coverUrl" alt="" loading="lazy" />
            <i v-else>X-{{ archiveItemNumber(item) }}</i>
          </span>
          <span class="rhine-stage__fallback-copy">
            <em>{{ archiveColumnLabel(selectedLane).en }} / X-{{ archiveItemNumber(item) }}</em>
            <strong>{{ item.name }}</strong>
            <span>{{ item.subtitle }}</span>
          </span>
        </button>
      </div>
    </section>

    <!-- bottom HUD navigation -->
    <footer class="rhine-stage__bottom" :aria-hidden="String(isShowPlayerDetail)">
      <div class="rhine-stage__select">
        <div class="rhine-stage__micro">ARCHIVE / SELECT</div>
        <div class="rhine-stage__counter">
          <span class="rhine-stage__counter-main"><RhineRollingNumber :value="selectedRow + 1" :digits="2" /></span>
          <span class="rhine-stage__counter-total">/ 08</span>
        </div>
        <div class="rhine-stage__foot-left"><i>•</i> SESSION AUTHORIZED</div>
      </div>

      <div class="rhine-stage__ticks">
        <button type="button" class="rhine-ticknav" aria-label="上一份档案（↑）" title="上一份档案 ↑" @click="moveRow(-1)">↑</button>
        <div class="rhine-stage__tickbar" role="tablist" aria-label="档案槽位 01-08">
          <button
            v-for="n in ARCHIVE_ROWS"
            :key="n"
            type="button"
            class="rhine-stage__tick"
            :class="{ 'is-active': selectedRow === n - 1 }"
            role="tab"
            :aria-selected="String(selectedRow === n - 1)"
            :aria-label="`档案 ${String(n).padStart(2, '0')}`"
            @click="selectCell(selectedLane, n - 1)"
          >
            <i />
            <span>{{ n }}</span>
          </button>
        </div>
        <button type="button" class="rhine-ticknav" aria-label="下一份档案（↓）" title="下一份档案 ↓" @click="moveRow(1)">↓</button>
      </div>

      <div class="rhine-stage__column">
        <button type="button" class="rhine-colnav" aria-label="上一分类（←）" title="上一分类 ←" @click="moveColumn(-1)">←</button>
        <div class="rhine-stage__column-copy">
          <div class="rhine-stage__micro">COLUMN {{ columnCountLabel }}</div>
          <div :key="columnMeta.id" class="rhine-stage__column-name">
            {{ columnMeta.zh }} <em>{{ columnMeta.short }}</em>
          </div>
        </div>
        <button type="button" class="rhine-colnav" aria-label="下一分类（→）" title="下一分类 →" @click="moveColumn(1)">→</button>
      </div>

      <div class="rhine-stage__meta">
        <div class="rhine-stage__powered">POWERED BY RHINE LAB <i>—</i></div>
        <button type="button" class="rhine-stage__now" :disabled="!hasTrack" :title="hasTrack ? '进入当前播放详情' : '当前没有正在播放的歌曲'" @click="openCurrentDetail">
          <span class="rhine-stage__now-art">
            <img v-if="nowPlayingPic" :src="nowPlayingPic" alt="" />
            <i v-else>♪</i>
          </span>
          <span class="rhine-stage__now-copy">
            <em>NOW PLAYING / 正在播放</em>
            <strong>{{ hasTrack ? nowPlayingName : 'NO ACTIVE SIGNAL' }}</strong>
          </span>
          <i class="rhine-stage__now-arrow">↗</i>
        </button>
        <div class="rhine-stage__foot-right">
          <span>{{ footerName }}</span><span>/</span><RhineRollingClock /><span>REINITIALIZE ↗</span>
        </div>
      </div>
    </footer>

    <div class="rhine-stage__hints" :aria-hidden="String(isShowPlayerDetail)">
      ← → 切换分类 / ↑ ↓ 选定档案 / ENTER 访问 / / 打开曲库索引
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from '@common/utils/vueTools'
import { LIST_IDS } from '@common/constants'
import { getListMusics } from '@renderer/store/list/listManage'
import { musicInfo, playMusicInfo, playInfo, isShowPlayerDetail } from '@renderer/store/player/state'
import { setShowPlayerDetail } from '@renderer/store/player/action'
import { searchText } from '@renderer/store/search/state'
import { closeWindow, minWindow } from '@renderer/utils/ipc'
import { rhineState, toggleRhineAppearance, toggleRhinePerf2d } from '../theme'
import { stageUI, openArchiveDrawer, drawerOpen, triggerStageFallback, retryStage3d } from '../stageState'
import {
  setUnifiedStageHandle,
  getUnifiedStageHandle,
  emitUnifiedStageFrame,
  onStageAnchor,
  type UnifiedStageHandle,
} from '../stageBridge'
import {
  archiveDeck,
  ARCHIVE_COLUMNS_META,
  ARCHIVE_ROWS,
  refreshArchiveDeck,
  playArchiveItem,
  archiveItemDrawerPath,
  archiveItemTrackInfo,
  archiveItemNumber,
  archiveColumnLabel,
  archiveColumnCountLabel,
  type ArchiveItem,
} from '../archiveData'
import type { ArchiveTrackInfo } from '../three/label'
import type { RhineUnifiedStage } from '../three/unifiedStage'
import RhineRollingNumber from './RhineRollingNumber.vue'
import RhineRollingClock from './RhineRollingClock.vue'

const rootRef = ref<HTMLElement | null>(null)
const hostRef = ref<HTMLElement | null>(null)
const calloutRef = ref<HTMLElement | null>(null)

const selectedLane = ref(2)
const selectedRow = ref(2)
const ready = ref(false)
const savedCount = ref(0)

const wrap = (value: number, period: number) => ((value % period) + period) % period

const fallbackItem = computed<ArchiveItem>(() => ({
  key: 'pending',
  kind: 'empty',
  index: selectedLane.value * ARCHIVE_ROWS + selectedRow.value + 1,
  lane: selectedLane.value,
  slot: selectedRow.value,
  name: 'ACCESSING ARCHIVE',
  subtitle: 'LOADING REGISTER',
  album: 'ARCHIVE STANDBY',
  source: 'none',
  coverUrl: null,
  badge: 'LOADING',
  empty: true,
}))
const selectedItem = computed<ArchiveItem>(() => archiveDeck.columns[selectedLane.value]?.[selectedRow.value] ?? fallbackItem.value)
const columnItems = computed<ArchiveItem[]>(() => archiveDeck.columns[selectedLane.value] ?? [])
const columnMeta = computed(() => ARCHIVE_COLUMNS_META[selectedLane.value] ?? ARCHIVE_COLUMNS_META[0]!)
const columnCountLabel = computed(() => archiveColumnCountLabel(selectedLane.value))
const selectedTrackInfo = computed<ArchiveTrackInfo>(() => archiveItemTrackInfo(selectedItem.value))

const hasTrack = computed(() => !!playMusicInfo.musicInfo && !!musicInfo.name)
const nowPlayingName = computed(() => firstText(musicInfo.name, 'UNTITLED ARCHIVE'))
const nowPlayingPic = computed(() => musicInfo.pic ?? '')
const footerName = computed(() => {
  const raw = firstText(musicInfo.singer, musicInfo.name, 'RHINE LAB').trim()
  const clean = raw.split(/[、,/&]/)[0]?.trim() ?? ''
  const label = clean.length ? clean : 'RHINE LAB'
  return label.slice(0, 16).toUpperCase()
})

function firstText(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (value) return value
  }
  return ''
}

function currentDetailTrack(): ArchiveTrackInfo {
  const m = playMusicInfo.musicInfo as unknown as {
    name?: string
    singer?: string
    source?: string
    meta?: { albumName?: string, picUrl?: string | null }
  } | null
  const indexRaw = Number(playInfo.playIndex ?? playInfo.playerPlayIndex ?? 0)
  const index = Number.isFinite(indexRaw) && indexRaw >= 0 ? Math.round(indexRaw) + 1 : 1
  const cover = firstText(musicInfo.pic, m?.meta?.picUrl)
  return {
    index,
    name: firstText(musicInfo.name, m?.name, '未在播放 / NO ARCHIVE'),
    singer: firstText(musicInfo.singer, m?.singer, 'UNKNOWN ARTIST'),
    album: firstText(musicInfo.album, m?.meta?.albumName),
    source: firstText(m?.source, 'none'),
    coverUrl: cover.length ? cover : null,
  }
}

// ---------------------------------------------------------------------------
// Unified stage lifecycle
// ---------------------------------------------------------------------------

let stage: RhineUnifiedStage | null = null
let stageToken = 0
let mounted = false
let anchorUnsub: (() => void) | null = null
let dataTimer = 0
let wheelLock = 0

function applyExternalPause() {
  stage?.setPaused(drawerOpen.value || stageUI.viewerOpen || stageUI.fallback2d)
}

function teardownStage() {
  stageToken++
  setUnifiedStageHandle(null)
  if (stage) {
    try { stage.dispose() } catch { /* ignore disposal errors */ }
    stage = null
  }
  ready.value = false
  stageUI.stageReady = false
}

async function mountStage() {
  if (!mounted || rhineState.perf2d || rhineState.fixed2d) return
  teardownStage()
  const token = ++stageToken
  stageUI.fallback2d = false
  stageUI.fallbackNotice = ''
  await nextTick()
  const host = hostRef.value
  if (!mounted || token !== stageToken || !host) return
  try {
    const mod = await import(/* webpackChunkName: "rhine-three-unified" */ '../three/unifiedStage')
    if (!mounted || token !== stageToken || !hostRef.value) return
    const instance: RhineUnifiedStage = new mod.RhineUnifiedStage(hostRef.value, {
      theme: rhineState.appearance,
      track: currentHeroTrack(),
      initialLane: selectedLane.value,
      initialRow: selectedRow.value,
      onReady: () => {
        if (token !== stageToken || stage !== instance) return
        ready.value = true
        stageUI.stageReady = true
        applyExternalPause()
        if (isShowPlayerDetail.value) {
          instance.setHeroTrack(currentDetailTrack())
          instance.setMode('detail')
          instance.restartDecryption()
        }
      },
      onContextLost: () => {
        if (token !== stageToken) return
        triggerStageFallback('WebGL 上下文丢失，已自动回退 2D 档案索引')
        teardownStage()
      },
      onError: (message) => {
        if (token !== stageToken) return
        triggerStageFallback(`3D 主舞台载入失败：${message || '未知错误'}`)
        teardownStage()
      },
      onSelectCell: (lane, row) => { selectCell(lane, row) },
      onActivateCell: (lane, row) => {
        selectCell(lane, row)
        void activateSelected()
      },
      onFrame: (frame, clarity, detail) => {
        emitUnifiedStageFrame(frame, detail)
        void clarity
      },
    })
    stage = instance
    const handle: UnifiedStageHandle = {
      setMode: (mode) => { instance.setMode(mode) },
      restartDecryption: () => { instance.restartDecryption() },
      setHeroTrack: (info) => { instance.setHeroTrack(info) },
      setSelection: (lane, row) => { instance.setSelection(lane, row) },
      setDetailOverlay: (overlay) => { instance.setDetailOverlay(overlay) },
      setTheme: (theme) => { instance.setTheme(theme) },
      setPaused: (paused) => { instance.setPaused(paused) },
      isReady: () => instance.isReady(),
    }
    setUnifiedStageHandle(handle)
    applyExternalPause()
    instance.start()
    await instance.load()
    if (token !== stageToken && stage === instance) teardownStage()
  } catch (error) {
    if (token !== stageToken) return
    const message = error instanceof Error ? error.message : String(error)
    console.error('[rhine] failed to load unified stage', error)
    triggerStageFallback(`3D 主舞台载入失败：${message}`)
    teardownStage()
  }
}

function currentHeroTrack(): ArchiveTrackInfo {
  return isShowPlayerDetail.value ? currentDetailTrack() : selectedTrackInfo.value
}

// ---------------------------------------------------------------------------
// Selection + activation
// ---------------------------------------------------------------------------

function selectCell(lane: number, row: number) {
  const nextLane = wrap(lane, 5)
  const nextRow = wrap(row, ARCHIVE_ROWS)
  selectedLane.value = nextLane
  selectedRow.value = nextRow
  getUnifiedStageHandle()?.setSelection(nextLane, nextRow)
}

function moveColumn(delta: number) {
  selectCell(selectedLane.value + delta, selectedRow.value)
  void refreshArchiveDeck()
}

function moveRow(delta: number) {
  selectCell(selectedLane.value, selectedRow.value + delta)
}

async function activateSelected() {
  const item = selectedItem.value
  if (!item) return
  if (item.kind === 'track') {
    await playArchiveItem(item)
    setShowPlayerDetail(true)
    return
  }
  const path = archiveItemDrawerPath(item)
  if (path) openArchiveDrawer(path, item.lane === 4)
}

function openCurrentDetail() {
  if (!hasTrack.value) return
  setShowPlayerDetail(true)
}

// ---------------------------------------------------------------------------
// HUD actions
// ---------------------------------------------------------------------------

function openIndexSearch() {
  openArchiveDrawer('/search', true)
}

function openSavedDrawer() {
  openArchiveDrawer(`/list?id=${encodeURIComponent(LIST_IDS.LOVE)}`)
}

function openSettingsDrawer() {
  openArchiveDrawer('/setting')
}

const minimize = () => { minWindow() }
const closeApp = () => { closeWindow() }

async function refreshSaved() {
  try {
    const list = await getListMusics(LIST_IDS.LOVE)
    savedCount.value = Array.isArray(list) ? list.length : 0
  } catch { /* ignore when IPC unavailable */ }
}

// ---------------------------------------------------------------------------
// Callout anchor positioning (direct style writes; no per-frame Vue renders)
// ---------------------------------------------------------------------------

function handleAnchor(anchor: { x: number, y: number } | null) {
  const el = calloutRef.value
  const root = rootRef.value
  if (!el || !root) return
  if (!anchor) {
    el.style.opacity = '0'
    return
  }
  const rect = root.getBoundingClientRect()
  const relX = anchor.x - rect.left
  const relY = anchor.y - rect.top
  const cw = el.offsetWidth || 360
  const ch = el.offsetHeight || 190
  let left = relX + Math.max(24, rect.width * 0.032)
  let top = relY - ch * 0.36
  if (left + cw > rect.width - 26) left = relX - cw - 26
  if (left < 24) left = relX + 24
  left = Math.max(24, Math.min(rect.width - cw - 24, left))
  top = Math.max(82, Math.min(rect.height - ch - 168, top))
  el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`
  el.style.opacity = '1'
}

// ---------------------------------------------------------------------------
// Keyboard + wheel takeover (only on the bare 3D overview array)
// ---------------------------------------------------------------------------

function isEditableTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable || !!el.closest?.('[contenteditable="true"]')
}

function hasBlockingLayer() {
  const root = document.getElementById('root')
  if (root?.classList.contains('show-modal')) return true
  const menus = document.querySelectorAll<HTMLElement>('#root ul[role="toolbar"]')
  for (const menu of Array.from(menus)) {
    if (menu.getAttribute('aria-hidden') === 'true') continue
    if (menu.getClientRects().length === 0) continue
    const style = window.getComputedStyle(menu)
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none' || Number(style.opacity) === 0) continue
    return true
  }
  return false
}

function onKeydown(event: KeyboardEvent) {
  if (!mounted || !rhineState.enabled) return
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
  if (drawerOpen.value || isShowPlayerDetail.value || stageUI.viewerOpen) return
  if (isEditableTarget(event.target)) return
  if (hasBlockingLayer()) return
  switch (event.key) {
    case 'ArrowLeft':
      event.preventDefault(); event.stopPropagation(); moveColumn(-1); break
    case 'ArrowRight':
      event.preventDefault(); event.stopPropagation(); moveColumn(1); break
    case 'ArrowUp':
      event.preventDefault(); event.stopPropagation(); moveRow(-1); break
    case 'ArrowDown':
      event.preventDefault(); event.stopPropagation(); moveRow(1); break
    case 'Enter':
      if (event.repeat) return
      event.preventDefault(); event.stopPropagation(); void activateSelected(); break
    case '/':
      event.preventDefault(); event.stopPropagation(); openIndexSearch(); break
    default:
      break
  }
}

function onWheel(event: WheelEvent) {
  if (!mounted || !rhineState.enabled) return
  if (drawerOpen.value || isShowPlayerDetail.value || stageUI.viewerOpen) return
  if (event.ctrlKey) return
  const host = hostRef.value
  if (!host || !(event.target instanceof Node) || !host.contains(event.target)) return
  if (Math.abs(event.deltaY) < 3) return
  event.preventDefault()
  const now = performance.now()
  if (now < wheelLock) return
  wheelLock = now + 170
  moveRow(event.deltaY > 0 ? 1 : -1)
}

function onWindowFocus() {
  void refreshArchiveDeck()
  void refreshSaved()
}

// ---------------------------------------------------------------------------
// Watchers + lifecycle
// ---------------------------------------------------------------------------

watch(() => rhineState.appearance, (appearance) => {
  getUnifiedStageHandle()?.setTheme(appearance)
})

watch([drawerOpen, () => stageUI.viewerOpen], () => {
  applyExternalPause()
})

watch(() => stageUI.fallback2d, (fallback) => {
  if (fallback) teardownStage()
  else applyExternalPause()
})

watch(() => stageUI.reloadNonce, () => {
  if (!mounted) return
  stageUI.fallback2d = false
  void mountStage()
})

watch(selectedTrackInfo, (info) => {
  if (isShowPlayerDetail.value) return
  getUnifiedStageHandle()?.setHeroTrack(info)
})

watch(isShowPlayerDetail, (open) => {
  const handle = getUnifiedStageHandle()
  if (!handle) return
  if (open) {
    handle.setHeroTrack(currentDetailTrack())
    handle.setMode('detail')
    handle.restartDecryption()
  } else {
    handle.setMode('overview')
    handle.setHeroTrack(selectedTrackInfo.value)
    void refreshArchiveDeck()
    void refreshSaved()
  }
})

watch(
  () => [musicInfo.id, musicInfo.name, musicInfo.singer, musicInfo.pic, playInfo.playIndex, playInfo.playerPlayIndex],
  () => {
    if (!isShowPlayerDetail.value) return
    const handle = getUnifiedStageHandle()
    if (!handle) return
    handle.setHeroTrack(currentDetailTrack())
    handle.restartDecryption()
  },
)

watch(searchText, () => { void refreshArchiveDeck() })

onMounted(async() => {
  mounted = true
  anchorUnsub = onStageAnchor(handleAnchor)
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('focus', onWindowFocus)
  void refreshArchiveDeck()
  void refreshSaved()
  dataTimer = window.setInterval(() => {
    if (document.visibilityState === 'hidden') return
    if (!isShowPlayerDetail.value && !drawerOpen.value && !stageUI.viewerOpen) {
      void refreshArchiveDeck()
      void refreshSaved()
    }
  }, 9000)
  await nextTick()
  void mountStage()
})

onBeforeUnmount(() => {
  mounted = false
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('wheel', onWheel)
  window.removeEventListener('focus', onWindowFocus)
  window.clearInterval(dataTimer)
  dataTimer = 0
  anchorUnsub?.()
  anchorUnsub = null
  teardownStage()
})
</script>

<style lang="less">
/* ============ Rhine Stage — Phase 3B overview array HUD ============ */

.rhine-stage {
  position: absolute;
  inset: 0;
  z-index: 6;
  overflow: hidden;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  -webkit-font-smoothing: antialiased;
  user-select: none;
  pointer-events: none;
  background: var(--rhine-paper);
  * { box-sizing: border-box; }
}
.rhine-stage__canvas-host {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: auto;
  canvas { display: block; width: 100%; height: 100%; outline: none; }
}
.rhine-stage__grain {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  opacity: .55;
  background-image:
    repeating-linear-gradient(0deg, rgba(var(--rhine-ink-rgb), .022) 0 1px, transparent 1px 4px),
    radial-gradient(120% 110% at 50% 46%, transparent 56%, rgba(var(--rhine-ink-rgb), .075) 100%);
}
html[data-rhine='dark'] .rhine-stage__grain {
  opacity: .7;
  background-image:
    repeating-linear-gradient(0deg, rgba(255, 255, 255, .02) 0 1px, transparent 1px 4px),
    radial-gradient(120% 110% at 50% 46%, transparent 52%, rgba(0, 0, 0, .36) 100%);
}

/* ---------- top HUD ---------- */
.rhine-stage__top {
  position: absolute;
  z-index: 5;
  top: 18px;
  left: 28px;
  right: 18px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  pointer-events: auto;
  -webkit-app-region: drag;
  transition: opacity 180ms ease;
  user-select: none;
}
.rhine-stage__brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1;
  color: var(--rhine-ink);
  pointer-events: none;
  strong {
    font-size: clamp(23px, 2.5vw, 38px);
    font-weight: 700;
    letter-spacing: .075em;
    white-space: nowrap;
  }
  span {
    font-size: clamp(9px, .84vw, 13px);
    font-weight: 500;
    letter-spacing: .115em;
    color: var(--rhine-ink);
    opacity: .88;
    white-space: nowrap;
  }
  em {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-style: normal;
    font-size: clamp(12px, 1.12vw, 18px);
    font-weight: 500;
    letter-spacing: .09em;
    color: var(--rhine-ink);
    white-space: nowrap;
    b {
      font-size: clamp(26px, 2.75vw, 43px);
      font-weight: 700;
      line-height: .8;
      letter-spacing: .015em;
    }
  }
}
.rhine-stage__tools {
  display: flex;
  align-items: center;
  gap: clamp(5px, .95vw, 16px);
  padding-top: 3px;
  flex: none;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}
.rhine-stage__tool {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 2px;
  font-family: inherit;
  font-size: clamp(8.5px, .78vw, 10.5px);
  font-weight: 600;
  letter-spacing: .1em;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color 160ms ease, opacity 160ms ease;
  &:hover { color: var(--rhine-accent); }
  kbd {
    font-family: inherit;
    font-size: 8px;
    letter-spacing: .04em;
    padding: 2px 4px;
    border: 1px solid var(--rhine-line);
    color: var(--rhine-muted);
  }
  :global(.rn-root) { letter-spacing: 0; font-weight: 700; }
}
.rhine-stage__glyph {
  font-style: normal;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
}
.rhine-stage__winsep {
  width: 1px;
  height: 15px;
  background: var(--rhine-line-soft);
  margin: 0 1px;
  flex: none;
}
.rhine-stage__winbtn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  width: 22px;
  height: 24px;
  padding: 0;
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;
  &:hover { background: var(--rhine-accent-soft); }
}
.rhine-stage__winbtn--close:hover {
  background: var(--rhine-close-bg);
  color: var(--rhine-close-fg);
}

/* ---------- focus callout ---------- */
.rhine-stage__callout {
  position: absolute;
  z-index: 4;
  left: 0;
  top: 0;
  width: clamp(270px, 27vw, 410px);
  padding: 0;
  pointer-events: none;
  opacity: 0;
  will-change: transform, opacity;
  transition: opacity 220ms ease;
}
.rhine-stage__callout-kicker {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: clamp(8.5px, .72vw, 10px);
  font-weight: 600;
  letter-spacing: .16em;
  color: var(--rhine-muted);
  white-space: nowrap;
  margin-bottom: 7px;
  i { font-style: normal; opacity: .55; }
}
.rhine-stage__callout-file {
  display: flex;
  align-items: baseline;
  gap: 7px;
  font-size: clamp(9px, .8vw, 11px);
  font-weight: 600;
  letter-spacing: .11em;
  white-space: nowrap;
  color: var(--rhine-ink);
  strong {
    font-size: clamp(23px, 2.25vw, 34px);
    font-weight: 700;
    letter-spacing: .015em;
    line-height: 1;
    display: inline-flex;
    align-items: baseline;
    white-space: nowrap;
  }
}
.rhine-stage__callout-rule {
  height: 1px;
  width: 100%;
  margin: 10px 0 12px;
  background: rgba(var(--rhine-ink-rgb), .3);
}
.rhine-stage__callout-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  animation: rhineCalloutRoll 340ms cubic-bezier(.22, 1, .36, 1) both;
  h2 {
    margin: 0;
    min-width: 0;
    font-size: clamp(19px, 1.85vw, 28px);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: .005em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--rhine-ink);
  }
  > span {
    flex: none;
    font-size: 8px;
    font-weight: 600;
    letter-spacing: .15em;
    color: var(--rhine-muted);
    white-space: nowrap;
  }
}
.rhine-stage__callout-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: clamp(9.5px, .82vw, 11.5px);
  font-weight: 500;
  letter-spacing: .05em;
  color: var(--rhine-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  i { font-style: normal; opacity: .5; }
  span { overflow: hidden; text-overflow: ellipsis; }
}
.rhine-stage__access {
  appearance: none;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 15px;
  min-width: 178px;
  padding: 9px 12px 9px 14px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .32);
  background: rgba(var(--rhine-paper-rgb), .2);
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .17em;
  line-height: 1;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
  i { font-style: normal; font-size: 13px; line-height: 1; letter-spacing: 0; }
  &:hover {
    background: var(--rhine-ink);
    border-color: var(--rhine-ink);
    color: var(--rhine-paper);
  }
}
@keyframes rhineCalloutRoll {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

/* ---------- bottom HUD ---------- */
.rhine-stage__bottom {
  position: absolute;
  z-index: 4;
  left: 30px;
  right: 28px;
  bottom: 28px;
  display: flex;
  align-items: flex-end;
  gap: clamp(16px, 3.1vw, 58px);
  pointer-events: none;
  transition: opacity 180ms ease;
}
.rhine-stage__micro {
  font-size: clamp(8px, .7vw, 9.5px);
  font-weight: 600;
  letter-spacing: .17em;
  color: var(--rhine-muted);
  white-space: nowrap;
  line-height: 1;
}
.rhine-stage__select {
  flex: none;
  min-width: 122px;
  pointer-events: none;
}
.rhine-stage__counter {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-top: 7px;
  color: var(--rhine-ink);
  white-space: nowrap;
  line-height: .9;
}
.rhine-stage__counter-main {
  display: inline-flex;
  align-items: baseline;
  font-size: clamp(42px, 4.3vw, 66px);
  font-weight: 700;
  letter-spacing: 0;
  line-height: .82;
  :global(.rn-root) { letter-spacing: 0; font-weight: 700; }
}
.rhine-stage__counter-total {
  font-size: clamp(16px, 1.4vw, 22px);
  font-weight: 500;
  letter-spacing: .04em;
  color: var(--rhine-ink);
}
.rhine-stage__foot-left {
  margin-top: 16px;
  font-size: clamp(7.5px, .64vw, 9px);
  font-weight: 600;
  letter-spacing: .13em;
  color: var(--rhine-muted);
  white-space: nowrap;
  i { font-style: normal; color: var(--rhine-ink); margin-right: 4px; }
}

.rhine-stage__ticks {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 23px;
  pointer-events: auto;
}
.rhine-ticknav,
.rhine-colnav {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  width: 24px;
  height: 24px;
  padding: 0;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: color 160ms ease, transform 160ms ease;
  &:hover { color: var(--rhine-accent); transform: translateY(-1px); }
}
.rhine-ticknav { margin-bottom: 6px; }
.rhine-stage__tickbar {
  display: flex;
  align-items: flex-end;
  gap: clamp(4px, .5vw, 8px);
  height: 52px;
}
.rhine-stage__tick {
  appearance: none;
  border: 0;
  padding: 0;
  width: 13px;
  height: 100%;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  cursor: pointer;
  color: var(--rhine-muted);
  font-family: inherit;
  i {
    display: block;
    width: 1.5px;
    height: 15px;
    background: var(--rhine-ink);
    opacity: .48;
    transition: height 400ms cubic-bezier(.16, 1, .3, 1), width 400ms cubic-bezier(.16, 1, .3, 1), opacity 260ms ease, background-color 260ms ease;
  }
  span {
    font-size: 7.5px;
    font-weight: 600;
    letter-spacing: .04em;
    line-height: 1;
    opacity: .62;
    transition: opacity 260ms ease;
  }
  &:hover i { height: 25px; opacity: .8; }
  &.is-active i {
    height: 37px;
    width: 2.5px;
    opacity: 1;
    background: var(--rhine-accent);
  }
  &.is-active span { opacity: 1; color: var(--rhine-ink); }
}

.rhine-stage__column {
  flex: none;
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 20px;
  pointer-events: auto;
}
.rhine-stage__column-copy {
  min-width: 112px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.rhine-stage__column-name {
  font-size: clamp(12.5px, 1.15vw, 17px);
  font-weight: 700;
  letter-spacing: .055em;
  color: var(--rhine-ink);
  white-space: nowrap;
  display: flex;
  align-items: baseline;
  gap: 7px;
  animation: rhineColumnRoll 320ms cubic-bezier(.22, 1, .36, 1) both;
  em {
    font-style: normal;
    font-size: 8px;
    font-weight: 600;
    letter-spacing: .14em;
    color: var(--rhine-muted);
  }
}
@keyframes rhineColumnRoll {
  from { opacity: 0; transform: translateY(9px); }
  to { opacity: 1; transform: translateY(0); }
}

.rhine-stage__meta {
  margin-left: auto;
  flex: none;
  width: min(286px, 27vw);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: auto;
}
.rhine-stage__powered {
  font-size: clamp(8.5px, .76vw, 10.5px);
  font-weight: 700;
  letter-spacing: .14em;
  color: var(--rhine-ink);
  white-space: nowrap;
  i { font-style: normal; color: var(--rhine-accent); margin-left: 3px; }
}
.rhine-stage__now {
  appearance: none;
  border: 1px solid rgba(var(--rhine-ink-rgb), .2);
  background: rgba(var(--rhine-paper-rgb), .3);
  color: var(--rhine-ink);
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease, opacity 180ms ease;
  &:hover:not(:disabled) {
    border-color: var(--rhine-ink);
    background: rgba(var(--rhine-paper-rgb), .56);
  }
  &:disabled { opacity: .55; cursor: default; }
}
.rhine-stage__now-art {
  flex: none;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--rhine-ink-rgb), .08);
  border: 1px solid rgba(var(--rhine-ink-rgb), .15);
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; display: block; filter: saturate(.8); }
  i { font-style: normal; font-size: 13px; color: var(--rhine-muted); }
}
.rhine-stage__now-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  line-height: 1;
  em {
    font-style: normal;
    font-size: 7.5px;
    font-weight: 600;
    letter-spacing: .14em;
    color: var(--rhine-muted);
    white-space: nowrap;
  }
  strong {
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: .04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.rhine-stage__now-arrow {
  margin-left: auto;
  font-style: normal;
  font-size: 12px;
  color: var(--rhine-muted);
  flex: none;
}
.rhine-stage__foot-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  font-size: clamp(7.5px, .64vw, 9px);
  font-weight: 500;
  letter-spacing: .11em;
  color: var(--rhine-muted);
  white-space: nowrap;
  width: 100%;
  overflow: hidden;
}
.rhine-stage__hints {
  position: absolute;
  z-index: 4;
  left: 50%;
  bottom: 7px;
  transform: translateX(-50%);
  font-size: clamp(7.5px, .65vw, 9px);
  font-weight: 500;
  letter-spacing: .15em;
  color: var(--rhine-muted);
  opacity: .78;
  white-space: nowrap;
  pointer-events: none;
  transition: opacity 180ms ease;
}

/* ---------- 2D fallback grid ---------- */
.rhine-stage__fallback {
  position: absolute;
  z-index: 6;
  left: 50%;
  top: 50%;
  width: min(760px, calc(100% - 64px));
  max-height: calc(100% - 250px);
  transform: translate(-50%, -48%);
  background: rgba(var(--rhine-panel-rgb), .92);
  border: 1px solid var(--rhine-line);
  box-shadow: 0 18px 60px rgba(var(--rhine-ink-rgb), .12);
  padding: 18px 20px 20px;
  pointer-events: auto;
  overflow: auto;
}
.rhine-stage__fallback-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
  b { display: block; font-size: 11px; letter-spacing: .14em; }
  span { display: block; margin-top: 4px; font-size: 10px; color: var(--rhine-muted); }
  button {
    appearance: none;
    flex: none;
    border: 1px solid var(--rhine-ink);
    background: transparent;
    color: var(--rhine-ink);
    padding: 8px 12px;
    font-family: inherit;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: .12em;
    cursor: pointer;
    &:hover { background: var(--rhine-ink); color: var(--rhine-paper); }
  }
}
.rhine-stage__fallback-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.rhine-stage__fallback-card {
  appearance: none;
  border: 1px solid rgba(var(--rhine-line-rgb), .6);
  background: rgba(var(--rhine-paper-rgb), .5);
  color: var(--rhine-ink);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease;
  &.is-active { border-color: var(--rhine-ink); background: rgba(var(--rhine-paper-rgb), .92); }
  &:hover { border-color: var(--rhine-accent); }
}
.rhine-stage__fallback-cover {
  flex: none;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--rhine-ink-rgb), .07);
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; }
  i { font-style: normal; font-size: 8px; font-weight: 700; letter-spacing: .06em; color: var(--rhine-muted); }
}
.rhine-stage__fallback-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  em { font-style: normal; font-size: 7.5px; letter-spacing: .12em; color: var(--rhine-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  strong { font-size: 11.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  span { font-size: 9.5px; color: var(--rhine-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}

/* ---------- detail mode: keep canvas, hide overview HUD ---------- */
.rhine-stage.is-detail .rhine-stage__top,
.rhine-stage.is-detail .rhine-stage__callout,
.rhine-stage.is-detail .rhine-stage__bottom,
.rhine-stage.is-detail .rhine-stage__hints {
  opacity: 0;
  pointer-events: none;
  visibility: hidden;
}
.rhine-stage.is-detail .rhine-stage__grain { opacity: .35; }

/* ---------- compact desktop / 828×540 ---------- */
@media (max-width: 1040px) {
  .rhine-stage__top { top: 14px; left: 18px; right: 12px; }
  .rhine-stage__brand strong { font-size: 22px; }
  .rhine-stage__brand span { font-size: 8.5px; }
  .rhine-stage__brand em { font-size: 11px; b { font-size: 25px; } }
  .rhine-stage__tools { gap: 7px; }
  .rhine-stage__tool span { display: none; }
  .rhine-stage__tool--icon .rhine-stage__tool-label { display: none; }
  .rhine-stage__tool kbd { display: none; }
  .rhine-stage__tool { font-size: 10px; gap: 4px; }
  .rhine-stage__glyph { font-size: 14px; }

  .rhine-stage__callout { width: 270px; }
  .rhine-stage__callout-file strong { font-size: 22px; }
  .rhine-stage__callout-title h2 { font-size: 18px; }
  .rhine-stage__callout-sub { font-size: 9.5px; }

  .rhine-stage__bottom { left: 18px; right: 16px; bottom: 26px; gap: 13px; }
  .rhine-stage__counter-main { font-size: 40px; }
  .rhine-stage__counter-total { font-size: 15px; }
  .rhine-stage__ticks { gap: 5px; margin-bottom: 20px; }
  .rhine-stage__tickbar { gap: 3px; height: 46px; }
  .rhine-stage__tick { width: 10px; }
  .rhine-ticknav, .rhine-colnav { width: 20px; height: 22px; font-size: 12px; }
  .rhine-stage__column { gap: 5px; margin-bottom: 17px; }
  .rhine-stage__column-copy { min-width: 96px; gap: 5px; }
  .rhine-stage__column-name { font-size: 12px; em { display: none; } }
  .rhine-stage__meta { width: 184px; gap: 6px; }
  .rhine-stage__powered { font-size: 8px; letter-spacing: .1em; }
  .rhine-stage__now { padding: 5px 6px; gap: 6px; }
  .rhine-stage__now-art { width: 26px; height: 26px; }
  .rhine-stage__now-copy em { font-size: 6.5px; }
  .rhine-stage__now-copy strong { font-size: 9px; }
  .rhine-stage__foot-right { font-size: 7px; gap: 4px; }
  .rhine-stage__hints { font-size: 7px; letter-spacing: .09em; bottom: 6px; }
  .rhine-stage__foot-left { margin-top: 10px; font-size: 7px; }
  .rhine-stage__fallback { max-height: calc(100% - 200px); padding: 14px; }
}
</style>
