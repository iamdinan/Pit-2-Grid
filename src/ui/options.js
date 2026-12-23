import { PACES } from '../sim/simulation.js'

// Choices that appear in more than one place.
export const paceOptions = PACES.map((pace, i) => ({ value: i, label: pace.label, note: `${pace.kmh} km/h` }))
export const lapOptions = [1, 3, 5, 10].map((n) => ({ value: n, label: n }))
export const rivalOptions = [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]
export const helpOptions = [{ value: 'full', label: 'Full' }, { value: 'some', label: 'Some' }, { value: 'off', label: 'Off' }]
export const gearboxOptions = [{ value: 'auto', label: 'Auto' }, { value: 'manual', label: 'Manual' }]
