<template>
  <span ref="host" :class="$style.clock" role="timer" />
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from '@common/utils/vueTools'
import { createRollingNumber } from '@kitlangton/rolling-number'

const host = ref(null)
const controllers = []
let timer = 0
let initialized = false

const tick = (animated) => {
  const date = new Date()
  const values = [date.getHours(), date.getMinutes(), date.getSeconds()]
  host.value?.setAttribute('aria-label', values.map(n => String(n).padStart(2, '0')).join(':'))
  controllers.forEach((controller, index) => {
    controller.update({ value: values[index], animated: animated && initialized, direction: 'up' })
    if (!animated) controller.finish()
  })
  initialized = true
}

const stopTimer = () => {
  if (timer) {
    window.clearInterval(timer)
    timer = 0
  }
}

const startTimer = () => {
  stopTimer()
  timer = window.setInterval(() => { tick(true) }, 500)
}

const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') {
    stopTimer()
  } else {
    tick(false)
    startTimer()
  }
}

onMounted(() => {
  const el = host.value
  if (!el) return
  el.replaceChildren()
  for (let index = 0; index < 3; index++) {
    if (index) el.append(':')
    const part = document.createElement('span')
    part.setAttribute('aria-hidden', 'true')
    el.append(part)
    controllers.push(createRollingNumber(part, {
      value: 0,
      duration: 460,
      motionBlur: true,
      locales: 'en-GB',
      format: { minimumIntegerDigits: 2, useGrouping: false },
      animated: false,
    }))
  }
  tick(false)
  if (document.visibilityState !== 'hidden') startTimer()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  stopTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  controllers.forEach(controller => controller.destroy())
  controllers.length = 0
})
</script>

<style lang="less" module>
.clock {
  display: inline-block;
  font-variant-numeric: tabular-nums;
  letter-spacing: .04em;
}
</style>
