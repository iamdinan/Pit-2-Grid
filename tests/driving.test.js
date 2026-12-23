// Runs the driving model without a browser: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getState, setState } from '../src/store.js'
import { onSimEvent, sim, startRace, startTrack, setDriver, stepSim, toGarage } from '../src/sim/simulation.js'
import { pollInput, touch } from '../src/sim/input.js'
import { circuitLength, pointAt, racingLine } from '../src/sim/track.js'
import { formatTime } from '../src/sim/timing.js'

const FRAME = 1 / 60

/** Step the world until `done` says so. Returns the laps driven and what went wrong on the way. */
function drive(done, eachFrame = () => {}, limit = 400) {
  const seen = { laps: [], wallHits: 0, offTrack: 0 }
  const stop = onSimEvent((type, value) => {
    if (type === 'lap') seen.laps.push(value)
    if (type === 'impact') seen.wallHits++
  })
  let time = 0
  for (; time < limit && !done(seen); time += FRAME) {
    eachFrame(time)
    stepSim(FRAME)
    if (sim.player.offTrack) seen.offTrack += FRAME
  }
  stop()
  assert.ok(time < limit, 'took too long')
  return seen
}

/** Plays like a person on a keyboard: keys are on or off, and everything happens 0.2 s late. */
function clumsyPlayer(delay = 0.2) {
  const queue = []
  let keys = { steer: 0, throttle: 0, brake: 0 }
  let next = 0
  return (time) => {
    const car = sim.player
    if (time >= next) {
      next = time + 0.08
      const s = car.where.s
      const look = 7 + car.speed * 0.42
      const p = pointAt(s + look, racingLine.offsetAt(s + look))
      const turn = Math.atan2(p.x - car.x, p.z - car.z) - car.heading - car.yawRate * (delay + 0.12)
      const error = Math.atan2(Math.sin(turn), Math.cos(turn))
      let need = 0
      for (let d = 8; d < 150; d += 6) need = Math.max(need, (car.speed ** 2 - (racingLine.speedAt(s + d, false) * 0.97) ** 2) / (2 * d))
      queue.push([time + delay, { steer: Math.abs(error) > 0.028 ? -Math.sign(error) : 0, throttle: need > 8 ? 0 : 1, brake: need > 19 ? 1 : 0 }])
    }
    while (queue.length && queue[0][0] <= time) keys = queue.shift()[1]
    Object.assign(touch, keys)
    pollInput(FRAME)
  }
}

const settings = { weather: 'dry', pace: 2, help: 'full', gearbox: 'auto', laps: 3, difficulty: 'medium', photo: false, panel: null, challenge: null }

for (const [name, change, slowest] of [
  ['in the dry', {}, 46],
  ['in the rain', { weather: 'rain' }, 54],
  ['at the lowest speed', { pace: 0 }, 64],
])
  test(`the autopilot leaves the garage and laps cleanly ${name}`, () => {
    setState({ ...settings, ...change })
    toGarage()
    startTrack('auto')
    const seen = drive(({ laps }) => laps.length === 2)
    assert.equal(seen.wallHits, 0)
    assert.equal(seen.offTrack, 0)
    for (const lap of seen.laps) {
      assert.ok(lap.valid && lap.time < slowest, `lap took ${lap.time.toFixed(1)} s`)
      assert.ok(!lap.own && !lap.best, 'autopilot laps must not become your best lap')
    }
  })

test('a clumsy keyboard player can set clean laps with full driving help, and beat a challenge', () => {
  setState({ ...settings, challenge: 60_000 })
  toGarage()
  startTrack('you')
  const play = clumsyPlayer()
  const notices = new Set()
  const seen = drive(({ laps }) => laps.length === 3, (time) => {
    play(time)
    notices.add(getState().lapNotice?.text)
  })
  assert.equal(seen.wallHits, 0)
  assert.ok(seen.laps.every((lap) => lap.valid && lap.time < 52))
  assert.equal(sim.timer.best.time, Math.min(...seen.laps.map((lap) => lap.time)))
  assert.ok(notices.has('Rolling start. The lap to beat is 1:00.000'))
  assert.ok(notices.has(`${formatTime(seen.laps[0].time)} · challenge beaten`))
})

for (const weather of ['dry', 'rain'])
  test(`a race in the ${weather} runs from the lights to a full set of results`, () => {
    setState({ ...settings, weather })
    toGarage()
    startRace()
    assert.equal(sim.entries.length, 8)
    drive(() => getState().race.phase === 'green')
    setDriver('auto')
    drive(() => getState().race.phase === 'finished')
    const { results } = getState().race
    assert.deepEqual(results.map((r) => r.position), [1, 2, 3, 4, 5, 6, 7, 8])
    assert.ok(results.every((r, i) => i === 0 || r.gap >= results[i - 1].gap))
    assert.ok(sim.entries.every((entry) => entry.progress > circuitLength * 2), 'every car keeps up')
  })

test('time stands still in photo mode', () => {
  setState(settings)
  toGarage()
  startTrack('auto')
  for (let t = 0; t < 5; t += FRAME) stepSim(FRAME)
  setState({ photo: true })
  const before = { ...sim.player }
  for (let t = 0; t < 1; t += FRAME) stepSim(FRAME)
  assert.deepEqual([sim.player.x, sim.player.z], [before.x, before.z])
  setState({ photo: false })
  for (let t = 0; t < 1; t += FRAME) stepSim(FRAME)
  assert.notDeepEqual([sim.player.x, sim.player.z], [before.x, before.z])
})
