import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { Race, loadTrack } from '../sim/race.js'; import { FIELD, HYPER } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))));
test('nobody passes on the track behind the safety car, seeds 46 to 51', () => {
  for (let seed = 46; seed < 52; seed++) { const r = new Race({ track: T, minutes: 45, seed, rain: 0.5, cautionEvery: 0.25, cars: [...HYPER, ...FIELD] }); let was = null;
    while (!r.finished) { r.tick(); if (r.flag) break; if (!r.sc) { was = null; continue; }
      const now = r.cars.map(c => c.pit || c.out_ || c.slowFor > 0 ? null : c.d); if (was) for (let i = 0; i < now.length; i++) for (let j = 0; j < now.length; j++) if (was[i] != null && was[j] != null && now[i] != null && now[j] != null) { const g = Math.floor((was[i] - was[j]) / r.L), h = Math.floor((now[i] - now[j]) / r.L); assert.ok(g === h, `seed ${seed} t ${r.t.toFixed(1)}: ${r.cars[i].name} and ${r.cars[j].name}`); }
      was = now; } }
});
