import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { Race, loadTrack } from '../sim/race.js'; import { sandbox } from '../sim/sandbox.js'; import { FIELD, HYPER } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))));
const one = (script, o = {}) => { const r = new Race({ track: T, laps: 2, seed: 1, rain: 0, cars: [{ name: 'a', script }, { name: 'b', script: o.other ?? { drive: () => null } }] }); r.run(); return r; };
test('a script cannot spoil the forecast of the others', () => { let seen; one({ drive(s) { s.forecast.length = 0; } }, { other: { drive(s) { seen = s.forecast.length; } } }); assert.equal(seen, 9); one({ drive(s) { for (const f of s.forecast) f.mm = 99; } }, { other: { drive(s) { seen = Math.max(...s.forecast.map(f => f.mm)); } } }); assert.ok(seen < 99); });
test('practice stops at 100 laps whatever is asked for', () => { for (const laps of [NaN, Infinity, -3, 'x', null, 7]) { let n = 0, calls = 0; one({ prepare(b) { for (let r; calls < 200 && (r = b.practice({ laps, fuel: 40, air: 'x', wet: NaN })); calls++) n += r.laps.length; } }); assert.ok(calls < 200 && n <= 100, `${laps}: ${n} laps in ${calls} calls`); } });
test('a script that fails anywhere only hurts itself', () => {
  const boom = () => { throw new Error('x'); }, evil = { get fuel() { boom(); } };
  for (const s of [{ prepare: boom }, { prepare: () => evil }, { prepare: () => ({ tyre: 'constructor', fuel: Symbol(), setup: null }) }, { drive: () => ({ pit: evil }) }, { drive: () => ({ pit: { tyre: 'constructor', fuel: 1n, setup: { wing: Symbol() } } }) }, { drive: () => ({ say: Object.create(null) }) }, { drive: () => { throw Object.create(null); } }]) for (const c of one(s).cars) assert.ok(c.done && Number.isFinite(c.d) && c.laps.every(Number.isFinite));
});
test('nobody passes on the track behind the safety car', () => {
  for (let seed = 40; seed < 52; seed++) { const r = new Race({ track: T, minutes: 45, seed, rain: 0.5, cautionEvery: 0.25, cars: [...HYPER, ...FIELD] }); let was = null;
    while (!r.finished) { r.tick(); if (r.flag) break; if (!r.sc) { was = null; continue; }
      const now = r.cars.map(c => c.pit || c.out_ || c.slowFor > 0 ? null : c.d); if (was) for (let i = 0; i < now.length; i++) for (let j = 0; j < now.length; j++) if (was[i] != null && was[j] != null && now[i] != null && now[j] != null) { const g = Math.floor((was[i] - was[j]) / r.L), h = Math.floor((now[i] - now[j]) / r.L); assert.ok(g === h, `seed ${seed} t ${r.t.toFixed(1)}: ${r.cars[i].name} and ${r.cars[j].name}`); }
      was = now; } }
});
const code = (drive, prepare = '{ return {}; }') => `export const name = 'Box';\nexport function prepare(b) ${prepare}\nexport function drive(s) ${drive}`;
test('a script in the sandbox races like any other', () => {
  const src = code(`{ s.memory.n = (s.memory.n ?? 0) + 1; return { corner: 70, lift: 20, say: b0 + s.memory.n }; }`, `{ b0 = 'c' + b.memory.constructor.name; const p = b.practice({ laps: 3, controls: s => ({ corner: s.corner + 60 }) }); return { fuel: 30, setup: { wing: p.laps.length * 10 } }; }`) + `\nlet b0;`;
  const r = one(sandbox(src)), c = r.cars[0]; assert.equal(c.errors, undefined, c.error); assert.equal(c.setup.wing, 30); assert.match(c.say, /^cObject\d\d$/); assert.equal(c.ctl.corner, 70); assert.equal(sandbox(src).name, 'Box');
});
test('a script in the sandbox cannot reach out, use chance or hang the race', () => {
  for (const x of ['process.exit()', 'require("fs")', 'fetch("x")', 'Date.now()', 'Math.random()', 'eval("1")', 's.constructor.constructor("return process")()', 'globalThis.constructor.constructor("return process")()']) { const c = one(sandbox(code(`{ ${x}; return { corner: 1 }; }`))).cars[0]; assert.ok(c.errors > 0 && c.ctl.corner !== 1, x); }
  const c = one(sandbox(code('{ while (true); }'))).cars[0]; assert.match(c.error, /Switched off/); assert.ok(c.done);
  assert.throws(() => sandbox('import fs from "fs";')); });
