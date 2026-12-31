// Ported from RhineLabUI `src/shared-depth.ts` (MIT, LBEILC).
// Emits BokehPass's packed HalfFloat depth alongside the SSAOPass normal buffer
// so AO and depth-of-field share one geometry pass per frame.
import * as THREE from 'three'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { BokehPass, type BokehPassParameters } from 'three/addons/postprocessing/BokehPass.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export class SharedDepthAO extends SSAOPass {
  private readonly packed: THREE.Texture
  private sharing = true
  private readonly savedColor = new THREE.Color()
  private readonly depthClear = new Float32Array([1, 1, 1, 1])

  constructor(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, kernel = 32) {
    super(scene, camera, width, height, kernel)
    this.ssaoRenderTarget.depthBuffer = false
    this.blurRenderTarget.depthBuffer = false
    this.packed = this.normalRenderTarget.texture.clone()
    this.packed.name = 'Archive.packedDepth'
    this.normalRenderTarget.textures.push(this.packed)
    this.normalMaterial.onBeforeCompile = (shader) => {
      if (!this.sharing) return
      shader.vertexShader = 'varying vec2 vArchiveZW;\n' + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvArchiveZW = gl_Position.zw;',
      )
      shader.fragmentShader =
        'varying vec2 vArchiveZW;\nlayout(location = 1) out vec4 archivePackedDepth;\n#include <packing>\n' +
        shader.fragmentShader
      shader.fragmentShader = shader.fragmentShader.replace(
        'void main() {',
        'void main() {\narchivePackedDepth = packDepthToRGBA(0.5 * vArchiveZW.x / vArchiveZW.y + 0.5);',
      )
    }
    this.normalMaterial.customProgramCacheKey = () => `archive-normal-packed-depth-v1-${String(this.sharing)}`
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
    delta: number,
    mask: boolean,
  ) {
    const hidden: THREE.Object3D[] = []
    this.scene.traverseVisible((object) => {
      if (object.userData.excludeFromAO) hidden.push(object)
    })
    for (const object of hidden) object.visible = false
    try {
      super.render(renderer, write, read, delta, mask)
    } finally {
      for (const object of hidden) object.visible = true
    }
  }

  isSharing(): boolean {
    return this.sharing
  }

  setSharing(enabled: boolean) {
    if (enabled === this.sharing) return
    this.normalRenderTarget.dispose()
    this.sharing = enabled
    this.normalRenderTarget.textures.length = 1
    if (enabled) this.normalRenderTarget.textures.push(this.packed)
    this.normalMaterial.needsUpdate = true
  }

  _renderOverride(
    renderer: THREE.WebGLRenderer,
    material: THREE.Material,
    target: THREE.WebGLRenderTarget,
    color: THREE.ColorRepresentation,
    alpha: number,
  ) {
    renderer.getClearColor(this.savedColor)
    const savedAlpha = renderer.getClearAlpha()
    const autoClear = renderer.autoClear
    const override = this.scene.overrideMaterial
    renderer.setRenderTarget(target)
    renderer.autoClear = false
    renderer.setClearColor(color, alpha)
    renderer.clear()
    const gl = renderer.getContext() as WebGL2RenderingContext
    if (this.sharing) gl.clearBufferfv(gl.COLOR, 1, this.depthClear)
    this.scene.overrideMaterial = material
    try {
      renderer.render(this.scene, this.camera)
    } finally {
      this.scene.overrideMaterial = override
      renderer.autoClear = autoClear
      renderer.setClearColor(this.savedColor, savedAlpha)
    }
  }

  override dispose() {
    super.dispose()
    this.packed.dispose()
  }
}

export class SharedDepthBokeh extends BokehPass {
  private readonly quad: FullScreenQuad
  private readonly source: () => SharedDepthAO

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    params: BokehPassParameters,
    source: () => SharedDepthAO,
  ) {
    super(scene, camera, params)
    this.source = source
    this.quad = new FullScreenQuad(this.materialBokeh)
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
    delta: number,
    mask: boolean,
  ) {
    const ao = this.source()
    const uniforms = this.uniforms as Record<string, { value: unknown }>
    // Always reuse downsampled packed depth from SharedDepthAO via hardware bilinear
    // filtering — zero extra full-scene depth pass for low-frequency Bokeh.
    if (!ao.enabled || !ao.isSharing()) {
      super.render(renderer, write, read, delta, mask)
      return
    }
    const originalDepth = uniforms.tDepth.value
    uniforms.tDepth.value = ao.normalRenderTarget.textures[1]
    uniforms.tColor.value = read.texture
    uniforms.nearClip.value = (this.camera as THREE.PerspectiveCamera).near
    uniforms.farClip.value = (this.camera as THREE.PerspectiveCamera).far
    const autoClear = renderer.autoClear
    renderer.autoClear = false
    renderer.setRenderTarget(this.renderToScreen ? null : write)
    if (!this.renderToScreen) renderer.clear()
    try {
      this.quad.render(renderer)
    } finally {
      uniforms.tDepth.value = originalDepth
      renderer.autoClear = autoClear
    }
  }

  override dispose() {
    super.dispose()
    this.quad.dispose()
  }
}
