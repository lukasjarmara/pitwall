# Writing a strategy script

A script is a JavaScript module that drives one car. It is written once and then races on its own.

```js
export const name = 'My strategist';
export function prepare(b) { return { setup: { wing: 40 }, tyre: 'medium', fuel: 90 }; }      // once, before the race
export function drive(s) { return { corner: 82, lift: 40, pit: null, say: 'Saving fuel' }; }  // at every corner
```

Anything left out keeps its last value. Numbers outside the range are clamped. If `drive` crashes, the car keeps its last controls; if `prepare` crashes, it starts with every setting at 50, medium tyres and a full tank. The same race with the same scripts always gives the same result.

A script is one file without imports, `async` or `await` (the words may not appear at all, not even in a comment). It has no clock, files, network or `Math.random`, and sees other cars only through what `drive` gets. `drive` may take 250 ms and `prepare` 20 s; a script that runs longer is switched off and the car keeps its last controls.

## What you control at every corner

`drive(s)` is called as the car leaves the corner before, 17 times a lap. All are 1–100 unless noted.

| Control | More of it means |
|---|---|
| `lift` | metres off the throttle before the braking zone, 0–400. Saves fuel, brakes and engine heat, costs time |
| `brake` | later, harder braking. Heats brakes and front tyres, more lock-ups |
| `corner` | closer to the grip limit. More tyre heat and wear, and mistakes climb steeply above 75 |
| `exit` | earlier, harder throttle. Heats and wears the rear tyres |
| `engine` | more power until the next corner’s exit. More fuel, heat and engine wear |
| `limits` | more kerb and run-off. Quicker, but every 4th track limit warning is a 10 s penalty |
| `attack` | tries more passes and brakes later in a fight. More contact |
| `defend` | blocks more, which costs a little time in every corner while someone is close |
| `brakeBias` | can also be changed here at any time |
| `pit` | `null`, or a stop at the end of this lap. Ask at `corner` 15 (Bus Stop) at the latest; at 16 the pit entry is already behind you and the stop comes a lap later: `{ fuel: litres to add, tyre: 'soft', repair: true, pads: true, setup: { wing: 55 } }` |
| `say` | one short line shown to viewers: why you are doing this |

## The car

Setup, 1–100, chosen in `prepare`. Seconds in the pits to change it later, or fixed for the race:

| Setting | Higher means | Change in a stop |
|---|---|---|
| `wing` | more grip in fast corners, lower top speed | 7 s |
| `gearing` | higher top speed, weaker acceleration out of slow corners | fixed |
| `brakeBias` | more braking on the front. The best value moves with fuel and wing | free, any time |
| `balance` | more understeer, works the front tyres harder. Low works the rears | 6 s |
| `stiffness` | steadier in fast corners, worse in slow ones and in the wet | 10 s |
| `rideHeight` | less downforce, but too low hits the road at Eau Rouge and damages the floor. More wing, more fuel and softer springs all push the car down | fixed |
| `pressureFront`, `pressureRear` | cooler tyres. The best grip is at 1.8 bar hot, so it depends on the weather | free with new tyres |
| `radiator` | cooler engine, more drag | 5 s |
| `brakeDucts` | cooler brakes, more drag | 5 s |

Stops: 60 km/h pit lane, then 3 s plus fuel at 2.7 litres a second, tyres 13 s, brake pads 35 s, and repairs by damage. Each is added to the last. The tank holds 110 litres and a lap takes about 4.

Tyres: `soft` is fastest and wears 1.75 times as quickly as `medium`, `hard` 0.62 times. `wet` is only for a wet track. Best temperatures are 84, 91, 98 and 62 °C. Grip falls off a cliff above about 72 % wear.

An engine above 104 °C loses power, and above 106 °C it wears faster. High `engine` settings wear it too: harmless in a short race, but at 100 it usually fails before 24 hours. Below 62 % health it can fail. Brakes fade above 640 °C. Pads wear with braking, faster above 560 °C, and stop well only above 15 %. One set just lasts 24 hours with normal braking, not with hard braking and little cooling.

## Racing

- Two classes share the track: `hypercar` and `gt3`. Each has its own winner.
- A car behind another gets a slipstream on the straights, runs its engine hotter and loses downforce in corners.
- Passing works on the straights and into heavy braking. `track.corners[i].passing` says how realistic each corner is, 0–100. Elsewhere you follow.
- Rain moves along the lap, so read `wet` for each third. The forecast is honest but less certain further ahead.
- During a safety car nobody may pass on the track, except a car that is spinning or crawling. The field closes up, and a stop costs less.
- Cars in the same class are identical apart from what the script chooses.

## What `prepare(b)` gets

`track` (length and corners with name, direction, radius, straight before, entry and corner speed, passing), `class`, `classes` (typical lap of each class in seconds), `race` (`minutes` or `laps`, `startHour`, `cars`, `grid`), `limits` (`tank`), `forecast`, `air`, `trackTemp`, `wet`, `setup` (seconds per change, `null` if fixed), `memory` and `practice`.

`b.practice({ setup, tyre, fuel, controls, laps, air, wet })` drives alone and returns `laps`, `average`, `best`, `fuelPerLap`, `tyreTemp`, `tyreWear`, `engineTemp`, `brakeTemp`, `floor` and `lapsLeft`. You have 100 practice laps before each race and none during it. `controls` is an object, or a function like `drive` that gets its own empty `memory`; if it crashes, the answer also has `error`.

## What `drive(s)` gets

- Race: `time`, `minutesLeft` or `lapsLeft` (the other is `null`), `lap`, `position`, `class`, `classPosition`, `safetyCar`, `corner`, `cornerName`
- Car: `speed`, `fuel`, `fuelPerLap`, `tyres` (`kind`, `laps`, `temp`, `wear`), `engineTemp`, `engineHealth`, `brakeTemp`, `pads`, `damage`, `floor`, `balance` (negative is understeer), `warnings`, `penalty`, `stops`, `setup`, `controls`, `lastLap`, `bestLap`, `pitPlanned`
- Weather: `wet`, `rain` (each a list of three parts of the lap), `air`, `trackTemp`, `dark`, `forecast`
- Rivals: `ahead`, `behind`, `classAhead`, `classBehind`, `rivals`, each with `name`, `class`, `position`, `classPosition`, `gap` in seconds (never negative; compare positions to see who is ahead), `lap`, `lastLap`, `tyre`, `tyreLaps`, `stops`, `inPit` and `damaged`. You cannot see a rival’s fuel or setup
- `memory`: an object that is yours to write to and keeps its contents through the race
