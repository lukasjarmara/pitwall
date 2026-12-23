// Plays a recorded race. See FEED.md. Load race.js first, then this file.
(() => {
  const R = window.PIT_RACE, TY = ['soft', 'medium', 'hard', 'wet'], MODE = ['power', 'coast', 'brake'], CTL = ['lift', 'brake', 'corner', 'exit', 'engine', 'limits', 'attack', 'defend'];
  const N = R.cars.length, frames = R.v.length, L = R.length, D = []; let run = R.delta[0].slice(); D.push(run);
  for (let i = 1; i < frames; i++) D.push(run = run.map((x, k) => x + R.delta[i][k]));
  const mix = (a, b, f) => a + (b - a) * f, last = (list, t) => { let a = null; for (const e of list) { if (e[0] > t) break; a = e; } return a; };
  const lapOf = l => ({ end: l[0], lap: l[1], time: l[2], sectors: [l[3], l[4], l[5]], position: l[6], tyre: TY[l[7]], pit: !!l[8] });
  const events = R.events.map(e => ({ time: e[0], car: e[1] < 0 ? null : e[1], type: e[2], text: e[3], other: e[4] < 0 ? null : e[4], lap: e[5] }));
  // seconds since car b was where car a is now
  const gap = (a, b, i, f, d) => { let k = i; while (k > 0 && D[k][b] > d) k--; const n = Math.min(frames - 1, k + 1), w = D[n][b] - D[k][b]; return Math.max(0, i + f - (k + (w > 0 ? (d - D[k][b]) / w : 0))); };
  const says = R.cars.map((_, c) => events.filter(e => e.car === c && e.type === 'say')), said = (c, t) => { let a = null; for (const e of says[c]) { if (e.time > t) break; a = e; } return a; };
  const outAt = R.cars.map((_, c) => { const e = events.find(e => e.car === c && e.type === 'out'); return e ? e.time : Infinity; });
  const doneAt = R.cars.map((_, c) => R.result.find(r => r.car === c).time ? (R.laps[c].at(-1)?.[0] ?? Infinity) : Infinity);
  const duration = frames - 1;
  function at(t) {
    t = Math.max(0, Math.min(duration, t)); const i = Math.floor(t), j = Math.min(frames - 1, i + 1), f = t - i, s = Math.min(R.slow.length - 1, Math.floor(t / 5)), w = R.world[s];
    const dist = R.cars.map((_, c) => mix(D[i][c], D[j][c], f)), finish = c => doneAt[c] <= t ? doneAt[c] : null;
    const order = [...R.cars.keys()].sort((a, b) => finish(a) && finish(b) ? R.result.findIndex(r => r.car === a) - R.result.findIndex(r => r.car === b) : (outAt[a] <= t) - (outAt[b] <= t) || dist[b] - dist[a]), lead = order[0];
    const cars = order.map((c, p) => {
      const q = R.slow[s][c], m = R.m[i][c], done = R.laps[c].filter(l => l[0] <= t).map(lapOf), ahead = order[p - 1], d = dist[c], say = said(c, t);
      return { ...R.cars[c], position: p + 1, status: outAt[c] <= t ? 'out' : finish(c) ? 'finished' : m === 3 ? 'pit' : 'racing', distance: d, lap: Math.max(1, Math.floor(d / L) + 1), at: ((d % L) + L) % L, speed: Math.round(mix(R.v[i][c], R.v[j][c], f)), pedal: MODE[m] ?? 'coast',
        gapLeader: p ? gap(c, lead, i, f, d) : 0, gapAhead: p ? gap(c, ahead, i, f, d) : 0, lapsBehind: Math.max(0, Math.floor((dist[lead] - d) / L)),
        fuel: q[0], fuelPerLap: q[1], fuelLaps: q[1] ? q[0] / q[1] : null, tyre: { kind: TY[q[21]], laps: q[20], temp: q.slice(2, 6), wear: q.slice(6, 10) }, engineTemp: q[10], engineHealth: q[11], brakeTemp: q.slice(12, 14), pads: q[14], damage: q[15], floor: q[16], penalty: q[17], warnings: q[18], stops: q[19],
        controls: Object.fromEntries(CTL.map((k, n) => [k, q[22 + n]])), setup: last(R.setups[c], t)[1], says: say ? say.text : null, saidAt: say ? say.time : null, laps: done, lastLap: done.at(-1)?.time ?? null, bestLap: done.length ? Math.min(...done.map(l => l.time)) : null };
    });
    for (const k of new Set(cars.map(c => c.class))) { const g = cars.filter(c => c.class === k); g.forEach((c, p) => { c.classPosition = p + 1; c.gapClassLeader = p ? gap(c.id, g[0].id, i, f, c.distance) : 0; c.gapClassAhead = p ? gap(c.id, g[p - 1].id, i, f, c.distance) : 0; }); }
    const hour = R.startHour + t / 3600;
    return { time: t, left: Math.max(0, R.minutes * 60 - t), hour: hour % 24, flag: ['green', 'safety', 'chequered'][w[8]], cars, weather: { air: w[0], track: w[1], rain: [w[2], w[4], w[6]], wet: [w[3], w[5], w[7]], forecast: last(R.forecasts, t)[1] }, events: events.filter(e => e.time <= t) };
  }
  const subs = new Set(); let playing = false, speed = 1, time = 0, prev = 0, shown = -1;
  const tell = () => { shown = time; const s = at(time); for (const f of subs) f(s); };
  const loop = now => { if (playing) { time = Math.min(duration, time + Math.min(.25, (now - prev) / 1000) * speed); if (time >= duration) playing = false; } prev = now; if (time !== shown) tell(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const share = () => { if (parent !== window) parent.postMessage({ pitfeed: { time, playing, speed } }, '*'); };
  addEventListener('message', e => { const p = e.data && e.data.pitfeedSet; if (!p) return; if (p.time != null) time = Math.max(0, Math.min(duration, p.time)); if (p.playing != null) playing = p.playing; if (p.speed != null) speed = p.speed; shown = -1; });
  window.PitFeed = { race: { name: R.name, minutes: R.minutes, length: L, cars: R.cars }, track: R.track, duration, at, onFrame(f) { subs.add(f); f(at(time)); return () => subs.delete(f); },
    get time() { return time; }, get playing() { return playing; }, get speed() { return speed; }, play() { playing = true; share(); }, pause() { playing = false; share(); }, seek(t) { time = Math.max(0, Math.min(duration, t)); shown = -1; share(); }, setSpeed(x) { speed = x; share(); } };
})();
