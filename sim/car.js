import { clamp } from './util.js';

// What scripts can set, and how their answers are cleaned. The physics and its numbers are in core/src/car.rs; the order of the names here is the order there.
// Setup sliders, all 1-100. `pit` is the seconds it takes to change in a stop; no `pit` means it is fixed for the race.
export const SETUP = {
  wing: { pit: 7 }, gearing: {}, brakeBias: { pit: 0 }, balance: { pit: 6 }, stiffness: { pit: 10 }, rideHeight: {},
  pressureFront: { pit: 0 }, pressureRear: { pit: 0 }, radiator: { pit: 5 }, brakeDucts: { pit: 5 },
};
export const CONTROLS = { lift: 0, brake: 80, corner: 80, exit: 80, engine: 80, limits: 30, attack: 50, defend: 50, line: 50 };
export const TYRES = ['soft', 'medium', 'hard', 'wet'];
export const C = { tank: 110, g: 9.81 };
// Two classes share the track, as in the WEC. `lap` is a typical lap in seconds.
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
  return { fuel: clamp(num(p.fuel, 0), 0, C.tank), tyre: TYRES.includes(String(p.tyre)) ? String(p.tyre) : null, repair: !!p.repair, pads: !!p.pads, setup };
};
