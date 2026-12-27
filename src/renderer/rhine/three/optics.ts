// Rhine archive optics — ported from RhineLabUI (MIT, LBEILC) `glass-reveal.ts`,
// `internal-optics.ts`, `theme-material.ts` and the material pipeline in `scene.ts`
// / `appearance.ts`. Only what the standalone cassette & assembly viewers need.
import * as THREE from 'three'

export const FROSTED_ROUGHNESS = 0.42
export const CLEAR_ROUGHNESS = 0.008
const FROST_SPAN = 0.016

export const frostedTransmissionGLSL = `
float archiveTransmissionLod(float roughness, float ior, vec2 samplerSize) {
  float nativeLod = log2(samplerSize.x) * roughness * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float strength = clamp((roughness - ${CLEAR_ROUGHNESS}) / ${FROSTED_ROUGHNESS - CLEAR_ROUGHNESS}, 0.0, 1.0);
  float panelPixels = length(vArchiveProjectedAxis * samplerSize);
  float clearLod = log2(samplerSize.x) * ${CLEAR_ROUGHNESS} * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float boundedLod = log2(max(exp2(clearLod), panelPixels * ${FROST_SPAN} * pow(strength, 1.15)));
  return mix(nativeLod, min(nativeLod, boundedLod), archiveQuality);
}`

export const glassRevealGLSL = `
float glassRevealAtHeight(float progress, float height) {
  float edge = 1.0 - ${1 + 2 * 0.12} * clamp(progress, 0.0, 1.0);
  return smoothstep(edge, edge + ${2 * 0.12}, clamp(height, 0.0, 1.0));
}`

const GLASS_SURFACE = 'Frosted_Polymer'

interface OpticalSurface { color: string, roughness: number, opacity: number, order: number, blend?: boolean }

const INTERNAL_OPTICS: Record<string, OpticalSurface> = {
  Optical_Glass_Body: { color: '#929894', roughness: 0.38, opacity: 0.27, order: 20, blend: true },
  Optical_Glass_Roof: { color: '#929b94', roughness: 0.34, opacity: 0.42, order: 24, blend: true },
  Optical_Glass_Edge: { color: '#edf0e7', roughness: 0.19, opacity: 0.9, order: 28, blend: true },
  Optical_Bridge_Glass: { color: '#a0aca2', roughness: 0.32, opacity: 0.36, order: 26, blend: true },
}

export function configureInternalOptics(name: string, mat: THREE.MeshPhysicalMaterial) {
  const surface = INTERNAL_OPTICS[name]
  if (!surface) return
  mat.color.set(surface.color)
  mat.roughness = surface.roughness
  mat.metalness = 0.015
  mat.clearcoat = 0.42
  mat.clearcoatRoughness = 0.24
  mat.opacity = surface.opacity
  mat.transmission = 0
  mat.transparent = false
  mat.blending = THREE.CustomBlending
  mat.blendEquation = THREE.AddEquation
  mat.blendSrc = THREE.SrcAlphaFactor
  mat.blendDst = THREE.OneMinusSrcAlphaFactor
  mat.blendSrcAlpha = THREE.OneFactor
  mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  mat.depthWrite = false
  mat.side = THREE.FrontSide
  mat.userData.opticalOrder = surface.order
}

function internalOpticsFragment(source: string) {
  return source.replace(
    '#include <opaque_fragment>',
    `diffuseColor.a = min(0.86, opacity + 0.42 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0));
     #include <opaque_fragment>`,
  )
}

const THEME_SURFACES: Record<string, string> = {
  Frosted_Polymer: '#626b70',
  Ivory_Edges: '#687277',
  Optical_Diffuser: '#192226',
  Titanium_Fasteners: '#b1b9bb',
  Index_Inlay: '#c6a36b',
  Printed_Label: '#303a3e',
  Subsurface_Optics: '#939e9f',
  Optical_Edges: '#bbc3bc',
  Carbon_Ink: '#b6bdb8',
}

/** Adds a `rhineTheme` (0 light → 1 dark) surface remap to an existing material. */
export function themeMaterial(material: THREE.Material, name: string): { value: number } {
  const amount = { value: 0 }
  // eslint-disable-next-line @typescript-eslint/unbound-method -- captured only to chain the previous shader hook, always invoked with the material as `this`
  const before = material.onBeforeCompile
  const cache = material.customProgramCacheKey()
  const color = new THREE.Color(THEME_SURFACES[name] ?? (name.includes('Orange') ? '#bb8850' : '#969f9f'))
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.rhineTheme = amount
    shader.uniforms.rhineDarkSurface = { value: color }
    shader.uniforms.rhineSubduedIndex = { value: 0 }
    shader.fragmentShader = 'uniform float rhineTheme; uniform vec3 rhineDarkSurface; uniform float rhineSubduedIndex;\n' + shader.fragmentShader
    const printed = name === 'Printed_Canvas'
    const anchor = printed ? '#include <opaque_fragment>' : '#include <roughnessmap_fragment>'
    const dark = printed
      ? 'mix(vec3(0.023, 0.032, 0.037), vec3(0.78, 0.78, 0.71), 1.0 - smoothstep(0.12, 0.65, dot(diffuseColor.rgb, vec3(.2126,.7152,.0722))))'
      : name === 'Frosted_Polymer'
        ? 'mix(rhineDarkSurface, vec3(0.92, 0.96, 0.97), glassRevealAtHeight(archiveClarity, vArchiveHeight))'
        : name === 'Index_Inlay'
          ? 'mix(rhineDarkSurface, vec3(0.030, 0.042, 0.048), rhineSubduedIndex)'
          : 'rhineDarkSurface'
    const output = printed ? 'outgoingLight' : 'diffuseColor.rgb'
    shader.fragmentShader = shader.fragmentShader.replace(anchor, `${output} = mix(${output}, ${dark}, rhineTheme);\n${anchor}`)
  }
  material.customProgramCacheKey = () => `${cache}-rhine-theme-${name}-false`
  return amount
}

export interface ArchiveUniforms {
  clarity: { value: number }
  quality: { value: number }
}

/**
 * Applies the RhineLabUI material treatment for one GLB surface and returns
 * per-mesh uniforms (materials are per-mesh clones that share the clarity value).
 */
export function prepareArchiveMaterial(
  source: THREE.MeshStandardMaterial,
  name: string,
  glow = 0.6,
) {
  const mat = source.clone() as THREE.MeshPhysicalMaterial
  mat.envMapIntensity = glow
  if (name === 'Frosted_Polymer') {
    // Closed glass slab: Three's double-sided transmission pass would add a second
    // opaque jacket between the inner spools and the emulsion (see RhineLabUI appearance.ts).
    mat.side = THREE.FrontSide
    mat.color.set('#fffdfa')
    mat.transmission = 0.9
    mat.thickness = 0.12
    mat.roughness = 0.21
    mat.ior = 1.46
    mat.attenuationColor = new THREE.Color('#eee6df')
    mat.attenuationDistance = 2
  }
  if (name === 'Internal_Ceramic') {
    mat.color.set('#c7beb6')
    mat.roughness = 0.6
  }
  if (name === 'Printed_Label') mat.color.set('#eae5dc')
  if (name === 'Ivory_Edges') {
    mat.color.set('#f0e7df')
    mat.roughness = 0.31
    mat.transmission = 0.65
    mat.thickness = 0.04
  }
  if (name === 'Optical_Diffuser') {
    mat.color.set('#e2dad4')
    mat.transmission = 0
    mat.roughness = 0.7
  }
  if (name === 'Subsurface_Optics') {
    mat.color.set('#b9a696')
    mat.roughness = 0.48
    mat.metalness = 0.05
  }
  if (name === 'Optical_Edges') {
    mat.transmission = 0
    mat.color.set('#d4c7be')
    mat.roughness = 0.26
    mat.metalness = 0.08
  }
  configureInternalOptics(name, mat)

  const clarity = { value: 0 }
  const quality = { value: 1 }
  if (name === GLASS_SURFACE) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.archiveQuality = quality
      shader.uniforms.archiveClarity = clarity
      shader.vertexShader =
        'varying float vArchiveHeight;\nvarying vec2 vArchiveProjectedAxis;\n' + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvArchiveHeight = position.y / 3.7;',
      )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvArchiveProjectedAxis = 1.85 * vec2(projectionMatrix[0][0] * modelViewMatrix[1][0], projectionMatrix[1][1] * modelViewMatrix[1][1]) / max(0.0001, abs(mvPosition.z));',
      )
      shader.fragmentShader =
        'uniform float archiveQuality;\nuniform float archiveClarity;\nvarying float vArchiveHeight;\nvarying vec2 vArchiveProjectedAxis;\n' +
        glassRevealGLSL + '\n' +
        shader.fragmentShader
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <transmission_pars_fragment>',
        frostedTransmissionGLSL + '\n' + THREE.ShaderChunk.transmission_pars_fragment.replace(
          'float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );',
          'float lod = archiveTransmissionLod(roughness, ior, transmissionSamplerSize);',
        ),
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= mix(mix(vec3(0.40, 0.30, 0.20), vec3(1.0, 0.98, 0.94), smoothstep(0.1, 1.0, vArchiveHeight)), vec3(1.0), archiveQuality);',
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.28, ${FROSTED_ROUGHNESS}, archiveQuality), ${CLEAR_ROUGHNESS}, glassRevealAtHeight(archiveClarity, vArchiveHeight));`,
      )
    }
    mat.customProgramCacheKey = () => `rhine-archive-glass-${name}`
  } else if (mat.userData.opticalOrder) {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = internalOpticsFragment(shader.fragmentShader)
    }
  }
  const themeAmount = themeMaterial(mat, name)
  return { mat, clarity, quality, themeAmount }
}

export function applyGlassClarity(mat: THREE.MeshPhysicalMaterial, name: string, clarity: number) {
  if (name !== GLASS_SURFACE) return
  mat.thickness = THREE.MathUtils.lerp(0.12, 0.008, clarity)
  mat.roughness = THREE.MathUtils.lerp(0.21, 0.008, clarity)
  mat.transmission = THREE.MathUtils.lerp(0.9, 0.985, clarity)
  mat.attenuationDistance = THREE.MathUtils.lerp(2, 10, clarity)
}
