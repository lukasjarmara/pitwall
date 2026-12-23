// One car alone: lap time, speeds by corner, temperatures, wear and fuel.
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js';
const T = JSON.parse(fs.readFileSync(new URL('../tracks/spa.json', import.meta.url))); loadTrack(T);
const setup = JSON.parse(process.argv[2] ?? '{}'), controls = JSON.parse(process.argv[3] ?? '{}'), laps = +(process.argv[4] ?? 20);
const t0 = Date.now(), r = new Race({ track: T, laps, seed: 1, quiet: true, rain: 0, air: 20, trace: 1, cars: [{ name: 'x', class: process.env.CLASS, setup, tyre: process.argv[5], script: { drive: () => controls } }] }); r.run();
const c = r.cars[0];
console.log('laps', c.laps.join(' ')); console.log('fuel/lap', (c.fuelUsed / (c.d / r.L)).toFixed(2), 'tyres', c.tyres.T.map(Math.round), c.tyres.wear.map(x => x.toFixed(2)), 'engine', Math.round(c.Teng), c.engine.toFixed(3), 'brakes', c.Tbrk.map(Math.round), 'pads', c.pads.toFixed(3), 'floor', c.floor.toFixed(2), 'bal', c.balanceNow.toFixed(3), 'top', (Math.max(...c.trace) * 3.6).toFixed(0), Date.now() - t0 + 'ms');
if (!process.argv[6]) for (const k of T.corners) console.log(k.name.padEnd(18), 'in', k.entry, 'min', k.speed, 'passing', k.passing, 'approach', k.approach);
