import { rng, hash } from './util.js';
import { TYRES } from './car.js';
// How the real track and cars of one race weekend differ from the simulator. Everybody in a race has the same differences.
// Each entry: what it is, and the least and most it can be. `x` multiplies, `+` shifts. The order is the one in core/src/car.rs.
const TRACK = [
  ['grip', 'x', 0.985, 1.015],
  ...TYRES.map(t => [`${t} grip`, 'x', 0.98, 1.02]),
  ...TYRES.map(t => [`${t} wear`, 'x', 0.65, 1.35]),
  ...TYRES.map(t => [`${t} best temperature`, '+', -10, 10]),       // °C
  ['tyre drop-off', 'x', 0.8, 2.5], ['tyre cliff', '+', -0.08, 0.08],      // share of wear at which grip falls away
  ['tyre heat', 'x', 0.9, 1.1], ['drying', 'x', 0.7, 1.3],
  ['slipstream', 'x', 0.75, 1.25], ['dirty air', 'x', 0.75, 1.25], ['engine heat in traffic', 'x', 0.75, 1.25],
];
const CAR = [
  ['drag', 'x', 0.96, 1.04], ['downforce', 'x', 0.95, 1.05], ['power', 'x', 0.98, 1.02], ['fuel use', 'x', 0.94, 1.06], ['engine cooling', 'x', 0.88, 1.12], ['engine wear', 'x', 0.75, 1.25],
  ['brake heat', 'x', 0.9, 1.1], ['pad wear', 'x', 0.8, 1.2], ['balance', '+', -0.06, 0.06], ['brake bias', '+', -5, 5], ['ride height', '+', -0.0025, 0.0025],      // balance and brake bias: 0.06 and 5 are 6 and 5 points on the slider; ride height in metres, about 7 points
];
export const DIFFERENCES = [...TRACK, ...['gt3', 'hypercar'].flatMap(c => CAR.map(([n, ...x]) => [`${c} ${n}`, ...x]))];
// A weekend picked by chance. The contest uses this with seeds nobody is told.
export function realDay(seed) {
  const r = rng(hash(seed, 'day')); for (let i = 0; i < 8; i++) r();
  return Object.fromEntries(DIFFERENCES.map(([name, , least, most]) => [name, least + r() * (most - least)]));
}
export const dayNumbers = (day = {}) => DIFFERENCES.map(([name, how]) => day[name] ?? (how === 'x' ? 1 : 0));
