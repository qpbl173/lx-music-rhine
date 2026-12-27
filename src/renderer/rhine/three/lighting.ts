import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

/** Studio illumination shared by the detail cassette and the 360° viewer. */
export function createArchiveLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  renderer.toneMappingExposure = 1.05
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  scene.environment = pmrem.fromScene(room, 0.04).texture
  room.dispose()
  pmrem.dispose()
  scene.environmentIntensity = 0.48
  scene.add(new THREE.HemisphereLight('#fffaf5', '#b4a18c', 0.65))
  const key = new THREE.DirectionalLight('#fff7ed', 1.4)
  key.position.set(-6, 14, -5)
  const fill = new THREE.DirectionalLight('#ffffff', 0.6)
  fill.position.set(7, 8, -10)
  scene.add(key, fill)
  return key
}

interface Baseline {
  background: THREE.Color
  fog?: THREE.Color
  intensity: number
  exposure: number
  lights: Array<{ light: THREE.Light, intensity: number }>
  floor?: { material: THREE.MeshStandardMaterial, color: THREE.Color }
}
const baselines = new WeakMap<THREE.Scene, Baseline>()
const DARK_BG = new THREE.Color('#11181b')
const DARK_FLOOR = new THREE.Color('#192125')
const DARK_MIST = new THREE.Color('#263136')

/** 0 = warm paper light theme, 1 = dark observation deck. */
export function themeEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, amount: number) {
  let baseline = baselines.get(scene)
  if (!baseline) {
    const lights: Baseline['lights'] = []
    scene.traverse(object => {
      if (object instanceof THREE.Light) lights.push({ light: object, intensity: object.intensity })
    })
    const floor = scene.getObjectByName('archive-floor') as THREE.Mesh | undefined
    const material = floor?.material as THREE.MeshStandardMaterial | undefined
    baseline = {
      background: (scene.background as THREE.Color).clone(),
      fog: scene.fog?.color.clone(),
      intensity: scene.environmentIntensity,
      exposure: renderer.toneMappingExposure,
      lights,
      floor: material ? { material, color: material.color.clone() } : undefined,
    }
    baselines.set(scene, baseline)
  }
  if (scene.background instanceof THREE.Color) (scene.background).copy(baseline.background).lerp(DARK_BG, amount)
  if (scene.fog && baseline.fog) scene.fog.color.copy(baseline.fog).lerp(DARK_MIST, amount)
  if (baseline.floor) baseline.floor.material.color.copy(baseline.floor.color).lerp(DARK_FLOOR, amount)
  scene.environmentIntensity = THREE.MathUtils.lerp(baseline.intensity, 0.32, amount)
  renderer.toneMappingExposure = THREE.MathUtils.lerp(baseline.exposure, 0.98, amount)
  for (const { light, intensity } of baseline.lights) light.intensity = intensity * (1 - 0.35 * amount)
}
