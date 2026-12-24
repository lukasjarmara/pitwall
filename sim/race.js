import { clamp, hash, rng } from './util.js';
import { makeWeather, ZONES } from './weather.js';
import { C, SETUP, CONTROLS, TYRES, CLASSES, cleanControls, cleanSetup, cleanPit, cleanDevelopment, developed, CREW, leastDriving, num } from './car.js';
import { dayNumbers } from './day.js';
import { core, mem, at, own, during, CAR, RACE } from './engine.js';

// The physics is in core/src. This file sets a race up, shows it to the scripts, carries out their answers and keeps the log.
const DT = 0.1, MAX_CARS = 40, FORECAST = 3000;         // a new forecast every FORECAST steps
const SLIDERS = Object.keys(SETUP), LEVERS = Object.keys(CONTROLS), STATUS = ['racing', 'finished', 'accident damage', 'out of fuel', 'engine failure', 'driver below the minimum time'];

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
  t.seg = seg; t.after = after; t.ready = true;
  t.pitCorner = seg[t.pit.entry - 1];      // the last corner at which a script can still ask for a stop on this lap
  t.open = new Uint8Array(n); for (const c of t.corners) { c.entry = 200; c.speed = 120; c.passing = 0; }
  t.pointer = core.track_new(n, t.corners.length, ds, t.pit.entry, t.pit.box, t.pit.exit); share(t);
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
  for (let j = 0; j < n; j++) t.open[j] = t.ref[j] > 38 && Math.abs(t.k[j]) * t.ref[j] ** 2 / C.g < 0.75 ? 1 : 0;
  share(t);
  return t;
}

function share(t) {
  const { n } = t, tables = [t.k, t.grade, t.bank, t.kz, t.seg, t.after, t.open], F = mem(); let i = at(core.track_raw(t.pointer));
  for (const table of tables) for (let j = 0; j < n; j++) F[i++] = table[j];
  for (const c of t.corners) { F.set([c.start, c.end, c.from, c.tight, c.turn, c.speed, c.entry, c.passing, c.squeeze], i); i += 9; }
  core.track_ready(t.pointer);
}

// A car as the rest of the program sees it. Its numbers live in the core; reading one looks it up there.
class Car {
  constructor(race, i, e) {
    this.race = race; this.i = i; this.at = at(core.car_at(race.pointer, i)); this.id = e.id ?? i; this.name = e.name; this.cls = CLASSES[e.class] ? e.class : 'gt3'; this.script = e.script; this.entry = e;
    this.say = ''; this.laps = []; this.grid = i + 1; this.memory = e.memory ?? {}; this.drivers = Object.keys(CREW[this.cls]); this.development = cleanDevelopment(e.script.development?.[this.cls]); this.write('dev', developed(this.development)); this.gate = { open: false };
  }
  list(name, n) { const a = this.at + CAR[name]; return Array.from(mem().subarray(a, a + n)); }
  write(name, values) { mem().set(values, this.at + CAR[name]); }
  other(name) { const i = mem()[this.at + CAR[name]]; return i < 0 ? null : this.race.cars[i]; }
  get setup() { const v = mem(), a = this.at + CAR.setup, o = {}; for (let i = 0; i < SLIDERS.length; i++) o[SLIDERS[i]] = v[a + i]; return o; }
  get ctl() { const v = mem(), a = this.at + CAR.ctl, o = {}; for (let i = 0; i < LEVERS.length; i++) o[LEVERS[i]] = v[a + i]; return o; }
  get tyres() { return { kind: TYRES[this.tyre], T: this.list('T', 4), wear: this.list('wear', 4), laps: this.tyreLaps }; }
  get Tbrk() { return this.list('Tbrk', 2); }
  get side() { return this.other('side'); }
  get hold() { return this.other('hold'); }
  get status() { return STATUS[mem()[this.at + CAR.status]]; }
  get driver() { return this.crew ? this.drivers[mem()[this.at + CAR.driver]] : null; }
  // Did every driver of a car that finished drive long enough?
  get legal() { const t = this.list('driven', 3); return !this.crew || !this.crew.some((x, i) => t[i] * 60 < x.minimum); }
}
const plain = ['d', 'v', 's', 'seg', 'mode', 'fuel', 'fuelUsed', 'tyre', 'tyreLaps', 'Teng', 'engine', 'pads', 'damage', 'floor', 'slow', 'slowFor', 'balanceNow', 'warnings', 'penalty', 'stops', 'passes', 'passed', 'mistakes', 'lap', 'lapStart', 'bottomed', 'stuck'];
for (const f of plain) { const i = CAR[f]; Object.defineProperty(Car.prototype, f, { get() { return mem()[this.at + i]; } }); }
for (const f of ['last', 'best', 'done', 'pit']) { const i = CAR[f]; Object.defineProperty(Car.prototype, f, { get() { return mem()[this.at + i] || null; } }); }      // 0 means not yet
for (const f of ['out_', 'wish']) { const i = CAR[f]; Object.defineProperty(Car.prototype, f, { get() { return mem()[this.at + i] !== 0; } }); }

// A number rounded to one decimal, the same as +x.toFixed(1) but without the text in all but the closest calls.
const tenth = x => { const y = x * 10, r = Math.round(y); return Math.abs(y - r) < 0.4999 ? r / 10 : +x.toFixed(1); };

export class Race {
  constructor(o) {
    if (o.cars.length > MAX_CARS) throw new Error(`At most ${MAX_CARS} cars can race`);
    this.o = o; this.track = loadTrack(o.track); this.L = this.track.n * this.track.ds;
    this.seed = o.seed ?? 1; this.duration = o.minutes ? o.minutes * 60 : Infinity; this.laps = o.laps ?? Infinity;
    this.weather = o.weather ?? makeWeather({ seed: this.seed, hours: o.minutes ? o.minutes / 60 : 2, start: o.start, rain: o.rain, air: o.air });
    this.log = []; this.passes = []; this.cars = [];
    // Debris is the same for every seating order.
    this.pointer = own(this, 'race_free', core.race_new(this.track.pointer, this.weather.pointer, o.cars.length, this.duration, this.laps, o.wet ?? NaN, hash(this.seed, 'caution'), o.quiet ? 0 : o.cautionEvery ?? 2.2, hash(this.seed, 'sc', '')));
    this.at = at(this.pointer); mem().set(dayNumbers(o.day), this.at + RACE.day);
    o.cars.forEach((e, i) => core.car_add(this.pointer, e.class === 'hypercar' ? 1 : 0, hash(this.seed, 'car', e.seat ?? i, e.name)));
    this.cars = o.cars.map((e, i) => new Car(this, i, e));
    // Drivers share the car only in long races; in the others nobody has to think about them.
    if (o.crew) for (const c of this.cars) {
      const X = Object.values(CREW[c.cls]); c.crew = c.drivers.map((name, k) => ({ name, slower: X[k].lap, mistakes: X[k].slips, minimum: o.crew === true && o.minutes ? leastDriving(c.cls, name, o.minutes) : 0 }));
      c.write('crew', [1]); c.write('driverPace', X.map(x => x.pace)); c.write('driverSlips', X.map(x => x.slips));
    }
    this.cars.forEach((c, i) => {
      const e = o.cars[i], start = p => {
        if (c.crew) { const d = c.drivers.indexOf(String(e.driver ?? p.driver)); c.write('driver', [d < 0 ? c.drivers.length - 1 : d]); }
        const setup = cleanSetup(e.setup ?? p.setup ?? {}), fuel = clamp(num(e.fuel ?? p.fuel, C.tank), 5, C.tank), tyre = TYRES.indexOf(String(e.tyre ?? p.tyre));
        c.write('setup', SLIDERS.map(k => setup[k])); c.write('fuel', [fuel]); c.write('tyre', [tyre < 0 ? TYRES.indexOf('medium') : tyre]);
      };
      try { start(e.script.prepare?.(this.brief(c, e)) ?? {}); } catch (x) { this.fault(c, x); start({}); } c.gate.open = false;
      core.car_ready(this.pointer, i);
      if (o.trace) c.trace = new Float32Array(this.track.n);
    });
  }
  get t() { return mem()[this.at + RACE.t]; }
  get step() { return mem()[this.at + RACE.step]; }
  get sc() { const F = mem(); return F[this.at + RACE.sc] ? { until: F[this.at + RACE.scUntil] } : null; }
  get flag() { return mem()[this.at + RACE.flag] !== 0; }
  get finished() { return mem()[this.at + RACE.finished] !== 0; }
  get wet() { const a = this.at + RACE.wet; return Array.from(mem().subarray(a, a + ZONES)); }
  get order() { const a = this.at + RACE.order; return Array.from(mem().subarray(a, a + this.cars.length), i => this.cars[i]); }

  // What a script knows before the race.
  brief(c, e) {
    const o = this.o; c.gate.open = true;
    return { track: publicTrack(this.track), class: c.cls, classes: Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, { typicalLap: this.track.lap?.[k] ?? v.lap }])), race: { minutes: o.minutes ?? null, laps: o.laps ?? null, startHour: this.weather.start, cars: o.cars.length, grid: c.i + 1 }, limits: { tank: C.tank }, setup: pitTimes(), development: { ...c.development }, crew: c.crew ? c.crew.map(x => ({ ...x })) : null, session: o.session ?? 'race', qualifying: o.qualifying?.[c.cls]?.map(x => ({ ...x })) ?? null, forecast: this.weather.forecast(0), air: this.weather.airAt(0), trackTemp: this.weather.trackAt(0), wet: this.wet, practice: e.practice ?? practiceFor(this, c, e.practised), memory: c.memory };
  }
  fault(c, x) { c.errors = (c.errors ?? 0) + 1; try { c.error = String(x); } catch { c.error = 'unknown error'; } }
  note(c, type, text, extra) { if (!this.o.quiet) this.log.push({ t: +this.t.toFixed(1), car: c ? c.i : -1, type, text, lap: c ? c.lap : null, ...extra }); }

  view(c) {
    const F = mem(), T = this.track, corner = T.corners[c.seg], order = this.at + RACE.order, place = this.at + RACE.place, n = this.cars.length, w = this.weather, time = this.t, h = time / 3600, mine = F[c.at + CAR.d], cls = F[c.at + CAR.cls];
    const others = []; let me = 0, ahead, behind, classAhead, classBehind;
    for (let p = 0; p < n; p++) {
      const i = F[order + p], o = this.cars[i], a = o.at; if (o === c) { me = p; continue; }
      const x = { position: p + 1, classPosition: F[place + i], class: o.cls, name: o.name, gap: Math.abs(tenth((F[a + CAR.d] - mine) / Math.max(20, this.L / (F[a + CAR.last] || (T.lap?.gt3 ?? 140))))), lap: F[a + CAR.lap], lastLap: F[a + CAR.last] || null, tyre: TYRES[F[a + CAR.tyre]], tyreLaps: F[a + CAR.tyreLaps], stops: F[a + CAR.stops], inPit: F[a + CAR.pit] !== 0, driver: o.driver, damaged: F[a + CAR.damage] > 0.15 };
      others.push(x);
    }
    ahead = others[me - 1]; behind = others[me];
    for (let p = me - 1; p >= 0 && !classAhead; p--) if (others[p].class === c.cls) classAhead = others[p];
    for (let p = me; p < n - 1 && !classBehind; p++) if (others[p].class === c.cls) classBehind = others[p];
    const slot = Math.floor(this.step / FORECAST); if (slot !== this.slot) { this.slot = slot; this.forecast = w.forecast(slot * FORECAST * DT / 3600); }
    const share = x => Math.round(x * 100), copy = o => o && { ...o }, lap = c.lap;
    return {
      time, minutesLeft: this.duration === Infinity ? null : Math.max(0, (this.duration - time) / 60), lapsLeft: this.laps === Infinity ? null : this.laps - lap,
      lap, position: me + 1, class: c.cls, classPosition: F[place + c.i], corner: c.seg, cornerName: corner.name, lastLap: c.last, bestLap: c.best, speed: c.v * 3.6,
      fuel: c.fuel, fuelPerLap: lap > 1 ? c.fuelUsed / (mine / this.L) : null,
      tyres: { kind: TYRES[c.tyre], laps: c.tyreLaps, temp: c.list('T', 4).map(Math.round), wear: c.list('wear', 4).map(share) },
      engineTemp: Math.round(c.Teng), engineHealth: share(c.engine), brakeTemp: c.Tbrk.map(Math.round), pads: share(c.pads), damage: share(c.damage), floor: share(c.floor),
      balance: tenth(c.balanceNow * 100), warnings: c.warnings, penalty: c.penalty, stops: c.stops, setup: c.setup, controls: c.ctl,
      wet: this.wet.map(x => +x.toFixed(2)), rain: [0, 1, 2].map(z => tenth(w.rainAt(h, z))), air: w.airAt(h), trackTemp: w.trackAt(h), dark: w.dark(h), forecast: this.forecast.map(copy),
      session: this.o.session ?? 'race', driver: c.driver, crew: c.crew ? this.crew(c) : null,
      safetyCar: F[this.at + RACE.sc] !== 0, lastPitCall: c.seg === T.pitCorner && mine % this.L > this.L / 2, alongside: this.beside(c), ahead: copy(ahead), behind: copy(behind), classAhead: copy(classAhead), classBehind: copy(classBehind), rivals: others, pitPlanned: c.wish, memory: c.memory,
    };
  }
  crew(c) { const a = c.list('driven', 3), b = c.list('tired', 3); return c.crew.map((x, i) => ({ ...x, minutes: Math.floor(a[i] * 60), tired: +b[i].toFixed(2) })); }
  // The car next to this one, seen from this car's driver: where it is and by how many car lengths this car is in front.
  beside(c) {
    const at = (o, k) => mem()[o.at + CAR[k]], by = c.side ?? this.cars.find(o => at(o, 'side') === c.i); if (!by) return null;
    const lane = c.side ? at(c, 'lane') : -at(by, 'lane'), next = this.track.corners[c.seg], x = ((c.d - by.d) % this.L + this.L * 1.5) % this.L - this.L / 2;
    return { name: by.name, class: by.cls, line: lane * next.turn > 0 ? 'inside' : 'outside', ahead: tenth(x / 4.7) };
  }
  ask(i) {
    const c = this.cars[i]; this.o.onCorner?.(c);
    try {                                                          // reading the answer can fail as well as making it
      const r = c.script.drive?.(this.view(c)); if (!r || typeof r !== 'object') return;
      const ctl = cleanControls(r, c.ctl), bias = cleanSetup({ brakeBias: r.brakeBias }, c.setup).brakeBias, plans = 'pit' in r, pit = plans && cleanPit(r.pit), say = r.say ? String(r.say).slice(0, 140) : c.say;
      const F = mem(), a = c.at;
      for (let k = 0; k < LEVERS.length; k++) F[a + CAR.ctl + k] = ctl[LEVERS[k]];
      F[a + CAR.setup + SLIDERS.indexOf('brakeBias')] = bias;
      if (plans) {
        F[a + CAR.wish] = pit ? 1 : 0; F[a + CAR.wishFuel] = pit ? pit.fuel : 0; F[a + CAR.wishTyre] = pit ? TYRES.indexOf(pit.tyre) : -1; F[a + CAR.wishRepair] = pit?.repair ? 1 : 0; F[a + CAR.wishPads] = pit?.pads ? 1 : 0; F[a + CAR.wishDriver] = c.crew && pit ? c.drivers.indexOf(pit.driver) : -1;
        for (let k = 0; k < SLIDERS.length; k++) F[a + CAR.wishSetup + k] = pit?.setup[SLIDERS[k]] ?? NaN;
      }
      if (say !== c.say) { c.say = say; this.note(c, 'say', say); }
    } catch (x) { this.fault(c, x); }
  }

  // Something happened in the core. The numbers are those in race.rs.
  news(i, kind, a, b) {
    const c = this.cars[i], corner = x => this.track.corners[x].name;
    switch (kind) {
      case 1: return this.note(c, 'slip', `Runs wide at ${corner(a)}`);
      case 2: return this.note(c, 'spin', `Spins at ${corner(a)}`);
      case 3: return this.note(c, 'crash', `Crashes at ${corner(a)}`);
      case 4: return this.note(c, 'penalty', '10 s penalty for track limits');
      case 5: return this.note(c, 'contact', `Touches ${this.cars[a].name} at ${corner(b)}`, { other: a });
      case 6: return this.note(c, 'penalty', '10 s penalty for contact');
      case 7: return this.note(null, 'caution', a ? 'Safety car: stopped car' : 'Safety car: debris on track');
      case 8: return this.note(null, 'green', 'Green flag');
      case 9: return this.note(null, 'flag', 'Chequered flag');
      case 10: return this.note(c, 'out', `Out: ${STATUS[a]}`);
      case 11: return this.stopped(c, a);
      case 12: {
        const F = mem(), from = F[this.at + RACE.passFrom], T = this.track;
        const p = { t: this.t, by: i, on: a, s: from, end: F[this.at + RACE.passEnd], corner: F[this.at + RACE.passCorner], how: [null, 'inside', 'outside'][F[this.at + RACE.passHow]], straight: !!T.open[Math.floor(from / T.ds) % T.n], free: b !== 0 }; this.passes.push(p);
        return this.note(c, 'pass', `Passes ${this.cars[a].name}${p.how ? ` on the ${p.how} at ${corner(p.corner)}` : `, ${where(T, from)}`}`, { other: a, s: Math.round(from) });
      }
      case 13: c.laps.push(a); this.o.onLap?.(c);
    }
  }
  stopped(c, time) {
    if (this.o.quiet) return;
    const F = mem(), x = name => F[c.at + CAR[name]], what = [];
    if (x('stopPenalty')) what.push(`${x('stopPenalty')} s penalty`);
    if (x('stopAdd') > 0.5) what.push(`${Math.round(x('stopAdd'))} L`);
    if (x('stopDriver') >= 0) what.push(`${c.drivers[x('stopDriver')]} driver in`);
    if (x('stopTyre') >= 0) what.push(`${TYRES[x('stopTyre')]} tyres`);
    if (x('stopPads')) what.push('brake pads');
    if (x('stopRepair')) what.push('repairs');
    const from = c.list('stopFrom', SLIDERS.length), to = c.list('stopTo', SLIDERS.length);
    SLIDERS.forEach((k, i) => { if (!Number.isNaN(to[i])) what.push(`${LABEL[k]} ${Math.round(from[i])} to ${Math.round(to[i])}`); });
    this.note(c, 'pit', `Stops ${time.toFixed(0)} s: ${what.join(', ') || 'nothing changed'}`, { stop: time });
  }

  tick() { during(this.pointer, this, () => core.tick(this.pointer)); }
  advance(seconds) {
    const steps = Math.round(seconds / DT);
    during(this.pointer, this, () => { if (this.o.trace) this.follow(steps); else core.advance(this.pointer, steps); });
    return !this.finished;
  }
  // The same step by step, writing down each car's speed along the lap.
  follow(steps) {
    const { n, ds } = this.track;
    while (steps-- > 0 && !this.finished) {
      const was = this.cars.map(c => c.pit); core.advance(this.pointer, 1);
      for (const c of this.cars) if (!was[c.i] && !c.out_) { const j = Math.floor(c.s / ds) % n; c.trace[j] = c.trace[(j + 1) % n] = c.v; }
    }
  }
  run() { while (this.advance(3600)); return this.result(); }
  result() {
    const ok = new Map(this.cars.map(c => [c, !!c.done && c.legal])), sc = c => c.done + c.penalty;
    return [...this.cars].sort((a, b) => ok.get(b) - ok.get(a) || (ok.get(a) ? b.lap - a.lap || sc(a) - sc(b) : b.d - a.d))
      .map((c, i, all) => ({ place: i + 1, classPlace: all.slice(0, i + 1).filter(o => o.cls === c.cls).length, car: c.i, name: c.name, class: c.cls, grid: c.grid, laps: c.lap - (c.done ? 1 : 0), time: ok.get(c) ? c.done + c.penalty : null, status: c.done && !ok.get(c) ? STATUS[5] : c.status, ...(c.crew ? { driven: c.list('driven', 3).map(x => Math.round(x * 60)) } : {}), best: c.best, stops: c.stops, passes: c.passes, passed: c.passed, mistakes: c.mistakes, warnings: c.warnings, damage: c.damage, engine: c.engine, errors: c.errors ?? 0, error: c.error }));
  }
}
const LABEL = { wing: 'wing', brakeBias: 'brake bias', balance: 'balance', stiffness: 'stiffness', pressureFront: 'front pressure', pressureRear: 'rear pressure', radiator: 'radiator', brakeDucts: 'brake ducts' };
export function where(T, s) {
  const j = Math.floor(s / T.ds) % T.n, c = T.corners[T.seg[j]], p = T.corners[(c.index + T.corners.length - 1) % T.corners.length];
  return j >= c.start && j <= c.end ? `${c.name}` : ((c.start - j + T.n) % T.n) * T.ds < 160 ? `into ${c.name}` : `after ${p.name}`;
}
const pitTimes = () => Object.fromEntries(Object.entries(SETUP).map(([k, v]) => [k, { secondsInPit: v.pit ?? null }]));
// Prepared once for each track: every car of every race gets the same.
const shown = new WeakMap(), rounded = (a, d) => Array.from(a, x => +x.toFixed(d));
const mapOf = T => shown.get(T) ?? (shown.set(T, { step: T.ds, curve: rounded(T.k, 6), slope: rounded(T.grade, 4), bank: rounded(T.bank, 3), dip: rounded(T.kz, 6) }), shown.get(T));
export const publicTrack = T => ({ name: T.name, length: Math.round(T.n * T.ds), pit: { corner: T.pitCorner, entry: Math.round(T.pit.entry * T.ds), box: Math.round(T.pit.box * T.ds), exit: Math.round(T.pit.exit * T.ds) }, corners: T.corners.map(c => ({ name: c.name, direction: c.turn > 0 ? 'left' : 'right', radius: c.radius, straightBefore: c.approach, entrySpeed: c.entry, cornerSpeed: c.speed, passing: c.passing, start: Math.round(c.start * T.ds), apex: Math.round(c.tight * T.ds), end: Math.round(c.end * T.ds) })), map: mapOf(T) });

// Practice: laps alone on the real track, in the weather of the start. A script gets PRACTICE laps in all before each race.
export const PRACTICE = 30;
// `used` carries the laps over from the practice before qualifying to the practice before the race.
export function practiceFor(race, car, used = { left: PRACTICE, run: 0 }) {
  const { track, weather, seed, o } = race, wet = race.wet, still = weather.still(), GRIP = dayNumbers(o.day)[0];
  return ({ setup, tyre, fuel, controls, laps = 3, lead, driver } = {}) => {
    if (used.left < 1 || !car.gate.open) return null; laps = clamp(Math.round(num(laps, 3)), 1, used.left); used.left -= laps;
    // No two laps are the same: the grip of the track changes by a hair, about 0.1 s a lap.
    const own = hash(seed, 'practice', car.name, car.cls, ++used.run), r = rng(own), hair = q => { mem()[q.at + RACE.day] = GRIP * (1 + 0.0016 * (r() + r() + r() - 1.5)); }, history = [], me = { name: 'practice', class: car.cls, setup, tyre, fuel: fuel ?? 60, driver: driver ?? car.entry.driver, seat: 0, script: { development: car.script.development, drive: s => typeof controls === 'function' ? controls(s) : controls } }, cars = [me];
    // A car of the same team to follow. It takes over whatever `lead` does not say, starts just in front and costs no laps. The script's car stays behind it unless `lead.pass` is set.
    if (lead) { const pace = lead.controls ?? (typeof controls === 'function' ? {} : controls); cars.unshift({ ...me, name: 'lead', seat: 1, setup: lead.setup ?? setup, tyre: lead.tyre ?? tyre, fuel: lead.fuel ?? me.fuel, script: { ...me.script, drive: () => pace } }); }
    let slips = 0, hits = 0;
    const q = new Race({ track, laps, seed: own, quiet: true, weather: still, wet: wet.reduce((a, b) => a + b) / wet.length, day: o.day, crew: o.crew && 'practice', onLap(c) {
      if (c.name !== 'practice') return;
      history.push({ time: c.last, fuel: tenth(c.fuel), tyreTemp: c.list('T', 4).map(Math.round), tyreWear: c.list('wear', 4).map(x => tenth(x * 100)), engineTemp: Math.round(c.Teng), brakeTemp: c.Tbrk.map(Math.round), mistake: c.mistakes > slips, floorHit: c.bottomed > hits, ...(lead ? { gap: tenth((q.cars[0].d - c.d) / (q.L / c.last)) } : {}) }); slips = c.mistakes; hits = c.bottomed; hair(q);
    }, cars });
    const c = q.cars.at(-1); if (lead && !lead.pass) c.write('stay', [1]); for (const x of q.cars) x.write('T', Array(4).fill(weather.airAt(race.t / 3600))); hair(q); q.run();      // out of the garage on cold tyres
    return { laps: c.laps, average: c.laps.reduce((a, b) => a + b, 0) / c.laps.length, best: c.best, fuelPerLap: c.fuelUsed / Math.max(1, c.d / q.L), tyreTemp: c.tyres.T.map(Math.round), tyreWear: c.tyres.wear.map(x => tenth(x * 100)), engineTemp: Math.round(c.Teng), brakeTemp: c.Tbrk.map(Math.round), floor: Math.round(c.floor * 100), history, lapsLeft: used.left, ...(c.error ? { error: c.error } : {}) };
  };
}
