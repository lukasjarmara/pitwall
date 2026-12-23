import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import * as now from '../sim/race.js'; import * as then from './reference/race.js'; import { FIELD, HYPER } from '../scripts/house.js'; import { sandbox } from '../sim/sandbox.js'; import { runRace } from '../contest/race.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), AI = ['opus', 'astra', 'neon'].map(name => ({ name, source: read(`../contest/round-1/${name}.js`) }));
const track = [now, then].map(m => m.loadTrack(JSON.parse(read('../tracks/spa.json'))));
const all = r => JSON.parse(JSON.stringify({ log: r.log, passes: r.passes, result: r.result(), order: r.order.map(c => c.i), step: r.step, wet: [...r.wet], cars: r.cars.map(c => [c.laps, c.d, c.v, c.fuel, c.fuelUsed, c.tyres, c.Teng, c.Tbrk, c.pads, c.engine, c.damage, c.floor, c.setup, c.ctl, c.say]) }));
const races = [
  { minutes: 40, seed: 1, rain: 0 }, { minutes: 60, seed: 14, rain: 1, start: 20, ai: true }, { minutes: 30, seed: 27, rain: 3, cautionEvery: 0.3 },
  { laps: 8, seed: 40, rain: 0.4, wet: 0.4 }, { minutes: 90, seed: 53, rain: 0.6, start: 4, ai: true }, { minutes: 20, seed: 66, rain: 1, quiet: true },
];
for (const { ai, ...o } of races) test(`the same race as the original simulator: ${JSON.stringify(o)}`, () => {
  const [a, b] = [now, then].map((m, i) => { const r = new m.Race({ ...o, track: track[i], cars: [...HYPER, ...FIELD.slice(0, 7), ...ai ? AI.map((x, i) => ({ name: x.name, class: i ? 'gt3' : 'hypercar', script: sandbox(x.source, x.name) })) : []] }); r.run(); return all(r); });
  assert.deepEqual(a, b);
});
test('one time limit around many answers gives the same race as a limit on each', () => {
  const hang = { name: 'hang', source: `export function prepare() { return {}; } export function drive(s) { while (s.time > 300); return { corner: 60 }; }` };
  for (const contestants of [AI, [AI[0], hang]]) { const o = { contestants, start: 'middle', minutes: 15, rain: 1, hour: 14, seed: 5 }, x = runRace(o); assert.deepEqual(x, runRace({ ...o, strict: true })); if (contestants[1] === hang) assert.match(x.find(c => c.team === 'hang').error, /Switched off/); }
});
