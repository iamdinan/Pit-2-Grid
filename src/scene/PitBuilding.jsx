import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GARAGE, PLAYER_GARAGE_INDEX, PLAYER_GARAGE_X } from '../sim/track.js'
import { sim } from '../sim/simulation.js'
import { RIVALS } from '../sim/skins.js'
import { box, tint } from './geometry.js'
import { canvasTexture, FONT, signTexture } from './textures.js'
import { environments, garageAmount, litAtNight, painted, showInMirror } from './shared.js'

const { width: W, depth: D, height: H, frontZ: FZ, count: N, firstX: X0 } = GARAGE
const BACK_Z = FZ - D
const MID_Z = FZ - D / 2
const START_X = X0 - W / 2
const END_X = START_X + N * W
const PLAYER_L = PLAYER_GARAGE_X - W / 2
const PLAYER_R = PLAYER_GARAGE_X + W / 2

// ---------- the player's garage

const indoor = (options) => new THREE.MeshStandardMaterial(options)

/** Wheel lying flat, as stored in a stack: tyre with a painted band and a dark rim. */
function tyreStack(x, z, band, count = 4) {
  const parts = []
  for (let i = 0; i < count; i++) {
    const y = 0.17 + i * 0.335
    parts.push(
      tint(new THREE.CylinderGeometry(0.33, 0.33, 0.3, 26, 1, true).translate(x, y, z), '#111214'),
      tint(new THREE.RingGeometry(0.19, 0.33, 26).rotateX(-Math.PI / 2).translate(x, y + 0.15, z), '#17181a'),
      tint(new THREE.RingGeometry(0.265, 0.285, 26).rotateX(-Math.PI / 2).translate(x, y + 0.153, z), band),
      tint(new THREE.TorusGeometry(0.33, 0.035, 6, 26).rotateX(Math.PI / 2).translate(x, y + 0.125, z), '#111214'),
      tint(new THREE.CylinderGeometry(0.19, 0.19, 0.24, 18, 1, true).scale(-1, 1, 1).translate(x, y, z), '#55595f'),
    )
  }
  return parts
}

function garageFurniture() {
  const parts = []
  const add = (...args) => parts.push(box(...args))
  const cx = PLAYER_GARAGE_X

  // tool cabinets along the back wall, with drawers and a worktop
  for (const dx of [-4.2, -2.1, 0, 2.1, 4.2]) {
    const x = cx + dx
    add(2, 0.95, 0.7, x, 0.55, BACK_Z + 0.45, '#8f100c')
    add(2.04, 0.05, 0.76, x, 1.05, BACK_Z + 0.46, '#c9ced4')
    for (let d = 0; d < 4; d++) {
      add(1.86, 0.19, 0.02, x, 0.22 + d * 0.225, BACK_Z + 0.81, '#b5150f')
      add(0.9, 0.025, 0.03, x, 0.28 + d * 0.225, BACK_Z + 0.83, '#d5d9dd')
    }
  }
  // tyre racks on the side walls
  for (const side of [-1, 1]) {
    const x = side < 0 ? PLAYER_L + 0.55 : PLAYER_R - 0.55
    for (const z of [BACK_Z + 2.6, BACK_Z + 3.6, BACK_Z + 4.6]) parts.push(...tyreStack(x, z, side < 0 ? '#e10600' : '#f2f2f0'))
  }
  // equipment trolley, jack and a nitrogen bottle
  add(0.9, 0.06, 0.6, PLAYER_L + 0.8, 0.8, FZ - 5, '#c9ced4')
  add(0.9, 0.06, 0.6, PLAYER_L + 0.8, 0.35, FZ - 5, '#c9ced4')
  for (const [a, b] of [[-0.42, -0.27], [0.42, -0.27], [-0.42, 0.27], [0.42, 0.27]]) add(0.04, 0.8, 0.04, PLAYER_L + 0.8 + a, 0.4, FZ - 5 + b, '#30353b')
  add(0.3, 0.2, 0.22, PLAYER_L + 0.7, 0.93, FZ - 5, '#e10600')
  parts.push(tint(new THREE.CylinderGeometry(0.13, 0.13, 1.35, 14).translate(PLAYER_L + 0.55, 0.68, FZ - 6.4), '#1a1d22'))
  parts.push(tint(new THREE.SphereGeometry(0.13, 14, 8).translate(PLAYER_L + 0.55, 1.35, FZ - 6.4), '#1a1d22'))
  // desk with monitors
  add(0.75, 0.06, 2.6, PLAYER_R - 0.7, 0.92, FZ - 5.4, '#2a2f36')
  for (const z of [-6.5, -4.3]) add(0.6, 0.9, 0.06, PLAYER_R - 0.7, 0.45, FZ + z, '#2a2f36')
  for (const z of [-6.15, -5.4, -4.65]) add(0.05, 0.3, 0.08, PLAYER_R - 0.55, 1.05, FZ + z, '#15181c')
  return mergeGeometries(parts)
}

/** Frame for the light panels over the car. It casts no shadow: the light comes from the panels. */
function lightRails() {
  const parts = []
  const add = (...args) => parts.push(box(...args))
  const cx = PLAYER_GARAGE_X
  for (const dx of [-2.6, 2.6]) add(0.34, 0.12, 13.2, cx + dx, 5.06, -45.8, '#22262c')
  for (const dz of [-6.5, 6.5]) add(5.5, 0.12, 0.2, cx, 5.1, -45.8 + dz, '#22262c')
  for (const dx of [-2.6, 2.6]) for (const dz of [-6, 6]) add(0.03, 0.9, 0.03, cx + dx, 5.55, -45.8 + dz, '#50565e')
  return mergeGeometries(parts)
}

/** Screens show the car's real revs, speed and position on the lap. */
function Monitors() {
  const screen = useMemo(() => {
    const texture = canvasTexture(512, 192, () => {}, { repeat: false })
    return { texture, ctx: texture.image.getContext('2d'), history: [] }
  }, [])
  const next = useRef(0)
  useFrame(({ clock }) => {
    if (clock.elapsedTime < next.current || garageAmount() < 0.05) return
    next.current = clock.elapsedTime + 0.12
    drawTelemetry(screen, clock.elapsedTime)
  })
  return (
    <group position={[PLAYER_R - 0.58, 1.36, FZ - 5.4]} rotation={[0, -Math.PI / 2, 0]}>
      <mesh onUpdate={showInMirror}>
        <planeGeometry args={[2.2, 0.62]} />
        <meshBasicMaterial map={screen.texture} color={[1.5, 1.5, 1.5]} />
      </mesh>
      <mesh position={[0, 0, -0.03]} material={painted} geometry={BEZEL} />
    </group>
  )
}
const BEZEL = tint(new THREE.BoxGeometry(2.3, 0.72, 0.05), '#0c0e11')

function drawTelemetry({ texture, ctx, history }, time) {
  const w = 512
  const h = 192
  ctx.fillStyle = '#070a0f'
  ctx.fillRect(0, 0, w, h)
  history.push(0.5 + 0.22 * Math.sin(time * 1.7) + 0.1 * Math.sin(time * 5.3))
  if (history.length > 60) history.shift()
  ctx.strokeStyle = '#1c2633'
  ctx.lineWidth = 1
  for (let y = 24; y < h; y += 28) {
    ctx.beginPath()
    ctx.moveTo(8, y)
    ctx.lineTo(330, y)
    ctx.stroke()
  }
  for (const [color, offset, gain] of [['#e10600', 0, 1], ['#33d17a', 26, 0.6], ['#4aa8ff', 50, 0.8]]) {
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    history.forEach((v, i) => ctx.lineTo(10 + i * 5.3, 30 + offset + (1 - v) * 70 * gain))
    ctx.stroke()
  }
  ctx.fillStyle = '#8b98a8'
  ctx.font = `600 18px ${FONT}`
  ctx.fillText('CAR 01', 352, 32)
  ctx.fillText('OIL TEMP', 352, 92)
  ctx.fillText('STATUS', 352, 150)
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 30px ${FONT}`
  ctx.fillText(sim.player.speed > 0.2 ? 'ROLLING' : 'READY', 352, 62)
  ctx.fillText(`${(92 + Math.sin(time * 0.4) * 2).toFixed(1)}°`, 352, 121)
  ctx.fillStyle = '#33d17a'
  ctx.fillText('OK', 352, 180)
  texture.needsUpdate = true
}

function PlayerGarage() {
  const furniture = useMemo(() => garageFurniture(), [])
  const rails = useMemo(() => lightRails(), [])
  const materials = useMemo(
    () => ({
      wall: indoor({ color: '#c6cbd1', roughness: 0.7 }),
      lower: indoor({ color: '#14171c', roughness: 0.45 }),
      stripe: indoor({ color: '#c40d08', roughness: 0.4 }),
      ceiling: indoor({ color: '#2a2e35', roughness: 0.9 }),
      furniture: indoor({ vertexColors: true, roughness: 0.42, metalness: 0.15 }),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.2, 5.6) }),
    }),
    [],
  )
  const sign = useMemo(() => signTexture(1024, 192, 'PIT 07', { back: '#0f1115' }), [])

  // Indoor surfaces are lit by the garage's own reflection map, never the sky. That replaces
  // point lights, which every pixel of the circuit would have to pay for.
  const ceiling = useRef()
  useFrame(() => {
    for (const material of [materials.wall, materials.lower, materials.stripe, materials.ceiling, materials.furniture]) {
      setEnvironment(material, environments.garage, 0.85)
    }
    // the shadow light sits above the ceiling panels while the car is inside, so let it through
    ceiling.current.castShadow = garageAmount() < 0.5
  })
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])

  // walls are single sided and face inward, so the camera can look through them from outside
  const walls = [
    { key: 'back', position: [PLAYER_GARAGE_X, 0, BACK_Z], turn: 0, width: W },
    { key: 'left', position: [PLAYER_L, 0, MID_Z], turn: Math.PI / 2, width: D },
    { key: 'right', position: [PLAYER_R, 0, MID_Z], turn: -Math.PI / 2, width: D },
  ]
  return (
    <group onUpdate={(o) => o.traverse(showInMirror)}>
      {walls.map(({ key, position, turn, width }) => (
        <group key={key} position={position} rotation={[0, turn, 0]}>
          <mesh position={[0, 0.7, 0]} material={materials.lower} receiveShadow>
            <planeGeometry args={[width, 1.4]} />
          </mesh>
          <mesh position={[0, 1.47, 0]} material={materials.stripe} receiveShadow>
            <planeGeometry args={[width, 0.14]} />
          </mesh>
          <mesh position={[0, (H + 1.54) / 2, 0]} material={materials.wall} receiveShadow>
            <planeGeometry args={[width, H - 1.54]} />
          </mesh>
        </group>
      ))}
      <mesh ref={ceiling} position={[PLAYER_GARAGE_X, H - 0.01, MID_Z]} rotation={[Math.PI / 2, 0, 0]} material={materials.ceiling}>
        <planeGeometry args={[W, D]} />
      </mesh>
      <mesh position={[PLAYER_GARAGE_X, 3.45, BACK_Z + 0.03]}>
        <planeGeometry args={[7.4, 1.4]} />
        <meshBasicMaterial map={sign} color={[1.15, 1.15, 1.15]} />
      </mesh>
      {[-2.6, 2.6].map((dx) => (
        <mesh key={dx} position={[PLAYER_GARAGE_X + dx, 4.99, -45.8]} rotation={[Math.PI / 2, 0, 0]} material={materials.lamp}>
          <planeGeometry args={[0.24, 13]} />
        </mesh>
      ))}
      <mesh geometry={furniture} material={materials.furniture} castShadow receiveShadow />
      <mesh geometry={rails} material={materials.furniture} />
      <Monitors />
    </group>
  )
}

function setEnvironment(material, map, intensity) {
  material.envMap = map
  material.envMapIntensity = intensity
}

// ---------- the rest of the building

const TEAM_COLORS = ['#3d4650', ...RIVALS.map((r) => r.primary)]

function buildingGeometry() {
  const walls = []
  const glass = []
  const signs = []
  for (let i = 0; i < N; i++) {
    const x = X0 + i * W
    if (i === PLAYER_GARAGE_INDEX) continue
    const color = TEAM_COLORS[(i * 5) % TEAM_COLORS.length]
    // shutters down to different heights, some fully closed
    const drop = [5, 5, 3.4, 5, 2.6][i % 5]
    walls.push(box(W - 0.5, drop, 0.08, x, H - drop / 2, FZ - 0.25, '#b9bfc6'))
    for (let y = H - drop + 0.25; y < H; y += 0.42) walls.push(box(W - 0.5, 0.05, 0.04, x, y, FZ - 0.19, '#8e959d'))
    walls.push(box(W, H, 0.1, x, H / 2, FZ - 7, '#1a1d22'), box(W, 0.02, 7, x, 0.01, FZ - 3.5, '#3a3f46'))
    signs.push(box(W - 1.4, 0.9, 0.06, x, H + 0.62, FZ + 0.48, color))
  }
  for (let k = 0; k <= N; k++) {
    if (k === PLAYER_GARAGE_INDEX || k === PLAYER_GARAGE_INDEX + 1) continue
    walls.push(box(0.5, H, D, START_X + k * W, H / 2, MID_Z, '#d3d7db'))
  }
  // outside faces of the player's garage, set back so they never cover the inside walls
  walls.push(box(0.2, H, D, PLAYER_L - 0.14, H / 2, MID_Z, '#d3d7db'), box(0.2, H, D, PLAYER_R + 0.14, H / 2, MID_Z, '#d3d7db'))
  walls.push(box(END_X - START_X + 1, H + 9, 0.4, (START_X + END_X) / 2, (H + 9) / 2, BACK_Z - 0.4, '#c3c8cd'))
  walls.push(box(END_X - START_X + 0.6, 1.3, 0.5, (START_X + END_X) / 2, H + 0.62, FZ + 0.18, '#15181d'))

  // hospitality floor, left open above the player's garage so the camera can rise out of it
  for (const [a, b] of [[START_X, PLAYER_L], [PLAYER_R, END_X]]) {
    const x = (a + b) / 2
    walls.push(box(b - a, 0.6, D + 0.6, x, H + 0.3, MID_Z, '#dfe2e5'))
    walls.push(box(b - a, 0.5, 15, x, H + 5.6, MID_Z - 2, '#f0f1f2'), box(b - a, 0.35, 0.1, x, H + 5.6, MID_Z + 5.56, '#b3150f'))
    glass.push(box(b - a - 1, 4.4, 10, x, H + 2.9, MID_Z - 3.2))
    for (let gx = a + 0.5; gx <= b; gx += 4) walls.push(box(0.12, 4.6, 0.12, gx, H + 2.9, MID_Z + 1.84, '#eceeef'))
    // balcony rail
    walls.push(box(b - a, 0.06, 0.06, x, H + 1.65, FZ - 0.4, '#e3e6e8'), box(b - a, 0.04, 0.04, x, H + 1.2, FZ - 0.4, '#e3e6e8'))
    for (let gx = a + 1; gx < b; gx += 3) walls.push(box(0.05, 1.05, 0.05, gx, H + 1.12, FZ - 0.4, '#e3e6e8'))
  }
  // race control tower at the far end
  walls.push(box(9, 21, 9, END_X + 5.5, 10.5, MID_Z, '#d3d7db'), box(12, 0.6, 12, END_X + 5.5, 25.4, MID_Z, '#f0f1f2'), box(9.2, 1, 9.2, END_X + 5.5, 12, MID_Z, '#b3150f'))
  glass.push(box(10.8, 3.8, 10.8, END_X + 5.5, 23, MID_Z))
  return { walls: mergeGeometries(walls), glass: mergeGeometries(glass), signs: mergeGeometries(signs) }
}

export default function PitBuilding() {
  const { walls, glass, signs } = useMemo(() => buildingGeometry(), [])
  const sign = useMemo(() => signTexture(512, 96, 'PIT 07', { back: '#c40d08', stripe: null, size: 0.72 }), [])
  const windows = useMemo(
    () => litAtNight(new THREE.MeshStandardMaterial({ color: '#16202b', metalness: 0.7, roughness: 0.12, emissive: '#ffc98a' }), 0, 0.55),
    [],
  )
  return (
    <group>
      <mesh geometry={walls} material={painted} castShadow receiveShadow onUpdate={showInMirror} />
      <mesh geometry={glass} material={windows} castShadow onUpdate={showInMirror} />
      <mesh geometry={signs} material={painted} onUpdate={showInMirror} />
      <mesh position={[PLAYER_GARAGE_X, H + 0.62, FZ + 0.5]} onUpdate={showInMirror}>
        <planeGeometry args={[W - 1.4, 1]} />
        <meshStandardMaterial map={sign} roughness={0.5} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.25} />
      </mesh>
      <PlayerGarage />
    </group>
  )
}
