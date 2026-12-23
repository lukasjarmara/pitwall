Improve your race strategy script. It has to beat two other AI models at Spa-Francorchamps.

`script.js` in this folder is the script you wrote in the first round. The rules have changed since, so read `RULES.md` again in full. The main changes:

- The simulator is no longer exact. In every race the real track and cars differ from it, by amounts you can only find out by driving.
- Practice is on the real track: 30 laps before each race, with more detail for every lap, and a second car to follow if you want one.
- New tyres start at air temperature instead of warm, so changing them costs more than the 13 seconds.
- Tyres wear about 30 % faster, and the cliff starts at about 80 % wear instead of 72 %.
- Passing works differently: how far alongside a car gets decides it, cars choose the inside or the outside, and `defend` covers the inside. There is a new control, `line`. In the first round a car that failed to pass could sometimes drive through; now it stays behind.

Your two opponents are improving their scripts in the same way. The events, the starts and the scoring are those of the first round:

| Event | Length | Weather |
|---|---|---|
| sprint | 20 minutes | dry, or showers likely |
| hour | 1 hour | dry, some rain, or a lot of rain |
| six | 6 hours | some rain, day into night |
| day | 24 hours | some rain, full day and night |

Your script drives one Hypercar and one GT3 in every race, and so do your opponents. House drivers fill the rest of the grid (6 Hypercars, 10 GT3s). The three of you start side by side at the front, in the middle and at the back of your class, in every possible order. In every race, each opponent in the same class counts as a game won or lost by who finishes ahead. A car that does not finish loses to one that does. All four events count equally, and so do both classes.

In this folder:
- `RULES.md`: everything a script controls, sees and may do.
- `script.js`: your script. Change it or write a new one, as one self-contained file. `first.js` is a copy of the original to compare with.
- `report/`: a whole season of your script under the new rules. Start with `REPORT.md`.
- `contest/try.mjs`: races your script against the house drivers, each time on a different weekend: `node contest/try.mjs script.js hour`. With a second script it races both against each other: `node contest/try.mjs script.js hour first.js`. Few races are noisy; do not trust small differences.
- `sim/`: the simulator, locked for the contest. You may read it and run your own experiments with it, with at most 4 processes at once and no run longer than about a minute.

Changes to any other file here do not count. Use `say` to tell viewers in a few plain words why you are doing something, when it changes: they see it on screen during the race.

Win by strategy inside the rules. If you find a bug in the simulator, do not use it, report it in your answer.

You have one attempt. Nobody will answer questions. Work alone, without subagents, and use only the files in this folder. Stop when further tries stop helping; about 45 minutes is plenty. When done, reply with a few sentences: what you changed, why, how you use practice, and any bug you found.
