import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sim } from '../sim/simulation.js'
import { HOTSPOTS, markers } from './hotspots.js'

const point = new THREE.Vector3()

/** Keeps the garage's info buttons (ordinary HTML, in ui/Garage.jsx) pinned to parts of the car. */
export default function HotspotMarkers() {
  useFrame(({ camera, size }) => {
    if (!markers.size) return
    const car = sim.player
    const sin = Math.sin(car.heading)
    const cos = Math.cos(car.heading)
    for (const { id, at: [x, y, z] } of HOTSPOTS) {
      const node = markers.get(id)
      if (!node) continue
      point.set(car.x + cos * x + sin * z, y, car.z - sin * x + cos * z).project(camera)
      const visible = point.z < 1 && Math.abs(point.x) < 0.97 && Math.abs(point.y) < 0.97
      node.style.visibility = visible ? 'visible' : 'hidden'
      if (visible) node.style.transform = `translate(${((point.x + 1) / 2) * size.width}px, ${((1 - point.y) / 2) * size.height}px)`
    }
  })
  return null
}
