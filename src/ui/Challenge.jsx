import { useState } from 'react'
import { challengeLink } from '../sim/challenge.js'
import { formatTime } from '../sim/timing.js'
import { getState } from '../store.js'
import Icon from './Icon.jsx'

/** Phones open their own share sheet. Everywhere else the link is copied. */
async function send(time) {
  const url = challengeLink(time, location.origin + import.meta.env.BASE_URL)
  const text = `I lapped Pit to Grid in ${formatTime(time)}. Can you beat it?`
  try {
    if (getState().touch && navigator.share) {
      await navigator.share({ title: 'Pit to Grid', text, url })
      return null
    }
    await navigator.clipboard.writeText(`${text} ${url}`)
    return { copied: true }
  } catch (error) {
    return error.name === 'AbortError' ? null : { url } // closed the share sheet, or copying is blocked
  }
}

/** Sends your best lap to someone as a link that opens the game with that time to beat. */
export function ShareLap({ time, showTime = false }) {
  const [result, setResult] = useState(null)
  const share = async () => {
    const next = await send(time)
    setResult(next)
    if (next?.copied) setTimeout(() => setResult(null), 3000)
  }
  return (
    <div className="share">
      <button type="button" className="dock-button" onClick={share}>
        <Icon name="share" />
        <span role="status">{result?.copied ? 'Link copied' : showTime ? `Challenge a friend to beat ${formatTime(time)}` : 'Challenge a friend'}</span>
      </button>
      {result?.url && <input type="text" readOnly value={result.url} aria-label="Link to copy" onFocus={(event) => event.target.select()} />}
    </div>
  )
}
