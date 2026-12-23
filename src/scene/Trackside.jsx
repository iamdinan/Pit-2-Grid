import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getState } from '../store.js'
import {
  barriers, circuitLength, HALF_WIDTH, inPitArea, lap, LAP_DS, LAP_N, PIT_LANE_X, PIT_WALL_Z, pitPerimeter,
  pointAt, racingLine, verge, wrapIndex,
} from '../sim/track.js'
import { box, loftGeometry, tint, wallGeometry } from './geometry.js'
import { BOARD_LENGTH, getBoards, getChecker, getFence, getGlow, getKerb, getTyreWall, signTexture } from './textures.js'
import { LAMP_GAP } from './groundMaterial.js'
import { distanceToTrack, heightAt } from './terrain.js'
import { litAtNight, painted, showInMirror } from './shared.js'

/** Lap samples for a stretch, ready for loftGeometry. */
const stretch = (from, count) =>
  Array.from({ length: count }, (_, n) => {
    const i = wrapIndex(from + n)
    return { x: lap.x[i], z: lap.z[i], rx: lap.rx[i], rz: lap.rz[i], s: (from + n) * LAP_DS }
  })

/** Unbroken stretches of the lap where `test(i)` holds, as [first index, length]. */
function stretches(test) {
  let start = 0
  while (start < LAP_N && test(wrapIndex(start - 1))) start++
  const out = []
  let length = 0
  for (let n = 0; n <= LAP_N; n++) {
    if (n < LAP_N && test(wrapIndex(start + n))) length++
    else {
      if (length > 1) out.push([start + n - length, length])
      length = 0
    }
  }
  return out
}

function kerbGeometry() {
  const parts = stretches((i) => verge.kerb[i] > 0).flatMap(([from, count]) => {
    const samples = stretch(from, count)
    return [
      loftGeometry(samples, [[7, 0.004], [7.14, 0.045], [8.2, 0.09], [8.42, 0]], 1 / 3),
      loftGeometry(samples, [[-8.42, 0], [-8.2, 0.09], [-7.14, 0.045], [-7, 0.004]], 1 / 3),
    ]
  })
  return mergeGeometries(parts)
}

/** Adds each point's outward direction, so barriers can have thickness. */
const withNormals = (points) =>
  points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]
    const b = points[Math.min(points.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { ...p, rx: -(b.z - a.z) / length, rz: (b.x - a.x) / length }
  })

function barrierGeometry() {
  const boards = []
  const shell = []
  const fences = []
  const posts = []
  const build = (points, side, fenced) => {
    const line = withNormals(points)
    boards.push(wallGeometry(points, 0, 1, 1 / BOARD_LENGTH, side < 0 ? 1 : -1))
    const back = [[0, 1], [0.18, 1], [0.18, -0.3]]
    shell.push(loftGeometry(line, side > 0 ? back : back.map(([a, y]) => [-a, y]).reverse(), 1))
    if (fenced) {
      const set = line.map((p) => ({ ...p, x: p.x + p.rx * side * 0.6, z: p.z + p.rz * side * 0.6 }))
      fences.push(wallGeometry(set, 0.9, 3.8, 2, 1))
      set.forEach((p, i) => i % 4 === 0 && posts.push(p))
    }
  }
  for (const { side, points } of barriers) build(points, side, side > 0)
  for (const points of pitPerimeter) build(points, -1, false)
  return { boards: mergeGeometries(boards), shell: mergeGeometries(shell), fence: mergeGeometries(fences), posts }
}

function tyreWallGeometry() {
  const parts = []
  for (const side of [-1, 1]) {
    const trap = side < 0 ? verge.gravelLeft : verge.gravelRight
    const reach = side < 0 ? verge.reachLeft : verge.reachRight
    for (const [from, count] of stretches((i) => trap[i] > 0.3 && reach[i] >= 19.9)) {
      const at = 19.2 * side
      const front = [[at, 0], [at, 0.95]]
      const top = [[at, 0.95], [at + side * 0.7, 0.95]]
      const samples = stretch(from, count)
      for (const profile of [front, top]) {
        // turn the uv so rows of tyres run along the wall
        const g = loftGeometry(samples, side > 0 ? profile : [...profile].reverse(), 1 / 2.4)
        const uv = g.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), profile === top ? 0.12 : side > 0 ? uv.getX(i) : 1 - uv.getX(i))
        parts.push(g)
      }
    }
  }
  return mergeGeometries(parts)
}

function gridGeometry() {
  const parts = []
  const mark = (w, d, x, z) => parts.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.008, z))
  for (let i = 0; i < 12; i++) {
    const x = -7 - i * 8 + 2.7
    const z = i % 2 ? 3.1 : -3.1
    mark(0.14, 2.5, x, z)
    mark(0.9, 0.12, x - 0.45, z - 1.2)
    mark(0.9, 0.12, x - 0.45, z + 1.2)
  }
  return mergeGeometries(parts)
}

// ---------- start lights

const LAMPS = Array.from({ length: 5 }, (_, i) => (i - 2) * 1.5)
const GANTRY_X = 17

function StartGantry() {
  const lamps = useRef()
  const sign = useMemo(() => signTexture(1024, 96, 'PIT TO GRID', { back: '#101216' }), [])
  const frame = useMemo(() => {
    const span = HALF_WIDTH + 3.6
    const parts = []
    for (const z of [-span, span])
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) parts.push(box(0.14, 8.6, 0.14, dx, 4.3, z + dz, '#2b2f36'))
    for (const y of [6.5, 8.5]) for (const dx of [-0.5, 0.5]) parts.push(box(0.14, 0.14, span * 2 + 1, dx, y, 0, '#2b2f36'))
    for (let z = -span; z <= span; z += 1.45) parts.push(box(0.08, 2, 0.08, 0.5, 7.5, z, '#2b2f36'))
    parts.push(box(0.7, 1.35, 8.2, 0, 5.7, 0, '#0b0c0f'))
    return mergeGeometries(parts)
  }, [])
  useFrame(() => {
    const { race } = getState()
    const lit = race?.phase === 'lights' ? race.lights : 0
    lamps.current.children.forEach((lamp, i) => {
      const on = Math.floor(i / 2) < lit
      lamp.material.color.setRGB(on ? 14 : 0.05, on ? 0.35 : 0.006, on ? 0.12 : 0.005)
    })
  })
  return (
    <group position={[GANTRY_X, 0, 0]} onUpdate={(o) => o.traverse(showInMirror)}>
      <mesh geometry={frame} material={painted} castShadow />
      <mesh position={[-0.6, 7.5, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[17, 1.6]} />
        <meshStandardMaterial map={sign} roughness={0.5} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.35} />
      </mesh>
      <group ref={lamps} position={[-0.37, 5.7, 0]}>
        {LAMPS.flatMap((z) =>
          [0.32, -0.32].map((y) => (
            <mesh key={`${z}${y}`} position={[0, y, z]} rotation={[0, -Math.PI / 2, 0]}>
              <circleGeometry args={[0.26, 20]} />
              <meshBasicMaterial color="#200000" />
            </mesh>
          )),
        )}
      </group>
    </group>
  )
}

// ---------- braking markers

/** Where the driver has to slow hardest: the biggest falls in the corner speed profile. */
function brakingZones() {
  const zones = []
  const v = racingLine.speedDry
  for (let i = 0; i < LAP_N; i++) {
    const fast = v[wrapIndex(i - 40)]
    if (v[i] <= v[wrapIndex(i - 1)] && v[i] < v[wrapIndex(i + 1)] && fast - v[i] > 22) zones.push(i)
  }
  return zones
}

function BrakeBoards() {
  const boards = useMemo(() => {
    const textures = Object.fromEntries([150, 100, 50].map((m) => [m, signTexture(256, 128, String(m), { back: '#f4f4f0', ink: '#14161a', stripe: null, size: 0.86 })]))
    return brakingZones().flatMap((i) =>
      [150, 100, 50].map((metres) => {
        const s = i * LAP_DS - 14 - metres
        const outside = lap.k[i] > 0 ? -1 : 1
        const p = pointAt(s, outside * 10.4, {})
        return { key: `${i}-${metres}`, x: p.x, z: p.z, heading: p.heading, map: textures[metres] }
      }),
    ).filter((b) => !inPitArea(b.x, b.z) && Math.abs(b.z) > 8.5)
  }, [])
  return boards.map((b) => (
    <group key={b.key} position={[b.x, 0, b.z]} rotation={[0, b.heading + Math.PI, 0]}>
      <mesh position={[0, 0.95, 0]} castShadow>
        <planeGeometry args={[1.5, 0.75]} />
        <meshStandardMaterial map={b.map} side={THREE.DoubleSide} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.3, -0.02]}>
        <boxGeometry args={[0.06, 0.6, 0.03]} />
        <meshStandardMaterial color="#444a52" />
      </mesh>
    </group>
  ))
}

// ---------- floodlights

function Floodlights() {
  const glow = useRef()
  const { masts, heads, points } = useMemo(() => {
    const masts = []
    const heads = []
    const points = []
    for (let n = 0; n * LAMP_GAP < circuitLength; n++) {
      const s = n * LAMP_GAP
      const side = [n % 2 ? 1 : -1, n % 2 ? -1 : 1].find((d) => {
        const p = pointAt(s, d * 23.5, {})
        return !inPitArea(p.x, p.z) && !(p.z < 0 && Math.abs(p.x) < 280) && distanceToTrack(p.x, p.z) > 21 && !(p.z > 22 && p.z < 45 && Math.abs(p.x) < 220 && d > 0 && n % 2)
      })
      if (!side) continue
      const p = pointAt(s, side * 23.5, {})
      const ground = heightAt(p.x, p.z)
      masts.push(new THREE.CylinderGeometry(0.14, 0.26, 17, 6).translate(p.x, ground + 8.5, p.z))
      const head = new THREE.BoxGeometry(3, 1.1, 0.3).rotateX(side > 0 ? 0.5 : -0.5).rotateY(p.heading + Math.PI / 2)
      heads.push(head.translate(p.x, ground + 17, p.z))
      points.push(p.x, ground + 17, p.z)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    return { masts: tint(mergeGeometries(masts), '#8b939c'), heads: mergeGeometries(heads), points: g }
  }, [])
  const lamp = useMemo(() => litAtNight(new THREE.MeshStandardMaterial({ color: '#aab2bb', emissive: '#f2f6ff', roughness: 0.4 }), 0, 7), [])
  useFrame(() => {
    const night = lamp.emissiveIntensity / 7
    glow.current.visible = night > 0.05
    glow.current.material.opacity = night * 0.9
  })
  return (
    <>
      <mesh geometry={masts} material={painted} />
      <mesh geometry={heads} material={lamp} onUpdate={showInMirror} />
      <points ref={glow} geometry={points} onUpdate={showInMirror}>
        <pointsMaterial map={getGlow()} color="#e6efff" size={20} transparent depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </points>
    </>
  )
}

/** A tyre-shaped arch over the circuit, the landmark on the far side of the lap. */
function TyreArch() {
  const s = 962
  const p = pointAt(s, 0, {})
  const map = useMemo(() => signTexture(1024, 128, 'NOVA  TYRES', { back: '#f6b400', ink: '#15161a', stripe: null, size: 0.8 }), [])
  const { tyre, wall } = useMemo(() => {
    const shape = new THREE.Shape()
    shape.absarc(0, 0, 25.4, 0, Math.PI)
    shape.lineTo(-21, 0)
    shape.absarc(0, 0, 21, Math.PI, 0, true)
    const tyre = new THREE.ExtrudeGeometry(shape, { depth: 2.6, bevelEnabled: false, curveSegments: 40 }).translate(0, -1.5, -1.3)
    // the lettering follows the curve of the tyre
    const wall = new THREE.CylinderGeometry(25.45, 25.45, 0.01, 1)
    wall.dispose()
    const band = new THREE.PlaneGeometry(1, 1, 48, 1)
    const pos = band.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const angle = Math.PI / 2 - pos.getX(i) * 1.5
      const r = 23.2 + pos.getY(i) * 3
      pos.setXYZ(i, Math.cos(angle) * r, Math.sin(angle) * r - 1.5, 1.34)
    }
    band.computeVertexNormals()
    return { tyre, wall: band }
  }, [])
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, p.heading + Math.PI, 0]}>
      <mesh geometry={tyre} castShadow onUpdate={showInMirror}>
        <meshStandardMaterial color="#17191c" roughness={0.85} />
      </mesh>
      {[0, Math.PI].map((r) => (
        <mesh key={r} geometry={wall} rotation={[0, r, 0]} onUpdate={showInMirror}>
          <meshStandardMaterial map={map} roughness={0.6} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.12} />
        </mesh>
      ))}
    </group>
  )
}

export default function Trackside() {
  const kerbs = useMemo(() => kerbGeometry(), [])
  const { boards, shell, fence, posts } = useMemo(() => barrierGeometry(), [])
  const tyres = useMemo(() => tyreWallGeometry(), [])
  const grid = useMemo(() => gridGeometry(), [])
  const poles = useMemo(() => {
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 3.8, 5).translate(0, 1.9, 0), new THREE.MeshStandardMaterial({ color: '#7d858e', metalness: 0.5, roughness: 0.5 }), posts.length)
    const m = new THREE.Matrix4()
    posts.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z)))
    mesh.computeBoundingSphere()
    return mesh
  }, [posts])
  const pitWall = useMemo(() => {
    const length = PIT_LANE_X[1] - PIT_LANE_X[0]
    const x = (PIT_LANE_X[0] + PIT_LANE_X[1]) / 2
    const parts = [box(length, 1.1, 0.6, x, 0.55, PIT_WALL_Z, '#d9dbd8'), box(length, 0.12, 0.7, x, 1.12, PIT_WALL_Z, '#b3150f')]
    // timing stands, where the team watches from
    for (let gx = -108; gx <= 60; gx += 12) {
      parts.push(box(4.2, 0.12, 1.5, gx, 1.25, PIT_WALL_Z - 1.2, '#30353c'), box(4.4, 0.1, 1.9, gx, 3.3, PIT_WALL_Z - 1.1, '#1b1f25'))
      for (const dx of [-2, 2]) parts.push(box(0.07, 2.1, 0.07, gx + dx, 2.3, PIT_WALL_Z - 1.9, '#555c65'), box(0.07, 3.3, 0.07, gx + dx, 1.65, PIT_WALL_Z - 0.45, '#555c65'))
      parts.push(box(3.6, 0.5, 0.35, gx, 1.75, PIT_WALL_Z - 0.75, '#22272e'))
    }
    return mergeGeometries(parts)
  }, [])

  return (
    <group>
      <mesh geometry={kerbs} receiveShadow>
        <meshStandardMaterial map={getKerb()} roughness={0.7} />
      </mesh>
      <mesh geometry={boards} receiveShadow onUpdate={showInMirror}>
        <meshStandardMaterial map={getBoards()} roughness={0.55} />
      </mesh>
      <mesh geometry={shell}>
        <meshStandardMaterial color="#aeb5bc" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh geometry={tyres} receiveShadow>
        <meshStandardMaterial map={getTyreWall()} roughness={0.85} />
      </mesh>
      <mesh geometry={fence}>
        <meshStandardMaterial map={getFence()} transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <primitive object={poles} />
      <mesh geometry={pitWall} material={painted} castShadow receiveShadow onUpdate={showInMirror} />
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.007, 0]} receiveShadow>
        <planeGeometry args={[HALF_WIDTH * 2 - 0.4, 1.4]} />
        <meshStandardMaterial map={getChecker()} polygonOffset polygonOffsetFactor={-2} roughness={0.8} />
      </mesh>
      <mesh geometry={grid} receiveShadow>
        <meshStandardMaterial color="#c9c9c4" polygonOffset polygonOffsetFactor={-2} roughness={0.8} />
      </mesh>
      <StartGantry />
      <BrakeBoards />
      <Floodlights />
      <TyreArch />
    </group>
  )
}
