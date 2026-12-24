// Turns a race into a recording the pit walls and viewers can play. `record(race, options)` runs the race to its end and returns the file's text.
// node feed/record.mjs <minutes> <seed> <rain> <out.js> [start hour] : the house drivers in one race.
import fs from 'fs'; import { pathToFileURL } from 'url'; import { ZONES } from '../sim/weather.js'; import { smooth } from './smooth.mjs';
const KIND = 'smhw', CTL = ['lift', 'brake', 'corner', 'exit', 'engine', 'limits', 'attack', 'defend'], f = (x, p = 0) => +x.toFixed(p);
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
class Grow { constructor(Type) { this.a = new Type(1 << 16); this.n = 0; } push(...v) { if (this.n + v.length > this.a.length) { const b = new this.a.constructor(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set(v, this.n); this.n += v.length; } text() { return b64(this.a.slice(0, this.n)); } }

// cars: [{ number, code, team }] in the order of the race's cars; team is null for the house drivers
export function record(r, { name, minutes, start, cars: tags }) {
  const T = r.track, L = r.L, N = r.cars.length, SEC = [0, 2240, 5120], every5 = minutes > 180 ? 4 : 1, slowStep = 5 * every5;
  const step = new Grow(Uint16Array), pace = new Grow(Uint16Array), slow = new Grow(Int16Array), world = [], laps = r.cars.map(() => []), cross = r.cars.map(() => [0, 0, 0]);
  const d0 = r.cars.map(c => Math.round(c.d * 10)), at = [...d0], setups = r.cars.map(c => [[0, { ...c.setup }]]), forecasts = []; let frames = 0, rows = 0;
  for (let t = 0; !r.finished && t < minutes * 60 + 600; t++) {
    r.cars.forEach((c, i) => { const d = Math.max(at[i], Math.round(c.d * 10)), mode = c.pit ? 3 : c.out_ ? 4 : c.mode; step.push(d - at[i]); at[i] = d; pace.push(Math.min(511, Math.round(c.v * 3.6)) | mode << 9 | (c.side ? 1 : 0) << 12); }); frames++;
    if (t % slowStep === 0) {
      rows++; for (const c of r.cars) slow.push(...[c.fuel * 10, c.fuelUsed / Math.max(.2, c.d / L) * 100, ...c.tyres.T, ...c.tyres.wear.map(x => x * 100), c.Teng, c.engine * 1000, ...c.Tbrk, c.pads * 100, c.damage * 100, c.floor * 100, c.penalty, c.warnings, c.stops, c.tyres.laps, KIND.indexOf(c.tyres.kind[0]), ...CTL.map(k => c.ctl[k])].map(Math.round));
      const w = r.weather, h = r.t / 3600; world.push([f(w.airAt(h), 1), f(w.trackAt(h), 1), ...[...Array(ZONES)].flatMap((_, z) => [f(w.rainAt(h, z), 1), f(r.wet[z] * 100)]), r.flag ? 2 : r.sc ? 1 : 0]);
    }
    if (t % 300 === 0) forecasts.push([t, r.weather.forecast(t / 3600)]);
    const was = r.cars.map(c => c.d), stops = r.cars.map(c => c.stops), done = r.cars.map(c => c.laps.length);
    r.advance(1);
    r.cars.forEach((c, i) => {
      for (const k of [1, 2]) { const a = ((was[i] % L) + L) % L, b = a + c.d - was[i]; if (a < SEC[k] && b >= SEC[k] && c.d > 0) cross[i][k] = t + (SEC[k] - a) / (b - a); }
      if (c.stops > stops[i] || c.setup.brakeBias !== setups[i].at(-1)[1].brakeBias) setups[i].push([t + 1, { ...c.setup }]);
      if (c.laps.length > done[i]) { const time = c.laps.at(-1), end = c.lapStart, s0 = end - time, s1 = cross[i][1] - s0, s2 = cross[i][2] - cross[i][1]; laps[i].push([f(end, 1), c.lap - 1, time, f(s1, 1), f(s2, 1), f(time - s1 - s2, 1), r.order.indexOf(c) + 1, KIND.indexOf(c.tyres.kind[0]), c.pit || c.stops > stops[i] ? 1 : 0]); }
    });
  }
  const road = a => Array.from(smooth(a), x => +x.toFixed(3)), col = a => a.map(x => +(+x).toFixed(2)), P = T.pit;
  return 'window.PIT_RACE=' + JSON.stringify({
    name, minutes, startHour: start, length: +L.toFixed(1), result: r.result().map(x => ({ car: x.car, place: x.place, classPlace: x.classPlace, laps: x.laps, time: x.time && f(x.time, 1), status: x.status })),
    cars: r.cars.map((c, i) => ({ id: i, number: tags[i].number, name: c.name, code: tags[i].code, team: tags[i].team ?? null, class: c.cls, grid: i + 1 })),
    track: { name: T.name, length: +L.toFixed(1), step: T.ds, x: road(T.x), y: road(T.y), left: [road(T.lx), road(T.ly)], right: [road(T.rx), road(T.ry)], height: road(T.z), bank: col(T.bank), credit: T.credit, sectors: SEC.slice(1), pit: { entry: Math.round(P.entry * T.ds), box: Math.round(P.box * T.ds), exit: Math.round(P.exit * T.ds) }, corners: T.corners.map(c => ({ name: c.name, at: Math.round(c.apex * T.ds), from: Math.round(c.start * T.ds), to: Math.round(c.end * T.ds), direction: c.turn > 0 ? 'left' : 'right', speed: c.speed, passing: c.passing })) },
    frames, d0, step: step.text(), pace: pace.text(), rows, slowStep, slow: slow.text(), world, laps, setups, forecasts,
    events: r.log.filter(e => e.type !== 'say' || e.text !== 'Managing the stint').map(e => [e.t, e.car, e.type, e.text, e.other ?? -1, e.lap ?? 0]),
  }) + ';';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { Race, loadTrack } = await import('../sim/race.js'), { FIELD, HYPER } = await import('../scripts/house.js');
  const CODE = { 'Cool head': 'COO', Sprinter: 'SPR', Slipstreamer: 'SLI', 'Corner king': 'COR', 'Engine saver': 'ENG', Hothead: 'HOT', Brawler: 'BRW', Balanced: 'BAL', 'Low wing': 'LOW', 'Early stopper': 'EAR', 'Rain gambler': 'RAI', 'High wing': 'HIG', Gentleman: 'GEN', 'Long runner': 'LON', Steady: 'STE', 'Flat out': 'FLA', 'Tyre saver': 'TYR', 'Fuel saver': 'FUE' };
  const NUMBER = [7, 50, 12, 8, 51, 5, 21, 33, 46, 92, 58, 88, 91, 63, 77, 99], TEAM = { 1: 'Team A', 5: 'Team B', 3: 'Team C', 9: 'Team A', 6: 'Team B', 10: 'Team C' };
  const [min, seed, rain, out, start = 14] = process.argv.slice(2), track = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))));
  const cars = [2, 5, 0, 3, 4, 1].map(i => HYPER[i]).concat([9, 11, 2, 6, 8, 3, 10, 7, 0, 1].map(i => FIELD[i])), r = new Race({ track, minutes: +min, seed: +seed, rain: +rain, start: +start, cars });
  const time = +min >= 120 ? `${+min / 60} hours` : `${min} minutes`;
  fs.writeFileSync(out, record(r, { name: `${time} at Spa`, minutes: +min, start: +start, cars: cars.map((c, i) => ({ number: NUMBER[i], code: CODE[c.name], team: TEAM[i] })) }));
  const n = {}; for (const e of r.log) n[e.type] = (n[e.type] ?? 0) + 1;
  console.log(out, (fs.statSync(out).size / 1e6).toFixed(2) + ' MB', JSON.stringify(n), r.log.filter(e => ['caution', 'crash', 'out', 'flag'].includes(e.type)).slice(0, 30).map(e => Math.round(e.t / 60) + 'm ' + e.text).join('; '), 'rain', r.weather.cells.filter(c => c.t < min / 60).map(c => `${(c.t * 60).toFixed(0)}m+${(c.len * 60).toFixed(0)} ${c.mm.toFixed(1)}mm`).join(' '));
}
