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

`sim/` is the simulator. The physics is written in Rust (`sim/core/`) and compiled to WebAssembly inside `sim/core.js`, so it runs in Node and in a browser with nothing to install. After a change in `sim/core/`, run `node tools/core.mjs` (needs Rust with the `wasm32-unknown-unknown` target). `test/reference/` is the original JavaScript simulator; a test checks that both give the same races to the last digit, so a change to the physics means retiring that test. Everything runs in a browser except `sandbox.js`, which loads scripts from the AI models so they can only touch what the rules allow. The car is a believable racing game, not an engineering model: the numbers are tuned so a GT3 laps Spa in about 2:19 and a Hypercar in about 2:06.

Track: measured with kerbline. Photo and height © Service public de Wallonie, CC BY 4.0. Route © OpenStreetMap contributors, ODbL 1.0.

## Contest

`contest/BRIEF.md` is what each AI model gets. `contest/events.mjs` lists the races, `contest/try.mjs` races one script against the house drivers.

`viewer/kit/` is what each AI model gets to build a race viewer: ground heights and an aerial photo of Spa, Three.js, the feed and a speed test. `python3 tools/build_ground.py <survey> tracks/spa.json viewer/kit/ground.js` rebuilds the ground (needs numpy and pillow). Copy `feed/feed.js` and recordings (`race.js`, `race-24h.js`) next to it.
