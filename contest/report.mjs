// Turns a league played with --report into what one team would have after a season: its own data, and what the timing screen showed of its two opponents.
// node contest/report.mjs <league.json> <name> <folder>
import fs from 'fs'; import path from 'path'; import { COLUMNS } from './telemetry.mjs'; import { trackOf } from './race.mjs';
const [file, me, dir] = process.argv.slice(2), L = JSON.parse(fs.readFileSync(file)), names = Object.keys(L.table); if (!names.includes(me)) throw new Error(`${me} did not race`);
const who = Object.fromEntries([[me, 'you'], ...names.filter(n => n !== me).map((n, i) => [n, 'opponent ' + 'AB'[i]])]), PUBLIC = ['lap', 'time', 'classPosition', 'tyre', 'tyreLaps', 'stops', 'driver'], at = Object.fromEntries(COLUMNS.map((c, i) => [c, i]));
const corners = trackOf(L.track).corners.map((c, i) => `${i} ${c.name}`), esc = x => x == null ? '' : /[",\n]/.test(x) ? `"${String(x).replaceAll('"', '""')}"` : x, csv = (name, head, rows) => fs.writeFileSync(path.join(dir, name), [head, ...rows].map(r => r.map(esc).join()).join('\n') + '\n'), r2 = x => x == null ? null : Math.round(x * 100) / 100;
fs.mkdirSync(dir, { recursive: true });
const RESULT = ['classPlace', 'laps', 'time', 'status', 'stops', 'best', 'passes', 'passed', 'mistakes', 'warnings', 'contacts', 'damage', 'errors'], OWN = ['engine', 'enginePeak', 'engineHot', 'wearPeak', 'fuelLeft'], races = [], pace = [], events = [], laps = {}, rivals = {};
L.races.forEach((r, i) => {
  const id = i + 1;
  for (const x of [...r.rows].sort((a, b) => (a.team !== me) - (b.team !== me) || (who[a.team] < who[b.team] ? -1 : 1))) {
    const own = x.team === me, W = who[x.team];
    races.push([id, r.kind, r.start, r.hour, r.rain, x.class, W, x.grid, ...RESULT.map(k => r2(x[k]) ?? x[k]).map((v, k) => RESULT[k] === 'status' ? x.status : v), ...OWN.map(k => own ? r2(x[k]) : null)]);
    if (!x.log) continue;      // played without --report: only the results are known
    // laps without a stop, a safety car, rain or a mistake
    const clean = x.log.filter((l, k) => k > 0 && !l[at.safetyCar] && l[at.wet] < 0.02 && l[at.stops] === x.log[k - 1][at.stops] && x.log[k - 1][at.stops] === (x.log[k - 2]?.[at.stops] ?? 0) && l[at.mistakes] === x.log[k - 1][at.mistakes]);
    if (clean.length) { const mean = f => clean.reduce((s, l) => s + f(l), 0) / clean.length; pace.push([id, r.kind, x.class, W, clean.length, r2(mean(l => l[at.time])), ...corners.map((_, c) => r2(mean(l => l.at(-1)[c])))]); }
    if (own) { (laps[r.kind] ??= []).push(...x.log.map(l => [id, x.class, ...l.slice(0, -1), ...l.at(-1)])); for (const [lap, text] of x.events) events.push([id, x.class, lap, names.reduce((t, n) => t.replace(new RegExp(`\\b${n}\\b`, 'g'), who[n]), text)]); }
    else (rivals[r.kind] ??= []).push(...x.log.map(l => [id, x.class, W, ...PUBLIC.map(c => l[at[c]])]));
  }
});
csv('races.csv', ['race', 'event', 'start', 'startHour', 'rainChance', 'class', 'who', 'grid', ...RESULT, ...OWN], races);
const detail = pace.length > 0; if (detail) csv('pace.csv', ['race', 'event', 'class', 'who', 'cleanLaps', 'averageLap', ...corners], pace);
if (detail) csv('events.csv', ['race', 'class', 'lap', 'text'], events);
for (const k in laps) { csv(`laps-${k}.csv`, ['race', 'class', ...COLUMNS, ...corners], laps[k]); csv(`opponents-${k}.csv`, ['race', 'class', 'who', ...PUBLIC], rivals[k]); }
const keys = Object.keys(L.table[me]).filter(k => k !== 'development'), table = [`| | ${names.map(n => who[n]).join(' | ')} |`, `|---|${names.map(() => '---:').join('|')}|`, ...keys.map(k => `| ${k} | ${names.map(n => L.table[n][k]).join(' | ')} |`)].join('\n');
fs.writeFileSync(path.join(dir, 'REPORT.md'), `# Your season

${L.races.length} races. The numbers under an event, class or start are the share of games won in it, in percent.

${table}

- \`races.csv\`: the result of every race, for you and both opponents. \`engine\` is its health at the end (1 is new), \`enginePeak\` its highest temperature in °C, \`engineHot\` the share of laps in percent in which it went over 104 °C, \`wearPeak\` the worst tyre wear in percent. Those and \`fuelLeft\` are known only for your own cars.
${!detail ? '\nLaps were not recorded on this track. Tracks with recorded laps have more files.\n' : `- \`pace.csv\`: average lap and average time through each corner in seconds, over dry laps without a stop, a safety car or a mistake.
- \`laps-*.csv\`: every lap of your cars. Temperatures in °C, \`wear\` (worst tyre), \`engineHealth\`, \`pads\`, \`damage\` and \`floor\` in percent; \`frontTemp\` and \`rearTemp\` are tyres at the line, \`enginePeak\` and \`brakePeak\` the highest in that lap; \`mistakes\`, \`warnings\` and \`stops\` count up through the race. Then the time through each corner.
- \`opponents-*.csv\`: every lap of your opponents, as the timing screen showed it.
- \`events.csv\`: what happened to your cars in each race: stops, passes, contacts, slips, penalties.
`}
Every race was a different weekend, with its own differences from the simulator. Nobody is told what they were.
`);
console.log(dir, `${races.length} results, ${Object.values(laps).reduce((s, l) => s + l.length, 0)} laps`);
