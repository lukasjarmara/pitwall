import { clamp } from './util.js';

// What scripts can set, and how their answers are cleaned. The physics and its numbers are in core/src/car.rs; the order of the names here is the order there.
// Setup sliders, all 1-100. `pit` is the seconds it takes to change in a stop; no `pit` means it is fixed for the race.
export const SETUP = {
  wing: { pit: 7 }, gearing: {}, brakeBias: { pit: 0 }, balance: { pit: 6 }, stiffness: { pit: 10 }, rideHeight: {},
  pressureFront: { pit: 0 }, pressureRear: { pit: 0 }, radiator: { pit: 5 }, brakeDucts: { pit: 5 },
};
export const CONTROLS = { lift: 0, brake: 80, corner: 80, exit: 80, engine: 80, limits: 30, attack: 50, defend: 50, line: 50 };
// Development: 100 points over these areas, fixed for the whole contest. The number is what all 100 points in one area are worth; every point adds less than the one before.
export const DEVELOPMENT = { engine: 0.03, aero: -0.09, cooling: 0.4, tyres: -0.4, fuel: -0.17, pits: -0.55 };
const AREAS = Object.keys(DEVELOPMENT), worth = x => (1 - Math.exp(-x / 100)) / (1 - Math.exp(-1)), EVEN = 100 / AREAS.length;
// Points a script asked for, at most 100 in all. A car nobody developed has them spread evenly, which is the car the simulator's numbers describe.
export const cleanDevelopment = d => {
  if (!d || typeof d !== 'object') return Object.fromEntries(AREAS.map(k => [k, EVEN]));
  const p = AREAS.map(k => clamp(num(d[k], 0), 0, 100)), all = p.reduce((a, b) => a + b, 0), cut = all > 100 ? 100 / all : 1; return Object.fromEntries(AREAS.map((k, i) => [k, p[i] * cut]));
};
export const developed = d => AREAS.map(k => 1 + DEVELOPMENT[k] * (worth(d[k]) - worth(EVEN)));
// Who shares a car in the long races. `pace` is what the driver loses in corners, `slips` how much more often one makes a mistake, `lap` about how many seconds a lap that costs.
export const CREW = {
  gt3: { bronze: { pace: 0.0145, slips: 2, lap: 2 }, silver: { pace: 0.005, slips: 1.4, lap: 0.7 }, pro: { pace: 0, slips: 1, lap: 0 } },
  hypercar: { first: { pace: 0, slips: 1, lap: 0 }, second: { pace: 0, slips: 1, lap: 0 }, third: { pace: 0, slips: 1, lap: 0 } },
};
// The least each driver has to drive, in minutes: 1 h 45 for Bronze and Silver in six hours, six hours for everybody in 24.
export const leastDriving = (cls, driver, minutes) => minutes >= 1200 ? minutes / 4 : cls === 'gt3' && driver !== 'pro' ? Math.round(minutes * 105 / 360) : 0;
export const TYRES = ['soft', 'medium', 'hard', 'wet'];
export const C = { tank: 110, g: 9.81 };
// Two classes share the track, as in the WEC. `lap` is a typical lap in seconds.
// `lap`: a normal lap of Spa in seconds. Other tracks bring their own.
export const CLASSES = { gt3: { name: 'GT3', lap: 140 }, hypercar: { name: 'Hypercar', lap: 126 } };
// A number, or the old value when it is missing or makes no sense.
export const num = (x, d) => { if (x == null || x === '') return d; x = Number(x); return Number.isFinite(x) ? x : d; };
export const cleanSetup = (s = {}, old = {}) => Object.fromEntries(Object.keys(SETUP).map(k => [k, clamp(num(s?.[k], old[k] ?? 50), 1, 100)]));
export const cleanControls = (c, old) => {
  const o = {};
  for (const k in CONTROLS) o[k] = k === 'lift' ? clamp(num(c?.[k], old[k]), 0, 400) : clamp(num(c?.[k], old[k]), 1, 100);
  return o;
};

export const cleanPit = p => {
  if (!p) return null; const setup = {}; for (const k in SETUP) if (SETUP[k].pit != null && Number.isFinite(num(p.setup?.[k], NaN))) setup[k] = clamp(Number(p.setup[k]), 1, 100);
  return { fuel: clamp(num(p.fuel, 0), 0, C.tank), tyre: TYRES.includes(String(p.tyre)) ? String(p.tyre) : null, repair: !!p.repair, pads: !!p.pads, driver: typeof p.driver === 'string' ? p.driver : null, setup };
};
