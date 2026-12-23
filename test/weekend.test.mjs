import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { Race, loadTrack } from '../sim/race.js'; import { qualify } from '../sim/weekend.js'; import { sandbox } from '../sim/sandbox.js'; import { DEVELOPMENT, cleanDevelopment, developed, leastDriving } from '../sim/car.js'; import { FIELD, HYPER } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url)))), calm = { corner: 74, brake: 74, exit: 74, limits: 1 }, median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const race = (script, o = {}, cls = 'gt3') => { const r = new Race({ track: T, seed: 2, rain: 0, cautionEvery: 1e9, laps: 6, cars: [{ name: 'a', class: cls, script: { prepare: () => ({ setup: { rideHeight: 90 } }), drive: () => calm, ...script } }], ...o }); r.run(); return r; };
test('development: 100 points at most, none lost by not asking, each worth less than the one before', () => {
  const sum = d => Object.values(cleanDevelopment(d)).reduce((a, b) => a + b, 0);
  for (const d of [null, { engine: 500, aero: 500 }, { engine: 1e9, tyres: 'x', fuel: -50 }, 'x']) assert.ok(Math.abs(sum(d) - 100) < 1e-9); assert.equal(sum({ engine: 30 }), 30); assert.equal(sum({ engine: NaN, bogus: 100 }), 0);
  assert.deepEqual(developed(cleanDevelopment(null)), Array(6).fill(1));
  const at = n => developed(cleanDevelopment({ engine: n }))[0]; assert.ok(at(50) - at(25) < at(25) - at(0) && at(100) > at(50));
});
test('each area does what its name says', () => {
  const stop = s => ({ ...calm, pit: s.lap === 3 ? { tyre: 'medium', fuel: 0 } : null }), car = k => race({ development: { gt3: { [k]: 100 } }, drive: stop, prepare: () => ({ fuel: 70, setup: { rideHeight: 90 } }) }, { laps: 8 }), C = Object.fromEntries(Object.keys(DEVELOPMENT).map(k => [k, car(k)])), c = k => C[k].cars[0], sum = k => c(k).laps.reduce((a, b) => a + b), stopped = k => C[k].log.find(e => e.stop).stop;
  assert.ok(sum('engine') < sum('cooling') && sum('aero') < sum('cooling')); assert.ok(c('cooling').Teng < c('fuel').Teng - 5 && c('cooling').engine > c('fuel').engine); assert.ok(Math.max(...c('tyres').tyres.wear) < Math.max(...c('fuel').tyres.wear) * 0.75); assert.ok(c('fuel').fuel > c('tyres').fuel + 3); assert.ok(stopped('pits') < stopped('fuel') * 0.7);
});
test('a script in the sandbox keeps one development for good', () => {
  const s = sandbox(`export const development = { gt3: { pits: 100 } }; export function prepare(b) { development.gt3 = { engine: 100 }; return {}; } export function drive() { return {}; }`); const r = race(s, { laps: 1 }); assert.equal(r.cars[0].development.pits, 100); assert.deepEqual(s.development, { gt3: { pits: 100 } });
});
const pace = driver => median(race({ prepare: () => ({ driver, setup: { rideHeight: 90 } }) }, { laps: 9, crew: true }).cars[0].laps);
test('a Bronze is about two seconds slower than a pro, a Silver well under one', () => { const p = pace('pro'), s = pace('silver') - p, b = pace('bronze') - p; assert.ok(s > 0.3 && s < 1.2 && b > 1.6 && b < 3, `${s} ${b}`); });
test('a driver change costs nothing while the car is refuelled', () => {
  const stop = pit => { const r = race({ prepare: () => ({ driver: 'bronze', fuel: 30 }), drive: s => ({ ...calm, pit: s.lap === 2 ? pit : null }) }, { laps: 4, crew: true }); return [r.log.find(e => e.stop).stop, r.cars[0].driver]; };
  const [full, a] = stop({ fuel: 60, driver: 'silver' }), [same, b] = stop({ fuel: 60 }), [splash, c] = stop({ fuel: 2, driver: 'pro' }), [bad, d] = stop({ fuel: 2, driver: 'nobody' }); assert.deepEqual([a, b, c, d], ['silver', 'bronze', 'pro', 'bronze']); assert.equal(full, same); assert.ok(splash > 22.9 && bad < 5, `${splash} ${bad}`);
});
test('every driver has to drive the minimum, and a tired one is slower', () => {
  const o = { minutes: 360, laps: undefined, crew: true }, stop = pick => ({ prepare: () => ({ driver: 'bronze', setup: { rideHeight: 90 } }), drive: s => ({ ...calm, corner: 60, pit: s.fuel < 10 ? { fuel: 110, tyre: 'medium', driver: pick(s) } : null }) });
  const lazy = race(stop(() => 'pro'), o), fair = race(stop(s => [...s.crew].sort((a, b) => a.minutes - b.minutes)[0].name), o), x = lazy.result()[0], y = fair.result()[0];
  assert.equal(x.time, null); assert.equal(x.status, 'driver below the minimum time'); assert.ok(y.time && y.driven.every(m => m >= 105), String(y.driven)); assert.equal(leastDriving('hypercar', 'first', 1440), 360); assert.equal(leastDriving('hypercar', 'first', 360), 0);
  const L = lazy.cars[0].laps, late = median(L.slice(-20)), early = median(L.slice(35, 55)); assert.ok(late > early + 1.2, `${early} ${late}`);
});
test('short races have no crew', () => { let seen; race({ prepare(b) { seen = b.crew; return { driver: 'bronze' }; }, drive(s) { seen ??= s.crew ?? s.driver; return calm; } }); assert.equal(seen, null); });
const field = (extra, seed = 3) => qualify({ track: T, seed, rain: 0, start: 13, cars: [...HYPER.slice(0, 3), ...FIELD.slice(2, 6), ...extra].map((c, i) => ({ ...c, seat: i })) });
test('qualifying sets the grid by best lap, and carries practice laps and memory into the race', () => {
  const src = `export function qualify(b) { b.memory.a = b.practice({ laps: 20 }).lapsLeft + b.session; return { tyre: 'soft', fuel: 25, controls: s => { s.memory.who = s.driver; return { corner: 80, brake: 80, exit: 78 }; } }; } export function prepare(b) { b.memory.b = [b.memory.a, b.memory.who, b.practice({ laps: 30 }).laps.length, b.practice({ laps: 1 }), b.qualifying.findIndex(x => x.name === 'me') + 1 === b.race.grid, b.session].join(); return {}; } export function drive(s) { return { say: s.memory.b }; }`;
  const q = field([{ name: 'me', class: 'gt3', script: sandbox(src) }]), again = field([{ name: 'me', class: 'gt3', script: sandbox(src) }]); assert.deepEqual(q.times, again.times);
  for (const cls of ['hypercar', 'gt3']) { const t = q.times[cls].map(x => x.best); assert.ok(t.every(Boolean)); assert.deepEqual(t, [...t].sort((a, b) => a - b)); assert.deepEqual(q.grid.filter(c => c.class === cls).map(c => c.name), q.times[cls].map(x => x.name)); }
  const gt3 = q.grid.filter(c => c.class === 'gt3'), r = new Race({ track: T, seed: 1, rain: 0, laps: 1, crew: true, qualifying: q.times, cars: gt3 }); r.run(); const me = r.cars.find(c => c.name === 'me'); assert.equal(me.errors, undefined, me.error); assert.equal(me.say, '10qualifying,bronze,10,,true,race');
});
test('a lap over the track limits does not count in qualifying, and a broken script only hurts itself', () => {
  const wild = { name: 'wild', class: 'gt3', script: { qualify: () => ({ fuel: 40, controls: { corner: 80, limits: 100 } }) } }, bad = { name: 'bad', class: 'gt3', script: { qualify() { throw new Error('x'); } } }; let fewer = 0;
  for (let seed = 1; seed < 6; seed++) { const q = field([wild, bad], seed); assert.equal(q.times.gt3.length, 6); if (!q.times.gt3.find(x => x.name === 'wild').best) fewer++; assert.ok(q.grid.find(c => c.name === 'bad').qualifyingErrors >= 1); } assert.ok(fewer > 0);
});
test('a crash in practice brings out no safety car', () => {
  let seen = 0, hurt = 0;
  for (let seed = 0; seed < 40; seed++) { const r = new Race({ track: T, laps: 8, seed, quiet: true, rain: 0, air: 20, cars: [{ name: 'x', script: { drive(s) { seen += s.safetyCar; hurt = Math.max(hurt, s.damage); return { corner: 100, brake: 100, exit: 100, limits: 100 }; } } }] }); r.run(); }
  assert.ok(hurt > 0); assert.equal(seen, 0);
});
test('a warning on the way out of the garage does not cost the first lap', () => {
  // wide on the way out, quick on the first lap and slow after it: the best lap must be that first one
  let kept = 0;
  for (let seed = 0; seed < 12; seed++) {
    const seen = {}, cars = Array.from({ length: 8 }, (_, i) => ({ name: 'c' + i, class: 'hypercar', script: { qualify: () => ({ fuel: 30, controls: s => { if (s.lap >= 1) seen[i] ??= s.warnings; return s.lap < 2 ? { ...calm, limits: s.lap < 1 ? 100 : 0 } : { corner: 20, brake: 20, exit: 20, engine: 20, limits: 0 }; } }), drive: () => calm } }));
    const { times } = qualify({ track: T, cars, seed, rain: 0, start: 13 }); kept += times.hypercar.filter(x => seen[x.name.slice(1)] && x.best < 131).length;
  }
  assert.ok(kept > 12, `${kept}`);
});
