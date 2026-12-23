// Plays a recorded race. See FEED.md. Load the race first, then this file.
(() => {
  const R = window.PIT_RACE, TY = ['soft', 'medium', 'hard', 'wet'], MODE = ['power', 'coast', 'brake'], CTL = ['lift', 'brake', 'corner', 'exit', 'engine', 'limits', 'attack', 'defend'];
  const N = R.cars.length, frames = R.frames, L = R.length, COLS = 30, unpack = (s, Type) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Type(u.buffer); };
  const pace = unpack(R.pace, Uint16Array), slow = unpack(R.slow, Int16Array), D = (() => { const s = unpack(R.step, Uint16Array), a = new Int32Array(frames * N), sum = R.d0.slice(); for (let i = 0, k = 0; i < frames; i++) for (let c = 0; c < N; c++, k++) a[k] = sum[c] += s[k]; return a; })();
  R.pace = R.slow = R.step = null;
  // how many entries of a list, sorted by time, are at or before t
  const upTo = (list, t, key) => { let a = 0, b = list.length; while (a < b) { const m = a + b >> 1; if (key(list[m]) <= t) a = m + 1; else b = m; } return a; }, first = e => e[0], when = e => e.time, end = l => l.end;
  // the start of a list, kept until it grows
  const growing = (list, key) => { let n = -1, part = []; return t => { const k = upTo(list, t, key); if (k !== n) { n = k; part = list.slice(0, k); } return part; }; };
  const events = R.events.map(e => ({ time: e[0], car: e[1] < 0 ? null : e[1], type: e[2], text: e[3], other: e[4] < 0 ? null : e[4], lap: e[5] })), eventsAt = growing(events, when);
  const laps = R.laps.map(a => a.map(l => ({ end: l[0], lap: l[1], time: l[2], sectors: [l[3], l[4], l[5]], position: l[6], tyre: TY[l[7]], pit: !!l[8] }))), lapsAt = laps.map(a => growing(a, end)), best = laps.map(a => { let b = Infinity; return a.map(l => b = Math.min(b, l.time)); });
  const says = R.cars.map((_, c) => events.filter(e => e.car === c && e.type === 'say')), said = (c, t) => says[c][upTo(says[c], t, when) - 1];
  const place = []; R.result.forEach((r, i) => place[r.car] = i);
  const outAt = R.cars.map((_, c) => { const e = events.find(e => e.car === c && e.type === 'out'); return e ? e.time : Infinity; }), doneAt = R.cars.map((_, c) => R.result[place[c]].time ? (laps[c].at(-1)?.end ?? Infinity) : Infinity);
  const duration = frames - 1, V = k => (pace[k] & 511) / 3.6;
  // metres raced: a smooth curve through the recorded positions and speeds
  const dist = (c, i, f) => {
    const a = i * N + c, p = D[a] / 10; if (!f) return p; const h = D[a + N] / 10 - p; if (h <= 0) return p;
    let u = V(a), v = V(a + N); const most = 3 * h; if (u > most) u = most; if (v > most) v = most;
    return p + f * (u + f * (3 * h - 2 * u - v + f * (u + v - 2 * h)));
  };
  // seconds since car b was where car a is now
  const gap = (b, i, f, d) => { const x = d * 10; let lo = 0, hi = i; if (D[b] > x) return i + f; while (lo < hi) { const m = lo + hi + 1 >> 1; if (D[m * N + b] <= x) lo = m; else hi = m - 1; } const n = Math.min(frames - 1, lo + 1), p = D[lo * N + b], w = D[n * N + b] - p; return Math.max(0, i + f - (lo + (w > 0 ? Math.min(1, (x - p) / w) : 0))); };
  function at(t) {
    t = Math.max(0, Math.min(duration, t)); const i = Math.floor(t), j = Math.min(frames - 1, i + 1), f = t - i, s = Math.min(R.rows - 1, Math.floor(t / R.slowStep)), w = R.world[s];
    const far = R.cars.map((_, c) => dist(c, i, f)), fin = c => doneAt[c] <= t;
    const order = [...R.cars.keys()].sort((a, b) => fin(a) && fin(b) ? place[a] - place[b] : (outAt[a] <= t) - (outAt[b] <= t) || far[b] - far[a]), lead = order[0], ahead = {}, front = {}, nth = {};
    const cars = order.map((c, p) => {
      const o = (s * N + c) * COLS, q = k => slow[o + k], k = i * N + c, m = pace[k] >> 9 & 7, d = far[c], cls = R.cars[c].class, mine = lapsAt[c](t), say = said(c, t), per = q(1) / 100, sets = R.setups[c]; front[cls] ??= c; nth[cls] = (nth[cls] ?? 0) + 1;
      const car = { ...R.cars[c], position: p + 1, status: outAt[c] <= t ? 'out' : fin(c) ? 'finished' : m === 3 ? 'pit' : 'racing', distance: d, lap: Math.max(1, Math.floor(d / L) + 1), at: ((d % L) + L) % L, speed: Math.round((pace[k] & 511) * (1 - f) + (pace[j * N + c] & 511) * f), pedal: MODE[m] ?? 'coast', pulledOut: !!(pace[k] >> 12 & 1),
        gapLeader: p ? gap(lead, i, f, d) : 0, gapAhead: p ? gap(order[p - 1], i, f, d) : 0, lapsBehind: Math.max(0, Math.floor((far[lead] - d) / L)), classPosition: nth[cls], gapClassLeader: front[cls] === c ? 0 : gap(front[cls], i, f, d), gapClassAhead: ahead[cls] == null ? 0 : gap(ahead[cls], i, f, d),
        fuel: q(0) / 10, fuelPerLap: per, fuelLaps: per ? q(0) / 10 / per : null, tyre: { kind: TY[q(21)], laps: q(20), temp: [q(2), q(3), q(4), q(5)], wear: [q(6), q(7), q(8), q(9)] }, engineTemp: q(10), engineHealth: q(11) / 10, brakeTemp: [q(12), q(13)], pads: q(14), damage: q(15), floor: q(16), penalty: q(17), warnings: q(18), stops: q(19),
        controls: Object.fromEntries(CTL.map((n, x) => [n, q(22 + x)])), setup: sets[upTo(sets, t, first) - 1][1], says: say ? say.text : null, saidAt: say ? say.time : null, laps: mine, lastLap: mine.at(-1)?.time ?? null, bestLap: mine.length ? best[c][mine.length - 1] : null };
      ahead[cls] = c; return car;
    });
    return { time: t, left: Math.max(0, R.minutes * 60 - t), hour: (R.startHour + t / 3600) % 24, flag: ['green', 'safety', 'chequered'][w[8]], cars, weather: { air: w[0], track: w[1], rain: [w[2], w[4], w[6]], wet: [w[3], w[5], w[7]], forecast: R.forecasts[upTo(R.forecasts, t, first) - 1][1] }, events: eventsAt(t) };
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
