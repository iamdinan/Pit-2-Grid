import { useEffect, useState } from 'react'
import Experience from './scene/Experience.jsx'
import { listenForInput } from './sim/input.js'
import { setState, useStore } from './store.js'
import { DrivingDock, DrivingHint, Gauge, LapTimer, MiniMap, Notice, Results, StartLights, Tower } from './ui/Driving.jsx'
import Garage from './ui/Garage.jsx'
import Help, { Credit } from './ui/Help.jsx'
import { Loader, SceneBoundary } from './ui/Loader.jsx'
import { LookPanel } from './ui/Look.jsx'
import PhotoMode from './ui/PhotoMode.jsx'
import Settings from './ui/Settings.jsx'
import TopBar from './ui/TopBar.jsx'
import TouchControls from './ui/Touch.jsx'
import Watermark from './ui/Watermark.jsx'
import './App.css'

const PANELS = { look: LookPanel, settings: Settings, help: Help }

/** On-screen pedals for phones and tablets, and for anyone who touches the screen. */
function useTouchDetection() {
  useEffect(() => {
    const found = () => setState({ touch: true })
    if (matchMedia('(pointer: coarse)').matches) found()
    window.addEventListener('touchstart', found, { once: true, passive: true })
    return () => window.removeEventListener('touchstart', found)
  }, [])
}

/** True once the mouse has been still for a while, so the buttons can get out of a driver's way. */
function useIdle(active) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!active) return
    let timer
    const wake = () => {
      setIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIdle(true), 4000)
    }
    const events = ['pointermove', 'pointerdown', 'focusin']
    events.forEach((name) => window.addEventListener(name, wake))
    wake()
    return () => {
      clearTimeout(timer)
      events.forEach((name) => window.removeEventListener(name, wake))
    }
  }, [active])
  return idle && active
}

function Hud() {
  const session = useStore((s) => s.session)
  const driver = useStore((s) => s.driver)
  const finished = useStore((s) => s.race?.phase === 'finished')
  const touch = useStore((s) => s.touch)
  const driving = driver === 'you' && !finished
  if (session === 'garage')
    return (
      <>
        <TopBar />
        <Garage />
        <Credit />
      </>
    )
  return (
    <>
      <TopBar />
      {session === 'race' ? <Tower /> : <LapTimer />}
      <MiniMap />
      <StartLights />
      <Notice />
      <Gauge />
      {driving && !touch && <DrivingHint />}
      {driving && touch && <TouchControls />}
      {finished ? <Results /> : <DrivingDock />}
    </>
  )
}

export default function App() {
  const hud = useStore((s) => s.hud)
  const photo = useStore((s) => s.photo)
  const panel = useStore((s) => s.panel)
  const session = useStore((s) => s.session)
  const fade = useStore((s) => s.fade)
  const driving = useStore((s) => s.driver === 'you' && s.session !== 'garage')
  const touch = useStore((s) => s.touch)
  const idle = useIdle(driving && !touch && !panel && !photo)
  useEffect(() => listenForInput(), [])
  useTouchDetection()
  const OpenPanel = PANELS[panel]
  return (
    <div className="app" data-session={session} data-pedals={(driving && touch && !photo) || undefined} data-touch={touch || undefined} data-idle={idle || undefined}>
      <SceneBoundary>
        <Experience />
      </SceneBoundary>
      {photo ? <PhotoMode /> : hud ? <Hud /> : <p className="hud-hint">Press H to bring the controls back</p>}
      {hud && !photo && <Watermark />}
      {OpenPanel && !photo && <OpenPanel />}
      <div className={`fade ${fade ? 'fade--on' : ''}`} />
      <Loader />
    </div>
  )
}
