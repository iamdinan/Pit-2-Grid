import * as THREE from 'three'

// Draws the scene to a high dynamic range buffer, adds bloom, then grades and tone maps it to the
// screen. Written against plain three.js because the usual postprocessing package does not
// support this version of three yet.

const vertexShader = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`

const pass = (fragmentShader, uniforms, extra) =>
  new THREE.RawShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra })

const downMaterial = pass(
  /* glsl */ `
  precision highp float;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  uniform float uFirst;
  varying vec2 vUv;
  vec3 tap(vec2 o) { return min(texture2D(tMap, vUv + o * uTexel).rgb, vec3(40.0)); }
  vec3 soft(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25 * uFirst); } // keeps single bright pixels from flickering
  void main() {
    vec3 a = soft(tap(vec2(-1.0, -1.0))) + soft(tap(vec2(1.0, -1.0))) + soft(tap(vec2(-1.0, 1.0))) + soft(tap(vec2(1.0, 1.0)));
    vec3 b = soft(tap(vec2(0.0, -2.0))) + soft(tap(vec2(-2.0, 0.0))) + soft(tap(vec2(2.0, 0.0))) + soft(tap(vec2(0.0, 2.0)));
    vec3 c = a * 0.16 + b * 0.05 + soft(tap(vec2(0.0))) * 0.16;
    if (uFirst > 0.5) {
      float peak = max(c.r, max(c.g, c.b));
      c *= smoothstep(0.75, 2.2, peak);
    }
    gl_FragColor = vec4(c, 1.0);
  }`,
  { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
)

const upMaterial = pass(
  /* glsl */ `
  precision highp float;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  varying vec2 vUv;
  vec3 tap(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 c = tap(0.0, 0.0) * 4.0
      + (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 2.0
      + tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
    gl_FragColor = vec4(c / 16.0, 1.0);
  }`,
  { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
  { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true },
)

const finalMaterial = pass(
  /* glsl */ `
  precision highp float;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  uniform sampler2D tScene, tBloom;
  uniform float uBloom, uBlur, uTime, uAspect, uVignette, uDrops, uShock, uSaturation;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // raindrops on the lens: each cell holds one drop that appears, sits and slides off
  vec2 drops(vec2 uv, float cells, float speed) {
    vec2 g = uv * vec2(uAspect, 1.0) * cells;
    vec2 id = floor(g);
    float seed = hash(id);
    float life = fract(uTime * speed * (0.5 + seed) + seed * 9.0);
    vec2 centre = vec2(0.3 + 0.4 * hash(id + 3.1), 0.75 - 0.5 * life * life);
    vec2 d = fract(g) - centre;
    float r = (0.06 + 0.13 * hash(id + 7.7)) * step(0.45, seed) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.7, life);
    float inside = smoothstep(r, r * 0.55, length(d));
    return -d * inside * 0.32;
  }

  void main() {
    vec2 uv = vUv;
    if (uDrops > 0.01) uv += (drops(uv, 7.0, 0.16) + drops(uv + 0.37, 13.0, 0.22)) * uDrops;

    vec2 away = uv - vec2(0.5, 0.52);
    float reach = length(away * vec2(uAspect, 1.0));
    vec3 c;
    if (uBlur > 0.002) {
      // streaks towards the edges at speed; the middle, where the car is, stays sharp
      vec2 dir = away * uBlur * smoothstep(0.24, 1.0, reach);
      float jitter = hash(gl_FragCoord.xy + fract(uTime) * 61.0) * 0.16;
      c = vec3(0.0);
      for (int i = 0; i < 6; i++) c += texture2D(tScene, uv - dir * (float(i) / 6.0 + jitter)).rgb;
      c /= 6.0;
    } else c = texture2D(tScene, uv).rgb;

    if (uShock > 0.01) {
      c.r = texture2D(tScene, uv + away * 0.02 * uShock).r;
      c.b = texture2D(tScene, uv - away * 0.02 * uShock).b;
    }
    c += texture2D(tBloom, uv).rgb * uBloom;

    c *= 1.0 - uVignette * smoothstep(0.35, 1.25, reach);
    c = ACESFilmicToneMapping(c);
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(luma), c, uSaturation);
    c = sRGBTransferOETF(vec4(max(c, 0.0), 1.0)).rgb;
    c += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 113.0) - 0.5) * 0.014; // fine grain also hides banding
    gl_FragColor = vec4(c, 1.0);
  }`,
  {
    tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, uBlur: { value: 0 }, uTime: { value: 0 },
    uAspect: { value: 1 }, uVignette: { value: 0.32 }, uDrops: { value: 0 }, uShock: { value: 0 }, uSaturation: { value: 1.12 },
    toneMappingExposure: { value: 1 },
  },
)

const triangle = new THREE.BufferGeometry()
triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
const quad = new THREE.Mesh(triangle, finalMaterial)
quad.frustumCulled = false
const quadScene = new THREE.Scene()
quadScene.add(quad)
const quadCamera = new THREE.Camera()

const LEVELS = 5
// packed HDR colour, 32 bits a pixel: half the memory traffic of half floats, which matters most
// on integrated graphics with multisampling
const HDR = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type }

export class Pipeline {
  constructor(gl) {
    this.gl = gl
    this.key = ''
  }

  resize(quality, scale) {
    const size = this.gl.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(scale).floor()
    const w = Math.max(2, size.x)
    const h = Math.max(2, size.y)
    const key = `${w}x${h}/${quality.samples}/${quality.bloom}`
    if (key === this.key) return
    this.dispose()
    this.key = key
    this.scene = new THREE.WebGLRenderTarget(w, h, { ...HDR, samples: quality.samples })
    this.mips = quality.bloom
      ? Array.from({ length: LEVELS }, (_, i) =>
          new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { ...HDR, depthBuffer: false }))
      : []
  }

  draw(material, target) {
    quad.material = material
    this.gl.setRenderTarget(target)
    this.gl.render(quadScene, quadCamera)
  }

  render(scene, camera, look, quality, scale = 1) {
    const { gl } = this
    this.resize(quality, scale)
    gl.autoClear = true
    gl.setRenderTarget(this.scene)
    gl.render(scene, camera)

    const { mips } = this
    if (mips.length) {
      gl.shadowMap.autoUpdate = false
      for (let i = 0; i < mips.length; i++) {
        const from = i ? mips[i - 1] : this.scene
        downMaterial.uniforms.tMap.value = from.texture
        downMaterial.uniforms.uTexel.value.set(1 / from.width, 1 / from.height)
        downMaterial.uniforms.uFirst.value = i ? 0 : 1
        this.draw(downMaterial, mips[i])
      }
      gl.autoClear = false // each level adds onto the one above
      for (let i = mips.length - 1; i > 0; i--) {
        upMaterial.uniforms.tMap.value = mips[i].texture
        upMaterial.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height)
        this.draw(upMaterial, mips[i - 1])
      }
      gl.autoClear = true
      gl.shadowMap.autoUpdate = true
    }

    const u = finalMaterial.uniforms
    u.tScene.value = this.scene.texture
    u.tBloom.value = mips[0]?.texture ?? null
    u.uBloom.value = mips.length ? look.bloom : 0
    u.uBlur.value = quality.blur ? look.blur : 0
    u.uTime.value = look.time % 100
    u.uAspect.value = this.scene.width / this.scene.height
    u.uDrops.value = look.drops
    u.uShock.value = look.shock
    u.toneMappingExposure.value = look.exposure
    this.draw(finalMaterial, null)
  }

  dispose() {
    this.scene?.dispose()
    this.mips?.forEach((mip) => mip.dispose())
    this.key = ''
  }
}
