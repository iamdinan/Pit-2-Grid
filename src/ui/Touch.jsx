import { useEffect, useRef } from 'react'
import { touch } from '../sim/input.js'

const TRAVEL = 62 // pixels of thumb movement for full lock

function SteerPad() {
  const knob = useRef(null)
  const start = useRef(null)
  const steer = (value) => {
    touch.steer = value
    knob.current.style.transform = `translateX(${value * TRAVEL}px)`
  }
  const end = () => {
    start.current = null
    steer(0)
  }
  return (
    <div
      className="steer" aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = event.clientX
      }}
      onPointerMove={(event) => {
        if (start.current === null) return
        const x = Math.max(-1, Math.min(1, (event.clientX - start.current) / TRAVEL))
        steer(Math.sign(x) * Math.abs(x) ** 1.35) // finer control near the centre
      }}
      onPointerUp={end} onPointerCancel={end}
    >
      <i ref={knob} />
    </div>
  )
}

function Pedal({ name, label }) {
  const press = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.dataset.on = true
    touch[name] = 1
  }
  const release = (event) => {
    delete event.currentTarget.dataset.on
    touch[name] = 0
  }
  return (
    <button type="button" tabIndex={-1} className={`pedal pedal--${name}`} onPointerDown={press} onPointerUp={release} onPointerCancel={release} onContextMenu={(event) => event.preventDefault()}>
      {label}
    </button>
  )
}

export default function TouchControls() {
  useEffect(() => () => Object.assign(touch, { throttle: 0, brake: 0, steer: 0 }), [])
  return (
    <div className="touch">
      <SteerPad />
      <div className="touch__pedals">
        <Pedal name="brake" label="Brake" />
        <Pedal name="throttle" label="Go" />
      </div>
    </div>
  )
}
