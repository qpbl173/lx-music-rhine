<template>
  <component :is="as" :class="[$style.frame, $style[tone]]">
    <span :class="[$style.corner, $style.tl]" aria-hidden="true" />
    <span :class="[$style.corner, $style.tr]" aria-hidden="true" />
    <span :class="[$style.corner, $style.bl]" aria-hidden="true" />
    <span :class="[$style.corner, $style.br]" aria-hidden="true" />
    <span v-if="label || code" :class="$style.head" aria-hidden="true">
      <i :class="$style.dot" />
      <span v-if="label" :class="$style.label">{{ label }}</span>
      <span v-if="code" :class="$style.code">{{ code }}</span>
    </span>
    <slot />
  </component>
</template>

<script setup>
defineProps({
  as: { type: String, default: 'div' },
  tone: { type: String, default: 'line' }, // line | accent | muted
  label: { type: String, default: '' },
  code: { type: String, default: '' },
})
</script>

<style lang="less" module>
.frame {
  position: relative;
  border: 1px solid var(--rhine-line, #aaa59a);
  border-radius: var(--rhine-radius, 0);
  background: var(--rhine-panel, transparent);
  color: var(--rhine-ink, inherit);
  box-sizing: border-box;
}
.accent { border-color: var(--rhine-accent, #9b7247); }
.muted { border-color: var(--rhine-line-soft, rgba(128, 128, 128, .4)); }

.corner {
  position: absolute;
  width: var(--rhine-corner, 14px);
  height: var(--rhine-corner, 14px);
  border: 0 solid transparent;
  pointer-events: none;
}
.tl { left: -1px; top: -1px; border-left-width: 1px; border-top-width: 1px; border-color: var(--rhine-accent, #9b7247); }
.tr { right: -1px; top: -1px; border-right-width: 1px; border-top-width: 1px; border-color: var(--rhine-accent, #9b7247); }
.bl { left: -1px; bottom: -1px; border-left-width: 1px; border-bottom-width: 1px; border-color: var(--rhine-accent, #9b7247); }
.br { right: -1px; bottom: -1px; border-right-width: 1px; border-bottom-width: 1px; border-color: var(--rhine-accent, #9b7247); }

.head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--rhine-line-soft, rgba(128, 128, 128, .4));
  font-size: var(--rhine-fs-label, 11px);
  line-height: var(--rhine-lh-label, 1.4);
  letter-spacing: var(--rhine-ls-label, 1.6px);
  text-transform: uppercase;
  color: var(--rhine-muted, inherit);
  pointer-events: none;
}
.dot {
  width: 5px;
  height: 5px;
  background: var(--rhine-accent, #9b7247);
  flex: none;
}
.label { color: var(--rhine-ink, inherit); }
.code { margin-left: auto; font-variant-numeric: tabular-nums; }

@media (max-width: 960px), (max-height: 620px) {
  .frame {
    &[data-secondary] { display: none; }
  }
}
</style>
