import * as THREE from 'three'
import { getNoise } from './textures.js'

// Light, sky and weather. `mood` holds the values in use right now; it eases towards the preset
// for the chosen time of day and weather, so switching fades instead of cutting.

const PRESETS = {
  day: {
    sunDir: [0.5, 0.72, -0.34], sun: '#fff1da', sunPower: 4.2,
    top: '#1f5fae', horizon: '#b9d4ea', glow: '#fff3d6', glowPower: 0.5,
    ground: '#66665e', fog: '#b4cbdd', fogDensity: 0.00085,
    cloud: '#ffffff', cloudAmount: 0.26, stars: 0, night: 0, exposure: 0.92, ambient: 0.95,
  },
  sunset: {
    sunDir: [-0.86, 0.2, -0.36], sun: '#ff9c50', sunPower: 4.6,
    top: '#2a3f78', horizon: '#ffb072', glow: '#ff7a2e', glowPower: 1.5,
    ground: '#4d4238', fog: '#d99a78', fogDensity: 0.0011,
    cloud: '#ffb990', cloudAmount: 0.55, stars: 0.05, night: 0.25, exposure: 0.95, ambient: 0.8,
  },
  night: {
    sunDir: [0.3, 0.85, 0.25], sun: '#dfe9ff', sunPower: 3.5,
    top: '#03060f', horizon: '#141d33', glow: '#31406b', glowPower: 0.15,
    ground: '#0c0f12', fog: '#0d1424', fogDensity: 0.0016,
    cloud: '#1a2238', cloudAmount: 0.4, stars: 1, night: 1, exposure: 1.16, ambient: 1,
  },
}

const RAIN = {
  day: { top: '#5f6d7b', horizon: '#9aa7b1', fog: '#8f9ca6', sunPower: 1.1, cloud: '#c3ccd4' },
  sunset: { top: '#3d4058', horizon: '#a88078', fog: '#8a7370', sunPower: 1.3, cloud: '#a98a86' },
  night: { top: '#05070d', horizon: '#161c2a', fog: '#121826', sunPower: 1.7, cloud: '#1b2130' },
}

const COLORS = ['sun', 'top', 'horizon', 'glow', 'ground', 'fog', 'cloud']
const NUMBERS = ['sunPower', 'glowPower', 'fogDensity', 'cloudAmount', 'stars', 'night', 'exposure', 'ambient', 'wet', 'sunVisible']

function resolve(time, weather) {
  const p = { ...PRESETS[time], wet: 0, sunVisible: time === 'night' ? 0 : 1 }
  if (weather === 'rain')
    Object.assign(p, RAIN[time], { cloudAmount: 1, stars: 0, wet: 1, sunVisible: 0, glowPower: p.glowPower * 0.25, fogDensity: p.fogDensity * 2.1 })
  return {
    sunDir: new THREE.Vector3(...p.sunDir).normalize(),
    ...Object.fromEntries(COLORS.map((key) => [key, new THREE.Color(p[key])])),
    ...Object.fromEntries(NUMBERS.map((key) => [key, p[key]])),
  }
}

export const mood = resolve('day', 'dry')
let target = mood
let targetKey = ''

/** Shared by every shader that reacts to weather or time of day. */
export const worldUniforms = {
  uNoise: { value: null },
  uTime: { value: 0 },
  uWet: { value: 0 },
  uNight: { value: 0 },
  uReflect: { value: null },
  uReflectMatrix: { value: new THREE.Matrix4() },
  uReflectOn: { value: 0 },
}

/** Move the mood towards the chosen preset. Returns how far it still has to go (0 when settled). */
export function updateMood(time, weather, dt, instant = false) {
  const key = `${time}/${weather}`
  if (key !== targetKey) {
    targetKey = key
    target = resolve(time, weather)
  }
  const k = instant ? 1 : 1 - Math.exp(-dt * 2.6)
  let left = mood.sunDir.distanceTo(target.sunDir)
  mood.sunDir.lerp(target.sunDir, k).normalize()
  for (const name of COLORS) {
    left += Math.abs(mood[name].r - target[name].r) + Math.abs(mood[name].b - target[name].b)
    mood[name].lerp(target[name], k)
  }
  for (const name of NUMBERS) {
    left += Math.abs(mood[name] - target[name])
    mood[name] += (target[name] - mood[name]) * k
  }
  worldUniforms.uNoise.value ??= getNoise()
  worldUniforms.uTime.value += dt
  worldUniforms.uWet.value = mood.wet
  worldUniforms.uNight.value = mood.night
  Object.assign(skyMaterial.uniforms.uStars, { value: mood.stars })
  const u = skyMaterial.uniforms
  u.uGlowPower.value = mood.glowPower
  u.uCloudAmount.value = mood.cloudAmount
  u.uSunVisible.value = mood.sunVisible
  return left
}

export const skyMaterial = new THREE.ShaderMaterial({
  name: 'Sky',
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uNoise: worldUniforms.uNoise,
    uTime: worldUniforms.uTime,
    uSunDir: { value: mood.sunDir },
    uSun: { value: mood.sun },
    uTop: { value: mood.top },
    uHorizon: { value: mood.horizon },
    uGlow: { value: mood.glow },
    uGround: { value: mood.fog },
    uCloud: { value: mood.cloud },
    uGlowPower: { value: 0 },
    uCloudAmount: { value: 0 },
    uSunVisible: { value: 1 },
    uStars: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
      gl_Position.z = gl_Position.w; // on the far plane, so only uncovered pixels are shaded
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise;
    uniform vec3 uSunDir, uSun, uTop, uHorizon, uGlow, uGround, uCloud;
    uniform float uTime, uGlowPower, uCloudAmount, uSunVisible, uStars;
    varying vec3 vDir;
    void main() {
      vec3 dir = normalize(vDir);
      float h = max(dir.y, 0.0);
      vec3 col = mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, h), 0.55));
      float towards = max(dot(dir, uSunDir), 0.0);
      // warm haze around the sun, strongest near the horizon
      col += uGlow * uGlowPower * (pow(towards, 6.0) * 0.35 + pow(towards, 48.0) * 0.6) * (1.0 - h * 0.6);

      vec2 cp = dir.xz / (dir.y + 0.16);
      if (uStars > 0.01) {
        vec2 sp = dir.xz / (dir.y + 0.35) * 2.6;
        float star = texture2D(uNoise, sp, -8.0).g;
        col += vec3(0.8, 0.88, 1.0) * smoothstep(0.985, 1.0, star) * uStars * smoothstep(0.03, 0.3, h) * 0.9;
      }
      float a = texture2D(uNoise, cp * 0.085 + uTime * 0.0006).r;
      float b = texture2D(uNoise, cp * 0.23 - uTime * 0.0004).a;
      float density = a * 0.68 + b * 0.32;
      float cover = smoothstep(1.02 - uCloudAmount * 0.75, 1.22 - uCloudAmount * 0.6, density + 0.28);
      float edge = smoothstep(0.02, 0.2, dir.y);
      vec3 cloud = uCloud * (0.72 + 0.4 * b) + uGlow * uGlowPower * pow(towards, 5.0) * 0.5;
      col = mix(col, cloud, cover * edge * 0.85);

      // the disc itself, partly hidden by cloud
      float disc = smoothstep(0.99955, 0.9998, towards) * uSunVisible;
      col += uSun * disc * 28.0 * (1.0 - cover * edge * 0.9);
      col = mix(col, uGround, smoothstep(0.03, -0.06, dir.y));
      gl_FragColor = vec4(col, 1.0);
    }`,
})
