import { useEffect, useId, useRef } from 'react'
import { setState } from '../store.js'
import Icon from './Icon.jsx'

/** Pick one of a few options. Real radio buttons underneath, so arrow keys and screen readers work. */
export function Choice({ label, value, options, onChange, className = '' }) {
  const name = useId()
  return (
    <fieldset className={`choice ${className}`}>
      <legend>{label}</legend>
      <div className="choice__row">
        {options.map((option) => (
          <label key={option.value} className="choice__option">
            <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
            <span>
              {option.label}
              {option.note && <small>{option.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Switch({ label, note, checked, onChange }) {
  return (
    <label className="switch">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  )
}

/** Square button with an icon. Its name shows on hover and on keyboard focus. */
export function IconButton({ icon, label, shortcut, pressed, onClick, className = '' }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} />
      <span className="tip" aria-hidden="true">
        {label}
        {shortcut && <kbd>{shortcut}</kbd>}
      </span>
    </button>
  )
}

/** Button for the driving dock: icon, words, and its key. On small screens only the icon shows. */
export function DockButton({ icon, label, detail, shortcut, onClick, className = '' }) {
  return (
    <button type="button" className={`dock-button ${className}`} aria-label={detail ? `${label}: ${detail}` : label} onClick={onClick}>
      <Icon name={icon} />
      <span className="dock-button__text">{detail ?? label}</span>
      {shortcut && <kbd>{shortcut}</kbd>}
    </button>
  )
}

/** Side panel. Takes keyboard focus when it opens and gives it back when it closes. */
export function Panel({ title, className = '', children }) {
  const panel = useRef(null)
  const id = useId()
  useEffect(() => {
    const before = document.activeElement
    panel.current.focus({ preventScroll: true })
    return () => before instanceof HTMLElement && before.isConnected && before.focus({ preventScroll: true })
  }, [])
  return (
    <section ref={panel} className={`panel ${className}`} role="dialog" aria-labelledby={id} tabIndex={-1}>
      <header className="panel__head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon-button" aria-label={`Close ${title.toLowerCase()}`} onClick={() => setState({ panel: null })}>
          <Icon name="close" />
        </button>
      </header>
      <div className="panel__body">{children}</div>
    </section>
  )
}
