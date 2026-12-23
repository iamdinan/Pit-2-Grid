// A lap time to beat, carried in the page's address: ?beat=46812 is 46.812 seconds.

const SHORTEST = 20_000
const LONGEST = 600_000
const toMs = (seconds) => Math.round(seconds * 1000)

/** The time to beat in thousandths of a second, or null when the address has none that makes sense. */
export function readChallenge(search = '') {
  const text = new URLSearchParams(search).get('beat') ?? ''
  const ms = /^\d{5,6}$/.test(text) ? Number(text) : 0
  return ms >= SHORTEST && ms <= LONGEST ? ms : null
}

export function challengeLink(seconds, base) {
  const url = new URL(base)
  url.search = `?beat=${toMs(seconds)}`
  return url.href
}

/** Compared in whole thousandths, as they are shown, so matching a time does not count as beating it. */
export const beats = (seconds, challenge) => challenge !== null && seconds !== null && toMs(seconds) < challenge
