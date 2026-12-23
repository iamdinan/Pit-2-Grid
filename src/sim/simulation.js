import { getState, setState } from '../store.js'
import { Vehicle, collideCars } from './vehicle.js'
import { Driver } from './driver.js'
import { LapTimer, formatTime, formatGap } from './timing.js'
import { beats } from './challenge.js'
import { CAR_START, circuitLength, gapS, inPitArea, locate, pointAt, racingLine, wrapS } from './track.js'
import { PLAYER, RIVALS } from './skins.js'

export const PACES = [
  { kmh: 120, label: 'Low' },
  { kmh: 220, label: 'Medium' },
  { kmh: 320, label: 'High' },
]
const DIFFICULTY = { easy: 0.86, medium: 0.93, hard: 0.985 }
const GRID_SLOT = 8 // metres between grid positions
const ROLLING_START = 150 // metres before the line
export const GRID_POSITION = 6 // where the player starts
const PLAYER_GRID = GRID_POSITION - 1
const STEP = 1 / 120

/** Time stands still in photo mode, and while someone who is driving has a menu open. */
export const isPaused = (state) =>
  state.photo || (state.driver === 'you' && (state.panel === 'settings' || state.panel === 'help') && state.race?.phase !== 'finished')

/** Controls the person is holding, written by input.js. */
export const controls = { throttle: 0, brake: 0, steer: 0 }

class Entry {
  constructor(info, car, driver) {
    Object.assign(this, info)
    this.car = car
    this.driver = driver
    this.lap = 0
    this.lastS = 0
    this.finish = null
    this.bestLap = null
    this.lapStart = 0
  }
  get progress() {
    return this.lap * circuitLength + this.car.where.s
  }
}

export const sim = {
  player: new Vehicle(),
  autopilot: new Driver(),
  rivals: [], // Entry
  entries: [], // Entry, every car in the race including the player
  timer: new LapTimer(),
  time: 0,
  timeScale: 1,
  raceTime: 0,
  countdown: 0,
  position: 0,
  ghost: { visible: false, x: 0, z: 0, heading: 0 },
  wasInPit: false,
  stuck: 0,
}

// ---------- events: sound, particles and the interface listen in

const handlers = new Set()
export const onSimEvent = (handler) => {
  handlers.add(handler)
  return () => handlers.delete(handler)
}
const emit = (type, data) => handlers.forEach((handler) => handler(type, data))
sim.player.listener = (type, strength) => emit(type, strength)

let noticeId = 0
const notify = (text, tone = 'info') => setState({ lapNotice: { id: ++noticeId, text, tone } })

// ---------- session changes

function resetPlayer(x, z, heading) {
  sim.player.reset(x, z, heading)
  sim.timer.reset()
  sim.autopilot = new Driver()
  sim.ghost.visible = false
  sim.stuck = 0
}

export function toGarage() {
  resetPlayer(CAR_START.x, CAR_START.z, 0)
  sim.autopilot.startInGarage()
  sim.rivals = []
  sim.entries = []
  setState({ session: 'garage', driver: 'auto', running: false, race: null, status: 'In the garage', focus: null, camera: 'orbit', lapNotice: null })
  emit('teleport')
}

/** The view to drive from: whatever is chosen, unless it is one made for watching. */
const drivingCamera = () => (['orbit', 'tv', 'heli'].includes(getState().camera) ? 'chase' : getState().camera)

/** The autopilot drives out of the garage. Someone driving themselves gets a rolling start before the line. */
export function startTrack(driver) {
  if (driver === 'you') {
    const s = circuitLength - ROLLING_START
    const lat = racingLine.offsetAt(s) / 2
    const p = pointAt(s, lat)
    resetPlayer(p.x, p.z, p.heading)
    sim.player.roll(56)
    sim.autopilot.joinTrack(lat, s)
    emit('teleport')
  }
  setState({
    session: 'track', driver, running: true, focus: null, panel: null,
    camera: driver === 'you' ? drivingCamera() : getState().camera,
  })
  const { challenge } = getState()
  if (driver === 'you') notify(challenge === null ? 'Rolling start. Your lap begins at the line' : `Rolling start. The lap to beat is ${formatTime(challenge / 1000)}`)
}

export function startRace() {
  const { laps, difficulty } = getState()
  const field = RIVALS.map((info) => {
    const car = new Vehicle({ power: 0.985, grip: 1 })
    return new Entry(info, car, new Driver({ skill: info.skill * DIFFICULTY[difficulty], lane: 0 }))
  })
  resetPlayer(0, 0, 0)
  const you = new Entry({ ...PLAYER, isPlayer: true }, sim.player, sim.autopilot)
  sim.rivals = field
  sim.entries = [...field.slice(0, PLAYER_GRID), you, ...field.slice(PLAYER_GRID)]
  sim.entries.forEach((entry, i) => {
    const s = -7 - i * GRID_SLOT
    const lat = i % 2 ? 3.1 : -3.1
    const p = pointAt(s, lat)
    entry.car.reset(p.x, p.z, p.heading)
    entry.driver.joinTrack(lat, wrapS(s))
    entry.lap = -1
    entry.lastS = entry.car.where.s
    // drivers react to the lights at slightly different moments
    entry.reaction = 0.18 + ((i * 37) % 11) * 0.018
  })
  sim.raceTime = 0
  sim.countdown = 0
  sim.lightsOut = 5.6 + Math.random() * 1.8
  sim.position = GRID_POSITION
  setState({
    session: 'race', driver: 'you', running: true, focus: null, panel: null, status: `On the grid · P${sim.position}`,
    race: { phase: 'lights', lights: 0, laps, results: null }, lapNotice: null,
    camera: drivingCamera(),
  })
  emit('teleport')
}

/** Put the car back on the racing line, stationary, pointing the right way. */
export function recover() {
  const { session } = getState()
  if (session === 'garage') return
  const car = sim.player
  const pitting = inPitArea(car.x, car.z) && sim.autopilot.pit !== null
  if (pitting) {
    car.reset(CAR_START.x, CAR_START.z, 0)
    sim.autopilot.startInGarage()
  } else {
    const s = car.where.s
    const lat = racingLine.offsetAt(s)
    const p = pointAt(s, lat)
    car.reset(p.x, p.z, p.heading)
    sim.autopilot.joinTrack(lat, s)
    sim.timer.valid = false
  }
  sim.stuck = 0
  emit('teleport')
}

export function setDriver(driver) {
  const { session, race } = getState()
  if (session === 'garage' || race?.phase === 'finished') return
  if (driver === 'auto' && sim.autopilot.pit === null) sim.autopilot.joinTrack(sim.player.where.lat, sim.player.where.s)
  setState({ driver, running: true, camera: driver === 'you' ? drivingCamera() : getState().camera })
  notify(driver === 'auto' ? 'Autopilot has the car' : 'You have control')
}

// ---------- the race

function updateRace(h, state) {
  const { race } = state
  if (race.phase === 'lights') {
    sim.countdown += h
    const lights = Math.min(5, Math.max(0, Math.floor(sim.countdown - 0.6)))
    if (lights !== race.lights) {
      setState({ race: { ...race, lights } })
      emit('light', lights)
    }
    if (sim.countdown > sim.lightsOut) {
      setState({ race: { ...getState().race, phase: 'green', lights: 0 } })
      emit('green')
      notify('Lights out!', 'good')
    }
    return
  }

  sim.raceTime += h
  for (const entry of sim.entries) {
    const s = entry.car.where.s
    if (entry.lastS > circuitLength * 0.75 && s < circuitLength * 0.25) {
      entry.lap++
      if (entry.lap > 0) {
        const lapTime = sim.raceTime - entry.lapStart
        if (entry.bestLap === null || lapTime < entry.bestLap) entry.bestLap = lapTime
      }
      entry.lapStart = sim.raceTime
      if (entry.lap >= race.laps && entry.finish === null) {
        entry.finish = sim.raceTime
        if (entry.isPlayer) finishRace()
      } else if (entry.isPlayer && entry.lap === race.laps - 1 && race.laps > 1) notify('Final lap', 'good')
    } else if (entry.lastS < circuitLength * 0.25 && s > circuitLength * 0.75) entry.lap--
    entry.lastS = s
  }
  const position = standings().findIndex((entry) => entry.isPlayer) + 1
  if (position !== sim.position) {
    if (race.phase === 'green' && sim.raceTime > 3) emit(position < sim.position ? 'gained' : 'lost', position)
    sim.position = position
  }
}

/** Cars in race order. */
export function standings() {
  return [...sim.entries].sort((a, b) => {
    if (a.finish !== null || b.finish !== null) return (a.finish ?? Infinity) - (b.finish ?? Infinity)
    return b.progress - a.progress
  })
}

function finishRace() {
  const { race } = getState()
  const order = standings()
  const winner = order[0]
  const results = order.map((entry, i) => {
    // cars still running are placed by how far they have left to go
    const behind = race.laps * circuitLength - entry.progress
    const time = entry.finish ?? sim.raceTime + behind / 52
    return {
      code: entry.code, name: entry.name, primary: entry.primary, secondary: entry.secondary, isPlayer: Boolean(entry.isPlayer),
      position: i + 1, time, gap: time - (winner.finish ?? sim.raceTime), bestLap: entry.bestLap,
    }
  })
  sim.autopilot.joinTrack(sim.player.where.lat, sim.player.where.s)
  setState({ driver: 'auto', race: { ...race, phase: 'finished', results } })
  emit('finish', results.find((r) => r.isPlayer).position)
}

// ---------- main step

const ahead = {}
function statusOf(state, car) {
  const { session, running, driver, race } = state
  if (session === 'garage') return 'In the garage'
  if (session === 'race') {
    if (race.phase === 'lights') return `On the grid · P${sim.position}`
    if (race.phase === 'finished') return `Finished P${race.results.find((r) => r.isPlayer).position}`
  }
  if (driver === 'auto' && !running) return car.speed < 0.3 ? 'Stopped' : 'Stopping'
  if (car.pitLimiter) return car.z < -33 ? 'Leaving garage' : 'Pit lane · 80 km/h limit'
  if (driver === 'you') {
    const along = pointAt(car.where.s, 0, ahead).heading - car.heading
    if (car.speed > 6 && Math.cos(Math.atan2(car.vx, car.vz) - ahead.heading) < -0.4) return 'Wrong way'
    if (car.speed < 1.5 && (car.offTrack || Math.cos(along) < 0.2)) return 'Stuck? Reset the car'
  }
  if (session === 'track' && driver === 'you' && sim.timer.timing && !sim.timer.valid) return 'Track limits · lap deleted'
  if (driver === 'auto') return sim.autopilot.cornering ? 'Autopilot · braking for corner' : 'Autopilot · on track'
  return session === 'race' ? 'Racing' : 'On track'
}

function substep(h, state) {
  const { session, driver, running, race } = state
  const wet = state.weather === 'rain'
  const car = sim.player
  const held = race?.phase === 'lights'

  if (session === 'garage') {
    car.input.throttle = car.input.brake = car.input.steer = 0
    car.step(h, false)
    return
  }

  // ---- the player's car
  car.pitLimiter = session === 'track' && inPitArea(car.x, car.z)
  if (sim.wasInPit && !car.pitLimiter && session === 'track') emit('pitExit')
  sim.wasInPit = car.pitLimiter
  if (driver === 'auto') {
    car.aids = true
    car.autoShift = true
    car.canReverse = false
    const cooldown = race?.phase === 'finished' ? 45 : Infinity
    const pace = running ? Math.min(PACES[state.pace].kmh / 3.6, cooldown) : 0
    sim.autopilot.update(car, h, { wet, pace, traffic: session === 'race' ? sim.traffic : null })
  } else {
    car.aids = state.help !== 'off'
    car.autoShift = state.gearbox === 'auto'
    car.canReverse = true
    car.input.throttle = controls.throttle
    car.input.brake = controls.brake
    car.input.steer = controls.steer
    if (state.help === 'full' && !car.pitLimiter && !held) sim.autopilot.assist(car, wet)
    // keep the autopilot's place on the exit path, so it can take over at any time
    if (sim.autopilot.pit !== null && !inPitArea(car.x, car.z)) sim.autopilot.joinTrack(car.where.lat, car.where.s)
  }
  if (held) {
    car.rpm += (3800 + car.input.throttle * 7600 - car.rpm) * Math.min(1, h * 8)
    car.throttle = car.input.throttle
  } else car.step(h, wet)

  // ---- rivals
  if (session === 'race') {
    for (const entry of sim.rivals) {
      const { car: rival, driver: ai } = entry
      if (held || sim.raceTime < entry.reaction) {
        rival.rpm += (held ? 9000 + Math.sin(sim.time * 9 + entry.reaction * 60) * 900 - rival.rpm : 0) * h * 6
        continue
      }
      ai.speedCap = entry.finish !== null ? 48 : Infinity
      ai.update(rival, h, { wet, traffic: sim.traffic })
      rival.step(h, wet)
      // a rival knocked sideways or stuck on the grass gets itself going again
      entry.stuck = rival.speed < 3 ? (entry.stuck ?? 0) + h : 0
      if (entry.stuck > 4) {
        const p = pointAt(rival.where.s, racingLine.offsetAt(rival.where.s))
        rival.reset(p.x, p.z, p.heading)
        ai.joinTrack(rival.where.lat, rival.where.s)
        entry.stuck = 0
      }
    }
    if (!held)
      for (let a = 0; a < sim.entries.length; a++)
        for (let b = a + 1; b < sim.entries.length; b++) collideCars(sim.entries[a].car, sim.entries[b].car)
    updateRace(h, getState())
  } else {
    const lap = sim.timer.update(h, car, driver === 'auto')
    if (lap) reportLap(lap)
  }

  // the autopilot should never sit against a wall
  if (driver === 'auto' && running) {
    sim.stuck = car.speed < 1.5 ? sim.stuck + h : 0
    if (sim.stuck > 5) recover()
  }
}

function reportLap(lap) {
  const time = formatTime(lap.time)
  if (!lap.own) notify(`${time} · autopilot lap`)
  else if (!lap.valid) notify(`${time} · deleted for track limits`, 'bad')
  else if (lap.best) notify(`${time} · ${beats(lap.time, getState().challenge) ? 'challenge beaten' : 'best lap'}`, 'best')
  else notify(`${time} · ${formatGap(lap.time - sim.timer.best.time)}`)
  emit('lap', lap)
}

export function stepSim(rawDt) {
  const state = getState()
  sim.timeScale = isPaused(state) ? 0 : 1
  const dt = Math.min(rawDt, 1 / 15) * sim.timeScale
  if (dt <= 0) return
  sim.time += dt
  sim.traffic = sim.entries.map((entry) => entry.car)
  const n = Math.max(1, Math.ceil(dt / STEP))
  for (let i = 0; i < n; i++) substep(dt / n, getState())

  const showGhost = state.ghost && state.session === 'track' && state.driver === 'you'
  sim.ghost.visible = showGhost && Boolean(sim.timer.ghostAt(sim.timer.time, sim.ghost))

  const next = getState()
  const status = statusOf(next, sim.player)
  if (status !== next.status) setState({ status })
}

/** Gap in seconds between two cars, judged by the follower's speed. */
export function timeGap(ahead, behind) {
  const metres = (ahead.lap - behind.lap) * circuitLength + (ahead.car.where.s - behind.car.where.s)
  return metres / Math.max(behind.car.speed, 25)
}

export { gapS, locate }

toGarage()
