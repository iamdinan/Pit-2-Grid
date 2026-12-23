import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beats, challengeLink, readChallenge } from '../src/sim/challenge.js'

test('a lap time survives the trip through a link', () => {
  const link = challengeLink(46.8124, 'https://example.com/game/')
  assert.equal(link, 'https://example.com/game/?beat=46812')
  assert.equal(readChallenge(new URL(link).search), 46812)
})

test('addresses without a sensible time are ignored', () => {
  for (const search of [undefined, '', '?beat=', '?beat=fast', '?beat=-46812', '?beat=46.812', '?beat=1000', '?beat=19999', '?beat=999999', '?beat=1e5', '?beat=<b>1</b>'])
    assert.equal(readChallenge(search), null, String(search))
})

test('only a faster lap beats a challenge', () => {
  assert.ok(beats(46.811, 46812))
  assert.ok(!beats(46.8122, 46812), 'the same time as shown is not faster')
  assert.ok(!beats(50, 46812))
  assert.ok(!beats(null, 46812), 'no lap yet')
  assert.ok(!beats(40, null), 'no challenge')
})
