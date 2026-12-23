import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getState } from '../store.js'
import { onSimEvent, sim } from '../sim/simulation.js'
import { sound } from '../audio/sound.js'
import { mood } from './atmosphere.js'

const right = new THREE.Vector3()

/** Places the listener at the camera and tells the sound engine what the cars are doing. */
export default function SoundStage() {
  const ear = useRef({ x: 0, y: 0, z: 0, vx: 0, vz: 0, rightX: 1, rightZ: 0 })

  useEffect(() => {
    const wake = () => getState().sound && sound.start()
    const visibility = () => sound.pause(document.hidden)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    document.addEventListener('visibilitychange', visibility)
    let lastBump = 0
    const stop = onSimEvent((type, value) => {
      if (type === 'light' && value > 0) sound.beep(440, 0.22)
      if (type === 'green') sound.beep(880, 0.6, 0.2)
      if (type === 'lap' && value.best) [660, 880, 1320].forEach((f, i) => setTimeout(() => sound.beep(f, 0.22, 0.09, 'triangle'), i * 95))
      if ((type === 'impact' || type === 'contact') && sim.time - lastBump > 0.12) {
        lastBump = sim.time
        sound.thump(value)
      }
      if (type === 'finish') [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => sound.beep(f, 0.4, 0.1, 'triangle'), i * 130))
    })
    return () => {
      stop()
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  useFrame(({ camera }, dt) => {
    if (!sound.ready) return
    const state = getState()
    const e = ear.current
    const { x, y, z } = camera.position
    const jump = Math.hypot(x - e.x, z - e.z) > 14
    e.vx = jump || dt <= 0 ? 0 : (x - e.x) / dt
    e.vz = jump || dt <= 0 ? 0 : (z - e.z) / dt
    e.x = x
    e.y = y
    e.z = z
    right.set(1, 0, 0).transformDirection(camera.matrixWorld)
    e.rightX = right.x
    e.rightZ = right.z

    sound.volume(state.sound && sim.timeScale > 0 && !state.fade ? state.volume : 0)
    sound.update({
      car: sim.player,
      rivals: sim.rivals.map((r) => r.car),
      ear: e,
      running: state.session !== 'garage',
      wet: mood.wet * (state.session === 'garage' ? 0.4 : 1),
      riding: state.camera === 'chase' || state.camera === 'onboard' || state.camera === 'cockpit' || state.camera === 'orbit',
      crowd: Math.max(0, 1 - Math.hypot(Math.max(Math.abs(x + 40) - 180, 0), z - 28) / 60),
    })
  })
  return null
}
