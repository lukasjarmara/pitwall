# The race feed

Load the race (`race.js`), then `feed.js`, with normal script tags. It works from a file, with no server. The page then has one object, `PitFeed`.

```js
PitFeed.onFrame(s => { /* draw s; called on every animation frame while playing, and after a seek */ });
PitFeed.play(); PitFeed.pause(); PitFeed.setSpeed(10); PitFeed.seek(1800);   // seconds into the race
PitFeed.time; PitFeed.playing; PitFeed.speed; PitFeed.duration;
PitFeed.at(1800);     // the same object for any moment
PitFeed.race;         // { name, minutes, length (m), cars: [{ id, number, name, code, team, class, grid }] }
PitFeed.track;        // fixed track data, below
```

`s` only ever contains what is known at that moment.

## s

| Field | Meaning |
|---|---|
| `time`, `left` | seconds raced, seconds to go |
| `hour` | time of day, 0–24. Dark from about 20:30 to 6:30 |
| `flag` | `green`, `safety` (safety car, no passing, stops cost less) or `chequered` |
| `weather` | `air`, `track` in °C. `rain` (mm/h) and `wet` (0–100 % standing water) are lists for the first, middle and last third of the lap, since one end of Spa can be wet while the other is dry |
| `weather.forecast` | `[{ minutes, chance, mm, air }]`, minutes ahead of now, chance of rain in %. Less certain the further ahead. Renewed every 5 minutes |
| `cars` | all 16, in overall race order: 6 `hypercar` and 10 `gt3`. Each class races for its own win; Hypercars lap about 13 s faster and have to pick their way through the GT3s |
| `events` | everything so far, oldest first: `{ time, car, type, text, other, lap }`, where `car` and `other` are car ids or null. Types: `pass` (within a class), `pit`, `contact`, `slip`, `spin`, `crash`, `penalty`, `out`, `caution`, `green`, `flag`, `say` (the strategist's reason for what it is doing) |

## s.cars[i]

| Field | Meaning |
|---|---|
| `id`, `number`, `name`, `code`, `grid`, `position` | identity, start position, position now |
| `team` | the AI model that wrote this car’s strategy, or null for a house driver. A team has one car in each class |
| `status` | `racing`, `pit`, `out`, `finished` |
| `lap`, `at`, `distance` | current lap, metres into the lap, metres raced |
| `speed`, `pedal` | km/h, and `power`, `coast` or `brake` |
| `pulledOut` | true while the car has left the racing line to go past the car ahead of it on the road |
| `class`, `classPosition` | `hypercar` or `gt3`, and the position that counts |
| `gapLeader`, `gapAhead`, `lapsBehind` | overall: seconds, seconds, whole laps |
| `gapClassLeader`, `gapClassAhead` | the same seconds within the class |
| `lastLap`, `bestLap`, `laps` | seconds; `laps` is `[{ lap, end, time, sectors: [3], position, tyre, pit }]` |
| `tyre` | `kind` (`soft`, `medium`, `hard`, `wet`), `laps`, `temp` and `wear` as `[front left, front right, rear left, rear right]`. Best temperature: soft 84, medium 91, hard 98, wet 62 °C. Wear in %; grip falls off a cliff above about 72 |
| `fuel`, `fuelPerLap`, `fuelLaps` | litres (tank 110), litres, laps left in the tank |
| `engineTemp`, `engineHealth` | °C, power drops above 104; health in %, fails below about 62 |
| `brakeTemp`, `pads` | `[front, rear]` °C, fade above 640; pads left in % |
| `damage`, `floor` | body and floor damage in % |
| `stops`, `penalty`, `warnings` | stops made, seconds still to serve, track limit warnings (every 4th costs 10 s) |
| `controls` | what the strategist asks for in this corner, 1–100: `brake`, `corner`, `exit`, `engine`, `limits` (use of kerb and run-off), `attack`, `defend`. `lift` is metres off the throttle before braking, 0–400 |
| `setup` | the car as it is now, 1–100: `wing`, `gearing`, `brakeBias`, `balance`, `stiffness`, `rideHeight`, `pressureFront`, `pressureRear`, `radiator`, `brakeDucts`. Some change at stops |
| `says`, `saidAt` | the strategist's latest message and when it was said |

## PitFeed.track

`x`, `y` (racing line, metres, y points north), `left` and `right` (track edges as `[xs, ys]`), `height` (metres above sea level) and `bank` (degrees, above 0 the left side is higher), all with one point every `step` metres from the finish line. `corners`: `[{ name, at, from, to, direction, speed, passing }]`, positions in metres, `passing` 0–100 for how realistic an overtake is. `sectors`: where the first and second sector end. `pit`: `entry`, `box`, `exit` in metres. `credit` must be shown somewhere on the page.

`events` and each car's `laps` are the same array from frame to frame until something is added, so you can compare them with `===` to skip work.

## PIT_GROUND (from ground.js)

The real land around the circuit, in the same metres as `PitFeed.track`. `heights` is a grid of metres above sea level with `nx` points to the east and `ny` to the north, `step` metres apart: point `i, j` is at `x0 + i * step`, `y0 + j * step` and its height is `heights[j * nx + i]`. `photo` is an aerial photo (a data address, 2280 x 3072) with north up that covers exactly this grid. The grid is coarse, so the road can be up to half a metre above or below it.
