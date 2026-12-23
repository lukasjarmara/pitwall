import { clamp, rng, hash } from './util.js'; import { core, own, mem, at } from './engine.js';

// Weather for a whole race, fixed by the seed. Rain moves along the lap, so one end of Spa can be wet while the other is dry.
export const ZONES = 3;
export function makeWeather({ seed, hours, start = 14, rain = 0.4, air }) {
  const p = core.weather_new(hash(seed, 'weather'), hours, start, rain, air ?? NaN), n = core.weather_cell_count(p), from = at(core.weather_cells(p));
  const cells = Array.from({ length: n }, (_, i) => { const [t, len, mm, shift] = mem().subarray(from + i * 4); return { t, len, mm, shift }; });
  // The functions hold on to the weather itself, so its memory lives as long as any of them does.
  const w = { pointer: p, rainAt: (h, zone = 1) => core.weather_rain(w.pointer, h, zone), airAt: h => core.weather_air(w.pointer, h), trackAt: h => core.weather_ground(w.pointer, h), cells, start, dark: h => { const x = (start + h) % 24; return x < 6.5 || x > 20.5; } };
  own(w, 'weather_free', p);
  // Same forecast for every car. It gets less certain the further ahead it looks.
  w.forecast = h => {
    const slot = Math.floor(h * 12), base = slot / 12;
    return [5, 10, 20, 30, 45, 60, 90, 120, 180].map(min => {
      const e = rng(hash(seed, 'forecast', slot, min)), far = min / 60;
      const seen = w.rainAt(Math.max(0, base + far + (e() - 0.5) * far * 0.7));
      const sure = 0.97 - Math.min(0.42, far * 0.2);
      return { minutes: min, chance: Math.round(100 * clamp((seen > 0.1 ? sure : 1 - sure) + (e() - 0.5) * 0.12)), mm: +(seen * (1 + (e() - 0.5) * Math.min(1, far))).toFixed(1), air: Math.round(w.airAt(base + far)) };
    });
  };
  return w;
}
