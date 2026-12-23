import { Race, PRACTICE } from './race.js';
import { makeWeather } from './weather.js';
import { hash, rng } from './util.js';
// Qualifying: twelve minutes for each class on its own. The Bronze drives the GT3. The best lap counts, unless it broke the track limits.
// Returns the cars in the order they start the race, with what they learned, and the times.
export const QUALIFYING = 12;
export function qualify({ track, cars, seed, day, rain, start }) {
  const grid = [], times = {}, weather = makeWeather({ seed: hash(seed, 'qualifying'), hours: 1, start, rain });
  for (const cls of ['hypercar', 'gt3']) {
    const lot = rng(hash(seed, 'lot', cls)), field = cars.map((c, i) => ({ c, i })).filter(x => x.c.class === cls).map(x => [lot(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const best = field.map(() => null), warned = field.map(() => 0), plans = field.map(() => null);
    const entries = field.map(({ c }, k) => ({
      ...c, memory: {}, practised: { left: PRACTICE, run: 0 }, ...(cls === 'gt3' ? { driver: 'bronze' } : {}),
      script: { name: c.script.name, development: c.script.development, prepare: b => plans[k] = c.script.qualify?.(b) ?? {}, drive: s => { const { pit, ...x } = (typeof plans[k].controls === 'function' ? plans[k].controls(s) : plans[k].controls) ?? {}; return x; } },
    }));
    const race = new Race({ track, cars: entries, minutes: QUALIFYING, seed: hash(seed, 'qualifying', cls), day, weather, crew: true, session: 'qualifying', quiet: true, onCorner(c) { if (c.lap < 1) warned[c.i] = c.warnings; }, onLap(c) { if (c.warnings === warned[c.i] && !(best[c.i] <= c.last && best[c.i])) best[c.i] = c.last; warned[c.i] = c.warnings; } });
    // They leave the garage one after the other on cold tyres. The first full lap is the first that counts.
    race.cars.forEach((c, k) => { c.write('d', [-20 - k * race.L / field.length]); c.write('T', Array(4).fill(weather.airAt(0))); }); race.run();
    const order = field.map((x, k) => k).sort((a, b) => (best[a] ?? 1e9) - (best[b] ?? 1e9) || a - b);
    times[cls] = order.map(k => ({ name: field[k].c.name, best: best[k] }));
    for (const k of order) grid.push({ ...field[k].c, memory: entries[k].memory, practised: entries[k].practised, qualifyingErrors: race.cars[k].errors, qualifyingError: race.cars[k].error });
  }
  return { grid, times };
}
