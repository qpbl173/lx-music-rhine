<template>
  <span ref="host" :class="$style.host" :aria-label="ariaLabel" />
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch, computed } from '@common/utils/vueTools'
import { createRollingNumber } from '@kitlangton/rolling-number'
import '@kitlangton/rolling-number/styles.css'

const props = defineProps({
  value: { type: Number, default: 0 },
  digits: { type: Number, default: 2 },
  duration: { type: Number, default: 460 },
  animated: { type: Boolean, default: true },
})

const host = ref(null)
let controller = null

const ariaLabel = computed(() => String(Math.max(0, Math.round(props.value))).padStart(props.digits, '0'))

onMounted(() => {
  if (!host.value) return
  controller = createRollingNumber(host.value, {
    value: props.value,
    duration: props.duration,
    motionBlur: true,
    animated: false,
    locales: 'en-US',
    format: { minimumIntegerDigits: props.digits, useGrouping: false },
  })
  controller.finish()
})

watch(() => props.value, (value) => {
  if (!controller) return
  controller.update({ value, direction: 'up', animated: props.animated })
  if (!props.animated) controller.finish()
})

onBeforeUnmount(() => {
  controller?.destroy()
  controller = null
})
</script>

<style lang="less" module>
.host {
  display: inline-block;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  vertical-align: baseline;
}
</style>
