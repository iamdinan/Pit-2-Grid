import { WHEELBASE } from './carSpec.js'
import { racingLine, pointAt, gapS, pitExitPath, HALF_WIDTH } from './track.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const point = {}

/**
 * Drives a Vehicle through the same pedals and steering a person uses. It aims at a point a little
 * way ahead on its path and matches the speed the corner allows.
 */
export class Driver {
  constructor({ skill = 1, lane = 0 } = {}) {
    this.skill = skill // fraction of the ideal corner speed it dares to use
    this.homeLane = lane // habitual offset from the racing line, metres
    this.lane = 0
    this.speedCap = Infinity
    this.pit = null // distance along the pit exit path while leaving the garage
    this.braking = false
  }

  startInGarage() {
    this.pit = 0
    this.lane = 0
  }

  joinTrack(lat, s) {
    this.pit = null
    this.lane = lat - racingLine.offsetAt(s)
  }

  aim(car, x, z, distance) {
    // measure the target relative to the direction of travel, not the nose, so slides do not confuse it
    const v = car.speed
    const fx = v > 4 ? car.vx / v : Math.sin(car.heading)
    const fz = v > 4 ? car.vz / v : Math.cos(car.heading)
    const right = (x - car.x) * -fz + (z - car.z) * fx
    const curvature = (2 * right) / (distance * distance)
    return Math.atan(curvature * WHEELBASE)
  }

  pedals(car, target) {
    const error = target - car.forwardSpeed
    const { input } = car
    this.braking = error < -1.2
    if (error > -0.4) {
      input.throttle = clamp(0.25 + error * 0.45, 0, 1)
      input.brake = 0
    } else {
      input.throttle = 0
      input.brake = clamp(-error * 0.22, 0, 1)
    }
    if (target < 0.1) {
      input.throttle = 0
      input.brake = car.forwardSpeed > 0.2 ? 0.55 : 0
    }
  }

  /** traffic: other vehicles to race around. */
  update(car, h, { wet = false, traffic = null, pace = Infinity } = {}) {
    if (this.pit !== null) return this.leavePits(car, h, pace)

    const v = car.speed
    const s = car.where.s
    const ahead = clamp(5 + 0.24 * v, 6.5, 26)

    let cap = Math.min(this.speedCap, pace)
    let wantedLane = this.homeLane
    if (traffic) {
      const plan = this.raceTraffic(car, traffic, wantedLane)
      wantedLane = plan.lane
      cap = Math.min(cap, plan.cap)
    }
    const laneRate = clamp(v * 0.09, 0.6, 4.2)
    this.lane += clamp(wantedLane - this.lane, -laneRate * h, laneRate * h)

    const edge = HALF_WIDTH - 1.35
    const lat = clamp(racingLine.offsetAt(s + ahead) + this.lane, -edge, edge)
    pointAt(s + ahead, lat, point)
    const angle = this.aim(car, point.x, point.z, Math.hypot(point.x - car.x, point.z - car.z))
    car.input.steer = clamp(angle / car.maxSteer(car.gripLimit(wet)), -1, 1)

    // off the ideal line, or out of shape, there is less to lean on
    const lineError = Math.abs(car.where.lat - racingLine.offsetAt(s))
    const care = 1 - clamp((lineError - 1.5) * 0.012, 0, 0.07) - (car.surface.drag > 1 ? 0.25 : 0)
    const corner = Math.min(racingLine.speedAt(s + v * 0.06, wet), racingLine.speedAt(s + v * 0.22, wet) * 1.04)
    const target = Math.min(corner * this.skill * care, cap)
    this.pedals(car, target)
    this.cornering = corner * this.skill * care < Math.min(cap, 89) && this.braking
  }

  /**
   * Lends a hand to a person driving: carries the car round the bends, and brakes when they have
   * left it too late. The steering keys then choose where across the road to be.
   */
  assist(car, wet) {
    const { input } = car
    const v = car.speed
    const s = car.where.s
    const ahead = clamp(6 + 0.36 * v, 8, 34)
    const edge = HALF_WIDTH - 1.2
    pointAt(s + ahead, clamp(car.where.lat + input.steer * 6.5, -edge, edge), point)
    const sameWay = Math.cos(car.heading - point.heading) > 0.3
    if (v < 4 || !sameWay || Math.abs(car.where.lat) > 17) return
    const angle = this.aim(car, point.x, point.z, Math.hypot(point.x - car.x, point.z - car.z))
    const follow = clamp(angle / car.maxSteer(car.gripLimit(wet)), -1, 1)
    input.steer += (follow - input.steer) * (0.94 - 0.22 * Math.abs(input.steer))

    const lineError = Math.abs(car.where.lat - racingLine.offsetAt(s))
    const corner = Math.min(racingLine.speedAt(s + v * 0.08, wet), racingLine.speedAt(s + v * 0.24, wet) * 1.03)
    const over = v - corner * (0.985 - clamp((lineError - 1.5) * 0.014, 0, 0.08)) * (car.surface.drag > 1 ? 0.62 : 1)
    if (over > 0) {
      input.throttle *= 1 - clamp(over, 0, 1)
      input.brake = Math.max(input.brake, clamp((over - 0.8) * 0.2, 0, 1))
    }
  }

  /** Pick a lane and a speed limit from the cars around. */
  raceTraffic(car, traffic, home) {
    const s = car.where.s
    const lineLat = racingLine.offsetAt(s + 12)
    const edge = HALF_WIDTH - 1.35
    let lane = home
    let cap = Infinity
    let blocker = null
    let blockerGap = Infinity
    for (const other of traffic) {
      if (other === car) continue
      const gap = gapS(other.where.s, s)
      const sideways = other.where.lat - car.where.lat
      if (Math.abs(gap) < 5.4) {
        // alongside: hold a car's width between us
        if (Math.abs(sideways) < 2.9) {
          const away = sideways > 0 || (sideways === 0 && car.where.lat < 0) ? -1 : 1
          lane = clamp(other.where.lat + away * 3, -edge, edge) - lineLat
          if (gap > 1.5 && Math.abs(sideways) < 1.9) cap = Math.min(cap, other.speed - 1)
        }
      } else if (gap > 0 && gap < 8 + car.speed * 0.55 && gap < blockerGap) {
        blocker = other
        blockerGap = gap
      }
    }
    if (blocker) {
      const closing = car.speed - blocker.speed
      const sideways = blocker.where.lat - car.where.lat
      const inTheWay = Math.abs(sideways) < 2.4
      if (inTheWay && (closing > -0.5 || blockerGap < 14)) {
        // go for the side with more room, preferring the one we are already on
        const room = { left: blocker.where.lat + edge, right: edge - blocker.where.lat }
        const goRight = room.right + (sideways < 0 ? 1.5 : 0) > room.left + (sideways > 0 ? 1.5 : 0)
        const target = clamp(blocker.where.lat + (goRight ? 2.9 : -2.9), -edge, edge)
        lane = target - lineLat
        if (Math.abs(blocker.where.lat - car.where.lat) < 1.9 && blockerGap < 7 + Math.max(closing, 0) * 1.1)
          cap = Math.min(cap, blocker.speed + (blockerGap - 7) * 0.5)
      }
    }
    return { lane, cap }
  }

  leavePits(car, h, pace) {
    const { points, ds, length } = pitExitPath
    // move the marker to the closest point ahead on the exit path
    let i = Math.floor(this.pit / ds)
    const d2 = (j) => (points[j].x - car.x) ** 2 + (points[j].z - car.z) ** 2
    while (i + 1 < points.length && d2(i + 1) <= d2(i)) i++
    this.pit = i * ds
    if (this.pit >= length - 6) {
      this.joinTrack(car.where.lat, car.where.s)
      return
    }
    const ahead = clamp(3.5 + 0.3 * car.speed, 4, 16)
    const target = points[Math.min(points.length - 1, Math.round((this.pit + ahead) / ds))]
    const angle = this.aim(car, target.x, target.z, Math.max(Math.hypot(target.x - car.x, target.z - car.z), 2))
    car.input.steer = clamp(angle / car.maxSteer(car.gripLimit(false)), -1, 1)
    const limit = this.pit < 27 ? 30 / 3.6 : 79 / 3.6
    this.pedals(car, Math.min(limit, pace))
    this.cornering = false
  }
}
