// Sound, made in code: engines with gears, tyres, wind, rain, knocks and wheel guns. Nothing here runs until the viewer turns it on.
(() => {
const { clamp, mix, smooth } = V, P = V.pose, C = 343;

/* ---------- engines: one short loop each, played faster or slower with the revs ---------- */
// fires: where in two turns of the crank the cylinders fire. rings: what the exhaust makes of it, [Hz, how long, how loud] at 6000 rpm
const even = n => Array.from({ length: n }, (_, i) => i / n), KINDS = {
  v6: { fires: even(6), uneven: .10, rings: [[150, .006, .9], [470, .004, .7], [1250, .002, .35]], hiss: .16, idle: 2200, red: 8400 },
  v8: { fires: even(8), uneven: .06, rings: [[210, .005, .8], [640, .004, .8], [1700, .0016, .4]], hiss: .10, idle: 2300, red: 8800 },
  cross: { fires: [0, .11, .25, .39, .5, .61, .75, .89], uneven: .34, rings: [[95, .010, 1], [260, .006, .8], [820, .002, .3]], hiss: .12, idle: 1500, red: 7300 },
  flat6: { fires: even(6), uneven: .20, rings: [[180, .006, .7], [560, .005, .9], [1500, .002, .5]], hiss: .08, idle: 1700, red: 9100 },
  v10: { fires: even(10), uneven: .08, rings: [[230, .004, .7], [760, .004, .9], [1900, .0014, .5]], hiss: .07, idle: 1700, red: 8500 } };
const PICK = { hypercar: ['v6', 'v8'], gt3: ['cross', 'flat6', 'v10', 'v6'] }, kindOf = PitFeed.race.cars.map((c, i) => PICK[c.class][i % PICK[c.class].length]);
// the speed at which each gear runs out of revs, km/h
const GEARS = { hypercar: [98, 138, 180, 222, 264, 306, 352], gt3: [88, 126, 164, 204, 246, 296] };
const loopOf = (ctx, k) => { const rate = ctx.sampleRate, turns = 48, cycle = Math.round(rate / 50), n = cycle * turns, x = new Float32Array(n), out = new Float32Array(n); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;
  const own = k.fires.map(() => 1 + rnd() * k.uneven); for (let c = 0; c < turns; c++) k.fires.forEach((f, i) => { const at = Math.round((c + f) * cycle + rnd() * 2), len = Math.round(rate * .00055), loud = own[i] * (1 + rnd() * .07); for (let j = 0; j < len * 3; j++) x[(at + j + n) % n] += loud * ((j < len ? Math.sin(Math.PI * j / len) : 0) + rnd() * k.hiss * Math.exp(-j / len)); });
  for (const [hz, long, loud] of k.rings) { const r = Math.exp(-1 / (long * rate)), a = 2 * r * Math.cos(2 * Math.PI * hz / rate), b = -r * r, g = loud * (1 - r) * 2; let y1 = 0, y2 = 0; for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n; i++) { const y = x[i] * g + a * y1 + b * y2; y2 = y1; y1 = y; if (pass === 2) out[i] += y; } }
  let mean = 0, sq = 0; for (const v of out) mean += v / n; for (let i = 0; i < n; i++) { out[i] -= mean; sq += out[i] ** 2 / n; } const g = .9 / Math.sqrt(sq); for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * g) * .55;
  const buf = ctx.createBuffer(1, n, rate); buf.copyToChannel(out, 0); return buf; };
const noiseOf = (ctx, soft) => { const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); let y = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; y = soft ? y * .985 + w * .1 : w * .5; d[i] = y; } const f = 2000; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * Math.sqrt(k) + d[n - f + i] * Math.sqrt(1 - k); } const b = ctx.createBuffer(1, n - f, ctx.sampleRate); b.copyToChannel(d.subarray(0, n - f), 0); return b; };

V.makeSound = (ctx, voicesMax) => {
  const master = ctx.createGain(), press = ctx.createDynamicsCompressor(); master.gain.value = 0; press.threshold.value = -16; press.ratio.value = 5; press.attack.value = .004; press.release.value = .18; master.connect(press).connect(ctx.destination);
  const loops = {}, loop = k => loops[k] ??= loopOf(ctx, KINDS[k]), white = noiseOf(ctx, false), brown = noiseOf(ctx, true);
  const to = (param, v, tau) => param.setTargetAtTime(v, ctx.currentTime, tau);
  const bed = (buf, type, hz, q) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(master); s.start(); return { s, f, g: g.gain, p: p.pan }; };
  const rain = bed(white, 'highpass', 1900, .4), wind = bed(brown, 'lowpass', 420, .3), skid = bed(white, 'bandpass', 1050, 5), rough = bed(brown, 'bandpass', 170, .8);
  const once = (buf, type, hz, end, long, loud, pan, delay = 0) => { const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(end, t + long); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .004); g.gain.exponentialRampToValueAtTime(.0004, t + long); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(master); s.start(t, Math.random()); s.stop(t + long + .02); };
  const gun = (pan, loud, delay) => { const t = ctx.currentTime + delay, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(310, t + .09); o.frequency.setValueAtTime(310, t + .42); o.frequency.linearRampToValueAtTime(150, t + .55); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = .7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .03); g.gain.setValueAtTime(loud, t + .42); g.gain.linearRampToValueAtTime(0, t + .57); p.pan.value = pan; o.connect(f).connect(g).connect(p).connect(master); o.start(t); o.stop(t + .6); };

  /* one voice is one car near the camera */
  const voices = new Map(), car = P.map(() => ({ gear: 0, load: 0, rev: .3, cut: 0, stop: null }));
  const open = id => { const s = ctx.createBufferSource(), low = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = loop(kindOf[id]); s.loop = true; low.type = 'lowpass'; low.Q.value = .5; low.frequency.value = 900; body.type = 'peaking'; body.frequency.value = 160; body.gain.value = 5; body.Q.value = .8; g.gain.value = 0; s.connect(body).connect(low).connect(g).connect(p).connect(master); s.start(0, (id * .137) % .9); return { s, low, g: g.gain, p: p.pan, fresh: true }; };
  const shut = v => { to(v.g, 0, .05); v.s.stop(ctx.currentTime + .4); };
  // which gear the car is in and how hard the engine turns
  const drive = (p, q, dt, jump) => { const c = p.c, tops = GEARS[c.class], k = KINDS[kindOf[p.id]], kmh = p.v * 3.6, at = g => kmh / tops[g], power = c.pedal === 'power', was = q.gear;
    if (jump) { q.gear = 0; while (q.gear < tops.length - 1 && at(q.gear) > .93) q.gear++; } else if (at(q.gear) > (power ? .985 : 1.02) && q.gear < tops.length - 1) q.gear++; else if (q.gear > 0 && at(q.gear - 1) < (power ? .74 : .9)) q.gear--;
    const idle = k.idle / k.red, rev = Math.max(idle, at(q.gear)), want = power ? 1 : c.pedal === 'coast' ? .3 : .12; if (!jump && q.gear !== was) { q.cut = q.gear > was ? .07 : .05; q.pop = q.gear < was; } q.cut = Math.max(0, q.cut - dt);
    q.load = jump ? want : mix(q.load, want, 1 - Math.exp(-dt / .07)); q.rev = jump ? rev : mix(q.rev, rev, 1 - Math.exp(-dt / .035)); return q.rev * k.red / 6000; };
  const old = new THREE.Vector3(), vel = new THREE.Vector3(), v3 = new THREE.Vector3(), right = new THREE.Vector3(); let lastS = -1, ref = 20, seen = null, wake = 0;
  // o: { playing, playback, far, rain, id, kind, cut }
  const frame = (s, cam, o, dt) => { const jump = o.cut || s.time < lastS || s.time - lastS > 3; lastS = s.time; const slow = 1 - smooth(2, 4.5, o.playback), on = o.playing ? 1 : 0; to(master.gain, on * .8, on ? .12 : .06); if (!on) return;
    if (jump || dt <= 0) vel.set(0, 0, 0); else { v3.copy(cam.position).sub(old).divideScalar(dt); if (v3.length() > 160) v3.set(0, 0, 0); vel.lerp(v3, 1 - Math.exp(-dt / .12)); } old.copy(cam.position); right.setFromMatrixColumn(cam.matrixWorld, 0);
    const me = P[o.id], away = Math.hypot(cam.position.x - me.x, cam.position.y - me.h, cam.position.z + me.y); ref = o.kind === 'static' ? 24 : 12 + clamp(away, 0, 250) * .32;
    const near = []; for (const p of P) { if (!p.c || !p.show || p.c.status === 'out' || p.c.status === 'finished' && p.v < 1) continue; const d = Math.hypot(p.x - cam.position.x, p.h - cam.position.y, -p.y - cam.position.z); if (d < (o.far ? 0 : 520)) near.push([d - (voices.has(p.id) ? 12 : 0) - (p.id === o.id ? 30 : 0), p, d]); }
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, voicesMax); const keep = new Set(near.map(n => n[1].id)); for (const [id, v] of voices) if (!keep.has(id)) { shut(v); voices.delete(id); }
    for (const [, p, d] of near) { const q = car[p.id], had = voices.has(p.id); let v = voices.get(p.id); if (!v) voices.set(p.id, v = open(p.id)); const rate = drive(p, q, dt, jump || !had); v3.set((p.x - cam.position.x) / d, (p.h - cam.position.y) / d, (-p.y - cam.position.z) / d);
      const go = p.v * o.playback, closing = -((p.tx * go - vel.x) * v3.x + (-p.ty * go - vel.z) * v3.z - vel.y * v3.y), shift = C / (C - clamp(closing, -90, 90)), behind = p.tx * v3.x - p.ty * v3.z, pan = clamp(v3.dot(right) * .85, -.85, .85);
      const loud = slow * (.34 + .66 * q.load) * (.55 + .45 * q.rev) * (.82 + .18 * behind) * (q.cut ? .3 : 1) / (1 + (d / ref) ** 1.5), tone = (900 + 9500 * q.load * (.35 + .65 * q.rev)) / (1 + d / 240); const tau = v.fresh || jump ? .015 : .03; v.fresh = false;
      to(v.s.playbackRate, rate * shift, tau); to(v.g, loud * .5, q.cut ? .008 : tau); to(v.low.frequency, tone, tau); to(v.p, pan, .04);
      if (q.pop) { q.pop = false; if (p.c.class === 'gt3' && d < 160) for (let i = 0; i < 3; i++) if (Math.random() < .55) once(white, 'bandpass', 900, 260, .06, loud * .9, pan, .03 + i * .07 * Math.random() * 2); }
      // a stop with new tyres: four wheel guns, off and on
      if (p.pit && p.v < .5) { if (q.stop == null) { q.stop = s.time; const e = s.events.findLast(e => e.type === 'pit' && e.car === p.id); if (!jump && d < 90 && o.playback <= 2 && e && s.time - e.time < 60 && /tyres/.test(e.text)) for (let i = 0; i < 8; i++) gun(pan, .09 * slow / (1 + d / 40), 1.1 + i * 1.05 + (i % 2) * .25); } } else q.stop = null; }
    const close = o.far ? 0 : slow / (1 + (away / (ref * 1.6)) ** 1.5), pan = clamp(v3.set(me.x - cam.position.x, me.h - cam.position.y, -me.y - cam.position.z).normalize().dot(right) * .8, -.8, .8), slip = me.spin && me.smoke ? me.smoke : me.brake && me.v > 25 ? .10 * (1 - o.rain / 6) : 0, onboard = o.kind === 'follow' || o.kind === 'chase' ? 1 : .25;
    to(skid.g, close * clamp(slip, 0, 1) * .8, .05); to(skid.f.frequency, 850 + me.v * 6, .1); to(skid.p, pan, .05); to(rough.g, close * me.wide * clamp(me.v / 40, 0, 1) * 1.1, .04); to(rough.p, pan, .05); to(wind.g, slow * onboard * clamp(me.v / 85, 0, 1) ** 2 * .16, .15); to(wind.f.frequency, 260 + me.v * 6, .2); to(rain.g, o.far ? 0 : clamp(o.rain / 6, 0, 1) ** .6 * .085, .4);
    // knocks: only what happens while watching
    if (seen === null || jump || s.events.length < seen) seen = s.events.length; for (; seen < s.events.length; seen++) { const e = s.events[seen]; if (e.type !== 'contact' && e.type !== 'crash' || e.car == null || o.playback > 2) continue; const p = P[e.car], d = Math.hypot(p.x - cam.position.x, p.h - cam.position.y, -p.y - cam.position.z), hard = e.type === 'crash' ? 1 : .5, g = hard / (1 + (d / ref) ** 1.4); if (g < .02) continue; once(brown, 'lowpass', 900, 70, .16 + .3 * hard, g * 2.2, 0); once(white, 'bandpass', 2600, 700, .10 + .35 * hard, g * .35, 0, .01); } };
  return { frame, master, voices, car };
};

/* ---------- on and off ---------- */
let ctx = null, snd = null, want = false, quiet = 0; try { want = localStorage.getItem('pitwall-sound') === '1'; } catch { }
const start = () => { if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A({ latencyHint: 'balanced' }); snd = V.makeSound(ctx, innerWidth < 761 ? 4 : 6); } ctx.resume(); };
const show = () => { const b = document.querySelector('#sound'); b.setAttribute('aria-pressed', want); b.title = (want ? 'Turn sound off' : 'Turn sound on') + '. Plays at 1x and 2x. Key M'; };
V.toggleSound = () => { want = !want; try { localStorage.setItem('pitwall-sound', want ? '1' : '0'); } catch { } if (want) start(); show(); };
document.querySelector('#sound').onclick = V.toggleSound; show();
// a browser lets a page make sound only after a touch or a key, so a choice from last time waits for one
const first = e => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); if (want && !e.target.closest?.('#sound') && e.key !== 'm') start(); }; addEventListener('pointerdown', first, true); addEventListener('keydown', first, true);
V.hear = (s, cam, o, dt) => { if (snd && want && !document.hidden) { quiet = 0; if (ctx.state === 'suspended') ctx.resume(); snd.frame(s, cam, o, dt); } };
// paused, hidden or switched off: fade out, then let the sound hardware sleep
setInterval(() => { if (!ctx || ctx.state !== 'running' || want && PitFeed.playing && !document.hidden) return; snd.master.gain.setTargetAtTime(0, ctx.currentTime, .05); if (++quiet > 2) { ctx.suspend(); quiet = 0; } }, 150);
})();
