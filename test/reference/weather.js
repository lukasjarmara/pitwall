import { clamp, rng, hash } from '../../sim/util.js';

// Weather for a whole race, fixed by the seed. Rain moves along the lap, so one end of Spa can be wet while the other is dry.
export const ZONES = 3;
export function makeWeather({ seed, hours, start = 14, rain = 0.4, air }) {
  const r = rng(hash(seed, 'weather')), base = air ?? 15 + r() * 11, swing = 4 + r() * 4;
  const cells = [];
  let t = -0.5;
  while (rain > 0 && t < hours + 2) {
    t += -Math.log(1 - r()) * 5 / rain * 0.55;
    const len = 0.15 + r() * r() * 1.8, mm = 0.4 + r() * r() * 7;
    cells.push({ t, len, mm, shift: (r() - 0.5) * 0.16 });
  }
  const cloud = r() * 6.28;
  const rainAt = (h, zone = 1) => {
    let mm = 0;
    for (const c of cells) { const x = (h - c.t - c.shift * (zone - 1)) / c.len; if (x > 0 && x < 1) mm += c.mm * Math.min(1, 4 * x, 4 * (1 - x)); }
    return mm;
  };
  const airAt = h => base + swing * Math.cos((start + h - 15) / 24 * 6.283) - swing * 0.4 - Math.min(3, rainAt(h) * 0.8);
  const sunAt = h => clamp(Math.sin(((start + h) % 24 - 6.5) / 14 * Math.PI)) * (0.65 + 0.35 * Math.sin(h * 1.7 + cloud)) * (rainAt(h) > 0.1 ? 0.15 : 1);
  const trackAt = h => airAt(h) + 1 + sunAt(h) * 17;
  // Same forecast for every car. It gets less certain the further ahead it looks.
  const forecast = h => {
    const slot = Math.floor(h * 12), base = slot / 12;
    return [5, 10, 20, 30, 45, 60, 90, 120, 180].map(min => {
      const e = rng(hash(seed, 'forecast', slot, min)), far = min / 60;
      const seen = rainAt(Math.max(0, base + far + (e() - 0.5) * far * 0.7));
      const sure = 0.97 - Math.min(0.42, far * 0.2);
      return { minutes: min, chance: Math.round(100 * clamp((seen > 0.1 ? sure : 1 - sure) + (e() - 0.5) * 0.12)), mm: +(seen * (1 + (e() - 0.5) * Math.min(1, far))).toFixed(1), air: Math.round(airAt(base + far)) };
    });
  };
  return { rainAt, airAt, trackAt, forecast, cells, start, dark: h => { const x = (start + h) % 24; return x < 6.5 || x > 20.5; } };
}
