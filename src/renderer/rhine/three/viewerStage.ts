import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import assemblyUrl from './assets/archive-assembly.glb'
import { damp, loadGlb } from './glb'
import { createArchiveLighting, themeEnvironment } from './lighting'
import { applyGlassClarity, prepareArchiveMaterial, type ArchiveUniforms } from './optics'
import { drawArchiveLabel, drawCoverSubstrate, loadCover, type ArchiveTrackInfo } from './label'

export const ASSEMBLY_PARTS = [
  { id: 'fasteners', label: '紧固件', en: 'FASTENERS', depth: 2.75 },
  { id: 'cover', label: '透明盖板', en: 'OPTICAL COVER', depth: 1.85 },
  { id: 'optical-lenses', label: '折射环组', en: 'REFRACTIVE RINGS', depth: 0.75 },
  { id: 'optical-core', label: '光学核心', en: 'OPTICAL CORE', depth: -0.15 },
  { id: 'substrate', label: '信息基板', en: 'SUBSTRATE', depth: -1.1 },
  { id: 'carrier', label: '背板与框架', en: 'CARRIER', depth: -2.05 },
] as const

const shortestAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const INITIAL_CAMERA = new THREE.Vector3(7.2, 3.8, 12)

/** Spherical camera interpolation — ported from RhineLabUI `viewer-camera.ts` (MIT). */
class ViewerCameraMotion {
  readonly focus = new THREE.Vector3()
  private readonly pose = new THREE.Spherical()
  private readonly desired = new THREE.Spherical()
  private readonly offset = new THREE.Vector3()
  private readonly resetFrom = new THREE.Spherical()
  private readonly resetFocus = new THREE.Vector3()
  private elapsed = 0
  resetting = false

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  snap(goal: THREE.PerspectiveCamera, target: THREE.Vector3) {
    this.resetting = false
    this.focus.copy(target)
    this.pose.setFromVector3(this.offset.copy(goal.position).sub(target))
    this.apply()
  }

  reset() {
    this.resetFrom.copy(this.pose)
    this.resetFocus.copy(this.focus)
    this.elapsed = 0
    this.resetting = true
  }

  interruptReset(goal: THREE.PerspectiveCamera, target: THREE.Vector3) {
    if (!this.resetting) return
    this.resetting = false
    goal.position.copy(this.camera.position)
    target.copy(this.focus)
    goal.lookAt(target)
  }

  update(goal: THREE.PerspectiveCamera, target: THREE.Vector3, dt: number, reduced = false) {
    if (reduced) {
      this.snap(goal, target)
      return
    }
    this.desired.setFromVector3(this.offset.copy(goal.position).sub(target))
    if (this.resetting) {
      this.elapsed += Math.max(0, dt)
      const t = Math.min(1, this.elapsed / 0.56)
      const p = 1 - Math.pow(1 - t, 3)
      this.focus.lerpVectors(this.resetFocus, target, p)
      this.interpolate(this.resetFrom, this.desired, p, p)
      if (t === 1) this.resetting = false
    } else {
      const pan = 1 - Math.exp(-13 * Math.max(0, dt))
      const orbit = 1 - Math.exp(-9 * Math.max(0, dt))
      const zoom = 1 - Math.exp(-15 * Math.max(0, dt))
      this.focus.lerp(target, pan)
      this.interpolate(this.pose, this.desired, orbit, zoom)
      if (this.focus.distanceToSquared(target) < 1e-10) this.focus.copy(target)
    }
    this.apply()
  }

  private interpolate(from: THREE.Spherical, to: THREE.Spherical, angle: number, radius: number) {
    this.pose.radius = Math.exp(THREE.MathUtils.lerp(Math.log(from.radius), Math.log(to.radius), radius))
    this.pose.phi = THREE.MathUtils.lerp(from.phi, to.phi, angle)
    this.pose.theta = from.theta + shortestAngle(to.theta - from.theta) * angle
    this.pose.makeSafe()
  }

  private apply() {
    this.camera.position.copy(this.offset.setFromSpherical(this.pose)).add(this.focus)
    this.camera.lookAt(this.focus)
  }
}

interface ViewerMeshEntry {
  mat: THREE.MeshPhysicalMaterial
  name: string
  uniforms: ArchiveUniforms
  themeAmount: { value: number }
}

export interface ViewerStageOptions {
  theme: 'light' | 'dark'
  label?: ArchiveTrackInfo
  onReady?: (stats: { meshes: number, parts: number }) => void
  onError?: (message: string) => void
  onContextLost?: () => void
}

/**
 * 360° archive assembly viewer: orbit / zoom / arrow-key pan, clear ↔ frosted
 * cover, six-part thickness-axis explode & reassemble, spherical reset.
 */
export class ArchiveViewerStage {
  private readonly container: HTMLElement
  private readonly options: ViewerStageOptions
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly controlCamera: THREE.PerspectiveCamera
  private readonly cameraMotion: ViewerCameraMotion
  private readonly controls: OrbitControls
  private model: THREE.Group | null = null
  private labelTexture: THREE.CanvasTexture | null = null
  private coverTexture: THREE.CanvasTexture | null = null
  private coverMaterial: THREE.MeshStandardMaterial | null = null
  private readonly coverLight = new THREE.Color('#ffffff')
  private readonly coverDark = new THREE.Color('#6f7a7d')
  private readonly groups = new Map<string, THREE.Group>()
  private entries: ViewerMeshEntry[] = []
  private readonly partDepths = new Map<string, number>()
  private clarity = { value: 1, velocity: 0 }
  private targetClarity = 1
  private spread = { value: 0, velocity: 0 }
  private targetSpread = 0
  private themeCurrent = 0
  private themeTarget = 0
  private running = false
  private loaded = false
  private disposed = false
  private contextLost = false
  private hiddenPaused = typeof document !== 'undefined' && document.visibilityState === 'hidden'
  private focusPaused = false
  private raf = 0
  private lastTime = 0
  private frameCount = 0
  private fpsAccum = 0
  private totalFrames = 0
  private fps = 0
  private width = 1
  private height = 1
  private resizeObserver: ResizeObserver | null = null
  private readonly reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private readonly onContextLostBound = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    this.syncRunning()
    this.options.onContextLost?.()
  }

  private readonly onVisibilityBound = () => {
    this.hiddenPaused = document.visibilityState === 'hidden'
    this.syncRunning()
  }

  private readonly onBlurBound = () => { this.focusPaused = true; this.syncRunning() }
  private readonly onFocusBound = () => { this.focusPaused = false; this.syncRunning() }
  private readonly onControlsStartBound = () => {
    this.cameraMotion.interruptReset(this.controlCamera, this.controls.target)
    this.controls.update()
  }

  constructor(container: HTMLElement, options: ViewerStageOptions) {
    this.container = container
    this.options = options
    this.themeTarget = options.theme === 'dark' ? 1 : 0
    this.themeCurrent = this.themeTarget
    this.width = Math.max(1, container.clientWidth)
    this.height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.setSize(this.width, this.height, false)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    const canvas = this.renderer.domElement
    canvas.className = 'rhine-viewer__canvas'
    canvas.tabIndex = 0
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.style.touchAction = 'none'
    container.appendChild(canvas)
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#eae5e1')
    this.scene.fog = new THREE.Fog('#eae5e1', 13.5, 26.5)
    createArchiveLighting(this.renderer, this.scene)
    this.camera = new THREE.PerspectiveCamera(34, this.width / this.height, 0.3, 120)
    this.camera.position.copy(INITIAL_CAMERA)
    this.controlCamera = this.camera.clone()
    this.cameraMotion = new ViewerCameraMotion(this.camera)
    this.controls = new OrbitControls(this.controlCamera, canvas)
    this.controls.enableDamping = false
    this.controls.rotateSpeed = 0.65
    this.controls.zoomSpeed = 0.7
    this.controls.panSpeed = 0.7
    this.controls.minDistance = 5
    this.controls.maxDistance = 28
    this.controls.maxTargetRadius = 5
    this.controls.screenSpacePanning = true
    this.controls.touches.ONE = THREE.TOUCH.ROTATE
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN
    this.controls.enabled = false
    this.controls.update()
    this.cameraMotion.snap(this.controlCamera, this.controls.target)
    this.controls.addEventListener('start', this.onControlsStartBound)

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
      const gltf = await loadGlb(assemblyUrl)
      if (this.disposed) return
      gltf.scene.updateMatrixWorld(true)
      const model = new THREE.Group()
      model.name = 'ArchiveAssembly'
      for (const part of ASSEMBLY_PARTS) {
        const group = new THREE.Group()
        group.name = part.id
        this.groups.set(part.id, group)
        this.partDepths.set(part.id, part.depth)
        model.add(group)
      }
      gltf.scene.traverse((object) => {
        const source = object as THREE.Mesh
        if (!(source as unknown as { isMesh?: boolean }).isMesh) return
        const sourceMat = (Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshStandardMaterial
        if (!sourceMat) return
        const parts = source.name ? source.name.split('__') : []
        const partId = parts.length > 1 ? parts[0] : 'cover'
        const rawMat = sourceMat.name ? sourceMat.name : (parts[1] ?? source.name)
        const name = rawMat.replace(/\.\d+$/, '')
        const geometry = source.geometry.clone()
        geometry.applyMatrix4(source.matrixWorld)
        const prepared = prepareArchiveMaterial(sourceMat, name)
        const mesh = new THREE.Mesh(geometry, prepared.mat)
        mesh.name = name
        mesh.receiveShadow = true
        if (prepared.mat.userData.opticalOrder) mesh.renderOrder = prepared.mat.userData.opticalOrder as number
        ;(this.groups.get(partId) ?? this.groups.get('cover'))?.add(mesh)
        this.entries.push({
          mat: prepared.mat,
          name,
          uniforms: { clarity: prepared.clarity, quality: prepared.quality },
          themeAmount: prepared.themeAmount,
        })
      })
      model.position.set(0, -1.85, -0.06)
      if (this.options.label) {
        this.attachLabel(model, this.options.label)
        this.attachCoverSubstrate(model, this.options.label)
      }
      this.scene.add(model)
      this.model = model
      this.loaded = true
      this.controls.enabled = true
      this.applySurface()
      this.applySpread()
      this.options.onReady?.({ meshes: this.entries.length, parts: this.groups.size })
      this.start()
    } catch (error) {
      this.container.dataset.state = 'error'
      const message = error instanceof Error ? error.message : String(error)
      this.options.onError?.(message)
      console.error('[rhine] viewer load failed', error)
    }
  }

  private attachLabel(model: THREE.Group, info: ArchiveTrackInfo) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 440
    drawArchiveLabel(canvas, info)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.labelTexture = texture
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.99, 0.425), mat)
    plane.position.set(-1.36, 3.04, 0.255)
    plane.renderOrder = 12
    plane.name = 'RhineViewerLabelPlane'
    ;(this.groups.get('cover') ?? model).add(plane)
    void loadCover(info.coverUrl).then((image) => {
      if (this.disposed || !image) return
      drawArchiveLabel(canvas, info, image)
      texture.needsUpdate = true
    })
  }

  /**
   * Album-cover substrate inside the assembly. Added to the `substrate` group so
   * it separates with the information plate when exploded. Sits in front of the
   * diffuser/ceramic back plate and behind every optical ring surface.
   */
  private attachCoverSubstrate(model: THREE.Group, info: ArchiveTrackInfo) {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 736
    drawCoverSubstrate(canvas, info)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.coverTexture = texture
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0,
      side: THREE.FrontSide,
    })
    this.coverMaterial = mat
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.34, 3.12), mat)
    plane.position.set(0, 1.86, -0.004)
    plane.name = 'RhineViewerCoverSubstrate'
    plane.receiveShadow = true
    ;(this.groups.get('substrate') ?? model).add(plane)
    void loadCover(info.coverUrl).then((image) => {
      if (this.disposed || !this.coverTexture) return
      drawCoverSubstrate(canvas, info, image)
      this.coverTexture.needsUpdate = true
    })
  }

  start() {
    this.syncRunning()
  }

  stop() {
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.writeStats()
  }

  setTheme(theme: 'light' | 'dark') {
    this.themeTarget = theme === 'dark' ? 1 : 0
  }

  setSurface(clear: boolean) {
    this.targetClarity = clear ? 1 : 0
    if (this.reduced()) this.clarity = { value: this.targetClarity, velocity: 0 }
    this.writeStats()
  }

  setExploded(exploded: boolean) {
    this.targetSpread = exploded ? 1 : 0
    if (this.reduced()) this.spread = { value: this.targetSpread, velocity: 0 }
    this.writeStats()
  }

  resetView(animated = true) {
    this.controls.enabled = false
    this.controls.update()
    this.controls.target.set(0, 0, 0)
    this.controlCamera.position.copy(INITIAL_CAMERA)
    this.controls.update()
    if (animated && !this.reduced()) this.cameraMotion.reset()
    else this.cameraMotion.snap(this.controlCamera, this.controls.target)
    this.controls.enabled = this.loaded && !this.disposed
    this.cameraMotion.update(this.controlCamera, this.controls.target, 1 / 60, !animated)
    this.writeStats()
  }

  panByKey(key: string) {
    if (!this.loaded) return
    this.cameraMotion.interruptReset(this.controlCamera, this.controls.target)
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1)
    const delta = new THREE.Vector3()
    const step = this.controlCamera.position.distanceTo(this.controls.target) * 0.025
    if (key === 'ArrowLeft') delta.addScaledVector(right, -step)
    if (key === 'ArrowRight') delta.addScaledVector(right, step)
    if (key === 'ArrowUp') delta.addScaledVector(up, step)
    if (key === 'ArrowDown') delta.addScaledVector(up, -step)
    const previous = this.controls.target.clone()
    this.controls.target.add(delta)
    this.controls.target.clampLength(0, this.controls.maxTargetRadius)
    this.controlCamera.position.add(this.controls.target.clone().sub(previous))
    this.controls.update()
  }

  zoomByKey(key: string) {
    if (!this.loaded) return
    this.cameraMotion.interruptReset(this.controlCamera, this.controls.target)
    const distance = this.controlCamera.position.distanceTo(this.controls.target)
    const next = THREE.MathUtils.clamp(distance * (key === '-' ? 1.12 : 1 / 1.12), 5, 28)
    this.controlCamera.position.sub(this.controls.target).multiplyScalar(next / distance).add(this.controls.target)
    this.controls.update()
  }

  private syncRunning() {
    const shouldRun = this.loaded && !this.hiddenPaused && !this.focusPaused && !this.contextLost && !this.disposed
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
    this.camera.updateProjectionMatrix()
    this.controlCamera.aspect = this.camera.aspect
    this.controlCamera.updateProjectionMatrix()
  }

  private applySurface() {
    for (const entry of this.entries) {
      if (entry.uniforms.clarity.value !== this.clarity.value) {
        entry.uniforms.clarity.value = this.clarity.value
        applyGlassClarity(entry.mat, entry.name, this.clarity.value)
      }
    }
  }

  private applySpread() {
    for (const [id, group] of this.groups) {
      group.position.z = (this.partDepths.get(id) ?? 0) * this.spread.value
    }
  }

  private readonly tick = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.tick)
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
    this.lastTime = now

    if (Math.abs(this.themeCurrent - this.themeTarget) > 0.001) {
      this.themeCurrent += (this.themeTarget - this.themeCurrent) * (1 - Math.exp(-7 * dt))
    } else {
      this.themeCurrent = this.themeTarget
    }
    themeEnvironment(this.scene, this.renderer, this.themeCurrent)
    for (const entry of this.entries) entry.themeAmount.value = this.themeCurrent
    this.coverMaterial?.color.copy(this.coverLight).lerp(this.coverDark, this.themeCurrent)

    damp(this.clarity, this.targetClarity, 8, dt)
    if (Math.abs(this.clarity.value - this.targetClarity) < 0.0001 && Math.abs(this.clarity.velocity) < 0.001) {
      this.clarity = { value: this.targetClarity, velocity: 0 }
    }
    if (this.reduced()) this.spread = { value: this.targetSpread, velocity: 0 }
    else damp(this.spread, this.targetSpread, 5.5, dt)
    if (Math.abs(this.spread.value - this.targetSpread) < 0.0001 && Math.abs(this.spread.velocity) < 0.001) {
      this.spread = { value: this.targetSpread, velocity: 0 }
    }
    this.applySurface()
    this.applySpread()

    this.controls.update()
    this.cameraMotion.update(this.controlCamera, this.controls.target, dt, this.reduced())
    const fog = this.scene.fog as THREE.Fog
    const objectDistance = this.camera.position.length()
    fog.near = Math.max(0, objectDistance - 1)
    fog.far = objectDistance + 12

    this.renderer.render(this.scene, this.camera)
    this.totalFrames++
    this.frameCount++
    this.fpsAccum += dt
    if (this.fpsAccum >= 0.5) {
      this.fps = this.frameCount / this.fpsAccum
      this.frameCount = 0
      this.fpsAccum = 0
    }
    this.writeStats()
  }

  private writeStats() {
    const data = this.container.dataset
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
    data.clarity = this.clarity.value.toFixed(3)
    data.spread = this.spread.value.toFixed(3)
    data.targetSpread = this.targetSpread.toFixed(0)
    data.targetClarity = this.targetClarity.toFixed(0)
    data.theme = this.themeTarget > 0.5 ? 'dark' : 'light'
    data.parts = String(this.groups.size)
    data.meshes = String(this.entries.length)
    data.stats = JSON.stringify({
      state: data.state,
      fps: Number(this.fps.toFixed(1)),
      frames: this.totalFrames,
      clarity: Number(this.clarity.value.toFixed(3)),
      targetClarity: this.targetClarity,
      spread: Number(this.spread.value.toFixed(3)),
      targetSpread: this.targetSpread,
      distance: Number(this.camera.position.distanceTo(this.cameraMotion.focus).toFixed(3)),
      resetting: this.cameraMotion.resetting,
      azimuth: Number(this.controls.getAzimuthalAngle().toFixed(3)),
      polar: Number(this.controls.getPolarAngle().toFixed(3)),
      parts: [...this.groups].map(([id, group]) => ({ id, z: Number(group.position.z.toFixed(3)), meshes: group.children.length })),
    })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.running = false
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    document.removeEventListener('visibilitychange', this.onVisibilityBound)
    window.removeEventListener('blur', this.onBlurBound)
    window.removeEventListener('focus', this.onFocusBound)
    const canvas = this.renderer.domElement
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound)
    this.controls.removeEventListener('start', this.onControlsStartBound)
    this.controls.dispose()
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach(m => { m.dispose() })
      else material?.dispose()
    })
    const env = this.scene.environment
    if (env) env.dispose()
    this.scene.environment = null
    this.labelTexture?.dispose()
    this.labelTexture = null
    this.coverTexture?.dispose()
    this.coverTexture = null
    this.coverMaterial?.dispose()
    this.coverMaterial = null
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    canvas.remove()
    this.groups.clear()
    this.entries = []
    this.model = null
    this.writeStats()
  }
}
