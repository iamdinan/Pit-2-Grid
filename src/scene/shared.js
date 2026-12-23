import * as THREE from 'three'
import { sim } from '../sim/simulation.js'
import { PLAYER_GARAGE_X } from '../sim/track.js'

/** Objects on this layer are drawn in floor and puddle reflections. */
export const MIRROR_LAYER = 2
export const showInMirror = (object) => object?.layers.enable(MIRROR_LAYER)

/** Reflection maps for paint and metal: the sky outside, and the light panels in the garage. */
export const environments = { outdoor: null, garage: null }

/** 1 while the player's car is in its garage, fading to 0 as it drives out. */
export const garageAmount = () =>
  THREE.MathUtils.smoothstep(-sim.player.z, 32, 37) * (Math.abs(sim.player.x - PLAYER_GARAGE_X) < 7 ? 1 : 0)

/** Save the next rendered frame as a PNG blob. */
export const photo = { request: null }
export const takePhoto = () => new Promise((resolve) => (photo.request = resolve))

/** World matrix of the player's car body, for cameras and particles that ride along. */
export const playerBody = new THREE.Matrix4()

/** Matt paint that takes its colour from the mesh, so many painted parts can share one draw call. */
export const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 })

const nightMaterials = []
/** Register a material whose glow goes from `day` to `night` strength as it gets dark. */
export function litAtNight(material, day, night) {
  material.emissiveIntensity = day
  nightMaterials.push({ material, day, night })
  return material
}
export function updateNightLights(amount) {
  for (const { material, day, night } of nightMaterials) material.emissiveIntensity = day + (night - day) * amount
}
