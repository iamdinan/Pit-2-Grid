import * as THREE from 'three'
import { GRIP, gripAccel } from './carSpec.js'

// World units are metres. Y is up. The main straight runs along +X at z = 0,
// the pit building sits on the -Z side of it and the circuit loops into +Z.

export const TRACK_WIDTH = 14
export const HALF_WIDTH = TRACK_WIDTH / 2
export const KERB_WIDTH = 1.4
export const BARRIER_OFFSET = 20
export const PIT_LANE_Z = -25
export const PIT_LANE_X = [-170, 160]
export const PIT_WALL_Z = -12
export const GARAGE = { width: 12, depth: 22, height: 6, frontZ: -34, count: 15, firstX: -108 }
export const PLAYER_GARAGE_INDEX = 6
export const PLAYER_GARAGE_X = GARAGE.firstX + PLAYER_GARAGE_INDEX * GARAGE.width // -36
export const CAR_START = new THREE.Vector3(PLAYER_GARAGE_X, 0, -46)

const v = (x, z) => new THREE.Vector3(x, 0, z)

const CIRCUIT_POINTS = [
  v(-250, 0), v(-150, 0), v(-50, 0), v(50, 0), v(150, 0), v(250, 0),
  v(330, 40), v(345, 130), v(290, 200), v(200, 215), v(150, 265), v(185, 340),
  v(100, 405), v(-50, 385), v(-120, 305), v(-70, 235), v(-150, 180),
  v(-300, 200), v(-370, 120), v(-340, 30),
]

export const circuit = new THREE.CatmullRomCurve3(CIRCUIT_POINTS, true, 'centripetal')
circuit.arcLengthDivisions = 2000
export const circuitLength = circuit.getLength()

function closestU(curve, target, steps = 2000) {
  let best = 0
  let bestD = Infinity
  const p = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, p)
    const d = p.distanceToSquared(target)
    if (d < bestD) {
      bestD = d
      best = i / steps
    }
  }
  return best
}

const wrapU = (u) => ((u % 1) + 1) % 1
const circuitPoint = (u) => circuit.getPointAt(wrapU(u))

// ---------- the lap, sampled evenly from the start line (s = 0 at x = 0, z = 0)

const startU = closestU(circuit, v(0, 0), 8000)
export const LAP_N = Math.round(circuitLength / 2)
export const LAP_DS = circuitLength / LAP_N

/** Lap samples as flat arrays: position, tangent (t), right vector (r) and signed curvature (k > 0 turns right). */
export const lap = (() => {
  const make = () => new Float32Array(LAP_N)
  const d = { x: make(), z: make(), tx: make(), tz: make(), rx: make(), rz: make(), k: make() }
  const p = new THREE.Vector3()
  const t = new THREE.Vector3()
  for (let i = 0; i < LAP_N; i++) {
    const u = wrapU(startU + i / LAP_N)
    circuit.getPointAt(u, p)
    circuit.getTangentAt(u, t)
    const len = Math.hypot(t.x, t.z)
    d.x[i] = p.x
    d.z[i] = p.z
    d.tx[i] = t.x / len
    d.tz[i] = t.z / len
    d.rx[i] = -d.tz[i]
    d.rz[i] = d.tx[i]
  }
  for (let i = 0; i < LAP_N; i++) {
    const a = (i - 2 + LAP_N) % LAP_N
    const b = (i + 2) % LAP_N
    d.k[i] = Math.asin(THREE.MathUtils.clamp(d.tx[a] * d.tz[b] - d.tz[a] * d.tx[b], -1, 1)) / (4 * LAP_DS)
  }
  return d
})()

export const wrapIndex = (i) => ((i % LAP_N) + LAP_N) % LAP_N
export const wrapS = (s) => ((s % circuitLength) + circuitLength) % circuitLength

/** Shortest signed distance from lap position b to a (positive when a is ahead). */
export function gapS(a, b) {
  const d = wrapS(a - b)
  return d > circuitLength / 2 ? d - circuitLength : d
}

/** Nearest lap sample to a point. `hint` is the previous answer, which makes the search local and cheap. */
export function locate(x, z, hint = -1, out = {}) {
  const d2 = (i) => (lap.x[i] - x) ** 2 + (lap.z[i] - z) ** 2
  let i = hint
  if (hint < 0) {
    let best = Infinity
    for (let j = 0; j < LAP_N; j++) {
      const d = d2(j)
      if (d < best) {
        best = d
        i = j
      }
    }
  } else {
    let best = d2(i)
    for (const dir of [1, -1])
      for (;;) {
        const j = wrapIndex(i + dir)
        const d = d2(j)
        if (d >= best) break
        best = d
        i = j
      }
  }
  const dx = x - lap.x[i]
  const dz = z - lap.z[i]
  out.i = i
  out.lat = dx * lap.rx[i] + dz * lap.rz[i]
  out.s = wrapS(i * LAP_DS + dx * lap.tx[i] + dz * lap.tz[i])
  return out
}

/** World point at lap distance s and lateral offset lat (positive = right of travel). */
export function pointAt(s, lat, out = {}) {
  const f = wrapS(s) / LAP_DS
  const i = Math.floor(f) % LAP_N
  const j = (i + 1) % LAP_N
  const w = f - Math.floor(f)
  out.x = lap.x[i] * (1 - w) + lap.x[j] * w + (lap.rx[i] * (1 - w) + lap.rx[j] * w) * lat
  out.z = lap.z[i] * (1 - w) + lap.z[j] * w + (lap.rz[i] * (1 - w) + lap.rz[j] * w) * lat
  out.heading = Math.atan2(lap.tx[i], lap.tz[i])
  return out
}

const sampleAt = (array, s) => {
  const f = wrapS(s) / LAP_DS
  const i = Math.floor(f) % LAP_N
  const w = f - Math.floor(f)
  return array[i] * (1 - w) + array[(i + 1) % LAP_N] * w
}

// ---------- racing line

/**
 * Lateral offset of the racing line at each lap sample. Starts on the centre line and repeatedly
 * moves every point to where the path bends least (the smallest squared second differences),
 * staying inside the track edges. That opens up each corner into the familiar out-in-out path.
 * Working from widely spaced neighbours down to close ones makes it settle quickly.
 */
const lineOffset = (() => {
  const limit = HALF_WIDTH - 1.4
  const o = new Float32Array(LAP_N)
  const x = (i) => lap.x[i] + lap.rx[i] * o[i]
  const z = (i) => lap.z[i] + lap.rz[i] * o[i]
  for (const gap of [24, 16, 12, 8, 6, 4, 3, 2, 1])
    for (let pass = 0; pass < 160; pass++)
      for (let n = 0; n < LAP_N; n++) {
        const i = pass % 2 ? LAP_N - 1 - n : n
        const a = wrapIndex(i - gap)
        const b = wrapIndex(i + gap)
        const aa = wrapIndex(i - 2 * gap)
        const bb = wrapIndex(i + 2 * gap)
        const mx = (4 * (x(a) + x(b)) - x(aa) - x(bb)) / 6
        const mz = (4 * (z(a) + z(b)) - z(aa) - z(bb)) / 6
        const want = (mx - lap.x[i]) * lap.rx[i] + (mz - lap.z[i]) * lap.rz[i]
        o[i] = Math.min(limit, Math.max(-limit, want))
      }
  return o
})()

const lineCurvature = (() => {
  const k = new Float32Array(LAP_N)
  const px = (i) => lap.x[i] + lap.rx[i] * lineOffset[i]
  const pz = (i) => lap.z[i] + lap.rz[i] * lineOffset[i]
  for (let i = 0; i < LAP_N; i++) {
    const a = wrapIndex(i - 3)
    const b = wrapIndex(i + 3)
    const ax = px(i) - px(a)
    const az = pz(i) - pz(a)
    const bx = px(b) - px(i)
    const bz = pz(b) - pz(i)
    const la = Math.hypot(ax, az)
    const lb = Math.hypot(bx, bz)
    k[i] = (2 * Math.asin(THREE.MathUtils.clamp((ax * bz - az * bx) / (la * lb), -1, 1))) / (la + lb)
  }
  return k
})()

/**
 * Highest speed (m/s) the car can carry at each lap sample on the racing line. Corners are capped
 * by tyre grip, which grows with downforce, then the caps are spread backwards so the car starts
 * braking early enough.
 */
function speedProfile(grip) {
  const out = new Float32Array(LAP_N)
  const mu = GRIP.lateral * grip * 0.93
  for (let i = 0; i < LAP_N; i++) {
    // v² k = mu (g + cl v²)  ->  v² = mu g / (k - mu cl)
    const denominator = Math.abs(lineCurvature[i]) - mu * GRIP.downforce
    out[i] = denominator > 1e-4 ? Math.min(100, Math.sqrt((mu * GRIP.gravity) / denominator)) : 100
  }
  for (let pass = 0; pass < 2; pass++)
    for (let i = LAP_N - 1; i >= 0; i--) {
      const next = out[(i + 1) % LAP_N]
      const cornering = next * next * Math.abs(lineCurvature[i])
      const available = gripAccel(next) * grip * 0.8
      const decel = Math.sqrt(Math.max(available ** 2 - cornering ** 2, (available * 0.3) ** 2))
      out[i] = Math.min(out[i], Math.sqrt(next * next + 2 * decel * LAP_DS))
    }
  return out
}

export const WET_GRIP = 0.74
export const racingLine = {
  offset: lineOffset,
  curvature: lineCurvature,
  speedDry: speedProfile(1),
  speedWet: speedProfile(WET_GRIP),
  offsetAt: (s) => sampleAt(lineOffset, s),
  speedAt: (s, wet) => sampleAt(wet ? racingLine.speedWet : racingLine.speedDry, s),
}

// ---------- pit lane

// Pit exit: from the player's garage, out onto the pit lane, then merging into the circuit.
export const mergeU = closestU(circuit, v(250, 0))
const mergeBefore = circuitPoint(mergeU - 35 / circuitLength)
const mergePoint = circuitPoint(mergeU)

export const pitExit = new THREE.CatmullRomCurve3(
  [
    CAR_START.clone(),
    v(PLAYER_GARAGE_X, -38),
    v(PLAYER_GARAGE_X + 4, -29.5),
    v(PLAYER_GARAGE_X + 14, PIT_LANE_Z),
    v(40, PIT_LANE_Z),
    v(PIT_LANE_X[1], PIT_LANE_Z),
    v(195, -18),
    mergeBefore,
    mergePoint,
  ],
  false,
  'centripetal',
)
pitExit.arcLengthDivisions = 1000
export const pitExitLength = pitExit.getLength()

/** The pit exit as an even polyline for the autopilot to follow. */
export const pitExitPath = (() => {
  const n = Math.round(pitExitLength)
  const points = []
  for (let i = 0; i <= n; i++) {
    const p = pitExit.getPointAt(i / n)
    points.push({ x: p.x, z: p.z })
  }
  return { points, ds: pitExitLength / n, length: pitExitLength }
})()

// Pit entry (visual only): leaves the circuit at the start of the main straight.
const entryU = closestU(circuit, v(-245, 0))
export const pitEntry = new THREE.CatmullRomCurve3(
  [
    circuitPoint(entryU - 30 / circuitLength),
    circuitPoint(entryU),
    v(-205, -14),
    v(PIT_LANE_X[0] - 5, PIT_LANE_Z),
    v(PIT_LANE_X[0] + 20, PIT_LANE_Z),
  ],
  false,
  'centripetal',
)

/** Whether a point is in the pit lane or garage area rather than on the circuit. */
export const inPitArea = (x, z) => z < PIT_WALL_Z && x > PIT_LANE_X[0] - 60 && x < PIT_LANE_X[1] + 90

const onPitStraight = (i) => lap.x[i] > PIT_LANE_X[0] - 60 && lap.x[i] < PIT_LANE_X[1] + 110 && Math.abs(lap.z[i]) < 4

// ---------- trackside layout: kerbs, gravel, how far the verge reaches, barriers

/** How far a side can extend before it runs into another part of the circuit or folds over itself. */
const reachOf = (side) => {
  const out = new Float32Array(LAP_N)
  for (let i = 0; i < LAP_N; i++) {
    let best = 9
    for (let off = 9.5; off <= BARRIER_OFFSET; off += 0.5) {
      const x = lap.x[i] + lap.rx[i] * off * side
      const z = lap.z[i] + lap.rz[i] * off * side
      let clear = true
      for (let j = 0; j < LAP_N && clear; j += 2) if ((lap.x[j] - x) ** 2 + (lap.z[j] - z) ** 2 < (off - 0.35) ** 2) clear = false
      if (!clear) break
      best = off
    }
    out[i] = best
  }
  return out
}

const spread = (values, radius) => {
  const out = new Float32Array(LAP_N)
  for (let i = 0; i < LAP_N; i++) {
    let sum = 0
    for (let j = -radius; j <= radius; j++) sum += values[wrapIndex(i + j)]
    out[i] = sum / (radius * 2 + 1)
  }
  return out
}

export const verge = {
  reachLeft: reachOf(-1),
  reachRight: reachOf(1),
  /** 0..1 kerb presence, both sides of a corner */
  kerb: lap.k.map((_, i) => {
    if (onPitStraight(i)) return 0
    for (let j = -6; j <= 6; j++) if (Math.abs(lap.k[wrapIndex(i + j)]) > 0.011) return 1
    return 0
  }),
  // gravel sits on the outside of corners: left of a right-hander and the other way round
  gravelLeft: spread(lap.k.map((k, i) => (k > 0.012 && !onPitStraight(i) ? 1 : 0)), 8),
  gravelRight: spread(lap.k.map((k) => (k < -0.012 ? 1 : 0)), 8),
}

/** Barrier polylines, [{ side, points: [{x, z, s}] }], with overlapping parts removed at hairpins. */
export const barriers = (() => {
  const lines = []
  for (const side of [-1, 1]) {
    const reach = side < 0 ? verge.reachLeft : verge.reachRight
    const ok = (i) => reach[wrapIndex(i)] >= BARRIER_OFFSET - 0.01 && !(side < 0 && onPitStraight(wrapIndex(i)))
    let start = 0
    while (start < LAP_N && ok(start - 1)) start++
    let current = null
    for (let n = 0; n <= LAP_N; n++) {
      const i = wrapIndex(start + n)
      if (n < LAP_N && ok(i)) {
        if (!current) lines.push((current = { side, points: [] }))
        current.points.push({
          x: lap.x[i] + lap.rx[i] * BARRIER_OFFSET * side,
          z: lap.z[i] + lap.rz[i] * BARRIER_OFFSET * side,
          s: (start + n) * LAP_DS,
        })
      } else current = null
    }
  }
  // close the small gaps left where an offset line crosses itself on the inside of a hairpin
  for (const side of [-1, 1]) {
    const own = lines.filter((l) => l.side === side)
    for (let a = 0; a < own.length; a++) {
      const from = own[a].points.at(-1)
      const to = own[(a + 1) % own.length].points[0]
      if (own.length > 1 && Math.hypot(from.x - to.x, from.z - to.z) < 14) own[a].points.push({ ...to, s: from.s + 2 })
    }
  }
  return lines.filter((l) => l.points.length > 1)
})()

const garageStart = GARAGE.firstX - GARAGE.width / 2
const garageEnd = garageStart + GARAGE.count * GARAGE.width
const leftRuns = barriers.filter((l) => l.side < 0)
const nearest = (x, z) =>
  leftRuns
    .flatMap((l) => [l.points[0], l.points.at(-1)])
    .reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b))

/** Outer walls that join the pit building to the circuit barriers at both ends. */
export const pitPerimeter = [
  [nearest(-235, -20), v(-214, -31), v(-196, -35.5), v(garageStart, -35.5)],
  [v(garageEnd, -35.5), v(212, -35.5), v(240, -31), nearest(275, -20)],
].map((line) => line.map((p, i) => ({ x: p.x, z: p.z, s: i * 32 })))

/** Every solid wall as segments [ax, az, bx, bz]. */
export const wallSegments = (() => {
  const out = []
  const polyline = (points) => {
    for (let i = 1; i < points.length; i++) out.push([points[i - 1].x, points[i - 1].z, points[i].x, points[i].z])
  }
  barriers.forEach((l) => polyline(l.points))
  pitPerimeter.forEach(polyline)
  for (const z of [PIT_WALL_Z - 0.3, PIT_WALL_Z + 0.3]) out.push([PIT_LANE_X[0], z, PIT_LANE_X[1], z])
  for (const x of PIT_LANE_X) out.push([x, PIT_WALL_Z - 0.3, x, PIT_WALL_Z + 0.3])
  // garage fronts, with the player's door left open
  const doorL = PLAYER_GARAGE_X - GARAGE.width / 2
  const doorR = PLAYER_GARAGE_X + GARAGE.width / 2
  const back = GARAGE.frontZ - GARAGE.depth
  polyline([
    { x: garageStart, z: -35.5 }, { x: garageStart, z: GARAGE.frontZ }, { x: doorL, z: GARAGE.frontZ },
    { x: doorL, z: back + 1 }, { x: doorR, z: back + 1 }, { x: doorR, z: GARAGE.frontZ },
    { x: garageEnd, z: GARAGE.frontZ }, { x: garageEnd, z: -35.5 },
  ])
  return out
})()

// ---------- surfaces

export const SURFACE = {
  asphalt: { name: 'asphalt', grip: 1, drag: 0, bump: 0 },
  kerb: { name: 'kerb', grip: 0.94, drag: 0.1, bump: 0.6 },
  grass: { name: 'grass', grip: 0.5, drag: 2.2, bump: 0.8 },
  gravel: { name: 'gravel', grip: 0.55, drag: 6.5, bump: 1 },
}

/** What a wheel is standing on. */
export function surfaceAt(i, lat, x, z) {
  if (inPitArea(x, z)) return SURFACE.asphalt
  const a = Math.abs(lat)
  if (a <= HALF_WIDTH + 0.1) return SURFACE.asphalt
  if (a <= HALF_WIDTH + KERB_WIDTH) return verge.kerb[i] ? SURFACE.kerb : SURFACE.asphalt
  if (lat < 0 && onPitStraight(i)) return SURFACE.asphalt
  const gravel = lat < 0 ? verge.gravelLeft[i] : verge.gravelRight[i]
  return gravel > 0.5 && a > HALF_WIDTH + 2 ? SURFACE.gravel : SURFACE.grass
}

/** Whether the ground beside the straight is paved up to the pit wall. */
export const pavedLeft = Float32Array.from({ length: LAP_N }, (_, i) => (onPitStraight(i) ? 1 : 0))

/** Small deterministic random generator so scenery stays the same between reloads. */
export function makeRng(seed) {
  let r = Math.floor(seed * 9301) % 233280
  return () => {
    r = (r * 9301 + 49297) % 233280
    return r / 233280
  }
}
