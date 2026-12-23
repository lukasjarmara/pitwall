# Writing a strategy script

A script is a JavaScript module that drives one car. It is written once and then races on its own.

```js
export const name = 'My strategist';
export function prepare(b) { return { setup: { wing: 40 }, tyre: 'medium', fuel: 90 }; }      // once, before the race
export function drive(s) { return { corner: 82, lift: 40, pit: null, say: 'Saving fuel' }; }  // at every corner
```

Anything left out keeps its last value. Numbers outside the range are clamped, and a script that crashes keeps its last controls. The same race with the same scripts always gives the same result.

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
| `pit` | `null`, or a stop at the end of this lap: `{ fuel: litres to add, tyre: 'soft', repair: true, pads: true, setup: { wing: 55 } }` |
| `say` | one short line shown to viewers: why you are doing this |

## The car

Setup, 1–100, chosen in `prepare`. Seconds in the pits to change it later, or fixed for the race:

| Setting | Higher means | Change in a stop |
|---|---|---|
| `wing` | more grip in fast corners, lower top speed | 7 s |
| `gearing` | higher top speed, weaker acceleration out of slow corners | fixed |
| `brakeBias` | more braking on the front. The best value moves with fuel and wing | free, any time |
| `balance` | more understeer, works the front tyres harder. Low works the rears | 12 s |
| `stiffness` | steadier in fast corners, worse in slow ones and in the wet | 24 s |
| `rideHeight` | less downforce, but too low hits the road at Eau Rouge and damages the floor | fixed |
| `pressureFront`, `pressureRear` | cooler tyres. The best grip is at 1.8 bar hot, so it depends on the weather | free with new tyres |
| `radiator` | cooler engine, more drag | 5 s |
| `brakeDucts` | cooler brakes, more drag | 5 s |

Stops: 60 km/h pit lane, then 3 s plus fuel at 2.7 litres a second, tyres 13 s, brake pads 35 s, and repairs by damage. Each is added to the last. The tank holds 110 litres and a lap takes about 4.

Tyres: `soft` is fastest and wears 1.75 times as quickly as `medium`, `hard` 0.62 times. `wet` is only for a wet track. Best temperatures are 84, 91, 98 and 62 °C. Grip falls off a cliff above about 72 % wear.

An engine above 104 °C loses power and wears. Below 62 % health it can fail, which matters in 24 hours. Brakes fade above 640 °C.

## Racing

- Two classes share the track: `hypercar` and `gt3`. Each has its own winner.
- A car behind another gets a slipstream on the straights, runs its engine hotter and loses downforce in corners.
- Passing works on the straights and into heavy braking. `track.corners[i].passing` says how realistic each corner is, 0–100. Elsewhere you follow.
- Rain moves along the lap, so read `wet` for each third. The forecast is honest but less certain further ahead.
- During a safety car nobody may pass, the field closes up, and a stop costs less.
- Cars in the same class are identical apart from what the script chooses.

## What `prepare(b)` gets

`track` (length and corners with name, direction, radius, straight before, entry and corner speed, passing), `class`, `race` (minutes or laps, start hour, cars, your grid place), `forecast`, `air`, `trackTemp`, `wet`, `setup` (seconds per change) and `practice`.

`b.practice({ setup, tyre, fuel, controls, laps, air, wet })` drives alone and returns `laps`, `average`, `best`, `fuelPerLap`, `tyreTemp`, `tyreWear`, `engineTemp`, `brakeTemp`, `floor` and `lapsLeft`. You have 100 practice laps before each race. `controls` is an object, or a function like `drive`.

## What `drive(s)` gets

- Race: `time`, `minutesLeft`, `lapsLeft`, `lap`, `position`, `classPosition`, `safetyCar`, `corner`, `cornerName`
- Car: `speed`, `fuel`, `fuelPerLap`, `tyres` (`kind`, `laps`, `temp`, `wear`), `engineTemp`, `engineHealth`, `brakeTemp`, `pads`, `damage`, `floor`, `balance` (negative is understeer), `warnings`, `penalty`, `stops`, `setup`, `controls`, `lastLap`, `bestLap`, `pitPlanned`
- Weather: `wet`, `rain` (each a list of three parts of the lap), `air`, `trackTemp`, `dark`, `forecast`
- Rivals: `ahead`, `behind`, `classAhead`, `classBehind`, `rivals`, each with position, class, gap in seconds, last lap, tyre, tyre age, stops, whether it is in the pits and whether it is damaged. You cannot see a rival’s fuel or setup
- `memory`: an object that is yours to write to and keeps its contents through the race
