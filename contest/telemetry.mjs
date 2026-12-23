// What a team records of its own car: every lap and the time through every corner.
const top = (a, b) => Math.max(a, ...b), r1 = x => Math.round(x * 10) / 10;
export const COLUMNS = ['lap', 'time', 'classPosition', 'fuel', 'tyre', 'tyreLaps', 'wear', 'frontTemp', 'rearTemp', 'enginePeak', 'engineHealth', 'brakePeak', 'pads', 'damage', 'floor', 'mistakes', 'warnings', 'stops', 'air', 'wet', 'safetyCar', 'driver'];
export function telemetry(team, corners) {
  const T = team.map(t => t && { laps: [], corners: Array.from({ length: corners }, () => 0), peak: 0, brake: 0, hot: 0, wear: 0, was: null, sc: 0 });
  return {
    corner(c) {
      const x = T[c.i]; if (!x) return; const t = c.race.t;
      x.peak = Math.max(x.peak, c.Teng); x.brake = top(x.brake, c.Tbrk); if (c.race.sc) x.sc = 1;
      if (x.was) x.corners[x.was[0]] = Math.round((t - x.was[1]) * 10) / 10; x.was = [c.seg, t];
    },
    lap(c) {
      const x = T[c.i]; if (!x) return; const t = c.list('T', 4), w = Math.max(...c.list('wear', 4)), race = c.race, h = race.t / 3600;
      x.wear = Math.max(x.wear, w); if (x.peak > 104) x.hot++;
      x.laps.push([c.lap - 1, c.last, race.order.filter(o => o.cls === c.cls).indexOf(c) + 1, r1(c.fuel), c.tyres.kind, c.tyreLaps, Math.round(w * 100), Math.round((t[0] + t[1]) / 2), Math.round((t[2] + t[3]) / 2), Math.round(x.peak), Math.round(c.engine * 100), Math.round(x.brake), Math.round(c.pads * 100), Math.round(c.damage * 100), Math.round(c.floor * 100), c.mistakes, c.warnings, c.stops, r1(race.weather.airAt(h)), Math.round(race.wet.reduce((a, b) => a + b) / 3 * 100) / 100, x.sc, c.driver, [...x.corners]]);
      x.fuel = c.fuel; x.high = Math.max(x.high ?? 0, x.peak); x.peak = 0; x.brake = 0; x.sc = 0;
    },
    sum: i => { const x = T[i], n = x.laps.length || 1; return { enginePeak: Math.round(x.high ?? 0), engineHot: Math.round(100 * x.hot / n), wearPeak: Math.round(100 * x.wear), fuelLeft: r1(x.fuel ?? 0) }; },
    log: i => T[i].laps,
  };
}
