import { useState } from 'react'
import { takePhoto } from '../scene/shared.js'
import { togglePhoto } from '../sim/input.js'
import { useStore } from '../store.js'
import Icon from './Icon.jsx'
import { DockButton } from './controls.jsx'

export default function PhotoMode() {
  const [saved, setSaved] = useState(null)
  const touch = useStore((s) => s.touch)
  const help = touch ? 'Drag to look around, pinch to zoom.' : 'Drag to look around, scroll to zoom, right-drag to move.'
  const save = async () => {
    const blob = await takePhoto()
    if (!blob) return setSaved('The photo could not be saved')
    const url = URL.createObjectURL(blob)
    const name = `mclaren-mp4-5-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`
    Object.assign(document.createElement('a'), { href: url, download: name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setSaved(`Saved ${name}`)
  }
  return (
    <div className="photo">
      <p role="status">{saved ?? help}</p>
      <div className="dock">
        <button type="button" className="go go--small" onClick={save}>
          <Icon name="save" />
          <span>Save photo</span>
        </button>
        <DockButton icon="close" label="Leave photo mode" shortcut="P" onClick={togglePhoto} />
      </div>
    </div>
  )
}
