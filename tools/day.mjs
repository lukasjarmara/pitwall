// 24 hours with both classes: node tools/day.mjs <seed>
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { FIELD, HYPER } from '../scripts/house.js';
const T = loadTrack(JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url)))), t0 = Date.now(), r = new Race({ track: T, minutes: 1440, seed: +process.argv[2], rain: 0.4, start: 16, cars: [...HYPER, ...FIELD.slice(0, 10)] }); const res = r.run();
const n = {}; for (const e of r.log) n[e.type] = (n[e.type] ?? 0) + 1;
console.log('seed', process.argv[2], ((Date.now() - t0) / 1000).toFixed(1) + ' s', JSON.stringify(n), 'rain hours', r.weather.cells.filter(c => c.t < 24).reduce((a, c) => a + c.len, 0).toFixed(1), 'air', [0, 6, 12, 18].map(h => r.weather.airAt(h).toFixed(0)).join('/'));
console.table(res.map(x => ({ p: x.classPlace, c: x.class.slice(0, 3), name: x.name, laps: x.laps, status: x.status, stops: x.stops, eng: +(x.engine * 100).toFixed(0), dmg: +(x.damage * 100).toFixed(0), slips: x.mistakes, best: x.best })));
