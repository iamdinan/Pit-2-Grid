// What each quality level turns on. `scale` in the pipeline then trims resolution further
// if the frame rate still drops.
export const QUALITY = {
  low: { dpr: 0.85, samples: 0, bloom: false, blur: false, reflect: 0, shadow: 1024, trees: 360, crowd: 0.45, particles: 160 },
  medium: { dpr: 1, samples: 4, bloom: true, blur: true, reflect: 384, shadow: 2048, trees: 800, crowd: 0.8, particles: 320 },
  high: { dpr: 2, samples: 4, bloom: true, blur: true, reflect: 896, shadow: 4096, trees: 1300, crowd: 1, particles: 520 },
}

/** Resolution scale in use. Lowered while the frame rate is poor. */
export const adaptive = { enabled: true, scale: 1 }

/** Starting point when quality is on auto: phones and integrated graphics begin at medium. */
export function guessLevel(gl) {
  const info = gl.getContext().getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  if (/SwiftShader|llvmpipe|Software|Basic Render/i.test(name)) return 'low'
  if (/NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Arc|Apple M/i.test(name)) return 'high'
  return 'medium'
}
