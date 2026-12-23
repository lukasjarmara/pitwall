// The simulator as it was before sim/core: plain JavaScript. test/core.test.mjs checks that the core gives the same races.
import { clamp, rng, hash } from '../../sim/util.js';
import { makeWeather, ZONES } from './weather.js';
import { C, SETUP, CONTROLS, TYRES, CLASSES, cleanControls, cleanSetup, cleanPit, num, derive, newTyres, tyreGrip } from './car.js';

const DT = 0.1, SLOW = 5, TOW = 0.20;          // tyres, engine and brakes update every SLOW steps
const { g, rho, length: LEN } = C;

// Track tables shared by all cars.
export function loadTrack(t) {
  if (t.ready) return t;
  const { n, ds } = t, seg = new Int16Array(n), after = new Uint8Array(n);
  t.corners.forEach((c, i) => {
    const prev = t.corners[(i + t.corners.length - 1) % t.corners.length];
    for (let j = (prev.end + 1) % n; ; j = (j + 1) % n) { seg[j] = i; if (j === c.end) break; }
    let a = c.apex, best = 0; c.turn = 0;
    for (let j = c.start; j <= c.end; j++) { const k = Math.abs(t.k[j]); c.turn += t.k[j] * ds; if (k > best) { best = k; a = j; } }
    c.tight = a; c.radius = Math.round(1 / best); c.from = (prev.end + 1) % n; c.index = i;
    c.squeeze = 0; for (let j = c.start; j <= c.end; j++) c.squeeze = Math.max(c.squeeze, t.kz[j]);
    const run = (c.start - c.from + n) % n; c.approach = run > n / 2 ? 0 : Math.round(run * ds);      // some corners start before the last one ends
    for (let j = a; j <= c.end; j++) after[j] = 1;
  });
  t.seg = seg; t.after = after; t.cos = t.grade.map(x => 1 / Math.hypot(1, x)); t.ready = true;
  t.open = new Uint8Array(n); for (const c of t.corners) { c.entry = 200; c.speed = 120; c.passing = 0; }
  // Speeds of a normal lap decide where passing is realistic: hard braking after a long run flat out.
  const solo = new Race({ track: t, cars: [{ name: 'ref', script: { drive: () => CONTROLS }, fuel: 40 }], laps: 3, seed: 1, rain: 0, air: 20, quiet: true, trace: 1 });
  solo.run(); t.ref = solo.cars[0].trace;
  for (const c of t.corners) {
    let top = 0, low = 999; for (let j = c.from; j !== (c.end + 1) % n; j = (j + 1) % n) { top = Math.max(top, t.ref[j]); }
    for (let j = c.start; j <= c.end; j++) low = Math.min(low, t.ref[j]);
    c.entry = Math.round(top * 3.6); c.speed = Math.round(low * 3.6);
    c.passing = Math.round(100 * clamp((c.entry - c.speed - 35) / 125) * clamp(c.approach / 380)); // 0-100
  }
  // A straight is where the car is flat out and hardly turning.
  t.open = new Uint8Array(n);
  for (let j = 0; j < n; j++) t.open[j] = t.ref[j] > 38 && Math.abs(t.k[j]) * t.ref[j] ** 2 / g < 0.75 ? 1 : 0;
  return t;
}

export class Race {
  constructor(o) {
    this.o = o; this.track = o.track.ready ? o.track : (o.track.seg ? o.track : loadTrack(o.track));
    this.seed = o.seed ?? 1; this.duration = o.minutes ? o.minutes * 60 : Infinity; this.laps = o.laps ?? Infinity;
    this.weather = o.weather ?? makeWeather({ seed: this.seed, hours: o.minutes ? o.minutes / 60 : 2, start: o.start, rain: o.rain, air: o.air });
    this.t = 0; this.step = 0; this.log = []; this.passes = []; this.wet = new Float64Array(ZONES); this.sc = null; this.flag = false; this.finished = false;
    if (o.wet != null) this.wet.fill(o.wet); else for (let z = 0; z < ZONES; z++) this.wet[z] = clamp(this.weather.rainAt(0, z) / 3);
    const s = rng(hash(this.seed, 'caution')); this.cautions = [];      // debris, the same for every seating order
    if (!o.quiet) for (let t = 0; ;) { t += -Math.log(1 - s()) * 3600 * (o.cautionEvery ?? 2.2); if (t > Math.min(this.duration, 86400) - 240) break; if (t > 240) this.cautions.push(t); }
    const L = this.track.n * this.track.ds; this.L = L;
    this.cars = o.cars.map((e, i) => {
      const c = {
        i, id: e.id ?? i, name: e.name, cls: CLASSES[e.class] ? e.class : 'gt3', k: CLASSES[e.class] ?? CLASSES.gt3, script: e.script, say: '', rnd: rng(hash(this.seed, 'car', e.seat ?? i, e.name)),
        d: -20 - i * 13, v: 42, seg: -1, ctl: { ...CONTROLS }, out: { exit: 80, engine: 80 }, plan: new Float32Array(this.track.n), aim: new Float32Array(1),
        Teng: 86, engine: 1, Tbrk: [280, 280], pads: 1, damage: 0, floor: 0, slow: 0, slowFor: 0, hold: null, side: null, tow: 0, dirty: 0, tried: -1,
        warnings: 0, penalty: 0, stops: 0, passes: 0, passed: 0, lap: 0, lapStart: 0, last: null, best: null, laps: [], pitWish: null, pit: null, out_: false, done: null,
        mode: 0, heat: new Float64Array(4), pw: 0, bw: 0, use: 0.8, travelled: 0, status: 'racing', grid: i + 1, fuelUsed: 0, mistakes: 0, memory: {}, gate: { open: false },
      };
      const start = p => { c.setup = cleanSetup(e.setup ?? p.setup ?? {}); c.fuel = clamp(num(e.fuel ?? p.fuel, C.tank), 5, C.tank); c.tyres = newTyres(e.tyre ?? p.tyre); };
      try { start(e.script.prepare?.(this.brief(c, e)) ?? {}); } catch (x) { this.fault(c, x); start({}); } c.gate.open = false;
      c.der = derive(c.setup, c.k);
      if (o.trace) c.trace = new Float32Array(this.track.n);
      return c;
    });
    this.order = [...this.cars];
  }
  // What a script knows before the race.
  brief(c, e) {
    const o = this.o; c.gate.open = true;
    return { track: publicTrack(this.track), class: c.cls, classes: Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, { typicalLap: v.lap }])), race: { minutes: o.minutes ?? null, laps: o.laps ?? null, startHour: this.weather.start, cars: o.cars.length, grid: c.i + 1 }, limits: { tank: C.tank }, setup: pitTimes(), forecast: this.weather.forecast(0), air: this.weather.airAt(0), trackTemp: this.weather.trackAt(0), wet: [...this.wet], practice: e.practice ?? practiceFor(this.track, this.weather, 100, c.cls, c.gate), memory: c.memory };
  }
  fault(c, x) { c.errors = (c.errors ?? 0) + 1; try { c.error = String(x); } catch { c.error = 'unknown error'; } }
  note(c, type, text, extra) { if (!this.o.quiet) this.log.push({ t: +this.t.toFixed(1), car: c ? c.i : -1, type, text, lap: c ? c.lap : null, ...extra }); }
  zone(j) { return Math.min(ZONES - 1, Math.floor(j / this.track.n * ZONES)); }

  // Grip now: overall, plus how evenly the two axles share it.
  grip(c, wet) {
    const t = c.tyres, s = c.setup, turn = this.track.corners[c.seg < 0 ? 0 : c.seg].turn;
    const a = turn < 0 ? 0.68 : 0.32;                              // a right-hander leans on the left tyres
    const F = a * tyreGrip(t, 0, s, wet) + (1 - a) * tyreGrip(t, 1, s, wet), R = a * tyreGrip(t, 2, s, wet) + (1 - a) * tyreGrip(t, 3, s, wet);
    const u = c.der.under + (c.fuel / C.tank - 0.5) * -0.12;
    const f = F * (1 - 0.10 * u), r = R * (1 + 0.10 * u), lo = Math.min(f, r), hi = Math.max(f, r);
    c.balanceNow = f - r;                                          // negative: understeer
    const evo = 0.985 + 0.015 * clamp(this.t / 14400), stiffWet = 1 - 0.035 * wet * c.setup.stiffness / 100;
    return c.k.mu * c.der.mech * (0.72 * lo + 0.28 * hi) * evo * stiffWet * (1 - 0.12 * c.damage);
  }
  mass(c) { return c.k.mass + c.fuel * C.fuelKg; }

  // Speed the car intends to carry at every point up to the end of the next corner.
  plan(c) {
    const T = this.track, { n, ds, k, bank, grade, kz } = T, corner = T.corners[c.seg], next = T.corners[(c.seg + 1) % T.corners.length];
    const m = this.mass(c), from = corner.from, len = ((next.end - from + n) % n) + 1, P = c.plan;
    const cla = c.der.cla * (1 - 0.35 * c.damage - 0.5 * c.floor) * (1 - 0.15 * c.dirty), dn = 0.5 * rho * cla / m;
    const q = c.ctl.corner / 100, attack = c.side || c.hold ? 0.985 : 1;
    const lat = (0.925 + 0.085 * q) * (1 + 0.010 * c.ctl.limits / 100) * attack * (1 - 0.012 * (c.pressured ? c.ctl.defend / 100 : 0));
    const bias = clamp(1 - 0.35 * Math.abs((c.setup.brakeBias - 52 - (c.fuel / C.tank - 0.5) * 14 + (c.setup.wing - 50) * 0.16) / 100), 0.7, 1);
    const fade = 1 - 0.32 * clamp((Math.max(...c.Tbrk) - 640) / 260), pads = c.pads < 0.15 ? 0.8 : 1;
    const stop = (0.66 + 0.34 * c.ctl.brake / 100) * bias * fade * pads;
    let G = [0, 0, 0].map((_, z) => this.grip(c, this.wet[z]));
    let ahead = 200;
    for (let a = len - 1; a >= 0; a--) {
      const j = (from + a) % n, mu = G[this.zone(j)], K = Math.abs(k[j]) + 1e-6, camber = Math.sign(k[j]) * -bank[j] * 0.01745;
      const base = mu * (g * (1 + camber * 0.9 / mu)) , up = mu * dn + mu * kz[j];
      const den = K / (lat * lat) - up * 1;
      const vmax = den > 1e-5 ? Math.min(110, Math.sqrt(base / den)) : 110;
      // braking backwards from the next point, sharing the tyre with cornering
      const v2 = ahead * ahead, cap = mu * (g + dn * v2), use = Math.min(0.985, K * v2 / Math.max(cap * lat * lat, 1));
      const dec = cap * stop * Math.sqrt(1 - use * use) + 0.5 * rho * c.der.cda * v2 / m + g * grade[j];
      const reach = Math.sqrt(v2 + 2 * Math.max(1.5, dec) * ds);
      ahead = P[j] = Math.min(vmax, reach);
    }
    c.mu = G[1]; c.claNow = cla; c.latNow = lat;
  }

  view(c) {
    const T = this.track, corner = T.corners[c.seg], pos = this.order, me = pos.indexOf(c), gap = (a, b) => +((a.d - b.d) / Math.max(20, this.L / (a.last ?? 140))).toFixed(1);
    const other = (o, sign) => o && { position: pos.indexOf(o) + 1, classPosition: this.classPlace(o), class: o.cls, name: o.name, gap: Math.abs(gap(o, c)), lap: o.lap, lastLap: o.last, tyre: o.tyres.kind, tyreLaps: o.tyres.laps, stops: o.stops, inPit: !!o.pit, damaged: o.damage > 0.15 };
    const w = this.weather, h = this.t / 3600;
    return {
      time: this.t, minutesLeft: this.duration === Infinity ? null : Math.max(0, (this.duration - this.t) / 60), lapsLeft: this.laps === Infinity ? null : this.laps - c.lap,
      lap: c.lap, position: me + 1, class: c.cls, classPosition: this.classPlace(c), corner: c.seg, cornerName: corner.name, lastLap: c.last, bestLap: c.best, speed: c.v * 3.6,
      fuel: c.fuel, fuelPerLap: c.lap > 1 ? c.fuelUsed / (c.d / this.L) : null,
      tyres: { kind: c.tyres.kind, laps: c.tyres.laps, temp: c.tyres.T.map(Math.round), wear: c.tyres.wear.map(x => Math.round(x * 100)) },
      engineTemp: Math.round(c.Teng), engineHealth: Math.round(c.engine * 100), brakeTemp: c.Tbrk.map(Math.round), pads: Math.round(c.pads * 100), damage: Math.round(c.damage * 100), floor: Math.round(c.floor * 100),
      balance: +(c.balanceNow * 100 || 0).toFixed(1), warnings: c.warnings, penalty: c.penalty, stops: c.stops, setup: { ...c.setup }, controls: { ...c.ctl },
      wet: [...this.wet].map(x => +x.toFixed(2)), rain: [0, 1, 2].map(z => +w.rainAt(h, z).toFixed(1)), air: w.airAt(h), trackTemp: w.trackAt(h), dark: w.dark(h), forecast: (this.fc ??= w.forecast(h)).map(f => ({ ...f })),
      safetyCar: !!this.sc, ahead: other(pos[me - 1]), behind: other(pos[me + 1]), classAhead: other(pos.slice(0, me).reverse().find(o => o.cls === c.cls)), classBehind: other(pos.slice(me + 1).find(o => o.cls === c.cls)), rivals: pos.filter(o => o !== c).map(o => other(o)), pitPlanned: !!c.pitWish, memory: c.memory,
    };
  }
  ask(c) {
    try {                                                          // reading the answer can fail as well as making it
      const r = c.script.drive?.(this.view(c)); if (!r || typeof r !== 'object') return;
      const ctl = cleanControls(r, c.ctl), bias = cleanSetup({ brakeBias: r.brakeBias }, c.setup).brakeBias, pit = 'pit' in r ? cleanPit(r.pit) : c.pitWish, say = r.say ? String(r.say).slice(0, 140) : c.say;
      c.ctl = ctl; c.setup.brakeBias = bias; c.pitWish = pit;
      if (say !== c.say) { c.say = say; this.note(c, 'say', say); }
    } catch (x) { this.fault(c, x); }
  }

  // Chance events, judged once as the car leaves a corner.
  judge(c, corner) {
    const r = c.rnd, z = this.wet[this.zone(corner.tight)], fast = clamp(corner.speed / 230), q = c.ctl, over = x => Math.max(0, x - 75) / 25;
    if (this.sc || c.pit || c.done) return;                         // nothing counts after the finish
    const cold = Math.max(0, TYRES[c.tyres.kind].best - 28 - Math.min(...c.tyres.T)) / 40, bald = Math.max(0, Math.max(...c.tyres.wear) - 0.80) / 0.20;
    const slick = c.tyres.kind === 'wet' ? z * 0.35 : z * 2.2, close = c.fight ? 0.5 : 0, night = this.weather.dark(this.t / 3600) ? 0.25 : 0;
    const push = over(q.corner) ** 2.6 * 5 + over(q.brake) ** 2.8 * 2 * clamp((corner.entry - corner.speed) / 120) + over(q.exit) ** 2.8 * 2.4 * (1 - fast) + 0.15 * q.limits / 100;
    const p = 0.00006 + 0.0034 * push * (1 + 1.6 * cold + 1.6 * bald + slick + close + night + 2 * Math.abs(c.balanceNow || 0) * 3) + 0.0010 * (cold + bald + slick * slick * 0.5) * (0.3 + q.corner / 140) ** 2;
    c.fight = false;
    if (r() < p) {
      const bad = r(); c.mistakes++;
      if (bad < 0.72) { c.slow = 0.80; c.slowFor = 1.2 + r() * 1.5; c.tyres.wear.forEach((_, i) => c.tyres.wear[i] += 0.006); this.note(c, 'slip', `Runs wide at ${corner.name}`); }
      else if (bad < 0.965 || corner.speed < 90) { c.slow = 0.3; c.slowFor = 5 + r() * 7; c.damage = clamp(c.damage + r() * 0.10); this.note(c, 'spin', `Spins at ${corner.name}`); }
      else {
        const hit = 0.25 + r() * 0.9 * (0.5 + fast); c.damage = clamp(c.damage + hit); c.slow = 0.15; c.slowFor = 12;
        this.note(c, 'crash', `Crashes at ${corner.name}`); if (hit > 0.5) this.caution(c.damage >= 1 ? 'crash' : 'debris');
      }
    }
    const l = q.limits / 100, pw = 0.10 * l ** 3 * (1 + (c.pressured ? 0.4 : 0) + z * 0.5);
    if (r() < pw) { c.warnings++; if (c.warnings % 4 === 0) { c.penalty += 10; this.note(c, 'penalty', '10 s penalty for track limits'); } }
    // The dip at Eau Rouge squeezes the car. Too low or too soft and the floor hits the road.
    if (corner.squeeze > 0.0012) {
      const load = (this.mass(c) * corner.squeeze + 0.5 * rho * c.der.cla * 0.55) * c.v ** 2, room = c.der.clearance - load / c.der.spring;
      if (room < 0) { c.floor = clamp(c.floor - room * 0.4, 0, 0.6); c.bottomed = (c.bottomed ?? 0) + 1; if (r() < -room * 12) { c.slow = 0.85; c.slowFor = 1.2; } }
    }
  }
  caution(why) { if (this.sc || this.flag) return; this.sc = { until: this.t + 260 + rng(hash(this.seed, 'sc', Math.round(this.t / 600)))() * 200 }; for (const c of this.cars) { c.side = c.hold = null; c.dive = 0; } this.note(null, 'caution', why === 'crash' ? 'Safety car: stopped car' : 'Safety car: debris on track'); }

  pitStop(c) {
    const w = c.pitWish || {}, T = this.track; let time = 3, what = [];
    if (c.penalty) { time += c.penalty; what.push(`${c.penalty} s penalty`); c.penalty = 0; }
    if (w.fuel) { const add = clamp(Number(w.fuel) || 0, 0, C.tank - c.fuel); c.fuel += add; time += add / C.fuelRate; if (add > 0.5) what.push(`${Math.round(add)} L`); }
    if (w.tyre) { c.tyres = newTyres(w.tyre, this.air); time += C.tyreTime; what.push(`${w.tyre} tyres`); }
    if (w.pads) { c.pads = 1; time += C.padTime; what.push('brake pads'); }
    if (w.repair && (c.damage > 0.01 || c.floor > 0.01)) { time += c.damage * 150 + c.floor * 90 + 4; c.damage *= 0.12; c.floor = 0; what.push('repairs'); }
    if (w.setup) for (const k in w.setup) {
      if (!SETUP[k] || SETUP[k].pit == null) continue;
      if (k.startsWith('pressure') && !w.tyre) continue;
      const v = cleanSetup({ [k]: w.setup[k] }, c.setup)[k]; if (Math.abs(v - c.setup[k]) < 0.5) continue;
      what.push(`${LABEL[k]} ${Math.round(c.setup[k])} to ${Math.round(v)}`); c.setup[k] = v; time += SETUP[k].pit;
    }
    c.der = derive(c.setup, c.k); c.stops++; c.pitWish = null; c.Teng = Math.max(80, c.Teng - 6); c.Tbrk = c.Tbrk.map(x => Math.max(180, x - 150));
    this.note(c, 'pit', `Stops ${time.toFixed(0)} s: ${what.join(', ') || 'nothing changed'}`, { stop: time });
    return time;
  }

  tick() {
    const T = this.track, { n, ds, k, grade } = T, L = this.L, t = this.t, slowTick = this.step % SLOW === 0;
    if (slowTick) this.slowTick();
    // who is directly ahead on the road
    const road = this.road ??= []; road.length = 0; for (const c of this.cars) if (!c.out_ && !c.pit) road.push(c);
    for (const c of road) c.s = ((c.d % L) + L) % L;
    road.sort((a, b) => b.s - a.s);
    for (let i = 0; i < road.length; i++) {
      const c = road[i], a = road.length > 1 ? road[(i + road.length - 1) % road.length] : null;
      c.ahead = a; c.gap = a ? ((a.s - c.s + L) % L) || (a === c ? L : 0) : 9999; if (a) { a.behindGap = c.gap; a.behindCar = c; }
    }
    for (const c of this.cars) {
      if (c.out_) continue;
      if (c.pit) { this.pitTick(c); continue; }
      const j = Math.floor(c.s / ds) % n, seg = T.seg[j], corner = T.corners[seg];
      if (seg !== c.seg) {
        if (c.seg >= 0) this.judge(c, T.corners[c.seg]);
        c.seg = seg; c.braked = false; c.latched = false; if (!c.done && (c.damage >= 1 || c.fuel <= 0)) { this.retire(c, c.fuel <= 0 ? 'out of fuel' : 'accident damage'); continue; }
        if (!c.done) this.ask(c); c.pressured = c.behindGap < 28 && c.behindCar && c.behindCar.d - c.d > -200;
        this.plan(c);
      }
      if (!c.latched && T.after[j]) { c.latched = true; c.out.exit = c.ctl.exit; c.out.engine = c.ctl.engine; }
      let v = c.v; const m = this.mass(c), open = T.open[j];
      let look = c.s + v * DT; const pj = Math.floor(look / ds), pf = look / ds - pj;
      let target = c.plan[pj % n] * (1 - pf) + c.plan[(pj + 1) % n] * pf;
      // racing other cars
      const a = c.ahead, gap = c.gap; c.tow = 0; c.dirty = 0;
      if (a && gap < 110) {
        c.tow = gap > LEN * 0.8 ? (1 - gap / 110) * clamp(a.v / 50) : 0; c.dirty = open ? 0 : clamp(1 - gap / 45);
        this.duel(c, a, gap, open, corner);
      }
      if (c.side) { const b = c.side; if (b.out_ || b.pit || Math.abs(this.diff(c, b)) > 60) { c.side = null; } else if (this.diff(c, b) > LEN + 0.6) this.passed(c, b, corner); }
      if (c.hold) { const b = c.hold; const x = this.diff(b, c); if (b.out_ || b.pit || x > LEN + 4 || x < -40 || t > c.holdUntil) c.hold = null; else target = Math.min(target, b.v * (x > 0 ? 0.985 : 0.93)); }
      if (c.dive > t) target *= 1.025;
      if (c.slowFor > 0) { c.slowFor -= DT; target = Math.min(target, Math.max(9, v * (1 - 0.25 * DT * (1 / c.slow))) , Math.max(9, c.plan[pj % n] * c.slow)); }
      if (this.sc) { const free = c !== this.scLead(); target = Math.min(target, free ? (gap < 13 ? a.v * 0.97 : gap < 40 ? 36 : 52) : 30); }
      if (c.done) target = Math.min(target, 45);
      // drive
      const drag = (0.5 * rho * c.der.cda * (1 + 0.25 * c.damage) * (1 - TOW * c.tow) * v * v + 0.014 * m * g) / m + g * grade[j];
      const cap = c.mu * (g + 0.5 * rho * c.claNow * v * v / m), ay = Math.abs(k[j]) * v * v, use = Math.min(0.99, ay / (cap * 1.02));
      let ax, mode, pw = 0;
      if (v > target + 0.02) { ax = Math.max((target - v) / DT, -cap * Math.sqrt(1 - use * use) * 1.02 - drag); mode = ax < -drag - 0.6 ? 2 : 1; }
      else {
        const li = c.ctl.lift; let coast = false;
        if (li > 0 && !this.sc) { const stop = corner.tight, left = ((stop - j + n) % n) * ds; if (left < 900) { const lj = (j + Math.round(Math.min(li, left) / ds)) % n; coast = c.plan[lj] < v - 0.5; } }
        if (coast) { ax = -drag - 0.45; mode = 1; }
        else {
          const E = c.out.exit / 100, hot = 1 - 0.30 * clamp((c.Teng - 104) / 16), gear = v < 62 ? 1 - (1 - c.der.lowGear) * clamp((62 - v) / 34) : 1;
          const P = c.k.power * (0.80 + 0.20 * c.out.engine / 100) * hot * (0.92 + 0.08 * c.engine) * gear * (1 - 0.0011 * Math.max(0, this.air - 15));
          const grip = cap * 0.60 * (0.74 + 0.28 * E) * Math.sqrt(1 - use * use), F = Math.min(P / Math.max(v, 8) / m, grip);
          c.spin = P / Math.max(v, 8) / m > grip ? E : 0;
          ax = F - drag; if (v > c.der.vmax && ax > 0) ax = 0;
          if (v + ax * DT > target) ax = (target - v) / DT;
          mode = 0; pw = Math.max(0, (ax + drag) * m * v);
        }
      }
      c.v = Math.max(4, v + ax * DT); let move = (v + c.v) / 2 * DT;
      if (this.sc && a && a !== c && !(a.slowFor > 0) && gap < move + LEN + 2) { c.v = Math.max(4, Math.min(c.v, a.v * (gap < LEN + 1 ? 0.9 : 1))); move = Math.min(move, gap < LEN ? gap * 0.5 : gap - LEN + 0.4); }      // nobody passes behind the safety car
      c.d += move; c.mode = mode; c.ay = ay;
      // energy bookkeeping for the slow update
      c.pw += pw; if (mode === 2) c.bw += -(ax + drag) * m * v;
      const load = Math.min(1.15, Math.hypot(ay, mode === 2 ? ax + drag : mode === 0 ? pw / m / Math.max(v, 8) * 0.75 : 0) / Math.max(cap, 1));
      const rub = (0.10 * load ** 2 + 0.90 * load ** 6) * v * (g + 0.5 * rho * c.claNow * v * v / m), sgn = Math.sign(k[j]) * Math.min(1, ay / 6);
      const slip = c.spin && mode === 0 ? 1 + 1.1 * Math.max(0, c.spin - 0.6) : 1, lock = mode === 2 ? 1 + 0.9 * Math.max(0, c.ctl.brake / 100 - 0.75) : 1;
      const fr = mode === 2 ? 0.60 + (c.setup.brakeBias - 52) / 250 : mode === 0 && ay < 8 ? 0.30 : 0.5 - clamp(c.balanceNow * 1.2, -0.12, 0.12);
      const lft = 0.5 - 0.23 * sgn, H = c.heat;                    // k > 0 turns left and loads the right side
      H[0] += rub * fr * lft * lock; H[1] += rub * fr * (1 - lft) * lock; H[2] += rub * (1 - fr) * lft * slip; H[3] += rub * (1 - fr) * (1 - lft) * slip;
      if (c.trace) { c.trace[j] = c.v; c.trace[(j + 1) % n] = c.v; }
      // laps, pits
      const nj = Math.floor((((c.d % L) + L) % L) / ds) % n;
      if (nj < j && c.d > 0) this.newLap(c);
      if (c.pitWish && j < T.pit.entry && nj >= T.pit.entry && !c.done && !(this.flag && c.lap >= 0)) { c.pit = { phase: 0 }; c.side = c.hold = null; }
    }
    this.step++; this.t = this.step * DT;
  }
  diff(a, b) { const x = ((a.d - b.d) % this.L + this.L) % this.L; return x > this.L / 2 ? x - this.L : x; }
  scLead() { return this.order.find(c => !c.out_ && !c.pit); }

  // Following, slipstreaming, pulling out, braking duels.
  duel(c, a, gap, open, corner) {
    const v = c.v, lapping = c.d - a.d > this.L * 0.5 || (c.cls === 'hypercar' && a.cls === 'gt3'), lapped = a.d - c.d > this.L * 0.5, near = LEN + 0.6 + 0.10 * v;
    if (this.sc) { if (gap < 7) c.v = Math.min(c.v, a.v); return; }
    if (c.side === a) {
      if (!open && !c.resolved) { this.resolve(c, a, corner, lapping); }
      return;
    }
    if (a.side === c || c.hold === a) return;
    if (gap < near + 14 && a.slowFor > 0 && a.v < v - 6) { c.side = a; c.resolved = true; c.from = c.s; return; }   // drives round a car in trouble
    const to = (corner.start - Math.floor(c.s / this.track.ds) + this.track.n) % this.track.n, room = to > this.track.n / 2 ? 0 : to * this.track.ds, spot = corner.passing > 15 || room > 380 || lapping || a.v < v * 0.86;
    if (open && spot && gap < near + 0.16 * v && (v - a.v > 0.6 - 0.35 * c.ctl.attack / 100 || lapping) && !(a.side && a.side !== c)) {
      if (!lapping) { const block = a.ctl.defend / 100; if (c.tried !== c.seg) { c.tried = c.seg; c.baulk = c.rnd() < 0.22 * block * (lapped ? 1.4 : 1); } if (c.baulk) { if (gap < near) c.v = Math.min(v, a.v); return; } }
      c.side = a; c.resolved = false; c.sideAt = this.t; c.from = c.s; return;
    }
    // out-braking: only into corners where a normal lap brakes hard after a long straight
    if (c.mode !== 2 && a.mode === 2 && !c.braked && gap < near + 0.10 * v * (0.4 + c.ctl.attack / 100)) {
      c.braked = true; const p = corner.passing / 100;
      if (lapping || (p > 0.12 && c.rnd() < p * (0.15 + 0.75 * c.ctl.attack / 100) * clamp(0.12 + 0.45 * (v - a.v), 0, 1.15))) { c.side = a; c.resolved = false; c.sideAt = this.t; c.from = c.s; c.dive = this.t + 2.2; return; }
    }
    if (gap < near) { c.v = Math.min(v, a.v * (gap < LEN + 1 ? 0.96 : 0.997)); if (corner.passing < 12) c.stuck = (c.stuck ?? 0) + DT; }
  }
  resolve(c, a, corner, lapping) {
    c.resolved = true; c.fight = a.fight = true;
    const lead = clamp(this.diff(c, a) / LEN, -1.2, 1.2), A = c.ctl.attack / 100, D = a.ctl.defend / 100, r = c.rnd;
    const p = lapping ? 0.96 : clamp(0.42 + 0.42 * lead + 0.30 * (A - D) + 0.25 * (corner.passing / 100 - 0.4) - 1.6 * Math.max(0, 0.25 - corner.passing / 100) + 0.012 * (c.v - a.v), 0.01, 0.97);
    if (!lapping && !c.done && !a.done && r() < 0.004 + 0.035 * A * D + 0.04 * Math.max(0, A - 0.8)) {
      const h1 = r() * r() * 0.35, h2 = r() * r() * 0.35; c.damage = clamp(c.damage + h1); a.damage = clamp(a.damage + h2);
      this.note(c, 'contact', `Touches ${a.name} at ${corner.name}`, { other: a.i }); if (r() < 0.35 * A) { c.penalty += 10; this.note(c, 'penalty', '10 s penalty for contact'); }
      if (h1 + h2 > 0.42) this.caution('debris');
    }
    if (r() < p) { a.hold = c; a.holdUntil = this.t + 9; }
    else { c.side = null; c.hold = a; c.holdUntil = this.t + 6; }
  }
  passed(c, a, corner) {
    c.side = null; if (a.hold !== c) { a.hold = c; a.holdUntil = this.t + 3; }
    const lapping = Math.abs(c.d - a.d) > this.L * 0.5 || c.cls !== a.cls; if (lapping || c.done || a.done) return;
    c.passes++; a.passed++; const free = a.slowFor > 0 || a.damage > 0.3;
    this.passes.push({ t: this.t, by: c.i, on: a.i, s: c.from, end: c.s, corner: corner.index, straight: !!this.track.open[Math.floor(c.from / this.track.ds) % this.track.n], free });
    this.note(c, 'pass', `Passes ${a.name}, ${where(this.track, c.from)}`, { other: a.i, s: Math.round(c.from) });
  }

  pitTick(c) {
    const T = this.track, { ds, n } = T, p = c.pit, L = this.L, was = ((c.d % L) + L) % L;
    if (p.phase === 1) { p.left -= DT; c.v = 0; if (p.left <= 0) p.phase = 2; for (let i = 0; i < 4; i++) c.tyres.T[i] = Math.max(this.air, c.tyres.T[i] - 0.02); return; }
    c.v = C.pitSpeed; c.d += c.v * DT; const s = ((c.d % L) + L) % L; c.s = s;
    if (p.phase === 0 && s >= T.pit.box * ds && was < T.pit.box * ds) { p.phase = 1; p.left = this.pitStop(c); }
    if (s < was) this.newLap(c);
    if (p.phase === 2 && s >= T.pit.exit * ds && s < n * ds / 2) { c.pit = null; c.v = C.pitSpeed + 6; c.seg = -1; }
  }
  newLap(c) {
    c.lap++; if (c.lap > 1 || c.d > this.L * 0.5) { const time = this.t - c.lapStart; c.last = +time.toFixed(2); c.laps.push(c.last); c.tyres.laps++; if (!c.best || c.last < c.best) c.best = c.last; }
    c.lapStart = this.t;
    if (this.flag && !c.done) { c.done = this.t; c.status = 'finished'; }
    else if (!this.flag && (c.lap > this.laps || (this.t >= this.duration && c === this.lead()))) { this.flag = true; c.done = this.t; c.status = 'finished'; this.note(null, 'flag', 'Chequered flag'); }
  }
  classPlace(c) { let p = 0; for (const o of this.order) { if (o.cls === c.cls) p++; if (o === c) return p; } }
  lead() { return this.cars.reduce((a, b) => (b.out_ ? a : !a || b.d > a.d ? b : a), null); }
  retire(c, why) { c.out_ = true; c.status = why; c.outAt = this.t; this.note(c, 'out', `Out: ${why}`); if (!c.done && !this.o.quiet) { if (why !== 'accident damage' && c.rnd() < 0.5) this.caution('crash'); } }

  slowTick() {
    const w = this.weather, h = this.t / 3600, dt = DT * SLOW; this.air = w.airAt(h); this.ground = w.trackAt(h);
    if (this.o.wet == null) for (let z = 0; z < ZONES; z++) { const mm = w.rainAt(h, z), x = this.wet[z]; this.wet[z] = clamp(x + (mm > 0.05 ? (clamp(0.25 + mm / 5) - x) * dt / 260 * (1 + mm / 3) : -(0.0006 + Math.max(0, this.ground - 8) * 0.000035) * dt * (0.5 + x))); }
    else this.wet.fill(this.o.wet);
    if (this.step % 3000 === 0) this.fc = w.forecast(h);
    if (this.sc && this.t > this.sc.until) { this.sc = null; this.note(null, 'green', 'Green flag'); }
    if (this.cautions.length && this.t > this.cautions[0]) { this.cautions.shift(); this.caution('debris'); }
    this.order = [...this.cars].sort((a, b) => a.done && b.done ? b.lap - a.lap || a.done - b.done : (b.out_ ? -1e9 : 0) - (a.out_ ? -1e9 : 0) || b.d - a.d);
    for (const c of this.cars) {
      if (c.out_ || c.pit) { c.heat.fill(0); c.pw = c.bw = 0; continue; }
      const pw = c.pw / SLOW, bw = c.bw / SLOW * c.k.brake, z = this.wet[this.zone(Math.floor(((c.d % this.L + this.L) % this.L) / this.track.ds))], v = c.v, ty = c.tyres, kind = TYRES[ty.kind];
      for (let i = 0; i < 4; i++) {
        const q = c.heat[i] / SLOW, p = i < 2 ? c.setup.pressureFront : c.setup.pressureRear, soft = 1 + (50 - p) / 100 * 0.35;
        const cool = (0.0072 + 0.00011 * v) * (1 + 2.2 * z) * (ty.kind === 'wet' ? 0.85 : 1);
        ty.T[i] += (q * 0.0182 * c.k.heat * soft + (this.air * 0.45 + this.ground * 0.55 - ty.T[i]) * cool) * dt;
        const over = Math.max(0, ty.T[i] - kind.best - 6) / 14, stiff = 0.93 + 0.14 * c.setup.stiffness / 100;
        ty.wear[i] = Math.min(1, ty.wear[i] + q * 2.95e-6 * c.k.wear * kind.wear * soft * stiff * (1 + over ** 1.6) * (ty.kind === 'wet' ? 1 + 4.5 * clamp(1 - z * 4) : 1 - 0.6 * z) * dt);
        c.heat[i] = 0;
      }
      c.Teng += (pw / c.k.power * 0.62 - (c.Teng - this.air) * 0.0062 * c.der.cool * (0.35 + v / 75) * (1 - 0.38 * c.tow)) * dt;
      const lo = c.pw > 0 ? (0.30 + 1.9 * (c.out.engine / 100) ** 4) : 0.1; c.engine = clamp(c.engine - (lo * 3.3e-6 + Math.max(0, c.Teng - 106) * 1.1e-6 * 6) * dt);
      if (!c.done && c.engine < 0.62 && c.rnd() < (0.62 - c.engine) * 0.0012 * dt) { this.retire(c, 'engine failure'); continue; }
      const bf = clamp(0.62 + (c.setup.brakeBias - 52) / 160, 0.3, 0.9);
      c.Tbrk[0] += (bw * bf * 1.15e-4 - (c.Tbrk[0] - this.air) * 0.030 * c.der.ducts * (0.3 + v / 70)) * dt; c.Tbrk[1] += (bw * (1 - bf) * 1.65e-4 - (c.Tbrk[1] - this.air) * 0.030 * c.der.ducts * (0.3 + v / 70)) * dt;
      c.pads = Math.max(0, c.pads - bw * 6.5e-11 * (1 + Math.max(0, Math.max(...c.Tbrk) - 560) / 160) * dt);
      const f = pw * dt / 9.0e6; c.fuel = Math.max(0, c.fuel - f); c.fuelUsed += f; if (c.fuel <= 0) { c.slow = 0.35; c.slowFor = 2; if (c.d > 0 && !c.pitWish) c.pitWish = { fuel: 60 }; }
      c.pw = c.bw = 0;
    }
  }
  over() { return this.cars.every(c => c.out_ || c.done) || (this.flag && this.t > this.flagAt + 400); }
  advance(seconds) { const end = this.step + Math.round(seconds / DT); while (this.step < end && !this.finished) { this.tick(); if (this.flag && !this.flagAt) this.flagAt = this.t; if (this.step % 50 === 0 && this.over()) this.finished = true; } return !this.finished; }
  run() { while (this.advance(3600)); return this.result(); }
  result() {
    const sc = c => c.done ? c.done + c.penalty : 1e9;
    return [...this.cars].sort((a, b) => (b.done ? 1 : 0) - (a.done ? 1 : 0) || (a.done ? b.lap - a.lap || sc(a) - sc(b) : b.d - a.d))
      .map((c, i, all) => ({ place: i + 1, classPlace: all.slice(0, i + 1).filter(o => o.cls === c.cls).length, car: c.i, name: c.name, class: c.cls, grid: c.grid, laps: c.lap - (c.done ? 1 : 0), time: c.done && c.done + c.penalty, status: c.status, best: c.best, stops: c.stops, passes: c.passes, passed: c.passed, mistakes: c.mistakes, warnings: c.warnings, damage: c.damage, engine: c.engine, errors: c.errors ?? 0, error: c.error }));
  }
}
const LABEL = { wing: 'wing', brakeBias: 'brake bias', balance: 'balance', stiffness: 'stiffness', pressureFront: 'front pressure', pressureRear: 'rear pressure', radiator: 'radiator', brakeDucts: 'brake ducts' };
export function where(T, s) {
  const j = Math.floor(s / T.ds) % T.n, c = T.corners[T.seg[j]], p = T.corners[(c.index + T.corners.length - 1) % T.corners.length];
  return j >= c.start && j <= c.end ? `${c.name}` : ((c.start - j + T.n) % T.n) * T.ds < 160 ? `into ${c.name}` : `after ${p.name}`;
}
const pitTimes = () => Object.fromEntries(Object.entries(SETUP).map(([k, v]) => [k, { secondsInPit: v.pit ?? null }]));
export const publicTrack = T => ({ name: T.name, length: Math.round(T.n * T.ds), corners: T.corners.map(c => ({ name: c.name, direction: c.turn > 0 ? 'left' : 'right', radius: c.radius, straightBefore: c.approach, entrySpeed: c.entry, cornerSpeed: c.speed, passing: c.passing })) });

// Practice: a few laps alone on the track. A script gets 100 laps in all before each race.
export function practiceFor(track, weather, budget = 100, cls = 'gt3', gate = { open: true }) {
  let left = budget;
  return ({ setup, tyre, fuel, controls, laps = 3, air, wet = 0 } = {}) => {
    if (left < 1 || !gate.open) return null; laps = clamp(Math.round(num(laps, 3)), 1, left); left -= laps; air = num(air, weather.airAt(0) + 2); wet = clamp(num(wet, 0));
    const r = new Race({ track, laps, seed: 7, quiet: true, rain: 0, air, wet, cars: [{ name: 'practice', class: cls, setup, tyre, fuel: fuel ?? 60, script: { drive: s => typeof controls === 'function' ? controls(s) : controls } }] });
    r.run(); const c = r.cars[0];
    return { laps: c.laps, average: c.laps.reduce((a, b) => a + b, 0) / c.laps.length, best: c.best, fuelPerLap: c.fuelUsed / Math.max(1, c.d / r.L), tyreTemp: c.tyres.T.map(Math.round), tyreWear: c.tyres.wear.map(x => +(x * 100).toFixed(1)), engineTemp: Math.round(c.Teng), brakeTemp: c.Tbrk.map(Math.round), floor: Math.round(c.floor * 100), lapsLeft: left, ...(c.error ? { error: c.error } : {}) };
  };
}
