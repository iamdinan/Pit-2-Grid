/* global registerProcessor, sampleRate, AudioWorkletProcessor */
// Synthesises a V10 one firing pulse at a time. Ten cylinders fire evenly over two crank turns, so
// at 13,000 rpm there are 1,083 pulses a second; small differences between cylinders give the
// rasp underneath the scream. Each bank of five runs through its own exhaust pipe (a short
// feedback delay), one to each ear.

const CYLINDERS = 10

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'level', defaultValue: 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' },
    ]
  }

  constructor() {
    super()
    this.phase = 0
    this.rpm = 0
    this.throttle = 0
    this.level = 0
    this.firing = -1
    this.pop = 0
    this.trim = Array.from({ length: CYLINDERS }, (_, i) => 1 + 0.16 * Math.sin(i * 2.4 + 0.7))
    this.pipes = [0.00236, 0.00271].map((seconds) => ({ line: new Float32Array(2048), at: 0, delay: seconds * sampleRate, low: 0, body: 0, out: 0, dc: 0 }))
    this.noise = 0
  }

  process(_, outputs, parameters) {
    const [left, right] = outputs[0]
    const rpm = parameters.rpm[0]
    const throttle = parameters.throttle[0]
    const level = parameters.level[0]
    if (level < 0.0005 && this.level < 0.0005) return true

    for (let n = 0; n < left.length; n++) {
      this.rpm += (rpm - this.rpm) * 0.0009
      this.throttle += (throttle - this.throttle) * 0.0025
      this.level += (level - this.level) * 0.001
      this.phase += this.rpm / 120 / sampleRate // one cycle is two turns of the crank
      if (this.phase >= 1) this.phase -= 1

      const position = this.phase * CYLINDERS
      const cylinder = Math.floor(position) % CYLINDERS
      const since = position - Math.floor(position)
      if (cylinder !== this.firing) {
        this.firing = cylinder
        // unburnt fuel popping in the exhaust when the throttle is shut at high revs
        if (this.throttle < 0.12 && this.rpm > 7000 && Math.random() < 0.035) this.pop = 1
      }
      this.pop *= 0.9975
      this.noise = this.noise * 0.55 + (Math.random() * 2 - 1) * 0.45

      const load = 0.3 + 0.7 * this.throttle
      const edge = 5 + 5 * this.throttle // sharper pulses on power
      const pulse = Math.exp(-since * edge) * Math.min(1, since * 14) * this.trim[cylinder]
      const fire = pulse * load * (1 + this.noise * (0.35 + this.pop * 2.6)) + this.pop * this.noise * 0.5

      for (let bank = 0; bank < 2; bank++) {
        const pipe = this.pipes[bank]
        const input = (cylinder & 1) === bank ? fire : fire * 0.24
        let read = pipe.at - pipe.delay
        if (read < 0) read += 2048
        const i = Math.floor(read)
        const f = read - i
        const echo = pipe.line[i] * (1 - f) + pipe.line[(i + 1) & 2047] * f
        pipe.low += (echo - pipe.low) * 0.42
        pipe.line[pipe.at] = input - pipe.low * 0.62
        pipe.at = (pipe.at + 1) & 2047
        const raw = pipe.line[pipe.at === 0 ? 2047 : pipe.at - 1] + echo * 0.5
        // centre the wave, then let it clip softly: louder means harsher
        pipe.dc += (raw - pipe.dc) * 0.0012
        const drive = Math.tanh((raw - pipe.dc) * (1.5 + 2.4 * this.throttle))
        const open = 0.16 + 0.44 * this.throttle * Math.min(1, this.rpm / 12000)
        pipe.out += (drive - pipe.out) * open
        pipe.body += (drive - pipe.body) * 0.035 // low end
        ;(bank ? right : left)[n] = (pipe.out * 0.62 + pipe.body * 0.55) * this.level
      }
    }
    return true
  }
}

registerProcessor('v10-engine', EngineProcessor)
