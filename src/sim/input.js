import { getState, setState } from '../store.js'
import { controls, isPaused, recover, setDriver, sim, startRace, startTrack, toGarage } from './simulation.js'

// Turns keyboard, gamepad and on-screen buttons into smooth pedal and steering values.

const KEYS = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
}
const held = { throttle: false, brake: false, left: false, right: false, back: false }

/** On-screen controls. `steer` is -1..1, pedals are 0 or 1. */
export const touch = { throttle: 0, brake: 0, steer: 0 }

export const CAMERAS = [
  { id: 'orbit', name: 'Orbit' },
  { id: 'chase', name: 'Chase' },
  { id: 'onboard', name: 'Onboard' },
  { id: 'cockpit', name: 'Cockpit' },
  { id: 'tv', name: 'Trackside' },
  { id: 'heli', name: 'Helicopter' },
]

export function nextCamera(step = 1) {
  const { camera, session } = getState()
  if (session === 'garage') return
  const i = CAMERAS.findIndex((c) => c.id === camera)
  setState({ camera: CAMERAS[(i + step + CAMERAS.length) % CAMERAS.length].id })
}

/** The main button and the space bar: start the chosen plan, or stop and resume the autopilot. */
export function primaryAction() {
  const { session, plan, driver, running, race, ready } = getState()
  if (!ready) return
  document.activeElement?.blur() // so the driving keys are not taken by whatever was clicked last
  if (session === 'garage') {
    if (plan === 'race') withFade(startRace)
    else if (plan === 'drive') withFade(() => startTrack('you'))
    else startTrack('auto')
  } else if (race?.phase === 'finished') withFade(startRace)
  else if (driver === 'auto') setState({ running: !running })
}

const isTyping = (target) => target instanceof HTMLInputElement && ['text', 'color', 'range'].includes(target.type)

// Someone tabbing through the page needs space and arrows for the controls themselves. After a mouse
// click they belong to the car. (:focus-visible cannot tell these apart once any key is pressed.)
let tabbing = false
const onPointerDown = () => (tabbing = false)
const usingControls = (target) => tabbing && target instanceof Element && target.matches('button, a, input')

function onKeyDown(event) {
  if (event.code === 'Tab') tabbing = true
  if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
  const state = getState()
  const action = KEYS[event.code]
  if ((event.code === 'Space' || event.code.startsWith('Arrow')) && usingControls(event.target)) return
  if (action) {
    // arrow keys move between options when a radio button has focus; leave those alone in the garage
    if (state.session === 'garage') return
    held[action] = true
    event.preventDefault()
    return
  }
  if (event.repeat) return
  switch (event.code) {
    case 'Space':
      event.preventDefault()
      if (state.session !== 'garage' && state.driver === 'you') held.brake = true
      else primaryAction()
      break
    case 'KeyC': nextCamera(event.shiftKey ? -1 : 1); break
    case 'KeyV': held.back = true; break
    case 'KeyT': setDriver(state.driver === 'you' ? 'auto' : 'you'); break
    case 'KeyR': if (!isPaused(state)) recover(); break
    case 'KeyG': toGarageWithFade(); break
    case 'KeyE': case 'ShiftRight': sim.player.shift(1); break
    case 'KeyQ': case 'ControlRight': sim.player.shift(-1); break
    case 'KeyH': setState({ hud: !state.hud }); break
    case 'KeyP': togglePhoto(); break
    case 'KeyF': toggleFullscreen(); break
    case 'KeyM': setState({ sound: !state.sound }); break
    case 'KeyL': cycleTime(); break
    case 'KeyK': setState({ weather: state.weather === 'rain' ? 'dry' : 'rain' }); break
    case 'Slash': setState({ panel: state.panel === 'help' ? null : 'help' }); break
    case 'Escape':
      if (state.photo) setState({ photo: false })
      else if (!state.hud) setState({ hud: true })
      else setState({ panel: null, focus: null })
      break
    case 'Digit1': case 'Digit2': case 'Digit3': setState({ pace: Number(event.code.slice(-1)) - 1 }); break
    default:
  }
}

function onKeyUp(event) {
  const action = KEYS[event.code]
  if (action) held[action] = false
  if (event.code === 'KeyV') held.back = false
  if (event.code === 'Space') {
    held.brake = false
    // a focused button would otherwise also click when space is released
    if (event.target instanceof Element && event.target.matches('button, input') && !usingControls(event.target)) event.preventDefault()
  }
}

const release = () => Object.keys(held).forEach((key) => (held[key] = false))

const TIMES = ['day', 'sunset', 'night']
export const cycleTime = () => setState((s) => ({ time: TIMES[(TIMES.indexOf(s.time) + 1) % TIMES.length] }))

/** Dip to black while the car is moved somewhere else. */
function withFade(change) {
  if (getState().fade) return
  setState({ fade: true })
  setTimeout(() => {
    change()
    setState({ fade: false })
  }, 380)
}

export function toGarageWithFade() {
  if (getState().session !== 'garage') withFade(toGarage)
}

export const togglePhoto = () => setState((s) => ({ photo: !s.photo, panel: null, focus: null }))

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => {}) // some browsers say no; nothing to do about it
}

export function listenForInput() {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', release)
  window.addEventListener('pointerdown', onPointerDown, true)
  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', release)
    window.removeEventListener('pointerdown', onPointerDown, true)
    release()
  }
}

// ---------- gamepad

const padWas = {}
const pressed = (pad, index) => {
  const now = Boolean(pad.buttons[index]?.pressed)
  const fresh = now && !padWas[index]
  padWas[index] = now
  return fresh
}

function readPad() {
  const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
  if (!pad) return null
  if (pressed(pad, 3)) nextCamera()
  if (pressed(pad, 5)) sim.player.shift(1)
  if (pressed(pad, 4)) sim.player.shift(-1)
  if (pressed(pad, 8)) recover()
  if (pressed(pad, 9)) primaryAction()
  const x = pad.axes[0]
  const steer = Math.abs(x) < 0.08 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.08) / 0.92) ** 1.5
  return { steer, throttle: pad.buttons[7]?.value ?? 0, brake: pad.buttons[6]?.value ?? 0, back: pad.buttons[1]?.pressed }
}

export const view = { lookBack: false }
const approach = (value, target, rate) => value + Math.min(rate, Math.max(-rate, target - value))

/** Call once per frame, before the simulation steps. */
export function pollInput(dt) {
  const pad = readPad()
  view.lookBack = held.back || Boolean(pad?.back)
  const analogue = pad && (Math.abs(pad.steer) > 0 || pad.throttle > 0.02 || pad.brake > 0.02)
  if (analogue) {
    controls.steer = approach(controls.steer, pad.steer, dt * 9)
    controls.throttle = pad.throttle
    controls.brake = pad.brake
    return
  }
  const steer = touch.steer || Number(held.right) - Number(held.left)
  const throttle = Math.max(Number(held.throttle), touch.throttle)
  const brake = Math.max(Number(held.brake), touch.brake)
  // keys are all or nothing, so ease them in; centring and reversing are quicker than turning in
  const returning = steer === 0 || Math.sign(steer) !== Math.sign(controls.steer)
  const speed = Math.min(1, sim.player.speed / 80)
  controls.steer = approach(controls.steer, steer, dt * (returning ? 7 : 4.2 - speed * 1.4))
  controls.throttle = approach(controls.throttle, throttle, dt * (throttle ? 5 : 10))
  controls.brake = approach(controls.brake, brake, dt * (brake ? 6 : 12))
}
