<template>
  <span :class="$style.number" :aria-label="text">
    <span
      v-for="(ch, i) in chars"
      :key="`${animKey}-${i}`"
      :class="$style.ch"
      :style="charStyle(i)"
      aria-hidden="true"
    >{{ ch === ' ' ? '\u00A0' : ch }}</span>
  </span>
</template>

<script setup>
import { computed, ref, watch } from '@common/utils/vueTools'
import { prefersReducedMotion } from '../motion/reducedMotion'

const props = defineProps({
  value: { type: [String, Number], default: '' },
  duration: { type: Number, default: 460 },
  blur: { type: Number, default: 0.35 },
})

const text = computed(() => (props.value == null ? '' : String(props.value)))
const chars = computed(() => Array.from(text.value))
const animKey = ref(0)

watch(text, () => {
  if (!prefersReducedMotion()) animKey.value++
})

const charStyle = (i) => ({
  '--rn-dur': `${props.duration}ms`,
  '--rn-delay': `${Math.min(i * 18, 180)}ms`,
  '--rn-blur': String(props.blur),
})
</script>

<style lang="less" module>
.number {
  display: inline-flex;
  align-items: baseline;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.ch {
  display: inline-block;
  font-variant-numeric: tabular-nums;
  will-change: transform, filter, opacity;
}

:global(html[data-rhine]) .ch {
  animation-name: rhineRollIn;
  animation-duration: var(--rn-dur, 460ms);
  animation-timing-function: cubic-bezier(.22, .61, .36, 1);
  animation-delay: var(--rn-delay, 0ms);
  animation-fill-mode: both;
}

@keyframes rhineRollIn {
  from {
    opacity: 0;
    transform: translateY(.38em);
    filter: blur(calc(var(--rn-blur, .35) * 5px));
  }
  to {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  :global(html[data-rhine]) .ch {
    animation: none;
  }
}
</style>
