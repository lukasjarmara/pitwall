import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { Race, loadTrack } from '../sim/race.js'; import { realDay, dayNumbers, DIFFERENCES } from '../sim/day.js'; import { mem, RACE } from '../sim/engine.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url)))), quiet = { drive: () => ({ corner: 74, brake: 74, exit: 74, limits: 1 }) };
const run = (o, script = quiet) => { const r = new Race({ track: T, laps: 6, seed: 3, rain: 0, cars: [{ name: 'a', script }], ...o }); r.run(); return r; };
const practice = (o, runs) => { let out; run(o, { ...quiet, prepare(b) { out = runs.map(x => b.practice(x)); return { setup: { rideHeight: 80 } }; } }); return out; };
test('every difference stays inside its limit and is picked by the name of the weekend', () => {
  assert.deepEqual(realDay('x'), realDay('x')); assert.notDeepEqual(realDay('x'), realDay('y'));
  const seen = DIFFERENCES.map(() => [9, -9]);
  for (let i = 0; i < 400; i++) dayNumbers(realDay(i)).forEach((x, k) => { const [, , least, most] = DIFFERENCES[k], d = (x - least) / (most - least); assert.ok(d >= 0 && d <= 1); seen[k] = [Math.min(seen[k][0], d), Math.max(seen[k][1], d)]; });
  for (const [lo, hi] of seen) assert.ok(lo < 0.05 && hi > 0.95);
});
test('the core has the same number of differences', () => { const r = run({ day: Object.fromEntries(DIFFERENCES.map(([n, how], i) => [n, how === 'x' ? 1 + i / 1e4 : i / 1e6])) }); assert.deepEqual([...mem().subarray(r.at + RACE.day, r.at + RACE.day + DIFFERENCES.length)], dayNumbers(r.o.day)); assert.equal(Object.values(RACE).filter(i => i > RACE.day).length, 0); });
test('each difference does what its name says', () => {
  const base = { fuel: 60, laps: 6 }, car = d => run({ ...base, day: d }).cars[0], a = car({}), sum = c => c.laps.reduce((x, y) => x + y);
  for (const [name, value, slower] of [['grip', 0.985, 1], ['medium grip', 0.99, 1], ['gt3 drag', 1.04, 1], ['gt3 downforce', 0.95, 1], ['gt3 power', 0.98, 1], ['tyre drop-off', 1.5, 1], ['soft grip', 0.99, 0], ['hypercar drag', 1.04, 0], ['hypercar fuel use', 1.06, 0]]) { const d = sum(car({ [name]: value })) - sum(a); assert.ok(slower ? d > 0 : d === 0, `${name}: ${d}`); }
  assert.ok(car({ 'gt3 fuel use': 1.06 }).fuel < a.fuel && car({ 'medium wear': 1.25 }).tyres.wear[0] > a.tyres.wear[0] && car({ 'gt3 engine cooling': 0.88 }).Teng > a.Teng && car({ 'gt3 brake heat': 1.1 }).Tbrk[0] > a.Tbrk[0] && car({ 'gt3 pad wear': 1.2 }).pads < a.pads && car({ 'gt3 engine wear': 1.25 }).engine < a.engine && car({ 'tyre heat': 1.1 }).tyres.T[0] > a.tyres.T[0]);
});
test('practice is driven on the real track of that weekend', () => {
  const o = { day: { 'gt3 fuel use': 1.06, 'medium wear': 1.25 } }, p = { tyre: 'medium', laps: 6, controls: quiet.drive(), setup: { rideHeight: 80 } }, [a] = practice(o, [p]), [b] = practice({}, [p]);
  assert.ok(Math.abs(a.fuelPerLap / b.fuelPerLap - 1.06) < 0.01); assert.ok(a.tyreWear[0] / b.tyreWear[0] > 1.15); });
test('practice uses the weather of the start and nothing a script asks for', () => {
  const o = { minutes: 60, laps: undefined, rain: 3, seed: 8, start: 9 }; let seen = [], air, wet; new Race({ track: T, cars: [{ name: 'a', script: { prepare(b) { air = b.air; wet = b.wet; b.practice({ laps: 8, air: 40, wet: 1, controls: s => { seen.push([s.air, ...s.wet, ...s.rain, s.trackTemp]); return {}; } }); return {}; } } }], ...o });
  assert.ok(seen.length > 100 && seen.every(x => x[0] === air && Math.abs(x[1] - (wet[0] + wet[1] + wet[2]) / 3) < 0.01)); assert.equal(new Set(seen.map(String)).size, 1); });
test('practice laps vary a little, and the same weekend gives the same practice', () => {
  const p = { laps: 6, controls: quiet.drive(), setup: { rideHeight: 100 } }, [a, b] = practice({}, [p, p]), [c] = practice({}, [p]), gap = a.laps.map((x, i) => Math.abs(x - b.laps[i]));
  assert.deepEqual(a, c); assert.ok(Math.max(...gap) > 0 && Math.max(...gap) < 0.8, gap.join()); assert.equal(a.history.length, 6); });
test('a script finds no trace of the differences', () => { const o = { day: { grip: 0.98765 } }; let text = ''; run(o, { prepare(b) { const { practice, ...rest } = b; text += JSON.stringify(rest) + JSON.stringify(practice({ laps: 1 })); return {}; }, drive(s) { text += JSON.stringify(s); return {}; } }); assert.ok(!text.includes('98765') && !/drop-off|day/.test(text)); });
test('practice behind another car shows the slipstream of that weekend', () => {
  const p = { laps: 8, fuel: 40, controls: { ...quiet.drive(), attack: 1 }, setup: { rideHeight: 100 } }, at = day => practice({ day }, [p, { ...p, lead: true }]), [alone, behind] = at({}), [, strong] = at({ 'engine heat in traffic': 1.25 }), heat = x => x.history[0].engineTemp;      // the first lap: later a hot engine loses power and the car drops back
  assert.equal(behind.history.length, 8); assert.equal(behind.lapsLeft, 14); assert.ok(behind.history.every(h => h.gap > 0 && h.gap < 3)); assert.equal(alone.history[0].gap, undefined);
  assert.ok(heat(behind) > heat(alone) + 1 && heat(strong) > heat(behind), [alone, behind, strong].map(heat).join()); });
test('new tyres come out of the pits cold, kept ones stay warm', () => {
  const out = tyre => { const seen = []; run({ laps: 5 }, { prepare: () => ({ tyre: 'medium', fuel: 60 }), drive(s) { if (s.stops) seen.push(Math.max(...s.tyres.temp)); return { pit: s.lap === 2 ? { fuel: 5, tyre } : null }; } }); return seen[0]; };
  assert.ok(out('medium') < 45 && out(null) > 60, `${out('medium')} ${out(null)}`);
});
