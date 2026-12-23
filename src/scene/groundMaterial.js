import * as THREE from 'three'
import { worldUniforms } from './atmosphere.js'
import { PIT_LANE_X, GARAGE } from '../sim/track.js'

// One shader for everything flat: track, verges, pit lane, grass and the garage floor. Painting
// lines, rubber and gravel in the shader avoids stacks of nearly touching planes, which flicker
// at a distance. When it rains the same shader adds puddles and mirrors the scene in them.

export const LAMP_GAP = 80 // metres between floodlights along the lap

const vertexHead = /* glsl */ `
varying vec3 vWorld;
#ifdef ROAD
  attribute vec4 aRoad; // lateral offset, distance, racing line offset, kerb
  attribute vec2 aSide; // gravel, paved
  varying vec4 vRoad;
  varying vec2 vSide;
#endif
#ifdef TERRAIN
  attribute float aDist; // metres to the circuit
  varying float vDist;
#endif`

const vertexBody = /* glsl */ `
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef ROAD
  vRoad = aRoad;
  vSide = aSide;
#endif
#ifdef TERRAIN
  vDist = aDist;
#endif`

const fragmentHead = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uReflect;
uniform mat4 uReflectMatrix;
uniform float uReflectOn, uWet, uNight, uTime;
varying vec3 vWorld;
#ifdef ROAD
  varying vec4 vRoad;
  varying vec2 vSide;
#endif
#ifdef TERRAIN
  varying float vDist;
#endif

float line(float x, float at, float width) {
  float w = fwidth(x) + 0.004;
  return 1.0 - smoothstep(width - w, width + w, abs(x - at));
}

vec3 grassColor(vec4 near, vec4 mid, vec4 far) {
  vec3 c = mix(vec3(0.052, 0.092, 0.026), vec3(0.092, 0.128, 0.040), mid.r);
  c = mix(c, vec3(0.165, 0.150, 0.060), smoothstep(0.55, 0.95, far.b) * 0.55);
  return c * (0.62 + 0.76 * near.r) * (0.86 + 0.28 * near.g);
}

vec3 asphaltColor(vec4 near, vec4 mid, vec4 far) {
  float grain = 0.72 + 0.4 * near.g + 0.22 * (near.r - 0.5);
  return vec3(0.088, 0.090, 0.096) * grain * (0.8 + 0.26 * mid.b + 0.18 * far.r);
}`

const surface = /* glsl */ `
vec2 gp = vWorld.xz;
// each scale is turned a little and faded out with distance, so the repeating tile never shows
float gDist = length(vWorld - cameraPosition);
vec4 near = mix(texture2D(uNoise, gp * 0.31), vec4(0.5), smoothstep(6.0, 42.0, gDist));
vec4 mid = mix(texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * gp * 0.037), vec4(0.5), smoothstep(90.0, 420.0, gDist) * 0.85);
vec4 far = texture2D(uNoise, mat2(0.28, 0.96, -0.96, 0.28) * gp * 0.0023);
float gHard = 0.0;   // 1 on paved surfaces, which is where water shines
float gBump = 0.5;
float gGloss = 0.0;  // strength of the mirrored scene
float gRough = 0.95;
vec3 ground = vec3(0.1);

#ifdef TERRAIN
  ground = grassColor(near, mid, far);
  // distant hills turn to woodland
  ground = mix(ground, vec3(0.030, 0.055, 0.020) * (0.6 + 0.9 * mid.r), smoothstep(6.0, 34.0, vWorld.y) * (0.45 + 0.5 * far.r));
  ground *= mix(1.0, 0.05 + 0.75 * exp(-vDist / 42.0), uNight);
#endif

#ifdef ROAD
  float lat = vRoad.x;
  float a = abs(lat);
  float wobble = (mid.r - 0.5) * 0.9 + (near.r - 0.5) * 0.35;
  vec3 grass = grassColor(near, mid, far);
  grass *= 0.9 + 0.12 * step(0.5, fract(vRoad.y / 14.0)); // mowing stripes
  vec3 road = asphaltColor(near, mid, far);

  // rubber laid down along the racing line, in streaks that follow the direction of travel
  float off = lat - vRoad.z;
  float streak = texture2D(uNoise, vec2(lat * 0.22, vRoad.y * 0.0035)).r;
  float rubber = exp(-off * off * 0.16) * (0.34 + 0.42 * streak);
  float wheels = exp(-pow((abs(off) - 0.85) * 2.1, 2.0)) * 0.22;
  road *= 1.0 - clamp(rubber + wheels, 0.0, 0.72);
  // repaired strips
  float patchy = step(0.72, texture2D(uNoise, vec2(floor(lat / 3.5) * 0.13, floor(vRoad.y / 23.0) * 0.077)).b);
  road *= 1.0 - 0.16 * patchy;

  vec3 paint = vec3(0.62) * (0.72 + 0.4 * near.r);
  road = mix(road, paint, line(a, 6.72, 0.09) * 0.92);

  float tarmac = max(1.0 - smoothstep(7.0, 7.04, a), step(lat, 0.0) * vSide.y);
  vec3 shoulder = road * 1.08;
  float shoulderEdge = 1.0 - smoothstep(-0.12, 0.12, a - 8.5 - wobble * 0.5);
  vec3 stones = mix(vec3(0.36, 0.28, 0.18), vec3(0.52, 0.43, 0.30), near.g) * (0.72 + 0.5 * mid.r);
  float trap = smoothstep(0.35, 0.55, vSide.x + (near.r - 0.5) * 0.3) * smoothstep(9.0, 9.5, a + wobble);
  vec3 soft = mix(grass, stones, trap);
  soft = mix(soft, soft * vec3(0.72, 0.6, 0.45), (1.0 - smoothstep(8.4, 10.2, a + wobble)) * 0.5); // worn edge
  ground = mix(mix(soft, shoulder, shoulderEdge), road, tarmac);
  gHard = max(tarmac, shoulderEdge);
  gBump = mix(1.0, 0.32, gHard);
  float lamp = (mod(vRoad.y + ${(LAMP_GAP / 2).toFixed(1)}, ${LAMP_GAP.toFixed(1)}) - ${(LAMP_GAP / 2).toFixed(1)}) / 22.0;
  ground *= mix(1.0, 0.72 + 1.15 * exp(-lamp * lamp), uNight);
#endif

#ifdef PIT
  ground = asphaltColor(near, mid, far);
  float inLane = step(${PIT_LANE_X[0].toFixed(1)}, gp.x) * step(gp.x, ${PIT_LANE_X[1].toFixed(1)});
  float concrete = inLane * max(smoothstep(-30.25, -30.3, gp.y), smoothstep(-19.7, -19.65, gp.y));
  ground = mix(ground, vec3(0.255, 0.255, 0.25) * (0.82 + 0.3 * mid.r) * (0.9 + 0.2 * near.g), concrete);
  float joint = max(line(fract(gp.x / 6.0) * 6.0, 3.0, 0.02), line(gp.y, -32.1, 0.02));
  ground *= 1.0 - 0.45 * joint * concrete;
  ground *= 1.0 - 0.35 * exp(-pow((gp.y + 25.0) * 0.45, 2.0)) * (0.5 + 0.6 * near.r) * inLane;
  vec3 white = vec3(0.66) * (0.75 + 0.35 * near.r);
  ground = mix(ground, white, max(line(gp.y, -19.75, 0.09), line(gp.y, -30.2, 0.09)) * inLane);
  // one painted box per garage
  float gx = gp.x - ${(GARAGE.firstX - GARAGE.width / 2).toFixed(1)};
  float bay = fract(gx / ${GARAGE.width.toFixed(1)}) * ${GARAGE.width.toFixed(1)};
  float bays = step(0.0, gx) * step(gx, ${(GARAGE.count * GARAGE.width).toFixed(1)}) * step(gp.y, -20.4) * step(-29.6, gp.y);
  float boxEdge = max(line(abs(bay - 6.0), 3.6, 0.06) * step(gp.y, -25.4), line(gp.y, -25.4, 0.06) * step(abs(bay - 6.0), 3.6));
  ground = mix(ground, vec3(0.72, 0.50, 0.06), boxEdge * bays * 0.8);
  gHard = 1.0;
  gBump = 0.32;
  ground *= mix(1.0, 0.8, uNight);
#endif

#ifdef GARAGE
  ground = vec3(0.120, 0.126, 0.136) * (0.94 + 0.12 * mid.r);
  vec2 g = gp - vec2(${(GARAGE.firstX + 6 * GARAGE.width).toFixed(1)}, -45.6);
  float inside = step(abs(g.x), 2.5) * step(abs(g.y), 4.6);
  ground = mix(ground, vec3(0.055, 0.058, 0.064), inside);
  float edge = max(line(abs(g.x), 2.5, 0.05) * step(abs(g.y), 4.65), line(abs(g.y), 4.6, 0.05) * step(abs(g.x), 2.55));
  ground = mix(ground, vec3(0.75, 0.02, 0.01), edge);
  float outer = max(line(abs(g.x), 5.2, 0.03) * step(abs(g.y), 9.6), line(abs(g.y), 9.6, 0.03) * step(abs(g.x), 5.2));
  ground = mix(ground, vec3(0.5), outer * 0.8);
  gBump = 0.015;
  gRough = 0.5 + 0.08 * mid.r;
  gGloss = 0.62;
#endif

float puddle = 0.0;
#ifndef GARAGE
  puddle = smoothstep(0.42, 0.66, mid.r * 0.6 + far.r * 0.2 + 0.24 + near.r * 0.06) * uWet * gHard;
  ground *= mix(1.0, mix(0.72, 0.46, gHard), uWet);
  gRough = mix(gRough, mix(0.75, mix(0.32, 0.05, puddle), gHard), uWet);
  gBump *= mix(1.0, mix(0.55, 0.05, puddle), uWet * gHard);
  gGloss = uWet * gHard * mix(0.55, 1.0, puddle);
#endif
diffuseColor.rgb = ground;`

const normals = /* glsl */ `
{
  vec3 bent = vec3(near.r - 0.5, 0.0, near.a - 0.5) * gBump * 1.3;
  #ifndef GARAGE
    if (uWet > 0.01) {
      vec4 ripple = texture2D(uNoise, vWorld.xz * 0.9 + vec2(uTime * 0.31, -uTime * 0.23));
      bent.xz += (ripple.ra - 0.5) * 0.05 * uWet * gHard;
    }
  #endif
  normal = normalize(normal + (viewMatrix * vec4(bent, 0.0)).xyz);
}`

const reflection = /* glsl */ `
if (uReflectOn * gGloss > 0.01) {
  vec4 rp = uReflectMatrix * vec4(vWorld, 1.0);
  vec3 up = (vec4(normal, 0.0) * viewMatrix).xyz;
  vec2 ruv = rp.xy / rp.w + up.xz * 0.12;
  #ifdef GARAGE
    float blur = 2.2;
    float base = 0.12;
  #else
    float blur = mix(3.2, 0.6, puddle);
    float base = 0.05;
  #endif
  vec3 mirror = texture2D(uReflect, clamp(ruv, 0.002, 0.998), blur).rgb;
  float facing = saturate(dot(normal, normalize(vViewPosition)));
  float fresnel = base + (1.0 - base) * pow(1.0 - facing, 4.0);
  outgoingLight = mix(outgoingLight, mirror, saturate(fresnel * gGloss * uReflectOn));
}
#include <opaque_fragment>`

/** kind: ROAD (needs aRoad, aSide), TERRAIN (needs aDist), PIT or GARAGE. */
export function groundMaterial(kind, options = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...options })
  material.name = `ground-${kind.toLowerCase()}`
  material.defines = { ...material.defines, [kind]: 1 }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, worldUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${vertexBody}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentHead}`)
      .replace('#include <map_fragment>', surface)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', normals)
      // where the mirrored scene is drawn, drop the sky map's own reflection
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= 1.0 - uReflectOn * min(gGloss, 1.0);')
      .replace('#include <opaque_fragment>', reflection)
  }
  material.customProgramCacheKey = () => `ground-${kind}`
  return material
}

let made = null
export const getGroundMaterials = () =>
  (made ??= {
    road: groundMaterial('ROAD'),
    terrain: groundMaterial('TERRAIN'),
    pit: groundMaterial('PIT'),
    garage: groundMaterial('GARAGE'),
  })
