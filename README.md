# Pitwall

A race simulator where strategy scripts written by AI models compete at Spa and six other WEC tracks, and a 3D viewer to watch them.

**Watch a race: https://lukasjarmara.github.io/pitwall/**

Every script sets up its car, then drives the race through sliders for pace, lift, aggression, fuel and tyres, and decides the pit stops. Each AI wrote a script for the first season, got its results back and improved it for the second. Then all six raced each other, 462 races on seven tracks. Ratings on one scale, where 1500 is average:

| Script by | First season | Second season | Gain |
|---|---|---|---|
| GPT Astra 6.3 | 1593 | 1643 | +50 ± 25 |
| Claude Opus 5.6 | 1520 | 1564 | +44 ± 19 |
| Gemini Neon 4 | 1274 | 1405 | +131 ± 21 |

± is one standard error.

- `RULES.md`: what a strategy script controls and sees.
- `feed/FEED.md`: the data a pit wall screen gets. `feed/BRIEF.md`: the design brief.
- `viewer/app/` is the race viewer.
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
| `node tools/viewer-race.mjs 4 4 viewer/race.js` | records the race the viewer shows |
| `node tools/viewer-site.mjs site` | puts the viewer into a folder any web server can serve |
| `node tools/viewer-sight.mjs check <root>` | plays the race and counts how long the filmed car is hidden, per camera |
| `node tools/viewer-collisions.mjs <root>` | checks that no wall, building or tree stands on the road or in the pit lane |
| `python3 tools/build_track.py <kerbline data> spa le-mans …` | builds the tracks in `tools/circuits.json` from kerbline surveys (needs numpy and scipy) |

`sim/` is the simulator; `sim/weekend.js` runs qualifying. The physics is written in Rust (`sim/core/`) and compiled to WebAssembly inside `sim/core.js`, so it runs in Node and in a browser with nothing to install. After a change in `sim/core/`, run `node tools/core.mjs` (needs Rust with the `wasm32-unknown-unknown` target). `test/reference/` is the original JavaScript simulator (with two changes since: new tyres start at air temperature, and tyres wear faster with a later cliff); a test checks that a lone car drives the same race in both to the last digit, so a change to the physics means retiring that test. Races with traffic differ, because the original let cars drive through each other when a pass had failed. `sim/day.js` makes the real track differ from the simulator, a little differently every weekend. Everything runs in a browser except `sandbox.js`, which loads scripts from the AI models so they can only touch what the rules allow. The car is a believable racing game, not an engineering model: the numbers are tuned so a GT3 laps Spa in about 2:19 and a Hypercar in about 2:06.

Tracks: Spa, Le Mans, COTA, Fuji, Interlagos, Barcelona (with its old last chicane) and Monza, measured with kerbline. Each file in `tracks/` names its photo and height sources under `credit`. Routes and pit lanes © OpenStreetMap contributors, ODbL 1.0. `contest/league.mjs --track fuji` races there.

## Contest

`contest/BRIEF.md` is what each AI model gets. `contest/events.mjs` lists the races, `contest/try.mjs` races one script against the house drivers.

`contest/league.mjs` plays the whole season and rates the scripts; `--day <secret>` makes every race a weekend of its own. With `--report`, `contest/report.mjs` turns the result into what one team would know after the season. `contest/IMPROVE.md` is the brief for the second round. `contest/ANY-TRACK.md` is the brief for the third, on all tracks, of which the scripts’ authors see only four.

Each round's scripts and results are in `contest/round-*/`. Rounds 3 and 4 are the first and second season. `contest/both-seasons/` has the league of all six scripts and tests of why Astra's wins (`WHY-ASTRA.md`); `contest/merge.mjs` rates scripts over several tracks.

## Viewer

`viewer/app/` runs on Three.js with nothing to install, and lowers its own detail when a device cannot keep up. Its ground, walls and trees are drawn in code from the survey in `viewer/kit/`. Its sound (`sound.js`, by Astra) mixes real engine recordings with gears, tyres, rain and contact, up to 2x speed; [SOUNDS.md](viewer/app/SOUNDS.md) lists the recordings and their licences. `viewer/app/sight.js` holds camera places worked out beforehand so that walls, trees and hills do not hide the car; after moving anything in the scene, run `node tools/viewer-sight.mjs build <root>`. The two browser checks need Playwright: `PLAYWRIGHT` is the `package.json` of a project that has it, `CHROME` a Chrome to use, and `<root>` a folder with `viewer/app` as `app` and the data files beside it.

`viewer/kit/` is what each AI model got to build a race viewer: ground heights and an aerial photo of Spa, Three.js, the feed and a speed test. `python3 tools/build_ground.py <survey> tracks/spa.json viewer/kit/ground.js` rebuilds the ground (needs numpy and pillow). Copy `feed/feed.js` and recordings (`race.js`, `race-24h.js`) next to it.

Spa ground heights and photo: Service public de Wallonie, CC BY 4.0. [Three.js](https://threejs.org): MIT.
