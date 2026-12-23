import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getState, useStore } from '../store.js'
import { sim } from '../sim/simulation.js'
import { mood, skyMaterial, updateMood } from './atmosphere.js'
import { environments, garageAmount, showInMirror, updateNightLights } from './shared.js'
import { QUALITY } from './quality.js'

const WHITE = new THREE.Color('#f4f7ff')

function garageEnvironmentScene() {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0d1015')
  const panel = (color, power, w, h, position, target = [0, 0, 0]) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
    mesh.position.set(...position)
    mesh.lookAt(...target)
    scene.add(mesh)
  }
  panel('#ffffff', 11, 1.1, 14, [-2.6, 5, 0])
  panel('#ffffff', 11, 1.1, 14, [2.6, 5, 0])
  panel('#dfe9ff', 2.2, 12, 3.2, [0, 2.4, 11]) // daylight through the door
  panel('#aeb6c2', 0.55, 18, 4, [-7, 2, 0])
  panel('#aeb6c2', 0.55, 18, 4, [7, 2, 0])
  panel('#e10600', 0.9, 8, 0.5, [0, 3.4, -11])
  panel('#3a3f47', 0.5, 20, 20, [0, -1, 0], [0, 5, 0])
  return scene
}

export default function Atmosphere() {
  const { gl, scene } = useThree()
  const level = useStore((s) => s.level)
  const light = useRef()
  const target = useRef()
  const sky = useRef()
  const bake = useRef(null)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = garageEnvironmentScene()
    const garage = pmrem.fromScene(room, 0.03, 0.1, 100)
    environments.garage = garage.texture

    const outside = new THREE.Scene()
    outside.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial))
    const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false }))
    ground.position.y = -1.5
    ground.renderOrder = 1
    outside.add(ground)
    let current = null
    bake.current = () => {
      ground.material.color.copy(mood.ground).multiplyScalar(0.25 + 0.75 * mood.sunPower * 0.3)
      const sun = skyMaterial.uniforms.uSunVisible.value
      skyMaterial.uniforms.uSunVisible.value = 0 // the directional light already adds the sun's highlight
      const next = pmrem.fromScene(outside, 0, 0.1, 100)
      skyMaterial.uniforms.uSunVisible.value = sun
      current?.dispose()
      current = next
      environments.outdoor = next.texture
      scene.environment = next.texture
    }
    updateMood(getState().time, getState().weather, 0, true)
    bake.current()
    return () => {
      scene.environment = null
      current?.dispose()
      garage.dispose()
      pmrem.dispose()
      bake.current = null
    }
  }, [gl, scene])

  const tick = useRef({ moving: false, frame: 0 })
  useFrame(({ camera, scene: world }, dt) => {
    const { time, weather } = getState()
    const left = updateMood(time, weather, Math.min(dt, 0.1))
    const t = tick.current
    t.frame++
    if (left > 0.004) {
      t.moving = true
      if (t.frame % 14 === 0) bake.current?.()
    } else if (t.moving) {
      t.moving = false
      bake.current?.()
    }
    world.environmentIntensity = mood.ambient
    updateNightLights(mood.night)
    world.fog.color.copy(mood.fog)
    world.fog.density = mood.fogDensity
    sky.current.position.copy(camera.position)

    // One shadow-casting light does both jobs: the sun outside and the ceiling panels inside.
    const inside = garageAmount()
    const car = sim.player
    const reach = THREE.MathUtils.lerp(QUALITY[getState().level].shadow > 1024 ? 52 : 36, 10, inside)
    const l = light.current
    const { shadow } = l
    l.target = target.current
    if (Math.abs(shadow.camera.right - reach) > 0.05) {
      shadow.camera.left = shadow.camera.bottom = -reach
      shadow.camera.right = shadow.camera.top = reach
      shadow.camera.updateProjectionMatrix()
    }
    // centre the shadowed area a little ahead of the car, in whole shadow pixels so edges hold still
    const ahead = (1 - inside) * reach * 0.42
    const texel = (reach * 2) / shadow.mapSize.width
    const cx = car.x + Math.sin(car.heading) * ahead
    const cz = car.z + Math.cos(car.heading) * ahead
    const snap = (v) => Math.round(v / (texel * 8)) * texel * 8
    target.current.position.set(snap(cx), 0, snap(cz))
    const dir = mood.sunDir
    const far = THREE.MathUtils.lerp(150, 12, inside)
    l.position.set(
      target.current.position.x + THREE.MathUtils.lerp(dir.x, 0.12, inside) * far,
      THREE.MathUtils.lerp(dir.y, 1, inside) * far,
      target.current.position.z + THREE.MathUtils.lerp(dir.z, 0.16, inside) * far,
    )
    l.color.copy(mood.sun).lerp(WHITE, inside)
    l.intensity = THREE.MathUtils.lerp(mood.sunPower, 1.5, inside)
    target.current.updateMatrixWorld()
  })

  return (
    <>
      <fogExp2 attach="fog" args={['#b4cbdd', 0.001]} />
      <mesh ref={sky} material={skyMaterial} renderOrder={10} frustumCulled={false} onUpdate={showInMirror}>
        <sphereGeometry args={[10, 48, 24]} />
      </mesh>
      <directionalLight
        key={QUALITY[level].shadow}
        ref={light}
        castShadow
        onUpdate={showInMirror}
        shadow-mapSize={[QUALITY[level].shadow, QUALITY[level].shadow]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
        shadow-camera-near={1}
        shadow-camera-far={320}
      />
      <object3D ref={target} />
    </>
  )
}
