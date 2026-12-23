import * as THREE from 'three'
import { CAR_SCALE } from '../sim/carSpec.js'
import { MIRROR_LAYER } from './shared.js'

const RIDE_HEIGHT = 0.037

// ---------- livery shader: swaps the red and white areas of the painted texture for other colours

const skinHead = /* glsl */ `
#ifdef SKIN_INSTANCED
  varying vec3 vPrimary;
  varying vec3 vSecondary;
  #define SKIN_PRIMARY vPrimary
  #define SKIN_SECONDARY vSecondary
  #define SKIN_MIX 1.0
#else
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uSkinMix;
  #define SKIN_PRIMARY uPrimary
  #define SKIN_SECONDARY uSecondary
  #define SKIN_MIX uSkinMix
#endif`

const skinBody = /* glsl */ `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  vec3 src = sampledDiffuseColor.rgb;
  float mx = max(src.r, max(src.g, src.b));
  float mn = min(src.r, min(src.g, src.b));
  float sat = mx > 1e-4 ? (mx - mn) / mx : 0.0;
  float shade = clamp(mx / 0.78, 0.0, 1.2);
  float isRed = smoothstep(0.45, 0.7, sat) * step(src.b, src.r) * step(src.g, src.r);
  float isWhite = (1.0 - smoothstep(0.12, 0.3, sat)) * smoothstep(0.3, 0.6, mx);
  vec3 skinned = mix(src, SKIN_PRIMARY * shade, isRed);
  skinned = mix(skinned, SKIN_SECONDARY * shade, isWhite);
  sampledDiffuseColor.rgb = mix(src, skinned, SKIN_MIX);
  diffuseColor *= sampledDiffuseColor;
#endif`

/** With `uniforms` one livery applies to the whole material; without, each instance has its own. */
export function applySkin(material, uniforms = null) {
  if (!uniforms) material.defines = { ...material.defines, SKIN_INSTANCED: 1 }
  material.onBeforeCompile = (shader) => {
    if (uniforms) Object.assign(shader.uniforms, uniforms)
    else
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 aPrimary;\nattribute vec3 aSecondary;\nvarying vec3 vPrimary;\nvarying vec3 vSecondary;',
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPrimary = aPrimary;\nvSecondary = aSecondary;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${skinHead}`)
      .replace('#include <map_fragment>', skinBody)
  }
  material.customProgramCacheKey = () => (uniforms ? 'skin' : 'skin-instanced')
  material.needsUpdate = true
  return material
}

// ---------- the detailed car

/** Give one side of the front axle its own mesh, turning about its own centre. */
function splitWheel(mesh, sign) {
  const { geometry } = mesh
  const p = geometry.attributes.position
  const { index } = geometry
  const keep = []
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i)
    const b = index.getX(i + 1)
    const c = index.getX(i + 2)
    if (Math.sign(p.getX(a) + p.getX(b) + p.getX(c)) !== sign) continue
    keep.push(a, b, c)
    min = Math.min(min, p.getX(a))
    max = Math.max(max, p.getX(a))
  }
  const half = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) half.setAttribute(name, attribute)
  half.setIndex(keep)
  half.computeBoundingSphere()
  const centre = (min + max) / 2
  const hub = new THREE.Group()
  hub.position.x = centre
  const spin = new THREE.Group()
  const wheel = new THREE.Mesh(half, mesh.material)
  wheel.receiveShadow = true
  wheel.position.x = -centre
  spin.add(wheel)
  hub.add(spin)
  return { hub, spin }
}

/**
 * A second, shorter index buffer for each mesh, reusing the same vertices. The car is ~330k
 * triangles; at speed a third of them look identical and draw much faster.
 */
async function buildReduced(scene, onReady) {
  const { MeshoptSimplifier } = await import('three/examples/jsm/libs/meshopt_simplifier.module.js')
  await MeshoptSimplifier.ready
  const meshes = []
  scene.traverse((o) => {
    if (o.isMesh && o.visible && o.geometry.index?.count > 6000) meshes.push(o)
  })
  for (const mesh of meshes) {
    await new Promise((resolve) => setTimeout(resolve)) // let frames through between parts
    const { index, attributes } = mesh.geometry
    const source = new Uint32Array(index.array)
    const target = Math.floor((source.length * 0.3) / 3) * 3
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      source, new Float32Array(attributes.position.array), 3, new Float32Array(attributes.normal.array), 3,
      [0.4, 0.4, 0.4], null, target, 0.01, [],
    )
    mesh.userData.indices = { full: index, reduced: new THREE.BufferAttribute(reduced, 1) }
  }
  onReady(meshes.filter((mesh) => mesh.userData.indices))
}

/** Switch the car between every triangle (garage, photos) and the reduced set (driving). */
export function setCarDetail(car, full) {
  if (!car.reducible || car.fullDetail === full) return
  car.fullDetail = full
  for (const mesh of car.reducible) mesh.geometry.setIndex(full ? mesh.userData.indices.full : mesh.userData.indices.reduced)
}

let detailed = null

/** Finds the moving parts of the full model and prepares its materials. Runs once. */
export function prepareCar(scene, skinUniforms) {
  if (detailed?.scene === scene) return detailed
  const materials = {}
  scene.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = false // the light model casts the shadow, see Fleet
    o.receiveShadow = true
    materials[o.material.name] = o.material
  })
  applySkin(materials.body_mat, skinUniforms)
  for (const material of Object.values(materials)) if (material.map) material.map.anisotropy = 8

  const find = (name) => scene.getObjectByName(name) ?? scene.getObjectByName(name.replaceAll('_', ' '))
  const front = find('front_wheels_7')
  const axle = front.isMesh ? front : front.children.find((o) => o.isMesh)
  const left = splitWheel(axle, 1)
  const right = splitWheel(axle, -1)
  const frontHub = new THREE.Group()
  frontHub.position.copy(front.position)
  frontHub.quaternion.copy(front.quaternion)
  frontHub.add(left.hub, right.hub)
  front.parent.add(frontHub)
  front.visible = false

  // the rain light shares a material with the dashboard, so it needs its own to blink
  const tail = find('Object_16')
  if (tail?.isMesh) tail.material = tail.material.clone()
  const steering = find('steering_wheel_3')

  detailed = {
    scene, materials,
    frontLeft: left, frontRight: right,
    rear: find('back_wheels_1'),
    rainLight: tail,
    steering,
    steeringRest: steering?.quaternion.clone(),
    reducible: null,
    fullDetail: true,
  }
  const car = detailed
  buildReduced(scene, (meshes) => (car.reducible = meshes))
  return detailed
}

// ---------- the light car

const WHEELS = ['front_left', 'front_right', 'rear_left', 'rear_right']
const m = new THREE.Matrix4()
const part = new THREE.Matrix4()
const euler = new THREE.Euler()
const scale = new THREE.Vector3(1, 1, 1).multiplyScalar(CAR_SCALE)
const q = new THREE.Quaternion()
const pos = new THREE.Vector3()

/** Body transform for a vehicle: ride height, dive under braking and lean in corners. */
export function bodyMatrix(car, out, time = 0) {
  const pace = Math.min(car.speed / 90, 1)
  const shake = car.bump * 0.009 + pace * 0.0016
  euler.set(
    THREE.MathUtils.clamp(-car.accel * 0.00055, -0.02, 0.024) + Math.sin(time * 71 + 1) * shake * 0.3,
    car.heading,
    THREE.MathUtils.clamp(-car.lateralAccel * 0.0006, -0.026, 0.026) + Math.sin(time * 57) * shake * 0.4,
    'YXZ',
  )
  pos.set(car.x, RIDE_HEIGHT - pace * 0.012 + Math.abs(Math.sin(time * 47)) * shake, car.z)
  return out.compose(pos, q.setFromEuler(euler), scale)
}

/**
 * Many copies of the light car drawn together, one instanced mesh per part. Used for rivals, the
 * ghost, and the player's own shadow and reflection.
 */
export class Fleet {
  constructor(lodScene, count, materialFor, { mirrorOnly = false, mirrored = false, castShadow = false } = {}) {
    this.group = new THREE.Group()
    this.parts = []
    this.count = count
    const made = new Map()
    for (const node of lodScene.children) {
      if (!node.isMesh) continue
      const { name } = node.material
      if (!made.has(name)) made.set(name, materialFor(name))
      const material = made.get(name)
      let { geometry } = node
      if (material.defines?.SKIN_INSTANCED) {
        geometry = geometry.clone()
        this.primary = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
        this.secondary = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
        geometry.setAttribute('aPrimary', this.primary)
        geometry.setAttribute('aSecondary', this.secondary)
      }
      const mesh = new THREE.InstancedMesh(geometry, material, count)
      mesh.frustumCulled = false
      mesh.castShadow = castShadow
      mesh.receiveShadow = !mirrorOnly
      if (mirrorOnly) mesh.layers.set(MIRROR_LAYER)
      else if (mirrored) mesh.layers.enable(MIRROR_LAYER)
      this.group.add(mesh)
      const origin = node.userData.origin ?? [0, 0, 0]
      const wheel = WHEELS.indexOf(node.name)
      this.parts.push({
        mesh, wheel,
        hub: new THREE.Vector3(origin[0] + node.position.x, origin[1], origin[2]),
        // what is left of the node's transform once the hub is taken out
        rest: new THREE.Matrix4().compose(
          wheel < 0 ? node.position : new THREE.Vector3(0, node.position.y, node.position.z),
          node.quaternion,
          node.scale,
        ),
      })
    }
  }

  paint(i, primary, secondary) {
    const a = new THREE.Color(primary)
    const b = new THREE.Color(secondary)
    this.primary.setXYZ(i, a.r, a.g, a.b)
    this.secondary.setXYZ(i, b.r, b.g, b.b)
    this.primary.needsUpdate = this.secondary.needsUpdate = true
  }

  place(i, body, car) {
    for (const p of this.parts) {
      if (p.wheel < 0) m.multiplyMatrices(body, p.rest)
      else {
        const isFront = p.wheel < 2
        euler.set(isFront ? car.frontSpin : car.rearSpin, isFront ? -car.steerAngle * 1.25 : 0, 0, 'YXZ')
        part.makeRotationFromEuler(euler).setPosition(p.hub)
        m.multiplyMatrices(body, part).multiply(p.rest)
      }
      p.mesh.setMatrixAt(i, m)
    }
  }

  commit(count = this.count) {
    for (const p of this.parts) {
      p.mesh.count = count
      p.mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    this.parts.forEach((p) => p.mesh.dispose())
  }
}

/** Cheap versions of the detailed car's materials for the light model. */
export function lightMaterial(materials, name) {
  const paint = name === 'body_mat'
  return new THREE.MeshStandardMaterial({
    name,
    map: materials[name]?.map ?? null,
    side: THREE.DoubleSide,
    roughness: paint ? 0.32 : 0.75,
    metalness: paint ? 0 : 0.1,
  })
}
