import {
  WHEELBASE, FRONT_AXLE_Z, REAR_AXLE_Z, FRONT_WHEEL_RADIUS, REAR_WHEEL_RADIUS,
  POWER_PER_KG, DRAG, gripAccel, RPM, GEAR_TOP, SHIFT_TIME,
} from './carSpec.js'
import { locate, surfaceAt, wallSegments, WET_GRIP } from './track.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const damp = (rate, h) => 1 - Math.exp(-rate * h)

const BODY_RADIUS = 0.95
const BODY_POINTS = [1.45, 0, -1.45] // circles along the car used for contact
const LATERAL_STIFFNESS = 13 // how sharply the tyres resist sideways motion
const PIT_LIMIT = 80 / 3.6

// ---------- walls in a coarse grid, so each car only tests the few that are close

const CELL = 16
const grid = new Map()
const cellKey = (cx, cz) => cx * 4096 + cz
for (const seg of wallSegments) {
  const [ax, az, bx, bz] = seg
  for (let cx = Math.floor((Math.min(ax, bx) - 3) / CELL); cx <= Math.floor((Math.max(ax, bx) + 3) / CELL); cx++)
    for (let cz = Math.floor((Math.min(az, bz) - 3) / CELL); cz <= Math.floor((Math.max(az, bz) + 3) / CELL); cz++) {
      const key = cellKey(cx, cz)
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key).push(seg)
    }
}

/** One car: position, velocity and drivetrain, moved by throttle, brake and steering inputs. */
export class Vehicle {
  constructor({ power = 1, grip = 1 } = {}) {
    this.power = power
    this.gripFactor = grip
    this.input = { throttle: 0, brake: 0, steer: 0 }
    this.aids = true
    this.autoShift = true
    this.canReverse = false
    this.pitLimiter = false
    this.listener = null // (type, strength) => void
    this.where = { i: -1, s: 0, lat: 0 }
    this.reset(0, 0, 0)
  }

  /** Heading 0 faces +Z and grows to the left, matching three.js rotation.y. */
  reset(x, z, heading) {
    this.x = x
    this.z = z
    this.heading = heading
    this.vx = 0
    this.vz = 0
    this.yawRate = 0
    this.steerAngle = 0
    this.forwardSpeed = 0
    this.lateralSpeed = 0
    this.accel = 0
    this.lateralAccel = 0
    this.gear = 1
    this.rpm = RPM.idle
    this.shiftTimer = 0
    this.slide = 0 // 0..1, how far past the tyres' grip the car is
    this.wheelspin = 0
    this.locking = 0
    this.brakeHeat = 0
    this.impact = 0 // recent hit strength, fades out; drives camera shake
    this.bump = 0
    this.frontSpin = 0
    this.rearSpin = 0
    this.distance = 0
    this.offTrack = false
    this.locateFresh()
  }

  /** Set the car moving straight ahead, in the right gear. */
  roll(speed) {
    this.vx = Math.sin(this.heading) * speed
    this.vz = Math.cos(this.heading) * speed
    this.forwardSpeed = speed
    this.gear = 1 + GEAR_TOP.findIndex((top) => (speed / top) * 13000 < RPM.shiftUp)
    this.rpm = (speed / GEAR_TOP[this.gear - 1]) * 13000
  }

  locateFresh() {
    locate(this.x, this.z, -1, this.where)
    this.surface = surfaceAt(this.where.i, this.where.lat, this.x, this.z)
  }

  get speed() {
    return Math.hypot(this.vx, this.vz)
  }

  /** Largest steering angle (rad) the front tyres can use at the current speed. */
  maxSteer(grip) {
    const v2 = Math.max(this.forwardSpeed ** 2, 1)
    return Math.min(0.38, Math.atan((WHEELBASE * grip) / v2) * (this.aids ? 1.02 : 1.35))
  }

  gripLimit(wet) {
    return gripAccel(this.speed) * this.surface.grip * this.gripFactor * (wet ? WET_GRIP : 1)
  }

  shift(direction) {
    const next = clamp(this.gear + direction, 1, 6)
    if (next === this.gear || this.shiftTimer > 0) return
    if (direction < 0 && (this.forwardSpeed / GEAR_TOP[next - 1]) * 13000 > RPM.limit + 600) return // would over-rev
    this.gear = next
    this.shiftTimer = SHIFT_TIME
    this.listener?.(direction > 0 ? 'shiftUp' : 'shiftDown', 1)
  }

  updateGearbox(h, throttle) {
    this.shiftTimer = Math.max(0, this.shiftTimer - h)
    const v = Math.abs(this.forwardSpeed)
    const rpmIn = (gear) => (v / GEAR_TOP[gear - 1]) * 13000
    if (this.autoShift && this.shiftTimer === 0 && this.forwardSpeed > 0) {
      if (this.gear < 6 && rpmIn(this.gear) > RPM.shiftUp) this.shift(1)
      else if (this.gear > 1 && rpmIn(this.gear - 1) < (throttle > 0.5 ? RPM.shiftDown : RPM.shiftDown + 1500)) this.shift(-1)
    }
    // the clutch slips at low speed, so revs follow the throttle until the wheels catch up
    const clutch = RPM.idle + throttle * 4200
    const target = Math.max(rpmIn(this.gear), clutch) + this.wheelspin * 1800
    this.rpm += (Math.min(target, RPM.limit) - this.rpm) * damp(this.shiftTimer > 0 ? 30 : 18, h)
  }

  step(h, wet = false) {
    const { input } = this
    const forward = this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading)

    // ---- surface under the car
    locate(this.x, this.z, this.where.i, this.where)
    this.surface = surfaceAt(this.where.i, this.where.lat, this.x, this.z)
    const grip = this.gripLimit(wet)

    // ---- pedals; holding the brake at a standstill selects reverse
    let { throttle, brake } = input
    let reverse = 0
    if (this.canReverse && forward < 0.6 && brake > 0.1 && throttle < 0.1) {
      reverse = brake
      brake = 0
    } else if (forward < -0.3 && throttle > 0.1) {
      brake = throttle
      throttle = 0
    }
    if (this.pitLimiter && forward > PIT_LIMIT) {
      throttle = 0
      brake = Math.max(brake, clamp((forward - PIT_LIMIT) * 0.25, 0, 1))
    }

    // ---- engine, traction and braking
    this.updateGearbox(h, throttle)
    const curve = clamp(0.3 + 0.75 * (this.rpm / 12500), 0.3, 1) * (this.rpm > RPM.limit - 60 ? 0.2 : 1)
    let drive = this.shiftTimer > 0 ? 0 : (throttle * POWER_PER_KG * this.power * curve) / Math.max(Math.abs(forward), 7)
    const traction = grip * 0.74
    let spin = Math.max(0, drive / traction - 1)
    if (this.aids) spin = Math.min(spin, 0.12)
    drive = Math.min(drive, traction * (this.aids ? 1 : 0.92))
    this.wheelspin += (clamp(spin, 0, 1) - this.wheelspin) * damp(12, h)
    drive -= reverse * (forward > -7 ? 6 : 0)

    const braking = brake * grip * 0.86
    const drag = DRAG * forward * Math.abs(forward) + this.surface.drag * clamp(forward / 4, -1, 1) + (throttle < 0.05 ? 1.1 : 0.15) * clamp(forward, -1, 1)
    let along = drive - drag
    if (braking > 0) along -= Math.sign(forward) * Math.min(braking, Math.abs(forward) / h + Math.abs(along))
    this.locking += ((brake > 0.9 && forward > 6 && !this.aids ? 0.7 : 0) - this.locking) * damp(8, h)

    // ---- steering
    const limit = this.maxSteer(grip)
    const wanted = clamp(input.steer, -1, 1) * limit
    this.steerAngle += clamp(wanted - this.steerAngle, -2.6 * h, 2.6 * h)

    // ---- tyres share grip between braking/accelerating and cornering
    const used = clamp(Math.max(braking * 0.8, Math.abs(drive) * 0.7) / Math.max(grip, 0.1), 0, 1)
    const looseRear = this.aids ? 0 : clamp(this.wheelspin * 0.6, 0, 0.45)
    const lateralGrip = grip * Math.sqrt(1 - (used * 0.82) ** 2) * (1 - looseRear)

    // ---- rotation: follow the front wheels, and settle back in line with travel when sliding
    const slipAngle = Math.abs(forward) > 4 ? Math.atan2(this.lateralSpeed, Math.abs(forward)) : 0
    let yaw = (-forward * Math.tan(this.steerAngle)) / WHEELBASE
    const yawMax = (lateralGrip * 1.12) / Math.max(Math.abs(forward), 3)
    yaw = clamp(yaw, -yawMax, yawMax) * (1 + looseRear * 1.5) - slipAngle * (this.aids ? 2.4 : 1.1)
    this.yawRate += (yaw - this.yawRate) * damp(11, h)
    this.heading += this.yawRate * h

    // ---- integrate in the car's frame
    const fx = Math.sin(this.heading)
    const fz = Math.cos(this.heading)
    const rx = -fz
    const rz = fx
    const side = this.vx * rx + this.vz * rz
    const demand = -side * LATERAL_STIFFNESS
    const lateral = clamp(demand, -lateralGrip, lateralGrip)
    this.slide += (clamp((Math.abs(demand) / Math.max(lateralGrip, 0.1) - 0.98) * 1.2, 0, 1) - this.slide) * damp(14, h)
    this.vx += (fx * along + rx * lateral) * h
    this.vz += (fz * along + rz * lateral) * h
    if (throttle < 0.02 && reverse === 0 && this.speed < 0.25) {
      this.vx *= 0.8
      this.vz *= 0.8
    }
    this.x += this.vx * h
    this.z += this.vz * h

    this.collideWithWalls()

    // ---- values the visuals and sound read
    this.forwardSpeed = this.vx * fx + this.vz * fz
    this.lateralSpeed = this.vx * rx + this.vz * rz
    this.accel += (along - this.accel) * damp(9, h)
    this.lateralAccel += (lateral - this.lateralAccel) * damp(9, h)
    this.throttle = throttle
    this.brake = brake
    this.reversing = this.forwardSpeed < -0.3
    this.brakeHeat = clamp(this.brakeHeat + (brake * Math.abs(this.forwardSpeed) * 0.012 - this.brakeHeat * 0.35) * h, 0, 1)
    this.impact *= Math.exp(-h * 5)
    this.bump = this.surface.bump * clamp(this.speed / 20, 0, 1)
    const spinCap = 34 // rad/s; faster than this the rims strobe on a 60 Hz screen
    this.frontSpin += clamp((this.forwardSpeed / FRONT_WHEEL_RADIUS) * (1 - this.locking), -spinCap, spinCap) * h
    this.rearSpin += clamp((this.forwardSpeed / REAR_WHEEL_RADIUS) * (1 + this.wheelspin), -spinCap, spinCap) * h
    this.distance += this.speed * h
    const a = Math.abs(this.where.lat)
    this.offTrack = a > 9.4 && this.surface.drag > 1
  }

  collideWithWalls() {
    const near = grid.get(cellKey(Math.floor(this.x / CELL), Math.floor(this.z / CELL)))
    if (!near) return
    const fx = Math.sin(this.heading)
    const fz = Math.cos(this.heading)
    for (const offset of BODY_POINTS) {
      const px = this.x + fx * offset
      const pz = this.z + fz * offset
      for (const [ax, az, bx, bz] of near) {
        const ex = bx - ax
        const ez = bz - az
        const t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez || 1), 0, 1)
        const nx = px - (ax + ex * t)
        const nz = pz - (az + ez * t)
        const d = Math.hypot(nx, nz)
        if (d >= BODY_RADIUS || d < 1e-5) continue
        this.bounce(nx / d, nz / d, BODY_RADIUS - d, offset)
      }
    }
  }

  /** Push out along normal n, drop the speed into the surface and lose some to scraping. */
  bounce(nx, nz, depth, offset, restitution = 0.25) {
    this.x += nx * depth
    this.z += nz * depth
    const into = this.vx * nx + this.vz * nz
    if (into >= 0) return
    const hit = -into
    this.vx += nx * hit * (1 + restitution)
    this.vz += nz * hit * (1 + restitution)
    const scrub = Math.max(0, 1 - Math.min(0.5, hit * 0.035) - 0.004)
    this.vx *= scrub
    this.vz *= scrub
    // hitting nose first turns the car along the wall
    const fx = Math.sin(this.heading)
    const fz = Math.cos(this.heading)
    this.yawRate += clamp((fz * nx - fx * nz) * offset * hit * 0.16, -2.5, 2.5)
    if (hit > 1.2) this.listener?.('impact', clamp(hit / 14, 0.1, 1))
    this.impact = Math.max(this.impact, clamp(hit / 12, 0, 1))
  }
}

/** Keep two cars from overlapping, trading momentum where they touch. */
export function collideCars(a, b) {
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 36) return
  const afx = Math.sin(a.heading)
  const afz = Math.cos(a.heading)
  const bfx = Math.sin(b.heading)
  const bfz = Math.cos(b.heading)
  for (const oa of BODY_POINTS)
    for (const ob of BODY_POINTS) {
      const nx = a.x + afx * oa - (b.x + bfx * ob)
      const nz = a.z + afz * oa - (b.z + bfz * ob)
      const d = Math.hypot(nx, nz)
      const overlap = BODY_RADIUS * 2 - d
      if (overlap <= 0 || d < 1e-5) continue
      const ux = nx / d
      const uz = nz / d
      a.x += (ux * overlap) / 2
      a.z += (uz * overlap) / 2
      b.x -= (ux * overlap) / 2
      b.z -= (uz * overlap) / 2
      const closing = (a.vx - b.vx) * ux + (a.vz - b.vz) * uz
      if (closing >= 0) continue
      const push = -closing * 0.6
      a.vx += ux * push
      a.vz += uz * push
      b.vx -= ux * push
      b.vz -= uz * push
      const strength = clamp(-closing / 10, 0, 1)
      if (strength > 0.08) {
        a.listener?.('contact', strength)
        b.listener?.('contact', strength)
      }
      a.impact = Math.max(a.impact, strength)
      b.impact = Math.max(b.impact, strength)
    }
}

export const AXLES = { front: FRONT_AXLE_Z, rear: REAR_AXLE_Z }
