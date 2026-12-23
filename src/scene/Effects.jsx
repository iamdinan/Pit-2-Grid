import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { calm, getState, setState } from '../store.js'
import { sim } from '../sim/simulation.js'
import { mood, worldUniforms } from './atmosphere.js'
import { MIRROR_LAYER, photo } from './shared.js'
import { Pipeline } from './pipeline.js'
import { QUALITY, adaptive, guessLevel } from './quality.js'

const mirrorCamera = new THREE.PerspectiveCamera()
mirrorCamera.layers.set(MIRROR_LAYER)
const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
const look = new THREE.Vector3()

/** Render the mirrored scene as seen from below the ground plane y = 0. */
function renderMirror(gl, scene, camera, target) {
  mirrorCamera.position.setFromMatrixPosition(camera.matrixWorld)
  look.set(0, 0, -1).transformDirection(camera.matrixWorld).add(mirrorCamera.position)
  mirrorCamera.up.set(0, 1, 0).transformDirection(camera.matrixWorld)
  mirrorCamera.position.y *= -1
  look.y *= -1
  mirrorCamera.up.y *= -1
  mirrorCamera.lookAt(look)
  mirrorCamera.updateMatrixWorld()
  mirrorCamera.projectionMatrix.copy(camera.projectionMatrix)
  mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
  worldUniforms.uReflectMatrix.value.copy(bias).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse)
  gl.shadowMap.autoUpdate = false
  gl.setRenderTarget(target)
  gl.render(scene, mirrorCamera)
  gl.shadowMap.autoUpdate = true
}

const lower = (level) => (level === 'high' ? 'medium' : 'low')

export default function Effects() {
  const { gl, setDpr } = useThree()
  const pipeline = useRef(null)
  const mirror = useRef(null)
  const perf = useRef({ frames: 0, time: 0, slow: 0, fast: 0, best: 'medium', drops: 0 })

  useEffect(() => {
    const p = new Pipeline(gl)
    pipeline.current = p
    perf.current.best = guessLevel(gl)
    if (getState().quality === 'auto') setState({ level: perf.current.best })
    else setState({ level: getState().quality })
    return () => {
      p.dispose()
      mirror.current?.dispose()
      mirror.current = null
    }
  }, [gl])

  useFrame(({ scene, camera, clock }, dt) => {
    const p = pipeline.current
    if (!p) return
    const state = getState()
    if (state.quality !== 'auto' && state.level !== state.quality) setState({ level: state.quality })
    // nothing moves in photo mode, so the picture matters more than the frame rate
    const level = state.photo && state.level === 'low' ? 'medium' : state.level
    const quality = QUALITY[level]
    const dpr = Math.min(window.devicePixelRatio * (level === 'low' ? 0.8 : 1), quality.dpr)
    if (Math.abs(gl.getPixelRatio() - dpr) > 0.01) setDpr(dpr)

    // ---- reflections: only where there is something shiny to reflect in
    const indoors = state.session === 'garage' || sim.player.z < -30
    const on = quality.reflect > 0 && (indoors || mood.wet > 0.05)
    if (on) {
      const w = quality.reflect
      const h = Math.max(2, Math.round(w / camera.aspect))
      if (!mirror.current || mirror.current.width !== w || mirror.current.height !== h) {
        mirror.current?.dispose()
        mirror.current = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
        })
      }
      worldUniforms.uReflect.value = null // never sample the target while drawing into it
      worldUniforms.uReflectOn.value = 0
      camera.updateMatrixWorld()
      renderMirror(gl, scene, camera, mirror.current)
      worldUniforms.uReflect.value = mirror.current.texture
    }
    worldUniforms.uReflectOn.value = on ? 1 : 0

    // ---- main image
    const speed = sim.player.speed
    const riding = !state.photo && (state.camera === 'chase' || state.camera === 'onboard' || state.camera === 'cockpit')
    p.render(scene, camera, {
      bloom: 0.1 + mood.night * 0.05,
      blur: riding && !calm ? THREE.MathUtils.smoothstep(speed, 30, 92) * 0.11 : 0,
      drops: mood.wet * (riding ? 0.7 + Math.min(speed / 90, 0.3) : 0) * (indoors ? 0 : 1),
      shock: riding ? sim.player.impact : 0,
      exposure: mood.exposure,
      time: clock.elapsedTime,
    }, quality, state.photo ? 1 : adaptive.scale)

    if (photo.request) {
      const done = photo.request
      photo.request = null
      gl.domElement.toBlob(done, 'image/png')
    }

    // ---- keep it smooth: trade resolution for frame rate, then drop a quality level
    if (!adaptive.enabled || state.photo) return
    const m = perf.current
    // browsers slow down pages in the background; that says nothing about this machine
    if (dt < 0.25 && document.hasFocus()) {
      m.frames++
      m.time += dt
    }
    if (m.time > 1.2) {
      const fps = m.frames / m.time
      m.frames = m.time = 0
      m.slow = fps < 44 ? m.slow + 1 : 0
      m.fast = fps > 57 ? m.fast + 1 : 0
      if (m.slow >= 2) {
        m.slow = 0
        if (adaptive.scale > 0.65) adaptive.scale = Math.max(0.64, adaptive.scale - 0.12)
        else if (state.quality === 'auto' && state.level !== 'low') {
          adaptive.scale = 0.88
          m.drops++
          setState({ level: lower(state.level) })
        }
      } else if (m.fast >= 6) {
        m.fast = 0
        if (adaptive.scale < 1) adaptive.scale = Math.min(1, adaptive.scale + 0.12)
        else if (state.quality === 'auto' && state.level !== m.best && m.drops < 2) {
          // it may only have been a busy moment, so try the better level again, once
          adaptive.scale = 0.76
          setState({ level: state.level === 'low' && m.best === 'high' ? 'medium' : m.best })
        }
      }
    }
  }, 1)

  return null
}
