<template>
  <span ref="host" :class="$style.host" :aria-label="ariaLabel" />
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch, computed, nextTick } from '@common/utils/vueTools'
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
let mounted = false
let rebuildTimer = 0
let resizeObserver = null
let parentSignature = ''
let fontListenerBound = false

const ariaLabel = computed(() => String(Math.max(0, Math.round(props.value))).padStart(props.digits, '0'))

/**
 * rolling-number measures the slot width using the *current* computed font.
 * MiSans loads asynchronously and window resizes change the clamp() font size,
 * so the controller must be rebuilt after fonts / sizes settle — otherwise the
 * mask clips the wider glyph (the Phase 3A `NO.005` truncation bug).
 */
function rebuild() {
  if (!mounted || !host.value) return
  const previous = controller
  controller = null
  try { previous?.destroy() } catch { /* ignore stale controller */ }
  controller = createRollingNumber(host.value, {
    value: props.value,
    duration: props.duration,
    motionBlur: false,
    animated: false,
    locales: 'en-US',
    format: { minimumIntegerDigits: props.digits, useGrouping: false },
  })
  controller.finish()
  parentSignature = readParentSignature()
}

function scheduleRebuild() {
  if (!mounted) return
  window.clearTimeout(rebuildTimer)
  rebuildTimer = window.setTimeout(() => {
    rebuildTimer = 0
    void nextTick(rebuild)
  }, 40)
}

function readParentSignature() {
  const parent = host.value?.parentElement
  if (!parent) return ''
  const style = window.getComputedStyle(parent)
  return `${style.fontSize}|${style.fontFamily}|${style.fontWeight}`
}

function onFontsChanged() {
  scheduleRebuild()
}

onMounted(() => {
  if (!host.value) return
  mounted = true
  rebuild()
  parentSignature = readParentSignature()

  if (document.fonts) {
    if (!fontListenerBound) {
      document.fonts.addEventListener?.('loadingdone', onFontsChanged)
      fontListenerBound = true
    }
    void document.fonts.ready?.then(() => {
      if (mounted) scheduleRebuild()
    })
  }
  if (typeof ResizeObserver !== 'undefined' && host.value.parentElement) {
    resizeObserver = new ResizeObserver(() => {
      if (readParentSignature() !== parentSignature) scheduleRebuild()
    })
    resizeObserver.observe(host.value.parentElement)
  }
  window.addEventListener('resize', scheduleRebuild)
})

watch(() => props.value, (value) => {
  if (!controller) {
    if (mounted) rebuild()
    return
  }
  controller.update({ value, direction: 'up', animated: props.animated })
  if (!props.animated) controller.finish()
})

watch(() => props.digits, () => { scheduleRebuild() })
watch(() => props.duration, () => { scheduleRebuild() })

onBeforeUnmount(() => {
  mounted = false
  window.clearTimeout(rebuildTimer)
  if (fontListenerBound) {
    document.fonts?.removeEventListener?.('loadingdone', onFontsChanged)
    fontListenerBound = false
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', scheduleRebuild)
  try { controller?.destroy() } catch { /* ignore */ }
  controller = null
})
</script>

<style lang="less" module>
.host {
  display: inline-block;
  line-height: 1.15;
  letter-spacing: 0;
  font-variant-numeric: tabular-nums;
  vertical-align: baseline;
  white-space: nowrap;
  overflow: visible;
  padding-right: 0.1em;
  padding-bottom: 0.08em;

  :global(.rn-root) {
    font-family: inherit;
    font-weight: inherit;
    line-height: inherit;
    letter-spacing: 0;
    white-space: pre;
    overflow: visible;
  }
  :global(.rn-visual) {
    overflow: visible;
  }
  :global(.rn-slot) {
    box-sizing: content-box !important;
    padding-inline: 0.16em;
    margin-inline-start: -0.16em;
    margin-inline-end: 0;
    padding-block: 0.18em;
    margin-block: -0.18em;
    --rn-edge-fade: 0px;
    overflow-x: visible;
    overflow-y: clip;
    -webkit-mask-image: none !important;
    mask-image: none !important;
  }
  :global(.rn-slot:not([data-rn-wheel])) {
    overflow: visible;
    -webkit-mask-image: none !important;
    mask-image: none !important;
  }
}
</style>
