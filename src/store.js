import { useSyncExternalStore } from 'react'
import { readChallenge } from './sim/challenge.js'

// Small global store. Things that change every frame (speed, positions) live in sim/simulation.js
// instead, so moving the car never re-renders React.

const STORAGE_KEY = 'pit-to-grid:settings'
const SAVED = [
  'skin', 'custom', 'time', 'weather', 'quality', 'sound', 'volume', 'help', 'gearbox', 'guide',
  'ghost', 'difficulty', 'laps', 'pace', 'plan', 'camera',
]

const defaults = {
  // where the user is
  session: 'garage', // garage | track | race
  plan: 'ride', // what the main button starts: ride (autopilot) | drive (you) | race
  driver: 'auto', // auto | you
  running: false, // autopilot told to go
  status: 'In the garage',
  ready: false,

  // race
  race: null, // { phase: grid | lights | green | finished, lights: 0..5, results }
  lapNotice: null, // { id, text, tone }
  challenge: null, // a lap time to beat, in thousandths of a second

  // view
  camera: 'orbit',
  autoOrbit: true,
  focus: null, // garage hotspot id
  panel: null, // look | settings | help
  hud: true,
  touch: false, // show on-screen driving controls
  photo: false,
  fade: false,
  installer: null, // the browser's offer to install the game, while there is one

  // settings
  skin: 'classic',
  custom: { primary: '#5b1fd1', secondary: '#f4f1ea' },
  time: 'day',
  weather: 'dry',
  quality: 'auto',
  level: 'medium', // the quality actually in use
  sound: true,
  volume: 0.7,
  help: 'full', // full: steers and brakes with you | some: traction control and ABS | off
  gearbox: 'auto',
  guide: true,
  ghost: true,
  difficulty: 'medium',
  laps: 3,
  pace: 2,
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
    return Object.fromEntries(Object.entries(saved).filter(([key]) => SAVED.includes(key)))
  } catch {
    return {} // private browsing, or no storage at all
  }
}

/** The system setting that asks for less movement: no idle spin, camera shake or speed blur. */
export const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const challenge = readChallenge(globalThis.location?.search)
let state = { ...defaults, autoOrbit: !calm, ...load(), ...(challenge && { challenge, plan: 'drive' }) }
const listeners = new Set()

export const getState = () => state

export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch
  if (!next || Object.keys(next).every((key) => Object.is(state[key], next[key]))) return
  const save = SAVED.some((key) => key in next)
  state = { ...state, ...next }
  if (save)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(SAVED.map((key) => [key, state[key]]))))
    } catch {
      // settings just will not persist
    }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** useStore((s) => s.camera): re-renders only when the selected value changes. */
export const useStore = (selector) => useSyncExternalStore(subscribe, () => selector(state))
