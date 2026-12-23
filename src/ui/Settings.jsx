import { setState, useStore } from '../store.js'
import { sim } from '../sim/simulation.js'
import { formatTime } from '../sim/timing.js'
import { Choice, Panel, Switch } from './controls.jsx'
import { useSnapshot } from './live.js'
import { gearboxOptions, helpOptions, lapOptions, rivalOptions } from './options.js'

const HELP = {
  full: 'Steers through bends and brakes with you.',
  some: 'Traction control and anti-lock brakes only.',
  off: 'Nothing between you and 685 PS.',
}
const LEVELS = { low: 'Low', medium: 'Medium', high: 'High' }

export default function Settings() {
  const s = {
    help: useStore((v) => v.help), guide: useStore((v) => v.guide), ghost: useStore((v) => v.ghost), gearbox: useStore((v) => v.gearbox),
    laps: useStore((v) => v.laps), difficulty: useStore((v) => v.difficulty), quality: useStore((v) => v.quality), level: useStore((v) => v.level),
    sound: useStore((v) => v.sound), volume: useStore((v) => v.volume), autoOrbit: useStore((v) => v.autoOrbit),
  }
  const racing = useStore((v) => v.session === 'race')
  const best = useSnapshot(() => sim.timer.best?.time ?? null, 2)
  const set = (key) => (value) => setState({ [key]: value })
  return (
    <Panel title="Settings" className="panel--settings">
      <h3>Driving</h3>
      <Choice label="Driving help" value={s.help} options={helpOptions} onChange={set('help')} />
      <p className="setting-note">{HELP[s.help]}</p>
      <Switch label="Braking guide" note="Arrows on the best line that turn red when you should brake" checked={s.guide} onChange={set('guide')} />
      <Switch label="Ghost car" note="Your best lap, replayed as you drive" checked={s.ghost} onChange={set('ghost')} />
      <Choice label="Gearbox" value={s.gearbox} options={gearboxOptions} onChange={set('gearbox')} />
      {best !== null && (
        <p className="setting-line">
          Best lap {formatTime(best)}
          <button type="button" className="text-button" onClick={() => sim.timer.clearBest()}>Delete</button>
        </p>
      )}

      <h3>Race</h3>
      <Choice label="Laps" value={s.laps} options={lapOptions} onChange={set('laps')} />
      <Choice label="Rivals" value={s.difficulty} options={rivalOptions} onChange={set('difficulty')} />
      {racing && <p className="setting-note">Changes here apply from the next race.</p>}

      <h3>Picture</h3>
      <Choice
        label="Quality" value={s.quality} onChange={set('quality')}
        options={[{ value: 'auto', label: 'Auto', note: s.quality === 'auto' ? LEVELS[s.level] : undefined }, ...Object.entries(LEVELS).map(([value, label]) => ({ value, label }))]}
      />
      <p className="setting-note">Resolution drops on its own when the picture stops being smooth.</p>
      <Switch label="Auto-orbit" note="The orbit camera drifts around the car" checked={s.autoOrbit} onChange={set('autoOrbit')} />

      <h3>Sound</h3>
      <Switch label="Sound" checked={s.sound} onChange={set('sound')} />
      <label className="slider">
        Volume
        <input type="range" min="0" max="1" step="0.05" value={s.volume} disabled={!s.sound} onChange={(event) => setState({ volume: Number(event.target.value) })} />
      </label>
    </Panel>
  )
}
