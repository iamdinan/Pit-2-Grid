import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { getState, setState, useStore } from '../store.js'
import { sim } from '../sim/simulation.js'
import { getSkin } from '../sim/skins.js'
import { FRONT_AXLE_Z, REAR_AXLE_Z, FRONT_WHEEL_RADIUS } from '../sim/carSpec.js'
import { mood } from './atmosphere.js'
import { environments, garageAmount, playerBody } from './shared.js'
import { applySkin, bodyMatrix, Fleet, lightMaterial, prepareCar, setCarDetail } from './carModel.js'
import { getCarShadow } from './textures.js'
import { MODEL_URL, LOD_URL, DRACO_PATH } from './assets.js'

// one car, so the skin uniforms can live at module level
const skinUniforms = {
  uPrimary: { value: new THREE.Color('#d8231e') },
  uSecondary: { value: new THREE.Color('#f2f2f2') },
  uSkinMix: { value: 0 },
}
const skinTarget = { primary: new THREE.Color('#d8231e'), secondary: new THREE.Color('#f2f2f2'), mix: 0 }
const up = new THREE.Vector3(0, 1, 0)
const turn = new THREE.Quaternion()
const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
const WHEELS = [1, -1].flatMap((side) => [
  { side, z: FRONT_AXLE_Z, x: 0.8 },
  { side, z: REAR_AXLE_Z, x: 0.76 },
])

/** Everything about the detailed car that changes from frame to frame. */
function animate(car, v, time) {
  const steer = -v.steerAngle * 1.25
  car.frontLeft.hub.rotation.y = car.frontRight.hub.rotation.y = steer
  car.frontLeft.spin.rotation.x = car.frontRight.spin.rotation.x = v.frontSpin
  car.rear.rotation.x = v.rearSpin
  if (car.steering)
    car.steering.quaternion.copy(car.steeringRest).multiply(turn.setFromAxisAngle(up, THREE.MathUtils.clamp(steer * 5, -1.9, 1.9)))

  // rear light: blinks on the pit limiter and in the rain
  if (car.rainLight) {
    const on = v.pitLimiter || (mood.wet > 0.5 && getState().session !== 'garage')
    const blink = Math.sin(time * (v.pitLimiter ? 16 : 24)) > 0 ? 9 : 0.4
    car.rainLight.material.emissiveIntensity = on ? blink : 1.2
  }

  // paint reflects the garage lights indoors and the sky outside, dimming through the change
  const inside = garageAmount()
  const map = inside > 0.5 ? environments.garage : environments.outdoor
  const fade = 0.35 + 0.65 * Math.abs(inside * 2 - 1)
  for (const material of Object.values(car.materials)) {
    material.envMap = map
    material.envMapIntensity = (inside > 0.5 ? 1 : mood.ambient) * fade
  }
}

export default function Car() {
  const { scene } = useGLTF(MODEL_URL, DRACO_PATH)
  const lod = useGLTF(LOD_URL, DRACO_PATH)
  const group = useRef()
  const blob = useRef()
  const glow = useRef()
  const started = useRef(false)
  const skin = useStore((s) => s.skin)
  const custom = useStore((s) => s.custom)

  const car = useMemo(() => prepareCar(scene, skinUniforms), [scene])
  const { shade, mirror } = useMemo(() => {
    const paint = (name) => {
      const material = lightMaterial(car.materials, name)
      return name === 'body_mat' ? applySkin(material, skinUniforms) : material
    }
    return {
      shade: new Fleet(lod.scene, 1, () => hidden, { castShadow: true }),
      mirror: new Fleet(lod.scene, 1, paint, { mirrorOnly: true }),
    }
  }, [lod, car])

  useEffect(() => {
    const s = getSkin(skin, custom)
    skinTarget.primary.set(s.primary)
    skinTarget.secondary.set(s.secondary)
    skinTarget.mix = s.mix
  }, [skin, custom])

  useFrame(({ clock }, rawDt) => {
    const v = sim.player
    const time = clock.elapsedTime
    const k = started.current ? 1 - Math.exp(-Math.min(rawDt, 0.05) * 8) : 1
    skinUniforms.uPrimary.value.lerp(skinTarget.primary, k)
    skinUniforms.uSecondary.value.lerp(skinTarget.secondary, k)
    skinUniforms.uSkinMix.value += (skinTarget.mix - skinUniforms.uSkinMix.value) * k

    bodyMatrix(v, playerBody, time)
    playerBody.decompose(group.current.position, group.current.quaternion, group.current.scale)
    animate(car, v, time)
    const { session, photo } = getState()
    setCarDetail(car, session === 'garage' || photo)

    shade.place(0, playerBody, v)
    shade.commit()
    mirror.place(0, playerBody, v)
    mirror.commit()
    blob.current.position.set(v.x, 0.012, v.z)
    blob.current.rotation.y = v.heading
    glow.current.position.set(v.x, FRONT_WHEEL_RADIUS, v.z)
    glow.current.rotation.y = v.heading
    glow.current.children.forEach((ring) => (ring.material.opacity = Math.max(0, v.brakeHeat - 0.25) * 1.1))

    if (!started.current) {
      started.current = true
      setState({ ready: true })
    }
  }, -2)

  return (
    <>
      <group ref={group}>
        <primitive object={scene} />
      </group>
      <group ref={glow}>
        {WHEELS.map((w) => (
          <mesh key={`${w.side}${w.z}`} position={[w.side * w.x, 0, w.z]} rotation={[0, Math.PI / 2, 0]}>
            <ringGeometry args={[0.09, 0.15, 24]} />
            <meshBasicMaterial
              color={[6, 1.3, 0.25]}
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>
      <primitive object={shade.group} />
      <primitive object={mirror.group} />
      <group ref={blob}>
        <mesh rotation={[-Math.PI / 2, 0, Math.PI]} renderOrder={1}>
          <planeGeometry args={[3.2, 6.4]} />
          <meshBasicMaterial map={getCarShadow()} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} opacity={0.85} />
        </mesh>
      </group>
    </>
  )
}

useGLTF.preload(MODEL_URL, DRACO_PATH)
useGLTF.preload(LOD_URL, DRACO_PATH)
