<template>
  <section ref="root" class="rhine-viewer" role="dialog" aria-modal="true" aria-labelledby="rhine-viewer-title" :data-surface="surface" :data-exploded="String(exploded)" :data-state="error ? 'error' : loading ? 'loading' : 'ready'">
    <div ref="canvasHost" class="rhine-viewer__canvas-host" />
    <div class="rhine-viewer__atmosphere" aria-hidden="true" />
    <header class="rhine-viewer__header">
      <button type="button" class="rhine-viewer__back" @click="requestClose">← <span>返回档案</span><kbd>ESC</kbd></button>
      <div class="rhine-viewer__heading">
        <span>RHINE LAB / OBJECT STUDY</span>
        <h2 id="rhine-viewer-title">档案模型</h2>
        <p>FILE X-{{ indexLabel }} / INTERNAL DATABASE</p>
      </div>
      <span class="rhine-viewer__index">360<span>°</span></span>
    </header>
    <div class="rhine-viewer__surface" role="group" aria-label="玻璃模式">
      <button type="button" data-viewer="clear" :aria-pressed="String(surface === 'clear')" :class="{ 'is-active': surface === 'clear' }" :disabled="loading || !!error" @click="setSurface(true)">清晰</button>
      <button type="button" data-viewer="frosted" :aria-pressed="String(surface === 'frosted')" :class="{ 'is-active': surface === 'frosted' }" :disabled="loading || !!error" @click="setSurface(false)">磨砂</button>
    </div>
    <aside class="rhine-viewer__parts" aria-label="模型装配结构">
      <div>ASSEMBLY / 装配结构</div>
      <p v-for="(part, i) in PARTS" :key="part.id" :class="{ 'is-spread': exploded }">
        <span>{{ String(i + 1).padStart(2, '0') }}</span>
        <strong>{{ part.label }}</strong>
        <small>{{ part.en }}</small>
        <i />
      </p>
    </aside>
    <div v-if="loading || error" class="rhine-viewer__loading" role="status">
      <span>{{ error ? '模型载入失败，请重试' : '正在载入模型…' }}</span>
      <button v-if="error" type="button" @click="retry">重新载入 ↗</button>
    </div>
    <footer class="rhine-viewer__footer">
      <div class="rhine-viewer__help">
        <span>拖动旋转</span><span>↑ ↓ ← → 平移</span><span>滚轮缩放</span>
      </div>
      <div class="rhine-viewer__actions">
        <button type="button" data-viewer="explode" :aria-pressed="String(exploded)" :disabled="loading || !!error" @click="setExploded(true)"><span>＋</span> 拆解档案</button>
        <button type="button" data-viewer="assemble" :aria-pressed="String(!exploded)" :disabled="loading || !!error" @click="setExploded(false)"><span>−</span> 一键重组</button>
      </div>
      <button type="button" class="rhine-viewer__reset" :disabled="loading || !!error" @click="resetView">复位视角 <span>↗</span></button>
    </footer>
    <div class="rhine-viewer__state" aria-live="polite">{{ statusText }}</div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from '@common/utils/vueTools'

const PARTS = [
  { id: 'fasteners', label: '紧固件', en: 'FASTENERS' },
  { id: 'cover', label: '透明盖板', en: 'OPTICAL COVER' },
  { id: 'optical-lenses', label: '折射环组', en: 'REFRACTIVE RINGS' },
  { id: 'optical-core', label: '光学核心', en: 'OPTICAL CORE' },
  { id: 'substrate', label: '信息基板', en: 'SUBSTRATE' },
  { id: 'carrier', label: '背板与框架', en: 'CARRIER' },
]

const props = defineProps({
  index: { type: Number, default: 1 },
  theme: { type: String, default: 'light' },
  title: { type: String, default: '' },
  artist: { type: String, default: '' },
  album: { type: String, default: '' },
  source: { type: String, default: '' },
  cover: { type: String, default: '' },
})
const emit = defineEmits(['close', 'contextlost'])

const root = ref(null)
const canvasHost = ref(null)
const loading = ref(true)
const error = ref('')
const surface = ref('clear')
const exploded = ref(false)
const statusOverride = ref('')
const indexLabel = computed(() => String(Math.max(1, Math.round(props.index))).padStart(3, '0'))
const statusText = computed(() => {
  if (error.value) return '载入失败'
  if (loading.value) return '正在载入'
  if (statusOverride.value) return statusOverride.value
  return exploded.value ? '已拆解' : '已组装'
})

const reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
let stage = null
let stageToken = 0
let closing = false
let disposed = false
let statusTimer = 0
let animations = []
let canvasAnimation = null
let closeResolve = null

const setStatusOverride = (value, ms = 0) => {
  statusOverride.value = value
  window.clearTimeout(statusTimer)
  if (ms) statusTimer = window.setTimeout(() => { statusOverride.value = '' }, ms)
}

const setSurface = (clear) => {
  surface.value = clear ? 'clear' : 'frosted'
  stage?.setSurface(clear)
  setStatusOverride(clear ? '清晰盖板' : '磨砂盖板', 1100)
}

const setExploded = (value) => {
  if (exploded.value === value) return
  exploded.value = value
  stage?.setExploded(value)
  setStatusOverride(value ? '正在拆解' : '正在重组', 1200)
}

const resetView = () => {
  stage?.resetView(true)
  setStatusOverride('复位视角', 900)
}

const enter = () => {
  const el = root.value
  if (!el || reduced()) return
  animations.forEach(a => { a.cancel() })
  animations = []
  animations.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }))
  for (const selector of ['.rhine-viewer__header', '.rhine-viewer__footer', '.rhine-viewer__state']) {
    const node = el.querySelector(selector)
    if (node) {
      animations.push(node.animate(
        [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
        { duration: 300, delay: 60, fill: 'backwards', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      ))
    }
  }
  if (canvasHost.value) {
    canvasHost.value.style.transformOrigin = '50% 50%'
    canvasAnimation = canvasHost.value.animate(
      [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' },
    )
  }
}

const requestClose = () => {
  if (closing) return
  closing = true
  const el = root.value
  if (!el || reduced()) {
    finishClose()
    return
  }
  const opacity = getComputedStyle(el).opacity
  const canvasStyle = canvasHost.value ? getComputedStyle(canvasHost.value) : null
  animations.forEach(a => { a.cancel() })
  animations = []
  canvasAnimation?.cancel()
  canvasAnimation = null
  const fade = el.animate([{ opacity }, { opacity: 0 }], { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' })
  animations.push(fade)
  if (canvasHost.value && canvasStyle) {
    animations.push(canvasHost.value.animate(
      [{ transform: canvasStyle.transform, opacity: canvasStyle.opacity }, { transform: 'scale(0.97)', opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    ))
  }
  closeResolve = finishClose
  void fade.finished.then(() => { if (closeResolve) closeResolve() }).catch(() => {})
}

const finishClose = () => {
  closeResolve = null
  disposeStage()
  emit('close')
}

const disposeStage = () => {
  stageToken++
  if (stage) {
    stage.dispose()
    stage = null
  }
  loading.value = true
}

const ensureStage = async() => {
  if (disposed || closing) return
  const host = canvasHost.value
  if (!host) return
  const token = ++stageToken
  loading.value = true
  error.value = ''
  try {
    const mod = await import(/* webpackChunkName: "rhine-three-viewer" */ '@renderer/rhine/three/viewerStage')
    if (disposed || closing || token !== stageToken) return
    stage = new mod.ArchiveViewerStage(host, {
      theme: props.theme === 'dark' ? 'dark' : 'light',
      label: {
        index: props.index,
        name: props.title || 'NO ARCHIVE',
        singer: props.artist || 'UNKNOWN ARTIST',
        album: props.album || '',
        source: props.source || 'none',
        coverUrl: props.cover || null,
      },
      onReady: () => {
        if (token !== stageToken) return
        loading.value = false
        surface.value = 'clear'
        exploded.value = false
        stage?.setSurface(true)
        stage?.setExploded(false)
        statusOverride.value = ''
        void nextTick(() => { if (token === stageToken) enter() })
        // Move focus into the viewer canvas once the first frame is on screen.
        window.requestAnimationFrame(() => {
          if (token !== stageToken) return
          const canvasEl = root.value?.querySelector('canvas')
          if (canvasEl && typeof canvasEl.focus === 'function') canvasEl.focus({ preventScroll: true })
        })
      },
      onError: (message) => {
        if (token !== stageToken) return
        loading.value = false
        error.value = message || 'load failed'
      },
      onContextLost: () => {
        if (token !== stageToken) return
        emit('contextlost')
      },
    })
    stage.setSurface(true)
    stage.setExploded(false)
    await stage.load()
  } catch (err) {
    if (token !== stageToken) return
    loading.value = false
    error.value = err instanceof Error ? err.message : String(err)
    console.error('[rhine] viewer failed', err)
  }
}

const retry = () => {
  disposeStage()
  void ensureStage()
}

const onKeydown = (event) => {
  if (closing) {
    event.stopPropagation()
    event.preventDefault()
    return
  }
  if (event.key === 'Escape') {
    event.stopPropagation()
    event.preventDefault()
    requestClose()
    return
  }
  if (event.key === 'Tab') return
  if (!stage || loading.value || error.value) return
  if (event.key === 'Home') {
    event.stopPropagation()
    event.preventDefault()
    resetView()
    return
  }
  if (['+', '=', '-'].includes(event.key)) {
    event.stopPropagation()
    event.preventDefault()
    stage.zoomByKey(event.key === '-' ? '-' : '+')
    return
  }
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.stopPropagation()
    event.preventDefault()
    stage.panByKey(event.key)
  }
}

watch(() => props.theme, (theme) => { stage?.setTheme(theme === 'dark' ? 'dark' : 'light') })

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  void ensureStage()
})

onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('keydown', onKeydown, true)
  window.clearTimeout(statusTimer)
  disposeStage()
  animations.forEach(a => { a.cancel() })
  animations = []
  canvasAnimation?.cancel()
  canvasAnimation = null
})
</script>

<style lang="less" module>
</style>

<style lang="less">
/* Rhine 360° archive viewer overlay (global, prefixed; only rendered while Rhine is on). */
.rhine-viewer {
  position: absolute;
  inset: 0;
  z-index: 40;
  overflow: hidden;
  pointer-events: auto;
  background: var(--rhine-paper);
  color: var(--rhine-ink);
  font-family: var(--rhine-font);
  -webkit-app-region: no-drag;
  box-sizing: border-box;
  * { box-sizing: border-box; }
}
.rhine-viewer__canvas-host {
    position: absolute;
    inset: 0;
    z-index: 0;
  }
  .rhine-viewer__canvas-host canvas { display: block; width: 100%; height: 100%; outline: none; cursor: grab; }
  .rhine-viewer__canvas-host canvas:active { cursor: grabbing; }
.rhine-viewer__atmosphere {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    radial-gradient(120% 90% at 50% 48%, transparent 46%, rgba(var(--rhine-ink-rgb), .07) 100%),
    linear-gradient(180deg, rgba(var(--rhine-paper-rgb), .55) 0%, transparent 16%, transparent 82%, rgba(var(--rhine-paper-rgb), .7) 100%);
}
.rhine-viewer__header {
  position: absolute;
  z-index: 3;
  left: 34px;
  right: 34px;
  top: 22px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: start;
  pointer-events: none;
  > * { pointer-events: auto; }
}
.rhine-viewer__back {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 6px 0;
  border: 0;
  background: none;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 11px;
  letter-spacing: .08em;
  cursor: pointer;
  kbd {
    font-family: inherit;
    font-size: 9px;
    letter-spacing: .12em;
    padding: 2px 5px;
    border: 1px solid var(--rhine-line);
    color: var(--rhine-muted);
    background: transparent;
  }
  &:hover { color: var(--rhine-accent); }
}
.rhine-viewer__heading {
  text-align: center;
  span { display: block; font-size: 9px; letter-spacing: .24em; color: var(--rhine-muted); }
  h2 { margin: 6px 0 4px; font-size: clamp(20px, 2vw, 30px); font-weight: 700; letter-spacing: .06em; line-height: 1.1; }
  p { margin: 0; font-size: 9px; letter-spacing: .2em; color: var(--rhine-muted); }
}
.rhine-viewer__index {
  justify-self: end;
  font-size: clamp(26px, 3vw, 42px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -.02em;
  span { font-size: .45em; vertical-align: super; margin-left: 2px; color: var(--rhine-accent); }
}
.rhine-viewer__surface {
  position: absolute;
  z-index: 3;
  right: 34px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 6px;
  button {
    min-width: 46px;
    padding: 8px 10px;
    border: 1px solid var(--rhine-line);
    background: transparent;
    color: var(--rhine-muted);
    font-family: inherit;
    font-size: 11px;
    letter-spacing: .1em;
    cursor: pointer;
    transition: background-color .2s ease, color .2s ease, border-color .2s ease;
    &:hover { border-color: var(--rhine-ink); color: var(--rhine-ink); }
    &.is-active { background: var(--rhine-ink); border-color: var(--rhine-ink); color: var(--rhine-paper); }
    &:disabled { opacity: .4; cursor: default; }
  }
}
.rhine-viewer__parts {
  position: absolute;
  z-index: 3;
  left: 34px;
  top: 50%;
  transform: translateY(-50%);
  width: 168px;
  pointer-events: none;
  > div { font-size: 9px; letter-spacing: .2em; color: var(--rhine-muted); padding-bottom: 10px; border-bottom: 1px solid var(--rhine-line); margin-bottom: 8px; }
  p {
    position: relative;
    display: grid;
    grid-template-columns: 22px 1fr;
    grid-template-rows: auto auto;
    column-gap: 6px;
    margin: 0 0 8px;
    padding: 5px 0 5px 8px;
    border-left: 1px solid transparent;
    transition: border-color .3s ease, padding-left .3s ease;
    span { grid-row: span 2; font-size: 9px; color: var(--rhine-muted); padding-top: 3px; font-variant-numeric: tabular-nums; }
    strong { font-size: 11px; font-weight: 600; letter-spacing: .04em; }
    small { font-size: 8px; letter-spacing: .16em; color: var(--rhine-muted); margin-top: 2px; }
    i { position: absolute; left: 0; top: 50%; width: 0; height: 1px; background: var(--rhine-accent); transition: width .35s ease; }
    &.is-spread { border-left-color: var(--rhine-accent); padding-left: 12px; i { width: 6px; } }
  }
}
.rhine-viewer__loading {
  position: absolute;
  z-index: 4;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  font-size: 12px;
  letter-spacing: .12em;
  color: var(--rhine-muted);
  pointer-events: none;
  button {
    pointer-events: auto;
    border: 1px solid var(--rhine-line);
    background: transparent;
    color: var(--rhine-ink);
    font-family: inherit;
    font-size: 11px;
    padding: 7px 12px;
    cursor: pointer;
    &:hover { border-color: var(--rhine-accent); color: var(--rhine-accent); }
  }
}
.rhine-viewer__footer {
  position: absolute;
  z-index: 3;
  left: 34px;
  right: 34px;
  bottom: 22px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
}
.rhine-viewer__help {
  display: flex;
  gap: 16px;
  font-size: 10px;
  letter-spacing: .1em;
  color: var(--rhine-muted);
}
.rhine-viewer__actions {
  display: flex;
  gap: 8px;
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 16px;
    border: 1px solid var(--rhine-ink);
    background: transparent;
    color: var(--rhine-ink);
    font-family: inherit;
    font-size: 12px;
    letter-spacing: .06em;
    cursor: pointer;
    transition: background-color .2s ease, color .2s ease, opacity .2s ease;
    span { font-size: 14px; line-height: 1; }
    &[aria-pressed='true'] { background: var(--rhine-ink); color: var(--rhine-paper); }
    &:hover { background: var(--rhine-accent); border-color: var(--rhine-accent); color: #f4efe8; }
    &:disabled { opacity: .4; cursor: default; }
  }
}
.rhine-viewer__reset {
  justify-self: end;
  border: 0;
  border-bottom: 1px solid var(--rhine-line);
  background: none;
  color: var(--rhine-ink);
  font-family: inherit;
  font-size: 11px;
  letter-spacing: .08em;
  padding: 5px 0;
  cursor: pointer;
  span { color: var(--rhine-accent); }
  &:hover { border-color: var(--rhine-accent); color: var(--rhine-accent); }
  &:disabled { opacity: .4; cursor: default; }
}
.rhine-viewer__state {
  position: absolute;
  z-index: 3;
  left: 50%;
  bottom: 74px;
  transform: translateX(-50%);
  font-size: 9px;
  letter-spacing: .22em;
  color: var(--rhine-muted);
  pointer-events: none;
}

@media (max-width: 1000px), (max-height: 640px) {
  .rhine-viewer__header { left: 22px; right: 22px; top: 14px; }
  .rhine-viewer__parts { left: 18px; width: 138px; p { margin-bottom: 4px; padding-top: 3px; padding-bottom: 3px; } }
  .rhine-viewer__surface { right: 18px; }
  .rhine-viewer__footer { left: 22px; right: 22px; bottom: 14px; }
  .rhine-viewer__help { display: none; }
  .rhine-viewer__footer { grid-template-columns: auto 1fr auto; }
  .rhine-viewer__actions { justify-self: start; button { height: 30px; padding: 0 12px; font-size: 11px; } }
  .rhine-viewer__state { bottom: 58px; }
  .rhine-viewer__heading p { display: none; }
}
</style>
