<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="ariaLabel"
    :disabled="disabled"
    :class="[$style.switch, { [$style.on]: modelValue }]"
    @click.stop="$emit('update:modelValue', !modelValue)"
  >
    <span :class="$style.track">
      <span :class="$style.thumb" />
    </span>
    <span v-if="$slots.default || label" :class="$style.label"><slot>{{ label }}</slot></span>
  </button>
</template>

<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  label: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
})
defineEmits(['update:modelValue'])
</script>

<style lang="less" module>
.switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--rhine-muted, inherit);
  font: inherit;
  cursor: pointer;
  outline: none;
  -webkit-app-region: no-drag;
  &[disabled] { opacity: .35; cursor: default; }
}
.track {
  position: relative;
  display: block;
  width: var(--rhine-switch-w, 30px);
  height: var(--rhine-switch-h, 16px);
  border: 1px solid var(--rhine-line, #aaa59a);
  background: transparent;
  box-sizing: border-box;
  flex: none;
  transition: border-color var(--rhine-dur-fast, 150ms) ease, background-color var(--rhine-dur-fast, 150ms) ease;
}
.thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 10px;
  height: 10px;
  background: var(--rhine-line, #aaa59a);
  transition: transform var(--rhine-dur-fast, 150ms) ease, background-color var(--rhine-dur-fast, 150ms) ease;
}
.on {
  .track { border-color: var(--rhine-accent, #9b7247); }
  .thumb { transform: translateX(14px); background: var(--rhine-accent, #9b7247); }
  .label { color: var(--rhine-ink, inherit); }
}
.label {
  font-size: var(--rhine-fs-label, 11px);
  letter-spacing: var(--rhine-ls-label, 1.6px);
  text-transform: uppercase;
  white-space: nowrap;
}
.switch:focus-visible .track { outline: 1px solid var(--rhine-accent, #9b7247); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .track, .thumb { transition: none; }
}
</style>
