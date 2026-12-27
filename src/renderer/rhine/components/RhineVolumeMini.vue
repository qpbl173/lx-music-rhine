<template>
  <div
    class="rhine-vol"
    :class="{ 'is-open': expanded, 'is-muted': isMute || displayPercent === 0 }"
    @mouseenter="expanded = true"
    @mouseleave="expanded = false"
    @wheel.prevent.stop="onWheel"
  >
    <div class="rhine-vol__drawer" :aria-hidden="String(!expanded)">
      <input
        type="range"
        class="rhine-vol__range"
        min="0"
        max="100"
        step="1"
        :value="displayPercent"
        aria-label="音量"
        @input="onInput"
      />
      <span class="rhine-vol__pct">{{ displayPercent }}%</span>
    </div>
    <button
      type="button"
      class="rhine-vol__btn"
      :title="isMute ? '取消静音（滚轮调节音量）' : `静音 · 音量 ${displayPercent}%（滚轮调节）`"
      :aria-label="isMute ? '取消静音' : '静音'"
      @click="toggleMute"
    >
      <svg v-if="isMute || displayPercent === 0" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </svg>
      <svg v-else-if="displayPercent < 50" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8">
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from '@common/utils/vueTools'
import { volume, isMute } from '@renderer/store/player/volume'
import { saveVolumeIsMute } from '@renderer/store/setting'

const expanded = ref(false)
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const displayPercent = computed(() => (isMute.value ? 0 : Math.round(clamp01(Number(volume.value) || 0) * 100)))

function applyVolume(next: number) {
  const clamped = Number(clamp01(next).toFixed(2))
  if (isMute.value && clamped > 0) saveVolumeIsMute(false)
  try {
    window.app_event.setVolume(clamped)
  } catch { /* player not ready */ }
}

function toggleMute() {
  saveVolumeIsMute(!isMute.value)
}

function onInput(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  applyVolume(value / 100)
}

function onWheel(event: Event) {
  const we = event as WheelEvent
  const step = we.deltaY < 0 ? 0.05 : -0.05
  const base = isMute.value ? 0 : clamp01(Number(volume.value) || 0)
  applyVolume(base + step)
}
</script>

<style lang="less">
.rhine-vol {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0;
  color: inherit;
  pointer-events: auto;
}
.rhine-vol__drawer {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 0;
  opacity: 0;
  overflow: hidden;
  padding-right: 0;
  pointer-events: none;
  transition: width 180ms cubic-bezier(.22, 1, .36, 1), opacity 150ms ease, padding-right 180ms ease;
}
.rhine-vol.is-open .rhine-vol__drawer,
.rhine-vol:focus-within .rhine-vol__drawer {
  width: 108px;
  opacity: 1;
  padding-right: 6px;
  pointer-events: auto;
}
.rhine-vol__range {
  -webkit-appearance: none;
  appearance: none;
  width: 72px;
  height: 14px;
  background: transparent;
  cursor: pointer;
  margin: 0;
  flex: none;
  &::-webkit-slider-runnable-track {
    width: 100%;
    height: 1px;
    background: rgba(var(--rhine-ink-rgb), .35);
  }
  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 7px;
    height: 7px;
    margin-top: -3px;
    background: var(--rhine-ink);
    border: 1px solid var(--rhine-paper);
    border-radius: 0;
    transition: background-color 140ms ease;
  }
  &:hover::-webkit-slider-thumb {
    background: var(--rhine-accent);
  }
}
.rhine-vol__pct {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: .04em;
  font-variant-numeric: tabular-nums;
  color: var(--rhine-muted);
  white-space: nowrap;
  min-width: 26px;
  text-align: right;
}
.rhine-vol__btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  width: 22px;
  height: 22px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: color 150ms ease;
  &:hover { color: var(--rhine-accent); }
}
.rhine-vol.is-muted .rhine-vol__btn {
  color: var(--rhine-muted);
}
</style>
