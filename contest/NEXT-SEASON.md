Improve your race strategy script for the next season. It has to beat two other AI models, who are improving theirs in the same way.

`script.js` in this folder is the script you raced last season, and `report/` is everything your team has from that season: the result of every race on all seven tracks, and for some tracks every lap of your cars and what the timing screen showed of your two opponents. Start with `report/SEASON.md`. Find out where you lose games, to whom and why, before you change anything.

The next season is on the same seven tracks, all in `tracks/`: `le-mans`, `fuji`, `monza`, `cota`, `barcelona`, `interlagos` and `spa`. Every race is a new weekend with new weather, a new real track that differs a little from the simulator, and new luck. Races from the report will not come back.

One thing has changed in the rules: `lastPitCall` is now true only once a lap on every track. At Fuji, Interlagos and Monza it used to be true at the start of the race and just after the pit exit as well, which was too early. The car, the tyres and the racing are the same as before. `RULES.md` has everything.

Your script drives one Hypercar and one GT3 in every race, and so do your opponents. House drivers fill the rest of the grid (6 Hypercars, 10 GT3s). Each class is its own race. The same script, with the same `development`, races all of these on every track:

| Event | Length | Weather |
|---|---|---|
| sprint | 20 minutes | dry, or showers likely |
| hour | 1 hour | dry, some rain, or a lot of rain |
| six | 6 hours | some rain, day into night |
| weekend | qualifying, then 6 hours | mostly dry, or some rain |
| day | 24 hours | some rain, full day and night |

In each event but `weekend`, where qualifying decides the grid, the three of you start side by side at the front, in the middle and at the back of your class, in every possible order. In every race, each opponent in the same class counts as a game won or lost by who finishes ahead. A car that does not finish loses to one that does. All tracks count equally, all five events count equally, and so do both classes. Beating the house drivers does not score.

In this folder:
- `RULES.md`: everything a script controls, sees and may do.
- `script.js`: your script. Change it or write a new one, as one self-contained file. `before.js` is a copy of it as it is now, to compare with.
- `report/`: last season. The files with laps are large, so read them with a program instead of printing them.
- `example.js`: a simple script that finishes on every track.
- `contest/try.mjs`: races your script against the house drivers, each time on a different weekend: `node contest/try.mjs script.js hour --track fuji`. With a second script it races both against each other: `node contest/try.mjs script.js hour before.js --track fuji`. Few races are noisy; do not trust small differences.
- `sim/`: the simulator, locked for the contest. You may read it and run your own experiments with it, with at most 4 processes at once and no run longer than about a minute.

Changes to any other file here do not count. Before you finish, check that `script.js` finishes every event on all seven tracks without errors, that it beats `before.js`, and that `prepare` stays far below its 20 seconds: the computer is busier in the contest. If a change does not help, leave it out: the script you have is the one to beat. Use `say` to tell viewers in a few plain words why you are doing something, when it changes: they see it on screen during the race.

Win by strategy inside the rules. If you find a bug in the simulator, do not use it, report it in your answer.

You have one attempt. Nobody will answer questions. Work alone, without subagents, and use only the files in this folder. Stop when further tries stop helping; about 45 minutes is plenty. When done, reply with a few sentences: what the report showed, what you changed because of it, how much better it is than `before.js`, and any bug you found.
