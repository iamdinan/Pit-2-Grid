import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { calm, getState, useStore } from '../store.js'
import { sim } from '../sim/simulation.js'
import { view } from '../sim/input.js'
import { circuitLength, pointAt, gapS, PLAYER_GARAGE_X } from '../sim/track.js'
import { playerBody } from './shared.js'
import { HOTSPOTS } from './hotspots.js'
import { heightAt } from './terrain.js'

const { damp, clamp, lerp, smoothstep } = THREE.MathUtils

// Fixed trackside cameras, spaced around the lap on alternating sides, at three heights.
const TV = Array.from({ length: 15 }, (_, i) => {
  const s = (i + 0.35) * (circuitLength / 15)
  const inner = pointAt(s, -17.6, {})
  const p = i % 2 || Math.abs(inner.z) < 22 ? pointAt(s, 17.6, {}) : inner
  return { s, x: p.x, z: p.z, y: [6.5, 1.4, 3.2][i % 3] }
})

const GARAGE_VIEW = { camera: [3.6, 1.55, 5.2], at: [0, 0.55, 0] }
const position = new THREE.Vector3()
const target = new THREE.Vector3()
const moved = new THREE.Vector3()
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** A point given relative to the car (x: left, y: up, z: forward) in world space. */
function fromCar(car, [x, y, z], out) {
  const sin = Math.sin(car.heading)
  const cos = Math.cos(car.heading)
  return out.set(car.x + cos * x + sin * z, y, car.z - sin * x + cos * z)
}

function orbit(camera, controls, r, dt, car, state, jumped) {
  const entering = r.mode !== 'orbit' || jumped || r.session !== state.session
  if (entering && !state.photo) {
    fromCar(car, state.session === 'garage' ? GARAGE_VIEW.camera : [4.4, 1.9, -7], camera.position)
    controls.target.set(car.x, 0.55, car.z)
  } else {
    // travel with the car, keeping whatever angle the user has chosen
    moved.set(car.x - r.last.x, 0, car.z - r.last.z)
    if (entering) controls.target.set(car.x, 0.55, car.z)
    else {
      camera.position.add(moved)
      controls.target.add(moved)
    }
  }
  if (state.focus !== r.focus) {
    r.focus = state.focus
    r.focusing = 1.6
  }
  if (r.focusing > 0) {
    r.focusing -= dt
    const spot = HOTSPOTS.find((h) => h.id === r.focus) ?? GARAGE_VIEW
    const k = 1 - Math.exp(-dt * 4.2)
    camera.position.lerp(fromCar(car, spot.camera, position), k)
    controls.target.lerp(fromCar(car, spot.at, target), k)
  }
  controls.update()
  const floor = state.session === 'garage' ? 0.25 : heightAt(camera.position.x, camera.position.z) + 0.35
  camera.position.y = Math.max(camera.position.y, floor)
  return { fov: 42, near: 0.1 }
}

function chase(camera, r, k, car, jx, jy, back) {
  // swing behind the direction of travel, so slides show the car from the side
  const travel = car.speed > 5 && !car.reversing ? Math.atan2(car.vx, car.vz) : car.heading
  r.heading += angleTo(r.heading, car.heading + angleTo(car.heading, travel) * 0.55) * k(6.5)
  const distance = 5.4 + smoothstep(car.speed, 0, 90) * 0.9
  const sin = Math.sin(r.heading) * back
  const cos = Math.cos(r.heading) * back
  camera.position.set(car.x - sin * distance + jx, 1.75 + jy, car.z - cos * distance)
  camera.lookAt(target.set(car.x + sin * 5, 0.75, car.z + cos * 5))
  return { fov: 52 + smoothstep(car.speed, 10, 92) * 17, near: 0.3 }
}

/** Fixed to the body, in the model's own units, so it dives and rolls with the car. */
function onboard(camera, car, jx, jy, back, cockpit) {
  position.set(0, cockpit ? 1.36 : 1.98, cockpit ? 0.12 : -0.95).applyMatrix4(playerBody)
  target.set(back < 0 ? 0 : -car.steerAngle * 5, cockpit ? 1.05 : 1.1, 13 * back).applyMatrix4(playerBody)
  camera.position.set(position.x + jx * 0.4, position.y + jy * 0.4, position.z)
  camera.lookAt(target)
  camera.rotateZ(clamp(car.lateralAccel * 0.0009, -0.04, 0.04))
  return { fov: (cockpit ? 66 : 60) + smoothstep(car.speed, 10, 92) * 12, near: 0.08 }
}

function trackside(camera, r, dt, car, entering) {
  const s = car.where.s + 18
  let best = r.tv
  TV.forEach((spot, i) => {
    if (Math.abs(gapS(spot.s, s)) < Math.abs(gapS(TV[best].s, s))) best = i
  })
  const cut = entering || (best !== r.tv && Math.abs(gapS(TV[r.tv].s, car.where.s)) > 38)
  if (cut) r.tv = best
  const spot = TV[r.tv]
  target.set(car.x, 0.6, car.z)
  r.look.lerp(target, cut ? 1 : 1 - Math.exp(-dt * 9))
  camera.position.set(spot.x, spot.y, spot.z)
  camera.lookAt(r.look)
  const fov = clamp((2 * Math.atan(5.2 / camera.position.distanceTo(target)) * 180) / Math.PI, 7, 52)
  return { fov, near: 0.3, cut }
}

function helicopter(camera, r, dt, k, car) {
  r.spin += dt * 0.06
  position.set(car.x + Math.sin(r.spin) * 34, 27, car.z + Math.cos(r.spin) * 34)
  camera.position.lerp(position, k(2.4))
  r.look.lerp(target.set(car.x + car.vx * 0.25, 0, car.z + car.vz * 0.25), k(5))
  camera.lookAt(r.look)
  return { fov: 34, near: 1 }
}

export default function CameraRig() {
  const controls = useRef()
  const session = useStore((s) => s.session)
  const photo = useStore((s) => s.photo)
  const autoOrbit = useStore((s) => s.autoOrbit)
  const focus = useStore((s) => s.focus)
  const free = useStore((s) => s.camera === 'orbit' || s.photo)
  const rig = useRef(null)

  useFrame(({ camera, clock, size }, rawDt) => {
    if (!controls.current) return
    const car = sim.player
    rig.current ??= {
      last: new THREE.Vector3(car.x, 0, car.z), look: new THREE.Vector3(), heading: 0, tv: 0, spin: 0, shake: 0,
      focus: null, focusing: 0, mode: null, session: null,
    }
    const r = rig.current
    const dt = Math.min(rawDt, 0.05)
    const state = getState()
    const active = state.photo ? 'orbit' : state.camera
    const jumped = Math.hypot(r.last.x - car.x, r.last.z - car.z) > 10
    let shot
    if (active === 'orbit') shot = orbit(camera, controls.current, r, dt, car, state, jumped)
    else {
      controls.current.target.set(car.x, 0.55, car.z) // so switching to orbit or photo mode starts from here
      const entering = r.mode !== active || jumped
      const k = (rate) => (entering ? 1 : 1 - Math.exp(-dt * rate))
      const back = view.lookBack ? -1 : 1
      const time = clock.elapsedTime
      r.shake = Math.max(r.shake * Math.exp(-dt * 5), car.impact)
      const rattle = (r.shake * 0.1 + car.bump * 0.02 + smoothstep(car.speed, 40, 90) * 0.004) * (calm ? 0 : active === 'cockpit' ? 0.5 : 1)
      const jx = Math.sin(time * 61) * rattle
      const jy = Math.sin(time * 83 + 2) * rattle
      if (active === 'chase') shot = chase(camera, r, k, car, jx, jy, back)
      else if (active === 'tv') shot = trackside(camera, r, dt, car, entering)
      else if (active === 'heli') shot = helicopter(camera, r, dt, k, car)
      else shot = onboard(camera, car, jx, jy, back, active === 'cockpit')
    }

    r.last.set(car.x, 0, car.z)
    const changed = r.mode !== active
    r.mode = active
    r.session = state.session
    // a tall window would crop the sides of the car, so widen the lens to keep it in frame
    const narrow = camera.aspect < 1 ? lerp(1, 1 / camera.aspect, 0.55) : 1
    const fov = Math.min(shot.fov * narrow, 88)
    camera.fov = changed || shot.cut ? fov : damp(camera.fov, fov, 5, dt)
    camera.near = shot.near
    // on phones the start menu covers the lower half of the garage, so slide the picture up from under it
    const lift = state.session === 'garage' && !state.photo && size.width <= 720 && size.height > 560 ? 68 : 0
    if (lift) camera.setViewOffset(size.width, size.height, 0, lift, size.width, size.height)
    else if (camera.view?.enabled) camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }, -1)

  const indoors = session === 'garage'
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={free}
      enablePan={photo}
      enableDamping
      dampingFactor={0.08}
      target={[PLAYER_GARAGE_X, 0.55, -46]}
      minDistance={photo ? 1.2 : focus ? 1 : 3}
      maxDistance={indoors ? 9.5 : photo ? 60 : 26}
      maxPolarAngle={Math.PI / 2 - 0.01}
      autoRotate={autoOrbit && free && !photo && !focus}
      autoRotateSpeed={indoors ? 0.55 : 0.8}
    />
  )
}
