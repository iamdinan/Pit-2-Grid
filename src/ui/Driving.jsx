import { useMemo, useRef } from 'react'
import { setState, useStore } from '../store.js'
import { beats } from '../sim/challenge.js'
import { CAMERAS, nextCamera, primaryAction, toGarageWithFade } from '../sim/input.js'
import { GRID_POSITION, recover, setDriver, sim, standings, timeGap } from '../sim/simulation.js'
import { formatGap, formatTime } from '../sim/timing.js'
import { lap, LAP_N } from '../sim/track.js'
import { RPM } from '../sim/carSpec.js'
import { ShareLap } from './Challenge.jsx'
import { Choice, DockButton } from './controls.jsx'
import { setText, useLive, useSnapshot } from './live.js'
import { paceOptions } from './options.js'

// ---------- speed, gear, revs and pedals

const REV_MARKS = [4, 6, 8, 10, 12, 14]
const REV_MAX = 14000

export function Gauge() {
  const root = useRef(null)
  const speed = useRef(null)
  const gear = useRef(null)
  useLive(() => {
    const car = sim.player
    setText(speed.current, String(Math.round(car.speed * 3.6)))
    setText(gear.current, car.reversing ? 'R' : car.speed < 0.4 ? 'N' : String(car.gear))
    const { style, dataset } = root.current
    style.setProperty('--revs', Math.min(1, Math.max(0, (car.rpm - 3000) / (REV_MAX - 3000))).toFixed(3))
    style.setProperty('--throttle', (car.throttle ?? 0).toFixed(2))
    style.setProperty('--brake', (car.brake ?? 0).toFixed(2))
    dataset.shift = car.rpm > RPM.shiftUp - 250
  })
  return (
    <div className="gauge" ref={root}>
      <div className="gauge__revs" aria-hidden="true">
        <i />
        <ol>
          {REV_MARKS.map((mark) => (
            <li key={mark} style={{ left: `${((mark * 1000 - 3000) / (REV_MAX - 3000)) * 100}%` }}>{mark}</li>
          ))}
        </ol>
      </div>
      <div className="gauge__main">
        <span className="gauge__gear" ref={gear}>N</span>
        <span className="gauge__speed">
          <b ref={speed}>0</b>
          km/h
        </span>
        <span className="gauge__pedals" aria-hidden="true">
          <i className="gauge__brake" />
          <i className="gauge__throttle" />
        </span>
      </div>
    </div>
  )
}

// ---------- map

function mapShape() {
  const line = []
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < LAP_N; i += 4) {
    line.push(`${lap.x[i].toFixed(1)} ${lap.z[i].toFixed(1)}`)
    minX = Math.min(minX, lap.x[i])
    maxX = Math.max(maxX, lap.x[i])
    minZ = Math.min(minZ, lap.z[i])
    maxZ = Math.max(maxZ, lap.z[i])
  }
  const pad = 30
  return {
    path: `M${line.join('L')}Z`,
    box: [minX - pad, minZ - pad, maxX - minX + pad * 2, maxZ - minZ + pad * 2].map(Math.round).join(' '),
  }
}

export function MiniMap() {
  const shape = useMemo(() => mapShape(), [])
  const you = useRef(null)
  const dots = useRef([])
  const rivals = useStore((s) => s.session === 'race')
  useLive(() => {
    const car = sim.player
    you.current.setAttribute('transform', `translate(${car.x.toFixed(1)} ${car.z.toFixed(1)}) rotate(${(180 - (car.heading * 180) / Math.PI).toFixed(0)})`)
    sim.rivals.forEach((entry, i) => dots.current[i]?.setAttribute('transform', `translate(${entry.car.x.toFixed(1)} ${entry.car.z.toFixed(1)})`))
  }, 30)
  return (
    <svg className="map" viewBox={shape.box} role="img" aria-label="Map of the circuit">
      <path className="map__edge" d={shape.path} />
      <path className="map__road" d={shape.path} />
      <path className="map__start" d="M0 -20V20" />
      {rivals && sim.rivals.map((entry, i) => <circle key={entry.code} ref={(node) => { dots.current[i] = node }} r="12" fill={entry.primary} />)}
      <path ref={you} className="map__you" d="M0 -27L18 20L0 10L-18 20Z" />
    </svg>
  )
}

// ---------- lap timing

const sectorTone = (time, best) => (best == null ? 'done' : time <= best ? 'fast' : 'slow')

export function LapTimer() {
  const clock = useRef(null)
  const challenge = useStore((s) => s.challenge)
  useLive(() => setText(clock.current, sim.timer.timing ? formatTime(sim.timer.time) : 'Out lap'), 30)
  const info = useSnapshot(() => {
    const { timer } = sim
    const [a, b] = timer.sectors
    const last = timer.last
    // for a few seconds after the line, keep showing the lap that was just finished
    const shown = last && timer.time < 5 ? last.sectors : [a, b === undefined ? undefined : b - a, undefined]
    return {
      delta: timer.delta === null || timer.time < 1 ? null : +timer.delta.toFixed(1),
      best: timer.best?.time ?? null,
      last: last?.time ?? null,
      lastBad: last ? !last.valid : false,
      valid: timer.valid,
      sectors: shown.map((time, i) => (time === undefined ? null : { time, tone: sectorTone(time, timer.best?.sectors[i]) })),
    }
  }, 8)
  return (
    <section className="timer" aria-label="Lap time">
      <div className="timer__now">
        <b ref={clock} className={info.valid ? '' : 'timer__deleted'}>Out lap</b>
        {info.delta !== null && <span className={info.delta <= 0 ? 'good' : 'bad'}>{`${info.delta <= 0 ? '−' : '+'}${Math.abs(info.delta).toFixed(1)}`}</span>}
      </div>
      <ol className="timer__sectors" aria-label="Sectors">
        {info.sectors.map((sector, i) => (
          <li key={i} data-tone={sector?.tone}>{sector ? sector.time.toFixed(1) : `S${i + 1}`}</li>
        ))}
      </ol>
      <dl>
        {challenge !== null && (
          <div className="timer__target">
            <dt>{beats(info.best, challenge) ? 'Beaten' : 'To beat'}</dt>
            <dd className={beats(info.best, challenge) ? 'good' : ''}>{formatTime(challenge / 1000)}</dd>
          </div>
        )}
        <div>
          <dt>Best</dt>
          <dd>{formatTime(info.best)}</dd>
        </div>
        <div className="timer__last">
          <dt>Last</dt>
          <dd className={info.lastBad ? 'timer__deleted' : ''}>{formatTime(info.last)}</dd>
        </div>
      </dl>
      {info.best !== null && <ShareLap time={info.best} />}
    </section>
  )
}

// ---------- race order

export function Tower() {
  const laps = useStore((s) => s.race?.laps)
  const phase = useStore((s) => s.race?.phase)
  const { rows, lapNow } = useSnapshot(() => {
    const order = standings()
    const you = order.findIndex((entry) => entry.isPlayer)
    return {
      lapNow: Math.min(Math.max((order[you]?.lap ?? 0) + 1, 1), laps ?? 1),
      rows: order.map((entry, i) => ({
        code: entry.code, colour: entry.primary, you: Boolean(entry.isPlayer), near: Math.abs(i - you) <= 1,
        gap: entry.finish !== null ? 'Out' : i === 0 ? null : timeGap(order[i - 1], entry).toFixed(1),
      })),
    }
  }, 4)
  return (
    <section className="tower" aria-label="Race order">
      <header>
        Lap <b>{lapNow}</b> of {laps}
      </header>
      <ol>
        {rows.map((row, i) => (
          <li key={row.code} className={`${row.you ? 'tower__you' : ''} ${row.near ? '' : 'tower__far'}`}>
            <b>{i + 1}</b>
            <i style={{ background: row.colour ?? 'var(--red)' }} />
            <span>{row.code}</span>
            <small>{phase === 'lights' ? '' : i === 0 ? 'Leader' : row.gap === 'Out' ? 'Finished' : `+${row.gap}`}</small>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function StartLights() {
  const race = useStore((s) => s.race)
  if (race?.phase !== 'lights') return null
  return (
    <div className="lights" role="img" aria-label={`${race.lights} of 5 start lights on`}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= race.lights ? 'on' : ''} />)}
    </div>
  )
}

export function Notice() {
  const notice = useStore((s) => s.lapNotice)
  return (
    <div className="notices" role="status">
      {notice && <p key={notice.id} className={`notice notice--${notice.tone}`}>{notice.text}</p>}
    </div>
  )
}

/** Shown for the first few seconds of a drive. */
export function DrivingHint() {
  const manual = useStore((s) => s.gearbox === 'manual')
  return (
    <p className="hint">
      <span><kbd>W</kbd><kbd>S</kbd> go and brake</span>
      <span><kbd>A</kbd><kbd>D</kbd> steer</span>
      {manual && <span><kbd>Q</kbd><kbd>E</kbd> gears</span>}
      <span>or use the arrow keys, or a gamepad</span>
    </p>
  )
}

// ---------- buttons along the bottom

export function DrivingDock() {
  const driver = useStore((s) => s.driver)
  const running = useStore((s) => s.running)
  const pace = useStore((s) => s.pace)
  const camera = useStore((s) => CAMERAS.find((c) => c.id === s.camera).name)
  const racing = useStore((s) => s.session === 'race')
  const auto = driver === 'auto'
  return (
    <div className={`dock ${auto ? 'dock--auto' : ''}`}>
      {auto && (
        <>
          <button type="button" className={`go go--small ${running ? 'go--stop' : ''}`} onClick={primaryAction}>
            <span>{running ? 'Stop' : 'Go'}</span>
            <kbd>Space</kbd>
          </button>
          {!racing && <Choice className="dock__pace" label="Top speed" value={pace} options={paceOptions} onChange={(value) => setState({ pace: value })} />}
        </>
      )}
      <DockButton icon="camera" label="Camera" detail={camera} shortcut="C" onClick={() => nextCamera()} />
      <DockButton icon={auto ? 'wheel' : 'auto'} label={auto ? 'Take the wheel' : 'Autopilot'} shortcut="T" onClick={() => setDriver(auto ? 'you' : 'auto')} />
      {!auto && <DockButton icon="reset" label="Reset car" shortcut="R" onClick={recover} />}
      <DockButton icon="garage" label="Garage" shortcut="G" onClick={toGarageWithFade} />
    </div>
  )
}

// ---------- result

function moved(position) {
  const places = Math.abs(GRID_POSITION - position)
  if (!places) return 'You finished where you started, in sixth.'
  return `You started sixth and ${position < GRID_POSITION ? 'gained' : 'lost'} ${places} ${places === 1 ? 'place' : 'places'}.`
}

export function Results() {
  const race = useStore((s) => s.race)
  const you = race.results.find((r) => r.isPlayer)
  const fastest = Math.min(...race.results.map((r) => r.bestLap ?? Infinity))
  const words = you.position === 1 ? 'You won' : you.position <= 3 ? 'On the podium' : 'Race finished'
  return (
    <section className="results" role="dialog" aria-label="Race result">
      <header>
        <b>P{you.position}</b>
        <div>
          <h2>{words}</h2>
          <p>{moved(you.position)}</p>
        </div>
      </header>
      <table>
        <thead>
          <tr>
            <th scope="col"><span className="hidden">Position</span></th>
            <th scope="col">Driver</th>
            <th scope="col">Gap</th>
            <th scope="col">Best lap</th>
          </tr>
        </thead>
        <tbody>
          {race.results.map((r) => (
            <tr key={r.code} className={r.isPlayer ? 'results__you' : ''}>
              <td>{r.position}</td>
              <th scope="row"><i style={{ background: r.primary ?? 'var(--red)' }} />{r.name}</th>
              <td>{r.position === 1 ? formatTime(r.time) : formatGap(r.gap)}</td>
              <td className={r.bestLap === fastest ? 'results__fastest' : ''}>{formatTime(r.bestLap)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer>
        <button type="button" className="go go--small" onClick={primaryAction}><span>Race again</span></button>
        <button type="button" className="dock-button" onClick={toGarageWithFade}>Back to the garage</button>
      </footer>
    </section>
  )
}
