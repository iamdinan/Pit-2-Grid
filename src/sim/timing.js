import { circuitLength, LAP_N, LAP_DS, gapS, wrapIndex } from './track.js'

const BEST_KEY = 'pit-to-grid:best-lap'
const SECTORS = [circuitLength / 3, (circuitLength * 2) / 3]

const round = (x, places) => +x.toFixed(places)

/** Formats seconds as 1:02.345 (or 45.678 under a minute). */
export function formatTime(t) {
  if (t == null || !Number.isFinite(t)) return '–'
  const ms = Math.round(t * 1000)
  const minutes = Math.floor(ms / 60000)
  const seconds = ((ms % 60000) / 1000).toFixed(3)
  return minutes ? `${minutes}:${seconds.padStart(6, '0')}` : seconds
}
export const formatGap = (t) => `${t < 0 ? '−' : '+'}${Math.abs(t).toFixed(t > -10 && t < 10 ? 3 : 1)}`

/** Times laps and sectors, and remembers the best lap's path so it can be replayed as a ghost. */
export class LapTimer {
  constructor() {
    this.best = loadBest()
    this.reset()
  }

  reset() {
    this.time = 0
    this.last = null
    this.lastS = null
    this.timing = false
    this.valid = true
    this.own = true
    this.sector = 0
    this.sectors = []
    this.delta = null
    this.trace = null
  }

  /** Advance the clock. Returns { lap, valid, best } when a lap is completed. */
  update(h, car, byAutopilot = false) {
    const s = car.where.s
    let finished = null
    if (car.pitLimiter) {
      this.timing = false // the clock starts at the line on the circuit, not in the pit lane
      this.lastS = null
      return null
    }
    if (this.lastS !== null) {
      const moved = gapS(s, this.lastS)
      const crossed = moved > 0 && s < this.lastS
      if (this.timing) this.time += h
      if (crossed) {
        const over = Math.min(s / Math.max(car.speed, 1), h) // time since the line, for thousandths
        if (this.timing && this.sectors.length === 2) finished = this.complete(this.time - over)
        this.start(over)
      } else if (moved < -20) this.timing = false
    }
    this.lastS = s
    if (this.timing) {
      if (car.offTrack) this.valid = false
      if (byAutopilot) this.own = false
      if (this.sector < 2 && s > SECTORS[this.sector] && s < SECTORS[this.sector] + 100) {
        this.sectors.push(this.time)
        this.sector++
      }
      this.record(car)
    }
    return finished
  }

  start(time) {
    this.time = time
    this.timing = true
    this.valid = true
    this.own = true // driven by the user from start to finish
    this.sector = 0
    this.sectors = []
    this.delta = null
    this.trace = { t: new Float32Array(LAP_N).fill(-1), x: new Float32Array(LAP_N), z: new Float32Array(LAP_N), a: new Float32Array(LAP_N) }
    this.cursor = 0
  }

  record(car) {
    // one entry per lap sample, so laps can be compared at the same place on track
    const i = Math.min(LAP_N - 1, Math.floor(car.where.s / LAP_DS))
    for (; this.cursor <= i; this.cursor++) {
      this.trace.t[this.cursor] = this.time
      this.trace.x[this.cursor] = car.x
      this.trace.z[this.cursor] = car.z
      this.trace.a[this.cursor] = car.heading
    }
    if (this.best) this.delta = this.time - this.best.t[i]
  }

  complete(time) {
    const { valid, own } = this
    const isBest = valid && own && (!this.best || time < this.best.time)
    const result = { time, valid, own, best: isBest, sectors: [this.sectors[0], this.sectors[1] - this.sectors[0], time - this.sectors[1]] }
    this.last = result
    if (isBest) {
      this.best = { time, sectors: result.sectors, ...this.trace }
      saveBest(this.best)
    }
    return result
  }

  /** Where the best lap was at this moment of the current lap. */
  ghostAt(time, out) {
    const { best } = this
    if (!best || !this.timing || time > best.time) return null
    let lo = 0
    let hi = LAP_N - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (best.t[mid] < time) lo = mid + 1
      else hi = mid
    }
    const a = Math.max(0, lo - 1)
    const span = best.t[lo] - best.t[a]
    const w = span > 0 ? Math.min(1, Math.max(0, (time - best.t[a]) / span)) : 0
    let turn = best.a[lo] - best.a[a]
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
    out.x = best.x[a] + (best.x[lo] - best.x[a]) * w
    out.z = best.z[a] + (best.z[lo] - best.z[a]) * w
    out.heading = best.a[a] + turn * w
    out.i = wrapIndex(a)
    return out
  }

  clearBest() {
    this.best = null
    this.delta = null
    try {
      localStorage.removeItem(BEST_KEY)
    } catch {
      // nothing stored
    }
  }
}

function saveBest(best) {
  try {
    const pack = (array, places) => Array.from(array, (x) => round(x, places))
    localStorage.setItem(
      BEST_KEY,
      JSON.stringify({ n: LAP_N, time: best.time, sectors: best.sectors, t: pack(best.t, 3), x: pack(best.x, 2), z: pack(best.z, 2), a: pack(best.a, 3) }),
    )
  } catch {
    // storage full or blocked: the ghost still works until the page is closed
  }
}

function loadBest() {
  try {
    const saved = JSON.parse(localStorage.getItem(BEST_KEY))
    if (!saved || saved.n !== LAP_N) return null // the circuit has changed since
    return { ...saved, t: Float32Array.from(saved.t), x: Float32Array.from(saved.x), z: Float32Array.from(saved.z), a: Float32Array.from(saved.a) }
  } catch {
    return null
  }
}
