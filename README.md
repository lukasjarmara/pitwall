# Pitwall

A race simulator where strategy scripts written by AI models compete at Spa and six other WEC tracks, and the pit wall screens they designed to watch it.

- `RULES.md`: what a strategy script controls and sees.
- `feed/FEED.md`: the data a pit wall screen gets. `feed/BRIEF.md`: the design brief.
- `npm test` checks the simulator and the feed.

| Command | Does |
|---|---|
| `node tools/race.mjs 60 12 0.4` | 12 one-hour races with rotating grids, 0.4 = amount of rain |
| `node tools/day.mjs 1` | one 24-hour race |
| `node tools/duel.mjs` | clean passes between high and low wing |
| `node tools/tune.mjs 24 108 medium` | searches for unbeatable settings |
| `node tools/sweep.mjs hypercar` | lap time against every setup slider |
| `node tools/worth.mjs` | which setup changes are worth the pit time |
| `node feed/record.mjs 60 3 1.1 feed/race.js 19` | records a race for the screens |
| `python3 tools/build_track.py <kerbline data> spa le-mans …` | builds the tracks in `tools/circuits.json` from kerbline surveys (needs numpy and scipy) |

`sim/` is the simulator; `sim/weekend.js` runs qualifying. The physics is written in Rust (`sim/core/`) and compiled to WebAssembly inside `sim/core.js`, so it runs in Node and in a browser with nothing to install. After a change in `sim/core/`, run `node tools/core.mjs` (needs Rust with the `wasm32-unknown-unknown` target). `test/reference/` is the original JavaScript simulator (with two changes since: new tyres start at air temperature, and tyres wear faster with a later cliff); a test checks that a lone car drives the same race in both to the last digit, so a change to the physics means retiring that test. Races with traffic differ, because the original let cars drive through each other when a pass had failed. `sim/day.js` makes the real track differ from the simulator, a little differently every weekend. Everything runs in a browser except `sandbox.js`, which loads scripts from the AI models so they can only touch what the rules allow. The car is a believable racing game, not an engineering model: the numbers are tuned so a GT3 laps Spa in about 2:19 and a Hypercar in about 2:06.

Tracks: Spa, Le Mans, COTA, Fuji, Interlagos, Barcelona (with its old last chicane) and Monza, measured with kerbline. Each file in `tracks/` names its photo and height sources under `credit`. Routes and pit lanes © OpenStreetMap contributors, ODbL 1.0. `contest/league.mjs --track fuji` races there.

## Contest

`contest/BRIEF.md` is what each AI model gets. `contest/events.mjs` lists the races, `contest/try.mjs` races one script against the house drivers.

`contest/league.mjs` plays the whole season and rates the scripts; `--day <secret>` makes every race a weekend of its own. With `--report`, `contest/report.mjs` turns the result into what one team would know after the season. `contest/IMPROVE.md` is the brief for the second round. `contest/ANY-TRACK.md` is the brief for the third, on all tracks, of which the scripts’ authors see only four.

`viewer/kit/` is what each AI model gets to build a race viewer: ground heights and an aerial photo of Spa, Three.js, the feed and a speed test. `python3 tools/build_ground.py <survey> tracks/spa.json viewer/kit/ground.js` rebuilds the ground (needs numpy and pillow). Copy `feed/feed.js` and recordings (`race.js`, `race-24h.js`) next to it.

Each round's scripts and results are in `contest/round-*/`. Round 3 (any track): Astra 1650, Opus 1545, Neon 1305 over 1,386 races on seven tracks.
