import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getState } from '../store.js'
import { sim } from '../sim/simulation.js'
import { circuitLength, lap, LAP_DS, LAP_N, racingLine, wrapIndex } from '../sim/track.js'
import { mood } from './atmosphere.js'

// ---------- driving guide: arrows on the racing line, green to go and red to brake

const guideMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -60,
  uniforms: { uSpeed: { value: 0 }, uS: { value: 0 }, uWet: { value: 0 }, uOpacity: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute vec4 aGuide; // across, distance, dry speed, wet speed
    varying vec4 vGuide;
    void main() {
      vGuide = aGuide;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uSpeed, uS, uWet, uOpacity;
    varying vec4 vGuide;
    void main() {
      float ahead = mod(vGuide.y - uS + ${circuitLength.toFixed(3)}, ${circuitLength.toFixed(3)});
      float target = mix(vGuide.z, vGuide.w, uWet);
      // how hard the car would have to brake to be at the right speed when it gets there
      float need = (uSpeed * uSpeed - target * target) / (2.0 * max(ahead, 4.0));
      vec3 go = vec3(0.10, 0.95, 0.35), ease = vec3(1.0, 0.75, 0.05), brake = vec3(1.4, 0.05, 0.02);
      vec3 c = mix(go, ease, smoothstep(4.0, 13.0, need));
      c = mix(c, brake, smoothstep(15.0, 24.0, need));
      float arrow = fract((vGuide.y + abs(vGuide.x) * 0.9) / 2.6);
      float shape = smoothstep(0.0, 0.06, arrow) * (1.0 - smoothstep(0.34, 0.42, arrow)) * (1.0 - smoothstep(0.86, 1.0, abs(vGuide.x)));
      float fade = smoothstep(5.0, 11.0, ahead) * (1.0 - smoothstep(75.0, 135.0, ahead));
      gl_FragColor = vec4(c, shape * fade * uOpacity);
      if (gl_FragColor.a < 0.01) discard;
    }`,
})

function guideGeometry() {
  const pos = []
  const guide = []
  const idx = []
  for (let n = 0; n <= LAP_N; n++) {
    const i = wrapIndex(n)
    for (const side of [-1, 1]) {
      const lat = racingLine.offset[i] + side * 0.32
      pos.push(lap.x[i] + lap.rx[i] * lat, 0.014, lap.z[i] + lap.rz[i] * lat)
      guide.push(side, n * LAP_DS, racingLine.speedDry[i], racingLine.speedWet[i])
    }
    if (n) {
      const a = (n - 1) * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aGuide', new THREE.Float32BufferAttribute(guide, 4))
  g.setIndex(idx)
  return g
}

function DrivingGuide() {
  const geometry = useMemo(() => guideGeometry(), [])
  const mesh = useRef()
  useFrame((_, dt) => {
    const { guide, driver, session, photo, race } = getState()
    const show = guide && driver === 'you' && session !== 'garage' && !photo && race?.phase !== 'finished' && !sim.player.pitLimiter
    const u = guideMaterial.uniforms
    u.uOpacity.value += ((show ? 0.8 : 0) - u.uOpacity.value) * Math.min(1, dt * 5)
    u.uSpeed.value = sim.player.speed
    u.uS.value = sim.player.where.s
    u.uWet.value = mood.wet
    mesh.current.visible = u.uOpacity.value > 0.02
  })
  return <mesh ref={mesh} geometry={geometry} material={guideMaterial} frustumCulled={false} renderOrder={2} />
}

// ---------- rain: streaks in a box that travels with the camera

const BOX = new THREE.Vector3(34, 18, 34)
const rainMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uBox: { value: BOX }, uFall: { value: new THREE.Vector3() }, uCamera: { value: new THREE.Vector3() },
    uStreak: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uColor: { value: new THREE.Color() },
  },
  vertexShader: /* glsl */ `
    attribute float aEnd;
    uniform vec3 uBox, uFall, uCamera, uStreak;
    varying float vAlpha;
    void main() {
      vec3 p = mod(position * uBox + uFall - uCamera, uBox) - uBox * 0.5 + uCamera;
      p -= uStreak * aEnd;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      vAlpha = (1.0 - aEnd * 0.9) * smoothstep(17.0, 6.0, -mv.z) * smoothstep(0.4, 2.0, -mv.z) * step(0.0, p.y);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uAmount;
    uniform vec3 uColor;
    varying float vAlpha;
    void main() { gl_FragColor = vec4(uColor, vAlpha * uAmount * 0.42); }`,
})

function Rain() {
  const count = 1500
  const lines = useRef()
  const camera = useThree((s) => s.camera)
  const state = useRef({ last: new THREE.Vector3(), velocity: new THREE.Vector3() })
  const geometry = useMemo(() => {
    const pos = new Float32Array(count * 6)
    const end = new Float32Array(count * 2)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < count; i++) {
      const p = [random(), random(), random()]
      pos.set([...p, ...p], i * 6)
      end[i * 2 + 1] = 1
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
    return g
  }, [])

  useFrame((_, rawDt) => {
    const u = rainMaterial.uniforms
    // no rain under the garage roof
    const covered = camera.position.z < -34 && camera.position.z > -57 && camera.position.y < 6
    const amount = covered ? mood.wet * 0.25 : mood.wet
    lines.current.visible = amount > 0.03
    if (!lines.current.visible) return
    const dt = Math.min(rawDt, 0.05)
    const { last, velocity } = state.current
    const moved = last.distanceTo(camera.position)
    if (moved < 12 && dt > 0) velocity.subVectors(camera.position, last).divideScalar(dt).clampLength(0, 95)
    last.copy(camera.position)
    u.uFall.value.addScaledVector(FALL, dt * sim.timeScale)
    for (const axis of ['x', 'y', 'z']) u.uFall.value[axis] %= BOX[axis]
    u.uCamera.value.copy(camera.position)
    // streaks lean with how fast the drops cross the view
    u.uStreak.value.copy(FALL).sub(velocity).multiplyScalar(0.021)
    u.uAmount.value = amount
    u.uColor.value.copy(mood.horizon).lerp(WHITE, 0.45).multiplyScalar(1 - mood.night * 0.45)
  })
  return <lineSegments ref={lines} geometry={geometry} material={rainMaterial} frustumCulled={false} renderOrder={6} />
}
const FALL = new THREE.Vector3(1.6, -15, 0.8)
const WHITE = new THREE.Color('#ffffff')

export default function Overlays() {
  return (
    <>
      <DrivingGuide />
      <Rain />
    </>
  )
}
