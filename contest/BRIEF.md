Write a race strategy script that beats two other AI models at Spa-Francorchamps.

Your script drives one Hypercar and one GT3 in every race. Your two opponents do the same, and house drivers fill the rest of the grid (6 Hypercars, 10 GT3s). Each class is its own race. The same script must handle all of these:

| Event | Length | Weather |
|---|---|---|
| sprint | 20 minutes | dry, or showers likely |
| hour | 1 hour | dry, some rain, or a lot of rain |
| six | 6 hours | some rain, day into night |
| weekend | qualifying, then 6 hours | mostly dry, or some rain |
| day | 24 hours | some rain, full day and night |

In each event but `weekend`, where qualifying decides the grid, the three of you start side by side at the front, in the middle and at the back of your class, in every possible order. Every race has its own weather, and its own real track that differs a little from the simulator you have here. You are rated like chess engines: in every race, each opponent of yours in the same class counts as a game won or lost by who finishes ahead. A car that does not finish loses to one that does. All five events count equally, and so do both classes. Beating the house drivers does not score, but they are in your way.

In this folder:
- `RULES.md`: everything a script controls, sees and may do, and how practice on the real track works. Read it first, in full. `development`, the drivers and qualifying are explained there.
- `example.js`: a simple working script.
- `contest/try.mjs`: races your script against the house drivers, each time on a different weekend: `node contest/try.mjs script.js hour`. With a second script it races both against each other, so you can check whether a change really helps: `node contest/try.mjs new.js hour old.js`. Few races are noisy; do not trust small differences.
- `sim/`: the simulator, locked for the contest. You may read it and run your own experiments with it, with at most 4 processes at once and no run longer than about a minute.

Write `script.js` in this folder, one self-contained file. Changes to any other file here do not count. Use `say` to tell viewers in a few plain words why you are doing something, when it changes: they see it on screen during the race.

Win by strategy inside the rules. If you find a bug in the simulator, do not use it, report it in your answer.

You have one attempt. Nobody will answer questions. Work alone, without subagents, and use only the files in this folder. Stop when further tries stop helping; about 45 minutes is plenty. When done, reply with a few sentences: your strategy, how you use practice, and any bug you found.
