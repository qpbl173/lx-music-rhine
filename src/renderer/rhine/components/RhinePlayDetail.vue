<template>
  <div
    class="rhine-detail"
    :class="{ 'is-dark': rhineState.appearance === 'dark', 'is-2d': shouldUse2d }"
    :data-state="stateLabel"
    :data-shared-stage="String(!shouldUse2d)"
  >
    <div class="rhine-detail__atmosphere" aria-hidden="true" />

    <header class="rhine-detail__topbar" @dblclick.self="toggleMaximize">
      <div class="rhine-detail__brand" aria-label="Rhine Lab">
        <span class="rhine-detail__brand-mark">R/L</span>
        <div class="rhine-detail__brand-copy">
          <b>RHINE LAB</b>
          <span>SYNTHESIZE INFORMATION</span>
          <em>ANALYSIS OS</em>
        </div>
      </div>
      <div class="rhine-detail__tools">
        <button type="button" class="rhine-tool rhine-tool--index" title="打开 ARCHIVE INDEX 曲库抽屉" @click="goArchiveIndex">
          <i class="rhine-tool__glyph">⌕</i><span>ARCHIVE INDEX</span><kbd>[/]</kbd>
        </button>
        <button type="button" class="rhine-tool rhine-tool--saved" :title="`打开我的收藏（已收藏 ${loveCount} 首）`" @click="goSavedDrawer">
          <i class="rhine-tool__glyph">♡</i><span>SAVED</span>
          <RhineRollingNumber :value="loveCount" :digits="2" />
        </button>
        <button type="button" class="rhine-tool" :title="rhineState.appearance === 'dark' ? '切换到亮色模式' : '切换到暗色模式'" @click="toggleAppearance">
          <i class="rhine-tool__glyph">{{ rhineState.appearance === 'dark' ? '◐' : '◑' }}</i><span>{{ rhineState.appearance === 'dark' ? 'DARK' : 'LIGHT' }}</span>
        </button>
        <button
          type="button"
          class="rhine-tool rhine-tool--perf"
          :class="{ 'is-active': shouldUse2d }"
          :disabled="stageUI.stageTransitioning"
          :title="stageUI.stageTransitioning ? '3D 舞台切换中…' : (shouldUse2d ? '切换回 3D 主舞台' : '纯 2D / 超级性能模式（关闭 WebGL）')"
          @click="togglePerf2d"
        >
          <i class="rhine-tool__glyph">◫</i><span>{{ stageUI.stageTransitioning ? '3D 舞台切换中…' : (shouldUse2d ? '2D' : '3D') }}</span>
        </button>
      </div>
    </header>

    <div class="rhine-detail__body">
      <section class="rhine-detail__stage">
        <svg ref="overlaySvg" class="rhine-detail__scan" :class="{ 'is-off': shouldUse2d }" aria-hidden="true">
          <path ref="scanLine" class="rhine-detail__scan-line" d="" />
          <g ref="marksRef">
            <rect class="rhine-detail__scan-mark" width="18" height="18" />
            <rect class="rhine-detail__scan-mark" width="18" height="18" />
            <rect class="rhine-detail__scan-mark" width="18" height="18" />
            <rect class="rhine-detail__scan-mark" width="18" height="18" />
          </g>
          <circle ref="scanPoint" class="rhine-detail__scan-point" cx="0" cy="0" r="2" />
        </svg>

        <div v-if="shouldUse2d" class="rhine-fallback">
          <div class="rhine-fallback__frame">
            <img v-if="track.picUrl" class="rhine-fallback__img" :src="track.picUrl" alt="">
            <div v-else class="rhine-fallback__empty">
              <b>RL</b><span>INTERNAL DATABASE</span>
            </div>
            <span class="rhine-fallback__corner tl" /><span class="rhine-fallback__corner tr" />
            <span class="rhine-fallback__corner bl" /><span class="rhine-fallback__corner br" />
          </div>
          <p class="rhine-fallback__note">{{ fallbackNoticeText }}</p>
          <button v-if="canRetry3d" type="button" class="rhine-fallback__retry" @click="retry3d">重新载入 3D 模型 ↗</button>
        </div>

        <button type="button" class="rhine-detail__back" @click="hide">
          <span class="rhine-detail__back-arrow">←</span> <span>ARCHIVE OVERVIEW</span> <kbd>[ESC]</kbd>
        </button>

        <div class="rhine-detail__caption">
          <div class="rhine-caption__no">NO.<RhineRollingNumber :value="archiveIndex" :digits="3" /></div>
          <div class="rhine-caption__sub">{{ sourceShort }} · {{ qualityLabel || 'STANDARD' }}</div>
          <div class="rhine-caption__hint">DRAG TO INSPECT <span>↔</span></div>
        </div>
      </section>

      <section ref="docRoot" class="rhine-detail__doc">
        <div class="rhine-detail__doc-inner">
          <div class="rhine-doc__kicker">
            <span class="rhine-doc__file">{{ queueProgressLabel }}</span>
            <span class="rhine-doc__source">SOURCE <b>{{ sourceLabel }}</b></span>
          </div>

          <h2 class="rhine-doc__title" :title="track.name">{{ track.name }}</h2>
          <div class="detail-title-cn rhine-doc__sub">
            <span class="rhine-doc__singer">{{ track.singer }}</span>
            <span class="rhine-doc__tag">{{ track.album || 'SINGLE ARCHIVE' }}</span>
          </div>
          <div class="rhine-doc__rule" />

          <dl class="metadata rhine-doc__meta">
            <div class="rhine-meta__cell">
              <dt>ARTIST / 艺术家</dt>
              <dd>{{ track.singer }}</dd>
            </div>
            <div class="rhine-meta__cell">
              <dt>ALBUM / 专辑</dt>
              <dd>{{ track.album || '—' }}</dd>
            </div>
            <div class="rhine-meta__cell">
              <dt>SOURCE / 音源</dt>
              <dd>{{ sourceLabel }}</dd>
            </div>
            <div class="rhine-meta__cell">
              <dt>STATUS / 播放状态</dt>
              <dd class="rhine-meta__status">
                <i class="rhine-status-dot" :class="{ 'is-playing': playing }" />
                <span>{{ statusLabel }}</span>
                <em v-if="statusDetail && statusDetail !== statusLabel">{{ statusDetail }}</em>
              </dd>
            </div>
          </dl>

          <div ref="tabBar" class="rhine-doc__tabs" role="tablist" aria-label="档案页签">
            <button
              v-for="(tab, i) in TABS"
              :key="tab.id"
              :ref="el => setTabEl(el, i)"
              type="button"
              role="tab"
              class="rhine-doc__tab"
              :class="{ 'is-active': activeTab === i }"
              :aria-selected="String(activeTab === i)"
              @click="selectTab(i)"
            >
              <span class="rhine-tab__no">{{ tab.no }}</span><span class="rhine-tab__zh">{{ tab.zh }}</span><em>{{ tab.en }}</em>
            </button>
            <span class="rhine-doc__indicator" :style="indicatorStyle" aria-hidden="true" />
            <div v-if="activeTab === 0" class="rhine-lrc-toggles" aria-label="双语歌词显示">
              <button
                type="button"
                class="rhine-lrc-stamp"
                :class="{ 'is-on': lrcTranslationOn, 'is-unavailable': !hasTlrc }"
                :title="hasTlrc ? (lrcTranslationOn ? '隐藏译文' : '显示译文') : '当前歌曲暂无译文'"
                @click="toggleLrcTranslation"
              >译</button>
              <button
                type="button"
                class="rhine-lrc-stamp"
                :class="{ 'is-on': lrcRomaOn, 'is-unavailable': !hasRlrc }"
                :title="hasRlrc ? (lrcRomaOn ? '隐藏罗马音' : '显示罗马音') : '当前歌曲暂无罗马音'"
                @click="toggleLrcRoma"
              >音</button>
            </div>
          </div>

          <div class="rhine-doc__tabs-body">
            <div v-show="activeTab === 0" class="tab-panel tab-panel--lyric" :class="{ 'is-entering': panelAnimating }" role="tabpanel">
              <div class="tab-panel__inner">
                <div class="rhine-detail__lyric">
                  <LyricPlayer />
                </div>
              </div>
            </div>
            <div v-show="activeTab === 1" class="tab-panel tab-panel--info" :class="{ 'is-entering': panelAnimating }" role="tabpanel">
              <div class="tab-panel__inner scroll">
                <ul class="research-notes">
                  <li class="log-row"><span>FILE ID / 档案编号</span><strong>X-{{ archiveNo }}</strong></li>
                  <li class="log-row"><span>SOURCE / 音源</span><strong>{{ sourceLabel }}</strong></li>
                  <li class="log-row"><span>QUALITY / 音质</span><strong>{{ qualityLabel || 'AUTO / 自动' }}</strong></li>
                  <li class="log-row"><span>INTERVAL / 时长</span><strong>{{ track.interval || playProgress.maxPlayTimeStr || '--:--' }}</strong></li>
                  <li class="log-row"><span>PLAYLIST / 歌单</span><strong>{{ playlistLabel }}</strong></li>
                  <li class="log-row"><span>FILE PATH / 路径</span><strong class="rhine-info__path">{{ filePathLabel }}</strong></li>
                </ul>
                <div class="rhine-info__actions">
                  <button type="button" :disabled="!playMusicInfo.listId" @click="goPlaylist">查看所属歌单 ↗</button>
                  <button type="button" @click="copyInfo">{{ copied ? '已复制 ✓' : '复制信息 ↗' }}</button>
                </div>
              </div>
            </div>
            <div v-show="activeTab === 2" class="tab-panel tab-panel--comments" :class="{ 'is-entering': panelAnimating }" role="tabpanel">
              <div class="tab-panel__inner">
                <MusicComment
                  v-if="commentMounted"
                  class="rhine-detail__comments"
                  :show="activeTab === 2"
                  :music-info="commentMusicInfo"
                  @close="selectTab(0)"
                />
                <p v-else class="tab-placeholder">COMMENTS / 正在准备评论档案…</p>
              </div>
            </div>
          </div>

          <div class="rhine-doc__decrypt" aria-hidden="true">
            <span ref="decryptText" class="rhine-decrypt__text">DECRYPTION / 档案解译中 <b ref="decryptValue">0%</b></span>
          </div>

          <div class="rhine-doc__actions">
            <button
              type="button"
              class="rhine-save"
              :class="{ 'is-saved': saved, 'is-pulse': savePulse }"
              :disabled="!track.id"
              :aria-pressed="String(saved)"
              @click="toggleSaved"
            >
              <span class="rhine-save__icon">{{ saved ? '✓' : '+' }}</span>
              <span class="rhine-save__label">SAVE ARCHIVE</span>
              <span class="rhine-save__cn">{{ saved ? '已收藏 · 点击移除' : '收藏档案' }}</span>
            </button>
            <div class="rhine-doc__quick">
              <button type="button" title="下载当前歌曲" :disabled="!canDownload" @click="downloadShow = true">↓ <span>下载</span></button>
              <button type="button" title="桌面歌词" :class="{ 'is-active': desktopLyricOn }" @click="toggleDesktopLyric">▤ <span>歌词</span></button>
              <SoundEffectBtn />
              <button type="button" title="切换播放模式" @click="cyclePlayMode">↻ <span>{{ playModeLabel }}</span></button>
              <button
                type="button"
                class="rhine-rate-btn"
                :class="{ 'is-active': playbackRate !== 1 }"
                :title="`切换播放倍速（当前 ${playbackRateLabel}）`"
                @click="cyclePlaybackRate"
              >{{ playbackRateLabel }}</button>
              <button
                type="button"
                :class="{ 'is-active': queueOpen }"
                title="打开当前播放队列"
                @click="toggleQueueDrawer"
              >≡ <span>队列</span><em v-if="queueTracks.length" class="rhine-queue-count">{{ queueTracks.length }}</em></button>
              <RhineVolumeMini />
            </div>
          </div>

          <div class="rhine-doc__player">
            <div
              ref="progressBar"
              class="rhine-progress"
              role="slider"
              tabindex="0"
              aria-label="播放进度"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="Math.round(displayProgress * 100)"
              @mousedown="handleProgressDown"
              @keydown="handleProgressKey"
            >
              <div class="rhine-progress__track">
                <div class="rhine-progress__fill" :style="{ transform: `scaleX(${displayProgress})` }" />
              </div>
              <i
                v-for="n in 12"
                :key="n"
                class="rhine-progress__tick"
                :class="{ 'is-passed': displayProgress >= n / 12 }"
                :style="{ left: `${(n / 12) * 100}%` }"
              />
              <span class="rhine-progress__knob" :style="{ left: `${displayProgress * 100}%` }" />
            </div>
            <div class="rhine-detail__transport">
              <div class="rhine-time">
                <span class="rhine-time__now">{{ playProgress.nowPlayTimeStr }}</span>
                <i>/</i>
                <span class="rhine-time__max">{{ playProgress.maxPlayTimeStr }}</span>
              </div>
              <div class="rhine-controls">
                <button type="button" class="rhine-controls__btn" aria-label="上一首" @click="playPrev()">
                  <svg viewBox="0 0 1024 1024" height="16"><use xlink:href="#icon-prevMusic" /></svg>
                </button>
                <button type="button" class="rhine-controls__btn rhine-controls__btn--primary" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay()">
                  <svg v-if="playing" viewBox="0 0 1024 1024" height="18"><use xlink:href="#icon-pause" /></svg>
                  <svg v-else viewBox="0 0 1024 1024" height="18"><use xlink:href="#icon-play" /></svg>
                </button>
                <button type="button" class="rhine-controls__btn" aria-label="下一首" @click="playNext()">
                  <svg viewBox="0 0 1024 1024" height="16"><use xlink:href="#icon-nextMusic" /></svg>
                </button>
              </div>
              <div class="rhine-powered">POWERED BY RHINE LAB <span>—</span></div>
            </div>
          </div>

          <div class="rhine-doc__footer">
            <span class="rhine-doc__reinit"><RhineRollingClock /></span>
            <button type="button" class="rhine-doc__reinit-btn" title="重新播放对角解密动效" @click="reinitializeDetail">
              {{ reinitDone ? '已重播 ✓' : '重播解密 ↻' }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <div v-if="queueOpen" class="rhine-queue-scrim" @click="closeQueueDrawer" />
    <aside class="rhine-queue-drawer" :class="{ 'is-open': queueOpen }" :aria-hidden="String(!queueOpen)" aria-label="当前播放队列">
      <div class="rhine-queue-drawer__head">
        <div>
          <b>PLAYING QUEUE</b>
          <span>{{ playlistLabel }} · {{ queueTracks.length }} 首</span>
        </div>
        <button type="button" class="rhine-queue-drawer__close" aria-label="关闭队列" title="关闭队列 [ESC]" @click="closeQueueDrawer">✕</button>
      </div>
      <div ref="queueListRef" class="rhine-queue-drawer__list">
        <button
          v-for="(item, idx) in queueTracks"
          :key="`${item.id}-${idx}`"
          type="button"
          class="rhine-queue-item"
          :class="{ 'is-playing': isQueueTrackPlaying(item) }"
          @click="playFromQueue(idx)"
        >
          <span class="rhine-queue-item__idx">{{ String(idx + 1).padStart(2, '0') }}</span>
          <span class="rhine-queue-item__copy">
            <strong>{{ item.name }}</strong>
            <em>{{ item.singer }}</em>
          </span>
          <i v-if="isQueueTrackPlaying(item)" class="rhine-queue-item__dot" aria-hidden="true" />
        </button>
        <p v-if="!queueTracks.length" class="rhine-queue-drawer__empty">当前队列为空</p>
      </div>
    </aside>

    <DownloadModal v-model:show="downloadShow" :music-info="rawTrack" :list-id="playMusicInfo.listId || undefined" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { isPlay, status, statusText, musicInfo, playMusicInfo, playInfo, isShowPlayComment } from '@renderer/store/player/state'
import { setShowPlayerDetail, setShowPlayComment } from '@renderer/store/player/action'
import { playProgress } from '@renderer/store/player/playProgress'
import { appSetting, setTogglePlayMode, setVisibleDesktopLyric, savePlaybackRate, updateSetting } from '@renderer/store/setting'
import { getListMusics } from '@renderer/store/list/listManage'
import { playList, playNext, playPrev, togglePlay, collectMusic, uncollectMusic } from '@renderer/core/player'
import { maxWindow } from '@renderer/utils/ipc'
import { clipboardWriteText } from '@common/utils/electron'
import { LIST_IDS } from '@common/constants'
import LyricPlayer from '@renderer/components/layout/PlayDetail/LyricPlayer.vue'
import MusicComment from '@renderer/components/layout/PlayDetail/components/MusicComment/index.vue'
import SoundEffectBtn from '@renderer/components/common/SoundEffectBtn/index.vue'
import DownloadModal from '@renderer/components/common/DownloadModal.vue'
import { rhineState, toggleRhineAppearance, setRhinePerf2d, setRhineFixed2d } from '../theme'
import { stageUI, drawerOpen, openArchiveDrawer, retryStage3d } from '../stageState'
import { getUnifiedStageHandle, onUnifiedStageFrame, type DetailOverlayRefs } from '../stageBridge'
import { DocumentDecryption } from '../motion/documentDecryption'
import RhineRollingNumber from './RhineRollingNumber.vue'
import RhineRollingClock from './RhineRollingClock.vue'
import RhineVolumeMini from './RhineVolumeMini.vue'
import { playRhineSfx } from '../audio/sfx'
import type { DecryptionFrame } from '../three/decryption'

interface TrackLike {
  id?: string
  name?: string
  singer?: string
  source?: string
  interval?: string | null
  meta?: {
    albumName?: string
    picUrl?: string | null
    filePath?: string
    qualitys?: Array<{ type?: string }>
    _qualitys?: Record<string, unknown>
  }
}

const TABS = [
  { id: 'lyric', no: '01', zh: '歌词', en: 'LYRICS' },
  { id: 'info', no: '02', zh: '曲目档案', en: 'INFO' },
  { id: 'comments', no: '03', zh: '评论', en: 'COMMENTS' },
]
const MODE_CYCLE: Array<LX.AppSetting['player.togglePlayMethod']> = ['listLoop', 'random', 'list', 'singleLoop', 'none']
const MODE_LABEL: Record<string, string> = {
  listLoop: '列表循环',
  random: '随机播放',
  list: '顺序播放',
  singleLoop: '单曲循环',
  none: '不循环',
}
const SOURCE_LABEL: Record<string, string> = {
  kw: 'KW / 酷我音乐',
  kg: 'KG / 酷狗音乐',
  tx: 'TX / QQ音乐',
  wy: 'WY / 网易云音乐',
  mg: 'MG / 咪咕音乐',
  local: 'LOCAL / 本地文件',
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- reactive track info ----------
const rawTrack = computed<TrackLike | null>(() => {
  const m = playMusicInfo.musicInfo as unknown as { metadata?: { musicInfo?: TrackLike }, progress?: unknown } | null
  if (!m) return null
  return (m.progress !== undefined || m.metadata?.musicInfo) ? (m.metadata?.musicInfo ?? null) : (m as TrackLike)
})

const pickText = (primary: string | null | undefined, secondary: string | null | undefined, fallback: string) => {
  if (primary) return primary
  if (secondary) return secondary
  return fallback
}
const track = computed(() => {
  const m = rawTrack.value
  return {
    id: musicInfo.id ? musicInfo.id : (m?.id ?? null),
    name: pickText(musicInfo.name, m?.name, '未在播放 / NO ARCHIVE'),
    singer: pickText(musicInfo.singer, m?.singer, 'UNKNOWN ARTIST'),
    album: pickText(musicInfo.album, m?.meta?.albumName, ''),
    source: pickText(m?.source, null, 'none'),
    interval: pickText(m?.interval, null, ''),
    picUrl: musicInfo.pic ? musicInfo.pic : (m?.meta?.picUrl ?? null),
    filePath: pickText(m?.meta?.filePath, null, ''),
  }
})

const archiveIndex = computed(() => {
  if (!rawTrack.value) return 1
  const idx = Number(playInfo.playIndex)
  if (Number.isFinite(idx) && idx >= 0) return Math.round(idx) + 1
  const pidx = Number(playInfo.playerPlayIndex)
  if (Number.isFinite(pidx) && pidx >= 0) return Math.round(pidx) + 1
  return 1
})
const archiveNo = computed(() => String(archiveIndex.value).padStart(3, '0'))
const sourceLabel = computed(() => SOURCE_LABEL[track.value.source] ?? String(track.value.source).toUpperCase())
const sourceShort = computed(() => String(track.value.source || 'LX').toUpperCase())
const queueProgressLabel = computed(() => {
  if (!queueTracks.value.length) return 'TRACK ARCHIVE'
  const cur = track.value.id ? queueTracks.value.findIndex(item => item.id === track.value.id) : -1
  const pos = cur >= 0 ? cur + 1 : Math.min(queueTracks.value.length, archiveIndex.value)
  return `QUEUE ${String(pos).padStart(2, '0')} / ${String(queueTracks.value.length).padStart(2, '0')}`
})
const qualityLabel = computed(() => {
  const meta = rawTrack.value?.meta
  if (!meta) return ''
  if (meta._qualitys) {
    const keys = Object.keys(meta._qualitys)
    if (keys.length) return keys.map(k => k.toUpperCase()).join(' / ')
  }
  if (Array.isArray(meta.qualitys)) {
    const list = meta.qualitys.map(q => String(q.type ?? '').toUpperCase()).filter(Boolean)
    if (list.length) return list.join(' / ')
  }
  return ''
})
const playing = computed(() => isPlay.value)
const statusLabel = computed(() => playing.value ? 'PLAYING / 播放中' : 'PAUSED / 已暂停')
const statusDetail = computed(() => statusText.value || String(status.value || ''))
const playlistLabel = computed(() => {
  const id = playMusicInfo.listId
  if (!id) return 'TEMP SESSION'
  if (id === LIST_IDS.LOVE) return 'LOVE / 我的收藏'
  if (id === LIST_IDS.DEFAULT) return 'DEFAULT / 试听列表'
  if (id === LIST_IDS.TEMP) return 'TEMP / 临时列表'
  return String(id).toUpperCase()
})
const filePathLabel = computed(() => track.value.filePath || (track.value.source === 'local' ? 'LOCAL FILE' : 'STREAM / 在线流媒体'))
const emptyTrack: TrackLike = {}
const commentMusicInfo = computed<TrackLike>(() => rawTrack.value ?? emptyTrack)

// ---------- tabs ----------
const activeTab = ref(0)
const commentMounted = ref(false)
const panelAnimating = ref(false)
const tabBar = ref<HTMLElement | null>(null)
const tabEls: Array<HTMLElement | null> = []
const indicator = reactive({ left: 0, width: 0 })
let panelTimer = 0

const setTabEl = (el: unknown, index: number) => {
  const node = Array.isArray(el) ? el[0] : el
  tabEls[index] = (node as HTMLElement | null) ?? null
}
const indicatorStyle = computed(() => ({
  transform: `translateX(${indicator.left}px)`,
  width: `${indicator.width}px`,
  opacity: indicator.width ? 1 : 0,
}))
const measureTabs = () => {
  const el = tabEls[activeTab.value]
  if (!el) return
  indicator.left = el.offsetLeft
  indicator.width = el.offsetWidth
}
const pulsePanel = () => {
  panelAnimating.value = false
  window.clearTimeout(panelTimer)
  window.requestAnimationFrame(() => {
    panelAnimating.value = true
    panelTimer = window.setTimeout(() => { panelAnimating.value = false }, 180)
  })
}
const selectTab = (index: number) => {
  if (index === 2) commentMounted.value = true
  if (activeTab.value === index) return
  activeTab.value = index
  void nextTick(() => {
    measureTabs()
    pulsePanel()
  })
}
watch(isShowPlayComment, (show) => {
  if (!show) return
  commentMounted.value = true
  selectTab(2)
  setShowPlayComment(false)
})

// ---------- saved / love list ----------
const savedIds = ref<string[]>([])
const loveCount = ref(0)
const saved = computed(() => !!track.value.id && savedIds.value.includes(track.value.id))
const savePulse = ref(false)
let savePulseTimer = 0
let loveTimer = 0
const refreshLove = async() => {
  try {
    const list = await getListMusics(LIST_IDS.LOVE)
    if (!Array.isArray(list)) return
    savedIds.value = list.map(item => item.id)
    loveCount.value = list.length
  } catch { /* ignore when list IPC is unavailable */ }
}
const toggleSaved = () => {
  const id = track.value.id
  if (!id) return
  if (saved.value) {
    uncollectMusic()
    savedIds.value = savedIds.value.filter(item => item !== id)
    loveCount.value = Math.max(0, loveCount.value - 1)
  } else {
    collectMusic()
    savedIds.value = [...savedIds.value, id]
    loveCount.value += 1
  }
  savePulse.value = true
  window.clearTimeout(savePulseTimer)
  savePulseTimer = window.setTimeout(() => { savePulse.value = false }, 240)
  window.clearTimeout(loveTimer)
  loveTimer = window.setTimeout(() => { void refreshLove() }, 700)
}

// ---------- info actions ----------
const copied = ref(false)
let copiedTimer = 0
const copyInfo = () => {
  const lines = [
    `${track.value.name} - ${track.value.singer}`,
    `ALBUM: ${track.value.album || '—'}`,
    `SOURCE: ${sourceLabel.value}`,
    `FILE: X-${archiveNo.value}`,
    `QUALITY: ${qualityLabel.value || 'AUTO'}`,
  ]
  clipboardWriteText(lines.join('\n'))
  copied.value = true
  window.clearTimeout(copiedTimer)
  window.clearTimeout(reinitTimer)
  copiedTimer = window.setTimeout(() => { copied.value = false }, 1400)
}
const goPlaylist = () => {
  const id = playMusicInfo.listId
  if (!id) return
  setShowPlayerDetail(false)
  openArchiveDrawer(`/list?id=${encodeURIComponent(id)}`)
}

// ---------- quick actions ----------
const downloadShow = ref(false)
const canDownload = computed(() => !!rawTrack.value && rawTrack.value.source !== 'local' && rawTrack.value.source !== 'none')
// Matches useToggleDesktopLyric's behavior without pulling its untyped JS module.
const toggleDesktopLyric = () => { setVisibleDesktopLyric(!appSetting['desktopLyric.enable']) }
const desktopLyricOn = computed(() => appSetting['desktopLyric.enable'])
const playModeLabel = computed(() => MODE_LABEL[appSetting['player.togglePlayMethod']] || '播放模式')
const cyclePlayMode = () => {
  const index = MODE_CYCLE.indexOf(appSetting['player.togglePlayMethod'])
  setTogglePlayMode(MODE_CYCLE[(index + 1) % MODE_CYCLE.length])
}
const RATE_CYCLE = [1.0, 1.25, 1.5, 1.75, 2.0, 0.5, 0.75]
const playbackRate = computed(() => Number(appSetting['player.playbackRate']) || 1)
const playbackRateLabel = computed(() => `${playbackRate.value.toFixed(playbackRate.value % 1 === 0 ? 1 : 2).replace(/0$/, '')}×`)
const cyclePlaybackRate = () => {
  const cur = playbackRate.value
  const idx = RATE_CYCLE.findIndex(r => Math.abs(r - cur) < 0.01)
  const next = RATE_CYCLE[(idx + 1) % RATE_CYCLE.length] ?? 1
  savePlaybackRate(next)
}

// ---------- progress bar ----------
const progressBar = ref<HTMLElement | null>(null)
const progressDrag = reactive({ down: false, ratio: 0 })
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const displayProgress = computed(() => progressDrag.down ? progressDrag.ratio : clamp01(Number(playProgress.progress) || 0))
const seekTo = (ratio: number) => {
  if (!(playProgress.maxPlayTime > 0)) return
  try {
    window.app_event.setProgress(clamp01(ratio) * playProgress.maxPlayTime)
  } catch { /* player not ready */ }
}
const handleProgressMove = (event: MouseEvent) => {
  const el = progressBar.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return
  progressDrag.ratio = clamp01((event.clientX - rect.left) / rect.width)
}
const handleProgressUp = () => {
  window.removeEventListener('mousemove', handleProgressMove)
  window.removeEventListener('mouseup', handleProgressUp)
  if (progressDrag.down) seekTo(progressDrag.ratio)
  progressDrag.down = false
}
const handleProgressDown = (event: MouseEvent) => {
  if (event.button !== 0) return
  const el = progressBar.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return
  progressDrag.ratio = clamp01((event.clientX - rect.left) / rect.width)
  progressDrag.down = true
  window.addEventListener('mousemove', handleProgressMove)
  window.addEventListener('mouseup', handleProgressUp)
}
const handleProgressKey = (event: KeyboardEvent) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  let ratio = clamp01(Number(playProgress.progress) || 0)
  if (event.key === 'ArrowLeft') ratio -= 0.02
  if (event.key === 'ArrowRight') ratio += 0.02
  if (event.key === 'Home') ratio = 0
  if (event.key === 'End') ratio = 1
  seekTo(clamp01(ratio))
}

// ---------- shared unified stage bridge + decryption ----------
const docRoot = ref<HTMLElement | null>(null)
const overlaySvg = ref<SVGElement | null>(null)
const scanLine = ref<SVGPathElement | null>(null)
const scanPoint = ref<SVGCircleElement | null>(null)
const marksRef = ref<SVGGElement | null>(null)
const decryptText = ref<HTMLElement | null>(null)
const decryptValue = ref<HTMLElement | null>(null)

const shouldUse2d = computed(() => rhineState.perf2d || rhineState.fixed2d || stageUI.fallback2d)
const stateLabel = computed(() => {
  if (rhineState.perf2d) return 'perf2d'
  if (rhineState.fixed2d) return 'fixed2d'
  if (stageUI.fallback2d) return 'fallback2d'
  return '3d'
})
const fallbackNoticeText = computed(() => {
  if (stageUI.fallbackNotice) return stageUI.fallbackNotice
  if (rhineState.fixed2d) return 'FIXED 2D LIBRARY MODE · 纯 2D 曲库模式'
  return 'PURE 2D PERFORMANCE MODE · 纯 2D 性能模式'
})
const canRetry3d = computed(() => stageUI.fallback2d && !rhineState.perf2d && !rhineState.fixed2d)

let mounted = false
let stageFrameUnsub: (() => void) | null = null
const docDecrypt = new DocumentDecryption()

function buildStageTrack() {
  return {
    index: archiveIndex.value,
    name: track.value.name,
    singer: track.value.singer,
    album: track.value.album,
    source: track.value.source,
    coverUrl: track.value.picUrl,
  }
}

async function resetDocumentDecryption(clear: boolean) {
  await nextTick()
  if (!docRoot.value) return
  docDecrypt.reset(docRoot.value, clear)
}

function buildOverlay(): DetailOverlayRefs | null {
  const root = overlaySvg.value
  if (!root) return null
  return {
    root,
    line: scanLine.value,
    marks: Array.from(marksRef.value?.querySelectorAll('rect') ?? []),
    point: scanPoint.value,
    text: decryptText.value,
    textValue: decryptValue.value,
  }
}

function registerOverlay() {
  if (shouldUse2d.value) return
  const overlay = buildOverlay()
  if (overlay) getUnifiedStageHandle()?.setDetailOverlay(overlay)
}

function unregisterOverlay() {
  getUnifiedStageHandle()?.setDetailOverlay(null)
}

function handleSharedFrame(frame: DecryptionFrame) {
  docDecrypt.update(performance.now() / 1000, frame, reducedMotion())
}

function retry3d() {
  retryStage3d()
}

watch(shouldUse2d, (use2d) => {
  if (!mounted) return
  if (use2d) {
    unregisterOverlay()
    void resetDocumentDecryption(true)
  } else {
    registerOverlay()
    void resetDocumentDecryption(false)
  }
})
watch(() => track.value.id, () => {
  downloadShow.value = false
  void refreshLove()
  void refreshQueueTracks()
})
const trackKey = computed(() => `${track.value.id ?? ''}|${track.value.name}|${track.value.singer}|${track.value.picUrl ?? ''}`)
watch(trackKey, async() => {
  if (!mounted) return
  await resetDocumentDecryption(shouldUse2d.value)
  if (shouldUse2d.value) return
  registerOverlay()
  const handle = getUnifiedStageHandle()
  if (handle) {
    handle.setHeroTrack(buildStageTrack())
    handle.restartDecryption()
  }
})

// ---------- window actions ----------
const toggleMaximize = () => { maxWindow() }
const toggleAppearance = () => { toggleRhineAppearance() }
const togglePerf2d = () => {
  if (stageUI.stageTransitioning) return
  if (shouldUse2d.value) {
    setRhinePerf2d(false)
    setRhineFixed2d(false)
  } else {
    setRhinePerf2d(true)
  }
}
const goSavedDrawer = () => {
  setShowPlayerDetail(false)
  openArchiveDrawer(`/list?id=${encodeURIComponent(LIST_IDS.LOVE)}`)
}
const reinitDone = ref(false)
let reinitTimer = 0
const reinitializeDetail = async() => {
  await resetDocumentDecryption(shouldUse2d.value)
  if (!shouldUse2d.value) {
    registerOverlay()
    getUnifiedStageHandle()?.restartDecryption()
  }
  reinitDone.value = true
  playRhineSfx('confirm')
  window.clearTimeout(reinitTimer)
  reinitTimer = window.setTimeout(() => { reinitDone.value = false }, 1400)
}

// ---------- bilingual lyric toggles ----------
const lrcTranslationOn = computed(() => !!appSetting['player.isShowLyricTranslation'])
const lrcRomaOn = computed(() => !!appSetting['player.isShowLyricRoma'])
const hasTlrc = computed(() => !!musicInfo.tlrc && musicInfo.tlrc.trim().length > 0)
const hasRlrc = computed(() => !!musicInfo.rlrc && musicInfo.rlrc.trim().length > 0)
const toggleLrcTranslation = () => {
  updateSetting({ 'player.isShowLyricTranslation': !appSetting['player.isShowLyricTranslation'] })
}
const toggleLrcRoma = () => {
  updateSetting({ 'player.isShowLyricRoma': !appSetting['player.isShowLyricRoma'] })
}

// ---------- slide-in playing queue drawer ----------
const queueOpen = ref(false)
const queueTracks = ref<LX.Music.MusicInfo[]>([])
const queueListRef = ref<HTMLElement | null>(null)
const isQueueTrackPlaying = (item: LX.Music.MusicInfo) => !!track.value.id && item.id === track.value.id
async function refreshQueueTracks() {
  const listId = playMusicInfo.listId
  if (!listId) {
    queueTracks.value = []
    return
  }
  try {
    const list = await getListMusics(listId)
    queueTracks.value = Array.isArray(list) ? list : []
  } catch {
    queueTracks.value = []
  }
}
async function toggleQueueDrawer() {
  if (queueOpen.value) {
    queueOpen.value = false
    playRhineSfx('page-close')
    return
  }
  playRhineSfx('page-open')
  await refreshQueueTracks()
  queueOpen.value = true
  await nextTick()
  const activeEl = queueListRef.value?.querySelector('.rhine-queue-item.is-playing') as HTMLElement | null
  activeEl?.scrollIntoView({ block: 'center' })
}
const closeQueueDrawer = () => {
  if (queueOpen.value) playRhineSfx('page-close')
  queueOpen.value = false
}
const playFromQueue = (idx: number) => {
  const listId = playMusicInfo.listId
  if (!listId) return
  playList(listId, idx)
}
watch(() => [playMusicInfo.listId, track.value.id], () => {
  void refreshQueueTracks()
})
const hide = () => {
  playRhineSfx('back')
  setShowPlayerDetail(false)
}
const goArchiveIndex = () => {
  setShowPlayerDetail(false)
  openArchiveDrawer('/search', true)
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (drawerOpen.value) return
  if (queueOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    queueOpen.value = false
    return
  }
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
  event.preventDefault()
  event.stopPropagation()
  hide()
}
let resizeObserver: ResizeObserver | null = null
function onResize() {
  measureTabs()
}

onMounted(async() => {
  mounted = true
  window.addEventListener('keydown', onWindowKeydown, true)
  window.addEventListener('resize', onResize)
  if (typeof ResizeObserver !== 'undefined' && tabBar.value) {
    resizeObserver = new ResizeObserver(() => { measureTabs() })
    resizeObserver.observe(tabBar.value)
  }
  stageFrameUnsub = onUnifiedStageFrame(handleSharedFrame)
  await nextTick()
  measureTabs()
  void document.fonts?.ready?.then(() => { if (mounted) measureTabs() })
  void refreshLove()
  void refreshQueueTracks()
  if (shouldUse2d.value) {
    await resetDocumentDecryption(true)
  } else {
    registerOverlay()
    await resetDocumentDecryption(false)
    await nextTick()
    registerOverlay()
  }
})

onBeforeUnmount(() => {
  mounted = false
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('mousemove', handleProgressMove)
  window.removeEventListener('mouseup', handleProgressUp)
  resizeObserver?.disconnect()
  resizeObserver = null
  window.clearTimeout(panelTimer)
  window.clearTimeout(savePulseTimer)
  window.clearTimeout(loveTimer)
  window.clearTimeout(copiedTimer)
  window.clearTimeout(reinitTimer)
  stageFrameUnsub?.()
  stageFrameUnsub = null
  unregisterOverlay()
  docDecrypt.destroy()
})
</script>

<style lang="less">
/* ============ RhineLabUI × LX — Play Detail (Phase 3A) ============
   Global, prefixed with .rhine-detail; only mounted while Rhine skin is on. */

.rhine-detail {
  --rhine-detail-pad-x: 46px;
  --rhine-detail-title: clamp(28px, 3.2vw, 48px);
  --rhine-detail-paper: var(--rhine-paper);
  --rhine-detail-redact: #1b1e19;
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--rhine-detail-paper);
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  box-sizing: border-box;
  -webkit-app-region: no-drag;
  user-select: none;
  animation: rhineDetailIn 320ms cubic-bezier(.22, 1, .36, 1) both;
  * { box-sizing: border-box; }
}
html[data-rhine='dark'] .rhine-detail { --rhine-detail-redact: #cbc5b8; }

@keyframes rhineDetailIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
.rhine-detail-enter-active,
.rhine-detail-leave-active { transition: opacity 240ms cubic-bezier(.22, 1, .36, 1); }
.rhine-detail-enter-from,
.rhine-detail-leave-to { opacity: 0; }

.rhine-detail__atmosphere {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(78% 82% at 24% 44%, rgba(255, 252, 246, .55) 0%, rgba(255, 252, 246, 0) 62%),
    radial-gradient(120% 120% at 50% 50%, rgba(var(--rhine-paper-rgb), 0) 42%, rgba(var(--rhine-ink-rgb), .08) 100%),
    linear-gradient(180deg, rgba(var(--rhine-ink-rgb), .035) 0%, rgba(var(--rhine-ink-rgb), 0) 16%, rgba(var(--rhine-ink-rgb), 0) 84%, rgba(var(--rhine-ink-rgb), .05) 100%);
}
html[data-rhine='dark'] .rhine-detail__atmosphere {
  background:
    radial-gradient(78% 82% at 24% 44%, rgba(58, 76, 82, .38) 0%, rgba(58, 76, 82, 0) 62%),
    radial-gradient(120% 120% at 50% 58%, rgba(0, 0, 0, 0) 42%, rgba(0, 0, 0, .42) 100%);
}

/* Phase 3B — shared persistent unified stage:
   the 3D scene/canvas lives in RhineStage (App.vue), so the detail layer is a
   transparent interaction skin: left half passes pointer events through to the
   stage canvas (hero drag), right half keeps the paper document interactive. */
.rhine-detail[data-shared-stage='true'] {
  background: transparent;
  pointer-events: none;
  animation: none;
}
.rhine-detail[data-shared-stage='true'] .rhine-detail__atmosphere { display: none; }
.rhine-detail[data-shared-stage='true'] .rhine-detail__topbar { pointer-events: auto; }
.rhine-detail[data-shared-stage='true'] .rhine-detail__stage { pointer-events: none; }
.rhine-detail[data-shared-stage='true'] .rhine-detail__back { pointer-events: auto; }
.rhine-detail[data-shared-stage='true'] .rhine-detail__doc { pointer-events: auto; isolation: isolate; }
.rhine-detail[data-shared-stage='true'] .rhine-detail__doc::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0 0 0 -22px;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    rgba(var(--rhine-paper-rgb), 0) 0%,
    rgba(var(--rhine-paper-rgb), .72) 10%,
    rgba(var(--rhine-paper-rgb), .96) 24%,
    var(--rhine-paper) 38%
  );
}
.rhine-detail[data-shared-stage='true'] .rhine-detail__doc-inner {
  animation: rhineDocReveal 180ms cubic-bezier(.22, 1, .36, 1) both;
}
.rhine-detail[data-shared-stage='true'] .rhine-detail__topbar,
.rhine-detail[data-shared-stage='true'] .rhine-detail__back,
.rhine-detail[data-shared-stage='true'] .rhine-detail__caption,
.rhine-detail[data-shared-stage='true'] .rhine-detail__session {
  animation: rhineDocReveal 180ms cubic-bezier(.22, 1, .36, 1) both;
}
.rhine-detail__scan.is-off { display: none; }
@keyframes rhineDocReveal {
  from { opacity: 0; transform: translateX(10px); }
  to { opacity: 1; transform: translateX(0); }
}

/* ---------- top bar ---------- */
.rhine-detail__topbar {
  position: relative;
  z-index: 4;
  flex: none;
  height: clamp(64px, 4.8vw, 76px);
  padding: 0 116px 0 26px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  -webkit-app-region: drag;
}
.rhine-detail__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  pointer-events: none;
}
.rhine-detail__brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  background: var(--rhine-ink);
  color: var(--rhine-paper);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: .2px;
  flex: none;
}
.rhine-detail__brand-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1;
  min-width: 0;
  b {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 2.6px;
    color: var(--rhine-ink);
    white-space: nowrap;
  }
  span {
    font-size: 7.5px;
    font-weight: 500;
    letter-spacing: 1.5px;
    color: var(--rhine-muted);
    white-space: nowrap;
  }
  em {
    font-style: normal;
    font-size: 7.5px;
    font-weight: 600;
    letter-spacing: 1.7px;
    color: var(--rhine-accent);
    white-space: nowrap;
  }
}
.rhine-detail__tools {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  -webkit-app-region: no-drag;
}
.rhine-tool {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  font-size: clamp(9.5px, .72vw, 12px);
  font-weight: 500;
  letter-spacing: 1.2px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  outline: none;
  transition: background-color .18s ease, color .18s ease;
  &:hover:not(:disabled) { background: rgba(var(--rhine-ink-rgb), .07); color: var(--rhine-accent); }
  &:disabled { opacity: .42; cursor: default; }
  &:focus-visible { outline: 1px solid var(--rhine-accent); outline-offset: -1px; }
  kbd {
    font-family: inherit;
    font-size: 8px;
    letter-spacing: .1em;
    padding: 2px 4px;
    border: 1px solid var(--rhine-line);
    color: var(--rhine-muted);
  }
  &.is-active { background: var(--rhine-ink); color: var(--rhine-paper); }
}
.rhine-tool__glyph {
  font-style: normal;
  font-size: 12px;
  line-height: 1;
  color: var(--rhine-accent);
}
.rhine-tool--saved {
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  padding-right: 4px;
  .rhine-tool__glyph { color: var(--rhine-ink); }
}
.rhine-tool--saved .rn-root { color: var(--rhine-ink); }

/* ---------- body split ---------- */
.rhine-detail__body {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 48%) minmax(0, 1fr);
}
.rhine-detail__stage {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.rhine-detail__stage-host {
  position: absolute;
  inset: 0;
  z-index: 1;
  cursor: grab;
  &:active { cursor: grabbing; }
  canvas { display: block; }
}
.rhine-detail__scan {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: visible;
  opacity: 0;
  transition: opacity .16s linear;
}
.rhine-detail__scan-line {
  fill: none;
  stroke: var(--rhine-ink);
  stroke-width: 2;
  stroke-linecap: square;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 5px rgba(var(--rhine-accent-rgb), .55));
  transition: opacity .14s linear;
}
.rhine-detail__scan-mark {
  fill: none;
  stroke: var(--rhine-ink);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.rhine-detail__scan-point {
  fill: var(--rhine-accent);
  stroke: var(--rhine-ink);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}

.rhine-fallback {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 44px 24px 70px;
  pointer-events: none;
}
.rhine-fallback__frame {
  position: relative;
  width: min(62%, 280px);
  aspect-ratio: 1;
  border: 1px solid rgba(var(--rhine-ink-rgb), .32);
  padding: 12px;
  background: rgba(var(--rhine-paper-rgb), .5);
}
.rhine-fallback__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  filter: grayscale(.25) saturate(.82) contrast(.96);
  opacity: .9;
}
.rhine-fallback__empty {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .2);
  b { font-size: 46px; letter-spacing: 2px; }
  span { font-size: 8px; letter-spacing: .26em; color: var(--rhine-muted); }
}
.rhine-fallback__corner {
  position: absolute;
  width: 12px;
  height: 12px;
  border: 0 solid var(--rhine-accent);
  &.tl { left: -1px; top: -1px; border-left-width: 2px; border-top-width: 2px; }
  &.tr { right: -1px; top: -1px; border-right-width: 2px; border-top-width: 2px; }
  &.bl { left: -1px; bottom: -1px; border-left-width: 2px; border-bottom-width: 2px; }
  &.br { right: -1px; bottom: -1px; border-right-width: 2px; border-bottom-width: 2px; }
}
.rhine-fallback__note {
  margin: 0;
  font-size: 9px;
  letter-spacing: .18em;
  color: var(--rhine-muted);
  text-align: center;
}
.rhine-fallback__retry {
  pointer-events: auto;
  border: 1px solid var(--rhine-ink);
  background: transparent;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 10px;
  letter-spacing: .1em;
  padding: 7px 12px;
  cursor: pointer;
  &:hover { background: var(--rhine-ink); color: var(--rhine-paper); }
}

.rhine-detail__back {
  position: absolute;
  z-index: 3;
  left: var(--rhine-detail-pad-x);
  top: 12px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px 6px 0;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 1.4px;
  line-height: 1;
  cursor: pointer;
  transition: color .18s ease;
  -webkit-app-region: no-drag;
  kbd {
    font-family: inherit;
    font-size: 8px;
    letter-spacing: .12em;
    padding: 2px 5px;
    border: 1px solid var(--rhine-line);
    color: var(--rhine-muted);
  }
  &:hover { color: var(--rhine-accent); }
}
.rhine-detail__back-arrow { font-size: 14px; line-height: 1; }

.rhine-detail__caption {
  position: absolute;
  z-index: 3;
  left: var(--rhine-detail-pad-x);
  bottom: 40px;
  pointer-events: none;
}
.rhine-caption__no {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-size: 46px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0;
  color: var(--rhine-ink);
  white-space: nowrap;
  overflow: visible;
  padding-right: 8px;
  .rn-root {
    letter-spacing: 0;
    white-space: pre;
    overflow: visible;
  }
}
.rhine-caption__sub {
  margin-top: 8px;
  font-size: clamp(9.5px, .72vw, 12px);
  font-weight: 500;
  letter-spacing: 2px;
  color: var(--rhine-muted);
}
.rhine-caption__hint {
  margin-top: 5px;
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 1.6px;
  color: var(--rhine-muted);
  span { color: var(--rhine-accent); }
}
.rhine-caption__viewer {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 4px 0 5px;
  border: 0;
  border-bottom: 1px solid var(--rhine-ink);
  background: transparent;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: .5px;
  line-height: 1.1;
  cursor: pointer;
  transition: color .18s ease, border-color .18s ease;
  i { font-style: normal; color: var(--rhine-accent); }
  &:hover { color: var(--rhine-accent); border-color: var(--rhine-accent); }
  &:disabled { opacity: .35; cursor: default; }
}
.rhine-detail__session {
  position: absolute;
  z-index: 3;
  left: var(--rhine-detail-pad-x);
  bottom: 14px;
  font-size: 8.5px;
  letter-spacing: 1.8px;
  color: var(--rhine-muted);
  pointer-events: none;
}

/* ---------- right document ---------- */
.rhine-detail__doc {
  position: relative;
  min-width: 0;
  min-height: 0;
  padding: 6px 38px 12px max(28px, 2.2vw);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.rhine-detail__doc-inner {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.rhine-doc__kicker {
  flex: none;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-height: 16px;
  white-space: nowrap;
}
.rhine-doc__file {
  font-size: clamp(10.5px, .78vw, 13px);
  font-weight: 600;
  letter-spacing: 1.7px;
  color: var(--rhine-ink);
  font-variant-numeric: tabular-nums;
}
.rhine-doc__source {
  font-size: clamp(8.5px, .68vw, 11px);
  letter-spacing: 1.6px;
  color: var(--rhine-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  b { color: var(--rhine-ink); font-weight: 600; margin-left: 4px; }
}
.rhine-doc__title {
  flex: none;
  margin: 10px 0 0;
  font-size: var(--rhine-detail-title);
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -1.2px;
  color: var(--rhine-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rhine-doc__sub {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  min-width: 0;
  font-size: clamp(13px, 1.15vw, 18px);
  line-height: 1.3;
}
.rhine-doc__singer {
  font-weight: 500;
  color: var(--rhine-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-doc__tag {
  flex: none;
  max-width: 46%;
  padding: 2px 6px;
  border: 1px solid var(--rhine-line);
  font-size: clamp(8.5px, .68vw, 11px);
  letter-spacing: 1.1px;
  color: var(--rhine-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-doc__rule {
  flex: none;
  height: 1px;
  margin: 20px 0 18px;
  background: var(--rhine-ink);
  transform-origin: left center;
}
.metadata.rhine-doc__meta {
  flex: none;
  margin: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 30px;
  row-gap: 16px;
}
.rhine-meta__cell {
  min-width: 0;
  dt {
    margin: 0;
    font-size: clamp(9.5px, .72vw, 12px);
    font-weight: 500;
    letter-spacing: 1.4px;
    line-height: 1.3;
    color: var(--rhine-muted);
    white-space: nowrap;
  }
  dd {
    margin: 5px 0 0;
    font-size: clamp(13px, 1.05vw, 16px);
    font-weight: 500;
    line-height: 1.35;
    color: var(--rhine-ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
.rhine-meta__status {
  display: flex;
  align-items: center;
  gap: 6px;
  em { font-style: normal; font-size: 9px; letter-spacing: .06em; color: var(--rhine-muted); overflow: hidden; text-overflow: ellipsis; }
}
.rhine-status-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--rhine-accent);
  box-shadow: 0 0 0 2px rgba(var(--rhine-accent-rgb), .18);
  &.is-playing { background: #6e9b62; box-shadow: 0 0 0 2px rgba(110, 155, 98, .2); }
}

/* tabs */
.rhine-doc__tabs {
  position: relative;
  flex: none;
  display: flex;
  align-items: stretch;
  gap: 26px;
  margin-top: 14px;
  border-bottom: 1px solid rgba(var(--rhine-ink-rgb), .16);
  min-height: 32px;
}
.rhine-doc__tab {
  position: relative;
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 4px 0 9px;
  border: 0;
  background: transparent;
  color: var(--rhine-muted);
  font-family: var(--rhine-font);
  font-size: clamp(11px, .85vw, 14px);
  font-weight: 500;
  line-height: 1;
  letter-spacing: .4px;
  white-space: nowrap;
  cursor: pointer;
  outline: none;
  transition: color .18s ease;
  em { font-style: normal; font-size: 8px; letter-spacing: 1.2px; color: var(--rhine-muted); }
  .rhine-tab__no { font-size: 8.5px; letter-spacing: 1px; color: var(--rhine-muted); font-variant-numeric: tabular-nums; }
  &:hover { color: var(--rhine-ink); }
  &.is-active { color: var(--rhine-ink); font-weight: 600; .rhine-tab__no { color: var(--rhine-accent); } em { color: var(--rhine-ink); } }
  &:focus-visible { outline: 1px solid var(--rhine-accent); outline-offset: 2px; }
}
.rhine-doc__indicator {
  position: absolute;
  left: 0;
  bottom: -1px;
  height: 2px;
  background: var(--rhine-ink);
  pointer-events: none;
  transition: transform 180ms cubic-bezier(.22, 1, .36, 1), width 180ms cubic-bezier(.22, 1, .36, 1), opacity .18s ease;
  will-change: transform, width;
}

.rhine-doc__tabs-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 56px;
  margin-top: 8px;
  overflow: hidden;
}
.tab-panel {
  position: absolute;
  inset: 0;
  min-height: 0;
  overflow: hidden;
}
.tab-panel__inner {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.tab-panel.is-entering .tab-panel__inner {
  animation: rhinePanelIn 150ms cubic-bezier(.22, 1, .36, 1) both;
}
@keyframes rhinePanelIn {
  from { opacity: .35; }
  to { opacity: 1; }
}
.tab-panel--info .tab-panel__inner {
  overflow-y: auto;
  padding-right: 6px;
}
.tab-placeholder {
  margin: 18px 0;
  font-size: 11px;
  letter-spacing: .1em;
  color: var(--rhine-muted);
}

/* lyric embed — keep LX LyricPlayer synced, restyle as left-aligned paper column */
.rhine-detail__lyric {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  --playDetail-lrc-font-size: clamp(14px, 1.1vw, 17px);
  --color-primary-dark-200: var(--rhine-ink);
  --color-450: var(--rhine-muted);
}
.rhine-detail__lyric .right {
  flex: 1 1 auto !important;
  width: 100% !important;
  min-width: 0;
  height: 100%;
  position: relative;
}
.rhine-detail__lyric .lyric {
  text-align: left;
  height: 100%;
  -webkit-mask-image: linear-gradient(transparent 0%, #fff 14%, #fff 84%, transparent 100%);
}
.rhine-detail__lyric .lyric .line-content {
  text-align: left;
  padding: 6px 2px;
  line-height: 1.4;
  color: var(--rhine-muted);
  opacity: .74;
  font-size: clamp(14px, 1.1vw, 17px);
  letter-spacing: .02em;
  transition: color .2s ease, opacity .2s ease, font-size .2s ease;
}
.rhine-detail__lyric .lyric .line-content.active,
.rhine-detail__lyric .lyric .line-content.line-mode.active {
  color: var(--rhine-ink) !important;
  opacity: 1;
  font-size: clamp(16px, 1.3vw, 21px);
  font-weight: 700;
}
.rhine-detail__lyric .lyric .line-content.active .font-lrc,
.rhine-detail__lyric .lyric .line-content.line-mode.active .font-lrc {
  color: var(--rhine-ink) !important;
}
.rhine-detail__lyric .lyric .line-content .extended {
  font-size: .86em;
  margin-top: 3px;
  color: var(--rhine-muted);
}
.rhine-detail__lyric .lyric .line-content.active .extended {
  color: var(--rhine-ink);
}

/* info panel */
.research-notes {
  list-style: none;
  margin: 2px 0 0;
  padding: 0;
}
.research-notes .log-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(var(--rhine-ink-rgb), .1);
  span {
    flex: none;
    font-size: 8.5px;
    letter-spacing: 1.3px;
    color: var(--rhine-muted);
    white-space: nowrap;
  }
  strong {
    min-width: 0;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--rhine-ink);
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rhine-info__path { direction: rtl; unicode-bidi: plaintext; }
}
.rhine-info__actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  button {
    border: 1px solid var(--rhine-line);
    background: transparent;
    color: var(--rhine-ink);
    font-family: inherit;
    font-size: 10px;
    letter-spacing: .08em;
    padding: 5px 10px;
    cursor: pointer;
    transition: border-color .18s ease, color .18s ease, background-color .18s ease;
    &:hover { border-color: var(--rhine-ink); }
    &:disabled { opacity: .35; cursor: default; }
  }
}

/* comments embed */
.rhine-detail__comments {
  width: 100% !important;
  height: 100% !important;
  opacity: 1 !important;
  transform: none !important;
  margin: 0 !important;
  position: relative !important;
  flex: 1 1 auto;
}
.rhine-detail__comments > div:first-child {
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(var(--rhine-ink-rgb), .12);
  margin-bottom: 6px;
  h3 { font-size: 11px; letter-spacing: .04em; color: var(--rhine-ink); }
}
.rhine-detail__comments > div:nth-child(2) {
  background: rgba(var(--rhine-ink-rgb), .035) !important;
  border: 1px solid rgba(var(--rhine-ink-rgb), .1);
  border-radius: 0 !important;
}

/* decryption caption */
.rhine-doc__decrypt {
  position: absolute;
  z-index: 6;
  right: 14px;
  top: 44%;
  pointer-events: none;
}
.rhine-decrypt__text {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 4px 8px;
  background: var(--rhine-detail-paper);
  border: 1px solid rgba(var(--rhine-ink-rgb), .22);
  font-size: 9px;
  letter-spacing: 1.6px;
  color: var(--rhine-ink);
  opacity: 0;
  white-space: nowrap;
  will-change: opacity, transform;
  b { font-size: 12px; font-weight: 700; color: var(--rhine-accent); font-variant-numeric: tabular-nums; }
}

/* actions */
.rhine-doc__actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 10px;
}
.rhine-save {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
  height: 44px;
  padding: 0 18px;
  border: 1px solid var(--rhine-ink);
  border-radius: 0;
  background: var(--rhine-ink);
  color: var(--rhine-paper);
  font-family: var(--rhine-font);
  cursor: pointer;
  transition: background-color 220ms ease, color 220ms ease, border-color 220ms ease, opacity 220ms ease;
  &:hover { background: var(--rhine-accent); border-color: var(--rhine-accent); color: #f6f1e9; }
  &:disabled { opacity: .35; cursor: default; }
  &.is-saved { background: var(--rhine-accent); border-color: var(--rhine-accent); color: #f7f2ea; }
  &.is-pulse { animation: rhineSavePulse 220ms ease; }
}
@keyframes rhineSavePulse {
  0% { opacity: .6; }
  100% { opacity: 1; }
}
.rhine-save__icon {
  font-size: 15px;
  font-weight: 500;
  line-height: 1;
}
.rhine-save__label {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 1.9px;
  white-space: nowrap;
}
.rhine-save__cn {
  font-size: 10.5px;
  letter-spacing: .06em;
  opacity: .82;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rhine-doc__quick {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--rhine-muted);
    font-family: var(--rhine-font);
    font-size: 10px;
    letter-spacing: .04em;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: color .18s ease, background-color .18s ease;
    &:hover { color: var(--rhine-ink); background: rgba(var(--rhine-ink-rgb), .06); }
    &.is-active { color: var(--rhine-accent); }
    &:disabled { opacity: .35; cursor: default; }
  }
}

/* progress + transport */
.rhine-doc__player {
  flex: none;
  margin-top: 8px;
}
.rhine-progress {
  position: relative;
  height: 18px;
  cursor: pointer;
  outline: none;
  touch-action: none;
  &:focus-visible .rhine-progress__track { outline: 1px solid var(--rhine-accent); outline-offset: 4px; }
}
.rhine-progress__track {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  margin-top: -.5px;
  background: rgba(var(--rhine-ink-rgb), .22);
}
.rhine-progress__fill {
  position: absolute;
  inset: 0;
  background: var(--rhine-ink);
  transform-origin: 0 50%;
  will-change: transform;
}
.rhine-progress__tick {
  position: absolute;
  top: 50%;
  width: 1px;
  height: 5px;
  margin-top: -2.5px;
  background: rgba(var(--rhine-ink-rgb), .32);
  pointer-events: none;
  transition: background-color .2s ease, height .2s ease;
  &.is-passed { background: var(--rhine-ink); height: 8px; margin-top: -4px; }
}
.rhine-progress__knob {
  position: absolute;
  top: 50%;
  width: 7px;
  height: 7px;
  margin: -3.5px 0 0 -3.5px;
  background: var(--rhine-accent);
  border: 1px solid var(--rhine-ink);
  transform: rotate(45deg);
  pointer-events: none;
  will-change: left;
}
.rhine-detail__transport {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 2px;
}
.rhine-time {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 5px;
  font-size: clamp(12px, .9vw, 15px);
  font-weight: 500;
  letter-spacing: .04em;
  color: var(--rhine-ink);
  white-space: nowrap;
  i { font-style: normal; color: var(--rhine-muted); margin: 0 1px; }
}
.rhine-time__now { font-variant-numeric: tabular-nums; font-weight: 600; }
.rhine-time__max { color: var(--rhine-muted); font-variant-numeric: tabular-nums; }
.rhine-controls {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
}
.rhine-controls__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 28px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  cursor: pointer;
  transition: color .18s ease, background-color .18s ease, transform .18s ease;
  svg { fill: currentColor; display: block; }
  &:hover { color: var(--rhine-accent); }
  &:active { transform: scale(.94); }
  &--primary {
    width: 38px;
    height: 30px;
    margin: 0 4px;
    background: var(--rhine-ink);
    color: var(--rhine-paper);
    &:hover { background: var(--rhine-accent); color: #f6f1e9; }
  }
}
.rhine-powered {
  flex: 1 1 0;
  min-width: 0;
  text-align: right;
  font-size: clamp(8px, .65vw, 10.5px);
  letter-spacing: 1.5px;
  color: var(--rhine-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  span { color: var(--rhine-accent); }
}
.rhine-doc__footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(var(--rhine-ink-rgb), .12);
  font-size: clamp(8.5px, .68vw, 11px);
  letter-spacing: 1.4px;
  color: var(--rhine-muted);
  white-space: nowrap;
  overflow: hidden;
}
.rhine-doc__authorized { flex: none; }
.rhine-rate-btn {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  min-width: 34px;
  justify-content: center;
}
.rhine-doc__reinit {
  min-width: 0;
  overflow: visible;
  white-space: nowrap;
  padding: 0 3px;
  text-align: right;
}
.rhine-doc__reinit-btn {
  appearance: none;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  cursor: pointer;
  flex: none;
  transition: color 150ms ease;
  &:hover { color: var(--rhine-accent); }
}
.rhine-lrc-toggles {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding-bottom: 5px;
}
.rhine-lrc-stamp {
  appearance: none;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid rgba(var(--rhine-ink-rgb), .24);
  border-radius: 0;
  background: transparent;
  color: var(--rhine-muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease, opacity 150ms ease;
  &:hover { border-color: var(--rhine-ink); color: var(--rhine-ink); }
  &.is-on {
    background: var(--rhine-ink);
    color: var(--rhine-paper);
    border-color: var(--rhine-ink);
  }
  &.is-unavailable { opacity: .42; }
}
.rhine-queue-count {
  font-style: normal;
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  opacity: .72;
  margin-left: 1px;
}
.rhine-queue-scrim {
  position: absolute;
  inset: 0;
  z-index: 28;
  background: rgba(var(--rhine-ink-rgb), .18);
  pointer-events: auto;
}
.rhine-queue-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  width: min(360px, 84vw);
  background: rgba(var(--rhine-panel-rgb), .96);
  border-left: 1px solid var(--rhine-line);
  box-shadow: -12px 0 32px rgba(0, 0, 0, .14);
  display: flex;
  flex-direction: column;
  transform: translateX(102%);
  pointer-events: none;
  transition: transform 220ms cubic-bezier(.22, 1, .36, 1);
  &.is-open {
    transform: translateX(0);
    pointer-events: auto;
  }
}
.rhine-queue-drawer__head {
  flex: none;
  padding: 58px 18px 12px;
  border-bottom: 1px solid var(--rhine-line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  b { display: block; font-size: 11px; letter-spacing: .16em; color: var(--rhine-ink); }
  span { display: block; margin-top: 3px; font-size: 10px; color: var(--rhine-muted); }
}
.rhine-queue-drawer__close {
  appearance: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid rgba(var(--rhine-ink-rgb), .2);
  background: transparent;
  color: var(--rhine-ink);
  font-size: 12px;
  cursor: pointer;
  &:hover { background: var(--rhine-ink); color: var(--rhine-paper); border-color: var(--rhine-ink); }
}
.rhine-queue-drawer__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 0 18px;
}
.rhine-queue-item {
  appearance: none;
  width: 100%;
  border: 0;
  border-bottom: 1px solid rgba(var(--rhine-ink-rgb), .07);
  background: transparent;
  color: var(--rhine-ink);
  padding: 9px 18px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  transition: background-color 140ms ease;
  &:hover { background: rgba(var(--rhine-ink-rgb), .05); }
  &.is-playing { background: rgba(166, 125, 72, .12); }
}
.rhine-queue-item__idx {
  flex: none;
  width: 22px;
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--rhine-muted);
}
.rhine-queue-item__copy {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  strong { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  em { font-style: normal; font-size: 10px; color: var(--rhine-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
.rhine-queue-item__dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a67d48;
}
.rhine-queue-drawer__empty {
  padding: 36px 18px;
  text-align: center;
  font-size: 11px;
  color: var(--rhine-muted);
}

/* decrypted redaction bars (DocumentDecryption) */
.document-redacted { position: relative; }
.document-redaction-window {
  position: absolute;
  overflow: hidden;
  pointer-events: none;
  z-index: 4;
  border-radius: 0;
}
.document-redaction-ink {
  position: absolute;
  inset: 0;
  display: block;
  background: var(--rhine-detail-redact);
  will-change: transform;
}

/* ---------- compact desktop tiers (covers 828×540 minimum) ---------- */
@media (max-width: 1080px), (max-height: 700px) {
  .rhine-detail { --rhine-detail-pad-x: 30px; --rhine-detail-title: clamp(26px, 3.1vw, 38px); }
  .rhine-detail__topbar { height: 46px; padding: 0 112px 0 20px; }
  .rhine-detail__brand-mark { width: 22px; height: 22px; font-size: 7px; }
  .rhine-detail__brand-copy {
    b { font-size: 13px; letter-spacing: 2px; }
    span { display: none; }
    em { font-size: 6.5px; letter-spacing: 1.3px; }
  }
  .rhine-tool { height: 24px; padding: 0 5px; font-size: 8.5px; gap: 4px; }
  .rhine-tool--index kbd { display: none; }
  .rhine-detail[data-shared-stage='true'] .rhine-detail__doc::before { inset: 0 0 0 -10px; }
  .rhine-detail__doc { padding: 2px 20px 6px 20px; }
  .rhine-doc__title { margin-top: 6px; }
  .rhine-doc__sub { margin-top: 6px; font-size: 12px; }
  .rhine-doc__rule { margin: 11px 0 10px; }
  .metadata.rhine-doc__meta { column-gap: 16px; row-gap: 7px; }
  .rhine-meta__cell {
    dt { font-size: 7.5px; letter-spacing: 1px; }
    dd { margin-top: 2px; font-size: 11px; }
  }
  .rhine-doc__tabs { margin-top: 8px; gap: 18px; min-height: 26px; }
  .rhine-doc__tab { font-size: 10px; padding: 3px 0 6px; em { font-size: 7px; } }
  .rhine-doc__tabs-body { margin-top: 4px; min-height: 40px; }
  .rhine-detail__lyric { --playDetail-lrc-font-size: 13px; }
  .rhine-detail__lyric .lyric .line-content { font-size: 12.5px; padding: 3px 2px; }
  .rhine-doc__actions { margin-top: 6px; gap: 8px; }
  .rhine-save { height: 34px; padding: 0 12px; gap: 7px; }
  .rhine-save__icon { font-size: 13px; }
  .rhine-save__label { font-size: 10px; letter-spacing: 1.4px; }
  .rhine-save__cn { font-size: 9px; }
  .rhine-doc__quick button { height: 26px; padding: 0 4px; font-size: 9px; }
  .rhine-doc__player { margin-top: 3px; }
  .rhine-progress { height: 15px; }
  .rhine-detail__transport { margin-top: 0; }
  .rhine-controls__btn { width: 26px; height: 24px; &--primary { width: 32px; height: 26px; } }
  .rhine-doc__footer { margin-top: 3px; padding-top: 4px; font-size: 7.5px; }
  .rhine-detail__back { top: 6px; font-size: 9.5px; }
  .rhine-detail__caption { bottom: 30px; }
  .rhine-caption__no { font-size: 32px; }
  .rhine-caption__sub { margin-top: 5px; font-size: 8px; letter-spacing: 1.6px; }
  .rhine-caption__hint { margin-top: 3px; font-size: 8px; }
  .rhine-caption__viewer { margin-top: 7px; font-size: 10.5px; }
  .rhine-detail__session { bottom: 10px; font-size: 7.5px; }
  .research-notes .log-row { padding: 4px 0; strong { font-size: 10px; } }
  .rhine-decrypt__text { font-size: 8px; b { font-size: 10px; } }
}
@media (max-width: 900px), (max-height: 580px) {
  .rhine-detail__brand-copy em { display: none; }
  .rhine-detail__brand-copy b { font-size: 12px; }
  .rhine-tool span { display: none; }
  .rhine-tool--saved span { display: none; }
  .rhine-tool--perf span { display: inline; }
  .rhine-doc__source { font-size: 7px; letter-spacing: 1px; }
  .rhine-doc__file { font-size: 9px; letter-spacing: 1.2px; }
  .rhine-doc__tag { max-width: 38%; font-size: 7.5px; }
  .rhine-save__cn { display: none; }
  .rhine-doc__quick button span { display: none; }
  .rhine-doc__quick button { width: 24px; justify-content: center; padding: 0; }
  .rhine-caption__hint { display: none; }
  .rhine-powered { font-size: 7px; letter-spacing: 1px; }
  .rhine-detail__doc { padding-right: 16px; }
  .rhine-detail .rn-root { font-size: .92em; }
}
/* fallback if :deep unsupported in plain CSS (kept harmless) */
@media (prefers-reduced-motion: reduce) {
  .rhine-detail { animation: none; }
  .rhine-doc__indicator { transition: none; }
  .tab-panel.is-entering .tab-panel__inner { animation: none; }
}
</style>
