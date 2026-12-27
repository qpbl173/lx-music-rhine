<template>
  <div class="rhine-win-controls" role="group" aria-label="窗口控制">
    <button
      v-if="isFullscreen"
      type="button"
      class="rhine-win-controls__btn rhine-win-controls__btn--exitfs"
      aria-label="退出全屏"
      title="退出全屏"
      @click="exitFullscreen"
    >
      <span>⤢</span><em>退出全屏</em>
    </button>
    <template v-else>
      <button type="button" class="rhine-win-controls__btn" aria-label="最小化" title="最小化" @click="minimize">—</button>
      <button
        type="button"
        class="rhine-win-controls__btn"
        :aria-label="isMaximized ? '还原' : '最大化'"
        :title="isMaximized ? '还原' : '最大化'"
        @click="toggleMaximize"
      >{{ isMaximized ? '❐' : '□' }}</button>
      <button type="button" class="rhine-win-controls__btn rhine-win-controls__btn--close" aria-label="关闭程序" title="关闭程序" @click="closeApp">✕</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from '@common/utils/vueTools'
import { isFullscreen } from '@renderer/store'
import { closeWindow, maxWindow, minWindow, setFullScreen } from '@renderer/utils/ipc'

const isMaximized = ref(false)

function updateMaximized() {
  const max = window.outerWidth >= window.screen.availWidth - 2 && window.outerHeight >= window.screen.availHeight - 2
  isMaximized.value = max
  if (max && !isFullscreen.value) document.documentElement.setAttribute('data-rhine-maximized', '1')
  else document.documentElement.removeAttribute('data-rhine-maximized')
}

const minimize = () => { minWindow() }
const toggleMaximize = () => {
  maxWindow()
  window.setTimeout(updateMaximized, 80)
}
const exitFullscreen = () => {
  void setFullScreen(false).then((fullscreen) => {
    isFullscreen.value = fullscreen
    updateMaximized()
  })
}
const closeApp = () => { closeWindow() }

onMounted(() => {
  updateMaximized()
  window.addEventListener('resize', updateMaximized)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateMaximized)
  document.documentElement.removeAttribute('data-rhine-maximized')
})
</script>

<style lang="less">
/* Single global window control group pinned to the top-right corner across
   3D overview, ARCHIVE INDEX drawer, play detail, and fixed/pure 2D modes. */
.rhine-win-controls {
  position: fixed;
  top: 10px;
  right: 12px;
  z-index: 95;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 2px;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  user-select: none;
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  * { box-sizing: border-box; }
}
.rhine-win-controls__btn {
  appearance: none;
  width: 28px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  transition: background-color 150ms ease, color 150ms ease;
  &:hover {
    background: var(--rhine-accent-soft);
  }
}
.rhine-win-controls__btn--exitfs {
  width: auto;
  padding: 0 8px;
  gap: 5px;
  border: 1px solid rgba(var(--rhine-ink-rgb), .24);
  background: rgba(var(--rhine-paper-rgb), .82);
  font-size: 10.5px;
  letter-spacing: .06em;
  em { font-style: normal; }
  &:hover {
    background: var(--rhine-ink);
    color: var(--rhine-paper);
    border-color: var(--rhine-ink);
  }
}
.rhine-win-controls__btn--close:hover {
  background: var(--rhine-close-bg, #c6453d);
  color: var(--rhine-close-fg, #ffffff);
}
</style>
