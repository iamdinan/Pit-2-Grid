// Numbers for the McLaren MP4/5 that the driving model and the info panels share.
// Dimensions, weight and power follow Honda's published specification.

export const CAR_SCALE = 0.603 // brings the model's wheelbase to the real 2.896 m
export const WHEELBASE = 2.896
export const FRONT_AXLE_Z = 2.0555 * CAR_SCALE
export const REAR_AXLE_Z = -2.7486 * CAR_SCALE
export const FRONT_WHEEL_RADIUS = 0.5325 * CAR_SCALE
export const REAR_WHEEL_RADIUS = 0.566 * CAR_SCALE

const MASS = 640 // 500 kg car, plus driver and fuel
const WHEEL_POWER = 462e3 // 685 PS less driveline losses
export const POWER_PER_KG = WHEEL_POWER / MASS
export const DRAG = 0.00098 // deceleration per (m/s)², sets the ~325 km/h top speed

export const GRIP = {
  gravity: 9.81,
  lateral: 1.62,
  downforce: 0.0023, // extra load per (m/s)², as acceleration
}
/** Grip-limited acceleration (m/s²) at speed v on dry asphalt. */
export const gripAccel = (v) => GRIP.lateral * (GRIP.gravity + GRIP.downforce * v * v)

export const RPM = { idle: 3800, shiftUp: 12900, shiftDown: 9400, limit: 13400 }
/** Road speed (m/s) at 13,000 rpm in each of the six gears. */
export const GEAR_TOP = [118, 160, 202, 244, 286, 334].map((kmh) => kmh / 3.6)
export const SHIFT_TIME = 0.14
