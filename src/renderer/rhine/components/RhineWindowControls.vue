<template>
  <div v-if="!isFullscreen" class="rhine-win-controls" role="group" aria-label="窗口控制">
    <button type="button" class="rhine-win-controls__btn" aria-label="最小化" title="最小化" @click="minimize">—</button>
    <button type="button" class="rhine-win-controls__btn" aria-label="最大化或还原" title="最大化 / 还原" @click="toggleMaximize">□</button>
    <button type="button" class="rhine-win-controls__btn rhine-win-controls__btn--close" aria-label="关闭程序" title="关闭程序" @click="closeApp">✕</button>
  </div>
</template>

<script setup lang="ts">
import { isFullscreen } from '@renderer/store'
import { closeWindow, maxWindow, minWindow } from '@renderer/utils/ipc'

const minimize = () => { minWindow() }
const toggleMaximize = () => { maxWindow() }
const closeApp = () => { closeWindow() }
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
.rhine-win-controls__btn--close:hover {
  background: var(--rhine-close-bg, #c6453d);
  color: var(--rhine-close-fg, #ffffff);
}
</style>
