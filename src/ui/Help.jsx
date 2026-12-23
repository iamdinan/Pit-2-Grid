import { useStore } from '../store.js'
import { Panel } from './controls.jsx'
import { install } from './install.js'

const KEYS = [
  ['Throttle and brake', ['W', 'S'], 'or ↑ ↓'],
  ['Steer', ['A', 'D'], 'or ← →'],
  ['Start, stop the autopilot, or brake', ['Space']],
  ['Shift down and up', ['Q', 'E'], 'manual gearbox'],
  ['Hand over to the autopilot, or take the wheel', ['T']],
  ['Reset the car', ['R']],
  ['Back to the garage', ['G']],
  ['Change camera', ['C']],
  ['Look back', ['V'], 'hold'],
  ['Autopilot top speed', ['1', '2', '3']],
  ['Time of day, weather', ['L', 'K']],
  ['Photo mode', ['P']],
  ['Hide everything but the picture', ['H']],
  ['Sound, full screen', ['M', 'F']],
]
const PAD = [
  ['Throttle and brake', 'Right and left trigger'], ['Steer', 'Left stick'], ['Gears', 'Shoulder buttons'],
  ['Camera', 'Y or triangle'], ['Look back', 'B or circle'], ['Reset', 'View or share'], ['Start or stop', 'Menu or options'],
]

export default function Help() {
  const canInstall = useStore((s) => s.installer !== null)
  return (
    <Panel title="Controls and credits" className="panel--help">
      <h3>Keyboard</h3>
      <dl className="keys">
        {KEYS.map(([what, keys, note]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              {keys.map((key) => <kbd key={key}>{key}</kbd>)}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
      <h3>Gamepad</h3>
      <dl className="keys">
        {PAD.map(([what, button]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{button}</dd>
          </div>
        ))}
      </dl>
      <h3>Touch</h3>
      <p>Slide your left thumb sideways to steer. The pedals are under your right.</p>
      <h3>Install</h3>
      {canInstall ? (
        <p>
          Get an icon for the game and play it full screen.{' '}
          <button type="button" className="text-button" onClick={install}>Install the game</button>
        </p>
      ) : (
        <p>On an iPhone or iPad, tap Share, then Add to Home Screen. In other browsers, look for Install in the menu.</p>
      )}
      <h3>Credits</h3>
      <Credit />
      <p>Car figures are from Honda’s published specification of the 1989 MP4/5. The rival drivers and every trackside sponsor are made up.</p>
    </Panel>
  )
}

export function Credit() {
  return (
    <p className="credit">
      Car model: <a href="https://sketchfab.com/3d-models/mclaren-mp45-formula-1-3059d4532ecd48ca8da41e1cac971f22" target="_blank" rel="noreferrer">McLaren MP4/5</a> by
      dark_igorek, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, modified
    </p>
  )
}
