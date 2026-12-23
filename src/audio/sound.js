import workletUrl from './engineWorklet.js?url&no-inline'

const SPEED_OF_SOUND = 343
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/** Everything you hear, made live with Web Audio. There are no recordings to download. */
class Sound {
  constructor() {
    this.context = null
    this.loading = null
    this.last = new Map()
  }

  /** Browsers only allow sound after a click or key press, so this is called from one. */
  start() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume()
      return this.loading
    }
    const Context = window.AudioContext ?? window.webkitAudioContext
    if (!Context) return null
    this.context = new Context({ latencyHint: 'interactive' })
    this.loading = this.build().catch((error) => {
      console.warn('Sound is unavailable:', error)
      this.failed = true
    })
    return this.loading
  }

  async build() {
    const c = this.context
    this.master = c.createGain()
    this.master.gain.value = 0
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.ratio.value = 8
    limiter.attack.value = 0.004
    limiter.release.value = 0.18
    this.master.connect(limiter).connect(c.destination)

    // two seconds of white noise feeds wind, rain, tyres and the crowd
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buffer
    const hiss = (type, frequency, q = 0.7) => {
      const source = c.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const filter = c.createBiquadFilter()
      filter.type = type
      filter.frequency.value = frequency
      filter.Q.value = q
      const gain = c.createGain()
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(this.master)
      source.start(0, Math.random() * 2)
      return { filter, gain }
    }
    this.wind = hiss('lowpass', 420)
    this.rain = hiss('highpass', 2600)
    this.squeal = hiss('bandpass', 880, 9)
    this.scrub = hiss('lowpass', 300)
    this.crowd = hiss('bandpass', 700, 0.9)

    await c.audioWorklet.addModule(workletUrl)
    const engine = () => {
      const node = new AudioWorkletNode(c, 'v10-engine', { numberOfInputs: 0, outputChannelCount: [2] })
      const tone = c.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = 9000
      const pan = c.createStereoPanner()
      node.connect(tone).connect(pan).connect(this.master)
      const at = (name) => node.parameters.get(name)
      return { rpm: at('rpm'), throttle: at('throttle'), level: at('level'), tone: tone.frequency, pan: pan.pan }
    }
    this.engine = engine()
    this.others = [engine(), engine()]
    this.ready = true
  }

  /** Glide a parameter, skipping values that have not really changed. */
  set(param, value, time = 0.03) {
    const before = this.last.get(param)
    if (before !== undefined && Math.abs(before - value) < Math.abs(value) * 0.002 + 1e-5) return
    this.last.set(param, value)
    param.setTargetAtTime(value, this.context.currentTime, time)
  }

  volume(value) {
    if (this.ready) this.set(this.master.gain, value, 0.06)
  }

  /** How a source sounds from the camera: quieter, duller and shifted in pitch with distance and speed. */
  hear(source, ear) {
    const dx = source.x - ear.x
    const dy = 0.5 - ear.y
    const dz = source.z - ear.z
    const distance = Math.max(Math.hypot(dx, dy, dz), 0.5)
    const closing = ((ear.vx - source.vx) * dx + (ear.vz - source.vz) * dz) / distance
    const side = (dx * ear.rightX + dz * ear.rightZ) / distance
    return {
      gain: 1 / (1 + (distance / 9) ** 1.35),
      doppler: clamp((SPEED_OF_SOUND + closing) / SPEED_OF_SOUND, 0.7, 1.4),
      pan: clamp(side, -1, 1) * Math.min(1, distance / 12) * 0.75,
      dull: clamp(15000 / (1 + distance / 70), 900, 15000),
    }
  }

  voice(engine, car, ear, loud) {
    const h = this.hear(car, ear)
    this.set(engine.rpm, car.rpm * h.doppler, 0.018)
    this.set(engine.throttle, car.throttle ?? 0, 0.03)
    this.set(engine.level, h.gain * loud, 0.05)
    this.set(engine.tone, h.dull, 0.05)
    this.set(engine.pan, h.pan, 0.05)
  }

  update({ car, rivals, ear, running, wet, riding, crowd }) {
    if (!this.ready) return
    this.voice(this.engine, car, ear, running ? (riding ? 0.62 : 0.85) : 0)

    const near = rivals
      .map((rival) => ({ rival, d: Math.hypot(rival.x - ear.x, rival.z - ear.z) }))
      .sort((a, b) => a.d - b.d)
    this.others.forEach((engine, i) => {
      if (near[i] && running) this.voice(engine, near[i].rival, ear, 0.75)
      else this.set(engine.level, 0, 0.1)
    })

    const speed = car.speed
    const h = this.hear(car, ear)
    this.set(this.wind.gain.gain, riding ? Math.min(0.5, (speed / 90) ** 2 * 0.42) : 0, 0.1)
    this.set(this.wind.filter.frequency, 300 + speed * 11, 0.1)
    this.set(this.rain.gain.gain, wet * 0.05, 0.4)
    const skid = car.surface.drag > 1 ? 0 : Math.max(car.slide - 0.15, (car.wheelspin - 0.2) * 0.8, car.locking * 0.7, 0)
    this.set(this.squeal.gain.gain, Math.min(1, skid) * 1.5 * h.gain * (1 - wet * 0.8), 0.04)
    this.set(this.squeal.filter.frequency, 760 + speed * 3 + car.slide * 160, 0.05)
    this.set(this.scrub.gain.gain, (car.bump * 0.9 + wet * Math.min(speed / 80, 1) * 0.2) * h.gain, 0.05)
    this.set(this.crowd.gain.gain, crowd * 0.07, 0.4)
  }

  beep(frequency, length = 0.16, gain = 0.16, type = 'square') {
    if (!this.ready) return
    const c = this.context
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.value = frequency
    g.gain.setValueAtTime(gain, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + length)
    o.connect(g).connect(this.master)
    o.start()
    o.stop(c.currentTime + length)
  }

  thump(strength) {
    if (!this.ready) return
    const c = this.context
    const source = c.createBufferSource()
    source.buffer = this.noise
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1800 * strength + 400, c.currentTime)
    filter.frequency.exponentialRampToValueAtTime(90, c.currentTime + 0.3)
    const g = c.createGain()
    g.gain.setValueAtTime(0.9 * strength + 0.12, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35)
    source.connect(filter).connect(g).connect(this.master)
    source.start(0, Math.random())
    source.stop(c.currentTime + 0.4)
  }

  pause(hidden) {
    if (!this.context) return
    if (hidden) this.context.suspend()
    else this.context.resume()
  }
}

export const sound = new Sound()
