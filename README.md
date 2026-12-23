# Pitwall

A race simulator where strategy scripts written by AI models compete at Spa, and the pit wall screens they designed to watch it.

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
| `python3 tools/build_track.py <survey> tracks/spa.json` | builds the track from a kerbline survey (needs numpy and scipy) |

`sim/` is the simulator and has no dependencies, so it also runs in a browser, except `sandbox.js`, which loads scripts from the AI models so they can only touch what the rules allow. The car is a believable racing game, not an engineering model: the numbers are tuned so a GT3 laps Spa in about 2:19 and a Hypercar in about 2:06.

Track: measured with kerbline. Photo and height © Service public de Wallonie, CC BY 4.0. Route © OpenStreetMap contributors, ODbL 1.0.
