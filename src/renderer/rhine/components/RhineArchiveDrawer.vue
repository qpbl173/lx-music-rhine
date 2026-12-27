<template>
  <div v-if="rhineState.enabled" class="rhine-drawer-host">
    <!-- Unified 48px Rhine 2D header shared by:
         1) temporary ARCHIVE INDEX drawer (drawerOpen)
         2) pure 2D performance mode (rhineState.perf2d)
         3) fixed 2D library mode (rhineState.fixed2d) -->
    <div
      v-if="showUnifiedChrome"
      class="rhine-drawer"
      :class="{ 'is-persistent': isPersistent2d }"
      :data-phase="isPersistent2d ? 'open' : stageUI.drawerPhase"
      role="dialog"
      :aria-modal="String(!isPersistent2d)"
      aria-label="ARCHIVE INDEX 曲库索引"
    >
      <div v-if="!isPersistent2d" class="rhine-drawer__scrim" aria-hidden="true" @click="requestClose" />
      <header class="rhine-drawer__chrome" @dblclick.self="toggleMaximize">
        <div class="rhine-drawer__title">
          <span class="rhine-drawer__lab">RHINE LAB</span>
          <i>/</i>
          <strong>ARCHIVE INDEX</strong>
          <em>曲库索引</em>
          <span v-if="isPersistent2d" class="rhine-drawer__mode-badge">2D MODE</span>
        </div>
        <nav class="rhine-drawer__nav" aria-label="曲库视图">
          <button
            v-for="item in NAV"
            :key="item.path"
            type="button"
            class="rhine-drawer__navbtn"
            :class="{ 'is-active': item.match(route) }"
            :aria-current="item.match(route) ? 'page' : undefined"
            @click="navigate(item.path, item.path === '/search')"
          >
            <span>{{ item.label }}</span><em>{{ item.zh }}</em>
          </button>
        </nav>
        <div class="rhine-drawer__actions">
          <button type="button" class="rhine-drawer__action rhine-drawer__action--primary" :disabled="!hasTrack" @click="openCurrentDetail">
            当前播放详情 <i>↗</i>
          </button>
          <button type="button" class="rhine-drawer__action" :title="rhineState.appearance === 'dark' ? '切换到亮色模式' : '切换到暗色模式'" @click="toggleRhineAppearance">
            {{ rhineState.appearance === 'dark' ? 'DARK' : 'LIGHT' }}
          </button>
          <template v-if="isPersistent2d">
            <button type="button" class="rhine-drawer__action rhine-drawer__action--back" title="返回 3D 档案阵列主舞台" @click="returnTo3d">
              ← 返回 3D 阵列 <kbd>3D</kbd>
            </button>
          </template>
          <template v-else>
            <button type="button" class="rhine-drawer__action" :class="{ 'is-on': rhineState.fixed2d }" @click="toggleFixed2d">
              {{ rhineState.fixed2d ? '返回 3D 阵列' : '固定 2D 曲库' }}
            </button>
            <button type="button" class="rhine-drawer__action rhine-drawer__action--back" aria-label="返回 3D 阵列 [ESC]" title="返回 3D 阵列（Esc）" @click="requestClose">
              ← 返回 3D <kbd>ESC</kbd>
            </button>
          </template>
        </div>
      </header>
    </div>
  </div>
</template>

<script setup lang="ts">
import { watch, onMounted, onBeforeUnmount, computed } from '@common/utils/vueTools'
import { useRouter, useRoute, type RouteLocationNormalizedLoaded } from 'vue-router'
import { HOTKEY_COMMON } from '@common/hotKey'
import { isShowPlayerDetail, playMusicInfo } from '@renderer/store/player/state'
import { setShowPlayerDetail } from '@renderer/store/player/action'
import { maxWindow } from '@renderer/utils/ipc'
import { rhineState, toggleRhineAppearance, toggleRhineFixed2d, setRhineFixed2d, setRhinePerf2d } from '../theme'
import { stageUI, drawerOpen, closeArchiveDrawer } from '../stageState'

interface DrawerNavItem {
  path: string
  label: string
  zh: string
  match: (route: RouteLocationNormalizedLoaded) => boolean
}

const NAV: DrawerNavItem[] = [
  { path: '/search', label: 'SEARCH', zh: '搜索', match: route => route.path === '/search' },
  { path: '/songList/list', label: 'PLAYLISTS', zh: '歌单', match: route => route.path.startsWith('/songList') },
  { path: '/leaderboard', label: 'BOARDS', zh: '榜单', match: route => route.path === '/leaderboard' },
  { path: '/list?id=love', label: 'SAVED', zh: '收藏', match: route => route.path === '/list' && String(route.query.id ?? '') === 'love' },
  { path: '/setting', label: 'SETTINGS', zh: '设置', match: route => route.path === '/setting' },
]

const router = useRouter()
const route = useRoute()
const hasTrack = computed(() => !!playMusicInfo.musicInfo)
const isPersistent2d = computed(() => !drawerOpen.value && (rhineState.perf2d || rhineState.fixed2d))
const showUnifiedChrome = computed(() => !isShowPlayerDetail.value && (drawerOpen.value || rhineState.perf2d || rhineState.fixed2d))

let focusTimer = 0
let focusFallbackTimer = 0
let mounted = false

function scheduleFocusSearch() {
  window.clearTimeout(focusTimer)
  window.clearTimeout(focusFallbackTimer)
  if (!stageUI.focusSearch) return
  stageUI.focusSearch = false
  focusTimer = window.setTimeout(() => {
    if (!mounted || !drawerOpen.value) return
    try { window.key_event?.emit(HOTKEY_COMMON.focusSearchInput.action) } catch { /* optional */ }
    focusFallbackTimer = window.setTimeout(() => {
      if (!mounted || !drawerOpen.value) return
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
      const input = document.querySelector<HTMLInputElement>('#view input[type="search"], #view input')
      input?.focus()
    }, 70)
  }, 380)
}

function navigate(path: string, focusSearch = false) {
  if (isPersistent2d.value) {
    if (router.currentRoute.value.fullPath !== path) {
      router.push(path).catch(() => { /* duplicated navigation */ })
    }
    if (focusSearch) scheduleFocusSearch()
    return
  }
  if (stageUI.drawerPath !== path || focusSearch) {
    stageUI.drawerPath = path
    stageUI.drawerNonce++
    stageUI.focusSearch = focusSearch
  }
}

watch(
  [() => stageUI.drawerNonce, drawerOpen],
  ([, open]) => {
    if (!open) return
    const path = stageUI.drawerPath
    if (path && router.currentRoute.value.fullPath !== path) {
      router.push(path).catch(() => { /* duplicated navigation */ })
    }
    if (stageUI.focusSearch) scheduleFocusSearch()
  },
  { flush: 'post' },
)

function requestClose() {
  closeArchiveDrawer()
}

const toggleMaximize = () => { maxWindow() }

function openCurrentDetail() {
  if (!hasTrack.value) return
  if (isShowPlayerDetail.value) {
    closeArchiveDrawer()
    return
  }
  closeArchiveDrawer(() => { setShowPlayerDetail(true) })
}

function returnTo3d() {
  setRhinePerf2d(false)
  setRhineFixed2d(false)
}

function toggleFixed2d() {
  const turningOn = !rhineState.fixed2d
  toggleRhineFixed2d()
  if (turningOn) closeArchiveDrawer()
}

function onKeydown(event: KeyboardEvent) {
  if (!mounted || !drawerOpen.value) return
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  requestClose()
}

onMounted(() => {
  mounted = true
  window.addEventListener('keydown', onKeydown, true)
})

onBeforeUnmount(() => {
  mounted = false
  window.clearTimeout(focusTimer)
  window.clearTimeout(focusFallbackTimer)
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<style lang="less">
/* ============ Rhine Archive Index drawer chrome (Phase 3B) ============
   The LX shell itself (#left / #right) is laid out by rhine/styles/shell.less. */

.rhine-drawer-host {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.rhine-drawer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.rhine-drawer__scrim {
  position: absolute;
  inset: 0;
  z-index: 28;
  pointer-events: auto;
  background: rgba(8, 10, 8, .34);
  backdrop-filter: blur(2px) saturate(.88);
  animation: rhineDrawerScrimIn 300ms cubic-bezier(.22, 1, .36, 1) backwards;
  transition: opacity 200ms cubic-bezier(.4, 0, 1, 1);
}
html[data-rhine='dark'] .rhine-drawer__scrim { background: rgba(0, 0, 0, .52); }
.rhine-drawer[data-phase='closing'] .rhine-drawer__scrim {
  opacity: 0;
  pointer-events: none;
}
@keyframes rhineDrawerScrimIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

.rhine-drawer__chrome {
  position: absolute;
  z-index: 34;
  top: 0;
  left: 0;
  right: 0;
  height: 48px;
  display: flex;
  align-items: center;
  gap: clamp(10px, 1.5vw, 22px);
  padding: 0 118px 0 24px;
  background: var(--rhine-paper);
  border-bottom: 1px solid var(--rhine-line);
  box-shadow: 0 8px 26px rgba(var(--rhine-ink-rgb), .12);
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  pointer-events: auto;
  box-sizing: border-box;
  -webkit-app-region: drag;
  animation: rhineDrawerChromeIn 300ms cubic-bezier(.22, 1, .36, 1) backwards;
  * { box-sizing: border-box; }
}
.rhine-drawer[data-phase='opening'] .rhine-drawer__chrome {
  animation: none;
  opacity: 0;
  top: -12px;
}
.rhine-drawer[data-phase='closing'] .rhine-drawer__chrome {
  animation: none;
  opacity: 0;
  top: -8px;
  pointer-events: none;
  transition: opacity 200ms cubic-bezier(.4, 0, 1, 1), top 200ms cubic-bezier(.4, 0, 1, 1);
}
@keyframes rhineDrawerChromeIn {
  from { opacity: 0; top: -12px; }
  to { opacity: 1; top: 0; }
}

.rhine-drawer__mode-badge {
  padding: 2px 6px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .24);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: .12em;
  color: var(--rhine-accent);
  line-height: 1.1;
}
.rhine-drawer.is-persistent .rhine-drawer__chrome {
  animation: none;
  box-shadow: none;
}
.rhine-drawer__title {
  flex: none;
  display: flex;
  align-items: baseline;
  gap: 6px;
  line-height: 1;
  white-space: nowrap;
  .rhine-drawer__lab {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .1em;
    color: var(--rhine-muted);
  }
  i { font-style: normal; font-size: 11px; color: var(--rhine-line); }
  strong {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: .09em;
    color: var(--rhine-ink);
  }
  em {
    font-style: normal;
    font-size: 9.5px;
    font-weight: 500;
    letter-spacing: .08em;
    color: var(--rhine-muted);
  }
}

.rhine-drawer__nav {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  display: flex;
  align-items: stretch;
  align-self: stretch;
  gap: 2px;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}
.rhine-drawer__navbtn {
  appearance: none;
  position: relative;
  flex: none;
  border: 0;
  background: transparent;
  color: var(--rhine-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 10px;
  font-family: inherit;
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: .12em;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  transition: color 160ms ease;
  span { display: none; line-height: 1; }
  em {
    font-style: normal;
    font-size: 11px;
    line-height: 1;
    font-weight: 600;
    letter-spacing: .06em;
    opacity: .92;
  }
  &::after {
    content: '';
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 0;
    height: 2px;
    background: transparent;
    transition: background-color 180ms ease;
  }
  &:hover { color: var(--rhine-ink); }
  &.is-active {
    color: var(--rhine-ink);
    &::after { background: var(--rhine-ink); }
  }
}
@media (min-width: 1400px) {
  .rhine-drawer__navbtn {
    span { display: inline; }
    em { font-size: 9px; font-weight: 500; opacity: .78; }
  }
}

.rhine-drawer__actions {
  margin-left: auto;
  flex: none;
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 6px;
  -webkit-app-region: no-drag;
}
.rhine-drawer__action {
  appearance: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .26);
  background: transparent;
  color: var(--rhine-ink);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: inherit;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: .09em;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease, opacity 160ms ease;
  i { font-style: normal; font-size: 11px; line-height: 1; }
  &:hover:not(:disabled) {
    background: var(--rhine-ink);
    border-color: var(--rhine-ink);
    color: var(--rhine-paper);
  }
  &:disabled { opacity: .4; cursor: default; }
  &.is-on { background: var(--rhine-ink); color: var(--rhine-paper); }
}
.rhine-drawer__action--primary {
  border-color: var(--rhine-ink);
  background: var(--rhine-ink);
  color: var(--rhine-paper);
  &:hover:not(:disabled) {
    background: var(--rhine-accent);
    border-color: var(--rhine-accent);
    color: var(--rhine-paper);
  }
}
.rhine-drawer__action--back {
  border-color: rgba(var(--rhine-ink-rgb), .32);
  font-weight: 700;
  kbd {
    font-family: inherit;
    font-size: 7.5px;
    opacity: .68;
    border: 1px solid currentColor;
    padding: 1px 3px;
    line-height: 1;
  }
}
.rhine-drawer__winsep {
  width: 1px;
  height: 16px;
  background: var(--rhine-line-soft);
  margin: 0 2px;
  flex: none;
}
.rhine-drawer__winbtn {
  appearance: none;
  width: 24px;
  height: 28px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  transition: background-color 160ms ease, color 160ms ease;
  &:hover { background: var(--rhine-accent-soft); }
}
.rhine-drawer__winbtn--close:hover {
  background: var(--rhine-close-bg);
  color: var(--rhine-close-fg);
}

/* fixed 2D library floating return pill — bottom-right, above the LX play bar */
.rhine-fixed2d__return {
  position: absolute;
  z-index: 18;
  right: 22px;
  bottom: 90px;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border: 1px solid var(--rhine-line);
  background: var(--rhine-paper);
  color: var(--rhine-ink);
  box-shadow: 0 8px 24px rgba(var(--rhine-ink-rgb), .14);
  font-family: var(--rhine-font);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .12em;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
  kbd {
    font-family: inherit;
    font-size: 8px;
    border: 1px solid var(--rhine-line);
    padding: 1px 4px;
    color: var(--rhine-muted);
  }
  &:hover { background: var(--rhine-ink); color: var(--rhine-paper); border-color: var(--rhine-ink); kbd { color: var(--rhine-paper); border-color: rgba(var(--rhine-paper-rgb), .5); } }
}

@media (max-width: 1080px) {
  .rhine-drawer__nav { display: none; }
}
@media (max-width: 1040px) {
  .rhine-drawer__chrome { padding: 0 112px 0 16px; gap: 8px; }
  .rhine-drawer__title .rhine-drawer__lab,
  .rhine-drawer__title i,
  .rhine-drawer__title em { display: none; }
  .rhine-drawer__title strong { font-size: 11.5px; letter-spacing: .07em; }
  .rhine-drawer__action { padding: 0 7px; height: 26px; font-size: 8px; letter-spacing: .04em; kbd { display: none; } }
  .rhine-drawer__actions { gap: 4px; }
}
</style>
