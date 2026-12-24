# Writing a strategy script

A script is a JavaScript module that drives one car. It is written once and then races on its own, on any track. `prepare` and `qualify` get the track; numbers in these rules that depend on it are for Spa (6.9 km, a GT3 lap of 2:18).

```js
export const name = 'My strategist';
export const development = { hypercar: { engine: 40, pits: 60 }, gt3: { tyres: 100 } };         // fixed for every race
export function qualify(b) { return { setup: { wing: 30 }, tyre: 'soft', fuel: 30, controls: { corner: 80 } }; }  // only where there is qualifying
export function prepare(b) { return { setup: { wing: 40 }, tyre: 'medium', fuel: 90 }; }      // once, before the race
export function drive(s) { return { corner: 82, lift: 40, pit: null, say: 'Saving fuel' }; }  // at every corner
```

Anything left out keeps its last value. Numbers outside the range are clamped. If `drive` crashes, the car keeps its last controls; if `prepare` crashes, it starts with every setting at 50, medium tyres and a full tank. The same race with the same scripts always gives the same result.

A script is one file without imports, `async` or `await` (the words may not appear at all, not even in a comment). It has no clock, files, network or `Math.random`, and sees other cars only through what `drive` gets. `drive` may take 250 ms and `prepare` 20 s, practice included, which takes longer on a long track; a script that runs longer is switched off and the car keeps its last controls.

## Development

Before the first race each of your two cars gets 100 points to develop it, written in `development`. The same split races in every event, from 20 minutes to 24 hours, and nothing can change it later. More than 100 points are scaled down to 100; points you do not spend are lost. A car without `development` has its points spread evenly: that is the car the simulator’s numbers describe, and the house drivers have it too.

| Area | What 100 points are worth, compared with none |
|---|---|
| `engine` | 3 % more power, which also burns more fuel and makes more heat |
| `aero` | 9 % less drag |
| `cooling` | 40 % more engine cooling, and the engine wears that much slower |
| `tyres` | 40 % less tyre wear |
| `fuel` | 17 % less fuel used |
| `pits` | 55 % less time for all work in a stop except refuelling |

Every point adds a little less than the one before: 25 points give 35 % of the full effect, 50 points 62 %.

## Drivers

In races of six hours or more, three drivers share each car. In shorter ones the car has one driver, as quick as the best of the three, and `crew` is `null`.

| Class | Driver | Slower by about | Mistakes |
|---|---|---|---|
| gt3 | `bronze` | 2.2 s a lap | twice as many |
| | `silver` | 0.7 s | 1.4 times as many |
| | `pro` | | |
| hypercar | `first`, `second`, `third` | all the same | |

- Each has a minimum driving time: in six hours 105 minutes for `bronze` and `silver`, in 24 hours six hours for every driver of both classes. A car that finishes with a driver below it counts as not finished. Time in the pits and behind the safety car counts; time after the finish does not.
- Up to two hours at the wheel cost nothing. Every hour beyond that costs about 0.8 s a lap and half as many mistakes again. An hour of rest takes an hour off.
- The slower drivers lose more in the wet, and wear the tyres a little less.
- Choose who starts with `driver` in `prepare`, and who takes over with `driver` in a stop. The change takes 20 s while the car is refuelled, so it costs nothing in a stop with 54 litres or more.

## Qualifying

A WEC weekend has qualifying before a six-hour race. Each class has the track to itself for 12 minutes; the cars leave the garage spread along the lap, on cold tyres. Your best full lap decides where you start in your class. A lap with a track limit warning does not count. The `bronze` drives the GT3. There are no stops, and the car comes to the race as good as new, with whatever `prepare` chooses.

`qualify(b)` gets the same as `prepare` (`session` is `'qualifying'`) and returns `setup`, `tyre`, `fuel`, `driver` (Hypercar) and `controls`: an object, or a function like `drive`. The weather can be different in the race. The 30 practice laps are for both together, and `memory` carries over. Without `qualify`, the car goes out on 50 for every setting, medium tyres and a full tank.

## What you control at every corner

`drive(s)` is called as the car leaves the corner before, so once for each corner of the track: 17 times a lap at Spa, 10 at Fuji. All are 1–100 unless noted.

| Control | More of it means |
|---|---|
| `lift` | metres off the throttle before the braking zone, 0–400. Saves fuel, brakes and engine heat, costs time |
| `brake` | later, harder braking. Heats brakes and front tyres, more lock-ups |
| `corner` | closer to the grip limit. More tyre heat and wear, and mistakes climb steeply above 75 |
| `exit` | earlier, harder throttle. Heats and wears the rear tyres |
| `engine` | more power until the next corner’s exit. More fuel, heat and engine wear |
| `limits` | more kerb and run-off. Quicker, but every 4th track limit warning is a 10 s penalty |
| `attack` | goes for a pass with less of the car alongside, brakes later on the inside, and gives way later. More contact, much more above 80 |
| `defend` | the chance of covering the inside when a car comes close, once per corner. It leaves only the outside to the other car, but you take the slower inside line yourself. Also gives way later |
| `line` | which side to pass on: 1 the inside, 100 the outside, 50 whichever looks better |
| `brakeBias` | can also be changed here at any time |
| `pit` | `null`, or a stop at the end of this lap. The pit entry is somewhere else on every track: the last chance to ask is when `lastPitCall` is true, at corner `track.pit.corner`. Asked later, the stop comes a lap later. On a track with no corner between the pit entry and the finish that last chance is at `corner` 0, called on the way to the finish, while `lap` is still the old one. A stop you ask for stays planned until the car stops or you return `pit: null`: `{ fuel: litres to add, tyre: 'soft', repair: true, pads: true, driver: 'silver', setup: { wing: 55 } }` |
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
| `rideHeight` | less downforce, but too low hits the road in dips and damages the floor, at Spa in Eau Rouge. More wing, more fuel and softer springs all push the car down | fixed |
| `pressureFront`, `pressureRear` | cooler tyres. The best grip is at 1.8 bar hot, so it depends on the weather | free with new tyres |
| `radiator` | cooler engine, more drag | 5 s |
| `brakeDucts` | cooler brakes, more drag | 5 s |

Stops: 60 km/h pit lane, then 3 s plus fuel at 2.7 litres a second (or a driver change if that takes longer), tyres 13 s, brake pads 35 s, and repairs by damage. Each is added to the last. The tank holds 110 litres. A lap takes about 4 at Spa, and more or less with the length of the track.

New tyres are not warmed: they come out of the pits at air temperature and need about two laps, more at night, with less grip and more slips until then. Tyres you keep stay warm. The race itself starts after a warm-up lap, with tyres at 65 °C.

Tyres: `soft` is fastest and wears 1.75 times as quickly as `medium`, `hard` 0.62 times. `wet` is only for a wet track. Best temperatures are 84, 91, 98 and 62 °C. Wear is how much of a tyre is used up: 0 is new, 100 is finished. It loses grip slowly as it wears, and falls off a cliff above about 80 % wear, where slips get more likely too.

An engine above 104 °C loses power, and above 106 °C it wears faster. High `engine` settings wear it too: harmless in a short race, but at 100 it usually fails before 24 hours. Below 62 % health it can fail. Brakes fade above 640 °C. Pads wear with braking, faster above 560 °C, and stop well only above 15 %. One set just lasts 24 hours with normal braking, not with hard braking and little cooling.

## The simulator and the real track

What you have in `sim/` is a simulator, and like every simulator it is a little wrong. Every race is a weekend of its own: the real track and cars differ from the simulator by amounts nobody is told, the same for every car in that race. Practice and the race run on the real ones. Each difference is picked evenly from its range:

| | Real compared with the simulator |
|---|---|
| Grip of the track | ±1.5 % |
| Grip of each tyre | ±2 % each |
| Wear of each tyre | ±35 % each |
| Best temperature of each tyre | ±10 °C each |
| Grip lost as a tyre wears, before the cliff | 0.8 to 2.5 times |
| Wear at which the cliff starts | ±8 points |
| Tyre heating | ±10 % |
| Drying of the track | ±30 % |
| Slipstream, grip lost behind a car, engine heat behind a car | ±25 % each |
| Drag | ±4 % |
| Downforce | ±5 % |
| Power | ±2 % |
| Fuel use | ±6 % |
| Engine cooling | ±12 % |
| Engine wear | ±25 % |
| Brake heating | ±10 % |
| Pad wear | ±20 % |
| Balance | ±6 points of the slider |
| Best brake bias | ±5 points |
| Ride height | ±2.5 mm, about 7 points |

The rows from drag down differ between the two classes too. `sim/day.js` has the exact list, and `realDay(seed)` there makes a weekend like those in the contest: pass it to a race as `day` to test on it. Numbers given elsewhere in these rules are the simulator’s.

## Racing

- Two classes share the track: `hypercar` and `gt3`. Each has its own winner.
- A car behind another gets a slipstream on the straights, runs its engine hotter and loses downforce in corners.
- A car pulls out to pass when the gap, the difference in speed, the slipstream and the road left say it will be far enough alongside by the time it turns in: about half a car on the inside, level on the outside. Otherwise it follows. `track.corners[i].passing` says how well each corner suits a pass, 0–100; below 40 you need more.
- Clear ahead before the corner, the pass is done. Side by side, the inside car reaches the apex first but gets away a little slower, the outside car the other way round. The one who is not far enough alongside gives way and drops back. If both are, they go round together.
- A car keeps its side of the road until the pass is over, so the inside of one corner is the outside of the next if that turns the other way.
- A Hypercar passing a GT3, or a car lapping another, needs only a small overlap: the slower car does not defend and gives way. In corners the faster car still has to wait behind.
- Rain moves along the lap, so read `wet` for each third. The forecast is honest but less certain further ahead.
- During a safety car nobody may pass on the track, except a car that is spinning or crawling. The field closes up, and a stop costs less.
- Cars in the same class are identical apart from what the script chooses.

## What `prepare(b)` gets

`track` (below), `class`, `classes` (typical lap of each class in seconds), `race` (`minutes` or `laps`, `startHour`, `cars`, `grid`), `limits` (`tank`), `forecast`, `air`, `trackTemp`, `wet`, `setup` (seconds per change, `null` if fixed), `development`, `crew` (`null`, or each driver’s `name`, `slower`, `mistakes` and `minimum` in minutes), `session`, `qualifying` (`null`, or the `name` and `best` lap of every car in your class, in order), `memory` and `practice`.

### The track

- `name`, `length` in metres.
- `pit`: `corner`, the last one at which you can still ask for a stop, and in metres after the finish line `entry`, `box` and `exit`. The pit lane runs from `entry` over the finish line to `exit`, so its length, and what a stop costs before any work, differs between tracks.
- `corners`: `name`, `direction`, `radius`, `straightBefore`, `entrySpeed`, `cornerSpeed`, `passing`, and `start`, `apex` and `end` in metres after the finish line.
- `map`: the whole lap in steps of `step` metres: `curve` (1/radius, above 0 turns left), `slope` (0.05 climbs 5 m in 100), `bank` (degrees; below 0 leans into a left turn, above 0 into a right one) and `dip` (vertical curvature, above 0 where the road presses the car down). These are the numbers the simulator drives on.

### Practice

`b.practice({ setup, tyre, fuel, controls, laps, lead, driver })` drives on the real track, in the weather at the start of the race, which does not change during practice. You have 30 laps before each race, to split over as many runs as you like, and none during it. Laps differ by about 0.1 s from one to the next, and more after a mistake or a hit on the floor. Every run leaves the garage on new, cold tyres, so its first lap is slower and makes `average` slower.

- `controls` is an object, or a function like `drive` that gets its own empty `memory`; if it crashes, the answer also has `error`.
- `driver` is who drives, in races with three; the quickest if you do not say (the `bronze` in `qualify`).
- `lead` puts a second car of your team just in front, for trying out the slipstream and dirty air. It costs no extra laps. `true` makes it a copy of yours; `{ setup, tyre, fuel, controls }` changes it, with `controls` as an object. Your car stays behind it, unless you add `pass: true`.

It returns `laps` (times), `average`, `best`, `fuelPerLap`, `lapsLeft`, the state at the end (`tyreTemp`, `tyreWear`, `engineTemp`, `brakeTemp`, `floor`) and `history`, one entry per lap: `time`, `fuel`, `tyreTemp`, `tyreWear` (percent, four tyres), `engineTemp`, `brakeTemp`, `mistake`, `floorHit`, and with a lead car `gap` in seconds.

## What `drive(s)` gets

- Race: `time`, `minutesLeft` or `lapsLeft` (the other is `null`), `lap`, `position`, `class`, `classPosition`, `safetyCar`, `corner`, `cornerName`, `lastPitCall`
- Car: `speed`, `fuel`, `fuelPerLap`, `tyres` (`kind`, `laps`, `temp`, `wear`), `engineTemp`, `engineHealth`, `brakeTemp`, `pads`, `damage`, `floor`, `balance` (negative is understeer), `warnings`, `penalty`, `stops`, `setup`, `controls`, `lastLap`, `bestLap`, `pitPlanned`, `alongside` (`null`, or the car next to you: `name`, `class`, `line`, which is yours in the next corner, `inside` or `outside`, and `ahead`, how many car lengths you are in front)
- Drivers: `driver` (who is in the car) and `crew` (`null`, or as in `prepare` plus `minutes` driven and `tired`, the hours at the wheel less the hours of rest)
- `session`: `'race'` or `'qualifying'`
- Weather: `wet`, `rain` (each a list of three parts of the lap), `air`, `trackTemp`, `dark`, `forecast`
- Rivals: `ahead`, `behind`, `classAhead`, `classBehind`, `rivals`, each with `name`, `class`, `position`, `classPosition`, `gap` in seconds (never negative; compare positions to see who is ahead), `lap`, `lastLap`, `tyre`, `tyreLaps`, `stops`, `inPit`, `driver` and `damaged`. You cannot see a rival’s fuel, setup or development
- `memory`: an object that is yours to write to and keeps its contents through the race
