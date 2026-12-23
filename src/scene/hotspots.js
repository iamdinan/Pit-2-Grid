// Points of interest on the car, in metres from its centre (x: left, y: up, z: forward).
// `camera` is where the view moves to when one is opened. Figures are from Honda's published
// specification for the car.
export const HOTSPOTS = [
  {
    id: 'engine', title: 'Honda RA109E V10', at: [0, 0.62, -1.0], camera: [2.5, 1.7, -2.6],
    text: 'A naturally aspirated 3.5-litre V10, built for the first season after turbos were banned. It sits behind the driver, under the engine cover.',
    facts: [['Power', '685 PS'], ['At', '13,000 rpm']],
  },
  {
    id: 'cockpit', title: 'Cockpit', at: [0, 0.72, 0.45], camera: [1.5, 1.75, 1.6],
    text: 'Every gear change was made by hand, with a lever beside the wheel. The monocoque around the driver is carbon fibre.',
    facts: [['Gearbox', '6-speed manual'], ['Weight', '500 kg']],
  },
  {
    id: 'nose', title: 'Front wing', at: [0, 0.3, 2.05], camera: [2.1, 0.95, 3.7],
    text: 'Presses the front tyres into the road. The load grows with the square of speed, so the car grips far better in fast corners than in slow ones.',
    facts: [['Front track', '1,820 mm']],
  },
  {
    id: 'tyres', title: 'Rear tyres', at: [0.84, 0.34, -1.66], camera: [3.0, 0.8, -2.5],
    text: 'Wide slicks put all that power down. In the wet, grip here drops by about a quarter, so brake earlier and be gentle with the throttle.',
    facts: [['Rear track', '1,670 mm'], ['Wheelbase', '2,896 mm']],
  },
  {
    id: 'wing', title: 'Rear wing', at: [0, 0.92, -2.05], camera: [-1.9, 1.6, -4.0],
    text: 'Balances the front wing and loads the driven wheels. The red light below it flashes in the wet and on the pit limiter.',
    facts: [['1989 wins', '10 of 16 races']],
  },
]

/** The HTML button for each point, registered by the interface and moved by HotspotMarkers. */
export const markers = new Map()
