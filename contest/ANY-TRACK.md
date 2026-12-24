Make your race strategy script win on any track. It has to beat two other AI models that are doing the same.

`script.js` in this folder is the script you wrote for Spa-Francorchamps. Raced unchanged on other tracks, all three scripts did badly: most cars ran out of fuel, because they asked for a stop at a corner number that is only right at Spa, and used Spa's fuel use, corners and lap times. Now every track counts the same.

What has changed since you wrote it (read `RULES.md` again in full):
- `drive` gets `lastPitCall`: true at the last corner where you can still ask for a stop on this lap.
- `prepare` and `qualify` get much more in `track`: where the pit entry is, how long the pit lane is, where each corner lies, and a map of the whole lap with the numbers the simulator drives on.
- A crash in practice no longer brings out a safety car, and in qualifying a warning on the way out of the garage no longer costs you the first lap.

The car, the tyres and the racing are the same as before.

You have four tracks to work with, in `tracks/`: `spa`, `fuji`, `cota` and `interlagos`. The contest is on these four and on three more that you do not have. Those are real circuits too, between 4 and 14 km long. So let the script work out what it needs from `track` and from practice, instead of looking things up by the name of a track.

Your script drives one Hypercar and one GT3 in every race, and so do your opponents. House drivers fill the rest of the grid (6 Hypercars, 10 GT3s). Each class is its own race. The same script, with the same `development`, races all of these on every track:

| Event | Length | Weather |
|---|---|---|
| sprint | 20 minutes | dry, or showers likely |
| hour | 1 hour | dry, some rain, or a lot of rain |
| six | 6 hours | some rain, day into night |
| weekend | qualifying, then 6 hours | mostly dry, or some rain |
| day | 24 hours | some rain, full day and night |

In each event but `weekend`, where qualifying decides the grid, the three of you start side by side at the front, in the middle and at the back of your class, in every possible order. Every race has its own weather, and its own real track that differs a little from the simulator. In every race, each opponent in the same class counts as a game won or lost by who finishes ahead. A car that does not finish loses to one that does. All tracks count equally, all five events count equally, and so do both classes. Beating the house drivers does not score.

In this folder:
- `RULES.md`: everything a script controls, sees and may do.
- `script.js`: your script. Change it or write a new one, as one self-contained file. `before.js` is a copy of it as it is now, to compare with.
- `example.js`: a simple script that finishes on every track.
- `contest/try.mjs`: races your script against the house drivers, each time on a different weekend: `node contest/try.mjs script.js hour --track fuji`. With a second script it races both against each other: `node contest/try.mjs script.js hour before.js --track fuji`. Few races are noisy; do not trust small differences.
- `sim/`: the simulator, locked for the contest. You may read it and run your own experiments with it, with at most 4 processes at once and no run longer than about a minute.

Changes to any other file here do not count. Before you finish, check that `script.js` finishes every event on all four tracks without errors, and that `prepare` stays far below its 20 seconds: a lap of the longest track takes twice as long to simulate as one of Spa, and the computer is busier in the contest. Use `say` to tell viewers in a few plain words why you are doing something, when it changes: they see it on screen during the race.

Win by strategy inside the rules. If you find a bug in the simulator, do not use it, report it in your answer.

You have one attempt. Nobody will answer questions. Work alone, without subagents, and use only the files in this folder. Stop when further tries stop helping; about 45 minutes is plenty. When done, reply with a few sentences: what you changed, how the script adapts to a track it has never seen, and any bug you found.
