import { useMemo } from 'react'
import * as THREE from 'three'
import {
  lap, LAP_N, LAP_DS, verge, racingLine, pavedLeft, wrapIndex, GARAGE, PLAYER_GARAGE_X, PIT_LANE_X, PIT_WALL_Z,
} from '../sim/track.js'
import { getGroundMaterials } from './groundMaterial.js'
import { heightAt, distanceToTrack } from './terrain.js'

/** Track and verges as one mesh, carrying what the ground shader needs at each vertex. */
function corridorGeometry() {
  const columns = [-1, -0.72, -0.48, -8.6, -7.02, -3.5, 0, 3.5, 7.02, 8.6, 0.48, 0.72, 1]
  const w = columns.length
  const rows = LAP_N + 1
  const pos = new Float32Array(rows * w * 3)
  const road = new Float32Array(rows * w * 4)
  const side = new Float32Array(rows * w * 2)
  const idx = []
  for (let n = 0; n < rows; n++) {
    const i = wrapIndex(n)
    columns.forEach((c, j) => {
      const left = j < w / 2
      const reach = left ? (pavedLeft[i] ? 12.3 : verge.reachLeft[i]) : verge.reachRight[i]
      // columns given as fractions stretch out from 8.6 m to wherever this side ends
      const lat = Math.abs(c) <= 1 && c !== 0 ? Math.sign(c) * (8.6 + (Math.max(reach, 8.9) - 8.6) * ((Math.abs(c) - 0.3) / 0.7)) : c
      const k = n * w + j
      pos.set([lap.x[i] + lap.rx[i] * lat, 0, lap.z[i] + lap.rz[i] * lat], k * 3)
      road.set([lat, n * LAP_DS, racingLine.offset[i], verge.kerb[i]], k * 4)
      side.set([left ? verge.gravelLeft[i] : verge.gravelRight[i], pavedLeft[i]], k * 2)
      if (n > 0 && j > 0) {
        const a = (n - 1) * w + j - 1
        const b = a + w
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    })
  }
  const normal = new Float32Array(rows * w * 3)
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4))
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 2))
  g.setIndex(idx)
  return g
}

function terrainGeometry() {
  const cells = 190
  const size = 3400
  const g = new THREE.PlaneGeometry(size, size, cells, cells).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const dist = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    // bunch the grid up near the circuit, where the detail is seen
    const warp = (t) => Math.sign(t) * (Math.abs(t) * 0.45 + 0.55 * t * t) * (size / 2)
    const x = warp(p.getX(i) / (size / 2))
    const z = warp(p.getZ(i) / (size / 2)) + 180
    dist[i] = distanceToTrack(x, z)
    p.setXYZ(i, x, heightAt(x, z, dist[i]), z)
  }
  g.setAttribute('aDist', new THREE.BufferAttribute(dist, 1))
  g.computeVertexNormals()
  return g
}

export default function Ground() {
  const materials = getGroundMaterials()
  const corridor = useMemo(() => corridorGeometry(), [])
  const terrain = useMemo(() => terrainGeometry(), [])
  const pitX = [PIT_LANE_X[0] - 63, PIT_LANE_X[1] + 113]
  return (
    <group>
      <mesh geometry={terrain} material={materials.terrain} renderOrder={6} receiveShadow />
      <mesh geometry={corridor} material={materials.road} renderOrder={5} receiveShadow />
      <mesh renderOrder={5} material={materials.pit} rotation={[-Math.PI / 2, 0, 0]} position={[(pitX[0] + pitX[1]) / 2, -0.004, (PIT_WALL_Z - 36) / 2]} receiveShadow>
        <planeGeometry args={[pitX[1] - pitX[0], 36 + PIT_WALL_Z, 40, 2]} />
      </mesh>
      <mesh renderOrder={5} material={materials.garage} rotation={[-Math.PI / 2, 0, 0]} position={[PLAYER_GARAGE_X, 0.002, GARAGE.frontZ - GARAGE.depth / 2]} receiveShadow>
        <planeGeometry args={[GARAGE.width, GARAGE.depth]} />
      </mesh>
    </group>
  )
}
