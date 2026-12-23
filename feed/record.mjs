// node feed/record.mjs <minutes> <seed> <rain> <out.js> : one race as a recording the pit walls can play.
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { FIELD, HYPER } from '../scripts/house.js'; import { ZONES } from '../sim/weather.js';
const CODE = { 'Cool head': 'COO', Sprinter: 'SPR', Slipstreamer: 'SLI', 'Corner king': 'COR', 'Engine saver': 'ENG', Hothead: 'HOT', Brawler: 'BRW', Balanced: 'BAL', 'Low wing': 'LOW', 'Early stopper': 'EAR', 'Rain gambler': 'RAI', 'High wing': 'HIG', Gentleman: 'GEN', 'Long runner': 'LON', Steady: 'STE', 'Flat out': 'FLA', 'Tyre saver': 'TYR', 'Fuel saver': 'FUE' };
const [min, seed, rain, out, start = 14] = process.argv.slice(2);
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))));
const order = [5, 9, 11, 2, 6, 8, 3, 10, 7, 4, 0, 1], cars = [2, 5, 0, 3, 4, 1].map(i => HYPER[i]).concat(order.slice(0, 12).filter(i => i !== 4 && i !== 5).map(i => FIELD[i]));
const r = new Race({ track: T, minutes: +min, seed: +seed, rain: +rain, start: +start, cars }), L = r.L, SEC = [0, 2240, 5120, L];
const N = cars.length, fast = { d: [], v: [], m: [] }, slow = [], world = [], laps = cars.map(() => []), cross = cars.map(() => [0, 0, 0]);
const f = (x, p = 0) => +x.toFixed(p), dir = c => c.pit ? 3 : c.out_ ? 4 : c.mode;
const snapSlow = () => {
  slow.push(r.cars.map(c => [f(c.fuel, 1), f(c.fuelUsed / Math.max(.2, c.d / L), 2), ...c.tyres.T.map(x => f(x)), ...c.tyres.wear.map(x => f(x * 100)), f(c.Teng), f(c.engine * 100, 1), ...c.Tbrk.map(x => f(x)), f(c.pads * 100), f(c.damage * 100), f(c.floor * 100), c.penalty, c.warnings, c.stops, c.tyres.laps, 'smhw'.indexOf(c.tyres.kind[0]), ...['lift', 'brake', 'corner', 'exit', 'engine', 'limits', 'attack', 'defend'].map(k => f(c.ctl[k]))]));
  const w = r.weather, h = r.t / 3600; world.push([f(w.airAt(h), 1), f(w.trackAt(h), 1), ...[...Array(ZONES)].flatMap((_, z) => [f(w.rainAt(h, z), 1), f(r.wet[z] * 100)]), r.flag ? 2 : r.sc ? 1 : 0]);
};
const setups = r.cars.map(c => [[0, { ...c.setup }]]), forecasts = [];
for (let t = 0; !r.finished && t < +min * 60 + 420; t++) {
  fast.d.push(r.cars.map(c => Math.round(c.d))); fast.v.push(r.cars.map(c => Math.round(c.v * 3.6))); fast.m.push(r.cars.map(dir));
  if (t % 5 === 0) snapSlow(); if (t % 300 === 0) forecasts.push([t, r.weather.forecast(t / 3600)]);
  const was = r.cars.map(c => c.d), stops = r.cars.map(c => c.stops), done = r.cars.map(c => c.laps.length);
  r.advance(1);
  r.cars.forEach((c, i) => {
    for (const k of [1, 2]) { const a = ((was[i] % L) + L) % L, b = a + c.d - was[i]; if (a < SEC[k] && b >= SEC[k] && c.d > 0) cross[i][k] = t + (SEC[k] - a) / (b - a); }
    if (c.stops > stops[i] || c.setup.brakeBias !== setups[i].at(-1)[1].brakeBias) setups[i].push([t + 1, { ...c.setup }]);
    if (c.laps.length > done[i]) { const time = c.laps.at(-1), end = c.lapStart, s0 = end - time, s1 = cross[i][1] - s0, s2 = cross[i][2] - cross[i][1]; laps[i].push([f(end, 1), c.lap - 1, time, f(s1, 1), f(s2, 1), f(time - s1 - s2, 1), r.order.indexOf(c) + 1, 'smhw'.indexOf(c.tyres.kind[0]), c.pit || c.stops > stops[i] ? 1 : 0]); }
  });
}
const every = Math.max(1, Math.round(T.n / 1386)), col = a => a.filter((_, i) => i % every === 0);
const delta = fast.d.map((row, t) => t ? row.map((x, i) => x - fast.d[t - 1][i]) : row);
const race = {
  name: `${min} minutes at Spa`, minutes: +min, startHour: +start, length: Math.round(L), result: r.result().map(x => ({ car: x.car, place: x.place, classPlace: x.classPlace, laps: x.laps, time: x.time && f(x.time, 1), status: x.status })),
  cars: r.cars.map((c, i) => ({ id: i, number: [7, 50, 12, 8, 51, 5, 21, 33, 46, 92, 58, 88, 91, 63, 77, 99][i], name: c.name, code: CODE[c.name], class: c.cls, grid: i + 1 })),
  track: { name: T.name, length: Math.round(L), step: T.ds, x: col(T.x), y: col(T.y), left: [col(T.lx), col(T.ly)], right: [col(T.rx), col(T.ry)], height: col(T.z), credit: T.credit, sectors: SEC.slice(1, 3), pit: { entry: Math.round(T.pit.entry * T.ds), box: Math.round(T.pit.box * T.ds), exit: Math.round(T.pit.exit * T.ds) }, corners: T.corners.map(c => ({ name: c.name, at: Math.round(c.apex * T.ds), from: Math.round(c.start * T.ds), to: Math.round(c.end * T.ds), direction: c.turn > 0 ? 'left' : 'right', speed: c.speed, passing: c.passing })) },
  delta, v: fast.v, m: fast.m, slow, world, laps, setups, forecasts, events: r.log.filter(e => e.type !== 'say' || e.text !== 'Managing the stint').map(e => [e.t, e.car, e.type, e.text, e.other ?? -1, e.lap ?? 0]),
};
fs.writeFileSync(out, 'window.PIT_RACE=' + JSON.stringify(race) + ';');
const n = {}; for (const e of r.log) n[e.type] = (n[e.type] ?? 0) + 1; console.log((fs.statSync(out).size / 1e6).toFixed(2) + ' MB', n, r.log.filter(e => ['caution', 'crash', 'out', 'flag'].includes(e.type)).map(e => Math.round(e.t / 60) + 'm ' + e.text), 'rain', r.weather.cells.filter(c => c.t < min / 60).map(c => `${(c.t * 60).toFixed(0)}m+${(c.len * 60).toFixed(0)} ${c.mm.toFixed(1)}mm`), r.result().filter(x => x.classPlace < 4).map(x => x.name + ' from ' + x.grid + ' ' + x.laps + 'L best ' + x.best));
