import { getState, setState } from '../store.js'

// Browsers that can install the game say so with this event, and let the page ask once per event.
// It can come early, so this has to be listening before the interface is up.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault() // no banner of the browser's own; the toolbar gets a button instead
  setState({ installer: event })
})
window.addEventListener('appinstalled', () => setState({ installer: null }))

export function install() {
  const { installer } = getState()
  setState({ installer: null })
  installer?.prompt()
}
