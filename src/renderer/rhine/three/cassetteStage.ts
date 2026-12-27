import * as THREE from 'three'
import cassetteUrl from './assets/archive-cassette.glb'
import { damp, loadGlb } from './glb'
import { createArchiveLighting, themeEnvironment } from './lighting'
import {
  applyGlassClarity,
  prepareArchiveMaterial,
  type ArchiveUniforms,
} from './optics'
import {
  DecryptionController,
  SCAN_CORNERS,
  SCAN_FROM,
  SCAN_TO,
  decryptionFrame,
  type DecryptionFrame,
} from './decryption'
import { drawArchiveLabel, loadCover, type ArchiveTrackInfo } from './label'

export interface DecryptionOverlay {
  root: SVGElement | null
  line: SVGPathElement | null
  marks: SVGRectElement[]
  point: SVGCircleElement | null
  text: HTMLElement | null
  textValue: HTMLElement | null
}

export interface CassetteStageOptions {
  theme: 'light' | 'dark'
  track: ArchiveTrackInfo
  overlay?: DecryptionOverlay
  onContextLost?: () => void
  onReady?: () => void
  onFrame?: (frame: DecryptionFrame, clarity: number) => void
}

interface MeshEntry {
  mesh: THREE.Mesh
  mat: THREE.MeshPhysicalMaterial
  name: string
  uniforms: ArchiveUniforms
  themeAmount: { value: number }
}

interface RotationAxis { value: number, velocity: number }

const BASE_FOV = 26
const LABEL_Z = 0.255
// Reference hero pose: the cassette rests turned slightly to the left with a
// gentle roll, so the enclosure depth and double-ring assembly read as solid.
const BASE_YAW = -0.115
const BASE_PITCH = -0.03
const BASE_ROLL = -0.026
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Standalone 3D transparent archive cassette for the play-detail stage.
 * Owns one WebGL context, pauses its rAF loop on blur/hidden/explicit pause and
 * releases every GPU resource on dispose().
 */
export class ArchiveCassetteStage {
  private readonly container: HTMLElement
  private readonly options: CassetteStageOptions
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly pivot: THREE.Group
  private readonly model: THREE.Group
  private readonly entries: MeshEntry[] = []
  private readonly labelCanvas: HTMLCanvasElement
  private labelTexture: THREE.CanvasTexture | null = null
  private labelPlane: THREE.Mesh | null = null
  private readonly controller = new DecryptionController()
  private active = false
  private loaded = false
  private userPaused = false
  private hiddenPaused = typeof document !== 'undefined' && document.visibilityState === 'hidden'
  private focusPaused = false
  private contextLost = false
  private running = false
  private disposed = false
  private raf = 0
  private lastTime = 0
  private frameCount = 0
  private fpsAccum = 0
  private totalFrames = 0
  private fps = 0
  private statClock = 0
  private width = 1
  private height = 1
  private themeCurrent = 0
  private themeTarget = 0
  private coverToken = 0
  private resizeObserver: ResizeObserver | null = null
  private readonly yaw: RotationAxis = { value: 0, velocity: 0 }
  private readonly pitch: RotationAxis = { value: 0, velocity: 0 }
  private targetYaw = 0
  private targetPitch = 0
  private yawFling = 0
  private pitchFling = 0
  private dragging = false
  private dragPointer = 0
  private lastPX = 0
  private lastPY = 0
  private lastMoveTime = 0
  private readonly tmpVec = new THREE.Vector3()
  private readonly onContextLostBound = (event: Event) => { this.handleContextLost(event) }
  private readonly onVisibilityBound = () => { this.onVisibilityChange() }
  private readonly onBlurBound = () => { this.focusPaused = true; this.syncRunning() }
  private readonly onFocusBound = () => { this.focusPaused = false; this.syncRunning() }
  private readonly onPointerDownBound = (event: PointerEvent) => { this.onPointerDown(event) }
  private readonly onPointerMoveBound = (event: PointerEvent) => { this.onPointerMove(event) }
  private readonly onPointerUpBound = (event: PointerEvent) => { this.onPointerUp(event) }

  constructor(container: HTMLElement, options: CassetteStageOptions) {
    this.container = container
    this.options = options
    this.themeTarget = options.theme === 'dark' ? 1 : 0
    this.themeCurrent = this.themeTarget
    this.width = Math.max(1, container.clientWidth)
    this.height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.setSize(this.width, this.height, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    const canvas = this.renderer.domElement
    canvas.className = 'rhine-cassette__canvas'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.style.touchAction = 'none'
    container.appendChild(canvas)
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound, false)
    canvas.addEventListener('pointerdown', this.onPointerDownBound)
    canvas.addEventListener('pointermove', this.onPointerMoveBound)
    canvas.addEventListener('pointerup', this.onPointerUpBound)
    canvas.addEventListener('pointercancel', this.onPointerUpBound)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#eae5e1')
    this.scene.fog = new THREE.Fog('#eae5e1', 16, 46)
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, this.width / this.height, 0.1, 90)
    const key = createArchiveLighting(this.renderer, this.scene)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.left = -4.6
    key.shadow.camera.right = 4.6
    key.shadow.camera.top = 4.6
    key.shadow.camera.bottom = -4.6
    key.shadow.camera.near = 1
    key.shadow.camera.far = 40
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.025

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: '#d8cbc0', roughness: 0.96, metalness: 0 }),
    )
    floor.name = 'archive-floor'
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -2.02
    floor.receiveShadow = true
    this.scene.add(floor)

    this.pivot = new THREE.Group()
    this.scene.add(this.pivot)
    this.model = new THREE.Group()
    this.model.position.set(0, -1.85, -0.06)
    this.pivot.add(this.model)

    this.labelCanvas = document.createElement('canvas')
    this.labelCanvas.width = 1024
    this.labelCanvas.height = 440
    drawArchiveLabel(this.labelCanvas, options.track)

    if (this.themeTarget > 0) themeEnvironment(this.scene, this.renderer, this.themeTarget)

    this.resizeObserver = new ResizeObserver(() => { this.resize() })
    this.resizeObserver.observe(container)
    document.addEventListener('visibilitychange', this.onVisibilityBound)
    window.addEventListener('blur', this.onBlurBound)
    window.addEventListener('focus', this.onFocusBound)
    this.resize()
    this.writeStats()
  }

  async load() {
    try {
      const gltf = await loadGlb(cassetteUrl)
      if (this.disposed) return
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((object) => {
        const source = object as THREE.Mesh
        if (!(source as unknown as { isMesh?: boolean }).isMesh) return
        const sourceMat = (Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshStandardMaterial
        if (!sourceMat) return
        // GLTFLoader sanitizes node names (dropping the dot in `Frosted_Polymer.025`),
        // while material names keep the original spelling — always classify by material.
        const rawMat = sourceMat.name ? sourceMat.name : source.name.replace(/^.*__/, '')
        const name = rawMat.replace(/\.\d+$/, '')
        const geometry = source.geometry.clone()
        geometry.applyMatrix4(source.matrixWorld)
        const prepared = prepareArchiveMaterial(sourceMat, name)
        const mesh = new THREE.Mesh(geometry, prepared.mat)
        mesh.name = name
        mesh.userData.surface = name
        mesh.castShadow = name === 'Optical_Diffuser' || name === 'Ivory_Edges'
        mesh.receiveShadow = true
        if (prepared.mat.userData.opticalOrder) mesh.renderOrder = prepared.mat.userData.opticalOrder as number
        this.model.add(mesh)
        this.entries.push({
          mesh,
          mat: prepared.mat,
          name,
          uniforms: { clarity: prepared.clarity, quality: prepared.quality },
          themeAmount: prepared.themeAmount,
        })
      })
      this.addLabelPlane()
      this.loaded = true
      this.applyLabel(this.options.track)
      this.controller.restart()
      this.options.onReady?.()
      this.syncRunning()
    } catch (error) {
      this.container.dataset.state = 'error'
      this.container.dataset.error = error instanceof Error ? error.message : String(error)
      console.error('[rhine] cassette load failed', error)
    }
  }

  private addLabelPlane() {
    const texture = new THREE.CanvasTexture(this.labelCanvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.labelTexture = texture
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.99, 0.425), mat)
    plane.position.set(-1.36, 3.04, LABEL_Z)
    plane.renderOrder = 12
    plane.name = 'RhineLabelPlane'
    this.labelPlane = plane
    this.model.add(plane)
  }

  private applyLabel(info: ArchiveTrackInfo) {
    drawArchiveLabel(this.labelCanvas, info)
    if (this.labelTexture) this.labelTexture.needsUpdate = true
    const token = ++this.coverToken
    void loadCover(info.coverUrl).then((image) => {
      if (this.disposed || token !== this.coverToken || !image) return
      drawArchiveLabel(this.labelCanvas, info, image)
      if (this.labelTexture) this.labelTexture.needsUpdate = true
    })
  }

  setTrack(info: ArchiveTrackInfo) {
    this.options.track = info
    this.applyLabel(info)
    if (this.loaded) this.controller.restart()
  }

  setTheme(theme: 'light' | 'dark') {
    this.themeTarget = theme === 'dark' ? 1 : 0
    if (this.running) return
    this.themeCurrent = this.themeTarget
    themeEnvironment(this.scene, this.renderer, this.themeCurrent)
    for (const entry of this.entries) entry.themeAmount.value = this.themeCurrent
  }

  /** External pause (e.g. the 360° viewer overlay is covering the detail page). */
  setPaused(paused: boolean) {
    this.userPaused = paused
    this.syncRunning()
  }

  start() {
    this.active = true
    this.syncRunning()
  }

  stop() {
    this.active = false
    this.syncRunning()
  }

  restartDecryption() {
    this.controller.restart()
  }

  private onVisibilityChange() {
    this.hiddenPaused = document.visibilityState === 'hidden'
    this.syncRunning()
  }

  private handleContextLost(event: Event) {
    event.preventDefault()
    this.contextLost = true
    this.syncRunning()
    this.options.onContextLost?.()
  }

  private syncRunning() {
    const shouldRun = this.active && this.loaded && !this.userPaused && !this.hiddenPaused && !this.focusPaused && !this.contextLost && !this.disposed
    if (shouldRun === this.running) {
      this.writeStats()
      return
    }
    this.running = shouldRun
    if (shouldRun) {
      this.lastTime = performance.now()
      this.raf = requestAnimationFrame(this.tick)
    } else {
      if (this.raf) cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    this.writeStats()
  }

  private resize() {
    if (this.disposed) return
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.width = width
    this.height = height
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    const tan = Math.tan((BASE_FOV * Math.PI) / 360)
    const distance = Math.max(4.55 / (2 * tan), 6.15 / (2 * tan * this.camera.aspect)) * 1.02
    this.camera.position.set(0.62, 0.3, distance)
    this.camera.lookAt(0.05, -0.04, 0)
    this.camera.updateMatrixWorld()
    if (this.options.overlay?.root) this.options.overlay.root.setAttribute('viewBox', `0 0 ${width} ${height}`)
  }

  private onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    this.dragging = true
    this.dragPointer = event.pointerId
    this.lastPX = event.clientX
    this.lastPY = event.clientY
    this.lastMoveTime = performance.now()
    this.yawFling = 0
    this.pitchFling = 0
    this.renderer.domElement.setPointerCapture?.(event.pointerId)
    this.renderer.domElement.style.cursor = 'grabbing'
  }

  private onPointerMove(event: PointerEvent) {
    if (!this.dragging || event.pointerId !== this.dragPointer) return
    const now = performance.now()
    const dx = event.clientX - this.lastPX
    const dy = event.clientY - this.lastPY
    const dt = Math.max(0.008, (now - this.lastMoveTime) / 1000)
    const dYaw = dx * 0.0058
    const dPitch = dy * 0.004
    this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + dYaw, -0.85, 0.85)
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dPitch, -0.34, 0.34)
    this.yawFling = THREE.MathUtils.clamp((dYaw / dt) * 0.35, -2.4, 2.4)
    this.pitchFling = THREE.MathUtils.clamp((dPitch / dt) * 0.2, -1.2, 1.2)
    this.lastPX = event.clientX
    this.lastPY = event.clientY
    this.lastMoveTime = now
  }

  private onPointerUp(event: PointerEvent) {
    if (!this.dragging || event.pointerId !== this.dragPointer) return
    this.dragging = false
    this.renderer.domElement.style.cursor = 'grab'
    if (performance.now() - this.lastMoveTime > 120) {
      this.yawFling = 0
      this.pitchFling = 0
    }
    this.renderer.domElement.releasePointerCapture?.(event.pointerId)
  }

  private readonly tick = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.tick)
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
    this.lastTime = now

    // Rotation: drag → release inertia → spring back to the reference angle.
    if (!this.dragging) {
      const decay = Math.exp(-3.4 * dt)
      this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + this.yawFling * dt, -0.85, 0.85)
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + this.pitchFling * dt, -0.34, 0.34)
      this.yawFling *= decay
      this.pitchFling *= decay
      const back = 1 - Math.exp(-2.6 * dt)
      this.targetYaw += -this.targetYaw * back
      this.targetPitch += -this.targetPitch * back
    }
    damp(this.yaw, this.targetYaw, 14, dt)
    damp(this.pitch, this.targetPitch, 14, dt)
    this.pivot.rotation.set(BASE_PITCH + this.pitch.value * 0.55, BASE_YAW + this.yaw.value, BASE_ROLL)

    // Decryption → clarity → frosted cover transition.
    this.controller.update(dt, this.loaded, reducedMotion())
    const frame = this.controller.frame
    const clarity = this.controller.clarity
    for (const entry of this.entries) {
      if (entry.uniforms.clarity.value !== clarity) {
        entry.uniforms.clarity.value = clarity
        applyGlassClarity(entry.mat, entry.name, clarity)
      }
    }

    // Theme crossfade.
    if (Math.abs(this.themeCurrent - this.themeTarget) > 0.001) {
      this.themeCurrent += (this.themeTarget - this.themeCurrent) * (1 - Math.exp(-7 * dt))
    } else {
      this.themeCurrent = this.themeTarget
    }
    for (const entry of this.entries) entry.themeAmount.value = this.themeCurrent
    themeEnvironment(this.scene, this.renderer, this.themeCurrent)

    this.renderer.render(this.scene, this.camera)
    this.updateOverlay(frame)
    this.options.onFrame?.(frame, clarity)
    this.totalFrames++
    this.frameCount++
    this.fpsAccum += dt
    if (this.fpsAccum >= 0.5) {
      this.fps = this.frameCount / this.fpsAccum
      this.frameCount = 0
      this.fpsAccum = 0
    }
    this.statClock += dt
    if (this.statClock >= 0.2) {
      this.statClock = 0
      this.writeStats(frame)
    }
  }

  private projectPoint(x: number, y: number, z = LABEL_Z, out: [number, number] = [0, 0]) {
    this.tmpVec.set(x, y, z)
    this.model.localToWorld(this.tmpVec)
    this.tmpVec.project(this.camera)
    out[0] = (this.tmpVec.x * 0.5 + 0.5) * this.width
    out[1] = (-this.tmpVec.y * 0.5 + 0.5) * this.height
    return out
  }

  private updateOverlay(frame: DecryptionFrame) {
    const overlay = this.options.overlay
    if (!overlay?.root) return
    const show = frame.time >= 0 && frame.phase !== 'clear' && frame.phase !== 'waiting'
    overlay.root.style.opacity = show ? '1' : '0'
    if (overlay.line) {
      let d = ''
      const from = SCAN_FROM
      const to = SCAN_TO
      for (const [a, b] of frame.intervals) {
        if (b - a <= 0.0005) continue
        const ax = from[0] + (to[0] - from[0]) * a
        const ay = from[1] + (to[1] - from[1]) * a
        const bx = from[0] + (to[0] - from[0]) * b
        const by = from[1] + (to[1] - from[1]) * b
        const p0 = this.projectPoint(ax, ay)
        const p1 = this.projectPoint(bx, by)
        d += `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} L${p1[0].toFixed(1)} ${p1[1].toFixed(1)} `
      }
      overlay.line.setAttribute('d', d)
      overlay.line.style.opacity = frame.intervals.length ? '1' : '0'
    }
    overlay.marks.forEach((mark, index) => {
      const corner = SCAN_CORNERS[index]
      if (!corner) return
      const p = this.projectPoint(corner[0], corner[1])
      mark.setAttribute('x', (p[0] - 9).toFixed(1))
      mark.setAttribute('y', (p[1] - 9).toFixed(1))
      mark.style.opacity = frame.markers.toFixed(3)
    })
    if (overlay.point) {
      const mid = this.projectPoint((SCAN_FROM[0] + SCAN_TO[0]) / 2, (SCAN_FROM[1] + SCAN_TO[1]) / 2)
      overlay.point.setAttribute('cx', mid[0].toFixed(1))
      overlay.point.setAttribute('cy', mid[1].toFixed(1))
      overlay.point.setAttribute('r', (1.5 + 6.5 * frame.point).toFixed(1))
      overlay.point.style.opacity = frame.point.toFixed(3)
    }
    if (overlay.text) {
      overlay.text.style.opacity = frame.label.toFixed(3)
      overlay.text.style.transform = `translateY(${((1 - frame.label) * 8).toFixed(1)}px)`
    }
    if (overlay.textValue) overlay.textValue.textContent = `${Math.round(frame.labelValue * 100)}%`
  }

  private writeStats(frame?: DecryptionFrame) {
    const data = this.container.dataset
    const fr = frame ?? this.controller.frame
    data.engine = 'three'
    data.model = 'cassette'
    data.state = this.disposed
      ? 'disposed'
      : this.contextLost
        ? 'contextlost'
        : this.running
          ? 'running'
          : !this.loaded
              ? 'loading'
              : 'paused'
    data.fps = this.fps.toFixed(1)
    data.frames = String(this.totalFrames)
    data.clarity = this.controller.clarity.toFixed(3)
    data.phase = fr.phase
    data.scan = String(fr.intervals.length)
    data.theme = this.themeTarget > 0.5 ? 'dark' : 'light'
    data.yaw = this.yaw.value.toFixed(3)
    data.pitch = this.pitch.value.toFixed(3)
    data.meshes = String(this.entries.length)
    data.webgl = this.renderer.capabilities.isWebGL2 ? 'webgl2' : 'webgl1'
    this.container.dataset.stats = JSON.stringify({
      state: data.state,
      fps: Number(data.fps),
      frames: this.totalFrames,
      clarity: Number(data.clarity),
      phase: data.phase,
      scanIntervals: fr.intervals.length,
      theme: data.theme,
      yaw: Number(data.yaw),
      pitch: Number(data.pitch),
      meshes: this.entries.length,
    })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    document.removeEventListener('visibilitychange', this.onVisibilityBound)
    window.removeEventListener('blur', this.onBlurBound)
    window.removeEventListener('focus', this.onFocusBound)
    const canvas = this.renderer.domElement
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound)
    canvas.removeEventListener('pointerdown', this.onPointerDownBound)
    canvas.removeEventListener('pointermove', this.onPointerMoveBound)
    canvas.removeEventListener('pointerup', this.onPointerUpBound)
    canvas.removeEventListener('pointercancel', this.onPointerUpBound)
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach(m => { m.dispose() })
      else material?.dispose()
    })
    this.labelTexture?.dispose()
    const env = this.scene.environment
    if (env) env.dispose()
    this.scene.environment = null
    this.controller.leave()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    canvas.remove()
    this.writeStats(decryptionFrame(-1))
  }
}
