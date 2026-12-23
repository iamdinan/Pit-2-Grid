import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useStore } from '../store.js'
import { circuitLength, makeRng, pointAt, inPitArea } from '../sim/track.js'
import { mood, worldUniforms } from './atmosphere.js'
import { box, tint } from './geometry.js'
import { distanceToTrack, heightAt, inBuiltUpArea } from './terrain.js'
import { getGlow, signTexture } from './textures.js'
import { QUALITY } from './quality.js'
import { litAtNight, painted, showInMirror } from './shared.js'

// ---------- grandstands

const STANDS = [
  ...[-180, -110, -40, 30, 100].map((x, i) => ({ x, z: 26, turn: 0, length: 64, rows: 9, seed: i + 1 })),
  { x: 410, z: 70, turn: Math.PI / 2 + 0.2, length: 80, rows: 8, seed: 11 },
  { x: -60, z: 450, turn: 0, length: 90, rows: 8, seed: 17 },
]
const ROW_DEPTH = 1.25
const ROW_RISE = 0.72
const SHIRTS = ['#c8102e', '#f2f2f0', '#f2f2f0', '#1346b8', '#f6b400', '#15181d', '#0f7a4a', '#ff6a13', '#d7dde4', '#8a1538']

function standGeometry({ length, rows }) {
  const parts = []
  const top = rows * ROW_RISE
  const deep = rows * ROW_DEPTH
  for (let r = 0; r < rows; r++)
    parts.push(box(length, 0.16, ROW_DEPTH, 0, (r + 1) * ROW_RISE, r * ROW_DEPTH + ROW_DEPTH / 2, '#a7aeb6'), box(length, ROW_RISE, 0.08, 0, (r + 0.5) * ROW_RISE, r * ROW_DEPTH, '#6f7780'))
  parts.push(box(length, top + 1.4, 0.2, 0, (top + 1.4) / 2, deep, '#d6dade')) // rear wall
  for (const side of [-1, 1]) parts.push(box(0.2, top * 0.55, deep, (side * length) / 2, top * 0.27, deep / 2, '#d6dade'))
  // roof hung from columns at the back, so nothing blocks the view
  parts.push(box(length + 2, 0.22, deep + 3.4, 0, top + 4.6, deep / 2 - 1, '#eceeee'), box(length + 2, 0.75, 0.16, 0, top + 4.5, -2.75, '#b3150f'))
  for (let x = -length / 2 + 3; x <= length / 2 - 3; x += (length - 6) / 5) {
    parts.push(box(0.4, top + 5.4, 0.4, x, (top + 5.4) / 2, deep + 0.4, '#4a515a'))
    parts.push(new THREE.BoxGeometry(0.2, 0.2, deep + 2).rotateX(0.09).translate(x, top + 5, deep / 2))
    tint(parts.at(-1), '#4a515a')
  }
  return mergeGeometries(parts)
}

function Grandstands() {
  const crowdShare = useStore((s) => QUALITY[s.level].crowd)
  const stands = useMemo(() => {
    const parts = STANDS.map((s) => standGeometry(s).rotateY(s.turn).translate(s.x, 0, s.z))
    return mergeGeometries(parts)
  }, [])

  const crowd = useMemo(() => {
    const people = []
    const up = new THREE.Vector3(0, 1, 0)
    for (const stand of STANDS) {
      const rand = makeRng(stand.seed)
      for (let row = 0; row < stand.rows; row++)
        for (let x = -stand.length / 2 + 0.8; x < stand.length / 2 - 0.8; x += 0.62) {
          if (rand() > crowdShare * 0.86) continue
          const p = new THREE.Vector3(x + (rand() - 0.5) * 0.2, (row + 1) * ROW_RISE + 0.08, row * ROW_DEPTH + 0.75).applyAxisAngle(up, stand.turn)
          people.push({ p: p.add(new THREE.Vector3(stand.x, 0, stand.z)), turn: stand.turn + (rand() - 0.5) * 0.7, size: 0.9 + rand() * 0.2, shirt: SHIRTS[Math.floor(rand() * SHIRTS.length)] })
        }
    }
    // sixteen triangles a person: they are never seen from closer than twenty metres
    const body = mergeGeometries([
      tint(new THREE.CylinderGeometry(0.17, 0.24, 0.66, 4, 1, true).rotateY(Math.PI / 4).toNonIndexed().translate(0, 0.36, 0), '#ffffff'),
      tint(new THREE.OctahedronGeometry(0.15, 0).translate(0, 0.82, 0), '#e8b48c'),
    ])
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = worldUniforms.uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float mood = instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.3;
           transformed.y += max(0.0, sin(uTime * 5.0 + instanceMatrix[3].x * 7.0)) * 0.14 * smoothstep(0.2, 0.9, sin(uTime * 0.35 + mood));`,
        )
    }
    const mesh = new THREE.InstancedMesh(body, material, people.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const color = new THREE.Color()
    people.forEach((person, i) => {
      mesh.setMatrixAt(i, m.compose(person.p, q.setFromAxisAngle(up, person.turn), size.setScalar(person.size)))
      mesh.setColorAt(i, color.set(person.shirt))
    })
    mesh.computeBoundingSphere()
    return mesh
  }, [crowdShare])

  return (
    <>
      <mesh geometry={stands} material={painted} castShadow receiveShadow onUpdate={showInMirror} />
      <primitive object={crowd} />
    </>
  )
}

// ---------- trees

const jitter = (geometry, amount, rand) => {
  const p = geometry.attributes.position
  const seen = new Map()
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`
    if (!seen.has(key)) seen.set(key, [rand() - 0.5, rand() - 0.5, rand() - 0.5])
    const [x, y, z] = seen.get(key)
    p.setXYZ(i, p.getX(i) + x * amount, p.getY(i) + y * amount, p.getZ(i) + z * amount)
  }
  geometry.computeVertexNormals()
  return geometry
}

function treeGeometry(kind) {
  const rand = makeRng(kind === 'pine' ? 5 : 9)
  const parts = []
  const add = (g, color) => parts.push(tint(g.index ? g.toNonIndexed() : g, color))
  if (kind === 'pine') {
    add(new THREE.CylinderGeometry(0.16, 0.26, 2, 5).translate(0, 1, 0), '#4b3626')
    for (const [r, h, y, c] of [[2.1, 3.6, 3, '#23421f'], [1.65, 3.2, 4.9, '#2a4c24'], [1.1, 2.8, 6.8, '#33592a']])
      add(jitter(new THREE.ConeGeometry(r, h, 7, 1, true).translate(0, y, 0), 0.34, rand), c)
  } else {
    add(new THREE.CylinderGeometry(0.2, 0.34, 2.8, 5).translate(0, 1.4, 0), '#574130')
    for (const [r, x, y, z, c] of [[2.1, 0, 4.4, 0, '#3a5a26'], [1.5, 1.3, 3.7, 0.5, '#33501f'], [1.4, -1.2, 3.9, -0.5, '#41632b'], [1.3, 0.1, 5.8, 0.3, '#4a6f31']])
      add(jitter(new THREE.IcosahedronGeometry(r, r > 2 ? 1 : 0).translate(x, y, z), 0.5, rand), c)
  }
  return mergeGeometries(parts)
}

function placeTrees(count) {
  const rand = makeRng(4242)
  const list = []
  for (let guard = 0; list.length < count && guard < count * 30; guard++) {
    // denser near the circuit, thinning out over the hills
    const spread = 0.35 + 0.65 * rand()
    const x = (rand() - 0.5) * 1750 * spread
    const z = (rand() - 0.5) * 1500 * spread + 190
    const d = distanceToTrack(x, z)
    if (d < 34 || inBuiltUpArea(x, z)) continue
    if (STANDS.some((s) => Math.hypot(s.x - x, s.z - z) < s.length * 0.62)) continue
    // clumps rather than an even scatter
    if (Math.sin(x * 0.021) * Math.cos(z * 0.027) + rand() * 1.1 < 0.35) continue
    list.push({ x, z, y: heightAt(x, z, d), size: 0.75 + rand() * 0.85, turn: rand() * 6.3, pine: rand() < 0.45 + 0.4 * Math.sin(x * 0.006), shade: 0.8 + rand() * 0.4, warm: rand() })
  }
  return list
}

function Trees() {
  const count = useStore((s) => QUALITY[s.level].trees)
  const { pines, leafy, shadows } = useMemo(() => {
    const trees = placeTrees(count)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const build = (list, geometry) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), list.length)
      const c = new THREE.Color()
      list.forEach((t, i) => {
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, t.y - 0.1, t.z), q.setFromAxisAngle(up, t.turn), new THREE.Vector3(1, 0.9 + t.shade * 0.15, 1).multiplyScalar(t.size)))
        mesh.setColorAt(i, c.setRGB(t.shade * (0.92 + t.warm * 0.3), t.shade, t.shade * 0.9))
      })
      mesh.computeBoundingSphere()
      return mesh
    }
    // soft dark patches ground the trees that are too far away for real shadows
    const shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ alphaMap: getGlow(), color: '#000000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      trees.length,
    )
    trees.forEach((t, i) => shadows.setMatrixAt(i, m.compose(new THREE.Vector3(t.x - 1.2, t.y + 0.22, t.z + 0.9), q.identity(), new THREE.Vector3(7.5, 1, 7.5).multiplyScalar(t.size))))
    shadows.computeBoundingSphere()
    return { pines: build(trees.filter((t) => t.pine), treeGeometry('pine')), leafy: build(trees.filter((t) => !t.pine), treeGeometry('leafy')), shadows }
  }, [count])

  const group = useRef()
  useFrame(() => {
    // floodlights stop at the fence, so the woods go dark at night
    const light = 1 - mood.night * 0.78
    group.current.children.forEach((mesh) => {
      if (mesh !== shadows) mesh.material.color.setScalar(light)
    })
  })
  return (
    <group ref={group}>
      <primitive object={pines} />
      <primitive object={leafy} />
      <primitive object={shadows} />
    </group>
  )
}

// ---------- details around the lap

function MarshalPosts() {
  const geometry = useMemo(() => {
    const parts = []
    for (let s = 120; s < circuitLength; s += 170) {
      const p = pointAt(s, 21.6, {})
      if (inPitArea(p.x, p.z) || inBuiltUpArea(p.x, p.z) || distanceToTrack(p.x, p.z) < 20.5) continue
      const post = mergeGeometries([
        box(2, 0.14, 1.6, 0, 1.3, 0, '#5a626b'), box(2, 1, 0.08, 0, 1.8, -0.8, '#ff6a13'),
        box(2.2, 0.1, 1.9, 0, 3.5, 0, '#ff6a13'),
        ...[[-0.95, -0.75], [0.95, -0.75], [-0.95, 0.75], [0.95, 0.75]].map(([x, z]) => box(0.08, 3.5, 0.08, x, 1.75, z, '#5a626b')),
        box(0.42, 0.62, 0.26, -0.4, 1.75, 0, '#ff6a13'), box(0.2, 0.24, 0.2, -0.4, 2.2, 0, '#e8b48c'),
        box(0.42, 0.62, 0.26, 0.45, 1.75, 0.1, '#ff6a13'), box(0.2, 0.24, 0.2, 0.45, 2.2, 0.1, '#e8b48c'),
      ])
      parts.push(post.rotateY(p.heading + Math.PI / 2).translate(p.x, 0, p.z))
    }
    return mergeGeometries(parts)
  }, [])
  return <mesh geometry={geometry} material={painted} castShadow />
}

function Flags() {
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.8 })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = worldUniforms.uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat reach = uv.x;\ntransformed.z += sin(uTime * 6.0 - reach * 5.0 + position.x) * 0.32 * reach;\ntransformed.y -= reach * reach * 0.25;')
    }
    return m
  }, [])
  const { cloth, poles } = useMemo(() => {
    const colors = ['#c8102e', '#f2f2f0', '#1346b8', '#f6b400', '#0f7a4a']
    const cloth = []
    const poles = []
    for (let i = 0; i < 16; i++) {
      const x = -214 + i * 23.5
      const top = 9 * ROW_RISE + 5.4
      cloth.push(tint(new THREE.PlaneGeometry(2.6, 1.5, 8, 1).translate(x + 1.3, top + 3, 26 + 9 * ROW_DEPTH), colors[i % 5]))
      poles.push(box(0.08, 4.4, 0.08, x, top + 1.8, 26 + 9 * ROW_DEPTH, '#d9dee3'))
    }
    return { cloth: mergeGeometries(cloth), poles: mergeGeometries(poles) }
  }, [])
  return (
    <>
      <mesh geometry={cloth} material={material} />
      <mesh geometry={poles} material={painted} />
    </>
  )
}

function Airship() {
  const ref = useRef()
  const map = useMemo(() => signTexture(1024, 256, 'APEX', { back: '#eef0f2', ink: '#0b3d91', stripe: null, size: 0.62 }), [])
  const light = useMemo(() => litAtNight(new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: '#ffffff', emissiveMap: map }), 0.05, 0.5), [map])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.012
    ref.current.position.set(Math.cos(t) * 330, 150 + Math.sin(t * 7) * 3, 190 + Math.sin(t) * 260)
    ref.current.rotation.y = -t - Math.PI / 2 + Math.PI / 2
  })
  return (
    <group ref={ref}>
      <mesh scale={[1, 1, 3.4]} rotation={[0, 0, 0]} material={light}>
        <sphereGeometry args={[8, 28, 18]} />
      </mesh>
      <mesh position={[0, -8.4, 2]}>
        <boxGeometry args={[2.2, 1.8, 6]} />
        <meshStandardMaterial color="#20242b" />
      </mesh>
      {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((r) => (
        <mesh key={r} position={[Math.sin(r) * 6, Math.cos(r) * 6, -23]} rotation={[0, 0, -r]}>
          <boxGeometry args={[0.4, 7, 6]} />
          <meshStandardMaterial color="#0b3d91" />
        </mesh>
      ))}
    </group>
  )
}

export default function Scenery() {
  return (
    <group>
      <Grandstands />
      <Trees />
      <MarshalPosts />
      <Flags />
      <Airship />
    </group>
  )
}
