// Skins recolour the livery texture in a shader: red regions take `primary`,
// white regions take `secondary`. mix = 0 keeps the original livery.
export const SKINS = [
  { id: 'classic', name: 'Classic', primary: '#d8231e', secondary: '#f2f2f2', mix: 0 },
  { id: 'midnight', name: 'Midnight', primary: '#0b2a6f', secondary: '#c7ccd6', mix: 1 },
  { id: 'emerald', name: 'Emerald', primary: '#0e6b3a', secondary: '#f1c40f', mix: 1 },
  { id: 'papaya', name: 'Papaya', primary: '#ff7a00', secondary: '#1d2330', mix: 1 },
  { id: 'stealth', name: 'Stealth', primary: '#c9a227', secondary: '#141414', mix: 1 },
]

export const getSkin = (id, custom) =>
  id === 'custom' ? { id, name: 'Custom', ...custom, mix: 1 } : (SKINS.find((s) => s.id === id) ?? SKINS[0])

// Invented drivers for the race.
export const RIVALS = [
  { code: 'LIN', name: 'J. Lindqvist', primary: '#1346b8', secondary: '#f3f5f8', skill: 1 },
  { code: 'MOR', name: 'A. Moreau', primary: '#c8102e', secondary: '#c21a22', skill: 0.994 },
  { code: 'OKA', name: 'T. Okabe', primary: '#f2b705', secondary: '#121b46', skill: 0.987 },
  { code: 'CAR', name: 'D. Carver', primary: '#0f7a4a', secondary: '#e9efe6', skill: 0.98 },
  { code: 'SAN', name: 'P. Santoro', primary: '#7b2fbf', secondary: '#e8e4ee', skill: 0.972 },
  { code: 'VAN', name: 'E. Vance', primary: '#ff6a13', secondary: '#20242c', skill: 0.964 },
  { code: 'BRA', name: 'L. Braga', primary: '#19b5b0', secondary: '#f4f4f0', skill: 0.956 },
]
export const PLAYER = { code: 'YOU', name: 'You' }
