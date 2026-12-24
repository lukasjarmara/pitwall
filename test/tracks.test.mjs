import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { runRace } from '../contest/race.mjs';
const dir = new URL('../tracks/', import.meta.url), ids = fs.readdirSync(dir).map(f => f.replace('.json', '')), source = fs.readFileSync(new URL('../contest/example.js', import.meta.url), 'utf8');
for (const id of ids) test(id, () => {
  const t = loadTrack(JSON.parse(fs.readFileSync(new URL(id + '.json', dir)))), at = j => (j + t.n) % t.n;
  // corners follow one another, at most touching, and each turns one way
  t.corners.forEach((c, i) => { const next = t.corners[i + 1]; assert.ok(c.start < c.end && (!next || c.end <= next.start), c.name); assert.ok(c.tight >= c.start && c.tight <= c.end, c.name); });
  assert.ok(t.pit.entry > t.n / 2 && t.pit.entry < t.pit.box && t.pit.box < t.n && t.pit.exit < t.n / 4);
  assert.ok(Math.max(...t.k.map((k, j) => Math.abs(k - t.k[at(j - 1)]))) < 0.02 && Math.max(...t.grade.map(Math.abs)) < 0.2);
  // a normal lap is close to what the scripts are told
  for (const cls of ['gt3', 'hypercar']) { const r = new Race({ track: t, laps: 4, seed: 1, quiet: true, rain: 0, air: 20, cars: [{ name: 'x', class: cls, fuel: 60, script: { drive: () => ({}) } }] }); r.run(); const typical = t.lap?.[cls] ?? { gt3: 140, hypercar: 126 }[cls]; assert.ok(Math.abs(r.cars[0].best / typical - 1) < 0.025, `${cls} ${r.cars[0].best}`); }
  // `lastPitCall` is the last chance to stop on this lap: asked there the car stops now, asked one corner later it stops a lap later
  let told; const stopLap = ask => { const r = new Race({ track: t, laps: 5, seed: 1, rain: 0, air: 20, cars: [{ name: 'x', class: 'gt3', fuel: 60, script: { prepare(b) { told = b.track; return {}; }, drive: s => s.lap === 2 && ask(s) ? { pit: { fuel: 5 } } : {} } }] }); r.run(); return r.log.find(e => e.stop)?.lap; };
  let after = false; assert.equal(stopLap(s => s.lastPitCall), 2); assert.equal(stopLap(s => s.corner === told.pit.corner), 2);
  const late = stopLap(s => { const now = after; after = s.lastPitCall; return now; }); assert.ok(late === 3 || (told.pit.corner === 0 && late === undefined), `late ${late}`);
  // it is true once a lap, and never at the start or just after the pit exit
  const calls = [], r = new Race({ track: t, laps: 5, seed: 1, rain: 0, air: 20, cars: [{ name: 'x', class: 'gt3', fuel: 60, script: { drive: s => { if (s.lastPitCall) calls.push(s.lap); return s.lap === 2 && s.lastPitCall ? { pit: { fuel: 5 } } : {}; } } }] }); r.run(); assert.deepEqual(calls, [1, 2, 3, 4, 5]);
  assert.equal(told.map.curve.length, t.n); assert.ok(Math.abs(told.map.step * t.n - told.length) < 1 && told.pit.entry < told.length && told.corners.every(c => c.start < c.end));
  const rows = runRace({ track: id, contestants: [{ name: 'A', source }], start: 'middle', minutes: 60, rain: 0, hour: 13, seed: 3 });
  for (const x of rows) { assert.ok(x.time, x.status); assert.equal(x.errors, 0); }
});
