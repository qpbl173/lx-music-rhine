import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import cassetteUrl from './assets/archive-cassette.glb'
import { damp, loadGlb } from './glb'
import { createArchiveLighting, themeEnvironment } from './lighting'
import { applyGlassClarity, prepareArchiveMaterial, type ArchiveUniforms } from './optics'
import { SharedDepthAO, SharedDepthBokeh } from './sharedDepth'
import {
  DecryptionController,
  SCAN_CORNERS,
  SCAN_FROM,
  SCAN_TO,
  type DecryptionFrame,
} from './decryption'
import {
  drawArchiveLabel,
  drawCoverSubstrate,
  getCachedCover,
  getCachedCoverPreview,
  loadCover,
  loadCoverPreview,
  type ArchiveTrackInfo,
  type CoverSource,
} from './label'
import { ArchiveDrag, ArchivePlaneMomentum, type DragPosition, type DragProjection } from './archiveDrag'
import { emitHoverTag, emitStageAnchor, type DetailOverlayRefs } from '../stageBridge'
import type { RhineQuality } from '../theme'

// -----------------------------------------------------------------------------
// Phase 3B — persistent unified stage (aligned 1:1 with RhineLabUI).
//
// One WebGL context, one scene, one camera drives both:
//   • overview — 9 × 32 (288+ slot) looping archive array mapped over 5 × 8
//                real LX Music data in long-lens perspective (yaw 59°, elev 19°,
//                dist 140, span 7.33, near 5 / far 300)
//   • detail   — the selected box lifts 0.4 → 4.05 world units and the same
//                camera pushes in (140 → 72, span 7.33 → 5.9) while the rest
//                of the array sinks away.
//
// Motion constants, optics shaders, fog, floor and visibility culling are
// ported from RhineLabUI `scene.ts`, `archive-loop.ts`, `archive-visibility.ts`,
// `archive-draw-coverage.ts` and `theme-material.ts` (MIT, LBEILC).
// -----------------------------------------------------------------------------

const CONTENT_LANES = 5
const LOOP_COLUMNS = 9
const LOOP_ROWS = 32
const INITIAL_CAPACITY = LOOP_COLUMNS * LOOP_ROWS
const COLUMN_SPACING = 5.2
const ROW_SPACING = 0.62
const FLOOR_Y = -4.63
const REVEAL_LIFT = 0.4
const INSPECTION_LIFT = 4.05
const OVERVIEW_YAW = THREE.MathUtils.degToRad(59)
const OVERVIEW_ELEVATION = THREE.MathUtils.degToRad(19)
const OVERVIEW_DISTANCE = 140
const DETAIL_DISTANCE = 72
const OVERVIEW_SPAN = 7.33
const DETAIL_SPAN = 6.4
const OVERVIEW_DIR = new THREE.Vector3(
  -Math.sin(OVERVIEW_YAW) * Math.cos(OVERVIEW_ELEVATION),
  Math.sin(OVERVIEW_ELEVATION),
  Math.cos(OVERVIEW_YAW) * Math.cos(OVERVIEW_ELEVATION),
).normalize()
const DETAIL_DIR = new THREE.Vector3(-0.277, 0.238, 0.931).normalize()
const OVERVIEW_FOV_INIT = THREE.MathUtils.radToDeg(2 * Math.atan(OVERVIEW_SPAN / (2 * OVERVIEW_DISTANCE)))
const FOCUS_RATE = 4.2
const OUTGOING_DROP_RATE = 4.5
const RAIL_RATE = 3.7
const SHOULDER_RATE = 5.0
const LANE_FOCUS_RATE = 4.0
const DETAIL_LERP_RATE = 5
const ALIGNMENT_EPSILON = 0.008
const LABEL_Z = 0.255
const HOVER_LIFT_HEIGHT = 0.28

/** Outer shell & frame surfaces retained on the hero cassette (no internal double rings). */
const HERO_SHELL_SURFACES = new Set([
  'Frosted_Polymer',
  'Ivory_Edges',
  'Titanium_Fasteners',
  'Index_Inlay',
  'Optical_Diffuser',
  'Printed_Label',
  'Amber_Lightguide',
])

/** Structural shell surfaces retained in the tightly packed looping array. */
const ARRAY_SHELL_SURFACES = new Set([
  'Frosted_Polymer',
  'Ivory_Edges',
  'Titanium_Fasteners',
  'Index_Inlay',
  'Optical_Diffuser',
])

const DARK_ARRAY_SURFACES: Record<string, string> = {
  Frosted_Polymer: '#626b70',
  Ivory_Edges: '#687277',
  Optical_Diffuser: '#192226',
  Titanium_Fasteners: '#b1b9bb',
  Index_Inlay: '#c6a36b',
}

interface MeshEntry {
  mesh: THREE.Mesh
  mat: THREE.MeshPhysicalMaterial
  name: string
  uniforms: ArchiveUniforms
  themeAmount: { value: number }
}

interface ArrayMaterialEntry {
  mat: THREE.MeshPhysicalMaterial
  themeAmount: { value: number }
  name: string
}

interface ArchiveCell {
  lane: number
  row: number
}

interface SelectionPulse {
  lane: number
  row: number
  time: number
}

interface OutgoingCard {
  group: THREE.Group
  lane: number
  row: number
  lift: ScalarSpring
  labelTexture: THREE.CanvasTexture | null
  coverTexture: THREE.CanvasTexture | null
  disposableMaterials: THREE.Material[]
}

const cellKey = (lane: number, row: number) => `${lane}:${row}`

interface ScalarSpring { value: number, velocity: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const x = clamp01(t)
  return x * x * x * (10 + x * (-15 + x * 6))
}
const bell = (x: number, width: number) => Math.exp(-0.5 * (x / width) ** 2)
const nearestOccurrence = (index: number, center: number, period: number) =>
  index + Math.floor((center - index + period / 2) / period) * period
const wrapIndex = (value: number, period: number) => ((value % period) + period) % period
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const FRUSTUM_EDGES: Array<[number, number]> = [
  [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
  [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
]

/** Frustum-aligned candidate pool ported from RhineLabUI `archive-visibility.ts`. */
class ArchiveVisibility {
  private readonly probeCam = new THREE.PerspectiveCamera()
  private readonly frustum = new THREE.Frustum()
  private readonly matrix = new THREE.Matrix4()
  private readonly inverse = new THREE.Matrix4()
  private readonly box = new THREE.Box3()
  private readonly slab = new THREE.Box3()
  private readonly vertices = Array.from({ length: 8 }, () => new THREE.Vector3())
  private readonly edgePoint = new THREE.Vector3()

  collect(
    source: THREE.PerspectiveCamera,
    fogFar: number,
    selLane: number,
    selRow: number,
    heroOffsetX: number,
    heroOffsetZ: number,
  ): ArchiveCell[] {
    this.probeCam.copy(source, false)
    this.probeCam.far = Math.min(source.far, Math.max(source.near + 1, fogFar + 14))
    this.probeCam.updateProjectionMatrix()
    const margin = 1.24
    this.probeCam.projectionMatrix.elements[0] /= margin
    this.probeCam.projectionMatrix.elements[5] /= margin
    this.probeCam.projectionMatrixInverse.copy(this.probeCam.projectionMatrix).invert()
    this.matrix.multiplyMatrices(this.probeCam.projectionMatrix, source.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.matrix)
    this.inverse.copy(this.matrix).invert()

    for (let i = 0; i < 8; i++) {
      this.vertices[i].set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(this.inverse)
    }
    const bottom = FLOOR_Y - 2.2
    const top = FLOOR_Y + 9.2
    this.slab.makeEmpty()
    for (const point of this.vertices) {
      if (point.y >= bottom && point.y <= top) this.slab.expandByPoint(point)
    }
    for (const [a, b] of FRUSTUM_EDGES) {
      const start = this.vertices[a]
      const end = this.vertices[b]
      const dy = end.y - start.y
      if (Math.abs(dy) < 1e-9) continue
      for (const y of [bottom, top]) {
        const t = (y - start.y) / dy
        if (t >= 0 && t <= 1) {
          this.edgePoint.lerpVectors(start, end, t)
          this.slab.expandByPoint(this.edgePoint)
        }
      }
    }

    const baseMinLane = Math.round(selLane) - 4
    const baseMaxLane = Math.round(selLane) + 4
    const baseMinRow = Math.round(selRow) - 16
    const baseMaxRow = Math.round(selRow) + 15

    let minLane = baseMinLane
    let maxLane = baseMaxLane
    let minRow = baseMinRow
    let maxRow = baseMaxRow

    if (!this.slab.isEmpty()) {
      minLane = Math.min(baseMinLane, Math.floor((this.slab.min.x - 2.8 - heroOffsetX) / COLUMN_SPACING + selLane) - 1)
      maxLane = Math.max(baseMaxLane, Math.ceil((this.slab.max.x + 2.8 - heroOffsetX) / COLUMN_SPACING + selLane) + 1)
      minRow = Math.min(baseMinRow, Math.floor((this.slab.min.z - 0.6 - heroOffsetZ) / ROW_SPACING + selRow) - 2)
      maxRow = Math.max(baseMaxRow, Math.ceil((this.slab.max.z + 0.6 - heroOffsetZ) / ROW_SPACING + selRow) + 2)
    }

    // Hard safety cap so an extreme aspect ratio can never stall a frame.
    minLane = Math.max(minLane, Math.round(selLane) - 8)
    maxLane = Math.min(maxLane, Math.round(selLane) + 8)
    minRow = Math.max(minRow, Math.round(selRow) - 24)
    maxRow = Math.min(maxRow, Math.round(selRow) + 24)

    const cells: ArchiveCell[] = []
    for (let lane = minLane; lane <= maxLane; lane++) {
      const x = (lane - selLane) * COLUMN_SPACING + heroOffsetX
      for (let row = minRow; row <= maxRow; row++) {
        const z = (row - selRow) * ROW_SPACING + heroOffsetZ
        this.box.min.set(x - 2.8, bottom, z - 1.2)
        this.box.max.set(x + 2.8, top, z + 1.2)
        if (this.frustum.intersectsBox(this.box)) cells.push({ lane, row })
      }
    }
    return cells
  }
}

/** Ported from RhineLabUI `archive-draw-coverage.ts`. */
class ArchiveDrawCoverage {
  private readonly frustum = new THREE.Frustum()
  private readonly matrix = new THREE.Matrix4()
  private readonly box = new THREE.Box3()

  update(camera: THREE.PerspectiveCamera) {
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.matrix)
  }

  contains(x: number, y: number, z: number) {
    this.box.min.set(x - 2.8, y - 0.3, z - 1.2)
    this.box.max.set(x + 2.8, y + 4.1, z + 1.2)
    return this.frustum.intersectsBox(this.box)
  }
}

/** Adds uniform `rhineTheme` (0 light → 1 dark) remap to an array material. */
function applyArrayThemeShader(material: THREE.Material, name: string): { value: number } {
  const amount = { value: 0 }
  // eslint-disable-next-line @typescript-eslint/unbound-method -- captured only to chain previous hook
  const before = material.onBeforeCompile
  const cache = material.customProgramCacheKey()
  const darkColor = new THREE.Color(DARK_ARRAY_SURFACES[name] ?? '#626b70')
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.rhineTheme = amount
    shader.uniforms.rhineDarkSurface = { value: darkColor }
    shader.fragmentShader =
      'uniform float rhineTheme;\nuniform vec3 rhineDarkSurface;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      'diffuseColor.rgb = mix(diffuseColor.rgb, rhineDarkSurface, rhineTheme);\n#include <roughnessmap_fragment>',
    )
  }
  material.customProgramCacheKey = () => `${cache}-rhine-array-theme-${name}`
  return amount
}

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

interface QualityConfig {
  dprCap: number
  pixelBudget: number
  msaa: boolean
  aoEnabled: boolean
  aoKernel: number
  aoScale: number
  bokehEnabled: boolean
  bokehScale: number
  transmission: boolean
  transmissionScale: number
  shadowSize: number
}

const QUALITY_PRESETS: Record<RhineQuality, QualityConfig> = {
  performance: { dprCap: 1.0, pixelBudget: 1_100_000, msaa: false, aoEnabled: false, aoKernel: 16, aoScale: 0.5, bokehEnabled: false, bokehScale: 0.5, transmission: false, transmissionScale: 0.5, shadowSize: 1024 },
  balanced: { dprCap: 1.5, pixelBudget: 2_200_000, msaa: false, aoEnabled: true, aoKernel: 16, aoScale: 0.5, bokehEnabled: true, bokehScale: 0.5, transmission: true, transmissionScale: 0.75, shadowSize: 2048 },
  high: { dprCap: 2.0, pixelBudget: 3_200_000, msaa: true, aoEnabled: true, aoKernel: 20, aoScale: 0.6, bokehEnabled: true, bokehScale: 0.65, transmission: true, transmissionScale: 1.0, shadowSize: 2048 },
  ultra: { dprCap: 2.0, pixelBudget: 5_500_000, msaa: true, aoEnabled: true, aoKernel: 48, aoScale: 0.75, bokehEnabled: true, bokehScale: 0.75, transmission: true, transmissionScale: 1.0, shadowSize: 4096 },
}

export interface UnifiedStageOptions {
  theme: 'light' | 'dark'
  quality?: RhineQuality
  track: ArchiveTrackInfo
  initialLane?: number
  initialRow?: number
  onReady?: (stats: { meshes: number, cards: number }) => void
  onContextLost?: () => void
  onError?: (message: string) => void
  onSelectCell?: (lane: number, row: number) => void
  onActivateCell?: (lane: number, row: number) => void
  onHoverPrefetch?: (lane: number, slot: number) => void
  onFrame?: (frame: DecryptionFrame, clarity: number, detail: number) => void
}

export class RhineUnifiedStage {
  private readonly container: HTMLElement
  private readonly options: UnifiedStageOptions
  private readonly renderer: THREE.WebGLRenderer
  private composerTarget: THREE.WebGLRenderTarget
  private readonly composer: EffectComposer
  private qualityPreset: RhineQuality = 'high'
  private arrayFrostedMat: THREE.MeshPhysicalMaterial | null = null
  private readonly ao: SharedDepthAO
  private readonly bokeh: SharedDepthBokeh
  private readonly smaa: SMAAPass
  private readonly output: OutputPass
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly keyLight: THREE.DirectionalLight
  private readonly floor: THREE.Mesh
  private readonly arrayGroup = new THREE.Group()
  private readonly hero = new THREE.Group()
  private readonly arrayMeshes: THREE.InstancedMesh[] = []
  private readonly arrayMaterials: ArrayMaterialEntry[] = []
  private readonly outgoingSpecs: Array<{ geometry: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, name: string }> = []
  private readonly hitProxyGeo: THREE.BoxGeometry
  private readonly hitProxyMat: THREE.MeshBasicMaterial
  private arrayHitProxy: THREE.InstancedMesh | null = null
  private readonly heroHitProxy: THREE.Mesh
  private readonly outgoingHitProxy: THREE.Mesh
  private heroHitMeshes: THREE.Mesh[] = []
  private readonly entries: MeshEntry[] = []
  private readonly controller = new DecryptionController()

  private readonly heroCanvas = document.createElement('canvas')
  private readonly overviewCoverCanvas = document.createElement('canvas')
  private readonly labelCanvas = document.createElement('canvas')
  private readonly overviewLabelCanvas = document.createElement('canvas')
  private labelTexture: THREE.CanvasTexture | null = null
  private overviewLabelTexture: THREE.CanvasTexture | null = null
  private lastDrawnOverviewLabelKey = ''
  private labelMat: THREE.MeshBasicMaterial | null = null
  private labelPlane: THREE.Mesh | null = null
  private coverTexture: THREE.CanvasTexture | null = null
  private overviewCoverTexture: THREE.CanvasTexture | null = null
  private lastDrawnOverviewCoverKey = ''
  private coverMaterial: THREE.MeshStandardMaterial | null = null
  private coverMesh: THREE.Mesh | null = null
  private readonly coverLight = new THREE.Color('#ffffff')
  private readonly coverDark = new THREE.Color('#6f7a7d')
  private readonly outgoingLightColors = new Map<string, THREE.Color>()
  private readonly outgoingDarkColors = new Map<string, THREE.Color>()

  private info: ArchiveTrackInfo
  private coverToken = 0
  private heroArtTimer = 0
  private heroArtRaf = 0
  private heroLabelRaf = 0
  private heroArtDirty = false
  private lastDrawnLabelKey = ''
  private lastDrawnCoverKey = ''
  private pendingDragNav = false
  private lastPulseMs = 0
  private containerLeft = 0
  private containerTop = 0
  private wasMovingFast = false
  private drawCoverCalls = 0
  private lastPickMs = 0
  private lastDrawCoverMs = 0
  private lastDrawLabelMs = 0
  private maxFrameMs = 0
  private effectiveDpr = 1
  private renderPixels = 0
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

  // Rail, shoulder & lift state (ported from RhineLabUI `scene.ts`) ---------
  private readonly selLane: ScalarSpring
  private readonly selRow: ScalarSpring
  private readonly shoulder: ScalarSpring
  private readonly laneFocus: ScalarSpring
  private targetLane: number
  private targetRow: number
  private columnPeriods: number[] = [1, 1, 1, 1, 1]
  private playingLane: number | null = null
  private playingSlot: number | null = null
  private hoverTagVisible = false
  private readonly hoverTmp = new THREE.Vector3()
  private readonly lift: ScalarSpring = { value: REVEAL_LIFT, velocity: 0 }
  private readonly detail: ScalarSpring = { value: 0, velocity: 0 }
  private readonly idleGain: ScalarSpring = { value: 0, velocity: 0 }
  private outgoing: OutgoingCard[] = []
  private pulses: SelectionPulse[] = []
  private lastInteraction = 0
  private returnHolding = false
  private cameraInitialized = false
  private wheelTotal = 0
  private wheelTime = 0
  private readonly pointer = new THREE.Vector2()

  // Overview hover & free plane drag + momentum -----------------------------
  private hoverCell: ArchiveCell | null = null
  private readonly hoverLifts = new Map<string, number>()
  private readonly archiveDrag = new ArchiveDrag()
  private dragTrack: DragPosition | null = null
  private startTrack: DragPosition = { lane: 0, row: 0 }
  private archiveMomentum: { motion: ArchivePlaneMomentum, time: number } | null = null
  private holdingArchive = false
  private navigatingDrag = false
  private archivePointerId: number | null = null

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
  private readonly dampedCamAim = new THREE.Vector3()
  private readonly ovAim = new THREE.Vector3()
  private readonly ovPos = new THREE.Vector3()
  private readonly detAim = new THREE.Vector3()
  private readonly detPos = new THREE.Vector3()
  private readonly focalPoint = new THREE.Vector3()
  private readonly visibility = new ArchiveVisibility()
  private readonly drawCoverage = new ArchiveDrawCoverage()
  private drawnCells: ArchiveCell[] = []
  private instanceCapacity = INITIAL_CAPACITY
  private lastFogNear = 145
  private lastFogFar = 165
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
  private resizeTimer = 0
  private pendingResizeW = 0
  private pendingResizeH = 0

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
  private readonly onWheelBound = (event: WheelEvent) => { this.onWheel(event) }
  private readonly onPointerLeaveBound = () => {
    this.pointer.set(0, 0)
    this.setHoverCell(null)
  }

  constructor(container: HTMLElement, options: UnifiedStageOptions) {
    this.container = container
    this.options = options
    this.info = options.track
    const initLane = wrapIndex(options.initialLane ?? 2, CONTENT_LANES)
    const initRow = Math.max(0, Math.round(options.initialRow ?? 0))
    this.targetLane = initLane
    this.targetRow = initRow
    this.selLane = { value: initLane, velocity: 0 }
    this.selRow = { value: initRow, velocity: 0 }
    this.shoulder = { value: initRow, velocity: 0 }
    this.laneFocus = { value: initLane, velocity: 0 }

    this.themeTarget = options.theme === 'dark' ? 1 : 0
    this.themeCurrent = this.themeTarget
    this.qualityPreset = options.quality ?? 'high'
    const qcfg = QUALITY_PRESETS[this.qualityPreset]
    this.width = Math.max(1, container.clientWidth)
    this.height = Math.max(1, container.clientHeight)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    const initDpr = this.computeEffectiveDpr(this.width, this.height, this.qualityPreset)
    this.effectiveDpr = initDpr
    this.renderPixels = Math.max(1, Math.floor(this.width * initDpr)) * Math.max(1, Math.floor(this.height * initDpr))
    this.renderer.setPixelRatio(initDpr)
    this.renderer.setSize(this.width, this.height, false)
    // Overview cards are all frosted (roughness 0.28): 0.5× transmission cuts GPU cost by 75%.
    this.renderer.transmissionResolutionScale = Math.min(qcfg.transmissionScale, 0.5)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    const canvas = this.renderer.domElement
    canvas.className = 'rhine-unified__canvas'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.style.touchAction = 'none'
    canvas.style.cursor = 'grab'
    container.appendChild(canvas)
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false)
    canvas.addEventListener('pointerdown', this.onPointerDownBound)
    canvas.addEventListener('pointermove', this.onPointerMoveBound)
    canvas.addEventListener('pointerup', this.onPointerUpBound)
    canvas.addEventListener('pointercancel', this.onPointerCancelBound)
    canvas.addEventListener('pointerleave', this.onPointerLeaveBound)
    canvas.addEventListener('wheel', this.onWheelBound, { passive: false })

    this.scene = new THREE.Scene()
    this.scene.matrixWorldAutoUpdate = false
    this.scene.background = new THREE.Color('#eae5e1')
    this.scene.fog = new THREE.Fog('#eae5e1', 145, 165)
    this.camera = new THREE.PerspectiveCamera(OVERVIEW_FOV_INIT, this.width / this.height, 5, 300)

    const msaaSamples = this.renderer.capabilities.isWebGL2 && qcfg.msaa ? 4 : 0
    const renderW = Math.max(1, Math.floor(this.width * initDpr))
    const renderH = Math.max(1, Math.floor(this.height * initDpr))
    this.composerTarget = new THREE.WebGLRenderTarget(
      renderW,
      renderH,
      { type: THREE.HalfFloatType, samples: msaaSamples },
    )
    this.composer = new EffectComposer(this.renderer, this.composerTarget)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.ao = new SharedDepthAO(
      this.scene,
      this.camera,
      Math.max(1, Math.floor(renderW * qcfg.aoScale)),
      Math.max(1, Math.floor(renderH * qcfg.aoScale)),
      qcfg.aoKernel,
    )
    this.ao.kernelRadius = 0.40
    this.ao.minDistance = 0.001
    this.ao.maxDistance = 0.09
    this.ao.enabled = qcfg.aoEnabled
    this.composer.addPass(this.ao)
    this.bokeh = new SharedDepthBokeh(
      this.scene,
      this.camera,
      { focus: OVERVIEW_DISTANCE, aperture: 0.0018, maxblur: 0.011 },
      () => this.ao,
    )
    this.bokeh.enabled = qcfg.bokehEnabled
    this.composer.addPass(this.bokeh)
    this.output = new OutputPass()
    this.composer.addPass(this.output)
    // Run SMAA after OutputPass only when hardware 4x MSAA is unavailable.
    this.smaa = new SMAAPass()
    this.smaa.enabled = msaaSamples === 0
    this.composer.addPass(this.smaa)

    this.keyLight = createArchiveLighting(this.renderer, this.scene)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(qcfg.shadowSize, qcfg.shadowSize)
    this.keyLight.shadow.bias = -0.0003
    this.keyLight.shadow.normalBias = 0.035
    this.keyLight.shadow.radius = 4
    this.keyLight.shadow.camera.near = 0.1
    this.keyLight.shadow.camera.far = 45
    this.scene.add(this.keyLight.target)

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: '#d8c9b9', roughness: 0.95, metalness: 0 }),
    )
    this.floor.name = 'archive-floor'
    this.floor.rotation.x = -Math.PI / 2
    this.floor.position.y = FLOOR_Y
    this.floor.receiveShadow = true
    this.scene.add(this.floor)

    this.arrayGroup.name = 'archive-array'
    this.scene.add(this.arrayGroup)
    this.hero.name = 'archive-hero'
    this.scene.add(this.hero)

    // Lightweight 12-triangle raycast proxies (never added to scene; zero draw cost).
    this.hitProxyGeo = new THREE.BoxGeometry(5.0, 3.7, 0.34)
    this.hitProxyGeo.translate(0, 1.85, 0)
    this.hitProxyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    this.heroHitProxy = new THREE.Mesh(this.hitProxyGeo, this.hitProxyMat)
    this.heroHitProxy.userData.isHero = true
    this.outgoingHitProxy = new THREE.Mesh(this.hitProxyGeo, this.hitProxyMat)

    this.heroCanvas.width = 2048
    this.heroCanvas.height = 1472
    this.overviewCoverCanvas.width = 384
    this.overviewCoverCanvas.height = 276
    this.labelCanvas.width = 1536
    this.labelCanvas.height = 660
    this.overviewLabelCanvas.width = 512
    this.overviewLabelCanvas.height = 220
    drawArchiveLabel(this.labelCanvas, this.info)
    drawArchiveLabel(this.overviewLabelCanvas, this.info, null, true)
    drawCoverSubstrate(this.heroCanvas, this.info)
    drawCoverSubstrate(this.overviewCoverCanvas, this.info, null, true)

    this.resizeObserver = new ResizeObserver(() => { this.scheduleResize() })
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

      const arraySpecs: Array<{ name: string, geometry: THREE.BufferGeometry, sourceMat: THREE.MeshPhysicalMaterial }> = []
      const heroMaterialBySurface = new Map<string, THREE.MeshPhysicalMaterial>()

      gltf.scene.traverse((object) => {
        const source = object as THREE.Mesh
        if (!(source as unknown as { isMesh?: boolean }).isMesh) return
        const sourceMat = (Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshStandardMaterial
        if (!sourceMat) return
        // GLTFLoader sanitizes node names; material names keep the original `.025` suffix.
        const rawMat = sourceMat.name ? sourceMat.name : source.name.replace(/^.*__/, '')
        const name = rawMat.replace(/\.\d+$/, '')
        if (!HERO_SHELL_SURFACES.has(name)) return

        const heroGeometry = source.geometry.clone()
        heroGeometry.applyMatrix4(source.matrixWorld)
        const prepared = prepareArchiveMaterial(sourceMat, name)
        const mesh = new THREE.Mesh(heroGeometry, prepared.mat)
        mesh.name = name
        mesh.userData.surface = name
        mesh.castShadow = name === 'Optical_Diffuser'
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

        // Keep only the 5 structural shell surfaces for the tightly packed looping array.
        if (ARRAY_SHELL_SURFACES.has(name) && !arraySpecs.some(spec => spec.name === name)) {
          const arrayGeometry = source.geometry.clone()
          arrayGeometry.applyMatrix4(source.matrixWorld)
          this.geometrySet.add(arrayGeometry)
          arraySpecs.push({ name, geometry: arrayGeometry, sourceMat: prepared.mat })
        }
      })
      void heroMaterialBySurface

      this.addHeroOverlays()
      this.buildArray(arraySpecs)
      this.loaded = true
      this.controller.restart()
      this.lastClarity = -1
      this.applyClarity(0)
      const fieldHero = this.computeField(this.targetLane, this.targetRow)
      this.hero.position.set(0, FLOOR_Y + fieldHero + this.lift.value, 0)
      this.hero.updateMatrixWorld(true)
      this.cameraInitialized = false
      this.updateCamera(1)
      this.updateArray()
      this.updateLight()
      this.applyTheme(this.themeCurrent)
      this.sizeOverlayViewBox()
      this.renderer.shadowMap.needsUpdate = true
      this.renderFrame()
      this.writeStats()
      this.options.onReady?.({ meshes: this.entries.length, cards: this.drawnCells.length || INITIAL_CAPACITY })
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
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.labelTexture = new THREE.CanvasTexture(this.labelCanvas)
    this.labelTexture.colorSpace = THREE.SRGBColorSpace
    this.labelTexture.generateMipmaps = true
    this.labelTexture.minFilter = THREE.LinearMipmapLinearFilter
    this.labelTexture.magFilter = THREE.LinearFilter
    this.labelTexture.anisotropy = maxAnisotropy
    this.textureSet.add(this.labelTexture)

    this.overviewLabelTexture = new THREE.CanvasTexture(this.overviewLabelCanvas)
    this.overviewLabelTexture.colorSpace = THREE.SRGBColorSpace
    this.overviewLabelTexture.generateMipmaps = false
    this.overviewLabelTexture.minFilter = THREE.LinearFilter
    this.overviewLabelTexture.magFilter = THREE.LinearFilter
    this.textureSet.add(this.overviewLabelTexture)

    this.labelMat = new THREE.MeshBasicMaterial({
      map: this.overviewLabelTexture,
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
    this.coverTexture.generateMipmaps = true
    this.coverTexture.minFilter = THREE.LinearMipmapLinearFilter
    this.coverTexture.magFilter = THREE.LinearFilter
    this.coverTexture.anisotropy = maxAnisotropy
    this.textureSet.add(this.coverTexture)

    this.overviewCoverTexture = new THREE.CanvasTexture(this.overviewCoverCanvas)
    this.overviewCoverTexture.colorSpace = THREE.SRGBColorSpace
    this.overviewCoverTexture.generateMipmaps = false
    this.overviewCoverTexture.minFilter = THREE.LinearFilter
    this.overviewCoverTexture.magFilter = THREE.LinearFilter
    this.textureSet.add(this.overviewCoverTexture)

    this.coverMaterial = new THREE.MeshStandardMaterial({
      map: this.overviewCoverTexture,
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

  private buildArray(specs: Array<{ name: string, geometry: THREE.BufferGeometry, sourceMat: THREE.MeshPhysicalMaterial }>) {
    let sharedMatrix: THREE.InstancedBufferAttribute | null = null
    for (const { name, geometry, sourceMat } of specs) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: sourceMat.color.clone(),
        roughness: sourceMat.roughness,
        metalness: sourceMat.metalness,
        envMapIntensity: 0.6,
        side: THREE.FrontSide,
      })

      if (name === 'Frosted_Polymer') {
        this.arrayFrostedMat = mat
        const qcfg = QUALITY_PRESETS[this.qualityPreset]
        // Restore full RhineLabUI physical transmission + warm internal absorption.
        mat.transmission = qcfg.transmission ? 0.78 : 0
        mat.thickness = qcfg.transmission ? 0.28 : 0
        mat.ior = 1.46
        mat.attenuationColor = new THREE.Color('#d4c7b4')
        mat.attenuationDistance = 1.2
        mat.transparent = false
        mat.color.set('#fff7ed')
        mat.roughness = qcfg.transmission ? 0.28 : 0.42
        mat.clearcoat = 0.3
        mat.clearcoatRoughness = 0.25
        mat.envMapIntensity = 0.6
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = 'varying float vPanelHeight;\n' + shader.vertexShader
          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvPanelHeight = position.y / 3.7;',
          )
          shader.fragmentShader = 'varying float vPanelHeight;\n' + shader.fragmentShader
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.40, 0.30, 0.20), vec3(1.0, 0.98, 0.94), smoothstep(0.1, 1.0, vPanelHeight));',
          )
        }
        mat.customProgramCacheKey = () => 'rhine-array-frosted-gradient'
      } else if (name === 'Optical_Diffuser') {
        mat.color.set('#806447')
        mat.transmission = 0
        mat.roughness = 0.7
      } else if (name === 'Ivory_Edges') {
        mat.transmission = 0
        mat.color.set('#fff5e9')
        mat.roughness = 0.38
      } else if (name === 'Index_Inlay') {
        mat.color.set('#e4d6c5')
        mat.metalness = 0.05
      }

      const themeAmount = applyArrayThemeShader(mat, name)
      const mesh = new THREE.InstancedMesh(geometry, mat, this.instanceCapacity)
      if (!sharedMatrix) {
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        sharedMatrix = mesh.instanceMatrix
      } else {
        mesh.instanceMatrix = sharedMatrix
      }
      mesh.name = `array-${name}`
      mesh.castShadow = name === 'Optical_Diffuser'
      mesh.receiveShadow = true
      if (name === 'Titanium_Fasteners') mesh.userData.excludeFromAO = true
      mesh.frustumCulled = false
      mesh.count = 0
      this.arrayGroup.add(mesh)
      this.arrayMeshes.push(mesh)
      this.arrayMaterials.push({ mat, themeAmount, name })
      this.materialSet.add(mat)

      // Pre-built opaque non-transmissive material for outgoing lowering cards
      // (zero shader recompilation & zero extra transmission pass on click).
      const outLight = name === 'Frosted_Polymer'
        ? new THREE.Color('#efe3d3')
        : name === 'Optical_Diffuser'
          ? new THREE.Color('#806447')
          : name === 'Ivory_Edges'
            ? new THREE.Color('#fff5e9')
            : name === 'Index_Inlay'
              ? new THREE.Color('#e4d6c5')
              : mat.color.clone()
      const outDark = new THREE.Color(DARK_ARRAY_SURFACES[name] ?? '#626b70')
      const outMat = new THREE.MeshStandardMaterial({
        color: outLight.clone().lerp(outDark, this.themeCurrent),
        roughness: name === 'Frosted_Polymer' ? 0.42 : mat.roughness,
        metalness: mat.metalness,
        side: THREE.FrontSide,
      })
      this.outgoingLightColors.set(name, outLight)
      this.outgoingDarkColors.set(name, outDark)
      this.outgoingSpecs.push({ geometry, mat: outMat, name })
      this.materialSet.add(outMat)
    }
    if (sharedMatrix) {
      this.arrayHitProxy = new THREE.InstancedMesh(this.hitProxyGeo, this.hitProxyMat, this.instanceCapacity)
      this.arrayHitProxy.instanceMatrix = sharedMatrix
      this.arrayHitProxy.frustumCulled = false
      this.arrayHitProxy.count = 0
    }
  }

  private ensureInstanceCapacity(required: number) {
    if (required <= this.instanceCapacity || !this.arrayMeshes.length) return
    const nextCap = Math.max(required, this.instanceCapacity * 2)
    const oldAttr = this.arrayMeshes[0].instanceMatrix
    const nextAttr = new THREE.InstancedBufferAttribute(new Float32Array(nextCap * 16), 16)
    nextAttr.setUsage(THREE.DynamicDrawUsage)
    nextAttr.array.set(oldAttr.array)
    for (const mesh of this.arrayMeshes) {
      mesh.dispose()
      mesh.instanceMatrix = nextAttr
    }
    if (this.arrayHitProxy) {
      this.arrayHitProxy.dispose()
      this.arrayHitProxy = new THREE.InstancedMesh(this.hitProxyGeo, this.hitProxyMat, nextCap)
      this.arrayHitProxy.instanceMatrix = nextAttr
      this.arrayHitProxy.frustumCulled = false
      this.arrayHitProxy.count = this.drawnCells.length
    }
    this.instanceCapacity = nextCap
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
      this.cancelArchivePointer()
      this.setHoverCell(null)
      this.mode = 'detail'
      this.returnHolding = false
      this.targetYaw = 0
      this.targetPitch = 0
      this.yawFling = 0
      this.pitchFling = 0
      this.controller.restart()
      this.lastClarity = -1
      this.renderer.transmissionResolutionScale = QUALITY_PRESETS[this.qualityPreset].transmissionScale
      if (this.coverMaterial && this.coverTexture) {
        this.coverMaterial.map = this.coverTexture
        this.coverMaterial.needsUpdate = true
      }
      if (this.labelMat && this.labelTexture) {
        this.labelMat.map = this.labelTexture
        this.labelMat.needsUpdate = true
      }
      this.flushHeroArt(true)
    } else {
      this.mode = 'overview'
      this.controller.restart()
      this.lastClarity = -1
      this.applyClarity(0)
      this.renderer.transmissionResolutionScale = Math.min(QUALITY_PRESETS[this.qualityPreset].transmissionScale, 0.5)
      if (this.coverMaterial && this.overviewCoverTexture) {
        this.coverMaterial.map = this.overviewCoverTexture
        this.coverMaterial.needsUpdate = true
      }
      if (this.labelMat && this.overviewLabelTexture) {
        this.labelMat.map = this.overviewLabelTexture
        this.labelMat.needsUpdate = true
      }
      this.targetYaw = 0
      this.targetPitch = 0
      this.yawFling = 0
      this.pitchFling = 0
      this.returnHolding = this.lift.value > 1.05 || Math.abs(this.yaw.value) > ALIGNMENT_EPSILON
    }
    this.syncRunning()
    this.renderer.shadowMap.needsUpdate = true
    this.writeStats()
  }

  restartDecryption() {
    this.controller.restart()
    this.lastClarity = -1
  }

  setHeroTrack(info: ArchiveTrackInfo) {
    this.info = info
    this.heroArtDirty = true
    if (this.mode === 'detail') {
      this.flushHeroArt(true)
      return
    }
    // Drag/coast: defer until settled. Direct click/key/wheel: stagger cover on next
    // frame and label on the frame after so selection wave starts at full 60fps.
    if (this.holdingArchive || this.archiveMomentum !== null) {
      this.scheduleOverviewHeroArt()
    } else {
      this.scheduleNextFrameOverviewArt()
    }
  }

  private cancelOverviewArtTimers() {
    window.clearTimeout(this.heroArtTimer)
    this.heroArtTimer = 0
    if (this.heroArtRaf) cancelAnimationFrame(this.heroArtRaf)
    this.heroArtRaf = 0
    if (this.heroLabelRaf) cancelAnimationFrame(this.heroLabelRaf)
    this.heroLabelRaf = 0
  }

  private scheduleNextFrameOverviewArt() {
    this.cancelOverviewArtTimers()
    this.heroArtRaf = requestAnimationFrame(() => {
      this.heroArtRaf = 0
      if (this.disposed || this.mode !== 'overview') return
      if (this.holdingArchive || this.archiveMomentum !== null) {
        this.scheduleOverviewHeroArt()
        return
      }
      this.flushHeroArt(false)
    })
  }

  private scheduleOverviewHeroArt() {
    this.cancelOverviewArtTimers()
    this.heroArtTimer = window.setTimeout(() => {
      this.heroArtTimer = 0
      if (this.disposed || this.mode !== 'overview') return
      if (this.holdingArchive || this.archiveMomentum !== null) {
        this.scheduleOverviewHeroArt()
        return
      }
      this.flushHeroArt(false)
    }, 180)
  }

  private drawOverviewCoverNow(info: ArchiveTrackInfo, baseKey: string, img: CoverSource | null) {
    const imgTag = img ? '1' : '0'
    const ovKey = `${baseKey}|${imgTag}`
    if (ovKey !== this.lastDrawnOverviewCoverKey) {
      this.lastDrawnOverviewCoverKey = ovKey
      const t0 = performance.now()
      drawCoverSubstrate(this.overviewCoverCanvas, info, img, true)
      this.lastDrawCoverMs = performance.now() - t0
      this.drawCoverCalls++
      if (this.overviewCoverTexture) this.overviewCoverTexture.needsUpdate = true
    }
  }

  private drawOverviewLabelNow(info: ArchiveTrackInfo, baseKey: string, img: CoverSource | null) {
    const imgTag = img ? '1' : '0'
    const ovLabelKey = `${baseKey}|${imgTag}`
    if (ovLabelKey !== this.lastDrawnOverviewLabelKey) {
      this.lastDrawnOverviewLabelKey = ovLabelKey
      const t0 = performance.now()
      drawArchiveLabel(this.overviewLabelCanvas, info, img, true)
      this.lastDrawLabelMs = performance.now() - t0
      if (this.overviewLabelTexture) this.overviewLabelTexture.needsUpdate = true
    }
  }

  private flushHeroArt(fullDetailQuality: boolean) {
    const info = this.info
    const baseKey = `${info.index}|${info.name}|${info.singer}|${info.source}|${info.coverUrl ?? ''}`
    const token = ++this.coverToken

    if (fullDetailQuality) {
      const cached = getCachedCover(info.coverUrl)
      const renderDetail = (img: HTMLImageElement | null) => {
        if (this.disposed) return
        const imgTag = img ? '1' : '0'
        const labelKey = `${baseKey}|${imgTag}`
        if (labelKey !== this.lastDrawnLabelKey) {
          this.lastDrawnLabelKey = labelKey
          const tl0 = performance.now()
          drawArchiveLabel(this.labelCanvas, info, img, false)
          this.lastDrawLabelMs = performance.now() - tl0
          if (this.labelTexture) this.labelTexture.needsUpdate = true
        }
        const coverKey = `${baseKey}|${imgTag}`
        if (coverKey !== this.lastDrawnCoverKey) {
          this.lastDrawnCoverKey = coverKey
          this.drawCoverCalls++
          const tc0 = performance.now()
          drawCoverSubstrate(this.heroCanvas, info, img, false)
          this.lastDrawCoverMs = performance.now() - tc0
          if (this.coverTexture) this.coverTexture.needsUpdate = true
        }
        this.heroArtDirty = false
      }
      if (cached !== undefined) {
        renderDetail(cached)
        return
      }
      void loadCover(info.coverUrl).then((image) => {
        if (this.disposed || token !== this.coverToken) return
        renderDetail(image)
      })
      return
    }

    // Overview path: staggered upload (frame 1: 384×276 cover; frame 2: 512×220 label)
    const renderOverviewStaggered = (img: CoverSource | null) => {
      if (this.disposed || this.mode !== 'overview') return
      this.drawOverviewCoverNow(info, baseKey, img)
      if (this.heroLabelRaf) cancelAnimationFrame(this.heroLabelRaf)
      this.heroLabelRaf = requestAnimationFrame(() => {
        this.heroLabelRaf = 0
        if (this.disposed || token !== this.coverToken || this.mode !== 'overview') return
        this.drawOverviewLabelNow(info, baseKey, img)
      })
      this.heroArtDirty = false
    }

    const cachedPreview = getCachedCoverPreview(info.coverUrl)
    if (cachedPreview !== undefined) {
      renderOverviewStaggered(cachedPreview)
      return
    }
    // Paint lightweight placeholder instantly if no preview cached yet, then swap when decoded.
    void loadCoverPreview(info.coverUrl).then((bitmap) => {
      if (this.disposed || token !== this.coverToken || this.mode !== 'overview') return
      if (this.holdingArchive || this.archiveMomentum !== null) {
        this.scheduleOverviewHeroArt()
        return
      }
      renderOverviewStaggered(bitmap)
    })
  }

  setColumnPeriods(periods: number[]) {
    this.columnPeriods = Array.from({ length: CONTENT_LANES }, (_, i) => Math.max(1, Math.round(periods[i] ?? 1)))
    this.writeStats()
  }

  setPlayingSlot(lane: number | null, slot: number | null) {
    this.playingLane = lane === null ? null : wrapIndex(lane, CONTENT_LANES)
    this.playingSlot = slot === null || slot < 0 ? null : Math.round(slot)
    this.renderer.shadowMap.needsUpdate = true
  }

  private computeEffectiveDpr(width: number, height: number, preset: RhineQuality) {
    const qcfg = QUALITY_PRESETS[preset]
    const budgetDpr = Math.sqrt(qcfg.pixelBudget / Math.max(1, width * height))
    return Math.max(0.5, Math.min(window.devicePixelRatio || 1, qcfg.dprCap, budgetDpr))
  }

  private targetTransmissionScale(preset: RhineQuality) {
    const qcfg = QUALITY_PRESETS[preset]
    return this.mode === 'detail' ? qcfg.transmissionScale : Math.min(qcfg.transmissionScale, 0.5)
  }

  setQuality(preset: RhineQuality) {
    if (this.disposed || preset === this.qualityPreset) return
    this.qualityPreset = preset
    const qcfg = QUALITY_PRESETS[preset]
    this.renderer.transmissionResolutionScale = this.targetTransmissionScale(preset)
    this.ao.enabled = qcfg.aoEnabled
    const msaaSamples = this.renderer.capabilities.isWebGL2 && qcfg.msaa ? 4 : 0
    this.smaa.enabled = msaaSamples === 0
    if (this.composerTarget.samples !== msaaSamples) {
      const dpr = this.computeEffectiveDpr(this.width, this.height, preset)
      const prev1 = this.composerTarget
      const prev2 = this.composer.renderTarget2
      const next1 = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(this.width * dpr)),
        Math.max(1, Math.floor(this.height * dpr)),
        { type: THREE.HalfFloatType, samples: msaaSamples },
      )
      const next2 = next1.clone()
      this.composerTarget = next1
      this.composer.renderTarget1 = next1
      this.composer.renderTarget2 = next2
      this.composer.reset(next1)
      prev1.dispose()
      if (prev2 !== prev1) prev2.dispose()
    }
    if (this.keyLight.shadow.mapSize.x !== qcfg.shadowSize) {
      this.keyLight.shadow.map?.dispose()
      this.keyLight.shadow.map = null
      this.keyLight.shadow.mapSize.set(qcfg.shadowSize, qcfg.shadowSize)
      this.renderer.shadowMap.needsUpdate = true
    }
    if (this.arrayFrostedMat) {
      const targetTrans = qcfg.transmission ? 0.78 : 0
      if (this.arrayFrostedMat.transmission !== targetTrans) {
        this.arrayFrostedMat.transmission = targetTrans
        this.arrayFrostedMat.thickness = qcfg.transmission ? 0.28 : 0
        this.arrayFrostedMat.roughness = qcfg.transmission ? 0.28 : 0.42
        this.arrayFrostedMat.needsUpdate = true
      }
    }
    this.resize()
    this.renderer.shadowMap.needsUpdate = true
    this.writeStats()
  }

  private periodForLane(lane: number) {
    return Math.max(1, this.columnPeriods[wrapIndex(lane, CONTENT_LANES)] ?? 1)
  }

  /** Selects a cell using the nearest loop occurrence (shortest rail travel). */
  setSelection(lane: number, row: number) {
    const laneNorm = wrapIndex(lane, CONTENT_LANES)
    const period = this.periodForLane(laneNorm)
    const rowNorm = wrapIndex(row, period)
    const nextLane = nearestOccurrence(laneNorm, this.targetLane, CONTENT_LANES)
    const nextRow = nearestOccurrence(rowNorm, this.targetRow, period)
    this.commitSelectionCell(nextLane, nextRow)
  }

  /** Steps physically along lane/row without wrapping guesses (arrows & wheel). */
  stepSelection(dLane: number, dRow: number) {
    if (!dLane && !dRow) return
    const nextLane = this.targetLane + dLane
    const nextRow = this.targetRow + dRow
    this.commitSelectionCell(nextLane, nextRow)
    const period = this.periodForLane(nextLane)
    this.options.onSelectCell?.(wrapIndex(nextLane, CONTENT_LANES), wrapIndex(nextRow, period))
  }

  /** Selects a specific physical (unwrapped) cell — used by drag/pick so travel never jumps across periods. */
  private commitSelectionCell(nextLane: number, nextRow: number) {
    if (nextLane === this.targetLane && nextRow === this.targetRow) return
    const prevLane = this.targetLane
    const prevRow = this.targetRow

    // Spawn outgoing card only when not actively dragging at speed.
    if (this.mode === 'overview' && this.loaded && this.lift.value > 0.004 && !this.holdingArchive) {
      this.spawnOutgoing(prevLane, prevRow, { ...this.lift })
      this.lift.value = 0
      this.lift.velocity = 0
    }

    this.targetLane = nextLane
    this.targetRow = nextRow
    this.lastInteraction = this.simTime
    this.idleGain.velocity = 0

    // If the user quickly clicked back onto a card that is still lowering, re-adopt it seamlessly.
    const returningIdx = this.outgoing.findIndex(o => o.lane === nextLane && o.row === nextRow)
    if (returningIdx >= 0) {
      const card = this.outgoing[returningIdx]
      this.lift.value = card.lift.value
      this.lift.velocity = card.lift.velocity
      this.disposeOutgoing(card)
      this.outgoing.splice(returningIdx, 1)
    }

    // RhineLabUI baseline motion: lift & outward wave start simultaneously (throttled >= 90ms).
    if (!reducedMotion()) {
      const nowMs = performance.now()
      if (nowMs - this.lastPulseMs >= 90) {
        this.lastPulseMs = nowMs
        this.emitPulse(nextLane, nextRow)
      }
    }
    if (!this.holdingArchive && this.archiveMomentum === null) {
      this.renderer.shadowMap.needsUpdate = true
    }
  }

  private emitPulse(lane: number, row: number) {
    this.pulses.push({ lane, row, time: this.simTime })
    if (this.pulses.length > 6) this.pulses.shift()
  }

  private spawnOutgoing(lane: number, row: number, lift: ScalarSpring) {
    // Lightweight shell-only clone: shares array geometries & prewarmed opaque
    // non-transmissive materials (castShadow = false) so clicking never triggers
    // GLSL recompilation or extra transmission passes.
    while (this.outgoing.length >= 4) {
      const oldest = this.outgoing.shift()
      if (oldest) this.disposeOutgoing(oldest)
    }
    const group = new THREE.Group()
    for (const spec of this.outgoingSpecs) {
      const mesh = new THREE.Mesh(spec.geometry, spec.mat)
      mesh.castShadow = false
      mesh.receiveShadow = true
      group.add(mesh)
    }
    this.scene.add(group)
    this.outgoing.push({ group, lane, row, lift, labelTexture: null, coverTexture: null, disposableMaterials: [] })
  }

  private disposeOutgoing(card: OutgoingCard) {
    this.scene.remove(card.group)
    card.labelTexture?.dispose()
    card.coverTexture?.dispose()
    for (const mat of card.disposableMaterials) mat.dispose()
  }

  private clearOutgoing() {
    for (const card of this.outgoing) this.disposeOutgoing(card)
    this.outgoing = []
  }

  private rebaseCoordinates() {
    if (this.holdingArchive || this.archiveMomentum) return
    const shiftLane = Math.abs(this.targetLane) > 2048
      ? Math.round((this.targetLane - 2) / CONTENT_LANES) * CONTENT_LANES
      : 0
    const rowPeriod = this.periodForLane(this.targetLane)
    const shiftRow = Math.abs(this.targetRow) > 2048
      ? Math.round((this.targetRow - 2) / rowPeriod) * rowPeriod
      : 0
    if (!shiftLane && !shiftRow) return
    this.targetLane -= shiftLane
    this.targetRow -= shiftRow
    this.selLane.value -= shiftLane
    this.selRow.value -= shiftRow
    this.laneFocus.value -= shiftLane
    this.shoulder.value -= shiftRow
    this.hoverCell = null
    this.hoverLifts.clear()
    for (const card of this.outgoing) {
      card.lane -= shiftLane
      card.row -= shiftRow
    }
    for (const pulse of this.pulses) {
      pulse.lane -= shiftLane
      pulse.row -= shiftRow
    }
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

  private scheduleResize() {
    if (this.disposed) return
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    const rect = this.container.getBoundingClientRect()
    this.containerLeft = rect.left
    this.containerTop = rect.top
    if (width === this.width && height === this.height) return
    this.pendingResizeW = width
    this.pendingResizeH = height
    // Keep existing GPU buffers alive during drag (CSS stretches canvas smoothly, zero flash!).
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    window.clearTimeout(this.resizeTimer)
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = 0
      this.resize()
    }, 100)
  }

  private resize() {
    if (this.disposed) return
    const width = Math.max(1, this.pendingResizeW || this.container.clientWidth)
    const height = Math.max(1, this.pendingResizeH || this.container.clientHeight)
    this.pendingResizeW = 0
    this.pendingResizeH = 0
    const qcfg = QUALITY_PRESETS[this.qualityPreset]
    const dpr = this.computeEffectiveDpr(width, height, this.qualityPreset)
    const renderW = Math.max(1, Math.floor(width * dpr))
    const renderH = Math.max(1, Math.floor(height * dpr))
    this.width = width
    this.height = height
    this.effectiveDpr = dpr
    this.renderPixels = renderW * renderH
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(width, height, false)
    this.renderer.transmissionResolutionScale = this.targetTransmissionScale(this.qualityPreset)
    this.composer.setPixelRatio(dpr)
    this.composer.setSize(width, height)
    this.ao.setSize(
      Math.max(1, Math.floor(renderW * qcfg.aoScale)),
      Math.max(1, Math.floor(renderH * qcfg.aoScale)),
    )
    this.ao.setSharing(this.ao.enabled && this.bokeh.enabled)
    this.bokeh.setSize(
      Math.max(1, Math.floor(renderW * qcfg.bokehScale)),
      Math.max(1, Math.floor(renderH * qcfg.bokehScale)),
    )
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const rect = this.container.getBoundingClientRect()
    this.containerLeft = rect.left
    this.containerTop = rect.top
    this.sizeOverlayViewBox()
    // Atomically repaint 1 frame in the exact same stack so browser never composites a cleared canvas.
    if (this.loaded && !this.contextLost) {
      this.updateCamera(1)
      this.updateArray()
      this.renderFrame()
    }
  }

  private readonly tick = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.tick)
    const frameStart = performance.now()
    const reduced = reducedMotion()
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
    this.lastTime = now
    this.simTime += dt

    // Flush batched drag navigation at most once per frame (never per raw pointermove).
    if (this.pendingDragNav && this.dragTrack) {
      this.pendingDragNav = false
      this.navigatePlane(this.dragTrack)
    }

    // Theme crossfade ---------------------------------------------------------
    if (Math.abs(this.themeCurrent - this.themeTarget) > 0.001) {
      this.themeCurrent += (this.themeTarget - this.themeCurrent) * (1 - Math.exp(-7 * dt))
    } else this.themeCurrent = this.themeTarget
    this.applyTheme(this.themeCurrent)

    // Active momentum coasting after dragging the overview archive plane ------
    const momentum = this.mode === 'overview' && !reduced ? this.archiveMomentum : null
    if (momentum) {
      momentum.motion.step(Math.min(Math.max(now / 1000 - momentum.time, 0), 0.25))
      momentum.time = now / 1000
      this.navigatePlane(momentum.motion.value)
      this.selLane.value = momentum.motion.lane.value
      this.selRow.value = momentum.motion.row.value
      this.selLane.velocity = momentum.motion.lane.velocity
      this.selRow.velocity = momentum.motion.row.velocity
      this.lastInteraction = this.simTime
      if (momentum.motion.phase === 'idle') {
        this.archiveMomentum = null
        this.dragTrack = null
      }
    }

    // Hover lifts -------------------------------------------------------------
    const hoverKey = this.mode === 'overview' && this.hoverCell ? cellKey(this.hoverCell.lane, this.hoverCell.row) : null
    if (hoverKey && !this.hoverLifts.has(hoverKey)) this.hoverLifts.set(hoverKey, 0)
    for (const [key, value] of this.hoverLifts) {
      const target = key === hoverKey ? HOVER_LIFT_HEIGHT : 0
      const next = reduced ? target : THREE.MathUtils.lerp(value, target, 1 - Math.exp(-dt * 14))
      if (target === 0 && next < 0.0005) this.hoverLifts.delete(key)
      else this.hoverLifts.set(key, next)
    }

    // Idle breathing gate -----------------------------------------------------
    const aligningCopy = this.outgoing.length > 0
    const idleTarget = this.mode === 'overview' && !reduced && !aligningCopy && !this.holdingArchive && !this.archiveMomentum && this.simTime - this.lastInteraction > 2.5 ? 1 : 0
    if (reduced) {
      this.idleGain.value = 0
      this.idleGain.velocity = 0
    } else {
      damp(this.idleGain, idleTarget, 1.4, dt)
    }

    // Rails, shoulder & laneFocus (RhineLabUI damped rates) -------------------
    if (reduced) {
      this.shoulder.value = this.targetRow
      this.shoulder.velocity = 0
      this.laneFocus.value = this.targetLane
      this.laneFocus.velocity = 0
      if (!this.holdingArchive && !momentum) {
        this.selLane.value = this.targetLane
        this.selLane.velocity = 0
        this.selRow.value = this.targetRow
        this.selRow.velocity = 0
      }
    } else {
      damp(this.shoulder, this.targetRow, SHOULDER_RATE, dt)
      damp(this.laneFocus, this.targetLane, LANE_FOCUS_RATE, dt)
      if (!this.holdingArchive && !momentum) {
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
    }
    if (this.dragTrack && !momentum) {
      this.selLane.value = this.dragTrack.lane
      this.selRow.value = this.dragTrack.row
      this.selLane.velocity = 0
      this.selRow.velocity = 0
    }
    // Prune finished pulses & rebase coordinates before float drift
    if (this.pulses.length) this.pulses = this.pulses.filter(p => this.simTime - p.time <= 3.2)
    if (this.mode === 'overview') this.rebaseCoordinates()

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

    // Decryption + clarity: frosted (0) in overview, sweeping 0 → 1 only in detail
    const ready = this.loaded && this.mode === 'detail' && this.lift.value > 2.55
    if (this.mode === 'detail') {
      this.controller.update(dt, ready, reduced)
      this.applyClarity(this.controller.clarity)
    } else {
      const overviewClarity = 0
      this.applyClarity(overviewClarity)
    }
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

    // Hero, outgoing clones & array transforms ----------------------------------
    const fieldHero = this.computeField(this.targetLane, this.targetRow)
    const heroX = (this.targetLane - this.selLane.value) * COLUMN_SPACING
    const heroZ = (this.targetRow - this.selRow.value) * ROW_SPACING
    const heroHover = this.hoverLifts.get(cellKey(this.targetLane, this.targetRow)) ?? 0
    const heroSlope = this.computeField(this.targetLane, this.targetRow + 0.5) - this.computeField(this.targetLane, this.targetRow - 0.5)
    const dProgress = smooth(clamp01(this.detail.value))
    const heroLiftNorm = smooth(clamp01(this.lift.value / REVEAL_LIFT))
    const heroY = FLOOR_Y + fieldHero + this.lift.value + heroHover
    this.hero.position.set(heroX, heroY, heroZ)
    this.hero.rotation.set(
      this.pitch.value * 0.55 + heroSlope * 0.024 * (1 - dProgress) * (1 - heroLiftNorm),
      this.yaw.value,
      0,
    )

    // Update outgoing lowering cards (smooth return into the array).
    for (let i = this.outgoing.length - 1; i >= 0; i--) {
      const card = this.outgoing[i]
      if (reduced) {
        card.lift.value = 0
        card.lift.velocity = 0
      } else {
        damp(card.lift, 0, OUTGOING_DROP_RATE, dt)
      }
      const ox = (card.lane - this.selLane.value) * COLUMN_SPACING
      const oz = (card.row - this.selRow.value) * ROW_SPACING
      const baseY = FLOOR_Y + this.computeField(card.lane, card.row)
      const hover = this.hoverLifts.get(cellKey(card.lane, card.row)) ?? 0
      const slope = this.computeField(card.lane, card.row + 0.5) - this.computeField(card.lane, card.row - 0.5)
      const q = smooth(clamp01(card.lift.value / REVEAL_LIFT))
      card.group.position.set(ox, baseY + card.lift.value + hover, oz)
      card.group.rotation.set(slope * 0.024 * (1 - dProgress) * (1 - q), 0, 0)
      if (card.lift.value < 0.002) {
        this.disposeOutgoing(card)
        this.outgoing.splice(i, 1)
      }
    }

    const arrayLower = smooth(clamp01((this.detail.value - 0.38) / 0.62))
    this.arrayGroup.position.y = -arrayLower * 9.5
    this.arrayGroup.visible = this.mode === 'overview' || this.detail.value < 0.985

    const cameraBlend = !this.cameraInitialized || reduced ? 1 : 1 - Math.exp(-dt * 5)
    this.updateCamera(cameraBlend)
    this.updateArray()
    this.updateLight()
    this.updateOverlay(frameForUi)
    this.emitAnchor()
    this.emitHoverTagFrame()

    const movingFast = this.holdingArchive || this.archiveMomentum !== null
    if (movingFast) {
      if (this.totalFrames % 4 === 0) this.renderer.shadowMap.needsUpdate = true
    } else if (this.wasMovingFast) {
      // Immediately sharpen shadows & flush deferred overview label art when glide settles.
      this.renderer.shadowMap.needsUpdate = true
      if (this.heroArtDirty && this.mode === 'overview') this.scheduleOverviewHeroArt()
    } else if (this.totalFrames % 2 === 0 && (this.outgoing.length > 0 || this.pulses.length > 0 || this.mode === 'detail')) {
      this.renderer.shadowMap.needsUpdate = true
    }
    this.wasMovingFast = movingFast
    this.renderFrame()

    this.options.onFrame?.(frameForUi, this.mode === 'detail' ? this.controller.clarity : 0, this.detail.value)
    const frameMs = performance.now() - frameStart
    if (frameMs > this.maxFrameMs && this.totalFrames > 10) this.maxFrameMs = frameMs
    this.totalFrames++
    this.frameCount++
    this.fpsAccum += dt
    if (this.fpsAccum >= 0.5) {
      this.fps = this.frameCount / this.fpsAccum
      this.frameCount = 0
      this.fpsAccum = 0
    }
    this.statClock += dt
    if (this.statClock >= 0.25) {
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
  }

  private applyTheme(amount: number) {
    themeEnvironment(this.scene, this.renderer, amount)
    for (const entry of this.entries) entry.themeAmount.value = amount
    this.coverMaterial?.color.copy(this.coverLight).lerp(this.coverDark, amount)
    for (const entry of this.arrayMaterials) {
      entry.themeAmount.value = amount
      entry.mat.envMapIntensity = THREE.MathUtils.lerp(0.6, 0.34, amount)
    }
    for (const spec of this.outgoingSpecs) {
      const light = this.outgoingLightColors.get(spec.name)
      const dark = this.outgoingDarkColors.get(spec.name)
      if (light && dark) spec.mat.color.copy(light).lerp(dark, amount)
    }
  }

  private renderFrame() {
    const d = smooth(clamp01(this.detail.value))
    // Disable Bokeh completely in detail view or performance preset for crispness.
    const wantBokeh = QUALITY_PRESETS[this.qualityPreset].bokehEnabled && d < 0.92
    if (this.bokeh.enabled !== wantBokeh) {
      this.bokeh.enabled = wantBokeh
      this.ao.setSharing(this.ao.enabled && wantBokeh)
    }
    if (wantBokeh) {
      this.focalPoint.copy(this.heroCenter).applyMatrix4(this.camera.matrixWorldInverse)
      const bokehUniforms = this.bokeh.uniforms as Record<string, { value: number }>
      bokehUniforms.focus.value = -this.focalPoint.z
      bokehUniforms.aperture.value = THREE.MathUtils.lerp(0.00055, 0.00008, d)
    }
    this.scene.updateMatrixWorld()
    this.composer.render()
  }

  private computeField(laneOcc: number, rowOcc: number) {
    const dr = rowOcc - this.shoulder.value
    const dl = laneOcc - this.laneFocus.value
    let height = settlingWave(dr, 26.56) * columnStrength(dl, 0)
    if (this.pulses.length) {
      let ripple = 0
      for (const pulse of this.pulses) {
        const distance = Math.hypot(rowOcc - pulse.row, (laneOcc - pulse.lane) * 2.2)
        const age = this.simTime - pulse.time
        // Exact RhineLabUI baseline wave with both positive crests and negative troughs.
        ripple += baselineSelectionWave(distance, age)
      }
      height += THREE.MathUtils.clamp(ripple, -0.6, 0.6)
    }
    height += idleWave(rowOcc, laneOcc, this.simTime) * this.idleGain.value
    return height
  }

  private updateArray() {
    if (!this.arrayMeshes.length) return
    const d = smooth(clamp01(this.detail.value))
    const arrayYOffset = this.arrayGroup.position.y
    const hidden = new Set<string>()
    hidden.add(cellKey(this.targetLane, this.targetRow))
    for (const card of this.outgoing) hidden.add(cellKey(card.lane, card.row))
    const candidates = this.visibility.collect(
      this.camera,
      this.lastFogFar,
      this.selLane.value,
      this.selRow.value,
      0,
      0,
    )
    this.drawCoverage.update(this.camera)
    this.drawnCells = []
    for (const cell of candidates) {
      // Eliminate hero & outgoing ghosting: only standalone meshes render at those slots.
      const key = cellKey(cell.lane, cell.row)
      if (hidden.has(key)) continue
      const x = (cell.lane - this.selLane.value) * COLUMN_SPACING
      const z = (cell.row - this.selRow.value) * ROW_SPACING
      const hover = this.hoverLifts.get(key) ?? 0
      const playingBoost = (
        this.playingLane !== null &&
        this.playingSlot !== null &&
        wrapIndex(cell.lane, CONTENT_LANES) === this.playingLane &&
        wrapIndex(cell.row, this.periodForLane(cell.lane)) === this.playingSlot
      ) ? 0.18 : 0
      const y = FLOOR_Y + this.computeField(cell.lane, cell.row) + hover + playingBoost
      if (!this.drawCoverage.contains(x, y + arrayYOffset, z)) continue
      const slope = this.computeField(cell.lane, cell.row + 0.5) - this.computeField(cell.lane, cell.row - 0.5)
      this.dummy.position.set(x, y, z)
      this.dummy.rotation.set(slope * 0.024 * (1 - d), 0, 0)
      this.dummy.scale.setScalar(1)
      this.dummy.updateMatrix()
      const idx = this.drawnCells.length
      this.ensureInstanceCapacity(idx + 1)
      this.drawnCells.push(cell)
      this.arrayMeshes[0].setMatrixAt(idx, this.dummy.matrix)
    }
    const count = this.drawnCells.length
    for (const mesh of this.arrayMeshes) mesh.count = count
    if (this.arrayHitProxy) this.arrayHitProxy.count = count
    this.arrayMeshes[0].instanceMatrix.needsUpdate = true
  }

  private updateCamera(cameraBlend: number) {
    this.heroCenter.set(this.hero.position.x, this.hero.position.y + 1.85, this.hero.position.z)
    const aspect = Math.max(0.45, this.width / this.height)
    const d = smooth(clamp01(this.detail.value))
    const compact = this.width < 1040

    // Overview camera aim is anchored to a FIXED world reference point (never follows hero.position!)
    // so dragging/switching cards glides the archive plane smoothly under a rock-steady lens.
    const baseOverviewSpan = Math.max(OVERVIEW_SPAN, OVERVIEW_SPAN * (16 / 9) / aspect)
    this.viewDir.copy(OVERVIEW_DIR)
    this.rightVec.crossVectors(this.upVec, this.viewDir).normalize()
    const baseAnchorY = FLOOR_Y + settlingWave(0, 26.56) + REVEAL_LIFT + 1.85
    const overviewShiftX = (compact ? 0.14 : 0.175) * baseOverviewSpan * aspect
    this.ovAim.set(0, baseAnchorY - (compact ? 0.34 : 0.42), 0).addScaledVector(this.rightVec, overviewShiftX)
    this.ovPos.copy(this.ovAim).addScaledVector(OVERVIEW_DIR, OVERVIEW_DISTANCE)
    if (!reducedMotion()) {
      this.ovPos.x += this.pointer.x * 0.12
      this.ovPos.y -= this.pointer.y * 0.12
    }

    // Detail framing: clamp hero width strictly <= 42% of viewport (safe channel before 50% doc text).
    const minSpanForWidth = 5.4 / (0.42 * aspect)
    const baseDetailSpan = Math.max(DETAIL_SPAN, minSpanForWidth)
    const detailX = compact ? 0.235 : 0.24
    this.viewDir.copy(DETAIL_DIR)
    this.rightVec.crossVectors(this.upVec, this.viewDir).normalize()
    const detailShiftX = (0.5 - detailX) * baseDetailSpan * aspect
    this.detAim.copy(this.heroCenter).addScaledVector(this.rightVec, detailShiftX)
    this.detPos.copy(this.detAim).addScaledVector(this.viewDir, DETAIL_DISTANCE)

    const swirl = Math.sin(d * Math.PI)
    this.camPos.lerpVectors(this.ovPos, this.detPos, d)
    this.camPos.x -= swirl * 1.4
    this.camPos.y += swirl * 0.7
    this.camAim.lerpVectors(this.ovAim, this.detAim, d)

    if (!this.cameraInitialized) {
      this.camera.position.copy(this.camPos)
      this.dampedCamAim.copy(this.camAim)
      this.cameraInitialized = true
    } else {
      this.camera.position.lerp(this.camPos, cameraBlend)
      this.dampedCamAim.lerp(this.camAim, cameraBlend)
    }
    this.camera.lookAt(this.dampedCamAim)

    const activeDist = THREE.MathUtils.lerp(OVERVIEW_DISTANCE, DETAIL_DISTANCE, d)
    const activeSpan = THREE.MathUtils.lerp(baseOverviewSpan, baseDetailSpan, d)
    const targetFov = THREE.MathUtils.radToDeg(2 * Math.atan(activeSpan / (2 * activeDist)))
    const nextFov = THREE.MathUtils.lerp(this.camera.fov, targetFov, cameraBlend)
    if (Math.abs(this.camera.fov - nextFov) > 0.0005) {
      this.camera.fov = nextFov
      this.camera.updateProjectionMatrix()
    }

    // Dynamic fog anchored to rendered camera distance so far rows melt seamlessly into paper/dark sky.
    const fog = this.scene.fog as THREE.Fog | null
    if (fog) {
      const renderedDistance = this.camera.position.distanceTo(this.dampedCamAim)
      const fogTheme = this.themeCurrent
      fog.near = renderedDistance + THREE.MathUtils.lerp(5 - 4 * fogTheme, -1, d)
      fog.far = renderedDistance + THREE.MathUtils.lerp(25 - 9 * fogTheme, 12, d)
      this.lastFogNear = fog.near
      this.lastFogFar = fog.far
    }

    this.camera.updateMatrixWorld()
    this.hero.updateMatrixWorld(true)
  }

  private updateLight() {
    const d = smooth(clamp01(this.detail.value))
    const extent = THREE.MathUtils.lerp(16, 5.4, d)
    this.keyLight.target.position.copy(this.heroCenter)
    this.keyLight.target.position.y -= 0.5
    this.keyLight.position.set(
      this.keyLight.target.position.x - 6,
      this.keyLight.target.position.y + 14,
      this.keyLight.target.position.z - 5,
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
    this.tmpVec.set(0.35, this.hero.position.y + 2.55, 0.3)
    this.tmpVec.project(this.camera)
    emitStageAnchor({
      x: (this.tmpVec.x * 0.5 + 0.5) * this.width + this.containerLeft,
      y: (-this.tmpVec.y * 0.5 + 0.5) * this.height + this.containerTop,
    })
    this.anchorVisible = true
  }

  private hideHoverTag() {
    if (this.hoverTagVisible) {
      this.hoverTagVisible = false
      emitHoverTag(null)
    }
  }

  private emitHoverTagFrame() {
    const cell = this.hoverCell
    if (
      !this.loaded ||
      this.mode !== 'overview' ||
      this.detail.value > 0.05 ||
      this.holdingArchive ||
      this.externalPaused ||
      !cell ||
      (cell.lane === this.targetLane && cell.row === this.targetRow)
    ) {
      this.hideHoverTag()
      return
    }
    const key = cellKey(cell.lane, cell.row)
    const hover = this.hoverLifts.get(key) ?? 0
    const x = (cell.lane - this.selLane.value) * COLUMN_SPACING
    const z = (cell.row - this.selRow.value) * ROW_SPACING
    const y = FLOOR_Y + this.computeField(cell.lane, cell.row) + hover + 3.85
    this.hoverTmp.set(x, y, z).project(this.camera)
    if (this.hoverTmp.z < -1 || this.hoverTmp.z > 1) {
      this.hideHoverTag()
      return
    }
    const period = this.periodForLane(cell.lane)
    emitHoverTag({
      x: (this.hoverTmp.x * 0.5 + 0.5) * this.width + this.containerLeft,
      y: (-this.hoverTmp.y * 0.5 + 0.5) * this.height + this.containerTop,
      lane: wrapIndex(cell.lane, CONTENT_LANES),
      slot: wrapIndex(cell.row, period),
    })
    this.hoverTagVisible = true
  }

  // ---------------------------------------------------------------------------
  // Pointer interaction (overview drag/momentum + hover lift + click; detail orbit)
  // ---------------------------------------------------------------------------

  private dragProjection(): DragProjection {
    this.hero.updateMatrixWorld(true)
    this.camera.updateMatrixWorld(true)
    const center = this.heroCenter.clone()
    const rect = this.renderer.domElement.getBoundingClientRect()
    const project = (motion: THREE.Vector3) => {
      const from = center.clone().addScaledVector(motion, -0.5).project(this.camera)
      const to = center.clone().addScaledVector(motion, 0.5).project(this.camera)
      return {
        x: ((to.x - from.x) * rect.width) / 2,
        y: (-(to.y - from.y) * rect.height) / 2,
      }
    }
    // Positive navigation moves the array along -X (lanes) and -Z (rows).
    return {
      lane: project(new THREE.Vector3(-COLUMN_SPACING, 0, 0)),
      row: project(new THREE.Vector3(0, 0, -ROW_SPACING)),
    }
  }

  private navigatePlane(position: DragPosition) {
    const goalLane = Math.round(position.lane)
    const goalRow = Math.round(position.row)
    if (goalLane === this.targetLane && goalRow === this.targetRow) return
    // Batch multi-step jumps into a single commit + single Vue callback.
    this.navigatingDrag = true
    try {
      this.commitSelectionCell(goalLane, goalRow)
      this.options.onSelectCell?.(wrapIndex(goalLane, CONTENT_LANES), wrapIndex(goalRow, this.periodForLane(goalLane)))
    } finally {
      this.navigatingDrag = false
    }
  }

  private setHoverCell(cell: ArchiveCell | null) {
    if ((!cell && !this.hoverCell) || (cell && this.hoverCell && cell.lane === this.hoverCell.lane && cell.row === this.hoverCell.row)) {
      return
    }
    this.hoverCell = cell ? { ...cell } : null
    if (!this.hoverCell) {
      this.hideHoverTag()
      return
    }
    if (this.hoverCell.lane !== this.targetLane || this.hoverCell.row !== this.targetRow) {
      const laneNorm = wrapIndex(this.hoverCell.lane, CONTENT_LANES)
      const slotNorm = wrapIndex(this.hoverCell.row, this.periodForLane(laneNorm))
      this.options.onHoverPrefetch?.(laneNorm, slotNorm)
    }
  }

  private cancelArchivePointer() {
    this.holdingArchive = false
    this.dragTrack = null
    this.archiveMomentum = null
    this.archivePointerId = null
    this.setHoverCell(null)
    if (this.mode === 'overview') this.renderer.domElement.style.cursor = 'grab'
  }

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
      return
    }
    if (this.mode === 'overview' && this.loaded) {
      this.archiveMomentum = null
      this.holdingArchive = true
      this.archivePointerId = event.pointerId
      this.selLane.velocity = 0
      this.selRow.velocity = 0
      this.startTrack = { lane: this.selLane.value, row: this.selRow.value }
      this.archiveDrag.start(event.clientX, event.clientY, this.dragProjection(), event.timeStamp)
      this.setHoverCell(null)
      this.renderer.domElement.setPointerCapture?.(event.pointerId)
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
    if (this.holdingArchive && event.pointerId === this.archivePointerId) {
      const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : []
      for (const sample of coalesced) this.archiveDrag.move(sample.clientX, sample.clientY, sample.timeStamp)
      this.archiveDrag.move(event.clientX, event.clientY, event.timeStamp)
      if (this.archiveDrag.moved) this.downMoved = true
      if (!this.archiveDrag.active) return
      this.lastInteraction = this.simTime
      this.renderer.domElement.style.cursor = 'grabbing'
      this.dragTrack = {
        lane: this.startTrack.lane + this.archiveDrag.value.lane,
        row: this.startTrack.row + this.archiveDrag.value.row,
      }
      this.selLane.value = this.dragTrack.lane
      this.selRow.value = this.dragTrack.row
      this.pendingDragNav = true
      return
    }
    if (this.mode !== 'overview' || !this.loaded) return
    const rect = this.container.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      this.pointer.set(
        (event.clientX - rect.left) / rect.width - 0.5,
        (event.clientY - rect.top) / rect.height - 0.5,
      )
    }
    const now = performance.now()
    if (now - this.hoverClock < 55) return
    this.hoverClock = now
    const cell = this.pickPhysicalCell(event.clientX, event.clientY)
    this.setHoverCell(cell)
    this.renderer.domElement.style.cursor = cell ? 'pointer' : 'grab'
  }

  private onWheel(event: WheelEvent) {
    if (this.mode !== 'overview' || !this.loaded || this.externalPaused) return
    if (this.holdingArchive || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    event.preventDefault()
    if (this.archiveMomentum) {
      this.archiveMomentum = null
      this.dragTrack = null
      this.selLane.velocity = 0
      this.selRow.velocity = 0
    }
    const now = performance.now()
    const scale = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? this.height : 1
    const delta = THREE.MathUtils.clamp(event.deltaY * scale, -300, 300)
    if (now - this.wheelTime > 180 || Math.sign(delta) !== Math.sign(this.wheelTotal)) {
      this.wheelTotal = 0
    }
    this.wheelTime = now
    this.wheelTotal += delta
    const steps = Math.min(3, Math.floor(Math.abs(this.wheelTotal) / 100))
    if (!steps) return
    const direction = Math.sign(this.wheelTotal)
    this.wheelTotal -= direction * steps * 100
    // Jump directly to final wheel target in a single step commit.
    this.stepSelection(0, direction * steps)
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
    if (this.holdingArchive && event.pointerId === this.archivePointerId) {
      this.holdingArchive = false
      this.archivePointerId = null
      this.renderer.domElement.releasePointerCapture?.(event.pointerId)
      this.archiveDrag.move(event.clientX, event.clientY, event.timeStamp)
      if (this.archiveDrag.active) {
        const velocity = this.archiveDrag.releaseVelocity(event.timeStamp, reducedMotion())
        this.dragTrack = null
        this.archiveMomentum = {
          time: performance.now() / 1000,
          motion: new ArchivePlaneMomentum(
            { lane: this.selLane.value, row: this.selRow.value },
            velocity,
          ),
        }
        this.renderer.domElement.style.cursor = 'grab'
        return
      }
      this.dragTrack = null
      this.renderer.domElement.style.cursor = 'grab'
    }
    if (this.mode !== 'overview' || !this.loaded) return
    const dx = event.clientX - this.downX
    const dy = event.clientY - this.downY
    if (this.downMoved || Math.hypot(dx, dy) > 7) return
    const physical = this.pickPhysicalCell(event.clientX, event.clientY)
    if (!physical) return
    const laneNorm = wrapIndex(physical.lane, CONTENT_LANES)
    const rowNorm = wrapIndex(physical.row, this.periodForLane(laneNorm))
    const key = `${physical.lane}-${physical.row}`
    const now = performance.now()
    const double = this.lastPickKey === key && now - this.lastPickTime < 420
    this.lastPickKey = key
    this.lastPickTime = now
    if (double) {
      this.options.onActivateCell?.(laneNorm, rowNorm)
    } else {
      this.commitSelectionCell(physical.lane, physical.row)
      this.options.onSelectCell?.(laneNorm, rowNorm)
    }
  }

  private onPointerCancel(event: PointerEvent) {
    if (this.dragging && event.pointerId === this.dragPointer) {
      this.dragging = false
      this.renderer.domElement.style.cursor = 'grab'
    }
    if (this.holdingArchive && event.pointerId === this.archivePointerId) {
      this.cancelArchivePointer()
    }
  }

  private pickPhysicalCell(clientX: number, clientY: number): ArchiveCell | null {
    if (!this.loaded || !this.arrayHitProxy) return null
    const rect = this.container.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const t0 = performance.now()
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointerNdc, this.camera)

    // Sync lightweight 12-triangle box proxies against current world transforms.
    this.hero.updateMatrixWorld()
    this.arrayGroup.updateMatrixWorld()
    this.heroHitProxy.matrixWorld.copy(this.hero.matrixWorld)
    this.arrayHitProxy.matrixWorld.copy(this.arrayGroup.matrixWorld)

    const targets: THREE.Object3D[] = [this.heroHitProxy, this.arrayHitProxy]
    let bestDist = Infinity
    let bestCell: ArchiveCell | null = null

    const hits = this.raycaster.intersectObjects(targets, false)
    for (const hit of hits) {
      if (hit.distance >= bestDist) continue
      if (hit.object.userData.isHero) {
        bestDist = hit.distance
        bestCell = { lane: this.targetLane, row: this.targetRow }
        continue
      }
      const id = (hit as THREE.Intersection & { instanceId?: number }).instanceId
      if (id != null && id >= 0 && id < this.drawnCells.length) {
        const cell = this.drawnCells[id]
        bestDist = hit.distance
        bestCell = { lane: cell.lane, row: cell.row }
      }
    }

    for (const card of this.outgoing) {
      card.group.updateMatrixWorld()
      this.outgoingHitProxy.matrixWorld.copy(card.group.matrixWorld)
      const outHits = this.raycaster.intersectObject(this.outgoingHitProxy, false)
      if (outHits.length && outHits[0].distance < bestDist) {
        bestDist = outHits[0].distance
        bestCell = { lane: card.lane, row: card.row }
      }
    }
    this.lastPickMs = performance.now() - t0
    return bestCell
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
    data.lane = String(wrapIndex(Math.round(this.selLane.value), CONTENT_LANES))
    data.row = String(wrapIndex(Math.round(this.selRow.value), this.periodForLane(Math.round(this.selLane.value))))
    data.targetLane = String(wrapIndex(this.targetLane, CONTENT_LANES))
    data.targetRow = String(wrapIndex(this.targetRow, this.periodForLane(this.targetLane)))
    data.theme = this.themeTarget > 0.5 ? 'dark' : 'light'
    data.paused = paused ? '1' : '0'
    data.pausedBy = this.externalPaused ? 'external' : this.hiddenPaused ? 'hidden' : this.focusPaused ? 'focus' : ''
    data.cards = String(this.drawnCells.length)
    data.pool = String(this.instanceCapacity)
    data.meshes = String(this.entries.length)
    data.cover = this.info.coverUrl ? '1' : '0'
    data.webgl = this.renderer.capabilities.isWebGL2 ? 'webgl2' : 'webgl1'
    data.fog = `${this.lastFogNear.toFixed(1)},${this.lastFogFar.toFixed(1)}`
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
      cards: this.drawnCells.length,
      pool: this.instanceCapacity,
      meshes: this.entries.length,
      hero: [Number(this.hero.position.x.toFixed(3)), Number(this.hero.position.y.toFixed(3)), Number(this.hero.position.z.toFixed(3))],
      yaw: Number(this.yaw.value.toFixed(3)),
      yawTarget: Number(this.targetYaw.toFixed(3)),
      returning: this.returnHolding,
      outgoing: this.outgoing.length,
      dragging: this.holdingArchive,
      momentum: this.archiveMomentum?.motion.phase ?? 'idle',
      quality: this.qualityPreset,
      msaaSamples: this.composerTarget.samples,
      effectiveDpr: Number(this.effectiveDpr.toFixed(3)),
      renderPixels: this.renderPixels,
      drawCoverCalls: this.drawCoverCalls,
      lastPickMs: Number(this.lastPickMs.toFixed(3)),
      lastDrawCoverMs: Number(this.lastDrawCoverMs.toFixed(3)),
      lastDrawLabelMs: Number(this.lastDrawLabelMs.toFixed(3)),
      overviewCoverKey: this.lastDrawnOverviewCoverKey,
      overviewLabelKey: this.lastDrawnOverviewLabelKey,
      maxFrameMs: Number(this.maxFrameMs.toFixed(2)),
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
    this.hideHoverTag()
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    window.clearTimeout(this.resizeTimer)
    this.resizeTimer = 0
    document.removeEventListener('visibilitychange', this.onVisibilityBound)
    window.removeEventListener('blur', this.onBlurBound)
    window.removeEventListener('focus', this.onFocusBound)
    const canvas = this.renderer.domElement
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound)
    canvas.removeEventListener('pointerdown', this.onPointerDownBound)
    canvas.removeEventListener('pointermove', this.onPointerMoveBound)
    canvas.removeEventListener('pointerup', this.onPointerUpBound)
    canvas.removeEventListener('pointercancel', this.onPointerCancelBound)
    canvas.removeEventListener('pointerleave', this.onPointerLeaveBound)
    canvas.removeEventListener('wheel', this.onWheelBound)

    this.clearOutgoing()
    this.cancelOverviewArtTimers()
    this.arrayHitProxy?.dispose()
    this.arrayHitProxy = null
    this.hitProxyGeo.dispose()
    this.hitProxyMat.dispose()
    this.geometrySet.forEach((geometry) => { geometry.dispose() })
    this.materialSet.forEach((material) => { material.dispose() })
    this.textureSet.forEach((texture) => { texture.dispose() })
    this.geometrySet.clear()
    this.materialSet.clear()
    this.textureSet.clear()
    this.outgoingSpecs.length = 0
    const env = this.scene.environment
    env?.dispose()
    this.scene.environment = null
    this.ao.dispose()
    this.bokeh.dispose()
    this.smaa.dispose()
    this.output.dispose()
    this.composer.dispose()
    this.composerTarget.dispose()
    this.renderer.dispose()
    canvas.remove()
    this.arrayMeshes.length = 0
    this.arrayMaterials.length = 0
    this.entries.length = 0
    this.heroHitMeshes = []
    this.labelTexture = null
    this.overviewLabelTexture = null
    this.labelMat = null
    this.labelPlane = null
    this.coverTexture = null
    this.overviewCoverTexture = null
    this.coverMaterial = null
    this.coverMesh = null
    this.overlay = null
    this.writeStats()
  }
}
