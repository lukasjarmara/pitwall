// Puts contestants on the grid among the house drivers and runs one race.
import fs from 'fs'; import { Race, loadTrack } from '../sim/race.js'; import { FIELD, HYPER } from '../scripts/house.js'; import { sandbox, sharedLimit } from '../sim/sandbox.js'; import { realDay } from '../sim/day.js'; import { qualify } from '../sim/weekend.js'; import { telemetry } from './telemetry.mjs';
const tracks = {}; export const trackOf = (id = 'spa') => tracks[id] ??= loadTrack(JSON.parse(fs.readFileSync(new URL(`../tracks/${id}.json`, import.meta.url))));
const HOUSE = { hypercar: [1, 3, 0, 2, 4].map(i => HYPER[i]), gt3: [6, 8, 9, 11, 3, 2, 7, 10, 5].map(i => FIELD[i]) }, SIZE = { hypercar: 6, gt3: 10 };
// `day` names the weekend: the same name gives the same differences between the simulator and the real track, none gives no differences.
// contestants: [{ name, source }] in the order they line up. Each enters one car in each class; the rest of the grid is house drivers.
export function setUp({ track: id, contestants, start, minutes, rain, hour, seed, day, crew, qualifying }) {
  const track = trackOf(id); let cars = [], quali;
  for (const cls of ['hypercar', 'gt3']) {
    const n = contestants.length, free = SIZE[cls] - n, at = start === 'front' ? 0 : start === 'back' ? free : Math.floor(free / 2), house = HOUSE[cls].slice(0, free);
    const mine = contestants.map(c => ({ name: c.name, class: cls, script: c.script ?? sandbox(c.source, c.name) }));
    for (const c of [...house.slice(0, at), ...mine, ...house.slice(at)]) { cars.push({ ...c, class: cls, seat: cars.length, team: mine.includes(c) ? c.name : null }); }
  }
  const real = day == null ? undefined : realDay(day); if (qualifying) { quali = qualify({ track, cars, seed, day: real, rain, start: hour }); cars = quali.grid; }
  const team = cars.map(c => c.team), tele = telemetry(team, track.corners.length), race = new Race({ track, minutes, seed, rain, start: hour, cars, day: real, crew, qualifying: quali?.times, onLap: tele.lap, onCorner: tele.corner });
  return { race, team, tele };
}
// Five minutes of racing at a time under one limit, about a hundred times what they need. If that ends badly, the whole race is run again with a limit on every answer.
function finish(o) {
  const all = setUp(o); if (o.strict || o.contestants.some(c => c.script)) { all.race.run(); return all; }
  while (!all.race.finished) if (!sharedLimit(5000, () => all.race.advance(300))) return finish({ ...o, strict: true });
  return all;
}
export function runRace(o) {
  const { race, team, tele } = finish(o), res = race.result();
  return res.map(x => ({ ...x, team: team[x.car], errors: x.errors + (race.cars[x.car].entry.qualifyingErrors ?? 0), error: x.error ?? race.cars[x.car].entry.qualifyingError })).filter(x => x.team).map(({ team, class: cls, classPlace, grid, laps, time, status, stops, best, passes, passed, mistakes, warnings, damage, engine, errors, error, car, driven }) => ({ team, class: cls, classPlace, grid, laps, time, status, stops, best, passes, passed, mistakes, warnings, damage, engine, errors, error, driven, ...tele.sum(car), ...(o.report ? { log: tele.log(car), events: race.log.filter(e => e.car === car && e.type !== 'say').map(e => [e.lap, e.text]) } : {}), contacts: race.log.filter(e => e.type === 'contact' && (e.car === car || e.other === car)).length }));
}
