import { Suspense, useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { CAR_START } from '../sim/track.js'
import { stepSim } from '../sim/simulation.js'
import { pollInput } from '../sim/input.js'
import Atmosphere from './Atmosphere.jsx'
import CameraRig from './CameraRig.jsx'
import Car from './Car.jsx'
import Effects from './Effects.jsx'
import Ground from './Ground.jsx'
import HotspotMarkers from './HotspotMarkers.jsx'
import Overlays from './Overlays.jsx'
import Particles from './Particles.jsx'
import PitBuilding from './PitBuilding.jsx'
import Rivals from './Rivals.jsx'
import Scenery from './Scenery.jsx'
import SoundStage from './SoundStage.jsx'
import Trackside from './Trackside.jsx'

function Simulation() {
  const get = useThree((state) => state.get)
  useEffect(() => {
    if (import.meta.env.DEV) import('./devtools.js').then((m) => m.installDevtools(get))
  }, [get])
  useFrame((_, dt) => {
    pollInput(dt)
    stepSim(dt)
  }, -3)
  return null
}

export default function Experience() {
  return (
    <Canvas
      flat
      shadows="percentage"
      dpr={1}
      camera={{ position: [CAR_START.x + 3.6, 1.55, CAR_START.z + 5.2], fov: 42, near: 0.1, far: 3600 }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
    >
      <Simulation />
      <Atmosphere />
      <Suspense fallback={null}>
        <Ground />
        <Trackside />
        <PitBuilding />
        <Scenery />
        <Car />
        <Rivals />
        <Particles />
        <Overlays />
        <SoundStage />
        <CameraRig />
        <HotspotMarkers />
        <Effects />
      </Suspense>
    </Canvas>
  )
}
