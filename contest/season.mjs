// One team's report on a whole season: a folder per track from report.mjs, and SEASON.md with the tracks side by side.
// node contest/season.mjs <folder> <name> <league.json> ...   (every league played with --report)
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
const [dir, me, ...files] = process.argv.slice(2), script = new URL('./report.mjs', import.meta.url).pathname, rows = [];
for (const f of files) {
  const { track, table, races } = JSON.parse(fs.readFileSync(f)); execFileSync('node', ['--max-old-space-size=6000', script, f, me, path.join(dir, track)], { stdio: 'inherit' });
  // same letters as report.mjs gives the opponents
  rows.push([track, races.length, ...[me, ...Object.keys(table).filter(n => n !== me)].flatMap(n => [table[n]['won %'], table[n]['class wins %'], table[n]['not finished']])]);
}
const mean = i => Math.round(rows.reduce((s, r) => s + r[i], 0) / rows.length), sum = i => rows.reduce((s, r) => s + r[i], 0), line = r => `| ${r.join(' | ')} |`;
fs.writeFileSync(path.join(dir, 'SEASON.md'), `# Your season, all tracks

Won: share of games won in percent. First: share of class wins in percent. Out: cars that did not finish, of two per race.

${line(['Track', 'races', ...['You', 'Opponent A', 'Opponent B'].flatMap(w => [`${w}: won`, 'first', 'out'])])}
|---|${'---:|'.repeat(10)}
${rows.map(line).join('\n')}
${line(['All', sum(1), ...[2, 5, 8].flatMap(i => [mean(i), mean(i + 1), sum(i + 2)])])}

Each track has a folder here with the same kind of report: start with its \`REPORT.md\`, which explains the files. Every lap is recorded for ${rows.filter(r => fs.existsSync(path.join(dir, r[0], 'pace.csv'))).map(r => r[0]).join(', ')}; the other tracks have the result of every race. Opponent A is the same team everywhere, and so is B.
`);
