<template>
  <span :class="$style.clock" role="timer" :aria-label="timeText">{{ timeText }}</span>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from '@common/utils/vueTools'

const pad2 = (n: number) => String(n).padStart(2, '0')
const formatNow = () => {
  const date = new Date()
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

const timeText = ref(formatNow())
let timer = 0

const tick = () => {
  timeText.value = formatNow()
}

const stopTimer = () => {
  if (timer) {
    window.clearInterval(timer)
    timer = 0
  }
}

const startTimer = () => {
  stopTimer()
  timer = window.setInterval(tick, 1000)
}

const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') {
    stopTimer()
  } else {
    tick()
    startTimer()
  }
}

onMounted(() => {
  tick()
  if (document.visibilityState !== 'hidden') startTimer()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  stopTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style lang="less" module>
.clock {
  display: inline-block;
  font-variant-numeric: tabular-nums;
  letter-spacing: .04em;
  line-height: 1.25;
  white-space: nowrap;
  padding: 0 2px;
  overflow: visible;
}
</style>
