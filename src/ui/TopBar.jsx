import { setState, useStore } from '../store.js'
import { cycleTime, toggleFullscreen, togglePhoto } from '../sim/input.js'
import { IconButton } from './controls.jsx'
import { install } from './install.js'

const togglePanel = (panel) => setState((s) => ({ panel: s.panel === panel ? null : panel }))

export function Brand() {
  return (
    <div className="brand">
      <span className="brand__mark" aria-hidden="true" />
      <span className="brand__name">Pit to Grid</span>
    </div>
  )
}

function Status() {
  const status = useStore((s) => s.status)
  const tone = useStore((s) => {
    if (s.status === 'Wrong way' || s.status.startsWith('Track limits') || s.status.startsWith('Stuck')) return 'bad'
    return s.session === 'garage' || s.status === 'Stopped' ? 'idle' : 'live'
  })
  return <p className={`status status--${tone}`}>{status}</p>
}

export default function TopBar() {
  const { time, weather, sound, autoOrbit } = {
    time: useStore((s) => s.time), weather: useStore((s) => s.weather), sound: useStore((s) => s.sound), autoOrbit: useStore((s) => s.autoOrbit),
  }
  const orbiting = useStore((s) => s.camera === 'orbit')
  const panel = useStore((s) => s.panel)
  const canInstall = useStore((s) => s.installer !== null && s.session === 'garage')
  return (
    <header className="topbar">
      <Brand />
      <Status />
      <nav className="topbar__actions" aria-label="View and settings">
        {orbiting && (
          <IconButton icon="orbit" label="Auto-orbit" pressed={autoOrbit} onClick={() => setState({ autoOrbit: !autoOrbit })} className="only-wide" />
        )}
        <IconButton icon={time} label={`Time of day: ${time}`} shortcut="L" onClick={cycleTime} className="only-wide" />
        <IconButton icon={weather} label={weather === 'rain' ? 'Weather: rain' : 'Weather: dry'} shortcut="K" onClick={() => setState({ weather: weather === 'rain' ? 'dry' : 'rain' })} className="only-wide" />
        <IconButton icon="paint" label="Livery and conditions" pressed={panel === 'look'} onClick={() => togglePanel('look')} className="topbar__look" />
        <IconButton icon={sound ? 'sound' : 'muted'} label={sound ? 'Sound on' : 'Sound off'} shortcut="M" onClick={() => setState({ sound: !sound })} />
        <IconButton icon="photo" label="Photo mode" shortcut="P" onClick={togglePhoto} />
        {document.fullscreenEnabled && <IconButton icon="full" label="Full screen" shortcut="F" onClick={toggleFullscreen} className="only-wide" />}
        {canInstall && <IconButton icon="install" label="Install the game" onClick={install} />}
        <IconButton icon="settings" label="Settings" pressed={panel === 'settings'} onClick={() => togglePanel('settings')} />
        <IconButton icon="help" label="Controls and credits" shortcut="?" pressed={panel === 'help'} onClick={() => togglePanel('help')} />
      </nav>
    </header>
  )
}
