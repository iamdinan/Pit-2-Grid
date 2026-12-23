import * as THREE from 'three'
import { makeRng } from '../sim/track.js'

function canvasTexture(w, h, draw, { repeat = true, nearest = false, srgb = true } = {}) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (nearest) t.magFilter = t.minFilter = THREE.NearestFilter
  else t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}

const once = (make) => {
  let value
  return () => (value ??= make())
}

export const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', sans-serif"

/**
 * Tileable noise shared by the ground, clouds and puddles.
 * R: soft fractal noise, G: fine grain, B: broad patches, A: a second fractal layer.
 */
export const getNoise = once(() => {
  const size = 256
  const rand = makeRng(77)
  const layer = (cells) => {
    const grid = Float32Array.from({ length: cells * cells }, rand)
    const at = (x, y) => grid[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)]
    const ease = (t) => t * t * (3 - 2 * t)
    return (px, py) => {
      const x = (px / size) * cells
      const y = (py / size) * cells
      const ix = Math.floor(x)
      const iy = Math.floor(y)
      const fx = ease(x - ix)
      const fy = ease(y - iy)
      return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy
    }
  }
  const fractal = (first, octaves) => {
    const layers = Array.from({ length: octaves }, (_, i) => layer(first * 2 ** i))
    return (x, y) => {
      let sum = 0
      let weight = 0
      layers.forEach((l, i) => {
        sum += l(x, y) / 2 ** i
        weight += 1 / 2 ** i
      })
      return sum / weight
    }
  }
  const r = fractal(6, 5)
  const b = fractal(3, 3)
  const a = fractal(5, 5)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      // stretch the middle of the range, fractal noise rarely reaches 0 or 1
      const push = (v) => Math.max(0, Math.min(255, ((v - 0.5) * 1.9 + 0.5) * 255))
      data[i] = push(r(x, y))
      data[i + 1] = rand() * 255
      data[i + 2] = push(b(x, y))
      data[i + 3] = push(a(x, y))
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
})

const SPONSORS = [
  ['APEX', '#0b3d91', '#ffffff'],
  ['NOVA TYRES', '#f2f2f0', '#c8102e'],
  ['VELOCITA', '#c8102e', '#ffffff'],
  ['TURBO OIL', '#f6b400', '#1a1a1a'],
  ['CHRONO', '#15181d', '#f2f2f0'],
  ['GRIDLINE', '#0f7a4a', '#ffffff'],
  ['RACE FUEL', '#f2f2f0', '#0b3d91'],
  ['PIT 07', '#e10600', '#ffffff'],
]

/** A row of eight sponsor boards, 6 m wide and 1 m tall each. */
export const getBoards = once(() =>
  canvasTexture(4096, 96, (ctx, w, h) => {
    const seg = w / SPONSORS.length
    SPONSORS.forEach(([word, back, ink], i) => {
      ctx.fillStyle = back
      ctx.fillRect(i * seg, 0, seg, h)
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(i * seg, 0, 3, h)
      ctx.fillStyle = ink
      let size = 74
      do ctx.font = `italic 800 ${size--}px ${FONT}`
      while (ctx.measureText(word).width > seg - 60)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(word, i * seg + seg / 2, h / 2 + 4)
    })
  }),
)
export const BOARD_LENGTH = 48 // metres covered by one repeat

export const getKerb = once(() =>
  canvasTexture(
    2,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#c9201b'
      ctx.fillRect(0, 0, w, h / 2)
      ctx.fillStyle = '#e8e6e1'
      ctx.fillRect(0, h / 2, w, h / 2)
    },
    { repeat: true },
  ),
)

export const getChecker = once(() =>
  canvasTexture(
    16,
    4,
    (ctx, w, h) => {
      for (let x = 0; x < w; x++)
        for (let y = 0; y < h; y++) {
          ctx.fillStyle = (x + y) % 2 ? '#141414' : '#ededea'
          ctx.fillRect(x, y, 1, 1)
        }
    },
    { nearest: true, repeat: false },
  ),
)

export const getTyreWall = once(() =>
  canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#08090a'
    ctx.fillRect(0, 0, w, h)
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 4; col++) {
        const x = col * 64 + 32
        const y = row * 32
        const g = ctx.createLinearGradient(x - 32, 0, x + 32, 0)
        const paint = col === 1 ? ['#5a0d0a', '#d2201a'] : col === 3 ? ['#6b6a66', '#e6e4de'] : ['#0a0b0c', '#2c2f33']
        g.addColorStop(0, paint[0])
        g.addColorStop(0.45, paint[1])
        g.addColorStop(1, paint[0])
        ctx.fillStyle = g
        ctx.fillRect(x - 31, y + 2, 62, 27)
      }
  }),
)

export const getFence = once(() =>
  canvasTexture(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(205,212,220,0.9)'
    ctx.lineWidth = 2
    ctx.strokeRect(0, 0, w, h)
  }),
)

/** Soft round dot for glows, smoke and tree shadows. */
export const getGlow = once(() =>
  canvasTexture(
    128,
    128,
    (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
      // drops away quickly: a slow fade would show up as a flat disc against a dark sky
      for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `rgba(255,255,255,${(Math.exp((-i / 12) * 7) * (1 - i / 12)).toFixed(4)})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, w)
    },
    { repeat: false, srgb: false },
  ),
)

/** Blurred outline of the car as seen from below: a cheap, always-correct contact shadow. */
export const getCarShadow = once(() =>
  canvasTexture(
    256,
    512,
    (ctx, w, h) => {
      const m = 512 / 6.4 // pixels per metre, the plane is 3.2 x 6.4 m
      const rect = (cx, cz, sx, sz, alpha) => {
        ctx.fillStyle = `rgba(0,0,0,${alpha})`
        ctx.fillRect(w / 2 + (cx - sx / 2) * m, h / 2 - (cz + sz / 2) * m, sx * m, sz * m)
      }
      ctx.filter = 'blur(16px)'
      rect(0, -0.3, 1.25, 3.6, 0.9)
      rect(0, 1.75, 0.5, 1.2, 0.8)
      rect(0, 2.05, 1.7, 0.45, 0.65)
      rect(0, -2, 1.2, 0.5, 0.6)
      ctx.filter = 'blur(6px)'
      for (const side of [-1, 1]) {
        rect(side * 0.87, 1.24, 0.3, 0.42, 1)
        rect(side * 0.84, -1.66, 0.42, 0.46, 1)
      }
    },
    { repeat: false },
  ),
)

export function signTexture(w, h, text, { back = '#121418', ink = '#ffffff', stripe = '#e10600', size = 0.55 } = {}) {
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = back
      ctx.fillRect(0, 0, w, h)
      if (stripe) {
        ctx.fillStyle = stripe
        ctx.fillRect(0, h * 0.9, w, h * 0.1)
      }
      ctx.fillStyle = ink
      ctx.font = `italic 800 ${h * size}px ${FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h * (stripe ? 0.48 : 0.54))
    },
    { repeat: false },
  )
}

export { canvasTexture }
