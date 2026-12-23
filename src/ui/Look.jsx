import { setState, useStore } from '../store.js'
import { getSkin, SKINS } from '../sim/skins.js'
import { Choice, Panel } from './controls.jsx'

const swatch = ({ primary, secondary }) => ({ '--primary': primary, '--secondary': secondary })

/** Livery picker. `row` lays it out as a strip of swatches for small screens. */
export function Liveries({ row = false }) {
  const skin = useStore((s) => s.skin)
  const custom = useStore((s) => s.custom)
  const name = row ? 'livery-row' : 'livery'
  return (
    <fieldset className={`liveries ${row ? 'liveries--row' : ''}`}>
      <legend>Livery</legend>
      {[...SKINS, getSkin('custom', custom)].map((option) => (
        <label key={option.id} className="livery">
          <input type="radio" name={name} checked={skin === option.id} onChange={() => setState({ skin: option.id })} aria-label={option.name} />
          <span className="livery__swatch" style={swatch(option)} />
          <span className="livery__name">{option.name}</span>
        </label>
      ))}
      {skin === 'custom' && !row && (
        <div className="custom-colours">
          {[['primary', 'Main colour'], ['secondary', 'Second colour']].map(([key, label]) => (
            <label key={key}>
              <input type="color" value={custom[key]} onChange={(event) => setState({ custom: { ...custom, [key]: event.target.value } })} />
              {label}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  )
}

export function Conditions() {
  const time = useStore((s) => s.time)
  const weather = useStore((s) => s.weather)
  return (
    <>
      <Choice
        label="Time of day" value={time} onChange={(value) => setState({ time: value })}
        options={[{ value: 'day', label: 'Day' }, { value: 'sunset', label: 'Sunset' }, { value: 'night', label: 'Night' }]}
      />
      <Choice
        label="Weather" value={weather} onChange={(value) => setState({ weather: value })}
        options={[{ value: 'dry', label: 'Dry' }, { value: 'rain', label: 'Rain' }]}
      />
    </>
  )
}

export function LookPanel() {
  return (
    <Panel title="Livery and conditions" className="panel--look">
      <Liveries />
      <Conditions />
    </Panel>
  )
}
