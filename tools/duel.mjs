// Clean passes between two otherwise equal cars that start together. node tools/duel.mjs
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { driver } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))));
for (const [a, b] of [[60, 25], [50, 20], [80, 30]]) for (const first of [0, 1]) {
  let low = 0, high = 0, ahead = 0, stuck = 0, N = 120, gap = 0; const f = (n, w) => driver(n, { pace: 72, limits: 10, setup: { wing: w, gearing: Math.max(10, 75 - w * .55) } }), H = f('high', a), Lo = f('low', b);
  for (let s = 0; s < N; s++) { const r = new Race({ track: T, laps: 10, seed: s, rain: 0, air: 20, cars: first ? [Lo, H] : [H, Lo], cautionEvery: 1e9 }); r.run(); for (const p of r.passes) if (!p.free) r.cars[p.by].name === 'low' ? low++ : high++; ahead += r.result()[0].name === 'low'; }
  console.log(`wing ${a} v ${b}, ${first ? 'low' : 'high'} wing starts ahead: low passes ${(low / N).toFixed(2)}, high passes ${(high / N).toFixed(2)} a race; low wing finishes ahead ${Math.round(ahead / N * 100)} %`);
}
