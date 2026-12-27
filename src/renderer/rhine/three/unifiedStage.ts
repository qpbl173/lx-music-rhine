import * as THREE from 'three'
import cassetteUrl from './assets/archive-cassette.glb'
import { damp, loadGlb } from './glb'
import { createArchiveLighting, themeEnvironment } from './lighting'
import { applyGlassClarity, prepareArchiveMaterial, type ArchiveUniforms } from './optics'
import {
  DecryptionController,
  SCAN_CORNERS,
  SCAN_FROM,
  SCAN_TO,
  type DecryptionFrame,
} from './decryption'
import { drawArchiveLabel, drawCoverSubstrate, loadCover, type ArchiveTrackInfo } from './label'
import { emitStageAnchor, type DetailOverlayRefs } from '../stageBridge'

// -----------------------------------------------------------------------------
// Phase 3B — persistent unified stage.
//
// One WebGL context, one scene, one camera drives both:
//   • overview — 5 × 8 looping archive array in long-lens perspective
//   • detail   — the selected box lifts 0.4 → 4.05 world units and the same
//                camera pushes in while the rest of the array sinks away.
//
// Motion constants (settling wave, baseline selection wave, idle 8s + 13s
// breathing, column bell, 4.2 lift damping, 7 rad/s alignment) are ported from
// RhineLabUI `motion.ts` / `scene.ts` (MIT, LBEILC).
// -----------------------------------------------------------------------------

const LANES = 5
const ROWS = 8
const COLUMN_SPACING = 5.2
const ROW_SPACING = 0.62
const REVEAL_LIFT = 0.4
const INSPECTION_LIFT = 4.05
const OVERVIEW_DISTANCE = 71
const OVERVIEW_FOV = 12
const DETAIL_FOV = 24
const OVERVIEW_DIR = new THREE.Vector3(-0.81, 0.326, 0.487).normalize()
const DETAIL_DIR = new THREE.Vector3(-0.277, 0.238, 0.931).normalize()
const FOCUS_RATE = 4.2
const RAIL_RATE = 5.8
const DETAIL_LERP_RATE = 5
const ALIGNMENT_EPSILON = 0.008
const LABEL_Z = 0.255

interface ArraySurfaceDef {
  name: string
  light: string
  dark: string
  roughness: number
  metalness: number
  shadow: boolean
}

const ARRAY_SURFACES: ArraySurfaceDef[] = [
  { name: 'Frosted_Polymer', light: '#e3dcd2', dark: '#4d595e', roughness: 0.58, metalness: 0.04, shadow: true },
  { name: 'Ivory_Edges', light: '#d2c8bb', dark: '#3e4a4f', roughness: 0.42, metalness: 0.1, shadow: true },
  { name: 'Optical_Diffuser', light: '#bfb3a4', dark: '#1d282d', roughness: 0.5, metalness: 0.22, shadow: false },
  { name: 'Titanium_Fasteners', light: '#b7a999', dark: '#aeb7b9', roughness: 0.36, metalness: 0.55, shadow: false },
  { name: 'Index_Inlay', light: '#cbb592', dark: '#c6a36b', roughness: 0.4, metalness: 0.45, shadow: false },
  { name: 'Printed_Label', light: '#f3eee5', dark: '#303a3e', roughness: 0.88, metalness: 0, shadow: false },
  { name: 'Optical_Film', light: '#d6ccbf', dark: '#4c585d', roughness: 0.3, metalness: 0.18, shadow: false },
]

interface MeshEntry {
  mesh: THREE.Mesh
  mat: THREE.MeshPhysicalMaterial
  name: string
  uniforms: ArchiveUniforms
  themeAmount: { value: number }
}

interface ArrayMaterialEntry {
  mat: THREE.MeshStandardMaterial
  light: THREE.Color
  dark: THREE.Color
}

interface SelectionPulse {
  lane: number
  row: number
  time: number
}

interface ScalarSpring { value: number, velocity: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const x = clamp01(t)
  return x * x * x * (10 + x * (-15 + x * 6))
}
const bell = (x: number, width: number) => Math.exp(-0.5 * (x / width) ** 2)
const nearestOccurrence = (index: number, center: number, period: number) => index + Math.round((center - index) / period) * period
const wrapIndex = (value: number, period: number) => ((value % period) + period) % period
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Ported from RhineLabUI `motion.ts`: persistent ridge around the selected file. */
function settlingWave(distance: number, time: number) {
  const age = time - 25.05 - Math.abs(distance) * 0.065
  const envelope = Math.max(-0.42, 2.15 - 0.17 * (Math.sqrt(distance * distance + 1) - 1))
  const rise = smooth(age / 0.62)
  const ring = age > 0 ? Math.sin(age * 5.1) * Math.exp(-age * 1.3) : 0
  return envelope * (rise + 0.18 * ring * smooth(age / 0.16))
}

/** Ported from RhineLabUI `motion.ts`: signed decaying ripple after selection. */
function baselineSelectionWave(distance: number, age: number) {
  if (age < 0 || age > 3.2) return 0
  return (
    0.8 *
    smooth(age / 0.2) *
    Math.exp(-age * 1.15) *
    Math.cos((distance - age * 8) * 0.58) *
    bell(distance - age * 8, 3.4)
  )
}

function rippleEnvelope(distance: number, age: number) {
  return smooth(distance / 2.5) * Math.max(0, Math.cos((distance - age * 8) * 0.58))
}

function columnStrength(lane: number, focus: number, progress = 1) {
  const selected = 0.25 + 0.75 * bell(lane - focus, 0.55)
  return 1 + (selected - 1) * smooth(progress)
}

/** Ported from RhineLabUI `motion.ts`: quiet 8s + 13s dual-period breathing. */
function idleWave(row: number, lane: number, time: number) {
  return (
    0.075 * Math.sin((time * Math.PI * 2) / 8 + row * 0.3 - lane * 0.45) +
    0.027 * Math.sin((time * Math.PI * 2) / 13 - row * 0.17 + lane * 0.3)
  )
}

export interface UnifiedStageOptions {
  theme: 'light' | 'dark'
  track: ArchiveTrackInfo
  initialLane?: number
  initialRow?: number
  onReady?: (stats: { meshes: number, cards: number }) => void
  onContextLost?: () => void
  onError?: (message: string) => void
  onSelectCell?: (lane: number, row: number) => void
  onActivateCell?: (lane: number, row: number) => void
  onFrame?: (frame: DecryptionFrame, clarity: number, detail: number) => void
}

export class RhineUnifiedStage {
  private readonly container: HTMLElement
  private readonly options: UnifiedStageOptions
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly keyLight: THREE.DirectionalLight
  private readonly floor: THREE.Mesh
  private readonly arrayGroup = new THREE.Group()
  private readonly hero = new THREE.Group()
  private readonly arrayMeshes: THREE.InstancedMesh[] = []
  private readonly arrayMaterials: ArrayMaterialEntry[] = []
  private heroHitMeshes: THREE.Mesh[] = []
  private readonly entries: MeshEntry[] = []
  private readonly controller = new DecryptionController()

  private readonly heroCanvas = document.createElement('canvas')
  private readonly labelCanvas = document.createElement('canvas')
  private labelTexture: THREE.CanvasTexture | null = null
  private labelMat: THREE.MeshBasicMaterial | null = null
  private labelPlane: THREE.Mesh | null = null
  private coverTexture: THREE.CanvasTexture | null = null
  private coverMaterial: THREE.MeshStandardMaterial | null = null
  private coverMesh: THREE.Mesh | null = null
  private readonly coverLight = new THREE.Color('#ffffff')
  private readonly coverDark = new THREE.Color('#6f7a7d')

  private info: ArchiveTrackInfo
  private coverToken = 0
  private mode: 'overview' | 'detail' = 'overview'
  private loaded = false
  private active = false
  private disposed = false
  private running = false
  private externalPaused = false
  private hiddenPaused = typeof document !== 'undefined' && document.visibilityState === 'hidden'
  private focusPaused = false
  private contextLost = false
  private raf = 0
  private lastTime = 0
  private simTime = 0
  private totalFrames = 0
  private frameCount = 0
  private fpsAccum = 0
  private fps = 0
  private statClock = 0
  private width = 1
  private height = 1
  private themeCurrent = 0
  private themeTarget = 0
  private lastClarity = -1
  private lastShadowExtent = -1
  private anchorVisible = false
  private overlayViewW = 0
  private overlayViewH = 0

  // Rail & lift state ---------------------------------------------------------
  private readonly selLane: ScalarSpring
  private readonly selRow: ScalarSpring
  private targetLane: number
  private targetRow: number
  private readonly lift: ScalarSpring = { value: REVEAL_LIFT, velocity: 0 }
  private readonly detail: ScalarSpring = { value: 0, velocity: 0 }
  private readonly idleGain: ScalarSpring = { value: 0, velocity: 0 }
  private pulses: SelectionPulse[] = []
  private lastInteraction = 0
  private returnHolding = false

  // Detail drag rotation ------------------------------------------------------
  private readonly yaw: ScalarSpring = { value: 0, velocity: 0 }
  private readonly pitch: ScalarSpring = { value: 0, velocity: 0 }
  private targetYaw = 0
  private targetPitch = 0
  private yawFling = 0
  private pitchFling = 0
  private dragging = false
  private dragPointer = 0
  private lastPX = 0
  private lastPY = 0
  private lastMoveTime = 0
  private downX = 0
  private downY = 0
  private downMoved = false
  private downInLeft = false
  private lastPickTime = 0
  private lastPickKey = ''
  private hoverClock = 0

  // Overlay / scratch ---------------------------------------------------------
  private overlay: DetailOverlayRefs | null = null
  private readonly tmpVec = new THREE.Vector3()
  private readonly tmpVec2 = new THREE.Vector3()
  private readonly camPos = new THREE.Vector3()
  private readonly camAim = new THREE.Vector3()
  private readonly ovAim = new THREE.Vector3()
  private readonly ovPos = new THREE.Vector3()
  private readonly detAim = new THREE.Vector3()
  private readonly detPos = new THREE.Vector3()
  private readonly heroCenter = new THREE.Vector3()
  private readonly rightVec = new THREE.Vector3()
  private readonly upVec = new THREE.Vector3(0, 1, 0)
  private readonly viewDir = new THREE.Vector3()
  private readonly dummy = new THREE.Object3D()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointerNdc = new THREE.Vector2()
  private readonly geometrySet = new Set<THREE.BufferGeometry>()
  private readonly materialSet = new Set<THREE.Material>()
  private readonly textureSet = new Set<THREE.Texture>()
  private resizeObserver: ResizeObserver | null = null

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
  private readonly onPointerDownBound = (event: PointerEvent) => { this.onPointerDown(event) }
  private readonly onPointerMoveBound = (event: PointerEvent) => { this.onPointerMove(event) }
  private readonly onPointerUpBound = (event: PointerEvent) => { this.onPointerUp(event) }
  private readonly onPointerCancelBound = (event: PointerEvent) => { this.onPointerCancel(event) }

  constructor(container: HTMLElement, options: UnifiedStageOptions) {
    this.container = container
    this.options = options
    this.info = options.track
    const initLane = wrapIndex(options.initialLane ?? 2, LANES)
    const initRow = wrapIndex(options.initialRow ?? 2, ROWS)
    this.targetLane = initLane
    this.targetRow = initRow
    this.selLane = { value: initLane, velocity: 0 }
    this.selRow = { value: initRow, velocity: 0 }

    this.themeTarget = options.theme === 'dark' ? 1 : 0
    this.themeCurrent = this.themeTarget
    this.width = Math.max(1, container.clientWidth)
    this.height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.setSize(this.width, this.height, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    const canvas = this.renderer.domElement
    canvas.className = 'rhine-unified__canvas'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.style.touchAction = 'none'
    container.appendChild(canvas)
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false)
    canvas.addEventListener('pointerdown', this.onPointerDownBound)
    canvas.addEventListener('pointermove', this.onPointerMoveBound)
    canvas.addEventListener('pointerup', this.onPointerUpBound)
    canvas.addEventListener('pointercancel', this.onPointerCancelBound)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#eae5e1')
    this.scene.fog = new THREE.Fog('#eae5e1', 72, 104)
    this.camera = new THREE.PerspectiveCamera(OVERVIEW_FOV, this.width / this.height, 0.5, 180)

    this.keyLight = createArchiveLighting(this.renderer, this.scene)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(2048, 2048)
    this.keyLight.shadow.bias = -0.0005
    this.keyLight.shadow.normalBias = 0.03
    this.keyLight.shadow.camera.near = 1
    this.keyLight.shadow.camera.far = 52
    this.scene.add(this.keyLight.target)

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: '#d8cbc0', roughness: 0.96, metalness: 0 }),
    )
    this.floor.name = 'archive-floor'
    this.floor.rotation.x = -Math.PI / 2
    this.floor.position.y = -2.3
    this.floor.receiveShadow = true
    this.scene.add(this.floor)

    this.arrayGroup.name = 'archive-array'
    this.scene.add(this.arrayGroup)
    this.hero.name = 'archive-hero'
    this.scene.add(this.hero)

    this.heroCanvas.width = 1024
    this.heroCanvas.height = 736
    this.labelCanvas.width = 1024
    this.labelCanvas.height = 440
    drawArchiveLabel(this.labelCanvas, this.info)
    drawCoverSubstrate(this.heroCanvas, this.info)

    this.resizeObserver = new ResizeObserver(() => { this.resize() })
    this.resizeObserver.observe(container)
    document.addEventListener('visibilitychange', this.onVisibilityBound)
    window.addEventListener('blur', this.onBlurBound)
    window.addEventListener('focus', this.onFocusBound)

    this.resize()
    this.applyTheme(this.themeTarget)
    this.writeStats()
  }

  // ---------------------------------------------------------------------------
  // Loading
  // ---------------------------------------------------------------------------

  async load() {
    try {
      const gltf = await loadGlb(cassetteUrl)
      if (this.disposed) return
      gltf.scene.updateMatrixWorld(true)

      const arrayGeometries = new Map<string, THREE.BufferGeometry>()
      const heroMaterialBySurface = new Map<string, THREE.MeshPhysicalMaterial>()
      const surfaceLookup = new Map(ARRAY_SURFACES.map(def => [def.name, def]))

      gltf.scene.traverse((object) => {
        const source = object as THREE.Mesh
        if (!(source as unknown as { isMesh?: boolean }).isMesh) return
        const sourceMat = (Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshStandardMaterial
        if (!sourceMat) return
        // GLTFLoader sanitizes node names; material names keep the original `.025` suffix.
        const rawMat = sourceMat.name ? sourceMat.name : source.name.replace(/^.*__/, '')
        const name = rawMat.replace(/\.\d+$/, '')

        const heroGeometry = source.geometry.clone()
        heroGeometry.applyMatrix4(source.matrixWorld)
        const prepared = prepareArchiveMaterial(sourceMat, name)
        const mesh = new THREE.Mesh(heroGeometry, prepared.mat)
        mesh.name = name
        mesh.userData.surface = name
        mesh.castShadow = name === 'Optical_Diffuser' || name === 'Ivory_Edges'
        mesh.receiveShadow = true
        if (prepared.mat.userData.opticalOrder) mesh.renderOrder = prepared.mat.userData.opticalOrder as number
        this.hero.add(mesh)
        this.geometrySet.add(heroGeometry)
        this.materialSet.add(prepared.mat)
        if (name === 'Frosted_Polymer' || name === 'Ivory_Edges') {
          mesh.userData.isHero = true
          this.heroHitMeshes.push(mesh)
        }
        heroMaterialBySurface.set(name, prepared.mat)
        this.entries.push({
          mesh,
          mat: prepared.mat,
          name,
          uniforms: { clarity: prepared.clarity, quality: prepared.quality },
          themeAmount: prepared.themeAmount,
        })

        // Lightweight instanced card geometry for the 40-slot overview array.
        if (surfaceLookup.has(name) && !arrayGeometries.has(name)) {
          const arrayGeometry = source.geometry.clone()
          arrayGeometry.applyMatrix4(source.matrixWorld)
          arrayGeometries.set(name, arrayGeometry)
          this.geometrySet.add(arrayGeometry)
        }
      })
      void heroMaterialBySurface

      this.addHeroOverlays()
      this.buildArray(arrayGeometries, surfaceLookup)
      this.loaded = true
      this.controller.finish()
      this.lastClarity = -1
      this.applyClarity(1)
      this.updateArray()
      const fieldHero = this.computeField(this.targetLane, this.targetRow)
      this.hero.position.set(0, fieldHero + this.lift.value, 0)
      this.hero.updateMatrixWorld(true)
      this.updateCamera()
      this.updateLight()
      this.sizeOverlayViewBox()
      this.renderer.render(this.scene, this.camera)
      this.writeStats()
      this.options.onReady?.({ meshes: this.entries.length, cards: LANES * ROWS })
      this.syncRunning()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.container.dataset.state = 'error'
      this.container.dataset.error = message
      console.error('[rhine] unified stage load failed', error)
      this.options.onError?.(message)
    }
  }

  private addHeroOverlays() {
    this.labelTexture = new THREE.CanvasTexture(this.labelCanvas)
    this.labelTexture.colorSpace = THREE.SRGBColorSpace
    this.labelTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.textureSet.add(this.labelTexture)
    this.labelMat = new THREE.MeshBasicMaterial({
      map: this.labelTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    this.materialSet.add(this.labelMat)
    const labelGeometry = new THREE.PlaneGeometry(0.99, 0.425)
    this.geometrySet.add(labelGeometry)
    this.labelPlane = new THREE.Mesh(labelGeometry, this.labelMat)
    this.labelPlane.position.set(-1.36, 3.04, LABEL_Z)
    this.labelPlane.renderOrder = 12
    this.labelPlane.name = 'RhineHeroLabelPlane'
    this.hero.add(this.labelPlane)

    this.coverTexture = new THREE.CanvasTexture(this.heroCanvas)
    this.coverTexture.colorSpace = THREE.SRGBColorSpace
    this.coverTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.textureSet.add(this.coverTexture)
    this.coverMaterial = new THREE.MeshStandardMaterial({
      map: this.coverTexture,
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0,
      side: THREE.FrontSide,
    })
    this.materialSet.add(this.coverMaterial)
    const coverGeometry = new THREE.PlaneGeometry(4.34, 3.12)
    this.geometrySet.add(coverGeometry)
    this.coverMesh = new THREE.Mesh(coverGeometry, this.coverMaterial)
    this.coverMesh.position.set(0, 1.86, -0.002)
    this.coverMesh.receiveShadow = true
    this.coverMesh.name = 'RhineHeroCoverSubstrate'
    this.hero.add(this.coverMesh)
  }

  private buildArray(geometries: Map<string, THREE.BufferGeometry>, lookup: Map<string, ArraySurfaceDef>) {
    const count = LANES * ROWS
    geometries.forEach((geometry, name) => {
      const def = lookup.get(name)
      if (!def) return
      const light = new THREE.Color(def.light)
      const dark = new THREE.Color(def.dark)
      const mat = new THREE.MeshStandardMaterial({
        color: light.clone(),
        roughness: def.roughness,
        metalness: def.metalness,
        envMapIntensity: 0.45,
        side: THREE.FrontSide,
      })
      const mesh = new THREE.InstancedMesh(geometry, mat, count)
      mesh.name = `array-${name}`
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = def.shadow
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      this.arrayGroup.add(mesh)
      this.arrayMeshes.push(mesh)
      this.arrayMaterials.push({ mat, light, dark })
      this.materialSet.add(mat)
    })
    void count
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  start() {
    this.active = true
    this.syncRunning()
  }

  stop() {
    this.active = false
    this.syncRunning()
  }

  setPaused(paused: boolean) {
    this.externalPaused = paused
    this.syncRunning()
  }

  isReady() {
    return this.loaded && !this.disposed && !this.contextLost
  }

  setTheme(theme: 'light' | 'dark') {
    this.themeTarget = theme === 'dark' ? 1 : 0
    if (!this.running) {
      this.themeCurrent = this.themeTarget
      this.applyTheme(this.themeCurrent)
      this.writeStats()
    }
  }

  setMode(mode: 'overview' | 'detail') {
    if (mode === this.mode) return
    this.lastInteraction = this.simTime
    this.idleGain.velocity = 0
    if (mode === 'detail') {
      this.mode = 'detail'
      this.returnHolding = false
      this.targetYaw = 0
      this.targetPitch = 0
      this.yawFling = 0
      this.pitchFling = 0
      this.controller.restart()
      this.lastClarity = -1
    } else {
      this.mode = 'overview'
      this.controller.finish()
      this.lastClarity = -1
      this.applyClarity(1)
      this.targetYaw = 0
      this.targetPitch = 0
      this.yawFling = 0
      this.pitchFling = 0
      this.returnHolding = this.lift.value > 1.05 || Math.abs(this.yaw.value) > ALIGNMENT_EPSILON
    }
    this.syncRunning()
    this.writeStats()
  }

  restartDecryption() {
    this.controller.restart()
    this.lastClarity = -1
  }

  setHeroTrack(info: ArchiveTrackInfo) {
    this.info = info
    this.drawHeroArt(null)
    const token = ++this.coverToken
    void loadCover(info.coverUrl).then((image) => {
      if (this.disposed || token !== this.coverToken || !image) return
      this.drawHeroArt(image)
    })
  }

  /** Selects a cell using the nearest loop occurrence (shortest rail travel). */
  setSelection(lane: number, row: number) {
    const laneNorm = wrapIndex(lane, LANES)
    const rowNorm = wrapIndex(row, ROWS)
    const nextLane = nearestOccurrence(laneNorm, this.targetLane, LANES)
    const nextRow = nearestOccurrence(rowNorm, this.targetRow, ROWS)
    if (nextLane === this.targetLane && nextRow === this.targetRow) return
    this.targetLane = nextLane
    this.targetRow = nextRow
    this.lastInteraction = this.simTime
    this.idleGain.velocity = 0
    this.pulses.push({ lane: nextLane, row: nextRow, time: this.simTime })
    if (this.pulses.length > 8) this.pulses.shift()
    this.writeStats()
  }

  setDetailOverlay(overlay: DetailOverlayRefs | null) {
    if (this.overlay?.root && this.overlay.root !== overlay?.root) this.overlay.root.style.opacity = '0'
    this.overlay = overlay
    this.overlayViewW = 0
    this.overlayViewH = 0
    if (!overlay?.root) {
      if (this.anchorVisible) {
        this.anchorVisible = false
        emitStageAnchor(null)
      }
      return
    }
    this.sizeOverlayViewBox()
  }

  /** Drag hooks usable by DOM overlays when needed. */
  dragStart(clientX: number, clientY: number) {
    if (this.mode !== 'detail') return false
    this.dragging = true
    this.lastPX = clientX
    this.lastPY = clientY
    this.lastMoveTime = performance.now()
    this.yawFling = 0
    this.pitchFling = 0
    return true
  }

  dragMove(clientX: number, clientY: number) {
    if (!this.dragging) return
    this.applyDrag(clientX, clientY)
  }

  dragEnd() {
    this.dragging = false
  }

  // ---------------------------------------------------------------------------
  // Frame loop
  // ---------------------------------------------------------------------------

  private syncRunning() {
    const shouldRun = this.active && this.loaded && !this.externalPaused && !this.hiddenPaused && !this.focusPaused && !this.contextLost && !this.disposed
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
    this.sizeOverlayViewBox()
  }

  private readonly tick = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.tick)
    const reduced = reducedMotion()
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
    this.lastTime = now
    this.simTime += dt

    // Theme crossfade ---------------------------------------------------------
    if (Math.abs(this.themeCurrent - this.themeTarget) > 0.001) {
      this.themeCurrent += (this.themeTarget - this.themeCurrent) * (1 - Math.exp(-7 * dt))
    } else this.themeCurrent = this.themeTarget
    this.applyTheme(this.themeCurrent)

    // Idle breathing gate -----------------------------------------------------
    const idleTarget = this.mode === 'overview' && !reduced && this.simTime - this.lastInteraction > 2.5 ? 1 : 0
    if (reduced) {
      this.idleGain.value = 0
      this.idleGain.velocity = 0
    } else {
      damp(this.idleGain, idleTarget, 1.4, dt)
    }

    // Rails -------------------------------------------------------------------
    if (reduced) {
      this.selLane.value = this.targetLane
      this.selLane.velocity = 0
      this.selRow.value = this.targetRow
      this.selRow.velocity = 0
    } else {
      damp(this.selLane, this.targetLane, RAIL_RATE, dt)
      damp(this.selRow, this.targetRow, RAIL_RATE, dt)
      if (Math.abs(this.selLane.value - this.targetLane) < 0.0002 && Math.abs(this.selLane.velocity) < 0.001) {
        this.selLane.value = this.targetLane
        this.selLane.velocity = 0
      }
      if (Math.abs(this.selRow.value - this.targetRow) < 0.0002 && Math.abs(this.selRow.velocity) < 0.001) {
        this.selRow.value = this.targetRow
        this.selRow.velocity = 0
      }
    }
    // Prune finished pulses
    if (this.pulses.length) this.pulses = this.pulses.filter(p => this.simTime - p.time <= 3.2)

    // Rotation (detail drag + inertia + spring back; exit alignment) ----------
    if (this.mode === 'detail') {
      if (!this.dragging) {
        const decay = Math.exp(-3.4 * dt)
        this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + this.yawFling * dt, -0.95, 0.95)
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + this.pitchFling * dt, -0.36, 0.36)
        this.yawFling *= decay
        this.pitchFling *= decay
        const back = 1 - Math.exp(-2.6 * dt)
        this.targetYaw += -this.targetYaw * back
        this.targetPitch += -this.targetPitch * back
      }
      if (reduced) {
        this.targetYaw = 0
        this.targetPitch = 0
        this.yaw.value = 0
        this.yaw.velocity = 0
        this.pitch.value = 0
        this.pitch.velocity = 0
      } else {
        damp(this.yaw, this.targetYaw, 14, dt)
        damp(this.pitch, this.targetPitch, 14, dt)
      }
    } else {
      this.targetYaw = 0
      this.targetPitch = 0
      this.yawFling = 0
      this.pitchFling = 0
      if (reduced) {
        this.yaw.value = 0
        this.yaw.velocity = 0
        this.pitch.value = 0
        this.pitch.velocity = 0
      } else {
        const rate = this.returnHolding ? 7 : 14
        damp(this.yaw, 0, rate, dt)
        damp(this.pitch, 0, rate, dt)
        if (this.returnHolding && Math.abs(this.yaw.value) <= ALIGNMENT_EPSILON && Math.abs(this.pitch.value) <= ALIGNMENT_EPSILON && Math.abs(this.yaw.velocity) < 0.03) {
          this.yaw.value = 0
          this.yaw.velocity = 0
          this.pitch.value = 0
          this.pitch.velocity = 0
          this.returnHolding = false
        }
      }
    }

    // Lift: 0.4 shallow raise in overview ↔ 4.05 inspection height ------------
    let liftTarget = REVEAL_LIFT
    if (this.mode === 'detail') liftTarget = INSPECTION_LIFT
    else if (this.returnHolding) liftTarget = Math.max(this.lift.value, INSPECTION_LIFT)
    if (reduced) {
      this.lift.value = liftTarget
      this.lift.velocity = 0
    } else {
      const liftRate = this.returnHolding ? 24 : FOCUS_RATE
      damp(this.lift, liftTarget, liftRate, dt)
      if (Math.abs(this.lift.value - liftTarget) < 0.0006 && Math.abs(this.lift.velocity) < 0.002) {
        this.lift.value = liftTarget
        this.lift.velocity = 0
      }
    }

    // Decryption + clarity -----------------------------------------------------
    const ready = this.loaded && this.mode === 'detail' && this.lift.value > 2.55
    if (this.mode === 'detail') this.controller.update(dt, ready, reduced)
    else if (this.controller.clarity !== 1) this.controller.finish()
    this.applyClarity(this.controller.clarity)
    const frameForUi = this.controller.frame

    // Camera detail progress ----------------------------------------------------
    const detailTarget = smooth(clamp01((this.lift.value - 0.8) / (INSPECTION_LIFT - 0.8)))
    if (reduced) {
      this.detail.value = detailTarget
      this.detail.velocity = 0
    } else {
      this.detail.value += (detailTarget - this.detail.value) * (1 - Math.exp(-DETAIL_LERP_RATE * dt))
      if (Math.abs(this.detail.value - detailTarget) < 0.0004) this.detail.value = detailTarget
    }

    // Hero & array transforms ---------------------------------------------------
    this.updateArray()
    const fieldHero = this.computeField(this.targetLane, this.targetRow)
    const heroX = (this.targetLane - this.selLane.value) * COLUMN_SPACING
    const heroZ = (this.targetRow - this.selRow.value) * ROW_SPACING
    this.hero.position.set(heroX, fieldHero + this.lift.value, heroZ)
    this.hero.rotation.set(this.pitch.value * 0.55, this.yaw.value, 0)
    const arrayLower = smooth(clamp01((this.detail.value - 0.38) / 0.62))
    this.arrayGroup.position.y = -arrayLower * 9.5
    this.arrayGroup.visible = this.mode === 'overview' || this.detail.value < 0.985

    this.updateCamera()
    this.updateLight()
    this.updateOverlay(frameForUi)
    this.emitAnchor()

    this.renderer.render(this.scene, this.camera)

    this.options.onFrame?.(frameForUi, this.mode === 'detail' ? this.controller.clarity : 1, this.detail.value)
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
      this.writeStats(frameForUi)
    }
  }

  // ---------------------------------------------------------------------------
  // Scene helpers
  // ---------------------------------------------------------------------------

  private drawHeroArt(cover: HTMLImageElement | null) {
    drawArchiveLabel(this.labelCanvas, this.info, cover)
    drawCoverSubstrate(this.heroCanvas, this.info, cover)
    if (this.labelTexture) this.labelTexture.needsUpdate = true
    if (this.coverTexture) this.coverTexture.needsUpdate = true
  }

  private applyClarity(clarity: number) {
    if (clarity === this.lastClarity) return
    this.lastClarity = clarity
    for (const entry of this.entries) {
      entry.uniforms.clarity.value = clarity
      applyGlassClarity(entry.mat, entry.name, clarity)
    }
    this.writeStats()
  }

  private applyTheme(amount: number) {
    themeEnvironment(this.scene, this.renderer, amount)
    for (const entry of this.entries) entry.themeAmount.value = amount
    this.coverMaterial?.color.copy(this.coverLight).lerp(this.coverDark, amount)
    for (const entry of this.arrayMaterials) {
      entry.mat.color.copy(entry.light).lerp(entry.dark, amount)
      entry.mat.envMapIntensity = THREE.MathUtils.lerp(0.45, 0.3, amount)
    }
  }

  private computeField(laneOcc: number, rowOcc: number) {
    const dr = rowOcc - this.selRow.value
    const dl = laneOcc - this.selLane.value
    let height = settlingWave(dr, 26.56) * columnStrength(dl, 0)
    if (this.pulses.length) {
      let ripple = 0
      for (const pulse of this.pulses) {
        const distance = Math.hypot(rowOcc - pulse.row, (laneOcc - pulse.lane) * 2.2)
        const age = this.simTime - pulse.time
        ripple += baselineSelectionWave(distance, age) * rippleEnvelope(distance, age)
      }
      height += THREE.MathUtils.clamp(ripple, -0.6, 0.6)
    }
    height += idleWave(rowOcc, laneOcc, this.simTime) * this.idleGain.value
    return height
  }

  private updateArray() {
    if (!this.arrayMeshes.length) return
    for (let lane = 0; lane < LANES; lane++) {
      const laneOcc = nearestOccurrence(lane, this.selLane.value, LANES)
      const x = (laneOcc - this.selLane.value) * COLUMN_SPACING
      for (let row = 0; row < ROWS; row++) {
        const rowOcc = nearestOccurrence(row, this.selRow.value, ROWS)
        const z = (rowOcc - this.selRow.value) * ROW_SPACING
        const y = this.computeField(laneOcc, rowOcc)
        this.dummy.position.set(x, y, z)
        this.dummy.rotation.set(0, 0, 0)
        this.dummy.scale.setScalar(1)
        this.dummy.updateMatrix()
        const index = lane * ROWS + row
        for (const mesh of this.arrayMeshes) mesh.setMatrixAt(index, this.dummy.matrix)
      }
    }
    for (const mesh of this.arrayMeshes) mesh.instanceMatrix.needsUpdate = true
  }

  private updateCamera() {
    this.heroCenter.set(this.hero.position.x, this.hero.position.y + 1.85, this.hero.position.z)
    const aspect = Math.max(0.45, this.width / this.height)

    // Overview long-lens oblique grid.
    this.ovAim.copy(this.heroCenter)
    this.ovAim.y -= 0.22
    this.ovPos.copy(this.ovAim).addScaledVector(OVERVIEW_DIR, OVERVIEW_DISTANCE)

    // Detail framing: same long-lens solve as RhineLabUI, camera left-front.
    this.viewDir.copy(DETAIL_DIR)
    this.rightVec.crossVectors(this.upVec, this.viewDir).normalize()
    const visibleHeight = Math.max(7.7, 12.3 / aspect)
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(DETAIL_FOV / 2))
    const distance = visibleHeight / (2 * tanHalf)
    const compact = this.width < 1000
    const detailX = compact ? 0.25 : 0.24
    const shiftRight = (0.5 - detailX) * visibleHeight * aspect
    this.detAim.copy(this.heroCenter).addScaledVector(this.rightVec, shiftRight)
    this.detPos.copy(this.detAim).addScaledVector(this.viewDir, distance)

    const d = smooth(clamp01(this.detail.value))
    const swirl = Math.sin(d * Math.PI)
    this.camPos.lerpVectors(this.ovPos, this.detPos, d)
    // Gentle arc so the push-in orbits instead of cutting straight through cards.
    this.camPos.x -= swirl * 1.6
    this.camPos.y += swirl * 0.8
    this.camAim.lerpVectors(this.ovAim, this.detAim, d)

    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camAim)
    const targetFov = THREE.MathUtils.lerp(OVERVIEW_FOV, DETAIL_FOV, d)
    if (Math.abs(this.camera.fov - targetFov) > 0.001) {
      this.camera.fov = targetFov
      this.camera.updateProjectionMatrix()
    }
    this.camera.updateMatrixWorld()
    this.hero.updateMatrixWorld(true)
  }

  private updateLight() {
    const d = smooth(clamp01(this.detail.value))
    const extent = THREE.MathUtils.lerp(15.5, 5.4, d)
    this.keyLight.target.position.copy(this.heroCenter)
    this.keyLight.target.position.y -= 0.6
    this.keyLight.position.set(
      this.keyLight.target.position.x - 10,
      this.keyLight.target.position.y + 19,
      this.keyLight.target.position.z - 6.5,
    )
    this.keyLight.target.updateMatrixWorld()
    if (Math.abs(extent - this.lastShadowExtent) > 0.04) {
      this.lastShadowExtent = extent
      const cam = this.keyLight.shadow.camera
      cam.left = -extent
      cam.right = extent
      cam.top = extent
      cam.bottom = -extent
      cam.updateProjectionMatrix()
    }
  }

  // ---------------------------------------------------------------------------
  // Overlay + HUD anchor
  // ---------------------------------------------------------------------------

  private sizeOverlayViewBox() {
    const root = this.overlay?.root
    if (!root) return
    const w = Math.round(root.clientWidth)
    const h = Math.round(root.clientHeight)
    if (!w || !h) return
    if (w !== this.overlayViewW || h !== this.overlayViewH) {
      this.overlayViewW = w
      this.overlayViewH = h
      root.setAttribute('viewBox', `0 0 ${w} ${h}`)
    }
  }

  private projectHeroPoint(x: number, y: number, z: number, overlayRect: DOMRect, containerRect: DOMRect, out: [number, number]) {
    this.tmpVec.set(x, y, z)
    this.hero.localToWorld(this.tmpVec)
    this.tmpVec.project(this.camera)
    const winX = (this.tmpVec.x * 0.5 + 0.5) * this.width + containerRect.left
    const winY = (-this.tmpVec.y * 0.5 + 0.5) * this.height + containerRect.top
    out[0] = winX - overlayRect.left
    out[1] = winY - overlayRect.top
    return out
  }

  private updateOverlay(frame: DecryptionFrame) {
    const overlay = this.overlay
    if (!overlay?.root) return
    if (this.mode !== 'detail' || !this.loaded) {
      overlay.root.style.opacity = '0'
      return
    }
    this.sizeOverlayViewBox()
    const show = frame.time >= 0 && frame.phase !== 'clear' && frame.phase !== 'waiting'
    overlay.root.style.opacity = show ? '1' : '0'
    if (!show) return
    const overlayRect = overlay.root.getBoundingClientRect()
    const containerRect = this.container.getBoundingClientRect()
    const p0: [number, number] = [0, 0]
    const p1: [number, number] = [0, 0]

    if (overlay.line) {
      let d = ''
      for (const [a, b] of frame.intervals) {
        if (b - a <= 0.0005) continue
        const ax = SCAN_FROM[0] + (SCAN_TO[0] - SCAN_FROM[0]) * a
        const ay = SCAN_FROM[1] + (SCAN_TO[1] - SCAN_FROM[1]) * a
        const bx = SCAN_FROM[0] + (SCAN_TO[0] - SCAN_FROM[0]) * b
        const by = SCAN_FROM[1] + (SCAN_TO[1] - SCAN_FROM[1]) * b
        this.projectHeroPoint(ax, ay, LABEL_Z, overlayRect, containerRect, p0)
        this.projectHeroPoint(bx, by, LABEL_Z, overlayRect, containerRect, p1)
        d += `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} L${p1[0].toFixed(1)} ${p1[1].toFixed(1)} `
      }
      overlay.line.setAttribute('d', d)
      overlay.line.style.opacity = frame.intervals.length ? '1' : '0'
    }
    overlay.marks.forEach((mark, index) => {
      const corner = SCAN_CORNERS[index]
      if (!corner) return
      const p = this.projectHeroPoint(corner[0], corner[1], LABEL_Z, overlayRect, containerRect, p0)
      mark.setAttribute('x', (p[0] - 9).toFixed(1))
      mark.setAttribute('y', (p[1] - 9).toFixed(1))
      mark.style.opacity = frame.markers.toFixed(3)
    })
    if (overlay.point) {
      const mid = this.projectHeroPoint((SCAN_FROM[0] + SCAN_TO[0]) / 2, (SCAN_FROM[1] + SCAN_TO[1]) / 2, LABEL_Z, overlayRect, containerRect, p0)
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

  private emitAnchor() {
    if (!this.loaded || this.mode !== 'overview' || this.detail.value > 0.05) {
      if (this.anchorVisible) {
        this.anchorVisible = false
        emitStageAnchor(null)
      }
      return
    }
    const rect = this.container.getBoundingClientRect()
    this.tmpVec.set(0.35, this.hero.position.y + 2.55, 0.3)
    this.tmpVec.project(this.camera)
    emitStageAnchor({
      x: (this.tmpVec.x * 0.5 + 0.5) * this.width + rect.left,
      y: (-this.tmpVec.y * 0.5 + 0.5) * this.height + rect.top,
    })
    this.anchorVisible = true
  }

  // ---------------------------------------------------------------------------
  // Pointer interaction
  // ---------------------------------------------------------------------------

  private onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    const rect = this.container.getBoundingClientRect()
    const localX = event.clientX - rect.left
    this.downX = event.clientX
    this.downY = event.clientY
    this.downMoved = false
    this.downInLeft = localX < rect.width * 0.48
    if (this.mode === 'detail') {
      if (!this.downInLeft) return
      this.dragging = true
      this.dragPointer = event.pointerId
      this.lastPX = event.clientX
      this.lastPY = event.clientY
      this.lastMoveTime = performance.now()
      this.yawFling = 0
      this.pitchFling = 0
      this.lastInteraction = this.simTime
      this.renderer.domElement.setPointerCapture?.(event.pointerId)
      this.renderer.domElement.style.cursor = 'grabbing'
    }
  }

  private applyDrag(clientX: number, clientY: number) {
    const now = performance.now()
    const dx = clientX - this.lastPX
    const dy = clientY - this.lastPY
    const dt = Math.max(0.008, (now - this.lastMoveTime) / 1000)
    const dYaw = dx * 0.0058
    const dPitch = dy * 0.004
    this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + dYaw, -0.95, 0.95)
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dPitch, -0.36, 0.36)
    this.yawFling = THREE.MathUtils.clamp((dYaw / dt) * 0.35, -2.4, 2.4)
    this.pitchFling = THREE.MathUtils.clamp((dPitch / dt) * 0.2, -1.2, 1.2)
    this.lastPX = clientX
    this.lastPY = clientY
    this.lastMoveTime = now
    this.lastInteraction = this.simTime
  }

  private onPointerMove(event: PointerEvent) {
    if (this.dragging) {
      if (event.pointerId !== this.dragPointer) return
      if (Math.abs(event.clientX - this.downX) > 3 || Math.abs(event.clientY - this.downY) > 3) this.downMoved = true
      this.applyDrag(event.clientX, event.clientY)
      return
    }
    if (this.mode !== 'overview' || !this.loaded) return
    const now = performance.now()
    if (now - this.hoverClock < 70) return
    this.hoverClock = now
    const cell = this.pickCell(event.clientX, event.clientY)
    this.renderer.domElement.style.cursor = cell ? 'pointer' : 'default'
  }

  private onPointerUp(event: PointerEvent) {
    if (this.dragging) {
      if (event.pointerId !== this.dragPointer) return
      this.dragging = false
      this.renderer.domElement.style.cursor = 'grab'
      if (performance.now() - this.lastMoveTime > 120) {
        this.yawFling = 0
        this.pitchFling = 0
      }
      this.renderer.domElement.releasePointerCapture?.(event.pointerId)
      return
    }
    if (this.mode !== 'overview' || !this.loaded) return
    const dx = event.clientX - this.downX
    const dy = event.clientY - this.downY
    if (this.downMoved || Math.hypot(dx, dy) > 7) return
    const cell = this.pickCell(event.clientX, event.clientY)
    if (!cell) return
    const key = `${cell.lane}-${cell.row}`
    const now = performance.now()
    const double = this.lastPickKey === key && now - this.lastPickTime < 420
    this.lastPickKey = key
    this.lastPickTime = now
    if (double) this.options.onActivateCell?.(cell.lane, cell.row)
    else this.options.onSelectCell?.(cell.lane, cell.row)
  }

  private onPointerCancel(event: PointerEvent) {
    if (this.dragging && event.pointerId === this.dragPointer) {
      this.dragging = false
      this.renderer.domElement.style.cursor = 'grab'
    }
  }

  private pickCell(clientX: number, clientY: number): { lane: number, row: number } | null {
    if (!this.loaded || !this.arrayMeshes.length) return null
    const rect = this.container.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)
    const hits = this.raycaster.intersectObjects([...this.heroHitMeshes, ...this.arrayMeshes], false)
    for (const hit of hits) {
      if (hit.object.userData.isHero) {
        return { lane: wrapIndex(this.targetLane, LANES), row: wrapIndex(this.targetRow, ROWS) }
      }
      const id = (hit as THREE.Intersection & { instanceId?: number }).instanceId
      if (id != null && id >= 0 && id < LANES * ROWS) {
        return { lane: Math.floor(id / ROWS), row: id % ROWS }
      }
    }
    return null
  }

  // ---------------------------------------------------------------------------
  // Stats + disposal
  // ---------------------------------------------------------------------------

  private writeStats(frame?: DecryptionFrame) {
    const data = this.container.dataset
    const fr = frame ?? this.controller.frame
    const paused = this.externalPaused || this.hiddenPaused || this.focusPaused
    data.engine = 'three'
    data.model = 'unified'
    let state = 'running'
    if (this.disposed) state = 'disposed'
    else if (this.contextLost) state = 'contextlost'
    else if (!this.loaded) state = 'loading'
    else if (!this.running) state = 'paused'
    data.state = state
    data.mode = this.mode
    data.fps = this.fps.toFixed(1)
    data.frames = String(this.totalFrames)
    data.clarity = this.controller.clarity.toFixed(3)
    data.phase = fr.phase
    data.scan = String(fr.intervals.length)
    data.detail = this.detail.value.toFixed(3)
    data.lift = this.lift.value.toFixed(3)
    data.lane = String(wrapIndex(Math.round(this.selLane.value), LANES))
    data.row = String(wrapIndex(Math.round(this.selRow.value), ROWS))
    data.targetLane = String(wrapIndex(this.targetLane, LANES))
    data.targetRow = String(wrapIndex(this.targetRow, ROWS))
    data.theme = this.themeTarget > 0.5 ? 'dark' : 'light'
    data.paused = paused ? '1' : '0'
    data.pausedBy = this.externalPaused ? 'external' : this.hiddenPaused ? 'hidden' : this.focusPaused ? 'focus' : ''
    data.cards = String(LANES * ROWS)
    data.meshes = String(this.entries.length)
    data.cover = this.info.coverUrl ? '1' : '0'
    data.webgl = this.renderer.capabilities.isWebGL2 ? 'webgl2' : 'webgl1'
    data.hero = `${this.hero.position.x.toFixed(2)},${this.hero.position.y.toFixed(2)},${this.hero.position.z.toFixed(2)}`
    data.stats = JSON.stringify({
      state: data.state,
      mode: this.mode,
      fps: Number(this.fps.toFixed(1)),
      frames: this.totalFrames,
      clarity: Number(this.controller.clarity.toFixed(3)),
      phase: fr.phase,
      detail: Number(this.detail.value.toFixed(3)),
      lift: Number(this.lift.value.toFixed(3)),
      lane: Number(data.lane),
      row: Number(data.row),
      targetLane: Number(data.targetLane),
      targetRow: Number(data.targetRow),
      theme: data.theme,
      paused,
      pausedBy: data.pausedBy,
      cards: LANES * ROWS,
      meshes: this.entries.length,
      hero: [Number(this.hero.position.x.toFixed(3)), Number(this.hero.position.y.toFixed(3)), Number(this.hero.position.z.toFixed(3))],
      yaw: Number(this.yaw.value.toFixed(3)),
      yawTarget: Number(this.targetYaw.toFixed(3)),
      returning: this.returnHolding,
    })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    if (this.anchorVisible) {
      this.anchorVisible = false
      emitStageAnchor(null)
    }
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
    canvas.removeEventListener('pointercancel', this.onPointerCancelBound)

    this.geometrySet.forEach((geometry) => { geometry.dispose() })
    this.materialSet.forEach((material) => { material.dispose() })
    this.textureSet.forEach((texture) => { texture.dispose() })
    this.geometrySet.clear()
    this.materialSet.clear()
    this.textureSet.clear()
    const env = this.scene.environment
    env?.dispose()
    this.scene.environment = null
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    canvas.remove()
    this.arrayMeshes.length = 0
    this.arrayMaterials.length = 0
    this.entries.length = 0
    this.heroHitMeshes = []
    this.labelTexture = null
    this.labelMat = null
    this.labelPlane = null
    this.coverTexture = null
    this.coverMaterial = null
    this.coverMesh = null
    this.overlay = null
    this.writeStats()
  }
}
