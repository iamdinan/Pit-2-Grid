import * as THREE from 'three'

const UP = new THREE.Vector3(0, 1, 0)

/** Evenly spaced samples along a curve with position, tangent, right vector and distance. */
export function sampleCurve(curve, step = 2) {
  const length = curve.getLength()
  const n = Math.max(2, Math.ceil(length / step))
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = curve.getPointAt(i / n)
    const t = curve.getTangentAt(i / n).setY(0).normalize()
    return { p, r: new THREE.Vector3().crossVectors(t, UP).normalize(), d: (i / n) * length }
  })
}

function build(pos, uv, idx) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Flat ribbon between two lateral offsets (negative = left of travel). */
export function ribbonGeometry(samples, off0, off1, y = 0, vScale = 1) {
  const pos = []
  const uv = []
  const idx = []
  samples.forEach((s, i) => {
    const a = s.p.clone().addScaledVector(s.r, off0)
    const b = s.p.clone().addScaledVector(s.r, off1)
    pos.push(a.x, y, a.z, b.x, y, b.z)
    uv.push(0, s.d * vScale, 1, s.d * vScale)
    if (i > 0) {
      const A = (i - 1) * 2
      idx.push(A, A + 1, A + 2, A + 1, A + 3, A + 2)
    }
  })
  return build(pos, uv, idx)
}

/**
 * Upright strip along points [{x, z, s}]. `u` grows with distance times uDir, so text can be made
 * to read correctly from whichever side is looking at it.
 */
export function wallGeometry(points, y0, y1, uScale = 1, uDir = 1) {
  const pos = []
  const uv = []
  const idx = []
  points.forEach((p, i) => {
    pos.push(p.x, y0, p.z, p.x, y1, p.z)
    uv.push(p.s * uScale * uDir, 0, p.s * uScale * uDir, 1)
    if (i > 0) {
      const a = (i - 1) * 2
      if (uDir > 0) idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
      else idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
  })
  return build(pos, uv, idx)
}

/** Sweep a cross-section [[lateral, height], ...] along lap samples {x, z, rx, rz, s}. */
export function loftGeometry(samples, profile, vScale = 1) {
  const pos = []
  const uv = []
  const idx = []
  const w = profile.length
  samples.forEach((s, i) => {
    profile.forEach(([lat, y], j) => {
      pos.push(s.x + s.rx * lat, y, s.z + s.rz * lat)
      uv.push(j / (w - 1), s.s * vScale)
      if (i > 0 && j > 0) {
        const a = (i - 1) * w + j - 1
        const b = a + w
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    })
  })
  return build(pos, uv, idx)
}

/** Paint every vertex one colour, so differently coloured pieces can be merged into one mesh. */
export function tint(geometry, color) {
  const c = new THREE.Color(color)
  const n = geometry.attributes.position.count
  const data = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geometry
}

export function box(w, h, d, x, y, z, color) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z)
  return color ? tint(g, color) : g
}
