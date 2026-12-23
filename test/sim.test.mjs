import fs from 'fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { Race, loadTrack } from '../sim/race.js'; import { FIELD } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url)))), go = (o = {}) => { const r = new Race({ track: T, minutes: 40, seed: 9, rain: 1, cars: FIELD, ...o }); r.run(); return r; };
test('same seed, same race', () => assert.equal(JSON.stringify(go().log), JSON.stringify(go().log)));
test('weather does not depend on who starts where', () => assert.deepEqual(go().weather.cells, go({ cars: [...FIELD].reverse() }).weather.cells));
test('a script that returns rubbish or crashes cannot break the race', () => { const bad = [{ drive: () => ({ corner: NaN, brake: 1e9, lift: -5, pit: { tyre: 'x', fuel: 'lots', setup: { wing: 'a', nope: 3 } } }) }, { drive() { throw new Error('x'); } }, { prepare: () => null, drive: () => null }]; const r = go({ cars: bad.map((script, i) => ({ name: 'b' + i, script })) }); for (const c of r.cars) { assert.ok(Number.isFinite(c.d) && Number.isFinite(c.fuel)); for (const k in c.ctl) assert.ok(c.ctl[k] >= 0 && c.ctl[k] <= 400); } });
