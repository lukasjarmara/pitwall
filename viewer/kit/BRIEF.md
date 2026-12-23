Design and build the race viewer for an endurance race at Spa-Francorchamps: the screen where someone sits down and watches the race itself, the way the race view in F1 Manager lets you watch.

Sixteen cars in two classes, Hypercar and GT3, share the track and each class races for its own win. Every car is driven by a strategy script, some written by competing AI models (`team`), the rest by house drivers. The viewer wants to see the cars race: the fights, the passes, the stops, the rain moving in, the dark, and who is where and why it matters.

The strategy screens already exist and are separate. This is about the picture of the race, with just enough information on top to follow it.

What you get, in this folder:
- `FEED.md`: every field of the live feed. Read it first.
- `pick.js`, `feed.js`: load and play a race. `race.js` is one hour with rain, `race-24h.js` a full 24 hours. `index.html?race=race-24h.js` opens the other one.
- `ground.js`: the real ground heights around the circuit and an aerial photo of it, described in `FEED.md`.
- `three.js`: Three.js r188 as a plain script, global `THREE`, with `THREE.OrbitControls` and `THREE.mergeGeometries`. Using it is optional.
- `measure.mjs`: measures your page.

Do not change any of these files.

Requirements:
- Write `index.html` in this folder. Extra files are fine. No build step, no server and no network: it must open straight from the folder (so no ES modules and no loading of files by script; `ground.js` carries its photo inside itself for that reason).
- Cameras, all of them easy to switch between:
  - A follow camera for any car the viewer picks.
  - A helicopter shot of any car the viewer picks. It should feel like real race coverage: a moving, filmic shot that changes its angle, height and distance now and then so that it stays interesting, without making anyone dizzy or losing the car.
  - A static camera: it stands still at the trackside and the cars come past. The viewer can choose the spot, with good ones ready at the famous places such as Eau Rouge and La Source.
  - A view of the whole circuit.
  - A TV mode that finds the action by itself, and never cuts so often that it is tiring.
- Picking a car works from the picture and from the running order.
- Controls to play, pause, change speed (at least 1x to 60x) and jump to any moment. All cameras stay watchable at every speed.
- Cars move along the real track smoothly, sit on the road, point the right way, pull out to pass, use the pit lane when they stop, and the two classes and the AI teams are easy to tell apart. The feed has no pit lane shape and no sideways position, so you decide how to show those.
- Weather, wet track, time of day (headlights, darkness) and the safety car should be visible in the picture.
- Take all race facts from the feed. Do not invent numbers.
- It must run extremely well on a thin laptop with integrated AMD graphics, at 60 frames a second, and must not heat it up. Hard limits, measured with `node measure.mjs` in every camera: at most 150 draw calls, 400,000 triangles and 5 ms of main thread per frame; almost nothing while paused; cap the pixel ratio at 1.5; lower the quality by itself if frames come late. The 24-hour race must run as well as the one-hour race.
- Works at 1440x900 and at 390x844. On the phone it must be properly usable, not a shrunken desktop.
- Text in English. Every piece of text has to do a job for the viewer: no filler labels, taglines or decoration.

You have one attempt and nobody will answer questions. Check your work in a browser at both sizes before you finish, in every camera, at several moments: the start, a close fight, a pit stop, the safety car (about minute 15), heavy rain (from about minute 30), darkness (after 20:30 on the clock) and the finish, and in the 24-hour race. Work alone, without subagents, and use only the files in this folder. When done, reply with one or two sentences.
