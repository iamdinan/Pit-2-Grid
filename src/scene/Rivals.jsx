import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from '../store.js'
import { sim } from '../sim/simulation.js'
import { RIVALS } from '../sim/skins.js'
import { applySkin, bodyMatrix, Fleet, lightMaterial } from './carModel.js'
import { MODEL_URL, LOD_URL, DRACO_PATH } from './assets.js'
import { getCarShadow } from './textures.js'

const body = new THREE.Matrix4()
const m = new THREE.Matrix4()
const q = new THREE.Quaternion()
const up = new THREE.Vector3(0, 1, 0)
const one = new THREE.Vector3(1, 1, 1)
const p = new THREE.Vector3()

const ghostMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
      gl_FragColor = vec4(vec3(0.25, 0.75, 1.0) * (0.06 + rim * 0.75), 1.0);
    }`,
})
const ghostCar = { bump: 0, speed: 0, accel: 0, lateralAccel: 0, frontSpin: 0, rearSpin: 0, steerAngle: 0 }

/** The other seven cars, plus the ghost of your best lap. */
export default function Rivals() {
  const lod = useGLTF(LOD_URL, DRACO_PATH)
  const full = useGLTF(MODEL_URL, DRACO_PATH)
  const racing = useStore((s) => s.session === 'race')
  const ghostGroup = useRef()

  const { fleet, ghost, blobs } = useMemo(() => {
    const materials = Object.fromEntries(Object.values(full.materials).map((material) => [material.name, material]))
    const paint = (name) => (name === 'body_mat' ? applySkin(lightMaterial(materials, name)) : lightMaterial(materials, name))
    const fleet = new Fleet(lod.scene, RIVALS.length, paint, { castShadow: true, mirrored: true })
    RIVALS.forEach((r, i) => fleet.paint(i, r.primary, r.secondary))
    const blobs = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(3.2, 6.4).rotateX(-Math.PI / 2).rotateY(Math.PI),
      new THREE.MeshBasicMaterial({ map: getCarShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.85 }),
      RIVALS.length,
    )
    blobs.frustumCulled = false
    blobs.renderOrder = 1
    return { fleet, blobs, ghost: new Fleet(lod.scene, 1, () => ghostMaterial) }
  }, [lod, full])

  useEffect(
    () => () => {
      fleet.dispose()
      ghost.dispose()
      blobs.dispose()
    },
    [fleet, ghost, blobs],
  )

  useFrame(({ clock }) => {
    if (racing) {
      sim.rivals.forEach(({ car }, i) => {
        fleet.place(i, bodyMatrix(car, body, clock.elapsedTime + i), car)
        blobs.setMatrixAt(i, m.compose(p.set(car.x, 0.011, car.z), q.setFromAxisAngle(up, car.heading), one))
      })
      fleet.commit()
      flagChanged(blobs.instanceMatrix)
    }
    ghostGroup.current.visible = sim.ghost.visible
    if (sim.ghost.visible) {
      Object.assign(ghostCar, sim.ghost)
      ghost.place(0, bodyMatrix(ghostCar, body), ghostCar)
      ghost.commit()
    }
  }, -2)

  return (
    <>
      <group visible={racing}>
        <primitive object={fleet.group} />
        <primitive object={blobs} />
      </group>
      <group ref={ghostGroup} visible={false}>
        <primitive object={ghost.group} />
      </group>
    </>
  )
}

function flagChanged(attribute) {
  attribute.needsUpdate = true
}
