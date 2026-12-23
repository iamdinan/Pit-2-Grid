import { useEffect, useRef, useState } from 'react'

/** Runs `draw` up to `hz` times a second. It writes to the page through refs, so React never re-renders. */
export function useLive(draw, hz = 60) {
  const latest = useRef(draw)
  useEffect(() => {
    latest.current = draw
  })
  useEffect(() => {
    let frame
    let last = 0
    const loop = (time) => {
      frame = requestAnimationFrame(loop)
      if (time - last < 1000 / hz - 4) return
      last = time
      latest.current()
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [hz])
}

/** A value read from the simulation a few times a second. Re-renders only when it has changed. */
export function useSnapshot(read, hz = 5) {
  const [value, setValue] = useState(read)
  useLive(() => {
    const next = read()
    setValue((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
  }, hz)
  return value
}

/** Change an element's text only when it is different, which saves the browser some layout. */
export function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text
}
