<template>
  <div :class="$style.cluster" data-rhine-part="controls" role="group" aria-label="Rhine appearance">
    <RhineSwitch
      :model-value="rhineState.enabled"
      :aria-label="enabledLabel"
      :class="$style.switch"
      @update:model-value="onEnabled"
    >
      <span :class="$style.tagText">RHINE</span>
    </RhineSwitch>
    <button
      type="button"
      :class="[$style.modeBtn, { [$style.disabled]: !rhineState.enabled }]"
      :disabled="!rhineState.enabled"
      :aria-label="modeLabel"
      :title="modeLabel"
      @click="onToggleAppearance"
    >
      <span :class="$style.modeDot" />
      <span :class="$style.modeText">{{ rhineState.appearance === 'dark' ? 'DARK' : 'LIGHT' }}</span>
      <span :class="$style.modeGlyph">{{ rhineState.appearance === 'dark' ? '◐' : '◑' }}</span>
    </button>
    <span v-if="rhineState.enabled" :class="$style.stamp" aria-hidden="true">TERMINAL <b>/ LX-OS</b></span>
  </div>
</template>

<script setup>
import { computed } from '@common/utils/vueTools'
import RhineSwitch from './RhineSwitch.vue'
import { rhineState, toggleRhineEnabled, toggleRhineAppearance } from '../theme'

const enabledLabel = computed(() => (rhineState.enabled ? '关闭 Rhine 皮肤' : '启用 Rhine 皮肤'))
const modeLabel = computed(() => (rhineState.appearance === 'dark' ? '切换到亮色模式' : '切换到暗色模式'))

const onEnabled = (v) => { rhineState.enabled = v }
const onToggleAppearance = () => { toggleRhineAppearance() }
// keep tree-shaking aware of exported toggle
void toggleRhineEnabled
</script>

<style lang="less" module>
.cluster {
  -webkit-app-region: no-drag;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  height: 100%;
  padding: 0 12px 0 4px;
  user-select: none;
}
.switch {
  height: 100%;
}
.tagText {
  font-size: 10px;
  letter-spacing: 1.6px;
}
.modeBtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 7px;
  border: 1px solid var(--rhine-line, #aaa59a);
  border-radius: 0;
  background: transparent;
  color: var(--rhine-ink, inherit);
  font-family: inherit;
  font-size: 10px;
  letter-spacing: 1.2px;
  line-height: 1;
  cursor: pointer;
  outline: none;
  transition: border-color .2s ease, color .2s ease, background-color .2s ease;
  &:hover {
    border-color: var(--rhine-accent, #9b7247);
    color: var(--rhine-accent, #9b7247);
  }
  &:focus-visible { outline: 1px solid var(--rhine-accent, #9b7247); outline-offset: 2px; }
}
.disabled { opacity: .35; cursor: default; &:hover { border-color: var(--rhine-line, #aaa59a); color: inherit; } }
.modeDot {
  width: 5px;
  height: 5px;
  background: currentColor;
  opacity: .7;
}
.modeGlyph { font-size: 12px; line-height: 1; }
.modeText { font-variant-numeric: tabular-nums; }
.stamp {
  font-family: var(--rhine-font, inherit);
  font-size: 9px;
  line-height: 1;
  letter-spacing: 1.6px;
  color: var(--rhine-muted, inherit);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  user-select: none;
}
.stamp b { color: var(--rhine-accent, inherit); font-weight: 600; }

@media (max-width: 1100px), (max-height: 650px) {
  .stamp { display: none; }
}
@media (max-width: 900px), (max-height: 600px) {
  .cluster { gap: 6px; padding-right: 8px; }
  .modeText { display: none; }
  .tagText { font-size: 0; letter-spacing: 0; }
}
</style>
