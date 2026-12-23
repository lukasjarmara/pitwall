import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import * as now from '../sim/race.js'; import * as then from './reference/race.js'; import { makeWeather } from './reference/weather.js'; import { FIELD, HYPER } from '../scripts/house.js'; import { sandbox } from '../sim/sandbox.js'; import { runRace } from '../contest/race.mjs';
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), AI = ['opus', 'astra', 'neon'].map(name => ({ name, source: read(`../contest/round-1/${name}.js`) }));
const track = [now, then].map(m => m.loadTrack(JSON.parse(read('../tracks/spa.json'))));
const all = r => JSON.parse(JSON.stringify({ log: r.log, passes: r.passes.length, result: r.result(), order: r.order.map(c => c.i), step: r.step, wet: [...r.wet], cars: r.cars.map(c => [c.laps, c.d, c.v, c.fuel, c.fuelUsed, c.tyres, c.Teng, c.Tbrk, c.pads, c.engine, c.damage, c.floor, c.setup, { ...c.ctl, line: 0 }, c.say]) }));
const races = [
  { minutes: 40, seed: 1, rain: 0 }, { minutes: 60, seed: 14, rain: 1, start: 20, ai: true }, { minutes: 30, seed: 27, rain: 3, cautionEvery: 0.3 },
  { laps: 8, seed: 40, rain: 0.4, wet: 0.4 }, { minutes: 90, seed: 53, rain: 0.6, start: 4, ai: true }, { minutes: 20, seed: 66, rain: 1, quiet: true },
];
// One car at a time: how cars deal with each other has been corrected since (see "passes" below).
const LONE = [HYPER[0], HYPER[2], HYPER[4], FIELD[0], FIELD[5], FIELD[9]], AIS = AI.flatMap(x => ['hypercar', 'gt3'].map(cls => ({ ...x, class: cls })));
for (const { ai, ...o } of races) test(`a lone car drives the same race as in the original simulator: ${JSON.stringify(o)}`, () => {
  const old = cls => then.practiceFor(track[1], makeWeather({ seed: o.seed, hours: o.minutes / 60, start: o.start, rain: o.rain }), 100, cls);      // practice has changed since
  for (const c of ai ? AIS : LONE) {
    const [a, b] = [now, then].map((m, i) => { const r = new m.Race({ ...o, track: track[i], cars: [c.source ? { name: c.name, class: c.class, practice: old(c.class), script: sandbox(c.source, c.name) } : c] }); r.run(); return all(r); });
    assert.deepEqual(a, b, c.name);
  }
});
test('passes: nobody gets by on the road without a pass being counted', () => {
  let swaps = 0, missed = 0;
  for (const seed of [1, 2, 3]) {
    const cars = [...HYPER, ...FIELD.slice(0, 10)], r = new now.Race({ track: track[0], minutes: 40, seed, rain: 0, cars }), was = {}, fine = {}; let n = 0;
    while (!r.finished) {
      r.advance(0.3); const odd = r.cars.map(c => c.pit || c.out_ || c.slowFor > 0 || c.damage > 0.3); for (; n < r.passes.length; n++) fine[r.passes[n].by + ' ' + r.passes[n].on] = r.t;
      for (const a of r.cars) for (const b of r.cars) if (a !== b && a.cls === b.cls) {
        const k = a.i + ' ' + b.i, gap = a.d - b.d; if (odd[a.i] || odd[b.i] || r.sc || r.flag || r.t < 60) fine[k] = r.t;
        if (gap < -8) was[k] = gap > -300; else if (gap > 8) { if (was[k] && gap < 300) { swaps++; if (!(fine[k] > r.t - 40)) missed++; } was[k] = false; }
      }
    }
  }
  assert.ok(swaps > 100, `${swaps} swaps`); assert.ok(missed <= swaps * 0.03, `${missed} of ${swaps} not counted`);
});
test('one time limit around many answers gives the same race as a limit on each', () => {
  const hang = { name: 'hang', source: `export function prepare() { return {}; } export function drive(s) { while (s.time > 300); return { corner: 60 }; }` };
  for (const contestants of [AI, [AI[0], hang]]) { const o = { contestants, start: 'middle', minutes: 15, rain: 1, hour: 14, seed: 5 }, x = runRace(o); assert.deepEqual(x, runRace({ ...o, strict: true })); if (contestants[1] === hang) assert.match(x.find(c => c.team === 'hang').error, /Switched off/); }
});
// A faster car catches a slower one, over and over.
const chase = (front, back, seeds = 60) => {
  let passed = 0; const seen = { inside: 0, outside: 0 }, base = { corner: 74, brake: 74, exit: 74, engine: 80, limits: 10, attack: 50, defend: 50, line: 50 };
  for (let seed = 1; seed <= seeds; seed++) {
    const car = (o, fuel) => ({ name: 'x', class: 'gt3', script: { prepare: () => ({ setup: { wing: 45, rideHeight: 70 }, tyre: 'medium', fuel }), drive: () => ({ ...base, ...o }) } }), r = new now.Race({ track: track[0], laps: 5, seed, rain: 0, cars: [car(front, 80), car(back, 30)] }), b = r.cars[1]; let was = null, side = null;
    while (!r.finished) {
      r.advance(0.1); const lane = b.side ? Math.sign(r.view(b).alongside.line === 'inside' ? track[0].corners[b.seg].turn : -track[0].corners[b.seg].turn) : null;
      if (lane && was) assert.equal(lane, was, 'changed side while alongside'); if (lane && !was) seen[r.view(b).alongside.line]++; was = lane;
    }
    if (r.passes.some(p => p.by === 1)) passed++;
  }
  return { passed, ...seen };
};
test('passes: attack, defend and line do what the rules say, and nobody changes side while alongside', () => {
  const plain = chase({}, {}), guarded = chase({ defend: 100 }, {}), open = chase({ defend: 1 }, {}), eager = chase({}, { attack: 100 }), round = chase({}, { line: 100 }), up = chase({}, { line: 1 }), all = JSON.stringify({ plain, guarded, open, eager, round, up });
  assert.ok(guarded.passed < open.passed && eager.passed > plain.passed, all); assert.ok(guarded.inside < open.inside / 4, all);
  assert.ok(round.outside / round.inside > 2 * up.outside / up.inside, all);
});
