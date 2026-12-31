<template>
  <dt id="rhine">RHINE 终端</dt>
  <dd class="rhine-setting">
    <p class="rhine-setting__lead">
      所有莱茵专属偏好仅保存于本地 <code>rhine.*</code> 键名，不改动 LX 原版配置与音频核心；关闭皮肤总开关即可 100% 还原原版界面。
    </p>

    <section class="rhine-setting__group">
      <h3>01 / 外观与形态</h3>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>Rhine 皮肤总开关</b>
          <span>关闭后移除所有莱茵覆盖层并释放 WebGL，完整回到原版 LX Music。</span>
        </div>
        <button
          type="button"
          class="rhine-setting__toggle"
          :class="{ 'is-on': rhineState.enabled }"
          @click="toggleEnabled"
        >{{ rhineState.enabled ? '已开启 ON' : '已关闭 OFF' }}</button>
      </div>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>外观色调</b>
          <span>暖灰纸面亮色（默认）或烟灰观测台暗色，实时过渡。</span>
        </div>
        <div class="rhine-setting__seg">
          <button type="button" :class="{ 'is-active': rhineState.appearance === 'light' }" @click="setAppearance('light')">亮色 LIGHT</button>
          <button type="button" :class="{ 'is-active': rhineState.appearance === 'dark' }" @click="setAppearance('dark')">暗色 DARK</button>
        </div>
      </div>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>固定 2D 曲库模式</b>
          <span>常驻完整 2D 歌单与搜索界面；3D 舞台保持挂载但暂停渲染，返回瞬间恢复。</span>
        </div>
        <button
          type="button"
          class="rhine-setting__toggle"
          :class="{ 'is-on': rhineState.fixed2d }"
          :disabled="stageUI.stageTransitioning"
          :title="stageUI.stageTransitioning ? '3D 舞台切换中…' : ''"
          @click="toggleFixed2d"
        >{{ stageUI.stageTransitioning ? '3D 舞台切换中…' : (rhineState.fixed2d ? '已开启 ON' : '关闭 OFF') }}</button>
      </div>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>纯 2D 超级性能模式</b>
          <span>彻底销毁 WebGL 上下文，适用于核显或省电场景。</span>
        </div>
        <button
          type="button"
          class="rhine-setting__toggle"
          :class="{ 'is-on': rhineState.perf2d }"
          :disabled="stageUI.stageTransitioning"
          :title="stageUI.stageTransitioning ? '3D 舞台切换中…' : ''"
          @click="togglePerf2d"
        >{{ stageUI.stageTransitioning ? '3D 舞台切换中…' : (rhineState.perf2d ? '已开启 ON' : '关闭 OFF') }}</button>
      </div>
    </section>

    <section class="rhine-setting__group">
      <h3>02 / 3D 渲染画质预设（热切换，无需重启）</h3>
      <div class="rhine-setting__presets" role="radiogroup" aria-label="3D 渲染画质预设">
        <button
          v-for="preset in QUALITY_OPTIONS"
          :key="preset.id"
          type="button"
          class="rhine-setting__preset"
          :class="{ 'is-active': rhineState.quality === preset.id }"
          :aria-checked="String(rhineState.quality === preset.id)"
          role="radio"
          @click="selectQuality(preset.id)"
        >
          <b>{{ preset.label }}</b>
          <em>{{ preset.en }}</em>
          <span>{{ preset.desc }}</span>
        </button>
      </div>
    </section>

    <section class="rhine-setting__group">
      <h3>03 / 莱茵交互音效（纯 Web Audio 合成，零 BGM）</h3>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>启用玻璃交互音效</b>
          <span>独立 AudioContext + GainNode，默认关闭，绝不接入歌曲播放音频流。</span>
        </div>
        <button
          type="button"
          class="rhine-setting__toggle"
          :class="{ 'is-on': rhineState.sfxEnabled }"
          @click="toggleSfx"
        >{{ rhineState.sfxEnabled ? '已开启 ON' : '已关闭 OFF' }}</button>
      </div>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>交互音效音量</b>
          <span>独立控制玻璃轻碰 / 切列 / 确认提示音音量（当前 {{ sfxPercent }}%）。</span>
        </div>
        <div class="rhine-setting__vol">
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            :value="sfxPercent"
            aria-label="交互音效音量"
            @input="onSfxVolumeInput"
          />
          <button type="button" class="rhine-setting__btn" @click="previewSfx">试听玻璃提示音</button>
        </div>
      </div>
    </section>

    <section class="rhine-setting__group">
      <h3>04 / 启动与开场动画</h3>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>启动时播放精简 HUD 启动条（≤1.5s）</b>
          <span>零阻塞极速扫描条，随时点击或按 Esc 跳过。</span>
        </div>
        <button
          type="button"
          class="rhine-setting__toggle"
          :class="{ 'is-on': rhineState.bootStrip }"
          @click="toggleBootStrip"
        >{{ rhineState.bootStrip ? '已开启 ON' : '关闭 OFF' }}</button>
      </div>
      <div class="rhine-setting__row">
        <div class="rhine-setting__label">
          <b>完整开场动画</b>
          <span>手动重播莱茵双环白底开场（约 8.5s，右上角可随时 SKIP）。</span>
        </div>
        <button type="button" class="rhine-setting__btn rhine-setting__btn--primary" @click="replayFullBoot">
          重播完整莱茵白底开场 ↗
        </button>
      </div>
    </section>
  </dd>
</template>

<script setup lang="ts">
import { computed } from '@common/utils/vueTools'
import {
  rhineState,
  setRhineAppearance,
  setRhineFixed2d,
  setRhinePerf2d,
  setRhineQuality,
  setRhineSfxVolume,
  setRhineBootStrip,
  toggleRhineEnabled,
  type RhineAppearance,
  type RhineQuality,
} from '../theme'
import { closeArchiveDrawer, drawerOpen, stageUI, triggerFullBootReplay } from '../stageState'
import { getUnifiedStageHandle } from '../stageBridge'
import { playRhineSfx } from '../audio/sfx'

const QUALITY_OPTIONS: Array<{ id: RhineQuality, label: string, en: string, desc: string }> = [
  { id: 'performance', label: '性能', en: 'PERFORMANCE', desc: 'DPR≤1.0 · 无 SSAO/景深/透射 · 阴影 1024' },
  { id: 'balanced', label: '均衡', en: 'BALANCED', desc: 'DPR≤1.5 · SSAO 16 + 景深 · 透射 0.75 · 阴影 2048' },
  { id: 'high', label: '高清（默认）', en: 'HIGH', desc: 'DPR≤2.0 · 4×MSAA · SSAO 32 · 全分透射 · 阴影 2048' },
  { id: 'ultra', label: '极高', en: 'ULTRA', desc: 'DPR≤2.0 · 4×MSAA · SSAO 64 · 全分透射 · 阴影 4096' },
]

const sfxPercent = computed(() => Math.round(rhineState.sfxVolume * 100))

const toggleEnabled = () => {
  toggleRhineEnabled()
}
const setAppearance = (value: RhineAppearance) => {
  setRhineAppearance(value)
  playRhineSfx('tick')
}
const toggleFixed2d = () => {
  if (stageUI.stageTransitioning) return
  const turningOn = !rhineState.fixed2d
  setRhineFixed2d(turningOn)
  if (turningOn && drawerOpen.value) closeArchiveDrawer()
  playRhineSfx('tick')
}
const togglePerf2d = () => {
  if (stageUI.stageTransitioning) return
  const turningOn = !rhineState.perf2d
  setRhinePerf2d(turningOn)
  if (turningOn && drawerOpen.value) closeArchiveDrawer()
  playRhineSfx('tick')
}
const selectQuality = (preset: RhineQuality) => {
  setRhineQuality(preset)
  getUnifiedStageHandle()?.setQuality(preset)
  playRhineSfx('confirm')
}
const toggleSfx = () => {
  rhineState.sfxEnabled = !rhineState.sfxEnabled
  if (rhineState.sfxEnabled) playRhineSfx('confirm', true)
}
const onSfxVolumeInput = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  setRhineSfxVolume(value / 100)
}
const previewSfx = () => {
  playRhineSfx('confirm', true)
}
const toggleBootStrip = () => {
  setRhineBootStrip(!rhineState.bootStrip)
  playRhineSfx('tick')
}
const replayFullBoot = () => {
  if (!rhineState.enabled) rhineState.enabled = true
  closeArchiveDrawer(() => {
    triggerFullBootReplay()
  })
}
</script>

<style lang="less">
.rhine-setting {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 6px 4px 24px;
  font-size: 13px;
  line-height: 1.45;
  color: inherit;
}
.rhine-setting__lead {
  margin: 0;
  padding: 10px 12px;
  border-left: 2px solid var(--rhine-accent, #9b7247);
  background: rgba(127, 127, 127, .08);
  font-size: 12px;
  opacity: .88;
  code {
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 11.5px;
    padding: 0 4px;
    background: rgba(127, 127, 127, .14);
  }
}
.rhine-setting__group {
  border-top: 1px solid rgba(127, 127, 127, .28);
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  h3 {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .14em;
    opacity: .72;
  }
}
.rhine-setting__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.rhine-setting__label {
  min-width: 220px;
  flex: 1 1 260px;
  b { display: block; font-size: 13px; font-weight: 600; }
  span { display: block; margin-top: 2px; font-size: 11.5px; opacity: .68; }
}
.rhine-setting__toggle,
.rhine-setting__btn {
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
  &:hover { border-color: currentColor; }
}
.rhine-setting__toggle.is-on,
.rhine-setting__btn--primary {
  background: var(--rhine-ink, #080a08);
  color: var(--rhine-paper, #eae5e1);
  border-color: var(--rhine-ink, #080a08);
  &:hover {
    background: var(--rhine-accent, #9b7247);
    border-color: var(--rhine-accent, #9b7247);
    color: #fff;
  }
}
.rhine-setting__seg {
  display: inline-flex;
  border: 1px solid rgba(127, 127, 127, .42);
  button {
    appearance: none;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: inherit;
    padding: 6px 12px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: .06em;
    cursor: pointer;
    &.is-active {
      background: var(--rhine-ink, #080a08);
      color: var(--rhine-paper, #eae5e1);
    }
  }
}
.rhine-setting__presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 8px;
}
.rhine-setting__preset {
  appearance: none;
  text-align: left;
  border: 1px solid rgba(127, 127, 127, .36);
  border-radius: 0;
  background: transparent;
  color: inherit;
  padding: 10px 12px;
  font-family: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
  b { font-size: 13px; font-weight: 700; }
  em { font-style: normal; font-size: 9px; letter-spacing: .14em; opacity: .65; }
  span { margin-top: 2px; font-size: 10.5px; opacity: .72; line-height: 1.35; }
  &:hover { border-color: var(--rhine-accent, #9b7247); }
  &.is-active {
    background: var(--rhine-ink, #080a08);
    color: var(--rhine-paper, #eae5e1);
    border-color: var(--rhine-ink, #080a08);
    em, span { opacity: .82; }
  }
}
.rhine-setting__vol {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  input[type='range'] {
    width: 110px;
    accent-color: var(--rhine-accent, #9b7247);
    cursor: pointer;
  }
}
.rhine-setting {
  button:disabled {
    opacity: .42;
    cursor: not-allowed;
    &:hover { border-color: rgba(127, 127, 127, .42); }
  }
}
</style>
