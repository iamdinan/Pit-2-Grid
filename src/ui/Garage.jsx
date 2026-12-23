import { useEffect, useRef } from 'react'
import { setState, useStore } from '../store.js'
import { primaryAction } from '../sim/input.js'
import { HOTSPOTS, markers } from '../scene/hotspots.js'
import { Choice, IconButton } from './controls.jsx'
import { Conditions, Liveries } from './Look.jsx'
import { gearboxOptions, helpOptions, lapOptions, paceOptions, rivalOptions } from './options.js'

const PLANS = [
  { id: 'ride', name: 'Ride along', go: 'Ride', text: 'The autopilot drives. You pick the speed and the camera.' },
  { id: 'drive', name: 'Drive', go: 'Drive', text: 'You drive. Set a lap, then chase your own ghost.' },
  { id: 'race', name: 'Race', go: 'Race', text: 'Eight cars, a standing start, and you from sixth.' },
]


const Pick = ({ setting, ...rest }) => {
  const value = useStore((s) => s[setting])
  return <Choice value={value} onChange={(next) => setState({ [setting]: next })} {...rest} />
}

function StartDock() {
  const plan = useStore((s) => s.plan)
  const chosen = PLANS.find((p) => p.id === plan)
  return (
    <section className="start" aria-label="Start">
      <fieldset className="plans">
        <legend className="hidden">What to do</legend>
        {PLANS.map((p) => (
          <label key={p.id} className="plan">
            <input type="radio" name="plan" checked={plan === p.id} onChange={() => setState({ plan: p.id })} />
            <span>{p.name}</span>
          </label>
        ))}
      </fieldset>
      <p className="start__text">{chosen.text}</p>
      <div className="start__options" key={plan}>
        {plan === 'ride' && <Pick setting="pace" label="Top speed" options={paceOptions} />}
        {plan === 'drive' && (
          <>
            <Pick setting="gearbox" label="Gearbox" options={gearboxOptions} />
            <Pick setting="help" label="Driving help" options={helpOptions} />
          </>
        )}
        {plan === 'race' && (
          <>
            <Pick setting="laps" label="Laps" options={lapOptions} />
            <Pick setting="difficulty" label="Rivals" options={rivalOptions} />
          </>
        )}
      </div>
      <button type="button" className="go" onClick={primaryAction}>
        <span>{chosen.go}</span>
        <kbd>Space</kbd>
      </button>
    </section>
  )
}

function Markers() {
  const focus = useStore((s) => s.focus)
  const nodes = useRef([])
  useEffect(() => {
    HOTSPOTS.forEach((spot, i) => markers.set(spot.id, nodes.current[i]))
    return () => markers.clear()
  }, [])
  return (
    <div className={`markers ${focus ? 'markers--quiet' : ''}`}>
      {HOTSPOTS.map((spot, i) => (
        <button
          key={spot.id} ref={(node) => { nodes.current[i] = node }} type="button" className="marker" style={{ visibility: 'hidden' }}
          aria-pressed={focus === spot.id} aria-label={`About the car: ${spot.title}`}
          onClick={() => setState({ focus: focus === spot.id ? null : spot.id })}
        >
          <i />
          <span>{spot.title}</span>
        </button>
      ))}
    </div>
  )
}

function Intro() {
  return (
    <div className="intro">
      <h1>McLaren MP4/5</h1>
      <p>Champion of 1989. A 685 PS Honda V10, 500 kilograms, and ten wins from sixteen races.</p>
    </div>
  )
}

function SpotCard({ id }) {
  const i = HOTSPOTS.findIndex((spot) => spot.id === id)
  const spot = HOTSPOTS[i]
  const go = (step) => setState({ focus: HOTSPOTS[(i + step + HOTSPOTS.length) % HOTSPOTS.length].id })
  return (
    <div className="spot" role="status">
      <h2>{spot.title}</h2>
      <p>{spot.text}</p>
      <dl>
        {spot.facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="spot__nav">
        <IconButton icon="back" label="Previous" onClick={() => go(-1)} />
        <IconButton icon="next" label="Next" onClick={() => go(1)} />
        <IconButton icon="close" label="Back to the whole car" shortcut="Esc" onClick={() => setState({ focus: null })} />
      </div>
    </div>
  )
}

export default function Garage() {
  const focus = useStore((s) => s.focus)
  return (
    <>
      <Markers />
      {focus ? <SpotCard id={focus} /> : <Intro />}
      <aside className="look" aria-label="Livery and conditions">
        <Liveries />
        <Conditions />
      </aside>
      <div className="garage-bottom">
        <Liveries row />
        <StartDock />
      </div>
    </>
  )
}
