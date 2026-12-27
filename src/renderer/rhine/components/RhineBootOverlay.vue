<template>
  <transition name="rhine-boot-fade">
    <div
      v-if="visible"
      class="rhine-boot"
      :class="[`is-${activeMode}`, { 'is-dark': rhineState.appearance === 'dark' }]"
      :data-boot-mode="activeMode"
      role="status"
      aria-live="polite"
      @click="skip"
    >
      <!-- Mode 1: Compact <=1.5s HUD boot strip -->
      <template v-if="activeMode === 'strip'">
        <div class="rhine-boot-strip__bar">
          <div class="rhine-boot-strip__fill" :style="{ transform: `scaleX(${progress})` }" />
        </div>
        <div class="rhine-boot-strip__center">
          <b>RHINE LAB // ANALYSIS OS</b>
          <span>{{ stripMessage }}</span>
        </div>
        <span class="rhine-boot-strip__skip">CLICK / ESC TO SKIP</span>
      </template>

      <!-- Mode 2: Full white-paper RhineLabUI opening replay -->
      <template v-else-if="activeMode === 'full'">
        <button type="button" class="rhine-boot-full__skip" @click.stop="skip">SKIP [ESC]</button>
        <div class="rhine-boot-full__stage">
          <div v-if="fullPhase === 'type'" class="rhine-boot-full__type">
            <p class="line">{{ typedText }}<i class="cursor" /></p>
          </div>
          <div v-else-if="fullPhase === 'logo'" class="rhine-boot-full__logo">
            <svg viewBox="0 0 310 145" class="rhine-boot-full__svg" aria-label="Rhine Lab">
              <path
                class="rhine-boot-full__contour"
                d="M295 73C295 41 273 15 240 15C221 15 207 23 192 38C186 43 181 47 176 52C127 96 103 128 70 128C38 128 15 101 15 70C15 39 37 15 70 15C103 15 127 48 156 75C182 99 208 128 240 128C273 128 295 105 295 73Z"
              />
              <path class="rhine-boot-full__cross" d="M44 70h50M69 45v50M219 70h44" />
            </svg>
            <div class="rhine-boot-full__wordmark">RHINE · LAB</div>
          </div>
          <div v-else-if="fullPhase === 'auth'" class="rhine-boot-full__auth">
            <div class="rhine-boot-full__ring outer" />
            <div class="rhine-boot-full__ring inner" />
            <div class="rhine-boot-full__auth-copy">
              <span v-if="authStep >= 1">ID CONFIRMED</span>
              <span v-if="authStep >= 2">REQUEST RECEIVED</span>
              <b v-if="authStep >= 3">START PROCESSING...</b>
            </div>
          </div>
          <div v-else class="rhine-boot-full__welcome">
            <b>RHINE LAB</b>
            <span>INTERNAL DATABASE / AUDIO ARCHIVE READY</span>
          </div>
        </div>
        <div class="rhine-boot-full__progress">
          <div :style="{ transform: `scaleX(${progress})` }" />
        </div>
      </template>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from '@common/utils/vueTools'
import { rhineState } from '../theme'
import { stageUI, triggerBootStrip, clearBootOverlay } from '../stageState'
import { getUnifiedStageHandle } from '../stageBridge'
import { playRhineSfx } from '../audio/sfx'

const STRIP_DURATION_MS = 1280
const FULL_DURATION_MS = 8600
const TYPE_LINE = 'SYNTHESIZE INFORMATION // CONNECTING INTERNAL DATABASE...'

const visible = ref(false)
const activeMode = ref<'strip' | 'full'>('strip')
const progress = ref(0)
const stripMessage = ref('INITIALIZING ARCHIVE TERMINAL...')
const fullPhase = ref<'type' | 'logo' | 'auth' | 'welcome'>('type')
const typedText = ref('')
const authStep = ref(0)

let raf = 0
let startTime = 0
let lastCueStage = 0

const prefersReduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function stopLoop() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

function finish() {
  stopLoop()
  visible.value = false
  clearBootOverlay()
  getUnifiedStageHandle()?.setPaused(false)
}

function skip() {
  if (!visible.value) return
  finish()
}

function startStrip() {
  stopLoop()
  activeMode.value = 'strip'
  progress.value = 0
  stripMessage.value = 'INITIALIZING ARCHIVE TERMINAL...'
  visible.value = true
  startTime = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - startTime) / STRIP_DURATION_MS)
    progress.value = t
    if (t > 0.45 && t <= 0.8) stripMessage.value = 'AUDIO ARCHIVE READY'
    else if (t > 0.8) stripMessage.value = 'AUDIO ARCHIVE READY · SESSION AUTHORIZED'
    if (t >= 1) {
      finish()
      return
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}

function startFull() {
  stopLoop()
  activeMode.value = 'full'
  progress.value = 0
  fullPhase.value = 'type'
  typedText.value = ''
  authStep.value = 0
  lastCueStage = 0
  visible.value = true
  getUnifiedStageHandle()?.setPaused(true)
  startTime = performance.now()

  const tick = (now: number) => {
    const elapsed = now - startTime
    const t = Math.min(1, elapsed / FULL_DURATION_MS)
    progress.value = t

    if (elapsed < 2200) {
      fullPhase.value = 'type'
      const chars = Math.floor((elapsed / 1900) * TYPE_LINE.length)
      typedText.value = TYPE_LINE.slice(0, Math.min(TYPE_LINE.length, chars))
    } else if (elapsed < 4400) {
      if (lastCueStage < 1) { lastCueStage = 1; playRhineSfx('open') }
      fullPhase.value = 'logo'
    } else if (elapsed < 7000) {
      fullPhase.value = 'auth'
      if (elapsed >= 4600 && authStep.value < 1) { authStep.value = 1; playRhineSfx('tick') }
      if (elapsed >= 5300 && authStep.value < 2) { authStep.value = 2; playRhineSfx('tick') }
      if (elapsed >= 6000 && authStep.value < 3) { authStep.value = 3; playRhineSfx('confirm') }
    } else {
      if (lastCueStage < 2) { lastCueStage = 2; playRhineSfx('page-open') }
      fullPhase.value = 'welcome'
    }

    if (elapsed >= FULL_DURATION_MS - 350) {
      getUnifiedStageHandle()?.setPaused(false)
    }
    if (elapsed >= FULL_DURATION_MS) {
      finish()
      return
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}

function onKeydown(event: KeyboardEvent) {
  if (!visible.value) return
  if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    event.stopPropagation()
    skip()
  }
}

watch(() => stageUI.bootNonce, () => {
  if (!rhineState.enabled) {
    finish()
    return
  }
  if (stageUI.bootMode === 'strip') startStrip()
  else if (stageUI.bootMode === 'full') startFull()
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  if (rhineState.enabled && rhineState.bootStrip && !prefersReduced()) {
    triggerBootStrip()
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  stopLoop()
})
</script>

<style lang="less">
.rhine-boot {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #eae5e1;
  color: #080a08;
  font-family: var(--rhine-font);
  user-select: none;
  cursor: pointer;
  pointer-events: auto;
  &.is-dark {
    background: #11181b;
    color: #e0e3dc;
  }
  &.is-strip {
    background: rgba(234, 229, 225, .94);
    backdrop-filter: blur(6px);
    &.is-dark {
      background: rgba(17, 24, 27, .94);
    }
  }
}
.rhine-boot-fade-enter-active,
.rhine-boot-fade-leave-active {
  transition: opacity 260ms ease;
}
.rhine-boot-fade-enter-from,
.rhine-boot-fade-leave-to {
  opacity: 0;
}

/* ---------- compact <=1.5s strip ---------- */
.rhine-boot-strip__bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: rgba(var(--rhine-ink-rgb), .12);
}
.rhine-boot-strip__fill {
  height: 100%;
  background: var(--rhine-accent, #9b7247);
  transform-origin: left center;
}
.rhine-boot-strip__center {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 8px;
  b {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: .24em;
  }
  span {
    font-size: 10px;
    letter-spacing: .22em;
    opacity: .68;
  }
}
.rhine-boot-strip__skip {
  position: absolute;
  bottom: 24px;
  font-size: 9px;
  letter-spacing: .2em;
  opacity: .5;
}

/* ---------- full white-paper opening replay ---------- */
.rhine-boot-full__skip {
  position: absolute;
  top: 18px;
  right: 24px;
  z-index: 4;
  appearance: none;
  border: 1px solid rgba(var(--rhine-ink-rgb), .28);
  border-radius: 0;
  background: transparent;
  color: inherit;
  padding: 5px 10px;
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: .16em;
  cursor: pointer;
  &:hover {
    background: var(--rhine-ink);
    color: var(--rhine-paper);
  }
}
.rhine-boot-full__stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 32px;
}
.rhine-boot-full__type {
  font-size: clamp(13px, 1.3vw, 18px);
  font-weight: 600;
  letter-spacing: .16em;
  .line { margin: 0; min-height: 1.4em; }
  .cursor {
    display: inline-block;
    width: 8px;
    height: 1.05em;
    margin-left: 4px;
    vertical-align: -2px;
    background: var(--rhine-accent, #9b7247);
    animation: rhineBootBlink 650ms steps(1) infinite;
  }
}
@keyframes rhineBootBlink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}
.rhine-boot-full__logo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
}
.rhine-boot-full__svg {
  width: min(320px, 60vw);
  height: auto;
  overflow: visible;
}
.rhine-boot-full__contour {
  fill: none;
  stroke: currentColor;
  stroke-width: 24;
  stroke-dasharray: 1200;
  stroke-dashoffset: 1200;
  animation: rhineBootDraw 1.8s cubic-bezier(.22, 1, .36, 1) forwards;
}
.rhine-boot-full__cross {
  fill: none;
  stroke: currentColor;
  stroke-width: 15;
  opacity: 0;
  animation: rhineBootFadeIn 450ms ease 900ms forwards;
}
@keyframes rhineBootDraw {
  to { stroke-dashoffset: 0; }
}
@keyframes rhineBootFadeIn {
  to { opacity: 1; }
}
.rhine-boot-full__wordmark {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: .65em;
  opacity: 0;
  animation: rhineBootFadeIn 500ms ease 800ms forwards;
}
.rhine-boot-full__auth {
  position: relative;
  width: 260px;
  height: 260px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.rhine-boot-full__ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid currentColor;
  &.outer {
    inset: 0;
    opacity: .35;
    border-style: dashed;
    animation: rhineBootSpin 6s linear infinite;
  }
  &.inner {
    inset: 28px;
    border-width: 2px;
    opacity: .75;
    animation: rhineBootPulse 1.4s ease-in-out infinite;
  }
}
@keyframes rhineBootSpin {
  to { transform: rotate(360deg); }
}
@keyframes rhineBootPulse {
  0%, 100% { transform: scale(.96); opacity: .55; }
  50% { transform: scale(1.03); opacity: .95; }
}
.rhine-boot-full__auth-copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  letter-spacing: .2em;
  b {
    font-size: 13px;
    color: var(--rhine-accent, #9b7247);
  }
}
.rhine-boot-full__welcome {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: rhineBootFadeIn 420ms ease both;
  b { font-size: clamp(28px, 3.6vw, 48px); font-weight: 750; letter-spacing: .22em; }
  span { font-size: 11px; letter-spacing: .24em; opacity: .68; }
}
.rhine-boot-full__progress {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: rgba(var(--rhine-ink-rgb), .1);
  > div {
    height: 100%;
    background: var(--rhine-accent, #9b7247);
    transform-origin: left center;
  }
}
</style>
