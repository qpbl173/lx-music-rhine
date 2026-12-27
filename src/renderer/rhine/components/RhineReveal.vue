<template>
  <component :is="tag" :class="$style.reveal" :aria-label="plain">
    <span
      v-for="(ln, i) in lines"
      :key="`${trigger}-${i}`"
      :class="$style.line"
      :style="lineStyle(i)"
      aria-hidden="true"
    >{{ ln || '\u00A0' }}</span>
  </component>
</template>

<script setup>
import { computed } from '@common/utils/vueTools'
import { revealLineTimings } from '../motion/reveal'

const props = defineProps({
  text: { type: [String, Array], default: '' },
  /** change trigger (e.g. song id) to replay the reveal */
  trigger: { type: [String, Number], default: 0 },
  tag: { type: String, default: 'span' },
  duration: { type: Number, default: 950 },
  lineDelay: { type: Number, default: 220 },
})

const lines = computed(() => Array.isArray(props.text) ? props.text : String(props.text ?? '').split('\n'))
const plain = computed(() => lines.value.join(' '))
const timings = computed(() => revealLineTimings(lines.value.length, props.duration, props.lineDelay))
const lineStyle = (i) => ({
  '--rr-delay': `${timings.value[i].delay}ms`,
  '--rr-sweep': `${timings.value[i].sweep}ms`,
})
</script>

<style lang="less" module>
.reveal {
  display: inline-block;
  max-width: 100%;
  vertical-align: bottom;
}
.line {
  position: relative;
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.line::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--rhine-paper, #11181b);
  pointer-events: none;
  transform: translateX(0);
  /* Hidden unless the Rhine skin is active: prevents a stray cover block in原版 mode */
  display: none;
}
:global(html[data-rhine]) .line::after {
  display: block;
  animation: rhineRevealSweep var(--rr-sweep, 700ms) cubic-bezier(.22, .61, .36, 1) var(--rr-delay, 0ms) forwards;
}
@keyframes rhineRevealSweep {
  0% { transform: translateX(0); }
  20% { transform: translateX(8%); }
  100% { transform: translateX(101%); }
}
@media (prefers-reduced-motion: reduce) {
  :global(html[data-rhine]) .line::after { display: none; }
}
</style>
