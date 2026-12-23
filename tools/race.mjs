// node tools/race.mjs <minutes> <seeds> [rain] : races with rotating grids; results, where passes happen, weather, speed.
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { FIELD } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url)))), min = +(process.argv[2] ?? 60), N = +(process.argv[3] ?? 12), rain = +(process.argv[4] ?? 0.4);
const S = {}, at = {}, ev = {}; let passes = 0, free = 0, t0 = Date.now(), sc = 0;
for (let k = 0; k < N; k++) {
  const cars = FIELD.map((_, i) => ({ ...FIELD[(i + k) % FIELD.length], seat: i })), r = new Race({ track: T, cars, minutes: min, seed: 100 + Math.floor(k / 12), rain }); const res = r.run();
  for (const x of res) { const s = S[x.name] ??= { name: x.name, place: 0, wins: 0, gain: 0, passes: 0, slips: 0, stops: 0, out: 0, best: 999, dmg: 0, eng: 0, err: '' }; s.place += x.place / N; s.wins += x.place === 1; s.gain += (x.grid - x.place) / N; s.passes += x.passes / N; s.slips += x.mistakes / N; s.stops += x.stops / N; s.out += !x.time; s.best = Math.min(s.best, x.best ?? 999); s.dmg += x.damage / N; s.eng += x.engine / N; s.err ||= x.error ?? ''; }
  for (const p of r.passes) { if (p.free) free++; else { passes++; const j = Math.floor(p.s / T.ds), c = T.corners[T.seg[j]], key = p.straight ? 'straight to ' + c.name : 'in ' + c.name; at[key] = (at[key] ?? 0) + 1; } }
  for (const e of r.log) ev[e.type] = (ev[e.type] ?? 0) + 1;
  if (k === 0) console.log(res.slice(0, 12).map(x => `${x.place}. ${x.name} (${x.grid}) ${x.laps}L ${x.time ? x.time.toFixed(0) : x.status} stops ${x.stops}`).join('\n'));
}
console.table(Object.values(S).sort((a, b) => a.place - b.place).map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]))));
console.log('passes per race', (passes / N).toFixed(1), 'of cars in trouble', (free / N).toFixed(1), at); console.log('events per race', Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, +(v / N).toFixed(1)])), ((Date.now() - t0) / N).toFixed(0) + ' ms a race');
