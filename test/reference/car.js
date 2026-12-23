import { clamp } from '../../sim/util.js';

// Setup sliders, all 1-100. `pit` is the seconds it takes to change in a stop; no `pit` means it is fixed for the race.
export const SETUP = {
  wing: { pit: 7 }, gearing: {}, brakeBias: { pit: 0 }, balance: { pit: 6 }, stiffness: { pit: 10 }, rideHeight: {},
  pressureFront: { pit: 0 }, pressureRear: { pit: 0 }, radiator: { pit: 5 }, brakeDucts: { pit: 5 },
};
export const CONTROLS = { lift: 0, brake: 80, corner: 80, exit: 80, engine: 80, limits: 30, attack: 50, defend: 50 };
export const TYRES = {
  soft: { best: 84, grip: 1.022, wear: 1.75 },
  medium: { best: 91, grip: 1, wear: 1 },
  hard: { best: 98, grip: 0.983, wear: 0.62 },
  wet: { best: 62, grip: 0.9, wear: 1.0 },
};
export const C = { tank: 110, fuelKg: 0.745, rho: 1.16, g: 9.81, length: 4.7, pitSpeed: 60 / 3.6, fuelRate: 2.7, tyreTime: 13, padTime: 35 };
// Two classes share the track, as in the WEC. Values multiply or add to the GT3 car.
export const CLASSES = {
  gt3: { name: 'GT3', mass: 1385, power: 402e3, mu: 1.60, cla: 1, cda: 1, vmax: 0, heat: 1, wear: 1, brake: 1, spring: 1, lap: 140 },
  hypercar: { name: 'Hypercar', mass: 1110, power: 500e3, mu: 1.66, cla: 1.32, cda: 0.98, vmax: 48, heat: 0.86, wear: 0.80, brake: 0.95, spring: 1.35, lap: 126 },
};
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
  return { fuel: clamp(num(p.fuel, 0), 0, C.tank), tyre: Object.hasOwn(TYRES, String(p.tyre)) ? String(p.tyre) : null, repair: !!p.repair, pads: !!p.pads, setup };
};

// Numbers that follow from the setup alone.
export function derive(s, k = CLASSES.gt3) {
  const w = s.wing / 100, st = s.stiffness / 100, rh = s.rideHeight / 100, rad = s.radiator / 100, du = s.brakeDucts / 100;
  return {
    cda: k.cda * (0.95 + 0.30 * w + 0.36 * w ** 2.4 + 0.055 * rad ** 1.4 + 0.03 * du ** 1.4 + 0.035 * rh),
    cla: k.cla * (2.05 + 1.95 * w ** 0.8) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st),
    vmax: (246 + k.vmax + 0.46 * s.gearing) / 3.6,
    lowGear: 1 - 0.10 * (s.gearing / 100),
    mech: 1 - 0.022 * st ** 1.5,
    under: (s.balance - 50) / 100 + (w - 0.5) * 0.35,      // above 0 the front gives up first, below 0 the rear
    clearance: 0.021 + 0.036 * rh,
    spring: 260e3 * k.spring * (0.7 + 0.8 * st),
    cool: 0.55 + 0.75 * rad, ducts: 0.42 + 0.8 * du,
  };
}
export const newTyres = (kind = 'medium', temp = 65) => ({ kind: Object.hasOwn(TYRES, String(kind)) ? String(kind) : 'medium', T: [temp, temp, temp, temp], wear: [0, 0, 0, 0], laps: 0 });

// Grip of one tyre. Order: front left, front right, rear left, rear right.
export function tyreGrip(t, i, setup, wet) {
  const k = TYRES[t.kind], T = t.T[i], w = t.wear[i];
  const dT = T - k.best;
  let g = k.grip * (1 - Math.min(0.22, dT < 0 ? (dT / 90) ** 2 : (dT / 68) ** 2));
  g *= 1 - 0.055 * w - (w > 0.72 ? 0.32 * ((w - 0.72) / 0.28) ** 2 : 0);
  const p = i < 2 ? setup.pressureFront : setup.pressureRear, hot = (1.2 + 0.005 * p) * (T + 273) / 293;
  g *= 1 - Math.min(0.09, ((hot - 1.8) / 0.75) ** 2);
  if (t.kind === 'wet') g *= 1 + 0.02 * Math.min(1, wet * 3) - 0.16 * wet; else g *= 1 - 0.40 * wet ** 0.65;
  return Math.max(0.3, g);
}
