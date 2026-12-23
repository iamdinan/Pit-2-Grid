import { lap, LAP_N, GARAGE, PIT_LANE_X } from '../sim/track.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Metres from a point to the centre of the circuit (to within a couple of metres). */
export function distanceToTrack(x, z) {
  let best = Infinity
  for (let i = 0; i < LAP_N; i += 4) best = Math.min(best, (lap.x[i] - x) ** 2 + (lap.z[i] - z) ** 2)
  return Math.sqrt(best)
}

function hills(x, z) {
  const wave = (sx, sz, px, pz) => Math.sin(x * sx + px) * Math.cos(z * sz + pz)
  return (
    0.5 + 0.28 * wave(0.0043, 0.0037, 0.6, 1.9) + 0.18 * wave(0.0097, 0.0081, 2.1, 0.4) +
    0.09 * wave(0.021, 0.019, 1.2, 3.1) + 0.05 * wave(0.043, 0.039, 4.2, 0.9)
  )
}

/** Terrain height: just below the circuit near the track, rolling hills further out. */
export function heightAt(x, z, dist = distanceToTrack(x, z)) {
  const pit = Math.max(
    smooth(70, 0, Math.max(PIT_LANE_X[0] - 60 - x, x - PIT_LANE_X[1] - 110, 0)) * smooth(-150, -90, z) * smooth(40, 0, z),
    0,
  )
  const rise = smooth(48, 620, dist) * (1 - pit)
  const near = smooth(44, 90, dist) * (1 - pit)
  return -0.1 + near * 2.2 * hills(x * 3, z * 3) + rise * 105 * hills(x, z) ** 1.6
}

/** True where scenery must stay clear: pit complex and the main grandstands. */
export const inBuiltUpArea = (x, z) =>
  (z < -8 && z > GARAGE.frontZ - GARAGE.depth - 30 && x > -290 && x < 310) || (z > 10 && z < 62 && x > -235 && x < 190)
