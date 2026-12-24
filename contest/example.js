export const name = 'Basic';
export const development = { hypercar: { engine: 30, aero: 30, pits: 40 }, gt3: { aero: 40, tyres: 30, fuel: 30 } };
const setup = { wing: 45, gearing: 45, brakeBias: 50, stiffness: 55, rideHeight: 60, brakeDucts: 25 }, rain = b => Math.max(...b.wet) > .25;
export function qualify(b) { return { setup, tyre: rain(b) ? 'wet' : 'soft', fuel: 35, controls: { corner: 80, brake: 80, exit: 78, engine: 100, limits: 10 } }; }
export function prepare(b) { return { setup, tyre: rain(b) ? 'wet' : 'medium', driver: b.crew?.[0].name, fuel: Math.min(110, (b.race.minutes * 60 / b.classes[b.class].typicalLap + 2) * 4.4 * b.track.length / 6925) }; }
export function drive(s) { const per = s.fuelPerLap ?? 4.2, w = Math.max(...s.tyres.wear), wet = Math.max(...s.wet) > .25, left = s.minutesLeft * 60 / (s.lastLap ?? 140) + 1.5, wrong = wet !== (s.tyres.kind === 'wet');
  // whoever has driven least so far takes over
  const stop = left > 2 && (w > 70 || (s.fuel / per < 1.7 && s.fuel / per < left) || wrong), driver = s.crew && [...s.crew].sort((a, b) => a.minutes - b.minutes)[0].name;
  return { corner: 74, brake: 75, exit: 75, engine: 85, pit: stop ? { fuel: Math.max(0, (left + 1) * per - s.fuel), tyre: wet ? 'wet' : 'medium', driver, repair: s.damage > 12, pads: s.pads < 25 } : null }; }
