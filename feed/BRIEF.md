Design and build the pit wall screen for an endurance race at Spa-Francorchamps.

Sixteen cars in two classes, Hypercar and GT3, share the track for an hour, and each class races for its own win. Each is run by its own strategy script, with no human driving. The person at your screen watches the race as the strategist of one car, which they can switch at any time. At every moment they should see what is happening, why their car is doing what it is doing, and whether the next decision (stop or stay out, tyres, fuel, push or save, rain coming) looks right. It must also be good to simply watch.

You decide what to show, how, and what to leave out. The feed holds far more than fits on one screen at once.

What you get, in this folder:
- `FEED.md`: every field of the live feed. Read it first.
- `feed.js` and `race.js`: a real race to play. Do not change them.

Requirements:
- Write `index.html` in this folder. Extra files are fine. No build step, no server and no network: it must open straight from the folder.
- Take all race data from the feed. Do not invent numbers. You may work things out from it, such as a predicted stop window, if you make clear it is an estimate.
- Controls to play, pause, change speed (at least 1x to 60x) and jump to any moment.
- Works at 1440x900 and at 390x844. On the phone it must be properly usable, not a shrunken desktop.
- Runs smoothly while playing at high speed.
- Text in English. Every piece of text has to do a job for the person at the screen: no filler labels, taglines or decoration.

You have one attempt and nobody will answer questions. Check your work in a browser at both sizes before you finish, at several moments of the race: the start, the first safety car (about minute 15), heavy rain (from about minute 30) and the finish. Work alone, without subagents, and use only the files in this folder. When done, reply with one or two sentences.
