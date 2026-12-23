import { advance } from '@react-three/fiber'
import { adaptive } from './quality.js'
import { getState, setState } from '../store.js'
import { controls, recover, setDriver, sim, standings, startRace, startTrack, stepSim, toGarage } from '../sim/simulation.js'

/**
 * Development only: window.f1 drives the app from the browser console.
 *   f1.skip(20)    run 20 simulated seconds at once
 *   f1.bench()     typical milliseconds to draw a frame, GPU included
 */
export function installDevtools(get) {
  const frames = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) advance(performance.now() + i * dt * 1000, true, get())
  }
  globalThis.f1 = {
    adaptive,
    sim, controls, getState, setState, startTrack, startRace, toGarage, recover, setDriver, standings, get, frames,
    skip(seconds) {
      for (let t = 0; t < seconds; t += 1 / 60) stepSim(1 / 60)
      frames(3)
      return { s: Math.round(sim.player.where.s), kmh: Math.round(sim.player.speed * 3.6), status: getState().status }
    },
    bench(n = 40) {
      const { gl } = get()
      const context = gl.getContext()
      const pixel = new Uint8Array(4)
      const sync = () => {
        gl.setRenderTarget(null)
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel) // waits for the GPU
      }
      frames(3)
      sync()
      const times = []
      for (let i = 0; i < n; i++) {
        const start = performance.now()
        frames(1)
        sync()
        times.push(performance.now() - start)
      }
      return +times.sort((a, b) => a - b)[n >> 1].toFixed(2)
    },
  }
}
