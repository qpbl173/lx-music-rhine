<template>
  <span :class="[$style.tag, $style[tone]]"><slot /></span>
</template>

<script setup>
defineProps({
  // line | accent | solid | muted
  tone: { type: String, default: 'line' },
})
</script>

<style lang="less" module>
.tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 5px;
  border: 1px solid var(--rhine-line, currentColor);
  border-radius: 0;
  font-size: var(--rhine-fs-tiny, 10px);
  line-height: 1;
  letter-spacing: .08em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--rhine-muted, inherit);
  box-sizing: border-box;
  flex: none;
}
.accent { color: var(--rhine-accent, inherit); border-color: var(--rhine-accent, currentColor); }
.solid { background: var(--rhine-ink, currentColor); color: var(--rhine-paper, #fff); border-color: var(--rhine-ink, currentColor); }
.muted { border-color: var(--rhine-line-soft, currentColor); }
</style>
