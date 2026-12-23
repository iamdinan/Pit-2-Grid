import { Component, useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { useStore } from '../store.js'
import { Brand } from './TopBar.jsx'

/** The five start lights come on as the car loads, and go out when it is ready. */
export function Loader() {
  const ready = useStore((s) => s.ready)
  const { progress } = useProgress()
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setGone(true), 900)
    return () => clearTimeout(timer)
  }, [ready])
  if (gone) return null
  const lit = ready ? 0 : Math.min(5, 1 + Math.floor(progress / 22))
  return (
    <div className={`loader ${ready ? 'loader--done' : ''}`} role="status" aria-label={ready ? 'Ready' : 'Loading'}>
      <Brand />
      <div className="lights">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= lit ? 'on' : ''} />)}</div>
      <p>{ready ? 'Go' : 'Warming up tyres'}</p>
    </div>
  )
}

export class SceneBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    const noWebGL = /webgl/i.test(this.state.error.message)
    return (
      <div className="loader" role="alert">
        <Brand />
        <h2>{noWebGL ? 'This browser can’t show 3D graphics' : 'The car didn’t load'}</h2>
        <p>{noWebGL ? 'Turn on hardware acceleration in the browser’s settings, or try a different browser.' : 'Check your connection, then try again.'}</p>
        <button type="button" className="go go--small" onClick={() => location.reload()}><span>Try again</span></button>
      </div>
    )
  }
}
