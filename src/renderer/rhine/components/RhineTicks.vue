<template>
  <div
    :class="[$style.ticks, { [$style.vertical]: vertical }]"
    role="tablist"
    :aria-label="ariaLabel"
  >
    <button
      v-for="(i) in count"
      :key="i - 1"
      type="button"
      role="tab"
      :class="[$style.cell, { [$style.active]: modelValue === i - 1 }]"
      :aria-selected="modelValue === i - 1"
      :aria-label="labels && labels[i - 1] ? labels[i - 1] : `${i}`"
      :title="labels && labels[i - 1] ? labels[i - 1] : ''"
      :disabled="!clickable"
      @click="$emit('update:modelValue', i - 1)"
    >
      <span :class="$style.mark" />
    </button>
  </div>
</template>

<script setup>
defineProps({
  count: { type: Number, default: 5 },
  modelValue: { type: Number, default: 0 },
  labels: { type: Array, default: () => [] },
  vertical: { type: Boolean, default: false },
  clickable: { type: Boolean, default: true },
  ariaLabel: { type: String, default: '' },
})
defineEmits(['update:modelValue'])
</script>

<style lang="less" module>
.ticks {
  display: inline-flex;
  align-items: center;
  gap: var(--rhine-tick-gap, 12px);
  flex: none;
}
.vertical {
  flex-flow: column nowrap;
}
.cell {
  position: relative;
  width: var(--rhine-tick-cell-w, 14px);
  height: var(--rhine-tick-cell-h, 40px);
  padding: 0;
  border: 0;
  background: none;
  outline: none;
  cursor: pointer;
  -webkit-app-region: no-drag;
}
.mark {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--rhine-tick-w, 2px);
  height: var(--rhine-tick-h, 12px);
  margin-left: calc(var(--rhine-tick-w, 2px) / -2);
  transform: translateY(-50%);
  background: var(--rhine-line, #aaa59a);
  transition: height .4s, background-color .4s;
}
.cell:hover .mark {
  height: var(--rhine-tick-h-hover, 24px);
  background: var(--rhine-accent, #9b7247);
}
.active .mark {
  height: var(--rhine-tick-h-active, 33px);
  background: var(--rhine-ink, currentColor);
}
.cell:focus-visible .mark {
  background: var(--rhine-accent, #9b7247);
}
.vertical .mark {
  left: 50%;
  top: 50%;
}

@media (prefers-reduced-motion: reduce) {
  .mark { transition: none; }
}
</style>
