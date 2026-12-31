// Which moments of the film are rendered. More frames where more moves.
// Every second one is an in-between, sent only to fast connections.
const RUNS = [[0, .1, 6], [.1, .235, 26], [.235, .44, 50], [.44, .54, 26], [.54, .635, 24], [.635, .75, 28], [.75, .81, 22], [.81, .87, 14], [.87, 1, 32]];
export const SIZES = { desktop: { w: 1280, h: 800, q: .44, k: .74 }, mobile: { w: 600, h: 1100, q: .46, k: .46 } };
export function frameTable(mode) {
  const { k } = SIZES[mode], ps = [];
  for (const [a, b, n] of RUNS) { const m = 2 * Math.max(3, Math.round(n * k)); for (let i = 0; i < m; i++) ps.push(+(a + (b - a) * i / m).toFixed(4)); }
  return [...ps, 1];
}
const ramp = (n) => Array.from({ length: n }, (_, i) => +(i / n).toFixed(4));
export const INTRO = { desktop: ramp(20), mobile: ramp(12) };
// Fixed cameras for the other pages, taken inside the same world.
export const STILLS = [
  { name: 'market', w: 1600, h: 800, p: 1, cam: { pos: [-1.5, 2.3, 24], target: [1.2, 1.9, 0], fov: 38 } },
  { name: 'counter', w: 1600, h: 800, p: .82, cam: { pos: [.9, 1.75, -.25], target: [.1, 1.3, -3.1], fov: 38, shiftX: .16 } },
  { name: 'tote', w: 1600, h: 800, p: .62, cam: { pos: [1.35, 1.95, -2.6], target: [.42, 1.98, -4.9], fov: 30, shiftX: .16 } },
  { name: 'draft', w: 1600, h: 800, p: .318, cam: { pos: [-5.2, 1.3, 9], target: [0, 2.2, 0], fov: 35, shiftX: .17 } },
  { name: 'door', w: 1100, h: 1300, p: .5, cam: { pos: [3.7, 1.6, 5.4], target: [2.1, 1.85, 0], fov: 38 } },
  { name: 'messages', w: 1600, h: 800, p: .06, cam: { pos: [.6, 1.7, 6.9], target: [0, 1.82, 0], fov: 34, shiftX: .2 } },
  { name: 'shop', w: 1600, h: 1000, p: .47, cam: { pos: [2.4, 1.9, 11.4], target: [.1, 2.2, 0], fov: 32 } }
];
