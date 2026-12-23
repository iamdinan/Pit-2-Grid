import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getState, useStore } from '../store.js'
import { onSimEvent, sim } from '../sim/simulation.js'
import { AXLES } from '../sim/vehicle.js'
import { mood, worldUniforms } from './atmosphere.js'
import { QUALITY } from './quality.js'

// Smoke, spray, dust, sparks and exhaust flames, all from one pool of camera-facing points.

const rand = (a, b) => a + Math.random() * (b - a)

class Pool {
  constructor(size) {
    this.size = size
    this.next = 0
    this.p = Array.from({ length: size }, () => ({ life: 0 }))
    const g = new THREE.BufferGeometry()
    const attribute = (name, n) => {
      const a = new THREE.BufferAttribute(new Float32Array(size * n), n).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    this.position = attribute('position', 3)
    this.color = attribute('aColor', 4)
    this.look = attribute('aLook', 2) // size in metres, how additive
    this.geometry = g
  }

  add(x, y, z, vx, vy, vz, options) {
    const p = this.p[this.next]
    this.next = (this.next + 1) % this.size
    Object.assign(p, { x, y, z, vx, vy, vz, age: 0, grow: 0, gravity: 0, drag: 1.5, glow: 0, bounce: false }, options)
    p.life = options.life
  }

  update(dt) {
    this.p.forEach((p, i) => {
      if (p.life <= 0) {
        if (this.look.array[i * 2] !== 0) this.look.setXY(i, 0, 0)
        return
      }
      p.age += dt
      if (p.age >= p.life) {
        p.life = 0
        this.look.setXY(i, 0, 0)
        return
      }
      const slow = Math.exp(-p.drag * dt)
      p.vx *= slow
      p.vz *= slow
      p.vy = p.vy * slow - p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      if (p.bounce && p.y < 0.02) {
        p.y = 0.02
        p.vy = Math.abs(p.vy) * 0.45
      }
      const t = p.age / p.life
      const fade = (t < 0.12 ? t / 0.12 : 1) * (1 - t) ** 1.3
      this.position.setXYZ(i, p.x, p.y, p.z)
      this.color.setXYZW(i, p.r, p.g, p.b, p.alpha * fade)
      this.look.setXY(i, p.scale + p.grow * p.age, p.glow)
    })
    this.position.needsUpdate = this.color.needsUpdate = this.look.needsUpdate = true
  }
}

const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  // premultiplied: alpha 0 with colour adds light (sparks), alpha 1 covers (smoke)
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: { uScale: { value: 800 }, uNoise: worldUniforms.uNoise },
  vertexShader: /* glsl */ `
    attribute vec4 aColor;
    attribute vec2 aLook;
    uniform float uScale;
    varying vec4 vColor;
    varying float vGlow;
    varying vec2 vTurn;
    varying vec2 vPatch;
    void main() {
      float seed = fract(float(gl_VertexID) * 0.618034) * 6.2832;
      vTurn = vec2(cos(seed), sin(seed));
      vPatch = vec2(seed * 0.37, seed * 0.83);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vColor = aColor;
      vGlow = aLook.y;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aLook.x > 0.0 ? clamp(aLook.x * uScale / max(-mv.z, 0.4), 1.5, 420.0) : 0.0;
      vColor.a *= smoothstep(0.5, 2.2, -mv.z); // no fog bank right on the lens
      if (aLook.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise;
    varying vec4 vColor;
    varying float vGlow;
    varying vec2 vTurn;
    varying vec2 vPatch;
    void main() {
      vec2 p = gl_PointCoord - 0.5;
      float d = length(p) * 2.0;
      float soft = smoothstep(1.0, mix(0.0, 0.35, vGlow), d);
      if (vGlow < 0.5) {
        // tear the edges so puffs read as smoke, not discs
        p = vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x);
        float wisp = texture2D(uNoise, p * 0.32 + vPatch).r;
        soft *= smoothstep(0.18, 0.72, wisp + (0.55 - d) * 0.55);
      }
      float a = vColor.a * soft;
      gl_FragColor = vec4(vColor.rgb * a, a * (1.0 - vGlow));
    }`,
})

const tone = new THREE.Color()

function emitFor(pool, car, dt, wet, share) {
  const speed = car.speed
  const sin = Math.sin(car.heading)
  const cos = Math.cos(car.heading)
  const at = (side, along) => [car.x + cos * side + sin * along, car.z - sin * side + cos * along]
  const chance = (rate) => Math.random() < rate * dt * share

  // outside light colours smoke and spray
  tone.copy(mood.fog).lerp(mood.sun, 0.35 * (1 - wet)).multiplyScalar(0.55 + mood.sunPower * 0.08)

  for (const side of [-0.84, 0.84]) {
    const [rx, rz] = at(side, AXLES.rear - 0.25)
    const skid = Math.max(car.slide - 0.22, car.wheelspin - 0.3, 0)
    if (wet < 0.5 && skid > 0 && car.surface.drag < 1 && speed > 0.8 && chance(80 * Math.min(1, skid * 2)))
      pool.add(rx, 0.15, rz, car.vx * 0.12 + rand(-0.6, 0.6), rand(0.4, 1.2), car.vz * 0.12 + rand(-0.6, 0.6), {
        life: rand(0.9, 2), scale: 0.6, grow: 2.1, alpha: 0.6, r: tone.r, g: tone.g, b: tone.b,
      })
    if (car.surface.drag > 1 && speed > 6 && chance(60)) {
      const gravel = car.surface.name === 'gravel'
      pool.add(rx, 0.12, rz, car.vx * 0.3 + rand(-1, 1), rand(0.8, 2.6), car.vz * 0.3 + rand(-1, 1), {
        life: rand(0.7, 1.5), scale: 0.6, grow: 2, alpha: gravel ? 0.8 : 0.5, gravity: 1.5,
        r: tone.r * (gravel ? 0.72 : 0.42), g: tone.g * (gravel ? 0.6 : 0.42), b: tone.b * (gravel ? 0.42 : 0.24),
      })
    }
    if (wet > 0.3 && speed > 9) {
      const amount = Math.min(1, speed / 65)
      if (chance(95 * amount))
        pool.add(rx + rand(-0.15, 0.15), 0.25, rz, car.vx * 0.35 + rand(-0.8, 0.8), rand(1.2, 3) * amount, car.vz * 0.35 + rand(-0.8, 0.8), {
          life: rand(0.6, 1.4), scale: 0.6, grow: 3.4 * amount, alpha: 0.42 * wet, gravity: 1.2, drag: 1.2, r: tone.r * 1.1, g: tone.g * 1.1, b: tone.b * 1.1,
        })
    }
  }
  if (car.locking > 0.3)
    for (const side of [-0.84, 0.84]) {
      const [fx, fz] = at(side, AXLES.front - 0.2)
      if (chance(60)) pool.add(fx, 0.12, fz, car.vx * 0.1, 0.8, car.vz * 0.1, { life: 1, scale: 0.4, grow: 2, alpha: 0.35, r: tone.r, g: tone.g, b: tone.b })
    }

  // titanium skid blocks throwing sparks when the car runs low at speed
  if (wet < 0.5 && speed > 66 && Math.sin(car.distance * 0.043) + Math.sin(car.distance * 0.0171) > 1.15) sparks(pool, car, chance(130) ? 3 : 0, at)
}

function sparks(pool, car, count, at) {
  for (let i = 0; i < count; i++) {
    const [x, z] = at(rand(-0.3, 0.3), rand(-1.9, -0.6))
    const keep = rand(0.35, 0.8)
    pool.add(x, 0.05, z, car.vx * keep + rand(-1.6, 1.6), rand(0.4, 3.4), car.vz * keep + rand(-1.6, 1.6), {
      life: rand(0.2, 0.7), scale: rand(0.035, 0.07), alpha: 1, glow: 1, gravity: 9, drag: 0.8, bounce: true, r: 16, g: 6.5, b: 1.6,
    })
  }
}

// ---------- tyre marks

const MARKS = 700
function createMarks() {
  const g = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3).setUsage(THREE.DynamicDrawUsage)
  const color = new THREE.BufferAttribute(new Float32Array(MARKS * 16), 4).setUsage(THREE.DynamicDrawUsage)
  const index = []
  for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2)
  g.setAttribute('position', position)
  g.setAttribute('color', color)
  g.setIndex(index)
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60, side: THREE.DoubleSide }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return { mesh, position, color, next: 0, last: [null, null] }
}

function layMarks(marks, car, wet) {
  const strength = wet > 0.5 || car.surface.drag > 1 ? 0 : Math.max(car.slide * 1.2 - 0.2, car.wheelspin - 0.25, car.locking * 0.9)
  const sin = Math.sin(car.heading)
  const cos = Math.cos(car.heading)
  ;[-0.84, 0.84].forEach((side, wheel) => {
    const x = car.x + cos * side + sin * AXLES.rear
    const z = car.z - sin * side + cos * AXLES.rear
    const last = marks.last[wheel]
    if (strength < 0.05) {
      marks.last[wheel] = null
      return
    }
    if (last && Math.hypot(x - last.x, z - last.z) < 0.35) return
    const alpha = Math.min(0.62, strength)
    if (last && Math.hypot(x - last.x, z - last.z) < 6) {
      const i = marks.next
      marks.next = (i + 1) % MARKS
      const w = 0.17
      marks.position.array.set([last.x - last.cos * w, 0.012, last.z + last.sin * w, last.x + last.cos * w, 0.012, last.z - last.sin * w, x - cos * w, 0.012, z + sin * w, x + cos * w, 0.012, z - sin * w], i * 12)
      marks.color.array.set([0.01, 0.01, 0.012, last.alpha, 0.01, 0.01, 0.012, last.alpha, 0.01, 0.01, 0.012, alpha, 0.01, 0.01, 0.012, alpha], i * 16)
      marks.position.needsUpdate = marks.color.needsUpdate = true
    }
    marks.last[wheel] = { x, z, sin, cos, alpha }
  })
}

export default function Particles() {
  const size = useStore((s) => QUALITY[s.level].particles)
  const pool = useMemo(() => new Pool(size), [size])
  const marks = useMemo(() => createMarks(), [])
  const pops = useRef(0)

  useEffect(
    () =>
      onSimEvent((type, strength) => {
        const car = sim.player
        const sin = Math.sin(car.heading)
        const cos = Math.cos(car.heading)
        const at = (side, along) => [car.x + cos * side + sin * along, car.z - sin * side + cos * along]
        if (type === 'impact' || type === 'contact') sparks(pool, car, Math.round(4 + strength * 22), at)
        if (type === 'shiftDown' || (type === 'shiftUp' && Math.random() < 0.4)) pops.current = 0.09
        if (type === 'teleport') marks.last = [null, null]
      }),
    [pool, marks],
  )
  useEffect(() => () => pool.geometry.dispose(), [pool])

  useFrame(({ camera, size: view }, rawDt) => {
    const dt = Math.min(rawDt, 0.05) * sim.timeScale
    setScale(view.height / (2 * Math.tan((camera.fov * Math.PI) / 360)))
    if (dt <= 0) return
    const state = getState()
    const wet = state.session === 'garage' ? 0 : mood.wet
    const share = size / 320
    if (state.session !== 'garage' && sim.player.z > -33) emitFor(pool, sim.player, dt, wet, share)
    for (const { car } of sim.rivals)
      if (Math.hypot(car.x - camera.position.x, car.z - camera.position.z) < 130) emitFor(pool, car, dt, wet, share * 0.45)

    // unburnt fuel lighting up in the exhausts on the overrun
    pops.current -= dt
    if (pops.current > 0) {
      const car = sim.player
      const sin = Math.sin(car.heading)
      const cos = Math.cos(car.heading)
      for (const side of [-0.2, 0.2])
        pool.add(car.x + cos * side - sin * 2.05, 0.3, car.z - sin * side - cos * 2.05, car.vx * 0.92 - sin * 3, 0.2, car.vz * 0.92 - cos * 3, {
          life: rand(0.05, 0.11), scale: rand(0.14, 0.3), alpha: 0.8, glow: 1, drag: 0, r: 7, g: 2.6, b: 0.7,
        })
    }
    pool.update(dt)
    layMarks(marks, sim.player, wet)
  })

  return (
    <>
      <points geometry={pool.geometry} material={material} frustumCulled={false} renderOrder={4} />
      <primitive object={marks.mesh} />
    </>
  )
}

const setScale = (value) => (material.uniforms.uScale.value = value)
