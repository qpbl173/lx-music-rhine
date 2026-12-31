<template>
  <div
    ref="rootRef"
    class="rhine-stage"
    :class="{ 'is-ready': ready, 'is-detail': isShowPlayerDetail, 'is-fallback': stageUI.fallback2d, 'is-drawer': drawerOpen, 'is-hidden': rhineState.fixed2d }"
    :data-state="stageUI.fallback2d ? 'fallback2d' : ready ? 'ready' : 'loading'"
    :data-theme="rhineState.appearance"
    :data-lane="selectedLane"
    :data-row="selectedRow"
  >
    <div ref="hostRef" class="rhine-stage__canvas-host" data-rhine-stage="unified" />
    <div class="rhine-stage__atmosphere" aria-hidden="true" />
    <div class="rhine-stage__grain" aria-hidden="true" />

    <!-- top HUD: draggable shell, buttons explicitly no-drag -->
    <header class="rhine-stage__top" :aria-hidden="String(isShowPlayerDetail)" @dblclick.self="toggleMaximize">
      <div class="rhine-stage__brand" aria-label="Rhine Lab — Synthesize Information — Analysis OS">
        <div class="rhine-stage__brand-inner">
          <h1>RHINE LAB</h1>
          <div class="rhine-stage__brand-sub">SYNTHESIZE INFORMATION</div>
          <p class="rhine-stage__brand-os">
            <span class="rhine-stage__brand-analysis" aria-hidden="true">
              <span
                v-for="(glyph, idx) in BRAND_ANALYSIS_GLYPHS"
                :key="idx"
                :style="{ left: `${glyph.left}px` }"
              >{{ glyph.ch }}</span>
            </span>
            <b>OS</b>
          </p>
        </div>
      </div>
      <div class="rhine-stage__tools">
        <span v-if="stageUI.stageTransitioning" class="rhine-stage__transition" role="status">3D 舞台切换中…</span>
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
        <button
          type="button"
          class="rhine-stage__tool"
          :disabled="stageUI.stageTransitioning"
          :title="stageUI.stageTransitioning ? '3D 舞台切换中…' : (rhineState.perf2d ? '切换为 3D 主舞台' : '切换为纯 2D 性能模式')"
          @click="toggleStagePerf2d"
        >
          <i class="rhine-stage__glyph">◫</i><span>{{ rhineState.perf2d ? '2D' : '3D' }}</span>
        </button>
        <button type="button" class="rhine-stage__tool rhine-stage__tool--icon" title="设置" aria-label="设置" @click="openSettingsDrawer">
          <i class="rhine-stage__glyph">⚙</i><span class="rhine-stage__tool-label">设置</span>
        </button>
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
        <template v-if="selectedItem.isPlaying">
          <span class="rhine-stage__live-dot">● 正在播放</span><i>/</i>
        </template>
        <span>{{ displayColumnZh }}</span>
      </div>
      <div class="rhine-stage__callout-file">
        <span class="rhine-stage__callout-label">FILE NUMBER:</span>
        <strong class="rhine-stage__callout-num">X-<RhineRollingNumber :value="selectedItem.index" :digits="3" :animated="!selectedItem.empty" /></strong>
      </div>
      <div :key="selectedItem.key" class="rhine-stage__callout-title">
        <h2 :title="selectedItem.name">{{ selectedItem.name }}</h2>
      </div>
      <div class="rhine-stage__callout-sub">
        <span>{{ selectedItem.subtitle }}</span>
        <template v-if="!selectedItem.empty && selectedItem.album">
          <i>·</i>
          <span>{{ selectedItem.album }}</span>
        </template>
      </div>
      <div class="rhine-stage__callout-actions">
        <button type="button" class="rhine-stage__access" @click="activateSelected">
          <span>{{ primaryActionLabel }}</span>
          <i>→</i>
        </button>
        <button
          v-if="selectedItem.kind === 'track' && selectedItem.music"
          type="button"
          class="rhine-stage__save"
          :class="{ 'is-saved': isSelectedSaved }"
          :title="isSelectedSaved ? '从我的收藏移除' : '收藏到我的收藏'"
          :aria-pressed="String(isSelectedSaved)"
          @click="toggleSelectedSave"
        >
          <i>{{ isSelectedSaved ? '♥' : '♡' }}</i>
          <span>{{ isSelectedSaved ? 'SAVED' : 'SAVE' }}</span>
        </button>
      </div>
    </aside>

    <!-- Rhine micro hover archive tag (direct DOM transform; pointer-events: none) -->
    <div
      ref="hoverTagRef"
      class="rhine-hover-tag"
      aria-hidden="true"
    >
      <span class="rhine-hover-tag__thumb">
        <img v-if="hoverTagCover" :src="hoverTagCover" alt="" />
        <i v-else>X-{{ hoverTagNumber }}</i>
      </span>
      <span class="rhine-hover-tag__body">
        <span class="rhine-hover-tag__meta">
          <span :class="{ 'is-live': hoverTagItem?.isPlaying }">
            {{ hoverTagItem?.isPlaying ? '● 正在播放' : `X-${hoverTagNumber} · ${hoverTagColumnZh}` }}
          </span>
          <i v-if="hoverTagSaved || hoverTagItem?.isPlaying" class="rhine-hover-tag__dot" />
        </span>
        <strong class="rhine-hover-tag__title">{{ hoverTagItem?.name || '' }}</strong>
        <em class="rhine-hover-tag__sub">{{ hoverTagItem?.subtitle || '' }}</em>
      </span>
      <span class="rhine-hover-tag__stem" />
    </div>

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
          <span class="rhine-stage__counter-main"><RhineRollingNumber :value="displayCounterValue" :digits="2" /></span>
          <span class="rhine-stage__counter-total">/ {{ displayCounterTotal }}</span>
        </div>
      </div>

      <div class="rhine-stage__center">
        <div class="rhine-stage__center-row">
          <div class="rhine-stage__ticks">
            <button type="button" class="rhine-ticknav" aria-label="上一份档案（↑）" title="上一份档案 ↑" @click="moveRow(-1)">↑</button>
            <div v-if="currentRealCount === 0" class="rhine-stage__tickbar rhine-stage__tickbar--empty" aria-label="暂无档案">
              <i />
            </div>
            <div
              v-else
              ref="tickbarRef"
              class="rhine-stage__tickbar"
              role="tablist"
              :aria-label="`档案槽位 01-${displayCounterTotal}`"
              @pointerdown="onTickbarDown"
              @pointermove="onTickbarMove"
              @pointerup="onTickbarUp"
              @pointercancel="onTickbarUp"
            >
              <button
                v-for="tick in tickItems"
                :key="tick.key"
                type="button"
                class="rhine-stage__tick"
                :class="{ 'is-active': tick.active }"
                role="tab"
                :aria-selected="String(tick.active)"
                :aria-label="`跳转至档案 ${String(tick.targetRow + 1).padStart(2, '0')}`"
                @click="selectCell(selectedLane, tick.targetRow)"
              >
                <i />
              </button>
            </div>
            <button type="button" class="rhine-ticknav" aria-label="下一份档案（↓）" title="下一份档案 ↓" @click="moveRow(1)">↓</button>
          </div>

          <div class="rhine-stage__column">
            <button type="button" class="rhine-colnav" aria-label="上一分类（←）" title="上一分类 ←" @click="moveColumn(-1)">←</button>
            <div class="rhine-stage__column-copy">
              <div class="rhine-stage__micro">COLUMN {{ columnCountLabel }}</div>
              <div :key="columnMeta.id" class="rhine-stage__column-name">
                <template v-if="selectedLane === 1 && userLists.length > 0">
                  <div class="rhine-lane1-switcher">
                    <button
                      type="button"
                      class="rhine-lane1-pill"
                      :title="`切换第 2 列歌单（当前：${archiveDeck.lane1ListName}）`"
                      @click.stop="toggleLane1Menu"
                    >
                      <span>{{ archiveDeck.lane1ListName }}</span><i>▾</i>
                    </button>
                    <div v-if="lane1MenuOpen" class="rhine-lane1-menu" role="menu">
                      <button
                        v-for="opt in lane1Options"
                        :key="opt.id"
                        type="button"
                        role="menuitem"
                        class="rhine-lane1-menu__item"
                        :class="{ 'is-active': archiveDeck.lane1ListId === opt.id }"
                        @click.stop="chooseLane1List(opt.id)"
                      >
                        <span class="rhine-lane1-menu__name">{{ opt.name }}</span>
                        <em>{{ String(opt.count).padStart(2, '0') }}</em>
                      </button>
                    </div>
                  </div>
                </template>
                <template v-else>{{ displayColumnZh }}</template>
                <em>{{ columnMeta.short }}</em>
                <button type="button" class="rhine-stage__expand" title="展开本列全部 2D 列表" @click="expandCurrentColumn">展开全部 ↗</button>
              </div>
            </div>
            <button type="button" class="rhine-colnav" aria-label="下一分类（→）" title="下一分类 →" @click="moveColumn(1)">→</button>
          </div>
        </div>
        <div class="rhine-stage__hints" :aria-hidden="String(isShowPlayerDetail)">
          ← → 切换分类 / ↑ ↓ 选定档案 / ENTER 访问 / / 打开曲库索引
        </div>
      </div>

      <div class="rhine-stage__meta">
        <div class="rhine-stage__now-row">
          <div class="rhine-micro-player" role="group" aria-label="快捷播控">
            <RhineVolumeMini />
            <button type="button" class="rhine-micro-player__btn" title="上一首" aria-label="上一首" :disabled="!hasTrack" @click="playPrev()">
              <svg viewBox="0 0 1024 1024" width="11" height="11" fill="currentColor"><use xlink:href="#icon-prevMusic" /></svg>
            </button>
            <button type="button" class="rhine-micro-player__btn" :title="isPlay ? '暂停' : '播放'" :aria-label="isPlay ? '暂停' : '播放'" :disabled="!hasTrack" @click="togglePlay()">
              <svg v-if="isPlay" viewBox="0 0 1024 1024" width="11" height="11" fill="currentColor"><use xlink:href="#icon-pause" /></svg>
              <svg v-else viewBox="0 0 1024 1024" width="11" height="11" fill="currentColor"><use xlink:href="#icon-play" /></svg>
            </button>
            <button type="button" class="rhine-micro-player__btn" title="下一首" aria-label="下一首" :disabled="!hasTrack" @click="playNext()">
              <svg viewBox="0 0 1024 1024" width="11" height="11" fill="currentColor"><use xlink:href="#icon-nextMusic" /></svg>
            </button>
          </div>
          <button
            v-if="hasTrack"
            type="button"
            class="rhine-stage__locate"
            title="定位到当前播放歌单队列中的正在播放抽屉"
            @click="locatePlayingInQueue"
          >
            <span class="rhine-stage__locate-text">定位队列</span>
            <span class="rhine-stage__locate-icon" aria-hidden="true">◎</span>
          </button>
          <button type="button" class="rhine-stage__now" :disabled="!hasTrack" :title="hasTrack ? '进入当前播放详情' : '当前没有正在播放的歌曲'" @click="openCurrentDetail">
            <i class="rhine-stage__now-dot" :class="{ 'is-live': hasTrack }" aria-hidden="true" />
            <span class="rhine-stage__now-label">NOW PLAYING</span>
            <strong class="rhine-stage__now-name">{{ hasTrack ? nowPlayingName : 'NO ACTIVE SIGNAL' }}</strong>
            <i class="rhine-stage__now-arrow" aria-hidden="true">↗</i>
          </button>
        </div>
        <div class="rhine-stage__powered">POWERED BY <b>RHINE LAB</b> <i /></div>
        <div class="rhine-stage__foot-right">
          <RhineRollingClock />
          <button type="button" class="rhine-stage__reinit" title="强制刷新全部 5 列档案并复位镜头" @click="reinitializeStage">
            {{ reinitDone ? '已刷新 ✓' : '刷新 ↻' }}
          </button>
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from '@common/utils/vueTools'
import { LIST_IDS } from '@common/constants'
import { getListMusics } from '@renderer/store/list/listManage'
import { userLists } from '@renderer/store/list/state'
import { addListMusics, removeListMusics } from '@renderer/store/list/action'
import { isPlay, musicInfo, playMusicInfo, playInfo, isShowPlayerDetail } from '@renderer/store/player/state'
import { setShowPlayerDetail } from '@renderer/store/player/action'
import { playNext, playPrev, togglePlay } from '@renderer/core/player'
import { searchText } from '@renderer/store/search/state'
import { maxWindow } from '@renderer/utils/ipc'
import { rhineState, toggleRhineAppearance, toggleRhinePerf2d } from '../theme'
import { stageUI, openArchiveDrawer, drawerOpen, triggerStageFallback, retryStage3d, STAGE_SWITCH_DEBOUNCE_MS, clearStageSwitchDebounce } from '../stageState'
import {
  setUnifiedStageHandle,
  getUnifiedStageHandle,
  emitUnifiedStageFrame,
  onStageAnchor,
  onHoverTag,
  type HoverTagPayload,
  type UnifiedStageHandle,
} from '../stageBridge'
import {
  archiveDeck,
  ARCHIVE_COLUMNS_META,
  MAX_ARCHIVE_ROWS,
  refreshArchiveDeck,
  setLane1ListId,
  getLane1ListOptions,
  type Lane1ListOption,
  playArchiveItem,
  archiveItemDrawerPath,
  archiveColumnDrawerPath,
  archiveItemActionLabel,
  archiveItemTrackInfo,
  archiveItemNumber,
  archiveColumnLabel,
  archiveColumnCountLabel,
  type ArchiveItem,
} from '../archiveData'
import { loadCoverPreview, type ArchiveTrackInfo } from '../three/label'
import type { RhineUnifiedStage } from '../three/unifiedStage'
import RhineRollingNumber from './RhineRollingNumber.vue'
import RhineRollingClock from './RhineRollingClock.vue'
import RhineVolumeMini from './RhineVolumeMini.vue'
import { playRhineSfx } from '../audio/sfx'

const rootRef = ref<HTMLElement | null>(null)
const hostRef = ref<HTMLElement | null>(null)
const calloutRef = ref<HTMLElement | null>(null)
const hoverTagRef = ref<HTMLElement | null>(null)
const tickbarRef = ref<HTMLElement | null>(null)

// Optical letter positions for "ANALYSIS" ported verbatim from RhineLabUI `brand.ts`.
const BRAND_ANALYSIS_GLYPHS = [...'ANALYSIS'].map((ch, i) => ({
  ch,
  left: [2, 28, 55, 81, 103, 129, 154, 166][i] ?? 0,
}))

const selectedLane = ref(3)
const selectedRow = ref(0)
const columnMemory = [0, 0, 0, 0, 0]
let didPickInitialLane = false
const ready = ref(false)
const savedCount = ref(0)
const savedIds = ref<string[]>([])
const hoverTagTarget = ref<{ lane: number, slot: number } | null>(null)
const lane1MenuOpen = ref(false)
const lane1Options = ref<Lane1ListOption[]>([])
const reinitDone = ref(false)
let reinitTimer = 0

const wrap = (value: number, period: number) => ((value % period) + period) % period
const pad2 = (value: number) => String(Math.max(0, value)).padStart(2, '0')
const periodOfLane = (lane: number) => Math.max(1, archiveDeck.columns[lane]?.length ?? 1)

const fallbackItem = computed<ArchiveItem>(() => ({
  key: 'pending',
  kind: 'empty',
  index: selectedLane.value * MAX_ARCHIVE_ROWS + selectedRow.value + 1,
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
const selectedItem = computed<ArchiveItem>(() => {
  const list = archiveDeck.columns[selectedLane.value] ?? []
  if (!list.length) return fallbackItem.value
  return list[wrap(selectedRow.value, list.length)] ?? fallbackItem.value
})
const columnItems = computed<ArchiveItem[]>(() => archiveDeck.columns[selectedLane.value] ?? [])
const currentRealCount = computed(() => archiveDeck.realCounts[selectedLane.value] ?? 0)
const displayCounterValue = computed(() => (currentRealCount.value === 0 ? 0 : wrap(selectedRow.value, currentRealCount.value) + 1))
const displayCounterTotal = computed(() => pad2(currentRealCount.value))
const columnMeta = computed(() => ARCHIVE_COLUMNS_META[selectedLane.value] ?? ARCHIVE_COLUMNS_META[0]!)
const displayColumnZh = computed(() => {
  if (selectedLane.value === 0 && archiveDeck.activeQueueName) {
    return `当前播放 · ${archiveDeck.activeQueueName}`
  }
  if (selectedLane.value === 1) {
    return archiveDeck.lane1ListName || columnMeta.value.zh
  }
  return columnMeta.value.zh
})
const columnCountLabel = computed(() => archiveColumnCountLabel(selectedLane.value))
const selectedTrackInfo = computed<ArchiveTrackInfo>(() => archiveItemTrackInfo(selectedItem.value))
const primaryActionLabel = computed(() => archiveItemActionLabel(selectedItem.value))
const isSelectedSaved = computed(() => {
  const id = selectedItem.value.music?.id
  return !!id && savedIds.value.includes(id)
})

const tickItems = computed(() => {
  const real = currentRealCount.value
  if (real <= 0) return []
  const activeIdx = wrap(selectedRow.value, real)
  if (real <= 16) {
    return Array.from({ length: real }, (_, i) => ({
      key: `t-${i}`,
      targetRow: i,
      active: i === activeIdx,
    }))
  }
  const segments = 12
  const activeSeg = Math.min(segments - 1, Math.floor((activeIdx / real) * segments))
  return Array.from({ length: segments }, (_, i) => ({
    key: `s-${i}`,
    targetRow: Math.min(real - 1, Math.round((i / (segments - 1)) * (real - 1))),
    active: i === activeSeg,
  }))
})

const hoverTagItem = computed<ArchiveItem | null>(() => {
  const t = hoverTagTarget.value
  if (!t) return null
  const list = archiveDeck.columns[t.lane] ?? []
  if (!list.length) return null
  return list[wrap(t.slot, list.length)] ?? null
})
const hoverTagNumber = computed(() => archiveItemNumber(hoverTagItem.value ?? undefined))
const hoverTagCover = computed(() => hoverTagItem.value?.coverUrl ?? '')
const hoverTagColumnZh = computed(() => (hoverTagTarget.value ? archiveColumnLabel(hoverTagTarget.value.lane).zh : ''))
const hoverTagSaved = computed(() => {
  const id = hoverTagItem.value?.music?.id
  return !!id && savedIds.value.includes(id)
})

const hasTrack = computed(() => !!playMusicInfo.musicInfo && !!musicInfo.name)
const nowPlayingName = computed(() => firstText(musicInfo.name, 'UNTITLED ARCHIVE'))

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
let hoverTagUnsub: (() => void) | null = null
let dataTimer = 0
let pendingStageMount = false
const STAGE_MOUNT_COOLDOWN_MS = 350

function applyExternalPause() {
  stage?.setPaused(drawerOpen.value || stageUI.viewerOpen || stageUI.fallback2d || rhineState.fixed2d)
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
  if (!mounted || rhineState.perf2d) return
  if (stageUI.stageTransitioning) {
    pendingStageMount = true
    return
  }
  pendingStageMount = false
  clearStageSwitchDebounce()
  stageUI.stageTransitioning = true
  const transitionStartedAt = performance.now()
  try {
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
        quality: rhineState.quality,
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
        onSelectCell: (lane, row) => {
          // One-way sync from stage → UI state; never call setSelection() back into stage!
          const nextLane = wrap(lane, 5)
          const nextRow = wrap(row, periodOfLane(nextLane))
          selectedLane.value = nextLane
          selectedRow.value = nextRow
          columnMemory[nextLane] = nextRow
        },
        onActivateCell: (lane, row) => {
          const nextLane = wrap(lane, 5)
          const nextRow = wrap(row, periodOfLane(nextLane))
          selectedLane.value = nextLane
          selectedRow.value = nextRow
          columnMemory[nextLane] = nextRow
          void activateSelected()
        },
        onHoverPrefetch: (lane, slot) => {
          const list = archiveDeck.columns[wrap(lane, 5)]
          const item = list?.[wrap(slot, Math.max(1, list.length))]
          if (item?.coverUrl) void loadCoverPreview(item.coverUrl)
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
        stepSelection: (dLane, dRow) => { instance.stepSelection(dLane, dRow) },
        setColumnPeriods: (periods) => { instance.setColumnPeriods(periods) },
        setPlayingSlot: (lane, slot) => { instance.setPlayingSlot(lane, slot) },
        setQuality: (preset) => { instance.setQuality(preset) },
        setDetailOverlay: (overlay) => { instance.setDetailOverlay(overlay) },
        setTheme: (theme) => { instance.setTheme(theme) },
        setPaused: (paused) => { instance.setPaused(paused) },
        isReady: () => instance.isReady(),
      }
      setUnifiedStageHandle(handle)
      syncStagePeriods()
      syncPlayingSlot()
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
  } finally {
    // Keep the mutex held for at least 350ms after load/error AND across the
    // complete 500ms switch-debounce window measured from transition start.
    const elapsed = performance.now() - transitionStartedAt
    const cooldownMs = Math.max(STAGE_MOUNT_COOLDOWN_MS, STAGE_SWITCH_DEBOUNCE_MS - elapsed)
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, cooldownMs)
    })
    stageUI.stageTransitioning = false
  }
}

function currentHeroTrack(): ArchiveTrackInfo {
  return isShowPlayerDetail.value ? currentDetailTrack() : selectedTrackInfo.value
}

// ---------------------------------------------------------------------------
// Selection + activation
// ---------------------------------------------------------------------------

function syncStagePeriods() {
  getUnifiedStageHandle()?.setColumnPeriods([0, 1, 2, 3, 4].map(lane => periodOfLane(lane)))
}

function syncPlayingSlot() {
  const slot = archiveDeck.playingSlotInLane0
  getUnifiedStageHandle()?.setPlayingSlot(slot >= 0 ? 0 : null, slot >= 0 ? slot : null)
}

function locatePlayingInQueue() {
  const slot = archiveDeck.playingSlotInLane0 >= 0 ? archiveDeck.playingSlotInLane0 : 0
  columnMemory[0] = slot
  selectCell(0, slot)
}

async function reinitializeStage() {
  await refreshArchiveDeck(true)
  syncStagePeriods()
  syncPlayingSlot()
  void refreshSaved()
  const slot = archiveDeck.playingSlotInLane0
  if (selectedLane.value === 0 && slot >= 0) {
    columnMemory[0] = slot
    selectCell(0, slot)
  } else {
    selectCell(selectedLane.value, selectedRow.value)
  }
  reinitDone.value = true
  playRhineSfx('confirm')
  window.clearTimeout(reinitTimer)
  reinitTimer = window.setTimeout(() => { reinitDone.value = false }, 1400)
}

async function toggleLane1Menu() {
  if (lane1MenuOpen.value) {
    lane1MenuOpen.value = false
    return
  }
  lane1Options.value = await getLane1ListOptions()
  lane1MenuOpen.value = true
}

async function chooseLane1List(listId: string) {
  lane1MenuOpen.value = false
  setLane1ListId(listId)
  await refreshArchiveDeck(true)
  syncStagePeriods()
  syncPlayingSlot()
  columnMemory[1] = 0
  selectCell(1, 0)
}

function closeLane1Menu() {
  if (lane1MenuOpen.value) lane1MenuOpen.value = false
}

function selectCell(lane: number, row: number) {
  const nextLane = wrap(lane, 5)
  const nextRow = wrap(row, periodOfLane(nextLane))
  selectedLane.value = nextLane
  selectedRow.value = nextRow
  columnMemory[nextLane] = nextRow
  getUnifiedStageHandle()?.setSelection(nextLane, nextRow)
}

function moveColumn(delta: number) {
  playRhineSfx('column')
  const nextLane = wrap(selectedLane.value + delta, 5)
  const targetRow = wrap(columnMemory[nextLane] ?? 0, periodOfLane(nextLane))
  const handle = getUnifiedStageHandle()
  if (handle) {
    handle.stepSelection(delta, targetRow - selectedRow.value)
  } else {
    selectCell(nextLane, targetRow)
  }
  void refreshArchiveDeck(isEmptyRemoteLane(nextLane)).then(() => { syncStagePeriods(); syncPlayingSlot() })
}

function isEmptyRemoteLane(lane: number) {
  return (lane === 2 || lane === 3) && (archiveDeck.realCounts[lane] ?? 0) === 0
}

let lastTickSfxMs = 0
function moveRow(delta: number) {
  const nowMs = performance.now()
  if (nowMs - lastTickSfxMs >= 55) {
    lastTickSfxMs = nowMs
    playRhineSfx('tick')
  }
  const handle = getUnifiedStageHandle()
  if (handle) handle.stepSelection(0, delta)
  else selectCell(selectedLane.value, selectedRow.value + delta)
}

function expandCurrentColumn() {
  const path = archiveColumnDrawerPath(selectedLane.value)
  openArchiveDrawer(path, selectedLane.value === 4)
}

async function toggleSelectedSave() {
  const music = selectedItem.value.music
  if (!music?.id) return
  const id = music.id
  try {
    if (savedIds.value.includes(id)) {
      await removeListMusics({ listId: LIST_IDS.LOVE, ids: [id] })
      savedIds.value = savedIds.value.filter(item => item !== id)
    } else {
      await addListMusics(LIST_IDS.LOVE, [music])
      savedIds.value = [...savedIds.value, id]
    }
    savedCount.value = savedIds.value.length
    window.setTimeout(() => {
      void refreshSaved()
      void refreshArchiveDeck(true).then(() => { syncStagePeriods() })
    }, 180)
  } catch (error) {
    console.warn('[rhine] toggleSelectedSave failed', error)
  }
}

let tickbarDragging = false
let tickbarLastRow = -1

function scrubTickbar(clientX: number) {
  const el = tickbarRef.value
  const real = currentRealCount.value
  if (!el || real <= 1) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
  const targetRow = Math.round(ratio * (real - 1))
  if (targetRow === tickbarLastRow) return
  tickbarLastRow = targetRow
  const nowMs = performance.now()
  if (nowMs - lastTickSfxMs >= 55) {
    lastTickSfxMs = nowMs
    playRhineSfx('tick')
  }
  selectCell(selectedLane.value, targetRow)
}

function onTickbarDown(event: PointerEvent) {
  if (event.button !== 0 || currentRealCount.value <= 1) return
  tickbarDragging = true
  tickbarLastRow = -1
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
  scrubTickbar(event.clientX)
}

function onTickbarMove(event: PointerEvent) {
  if (!tickbarDragging) return
  scrubTickbar(event.clientX)
}

function onTickbarUp(event: PointerEvent) {
  if (!tickbarDragging) return
  tickbarDragging = false
  tickbarLastRow = -1
  ;(event.currentTarget as HTMLElement | null)?.releasePointerCapture?.(event.pointerId)
}

async function activateSelected() {
  const item = selectedItem.value
  if (!item) return
  if (item.kind === 'track') {
    const playingId = (playMusicInfo.musicInfo as { id?: string } | null)?.id ?? ''
    const isAlreadyPlaying = !!item.music?.id && item.music.id === playingId
    playRhineSfx('open')
    if (!isAlreadyPlaying) {
      await playArchiveItem(item)
    }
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

function toggleStagePerf2d() {
  if (stageUI.stageTransitioning) return
  toggleRhinePerf2d()
}

const toggleMaximize = () => { maxWindow() }

async function refreshSaved() {
  try {
    const list = await getListMusics(LIST_IDS.LOVE)
    if (Array.isArray(list)) {
      savedIds.value = list.map(item => item.id)
      savedCount.value = list.length
    }
  } catch { /* ignore when IPC unavailable */ }
}

// ---------------------------------------------------------------------------
// Callout anchor positioning (direct style writes; no per-frame Vue renders)
// ---------------------------------------------------------------------------

let cachedRootLeft = 0
let cachedRootTop = 0
let cachedRootW = 1385
let cachedRootH = 896
let cachedCalloutW = 420
let cachedCalloutH = 168
let layoutObserver: ResizeObserver | null = null

function measureLayoutCache() {
  const root = rootRef.value
  if (root) {
    const rect = root.getBoundingClientRect()
    cachedRootLeft = rect.left
    cachedRootTop = rect.top
    cachedRootW = rect.width || 1385
    cachedRootH = rect.height || 896
  }
  const el = calloutRef.value
  if (el) {
    cachedCalloutW = el.offsetWidth || 420
    cachedCalloutH = el.offsetHeight || 168
  }
}

function handleAnchor(anchor: { x: number, y: number } | null) {
  const el = calloutRef.value
  if (!el) return
  if (!anchor) {
    el.style.opacity = '0'
    return
  }
  const relX = anchor.x - cachedRootLeft
  const relY = anchor.y - cachedRootTop
  const cw = cachedCalloutW
  const ch = cachedCalloutH
  let left = relX + Math.max(46, cachedRootW * 0.068)
  let top = relY - ch * 0.44
  if (left + cw > cachedRootW - 28) left = cachedRootW - cw - 28
  if (left < 28) left = 28
  top = Math.max(96, Math.min(cachedRootH - ch - 148, top))
  el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`
  el.style.opacity = '1'
}

function handleHoverTag(payload: HoverTagPayload | null) {
  const el = hoverTagRef.value
  if (!el) return
  if (!payload) {
    el.style.opacity = '0'
    hoverTagTarget.value = null
    return
  }
  const prev = hoverTagTarget.value
  if (!prev || prev.lane !== payload.lane || prev.slot !== payload.slot) {
    hoverTagTarget.value = { lane: payload.lane, slot: payload.slot }
  }
  const w = el.offsetWidth || 220
  const h = el.offsetHeight || 60
  const rawX = payload.x - cachedRootLeft - w * 0.5
  const rawY = payload.y - cachedRootTop - h - 14
  const left = Math.max(14, Math.min(cachedRootW - w - 14, rawX))
  const top = Math.max(76, Math.min(cachedRootH - h - 110, rawY))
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
  if (!mounted || !rhineState.enabled || rhineState.fixed2d) return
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

function onWindowFocus() {
  void refreshArchiveDeck()
  void refreshSaved()
}

// ---------------------------------------------------------------------------
// Watchers + lifecycle
// ---------------------------------------------------------------------------

watch(selectedLane, (lane) => {
  if (lane !== 1) lane1MenuOpen.value = false
})
watch(() => rhineState.appearance, (appearance) => {
  getUnifiedStageHandle()?.setTheme(appearance)
})
watch(() => rhineState.quality, (quality) => {
  getUnifiedStageHandle()?.setQuality(quality)
})
watch(drawerOpen, (open) => {
  playRhineSfx(open ? 'page-open' : 'page-close')
})

watch([drawerOpen, () => stageUI.viewerOpen, () => rhineState.fixed2d], () => {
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

watch(() => stageUI.stageTransitioning, (busy) => {
  if (busy || !pendingStageMount) return
  pendingStageMount = false
  if (!mounted || rhineState.perf2d || stageUI.fallback2d) return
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

watch(searchText, () => { void refreshArchiveDeck().then(() => { syncStagePeriods(); syncPlayingSlot() }) })
watch(() => archiveDeck.playingSlotInLane0, () => { syncPlayingSlot() })

let lastActiveListId = ''
watch(
  [
    () => playMusicInfo.listId,
    () => (playMusicInfo.musicInfo as { id?: string } | null)?.id ?? '',
    () => playInfo.playIndex,
    drawerOpen,
  ],
  async([listId], [, , , prevDrawerOpen]) => {
    const queueChanged = !!listId && listId !== lastActiveListId
    if (listId) lastActiveListId = listId
    await refreshArchiveDeck(true)
    syncStagePeriods()
    syncPlayingSlot()
    const slot = archiveDeck.playingSlotInLane0
    if (slot >= 0) {
      columnMemory[0] = slot
      const returnedFromDrawer = prevDrawerOpen && !drawerOpen.value
      if ((selectedLane.value === 0 || queueChanged) && !isShowPlayerDetail.value && (!drawerOpen.value || returnedFromDrawer)) {
        selectCell(0, slot)
      }
    }
  },
)

onMounted(async() => {
  mounted = true
  anchorUnsub = onStageAnchor(handleAnchor)
  hoverTagUnsub = onHoverTag(handleHoverTag)
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('focus', onWindowFocus)
  window.addEventListener('click', closeLane1Menu)
  void refreshSaved()
  void refreshArchiveDeck().then(() => {
    syncStagePeriods()
    syncPlayingSlot()
    if (archiveDeck.playingSlotInLane0 >= 0) {
      columnMemory[0] = archiveDeck.playingSlotInLane0
    }
    if (!didPickInitialLane) {
      didPickInitialLane = true
      const preferred = [0, 3, 2, 1, 4].find(l => (archiveDeck.realCounts[l] ?? 0) > 0)
      if (preferred !== undefined && preferred !== selectedLane.value) {
        const initRow = preferred === 0 && archiveDeck.playingSlotInLane0 >= 0 ? archiveDeck.playingSlotInLane0 : 0
        selectCell(preferred, initRow)
      }
    }
  })
  dataTimer = window.setInterval(() => {
    if (document.visibilityState === 'hidden') return
    if (!isShowPlayerDetail.value && !drawerOpen.value && !stageUI.viewerOpen && !rhineState.fixed2d) {
      void refreshArchiveDeck().then(() => { syncStagePeriods() })
      void refreshSaved()
    }
  }, 9000)
  await nextTick()
  measureLayoutCache()
  if (typeof ResizeObserver !== 'undefined' && rootRef.value) {
    layoutObserver = new ResizeObserver(() => { measureLayoutCache() })
    layoutObserver.observe(rootRef.value)
  }
  void mountStage()
})

onBeforeUnmount(() => {
  mounted = false
  pendingStageMount = false
  layoutObserver?.disconnect()
  layoutObserver = null
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('focus', onWindowFocus)
  window.removeEventListener('click', closeLane1Menu)
  window.clearTimeout(reinitTimer)
  window.clearInterval(dataTimer)
  dataTimer = 0
  anchorUnsub?.()
  anchorUnsub = null
  hoverTagUnsub?.()
  hoverTagUnsub = null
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
/* Drawer / fixed-2D hidden stage: never leave app-region drag hits or click
   targets behind the 2D shell (Windows Electron keeps hidden drag rects in
   the global HTCAPTION hit-test region). */
.rhine-stage.is-drawer,
.rhine-stage.is-hidden {
  pointer-events: none !important;
  -webkit-app-region: no-drag !important;
}
.rhine-stage.is-hidden {
  opacity: 0 !important;
  visibility: hidden !important;
}
.rhine-stage.is-drawer .rhine-stage__top,
.rhine-stage.is-drawer .rhine-stage__callout,
.rhine-stage.is-drawer .rhine-stage__bottom,
.rhine-stage.is-drawer .rhine-stage__hints,
.rhine-stage.is-drawer .rhine-stage__canvas-host,
.rhine-stage.is-drawer .rhine-stage__fallback,
.rhine-stage.is-hidden .rhine-stage__top,
.rhine-stage.is-hidden .rhine-stage__callout,
.rhine-stage.is-hidden .rhine-stage__bottom,
.rhine-stage.is-hidden .rhine-stage__hints,
.rhine-stage.is-hidden .rhine-stage__canvas-host,
.rhine-stage.is-hidden .rhine-stage__fallback {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  -webkit-app-region: no-drag !important;
}
.rhine-stage__canvas-host {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: auto;
  canvas { display: block; width: 100%; height: 100%; outline: none; }
}
.rhine-stage__atmosphere {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(234, 231, 226, 0.35), transparent 38%),
    radial-gradient(ellipse at 42% 47%, transparent 32%, rgba(232, 229, 225, 0.19) 85%);
}
html[data-rhine='dark'] .rhine-stage__atmosphere {
  background:
    linear-gradient(180deg, rgba(17, 24, 27, 0.42), transparent 40%),
    radial-gradient(ellipse at 42% 47%, transparent 30%, rgba(17, 24, 27, 0.42) 88%);
}
.rhine-stage__grain {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  opacity: .38;
  background-image:
    repeating-linear-gradient(0deg, rgba(var(--rhine-ink-rgb), .016) 0 1px, transparent 1px 4px);
}
html[data-rhine='dark'] .rhine-stage__grain {
  opacity: .42;
  background-image:
    repeating-linear-gradient(0deg, rgba(255, 255, 255, .016) 0 1px, transparent 1px 4px);
}

/* ---------- top HUD ---------- */
.rhine-stage__top {
  position: absolute;
  z-index: 5;
  top: 22px;
  left: 32px;
  right: 22px;
  padding-right: 112px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  pointer-events: auto;
  -webkit-app-region: drag;
  transition: opacity 180ms ease;
  user-select: none;
}
/* 1:1 RhineLabUI 270px typographic brand rectangle, scaled proportionally */
.rhine-stage__brand {
  width: 194px;
  height: 82px;
  pointer-events: none;
  flex: none;
  position: relative;
}
.rhine-stage__brand-inner {
  position: absolute;
  left: 0;
  top: 0;
  width: 270px;
  line-height: 1;
  color: var(--rhine-ink);
  white-space: nowrap;
  transform-origin: top left;
  transform: scale(.72);
  h1 {
    font-size: 44px;
    letter-spacing: 2.324px;
    line-height: 48px;
    margin: 0;
    font-weight: 750;
  }
}
.rhine-stage__brand-sub {
  font-size: 19px;
  line-height: 23px;
  letter-spacing: .587px;
  font-weight: 600;
  color: var(--rhine-ink);
}
.rhine-stage__brand-os {
  margin: 0;
  font-size: 35px;
  line-height: 40px;
  letter-spacing: 0;
  word-spacing: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--rhine-ink);
  b {
    font-size: 35px;
    line-height: 40px;
    font-weight: 750;
    letter-spacing: 3px;
  }
}
.rhine-stage__brand-analysis {
  position: relative;
  display: block;
  width: 189px;
  height: 40px;
  > span {
    position: absolute;
    top: 0;
    font-size: 35px;
    line-height: 40px;
    font-weight: 400;
    letter-spacing: 0;
    font-kerning: none;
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
.rhine-stage__transition {
  font-family: inherit;
  font-size: clamp(8.5px, .78vw, 10.5px);
  font-weight: 600;
  letter-spacing: .08em;
  color: var(--rhine-accent);
  white-space: nowrap;
  pointer-events: none;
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
  &:hover:not(:disabled) { color: var(--rhine-accent); }
  &:disabled { opacity: .42; cursor: default; }
  kbd {
    font-family: inherit;
    font-size: 8px;
    letter-spacing: .04em;
    padding: 2px 4px;
    border: 1px solid var(--rhine-line);
    color: var(--rhine-muted);
  }
  .rn-root { letter-spacing: 0; font-weight: 700; }
}
.rhine-stage__glyph {
  font-style: normal;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
}

/* ---------- focus callout (frameless, feathered radial glow) ---------- */
.rhine-stage__callout {
  position: absolute;
  z-index: 4;
  left: 0;
  top: 0;
  width: clamp(320px, 34vw, 520px);
  padding: 16px 20px 14px;
  pointer-events: none;
  opacity: 0;
  will-change: transform, opacity;
  transition: opacity 220ms ease;
  &::before {
    content: '';
    position: absolute;
    inset: -90px -140px;
    z-index: -1;
    pointer-events: none;
    background: radial-gradient(ellipse 58% 54% at 42% 48%, rgba(234, 229, 225, .62) 0%, rgba(234, 229, 225, .24) 40%, transparent 70%);
  }
}
html[data-rhine='dark'] .rhine-stage__callout::before {
  background: radial-gradient(ellipse 58% 54% at 42% 48%, rgba(17, 24, 27, .64) 0%, rgba(17, 24, 27, .24) 40%, transparent 70%);
}
.rhine-stage__callout-kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: clamp(8.5px, .7vw, 10.5px);
  font-weight: 600;
  letter-spacing: .16em;
  color: rgba(var(--rhine-ink-rgb), .5);
  white-space: nowrap;
  margin-bottom: 10px;
  i { font-style: normal; opacity: .55; }
}
.rhine-stage__callout-file {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: clamp(19px, 1.85vw, 27px);
  font-weight: 750;
  letter-spacing: .015em;
  line-height: 1.08;
  white-space: nowrap;
  color: var(--rhine-ink);
}
.rhine-stage__callout-label {
  font: inherit;
  letter-spacing: .015em;
}
.rhine-stage__callout-num {
  font: inherit;
  letter-spacing: .015em;
  display: inline-flex;
  align-items: baseline;
  white-space: nowrap;
  .rn-root { font-family: inherit; font-weight: 750; letter-spacing: 0; }
}
.rhine-stage__callout-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 18px;
  margin-top: 18px;
  animation: rhineCalloutRoll 340ms cubic-bezier(.22, 1, .36, 1) both;
  h2 {
    margin: 0;
    min-width: 0;
    max-width: 100%;
    font-size: clamp(15px, 1.32vw, 21px);
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: .01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--rhine-ink);
  }
  > span {
    flex: none;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: .16em;
    color: rgba(var(--rhine-ink-rgb), .42);
    white-space: nowrap;
  }
}
.rhine-stage__callout-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  font-size: clamp(9.5px, .78vw, 11px);
  font-weight: 500;
  letter-spacing: .04em;
  color: rgba(var(--rhine-ink-rgb), .58);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  i { font-style: normal; opacity: .5; }
  span { overflow: hidden; text-overflow: ellipsis; }
}
.rhine-stage__callout-actions {
  display: inline-flex;
  align-items: center;
  gap: 20px;
  margin-top: 22px;
}
.rhine-stage__access {
  appearance: none;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 28px;
  padding: 5px 0 6px;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .16em;
  line-height: 1;
  cursor: pointer;
  transition: color 180ms ease, border-color 180ms ease;
  i {
    font-style: normal;
    font-size: 16px;
    font-weight: 400;
    line-height: 1;
    letter-spacing: 0;
    transition: transform 220ms cubic-bezier(.22, 1, .36, 1);
  }
  &:hover {
    color: var(--rhine-accent);
    border-bottom-color: rgba(var(--rhine-ink-rgb), .45);
    i { transform: translateX(7px); }
  }
}
.rhine-stage__save {
  appearance: none;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 0 6px;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: rgba(var(--rhine-ink-rgb), .65);
  font-family: inherit;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .14em;
  line-height: 1;
  cursor: pointer;
  transition: color 220ms ease, border-color 220ms ease;
  i { font-style: normal; font-size: 12px; line-height: 1; }
  &:hover { color: #a67d48; border-bottom-color: rgba(166, 125, 72, .5); }
  &.is-saved { color: #a67d48; }
}
.rhine-hover-tag {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 6;
  width: 220px;
  padding: 7px 9px 7px 8px;
  display: flex;
  align-items: center;
  gap: 9px;
  pointer-events: none;
  opacity: 0;
  will-change: transform, opacity;
  transition: opacity 120ms ease;
  background: rgba(234, 229, 225, .92);
  border: 1px solid rgba(var(--rhine-ink-rgb), .18);
  border-left: 2px solid #a67d48;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .12);
}
html[data-rhine='dark'] .rhine-hover-tag {
  background: rgba(22, 30, 34, .92);
  border-color: rgba(255, 255, 255, .16);
  border-left-color: #c6a36b;
  box-shadow: 0 10px 26px rgba(0, 0, 0, .38);
}
.rhine-hover-tag__thumb {
  flex: none;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--rhine-ink-rgb), .08);
  border: 1px solid rgba(var(--rhine-ink-rgb), .14);
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
  i { font-style: normal; font-size: 7.5px; font-weight: 700; letter-spacing: .04em; color: var(--rhine-muted); }
}
.rhine-hover-tag__body {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.15;
}
.rhine-hover-tag__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 8px;
  font-weight: 600;
  letter-spacing: .1em;
  color: var(--rhine-muted);
  white-space: nowrap;
}
.rhine-hover-tag__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #a67d48;
  flex: none;
}
.rhine-hover-tag__title {
  font-size: 11px;
  font-weight: 700;
  color: var(--rhine-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-hover-tag__sub {
  font-style: normal;
  font-size: 8.5px;
  color: var(--rhine-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-hover-tag__stem {
  position: absolute;
  left: 50%;
  bottom: -12px;
  width: 1px;
  height: 12px;
  background: #a67d48;
  opacity: .75;
}
.rhine-stage__tickbar--empty {
  width: 54px;
  i {
    display: block;
    width: 100%;
    height: 1px;
    border-bottom: 1px dashed rgba(var(--rhine-ink-rgb), .38);
  }
}
.rhine-stage__expand {
  appearance: none;
  border: 0;
  padding: 0 2px;
  margin-left: 4px;
  background: transparent;
  color: var(--rhine-muted);
  font-family: inherit;
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: .08em;
  cursor: pointer;
  white-space: nowrap;
  transition: color 160ms ease;
  &:hover { color: var(--rhine-accent); }
}
@keyframes rhineCalloutRoll {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

/* ---------- bottom HUD ---------- */
.rhine-stage__bottom {
  position: absolute;
  z-index: 4;
  left: 34px;
  right: 32px;
  bottom: 26px;
  display: flex;
  align-items: flex-end;
  gap: clamp(18px, 3vw, 56px);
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
  min-width: 128px;
  pointer-events: none;
}
.rhine-stage__counter {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 6px;
  color: var(--rhine-ink);
  white-space: nowrap;
  line-height: 1.2;
}
.rhine-stage__counter-main {
  display: inline-flex;
  align-items: baseline;
  font-family: var(--rhine-font);
  font-size: clamp(42px, 4.3vw, 60px);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
  line-height: 1.25;
  overflow: visible;
  padding: 2px 6px 2px 0;
  .rn-root {
    font-family: inherit;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: 0;
    overflow: visible;
  }
}
.rhine-stage__counter-total {
  font-size: clamp(16px, 1.4vw, 22px);
  font-weight: 500;
  letter-spacing: .04em;
  color: var(--rhine-muted);
}
.rhine-stage__foot-left {
  margin-top: 18px;
  font-size: clamp(7.5px, .64vw, 9px);
  font-weight: 600;
  letter-spacing: .13em;
  color: var(--rhine-muted);
  white-space: nowrap;
  i { font-style: normal; color: var(--rhine-ink); margin-right: 4px; }
}

.rhine-stage__center {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 14px;
}
.rhine-stage__center-row {
  display: flex;
  align-items: flex-end;
  gap: clamp(18px, 3.6vw, 72px);
}
.rhine-stage__ticks {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  pointer-events: auto;
}
.rhine-ticknav,
.rhine-colnav {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  width: 26px;
  height: 26px;
  padding: 0;
  font-family: inherit;
  font-size: 15px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: color 160ms ease, transform 160ms ease;
  &:hover { color: var(--rhine-accent); transform: translateY(-1px); }
}
.rhine-stage__tickbar {
  display: flex;
  align-items: center;
  gap: clamp(6px, .6vw, 10px);
  height: 36px;
  touch-action: none;
  cursor: ew-resize;
}
.rhine-stage__tick {
  appearance: none;
  border: 0;
  padding: 0;
  width: 11px;
  height: 100%;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  i {
    display: block;
    width: 1.5px;
    height: 10px;
    background: var(--rhine-ink);
    opacity: .42;
    transition: height 360ms cubic-bezier(.16, 1, .3, 1), width 360ms cubic-bezier(.16, 1, .3, 1), opacity 220ms ease, background-color 220ms ease;
  }
  &:hover i { height: 20px; opacity: .78; }
  &.is-active i {
    height: 30px;
    width: 2px;
    opacity: 1;
    background: var(--rhine-ink);
  }
}

.rhine-stage__column {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  pointer-events: auto;
}
@media (min-width: 1120px) {
  .rhine-stage__column {
    position: absolute;
    left: 50%;
    bottom: 10px;
    z-index: 2;
  }
}
.rhine-stage__column-copy {
  min-width: 112px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rhine-stage__column-name {
  font-size: clamp(12.5px, 1.15vw, 16px);
  font-weight: 600;
  letter-spacing: .045em;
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
  max-width: min(46vw, 480px);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 9px;
  pointer-events: auto;
}
.rhine-stage__locate-icon { display: none; }
.rhine-stage__live-dot { color: #a67d48; font-weight: 700; }
.rhine-stage__live-badge {
  padding: 1px 6px;
  background: rgba(166, 125, 72, .16);
  border: 1px solid rgba(166, 125, 72, .52);
  color: #a67d48;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: .12em;
}
.rhine-hover-tag__meta .is-live {
  color: #a67d48;
  font-weight: 700;
}
.rhine-stage__now-row {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  max-width: 100%;
}
.rhine-stage__locate {
  appearance: none;
  flex: none;
  padding: 2px 7px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .24);
  background: transparent;
  color: var(--rhine-muted);
  font-family: inherit;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: .08em;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: color 160ms ease, border-color 160ms ease, background-color 160ms ease;
  &:hover {
    color: var(--rhine-accent);
    border-color: var(--rhine-accent);
    background: rgba(166, 125, 72, .08);
  }
}
.rhine-stage__reinit {
  appearance: none;
  border: 0;
  padding: 0;
  margin-left: 2px;
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  cursor: pointer;
  transition: color 150ms ease;
  &:hover { color: var(--rhine-accent); }
}
.rhine-micro-player {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding-right: 8px;
  margin-right: 2px;
  border-right: 1px solid rgba(var(--rhine-ink-rgb), .18);
}
.rhine-micro-player__btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  width: 22px;
  height: 22px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 150ms ease;
  &:hover:not(:disabled) { color: var(--rhine-accent); }
  &:disabled { opacity: .35; cursor: default; }
}
.rhine-lane1-switcher {
  position: relative;
  display: inline-flex;
  align-items: baseline;
}
.rhine-lane1-pill {
  appearance: none;
  border: 0;
  border-bottom: 1px solid rgba(var(--rhine-ink-rgb), .32);
  background: transparent;
  color: var(--rhine-ink);
  font: inherit;
  padding: 0 2px 1px 0;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  cursor: pointer;
  transition: color 150ms ease, border-color 150ms ease;
  i { font-style: normal; font-size: 10px; color: var(--rhine-muted); }
  &:hover { color: var(--rhine-accent); border-bottom-color: var(--rhine-accent); }
}
.rhine-lane1-menu {
  position: absolute;
  left: 0;
  bottom: calc(100% + 10px);
  z-index: 20;
  min-width: 196px;
  max-height: 240px;
  overflow-y: auto;
  background: rgba(var(--rhine-panel-rgb), .96);
  border: 1px solid var(--rhine-line);
  box-shadow: 0 12px 28px rgba(0, 0, 0, .16);
  padding: 4px 0;
  pointer-events: auto;
}
.rhine-lane1-menu__item {
  appearance: none;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 7px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
  em {
    font-style: normal;
    font-size: 9px;
    font-variant-numeric: tabular-nums;
    color: var(--rhine-muted);
  }
  &:hover { background: rgba(var(--rhine-ink-rgb), .06); }
  &.is-active {
    background: var(--rhine-ink);
    color: var(--rhine-paper);
    em { color: var(--rhine-paper); opacity: .75; }
  }
}
.rhine-stage__now {
  appearance: none;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: var(--rhine-ink);
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 2px 0 3px;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 180ms ease, color 180ms ease, opacity 180ms ease;
  &:hover:not(:disabled) {
    border-bottom-color: rgba(var(--rhine-ink-rgb), .42);
    color: var(--rhine-accent);
  }
  &:disabled { opacity: .48; cursor: default; }
}
.rhine-stage__now-dot {
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(var(--rhine-ink-rgb), .35);
  &.is-live { background: #a67d48; }
}
.rhine-stage__now-label {
  flex: none;
  font-size: 8px;
  font-weight: 600;
  letter-spacing: .15em;
  color: var(--rhine-muted);
  white-space: nowrap;
}
.rhine-stage__now-name {
  min-width: 0;
  max-width: 180px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: .03em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-stage__now-arrow {
  flex: none;
  font-style: normal;
  font-size: 10.5px;
  color: var(--rhine-muted);
}
.rhine-stage__powered {
  font-size: clamp(9.5px, .92vw, 13px);
  font-weight: 400;
  letter-spacing: .09em;
  color: var(--rhine-ink);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  b { font-weight: 750; }
  i {
    display: inline-block;
    width: 18px;
    height: 4px;
    background: var(--rhine-ink);
    margin-left: 6px;
  }
}
.rhine-stage__foot-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  font-size: clamp(7.5px, .64vw, 9px);
  font-weight: 500;
  letter-spacing: .11em;
  color: var(--rhine-muted);
  white-space: nowrap;
  margin-top: 6px;
}
.rhine-stage__hints {
  font-size: clamp(7.5px, .64vw, 9px);
  font-weight: 500;
  letter-spacing: .14em;
  color: var(--rhine-muted);
  opacity: .76;
  white-space: nowrap;
  pointer-events: none;
  line-height: 1.2;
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
.rhine-stage.is-detail .rhine-stage__top {
  -webkit-app-region: no-drag !important;
}
.rhine-stage.is-detail .rhine-stage__grain { opacity: .35; }

@media (max-width: 1100px) {
  .rhine-stage__locate-text { display: none; }
  .rhine-stage__locate-icon { display: inline; font-size: 11px; }
  .rhine-stage__locate { padding: 1px 5px; }
}
/* ---------- compact desktop / 828×540 ---------- */
@media (max-width: 1040px) {
  .rhine-stage__top { top: 14px; left: 18px; right: 12px; padding-right: 104px; }
  .rhine-stage__brand { width: 146px; height: 62px; }
  .rhine-stage__brand-inner { transform: scale(.54); }
  .rhine-stage__tools { gap: 7px; }
  .rhine-stage__tool span { display: none; }
  .rhine-stage__tool--icon .rhine-stage__tool-label { display: none; }
  .rhine-stage__tool kbd { display: none; }
  .rhine-stage__tool { font-size: 10px; gap: 4px; }
  .rhine-stage__glyph { font-size: 14px; }

  .rhine-stage__callout { width: 280px; padding: 12px 14px; }
  .rhine-stage__callout-file { font-size: 17px; }
  .rhine-stage__callout-title { margin-top: 12px; gap: 10px; h2 { font-size: 14px; } }
  .rhine-stage__callout-sub { font-size: 9px; }
  .rhine-stage__access { margin-top: 14px; gap: 22px; font-size: 9.5px; }

  .rhine-stage__bottom { left: 18px; right: 16px; bottom: 18px; gap: 12px; }
  .rhine-stage__select { min-width: 98px; }
  .rhine-stage__counter-main { font-size: 38px; }
  .rhine-stage__counter-total { font-size: 14px; }
  .rhine-stage__foot-left { margin-top: 10px; font-size: 7px; }
  .rhine-stage__center { gap: 9px; }
  .rhine-stage__center-row { gap: 12px; }
  .rhine-stage__ticks { gap: 4px; }
  .rhine-stage__tickbar { gap: 4px; height: 28px; }
  .rhine-stage__tick { width: 8px; }
  .rhine-ticknav, .rhine-colnav { width: 20px; height: 22px; font-size: 12px; }
  .rhine-stage__column { gap: 4px; }
  .rhine-stage__column-copy { min-width: 78px; gap: 4px; }
  .rhine-stage__column-name { font-size: 11.5px; em { display: none; } }
  .rhine-stage__hints { font-size: 6.8px; letter-spacing: .07em; }
  .rhine-stage__meta { max-width: 190px; gap: 5px; }
  .rhine-stage__now-label { display: none; }
  .rhine-stage__now-name { max-width: 130px; font-size: 9.5px; }
  .rhine-stage__powered { font-size: 8.5px; letter-spacing: .06em; i { width: 12px; height: 3px; margin-left: 3px; } }
  .rhine-stage__foot-right { font-size: 6.8px; gap: 4px; margin-top: 2px; }
  .rhine-stage__fallback { max-height: calc(100% - 200px); padding: 14px; }
}
</style>
