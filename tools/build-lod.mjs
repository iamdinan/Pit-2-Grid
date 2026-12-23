// Builds public/f1-lod.glb, a light version of public/f1-final.glb.
//
// The full car is ~330k triangles. The light one is used where nobody looks closely:
// the shadow map, floor reflections, rival cars and the ghost.
//
//   node tools/build-lod.mjs
//
// Geometry only: the app reuses the textures already loaded with the full model, matching
// them by material name. Uses packages that are already installed (three's meshoptimizer
// build and draco3d), so there is nothing extra to download.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import * as THREE from 'three'
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const require = createRequire(import.meta.url)
const draco3d = require('draco3d')

const SRC = new URL('../public/f1-final.glb', import.meta.url)
const OUT = new URL('../public/f1-lod.glb', import.meta.url)

// triangle budget per output part
const BUDGET = {
  body_mat: 6500,
  bottom_details_mat: 2600,
  wheels_mat: 1500,
  interior_mat: 1300,
  front_left: 1000,
  front_right: 1000,
  rear_left: 1100,
  rear_right: 1100,
}

// ---------- read the source file
const file = fs.readFileSync(SRC)
const jsonLength = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength))
const bin = file.subarray(20 + jsonLength + 8)

const draco = await draco3d.createDecoderModule({})
const decoder = new draco.Decoder()

function decode(primitive) {
  const ext = primitive.extensions.KHR_draco_mesh_compression
  const view = gltf.bufferViews[ext.bufferView]
  const bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
  const buffer = new draco.DecoderBuffer()
  buffer.Init(new Int8Array(bytes), bytes.length)
  const mesh = new draco.Mesh()
  const status = decoder.DecodeBufferToMesh(buffer, mesh)
  if (!status.ok()) throw new Error(status.error_msg())

  const read = (name, size) => {
    const attribute = decoder.GetAttributeByUniqueId(mesh, ext.attributes[name])
    const values = new draco.DracoFloat32Array()
    decoder.GetAttributeFloatForAllPoints(mesh, attribute, values)
    const out = new Float32Array(mesh.num_points() * size)
    for (let i = 0; i < out.length; i++) out[i] = values.GetValue(i)
    draco.destroy(values)
    return out
  }

  const index = new Uint32Array(mesh.num_faces() * 3)
  const face = new draco.DracoInt32Array()
  for (let f = 0; f < mesh.num_faces(); f++) {
    decoder.GetFaceFromMesh(mesh, f, face)
    for (let k = 0; k < 3; k++) index[f * 3 + k] = face.GetValue(k)
  }
  draco.destroy(face)

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(read('POSITION', 3), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(read('NORMAL', 3), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(read('TEXCOORD_0', 2), 2))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  draco.destroy(mesh)
  draco.destroy(buffer)
  return g
}

// ---------- flatten the node tree into parts
const parts = {} // name -> { material, origin, geometries }
const add = (name, material, geometry, origin = [0, 0, 0]) => {
  parts[name] ??= { material, origin, geometries: [] }
  parts[name].geometries.push(geometry)
}

/** Keep only the triangles on one side of the car, so left and right wheels can steer apart. */
function side(geometry, sign) {
  const p = geometry.attributes.position
  const keep = []
  for (let i = 0; i < geometry.index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => geometry.index.getX(i + k))
    if (Math.sign(p.getX(a) + p.getX(b) + p.getX(c)) === sign) keep.push(a, b, c)
  }
  const out = geometry.clone()
  out.setIndex(keep)
  return out
}

function walk(nodeIndex, parent, axle) {
  const node = gltf.nodes[nodeIndex]
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
    new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
    new THREE.Vector3(...(node.scale ?? [1, 1, 1])),
  )
  const world = parent.clone().multiply(local)
  if (node.name === 'front_wheels_7') axle = { name: 'front', world }
  if (node.name === 'back_wheels_1') axle = { name: 'rear', world }

  if (node.mesh !== undefined)
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const material = gltf.materials[primitive.material].name
      if (material === 'glass_details_mat') continue // tiny, invisible from a distance
      const geometry = decode(primitive)
      if (axle) {
        // wheels stay in axle space so they can spin about x
        const origin = new THREE.Vector3().setFromMatrixPosition(axle.world).toArray()
        geometry.applyMatrix4(axle.world.clone().invert().multiply(world))
        add(`${axle.name}_left`, material, side(geometry, 1), origin)
        add(`${axle.name}_right`, material, side(geometry, -1), origin)
      } else {
        geometry.applyMatrix4(world)
        add(material, material, geometry)
      }
    }
  for (const child of node.children ?? []) walk(child, world, axle)
}
walk(gltf.scenes[gltf.scene ?? 0].nodes[0], new THREE.Matrix4(), null)

// ---------- simplify
await MeshoptSimplifier.ready

function merge(geometries) {
  const total = geometries.reduce((n, g) => n + g.attributes.position.count, 0)
  const out = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), uv: new Float32Array(total * 2) }
  const index = []
  let base = 0
  for (const g of geometries) {
    out.position.set(g.attributes.position.array, base * 3)
    out.normal.set(g.attributes.normal.array, base * 3)
    out.uv.set(g.attributes.uv.array, base * 2)
    for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + base)
    base += g.attributes.position.count
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(out.position, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(out.normal, 3))
  merged.setAttribute('uv', new THREE.BufferAttribute(out.uv, 2))
  merged.setIndex(index)
  return mergeVertices(merged, 1e-4)
}

function simplify(geometry, triangles) {
  const { position, normal, uv } = geometry.attributes
  const attributes = new Float32Array(position.count * 5)
  for (let i = 0; i < position.count; i++)
    attributes.set([normal.getX(i), normal.getY(i), normal.getZ(i), uv.getX(i), uv.getY(i)], i * 5)
  let index = new Uint32Array(geometry.index.array)
  const weights = [0.25, 0.25, 0.25, 0.6, 0.6]
  ;[index] = MeshoptSimplifier.simplifyWithAttributes(
    index, position.array, 3, attributes, 5, weights, null, triangles * 3, 0.08, ['Prune'],
  )
  // many small separate pieces stop the first pass early; relax it until the budget is met
  for (const error of [0.12, 0.2, 0.35]) {
    if (index.length <= triangles * 3 * 1.15) break
    ;[index] = MeshoptSimplifier.simplifyWithAttributes(
      index, position.array, 3, attributes, 5, [0.05, 0.05, 0.05, 0.15, 0.15], null, triangles * 3, error, ['Prune', 'Permissive'],
    )
  }
  const [remap, unique] = MeshoptSimplifier.compactMesh(index)
  const out = { position: new Float32Array(unique * 3), normal: new Float32Array(unique * 3), uv: new Float32Array(unique * 2), index }
  for (let i = 0; i < position.count; i++) {
    const j = remap[i]
    if (j === 0xffffffff) continue
    out.position.set([position.getX(i), position.getY(i), position.getZ(i)], j * 3)
    out.normal.set([normal.getX(i), normal.getY(i), normal.getZ(i)], j * 3)
    out.uv.set([uv.getX(i), uv.getY(i)], j * 2)
  }
  return out
}

// ---------- write a plain glb with quantised attributes
const chunks = []
let offset = 0
const out = {
  asset: { version: '2.0', generator: 'tools/build-lod.mjs', extras: gltf.asset.extras },
  extensionsUsed: ['KHR_mesh_quantization'],
  extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0,
  scenes: [{ nodes: [] }],
  nodes: [],
  meshes: [],
  materials: [],
  accessors: [],
  bufferViews: [],
  buffers: [],
}
const pushView = (typed, target, byteStride) => {
  const buffer = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
  const padded = Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)])
  out.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length, target, ...(byteStride && { byteStride }) })
  chunks.push(padded)
  offset += padded.length
  return out.bufferViews.length - 1
}
const materialIndex = {}
let totalTriangles = 0

for (const [name, part] of Object.entries(parts)) {
  const source = merge(part.geometries)
  const mesh = simplify(source, BUDGET[name] ?? 1000)
  const count = mesh.position.length / 3
  const triangles = mesh.index.length / 3
  totalTriangles += triangles
  console.log(name.padEnd(20), String(source.index.count / 3).padStart(7), '->', String(triangles).padStart(5), 'triangles', count, 'vertices')

  // positions as normalised int16 around the part's centre, undone by the node transform
  const box = new THREE.Box3().setFromArray(mesh.position)
  const centre = box.getCenter(new THREE.Vector3())
  const half = Math.max(...box.getSize(new THREE.Vector3()).toArray()) / 2
  const position = new Int16Array(count * 4)
  const normal = new Int8Array(count * 4)
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      position[i * 4 + k] = Math.round(((mesh.position[i * 3 + k] - centre.getComponent(k)) / half) * 32767)
      normal[i * 4 + k] = Math.round(THREE.MathUtils.clamp(mesh.normal[i * 3 + k], -1, 1) * 127)
    }
  const min = [0, 1, 2].map((k) => Math.min(...Array.from({ length: count }, (_, i) => position[i * 4 + k])))
  const max = [0, 1, 2].map((k) => Math.max(...Array.from({ length: count }, (_, i) => position[i * 4 + k])))

  const accessor = (a) => out.accessors.push(a) - 1
  const attributes = {
    POSITION: accessor({ bufferView: pushView(position, 34962, 8), componentType: 5122, normalized: true, count, type: 'VEC3', min, max }),
    NORMAL: accessor({ bufferView: pushView(normal, 34962, 4), componentType: 5120, normalized: true, count, type: 'VEC3' }),
    TEXCOORD_0: accessor({ bufferView: pushView(mesh.uv, 34962), componentType: 5126, count, type: 'VEC2' }),
  }
  const indices = accessor({ bufferView: pushView(new Uint16Array(mesh.index), 34963), componentType: 5123, count: mesh.index.length, type: 'SCALAR' })
  if (count > 65535) throw new Error('too many vertices for 16 bit indices')

  materialIndex[part.material] ??= out.materials.push({ name: part.material, doubleSided: true }) - 1
  out.meshes.push({ name, primitives: [{ attributes, indices, material: materialIndex[part.material] }] })
  out.nodes.push({
    name,
    mesh: out.meshes.length - 1,
    translation: centre.toArray(),
    scale: [half, half, half],
    extras: { origin: part.origin },
  })
  out.scenes[0].nodes.push(out.nodes.length - 1)
}

out.buffers.push({ byteLength: offset })
let json = Buffer.from(JSON.stringify(out))
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(20)
header.write('glTF', 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(20 + json.length + 8 + offset, 8)
header.writeUInt32LE(json.length, 12)
header.write('JSON', 16)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(offset, 0)
binHeader.write('BIN\0', 4)
fs.writeFileSync(OUT, Buffer.concat([header, json, binHeader, ...chunks]))
console.log(`total ${totalTriangles} triangles, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`)
