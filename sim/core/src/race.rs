use crate::car::*;
use crate::math::*;
use crate::track::*;
use crate::weather::Weather;

const DT: f64 = 0.1;
const SLOW: f64 = 5.0; // tyres, engine and brakes update every SLOW steps
const TOW: f64 = 0.20;
// Speed on the inside and outside line, up to the apex and after it, and how well the inside gets away.
const INSIDE_IN: f64 = 0.985;
const OUTSIDE_IN: f64 = 0.96;
const INSIDE_OUT: f64 = 0.965;
const OUTSIDE_OUT: f64 = 0.985;
const AWAY: f64 = 0.94;
const NONE: f64 = -1.0;
const FAR: f64 = 9999.0;
pub const MAX_CARS: usize = 40;

// What a car is doing, and why it stopped.
const FINISHED: f64 = 1.0;
const DAMAGE: f64 = 2.0;
const NO_FUEL: f64 = 3.0;
const ENGINE_GONE: f64 = 4.0;

// Things that happen, told to JavaScript, which keeps the log.
mod news {
    pub const SLIP: i32 = 1; // a: corner
    pub const SPIN: i32 = 2; // a: corner
    pub const CRASH: i32 = 3; // a: corner
    pub const LIMITS: i32 = 4;
    pub const CONTACT: i32 = 5; // a: other car, b: corner
    pub const CONTACT_PENALTY: i32 = 6;
    pub const CAUTION: i32 = 7; // a: 1 stopped car, 0 debris
    pub const GREEN: i32 = 8;
    pub const FLAG: i32 = 9;
    pub const OUT: i32 = 10; // a: status
    pub const STOP: i32 = 11;
    pub const PASS: i32 = 12; // a: other car, b: 1 when the other was in trouble
    pub const LAP: i32 = 13; // a: lap time
}
#[link(wasm_import_module = "env")]
extern "C" {
    fn ask(race: usize, car: i32);
    fn news(race: usize, car: i32, kind: i32, a: f64, b: f64);
}

shared!(Race, RACE_FIELDS {
    t, step, sc, scUntil, flag, flagAt, finished, air, ground, count, passFrom, passEnd, passCorner, passHow,
} [ wet 3, order 40, place 40, day 42 ] private {
    track: *const Track, weather: *const Weather, cars: Vec<Car>, road: Vec<u8>, cautions: Vec<f64>, next_caution: usize,
    length: f64, duration: f64, laps: f64, fixed_wet: f64, sc_hash: u32,
});

pub struct Options { pub duration: f64, pub laps: f64, pub wet: f64, pub caution_seed: u32, pub caution_every: f64, pub sc_hash: u32 }

impl Race {
    pub fn new(track: &Track, weather: &Weather, count: usize, o: Options) -> Race {
        let mut wet = [o.wet; 3];
        if o.wet.is_nan() { for z in 0..3 { wet[z] = unit(weather.rain(0.0, z as f64) / 3.0); } }
        let mut cautions = vec![];
        if o.caution_every > 0.0 {
            let (mut r, mut t) = (Rng(o.caution_seed), 0.0);
            loop { t += -ln(1.0 - r.next()) * 3600.0 * o.caution_every; if t > min(o.duration, 86400.0) - 240.0 { break; } if t > 240.0 { cautions.push(t); } }
        }
        let mut order = [0.0; 40];
        for i in 0..count { order[i] = i as f64; }
        Race {
            t: 0.0, step: 0.0, sc: 0.0, scUntil: 0.0, flag: 0.0, flagAt: 0.0, finished: 0.0, air: 0.0, ground: 0.0, count: count as f64, passFrom: 0.0, passEnd: 0.0, passCorner: 0.0, passHow: 0.0,
            wet, order, place: [0.0; 40], day: day::same(), track, weather, cars: Vec::with_capacity(count), road: (0..count as u8).collect(), cautions, next_caution: 0,
            length: track.length, duration: o.duration, laps: o.laps, fixed_wet: o.wet, sc_hash: o.sc_hash,
        }
    }
    pub fn add(&mut self, hyper: bool, seed: u32) {
        let i = self.cars.len();
        self.cars.push(Car {
            cls: hyper as i32 as f64, d: -20.0 - i as f64 * 13.0, v: 42.0, s: 0.0, seg: NONE, mode: 0.0, fuel: TANK, fuelUsed: 0.0, tyre: 1.0, tyreLaps: 0.0, Teng: 86.0, engine: 1.0, pads: 1.0,
            damage: 0.0, floor: 0.0, slow: 0.0, slowFor: 0.0, balanceNow: 0.0, warnings: 0.0, penalty: 0.0, stops: 0.0, passes: 0.0, passed: 0.0, mistakes: 0.0, lap: 0.0, lapStart: 0.0, last: 0.0, best: 0.0,
            done: 0.0, out_: 0.0, status: 0.0, pit: 0.0, side: NONE, hold: NONE, lane: 0.0, bottomed: 0.0, stuck: 0.0, wish: 0.0, wishFuel: 0.0, wishTyre: NONE, wishRepair: 0.0, wishPads: 0.0,
            stopTime: 0.0, stopPenalty: 0.0, stopAdd: 0.0, stopTyre: NONE, stopPads: 0.0, stopRepair: 0.0, stay: 0.0, crew: 0.0, driver: 0.0, wishDriver: NONE, stopDriver: NONE,
            dev: [1.0; 6], driverPace: [0.0; 3], driverSlips: [1.0; 3], driven: [0.0; 3], tired: [0.0; 3],
            T: [65.0; 4], wear: [0.0; 4], Tbrk: [280.0; 2], setup: [50.0; 10], ctl: [0.0, 80.0, 80.0, 80.0, 80.0, 30.0, 50.0, 50.0, 50.0], wishSetup: [f64::NAN; 10], stopFrom: [0.0; 10], stopTo: [f64::NAN; 10],
            k: &CLASSES[hyper as usize], der: Derived::default(), rnd: Rng(seed), i, plan: vec![0.0; unsafe { (*self.track).n }], heat: [0.0; 4], pw: 0.0, bw: 0.0,
            out_exit: 80.0, out_engine: 80.0, tow: 0.0, dirty: 0.0, spin: 0.0, pit_left: 0.0, hold_until: 0.0, from: 0.0, sized: NONE, nerve: 0.0, guard: NONE, decided: NONE, fought: 0.0,
            mu: 0.0, cla_now: 0.0, gap: FAR, behind_gap: f64::INFINITY, ahead: -1, behind: -1,
            braked: false, latched: false, pressured: false, fight: false, cover: false, how: 0.0, beside: -1,
        });
    }
    pub fn car(&mut self, i: usize) -> *mut Car { &mut self.cars[i] }
    // The setup of a car is known: work out what follows from it.
    pub fn ready(&mut self, i: usize) { let day = self.day; let c = &mut self.cars[i]; c.der = derived(&day, c); }
}

// One of the numbers of this weekend that belong to a class.
#[inline(always)]
fn of(day: &Day, c: &Car, what: usize) -> f64 { day[day::CARS + c.cls as usize * day::EACH + what] }
fn derived(day: &Day, c: &Car) -> Derived {
    let mut d = derive(&c.setup, c.k);
    d.cda *= of(day, c, day::DRAG) * c.dev[DEV_AERO];
    d.cla *= of(day, c, day::DOWNFORCE);
    d.cool *= of(day, c, day::COOLING) * c.dev[DEV_COOLING];
    d.under += of(day, c, day::BALANCE);
    d.clearance += of(day, c, day::CLEARANCE);
    d
}
#[inline(always)]
fn over75(x: f64) -> f64 { max(0.0, x - 75.0) / 25.0 }
#[inline(always)]
fn mass(c: &Car) -> f64 { c.k.mass + c.fuel * FUEL_KG }

// The race is worked on through raw pointers: two cars often change each other, and JavaScript changes both during `ask`.
type R = *mut Race;
type P = *mut Car;
#[inline(always)]
unsafe fn at(r: R, i: usize) -> P { (*r).cars.as_mut_ptr().add(i) }
#[inline(always)]
unsafe fn track(r: R) -> &'static Track { &*(*r).track }
#[inline(always)]
unsafe fn tell(r: R, c: P, kind: i32, a: f64, b: f64) { news(r as usize, if c.is_null() { -1 } else { (*c).i as i32 }, kind, a, b) }
// Gap by position at the start of the step: some cars have already moved when the next one looks.
#[inline(always)]
unsafe fn diff(r: R, a: P, b: P) -> f64 { let l = (*r).length; let x = wrap((*a).s - (*b).s, l); if x > l / 2.0 { x - l } else { x } }

// Hours at the wheel beyond the two a driver can do without tiring.
#[inline(always)]
fn worn_out(c: &Car) -> f64 { if c.crew != 0.0 { max(0.0, c.tired[c.driver as usize] - 2.0) } else { 0.0 } }

// Grip now: overall, plus how evenly the two axles share it.
unsafe fn grip(r: R, c: &mut Car, wet: f64) -> f64 {
    let day = &(*r).day;
    let turn = track(r).corners[if c.seg < 0.0 { 0 } else { c.seg as usize }].turn;
    let a = if turn < 0.0 { 0.68 } else { 0.32 }; // a right-hander leans on the left tyres
    let (kind, slick, pf, pr) = (c.tyre as usize, 1.0 - 0.40 * pow(wet, 0.65), c.setup[P_FRONT], c.setup[P_REAR]);
    let g = |i: usize, p: f64| tyre_grip(day, kind, c.T[i], c.wear[i], p, wet, slick);
    let front = a * g(0, pf) + (1.0 - a) * g(1, pf);
    let rear = a * g(2, pr) + (1.0 - a) * g(3, pr);
    let u = c.der.under + (c.fuel / TANK - 0.5) * -0.12;
    let (f, b) = (front * (1.0 - 0.10 * u), rear * (1.0 + 0.10 * u));
    let (lo, hi) = (min(f, b), max(f, b));
    c.balanceNow = f - b; // negative: understeer
    let evo = 0.985 + 0.015 * unit((*r).t / 14400.0);
    let stiff_wet = 1.0 - 0.035 * wet * c.setup[STIFFNESS] / 100.0;
    c.k.mu * c.der.mech * (0.72 * lo + 0.28 * hi) * evo * stiff_wet * (1.0 - 0.12 * c.damage) * day[day::GRIP]
}

// Speed the car intends to carry at every point up to the end of the next corner.
unsafe fn plan(r: R, c: &mut Car) {
    let t = track(r);
    let (n, ds, seg) = (t.n, t.ds, c.seg as usize);
    let (from, next) = (t.corners[seg].from, &t.corners[(seg + 1) % t.corners.len()]);
    let (m, len) = (mass(c), (next.end + n - from) % n + 1);
    let cla = c.der.cla * (1.0 - 0.35 * c.damage - 0.5 * c.floor) * (1.0 - 0.15 * c.dirty * (&(*r).day)[day::DIRTY_AIR]);
    let dn = 0.5 * RHO * cla / m;
    let q = c.ctl[CORNER] / 100.0;
    let lat = (0.925 + 0.085 * q) * (1.0 + 0.010 * c.ctl[LIMITS] / 100.0);
    // what this driver leaves on the table in corners and under braking
    let short = c.driverPace[c.driver as usize] * (1.0 + 0.6 * max(max((*r).wet[0], (*r).wet[1]), (*r).wet[2])) + 0.005 * worn_out(c);
    let lat = lat * (1.0 - short);
    let bias = clamp(1.0 - 0.35 * ((c.setup[BIAS] - 52.0 - of(&(*r).day, c, day::BIAS) - (c.fuel / TANK - 0.5) * 14.0 + (c.setup[WING] - 50.0) * 0.16) / 100.0).abs(), 0.7, 1.0);
    let fade = 1.0 - 0.32 * unit((max(c.Tbrk[0], c.Tbrk[1]) - 640.0) / 260.0);
    let pads = if c.pads < 0.15 { 0.8 } else { 1.0 };
    let stop = (0.66 + 0.34 * c.ctl[BRAKE] / 100.0) * bias * fade * pads * (1.0 - 1.5 * short);
    let wet = (*r).wet;
    let mu3 = [grip(r, c, wet[0]), grip(r, c, wet[1]), grip(r, c, wet[2])];
    let lat2 = lat * lat;
    let mut ahead = 200.0;
    let mut j = (from + len) % n;
    for _ in 0..len {
        j = if j == 0 { n - 1 } else { j - 1 };
        let p = t.points.get_unchecked(j);
        let mu = mu3[p.zone];
        let base = mu * (G * (1.0 + p.camber * 0.9 / mu));
        let up = mu * dn + mu * p.kz;
        let den = p.curve / lat2 - up;
        let vmax = if den > 1e-5 { min(110.0, (base / den).sqrt()) } else { 110.0 };
        // braking backwards from the next point, sharing the tyre with cornering
        let v2 = ahead * ahead;
        let cap = mu * (G + dn * v2);
        let used = min(0.985, p.curve * v2 / max(cap * lat * lat, 1.0));
        let dec = cap * stop * (1.0 - used * used).sqrt() + 0.5 * RHO * c.der.cda * v2 / m + p.slope;
        let reach = (v2 + 2.0 * max(1.5, dec) * ds).sqrt();
        ahead = min(vmax, reach);
        *c.plan.get_unchecked_mut(j) = ahead as f32;
    }
    c.mu = mu3[1];
    c.cla_now = cla;
}

// Chance events, judged once as the car leaves a corner.
unsafe fn judge(r: R, c: P, id: usize) {
    if (*r).sc != 0.0 || (*c).done != 0.0 { return; } // nothing counts after the finish
    let (t, w) = (track(r), &*(*r).weather);
    let corner = &t.corners[id];
    let z = (*r).wet[zone(corner.tight, t.n)];
    let fast = unit(corner.speed / 230.0);
    let q = (*c).ctl;
    let lowest = |a: &[f64; 4]| min(min(min(a[0], a[1]), a[2]), a[3]);
    let highest = |a: &[f64; 4]| max(max(max(a[0], a[1]), a[2]), a[3]);
    let cold = max(0.0, TYRES[(*c).tyre as usize].best + (&(*r).day)[day::TYRE_BEST + (*c).tyre as usize] - 28.0 - lowest(&(*c).T)) / 40.0;
    let bald = max(0.0, highest(&(*c).wear) - 0.80) / 0.20;
    let slick = if (*c).tyre as usize == WET { z * 0.35 } else { z * 2.2 };
    let close = if (*c).fight { 0.5 } else { 0.0 };
    let night = if w.dark((*r).t / 3600.0) { 0.25 } else { 0.0 };
    let push = pow(over75(q[CORNER]), 2.6) * 5.0 + pow(over75(q[BRAKE]), 2.8) * 2.0 * unit((corner.entry - corner.speed) / 120.0) + pow(over75(q[EXIT]), 2.8) * 2.4 * (1.0 - fast) + 0.15 * q[LIMITS] / 100.0;
    let p = 0.00006 + 0.0034 * push * (1.0 + 1.6 * cold + 1.6 * bald + slick + close + night + 2.0 * (*c).balanceNow.abs() * 3.0) + 0.0010 * (cold + bald + slick * slick * 0.5) * sq(0.3 + q[CORNER] / 140.0);
    let p = p * (&(*c).driverSlips)[(*c).driver as usize] * (1.0 + 0.5 * worn_out(&*c));
    (*c).fight = false;
    let name = id as f64;
    if (*c).rnd.next() < p {
        let bad = (*c).rnd.next();
        (*c).mistakes += 1.0;
        if bad < 0.72 {
            (*c).slow = 0.80;
            (*c).slowFor = 1.2 + (*c).rnd.next() * 1.5;
            for i in 0..4 { (*c).wear[i] += 0.006; }
            tell(r, c, news::SLIP, name, 0.0);
        } else if bad < 0.965 || corner.speed < 90.0 {
            (*c).slow = 0.3;
            (*c).slowFor = 5.0 + (*c).rnd.next() * 7.0;
            (*c).damage = unit((*c).damage + (*c).rnd.next() * 0.10);
            tell(r, c, news::SPIN, name, 0.0);
        } else {
            let hit = 0.25 + (*c).rnd.next() * 0.9 * (0.5 + fast);
            (*c).damage = unit((*c).damage + hit);
            (*c).slow = 0.15;
            (*c).slowFor = 12.0;
            tell(r, c, news::CRASH, name, 0.0);
            if hit > 0.5 { caution(r, (*c).damage >= 1.0); }
        }
    }
    let l = q[LIMITS] / 100.0;
    let pw = 0.10 * pow(l, 3.0) * (1.0 + if (*c).pressured { 0.4 } else { 0.0 } + z * 0.5);
    if (*c).rnd.next() < pw {
        (*c).warnings += 1.0;
        if (*c).warnings % 4.0 == 0.0 { (*c).penalty += 10.0; tell(r, c, news::LIMITS, 0.0, 0.0); }
    }
    // The dip at Eau Rouge squeezes the car. Too low or too soft and the floor hits the road.
    if corner.squeeze > 0.0012 {
        let load = (mass(&*c) * corner.squeeze + 0.5 * RHO * (*c).der.cla * 0.55) * sq((*c).v);
        let room = (*c).der.clearance - load / (*c).der.spring;
        if room < 0.0 {
            (*c).floor = clamp((*c).floor - room * 0.4, 0.0, 0.6);
            (*c).bottomed += 1.0;
            if (*c).rnd.next() < -room * 12.0 { (*c).slow = 0.85; (*c).slowFor = 1.2; }
        }
    }
}

unsafe fn caution(r: R, crash: bool) {
    if (*r).next_caution == usize::MAX || (*r).sc != 0.0 || (*r).flag != 0.0 { return; } // practice and qualifying have none
    let mut rnd = Rng(hash_digits((*r).sc_hash, ((*r).t / 600.0 + 0.5).floor() as u32));
    (*r).sc = 1.0;
    (*r).scUntil = (*r).t + 260.0 + rnd.next() * 200.0;
    for c in (*r).cars.iter_mut() { c.side = NONE; c.hold = NONE; c.cover = false; }
    tell(r, core::ptr::null_mut(), news::CAUTION, crash as i32 as f64, 0.0);
}

unsafe fn pit_stop(r: R, p: P) -> f64 {
    let mut time;
    {
        let c = &mut *p;
        let work = c.dev[DEV_PITS];
        time = 3.0 * work;
        c.stopPenalty = c.penalty;
        time += c.penalty;
        c.penalty = 0.0;
        c.stopAdd = 0.0;
        if c.wishFuel != 0.0 { c.stopAdd = clamp(c.wishFuel, 0.0, TANK - c.fuel); c.fuel += c.stopAdd; time += c.stopAdd / FUEL_RATE; }
        c.stopDriver = NONE;
        if c.wishDriver >= 0.0 && c.wishDriver != c.driver { c.driver = c.wishDriver; c.stopDriver = c.driver; time += max(0.0, DRIVER_TIME * work - c.stopAdd / FUEL_RATE); }
        c.stopTyre = c.wishTyre;
        if c.wishTyre >= 0.0 { c.tyre = c.wishTyre; c.T = [(*r).air; 4]; c.wear = [0.0; 4]; c.tyreLaps = 0.0; time += TYRE_TIME * work; }
        c.stopPads = c.wishPads;
        if c.wishPads != 0.0 { c.pads = 1.0; time += PAD_TIME * work; }
        c.stopRepair = 0.0;
        if c.wishRepair != 0.0 && (c.damage > 0.01 || c.floor > 0.01) { time += (c.damage * 150.0 + c.floor * 90.0 + 4.0) * work; c.damage *= 0.12; c.floor = 0.0; c.stopRepair = 1.0; }
        c.stopTo = [f64::NAN; 10];
        for k in 0..10 {
            let v = c.wishSetup[k];
            if v.is_nan() || PIT_TIME[k] < 0.0 || ((k == P_FRONT || k == P_REAR) && c.wishTyre < 0.0) || (v - c.setup[k]).abs() < 0.5 { continue; }
            c.stopFrom[k] = c.setup[k];
            c.stopTo[k] = v;
            c.setup[k] = v;
            time += PIT_TIME[k] * work;
        }
        c.der = derived(&(*r).day, c);
        c.stops += 1.0;
        clear_wish(c);
        c.Teng = max(80.0, c.Teng - 6.0);
        for x in &mut c.Tbrk { *x = max(180.0, *x - 150.0); }
        c.stopTime = time;
    }
    tell(r, p, news::STOP, time, 0.0);
    time
}
fn clear_wish(c: &mut Car) { c.wish = 0.0; c.wishFuel = 0.0; c.wishTyre = NONE; c.wishDriver = NONE; c.wishRepair = 0.0; c.wishPads = 0.0; c.wishSetup = [f64::NAN; 10]; }

unsafe fn sc_lead(r: R) -> i32 {
    for x in 0..(*r).cars.len() { let i = (*r).order[x] as usize; let c = at(r, i); if (*c).out_ == 0.0 && (*c).pit == 0.0 { return i as i32; } }
    -1
}

pub unsafe fn tick(r: R) {
    let tr = track(r);
    let (n, ds, l, t) = (tr.n, tr.ds, (*r).length, (*r).t);
    if (*r).step % SLOW == 0.0 { slow_tick(r); }
    let count = (*r).cars.len();
    // who is directly ahead on the road; the last order is nearly right already
    let road = &mut (*r).road;
    for i in 0..count { let c = at(r, i); if (*c).out_ == 0.0 && (*c).pit == 0.0 { (*c).s = wrap((*c).d, l); } }
    if road.len() != (*r).cars.iter().filter(|c| c.out_ == 0.0 && c.pit == 0.0).count() || road.iter().any(|i| { let c = &(&(*r).cars)[*i as usize]; c.out_ != 0.0 || c.pit != 0.0 }) {
        road.clear();
        for i in 0..count { let c = at(r, i); if (*c).out_ == 0.0 && (*c).pit == 0.0 { road.push(i as u8); } }
    }
    for x in 1..road.len() {
        let i = road[x];
        let s = (*at(r, i as usize)).s;
        let mut y = x;
        while y > 0 { let j = road[y - 1]; let o = (*at(r, j as usize)).s; if o > s || (o == s && j < i) { break; } road[y] = j; y -= 1; }
        road[y] = i;
    }
    let len = road.len();
    for x in 0..len {
        let i = road[x] as usize;
        let c = at(r, i);
        if len > 1 {
            let ai = road[if x == 0 { len - 1 } else { x - 1 }] as usize;
            let a = at(r, ai);
            (*c).ahead = ai as i32;
            (*c).gap = rem_gap((*a).s - (*c).s, l);
            (*a).behind_gap = (*c).gap;
            (*a).behind = i as i32;
        } else { (*c).ahead = -1; (*c).gap = FAR; }
    }
    for i in 0..count { (*at(r, i)).beside = -1; }
    for i in 0..count { let c = at(r, i); if (*c).side >= 0.0 { (*at(r, (*c).side as usize)).beside = i as i32; } }
    for i in 0..count {
        let c = at(r, i);
        if (*c).out_ != 0.0 { continue; }
        if (*c).pit != 0.0 { pit_tick(r, c); continue; }
        drive(r, c, tr, n, ds, l, t);
    }
    (*r).step += 1.0;
    (*r).t = (*r).step * DT;
}
#[inline(always)]
fn rem_gap(x: f64, l: f64) -> f64 { let y = x + l; if y >= l { y - l } else { y } }

#[inline(always)]
unsafe fn drive(r: R, c: P, tr: &'static Track, n: usize, ds: f64, l: f64, t: f64) {
    let j = ((*c).s / ds) as usize % n;
    let seg = tr.seg[j] as usize;
    let corner = &tr.corners[seg];
    if seg as f64 != (*c).seg {
        if (*c).seg >= 0.0 { judge(r, c, (*c).seg as usize); }
        (*c).seg = seg as f64;
        (*c).braked = false;
        (*c).latched = false;
        if (*c).done == 0.0 && ((*c).damage >= 1.0 || (*c).fuel <= 0.0) { retire(r, c, if (*c).fuel <= 0.0 { NO_FUEL } else { DAMAGE }); return; }
        if (*c).done == 0.0 { ask(r as usize, (*c).i as i32); }
        (*c).pressured = (*c).behind_gap < 28.0 && (*c).behind >= 0 && (*at(r, (*c).behind as usize)).d - (*c).d > -200.0;
        plan(r, &mut *c);
    }
    if !(*c).latched && tr.after[j] { (*c).latched = true; (*c).out_exit = (*c).ctl[EXIT]; (*c).out_engine = (*c).ctl[ENGINE]; }
    let mut v = (*c).v;
    let (m, open) = (mass(&*c), tr.open[j]);
    let look = (*c).s + v * DT;
    let pj = (look / ds).floor();
    let pf = look / ds - pj;
    let pj = pj as usize;
    let mut target = (&(*c).plan)[pj % n] as f64 * (1.0 - pf) + (&(*c).plan)[(pj + 1) % n] as f64 * pf;
    // racing other cars
    let gap = (*c).gap;
    let a: P = if (*c).ahead >= 0 { at(r, (*c).ahead as usize) } else { core::ptr::null_mut() };
    (*c).tow = 0.0;
    (*c).dirty = 0.0;
    if !a.is_null() && gap < 110.0 {
        (*c).tow = if gap > LEN * 0.8 { (1.0 - gap / 110.0) * unit((*a).v / 50.0) } else { 0.0 };
        (*c).dirty = if open { 0.0 } else { unit(1.0 - gap / 45.0) };
        duel(r, c, a, gap, j, corner);
        v = (*c).v; // a car that cannot pass has slowed down to follow
    }
    if (*c).side >= 0.0 {
        let b = at(r, (*c).side as usize);
        let x = diff(r, c, b);
        if (*b).out_ != 0.0 || (*b).pit != 0.0 || x < -60.0 || (x < -LEN - 1.5 && v < (*b).v) { (*c).side = NONE; }
        else if x > LEN + 0.6 { overtaken(r, c, b, seg); }
        else if (*c).decided != (*c).seg && turned(j, corner, n) { turn_in(r, c, b, corner); }
    }
    // side by side, or covering the inside: the inside line gets to the apex first, the outside line gets away better
    let mut away = 1.0;
    if (*r).sc == 0.0 {
        let lane = if (*c).side >= 0.0 { (*c).lane } else if (*c).beside >= 0 { -(*at(r, (*c).beside as usize)).lane } else if (*c).cover && (*c).guard == (*c).seg { sign(corner.turn) } else { 0.0 };
        if lane != 0.0 {
            let inside = lane * corner.turn > 0.0;
            if !turned(j, corner, n) { if inside && (*c).side >= 0.0 { target *= 1.0 + 0.03 * (*c).ctl[ATTACK] / 100.0; } } // brakes late to get there
            else if (j + n - corner.start) % n < (corner.tight + n - corner.start) % n { target *= if inside { INSIDE_IN } else { OUTSIDE_IN }; }
            else { target *= if inside { INSIDE_OUT } else { OUTSIDE_OUT }; if inside { away = AWAY; } }
        }
    }
    if (*c).hold >= 0.0 {
        let b = at(r, (*c).hold as usize);
        let x = diff(r, b, c);
        if (*b).out_ != 0.0 || (*b).pit != 0.0 || x > LEN + 4.0 || x < -40.0 || t > (*c).hold_until { (*c).hold = NONE; } else { target = min(target, (*b).v * if x > 0.0 { 0.985 } else { 0.93 }); }
    }
    if (*c).slowFor > 0.0 {
        (*c).slowFor -= DT;
        target = min(min(target, max(9.0, v * (1.0 - 0.25 * DT * (1.0 / (*c).slow)))), max(9.0, (&(*c).plan)[pj % n] as f64 * (*c).slow));
    }
    if (*r).sc != 0.0 {
        let free = (*c).i as i32 != sc_lead(r);
        target = min(target, if free { if gap < 13.0 { (*a).v * 0.97 } else if gap < 40.0 { 36.0 } else { 52.0 } } else { 30.0 });
    }
    if (*c).done != 0.0 { target = min(target, 45.0); }
    // drive
    let drag = (0.5 * RHO * (*c).der.cda * (1.0 + 0.25 * (*c).damage) * (1.0 - TOW * (*c).tow * (&(*r).day)[day::SLIPSTREAM]) * v * v + 0.014 * m * G) / m + tr.points[j].slope;
    let cap = (*c).mu * (G + 0.5 * RHO * (*c).cla_now * v * v / m);
    let ay = tr.k[j].abs() * v * v;
    let used = min(0.99, ay / (cap * 1.02));
    let (mut ax, mode, mut pw);
    pw = 0.0;
    if v > target + 0.02 {
        ax = max((target - v) / DT, -cap * (1.0 - used * used).sqrt() * 1.02 - drag);
        mode = if ax < -drag - 0.6 { 2 } else { 1 };
    } else {
        let li = (*c).ctl[LIFT];
        let mut coast = false;
        if li > 0.0 && (*r).sc == 0.0 {
            let left = ((corner.tight + n - j) % n) as f64 * ds;
            if left < 900.0 { let lj = (j + (min(li, left) / ds + 0.5) as usize) % n; coast = ((&(*c).plan)[lj] as f64) < v - 0.5; }
        }
        if coast { ax = -drag - 0.45; mode = 1; } else {
            let e = (*c).out_exit / 100.0;
            let hot = 1.0 - 0.30 * unit(((*c).Teng - 104.0) / 16.0);
            let gear = if v < 62.0 { 1.0 - (1.0 - (*c).der.low_gear) * unit((62.0 - v) / 34.0) } else { 1.0 };
            let p = (*c).k.power * (0.80 + 0.20 * (*c).out_engine / 100.0) * hot * (0.92 + 0.08 * (*c).engine) * gear * (1.0 - 0.0011 * max(0.0, (*r).air - 15.0)) * of(&(*r).day, &*c, day::POWER) * (*c).dev[DEV_ENGINE];
            let grip = cap * 0.60 * (0.74 + 0.28 * e) * (1.0 - used * used).sqrt();
            let want = p / max(v, 8.0) / m;
            (*c).spin = if want > grip { e } else { 0.0 };
            ax = min(want, grip) * away - drag;
            if v > (*c).der.vmax && ax > 0.0 { ax = 0.0; }
            if v + ax * DT > target { ax = (target - v) / DT; }
            mode = 0;
            pw = max(0.0, (ax + drag) * m * v);
        }
    }
    (*c).v = max(4.0, v + ax * DT);
    let mut go = (v + (*c).v) / 2.0 * DT;
    if (*r).sc != 0.0 && !a.is_null() && !((*a).slowFor > 0.0) && gap < go + LEN + 2.0 {
        // nobody passes behind the safety car
        (*c).v = max(4.0, min((*c).v, (*a).v * if gap < LEN + 1.0 { 0.9 } else { 1.0 }));
        go = min(go, if gap < LEN { gap * 0.5 } else { gap - LEN + 0.4 });
    }
    (*c).d += go;
    (*c).mode = mode as f64;
    // energy bookkeeping for the slow update
    (*c).pw += pw;
    if mode == 2 { (*c).bw += -(ax + drag) * m * v; }
    let along = if mode == 2 { ax + drag } else if mode == 0 { pw / m / max(v, 8.0) * 0.75 } else { 0.0 };
    let load = min(1.15, hypot(ay, along) / max(cap, 1.0));
    let rub = (0.10 * sq(load) + 0.90 * pow(load, 6.0)) * v * (G + 0.5 * RHO * (*c).cla_now * v * v / m);
    let sgn = sign(tr.k[j]) * min(1.0, ay / 6.0);
    let slip = if (*c).spin != 0.0 && mode == 0 { 1.0 + 1.1 * max(0.0, (*c).spin - 0.6) } else { 1.0 };
    let lock = if mode == 2 { 1.0 + 0.9 * max(0.0, (*c).ctl[BRAKE] / 100.0 - 0.75) } else { 1.0 };
    let fr = if mode == 2 { 0.60 + ((*c).setup[BIAS] - 52.0) / 250.0 } else if mode == 0 && ay < 8.0 { 0.30 } else { 0.5 - clamp((*c).balanceNow * 1.2, -0.12, 0.12) };
    let lft = 0.5 - 0.23 * sgn; // k > 0 turns left and loads the right side
    let h = &mut (*c).heat;
    h[0] += rub * fr * lft * lock;
    h[1] += rub * fr * (1.0 - lft) * lock;
    h[2] += rub * (1.0 - fr) * lft * slip;
    h[3] += rub * (1.0 - fr) * (1.0 - lft) * slip;
    // laps, pits
    let nj = (wrap((*c).d, l) / ds) as usize % n;
    if nj < j && (*c).d > 0.0 { new_lap(r, c); }
    if (*c).wish != 0.0 && j < tr.entry && nj >= tr.entry && (*c).done == 0.0 && !((*r).flag != 0.0 && (*c).lap >= 0.0) { (*c).pit = 1.0; (*c).side = NONE; (*c).hold = NONE; }
}

// Is the car past the point where it turns into this corner?
#[inline(always)]
fn turned(j: usize, corner: &Corner, n: usize) -> bool { (j + n - corner.start) % n < n / 2 }

// How far alongside `a` the car will be when it turns in: 0 is its nose at the other's tail, 1 is level, 2 or more is clear ahead.
// From the gap, the difference in speed, the slipstream and the road left; braking then shrinks the distance between them.
#[inline(always)]
unsafe fn overlap(r: R, c: P, a: P, gap: f64, corner: &Corner, room: f64) -> f64 {
    let v = (*c).v;
    let slow = min(v, corner.speed / 3.6 * 1.08);
    let run = max(0.0, room - (v * v - slow * slow) / 36.0) / max(v, 10.0);
    let pull = 0.5 * RHO * (*c).der.cda * TOW * (*c).tow * (&(*r).day)[day::SLIPSTREAM] * v * v / mass(&*c);
    let x = clamp(v - (*a).v, -15.0, 15.0) * run + 0.3 * pull * sq(min(run, 4.0)) - gap;
    if x > LEN + 0.6 { 3.0 } else { 1.0 + x * slow / max(v, 10.0) / LEN }
}

// Following, slipstreaming, sizing up a pass and pulling out for it.
#[inline(always)]
unsafe fn duel(r: R, c: P, a: P, gap: f64, j: usize, corner: &Corner) {
    let (v, l, tr) = ((*c).v, (*r).length, track(r));
    let (me, them) = ((*c).i as f64, (*a).i as f64);
    if (*r).sc != 0.0 { if gap < 7.0 { (*c).v = min((*c).v, (*a).v); } return; }
    if (*c).side == them || (*a).side == me || (*c).hold == them || (*a).hold == me { return; } // a car that has the corner does not wait for the one giving way
    let lapping = (*c).d - (*a).d > l * 0.5 || ((*c).cls == HYPERCAR && (*a).cls != HYPERCAR);
    let near = LEN + 0.6 + 0.10 * v;
    let follow = |c: P, a: P| if gap < near { (*c).v = min(v, (*a).v * if gap < LEN + 1.0 { 0.96 } else { 0.997 }); };
    if (*c).stay != 0.0 { follow(c, a); return; } // practice: follows without passing
    if gap < near + 14.0 && (*a).slowFor > 0.0 && (*a).v < v - 6.0 { pull_out(r, c, them, if (*c).lane != 0.0 { (*c).lane } else { 1.0 }, 0.0); (*c).decided = (*c).seg; return; } // drives round a car in trouble
    if gap < near + 0.16 * v + 12.0 && !turned(j, corner, tr.n) {
        let (attack, inner) = ((*c).ctl[ATTACK] / 100.0, sign(corner.turn));
        if (*c).sized != (*c).seg { (*c).sized = (*c).seg; (*c).nerve = (*c).rnd.next() * 0.3 - 0.15; }
        // the car ahead may move once, to cover the inside
        if !lapping && (*a).guard != (*c).seg && (*a).side < 0.0 && (*a).beside < 0 && (*a).seg == (*c).seg { (*a).guard = (*c).seg; (*a).cover = corner.passing > 10.0 && (*a).rnd.next() * 100.0 < (*a).ctl[DEFEND]; }
        let room = ((corner.start + tr.n - j) % tr.n) as f64 * tr.ds;
        let o = overlap(r, c, a, gap, corner, room);
        let late = if corner.entry - corner.speed > 40.0 { (0.5 + 2.5 * attack) / LEN } else { 0.0 };
        // how far alongside is enough: half a car on the inside, level on the outside, more where the corner does not suit it
        let unfit = if lapping { 0.0 } else { 0.6 * (1.0 - min(1.0, corner.passing / 40.0)) } + (*c).nerve - 0.5 * (attack - 0.5);
        let (mut inside, mut outside) = if lapping { (o + late - 0.2, o - 0.3) } else { (o + late - 0.5 - unfit, o - 1.0 - unfit) };
        if o >= 2.0 { inside = max(inside, 0.1); outside = max(outside, 0.1); }
        // the driver's own preference: at 1 the outside and at 100 the inside has to look much better than usual
        let taste = ((*c).ctl[LINE] - 50.0) / 50.0;
        if !lapping { inside -= 0.6 * max(0.0, taste); outside -= 0.6 * max(0.0, -taste); }
        // room on each side: a third car or a covered inside closes it
        if !lapping && (*a).cover && (*a).guard == (*c).seg { inside = -1.0; }
        if (*a).side >= 0.0 { if !lapping { inside = -1.0; outside = -1.0; } else if (*a).lane * inner > 0.0 { outside = -1.0; } else { inside = -1.0; } }
        if (*a).beside >= 0 && (*a).beside != (*c).i as i32 { if !lapping { inside = -1.0; outside = -1.0; } else if (*at(r, (*a).beside as usize)).lane * inner > 0.0 { inside = -1.0; } else { outside = -1.0; } }
        if (*c).side >= 0.0 { if diff(r, c, at(r, (*c).side as usize)) <= 0.0 { inside = -1.0; outside = -1.0; } else if (*c).lane * inner > 0.0 { outside = -1.0; } else { inside = -1.0; } } // still beside another car: stays on its side
        if gap < near + 0.16 * v && (inside >= 0.0 || outside >= 0.0) {
            // the outside of this corner is the inside of the next one if that turns the other way soon
            let next = &tr.corners[((*c).seg as usize + 1) % tr.corners.len()];
            let flips = next.turn * corner.turn < 0.0 && (next.start + tr.n - corner.end) % tr.n < (150.0 / tr.ds) as usize;
            let wide = outside + 0.7 * taste + if flips { 0.25 } else { 0.0 };
            let lane = if outside < 0.0 || (inside >= 0.0 && inside >= wide) { inner } else { -inner };
            pull_out(r, c, them, lane, 0.0);
            return;
        }
    }
    follow(c, a);
    if gap < near && corner.passing < 12.0 { (*c).stuck += DT; }
}

// Two cars turn in side by side. How far each is alongside decides who has to give way; close to level, nobody does and they go round together.
unsafe fn turn_in(r: R, c: P, a: P, corner: &Corner) {
    (*c).decided = (*c).seg;
    (*c).fight = true;
    (*a).fight = true;
    let inside = (*c).lane * corner.turn > 0.0;
    let lapping = (*c).d - (*a).d > (*r).length * 0.5 || ((*c).cls == HYPERCAR && (*a).cls != HYPERCAR);
    let (at, de) = ((*c).ctl[ATTACK] / 100.0, (*a).ctl[DEFEND] / 100.0);
    let x = diff(r, c, a) / LEN; // ahead of the other by this many cars
    let flat = corner.passing < 10.0 && corner.speed > 150.0; // no room for two
    if (*c).how == 0.0 { (*c).fought = (*c).seg; }
    let judge = (*c).rnd.next() * 0.2 - 0.1;
    // the inside car needs to be half alongside, the outside car level; pushing harder means giving up a little later
    let (lose, win) = if lapping { (-0.8, -0.8) } else if flat { (0.0, 0.0) } else if inside { (-0.5 - 0.3 * (at - 0.5), 0.0 + 0.4 * (de - 0.5)) } else { (0.0 - 0.4 * (at - 0.5), 0.5 + 0.3 * (de - 0.5)) };
    let x = x + judge;
    if !lapping && (*c).done == 0.0 && (*a).done == 0.0 {
        let tight = x > lose - 0.15 && x < win + 0.15;
        if (*c).rnd.next() < (0.004 + 0.035 * at * de + 0.12 * max(0.0, at - 0.8)) * if tight { 2.5 } else { 1.0 } {
            let h1 = (*c).rnd.next() * (*c).rnd.next() * 0.35;
            let h2 = (*c).rnd.next() * (*c).rnd.next() * 0.35;
            (*c).damage = unit((*c).damage + h1);
            (*a).damage = unit((*a).damage + h2);
            tell(r, c, news::CONTACT, (*a).i as f64, (*c).seg);
            if (*c).rnd.next() < 0.35 * at { (*c).penalty += 10.0; tell(r, c, news::CONTACT_PENALTY, 0.0, 0.0); }
            if h1 + h2 > 0.42 { caution(r, false); }
        }
    }
    if x >= win { (*a).hold = (*c).i as f64; (*a).hold_until = (*r).t + 9.0; if (*c).how == 0.0 { (*c).how = if inside { 1.0 } else { 2.0 }; } }
    else if x < lose { (*c).side = NONE; (*c).hold = (*a).i as f64; (*c).hold_until = (*r).t + 6.0; }
    else if (*c).how == 0.0 { (*c).how = if inside { 1.0 } else { 2.0 }; }
}

unsafe fn overtaken(r: R, c: P, a: P, seg: usize) {
    (*c).side = NONE;
    if (*a).hold != (*c).i as f64 { (*a).hold = (*c).i as f64; (*a).hold_until = (*r).t + 3.0; }
    if ((*c).d - (*a).d).abs() > (*r).length * 0.5 || (*c).cls != (*a).cls || (*c).done != 0.0 || (*a).done != 0.0 { return; }
    (*c).passes += 1.0;
    (*a).passed += 1.0;
    (*r).passFrom = (*c).from;
    (*r).passEnd = (*c).s;
    (*r).passCorner = if (*c).how != 0.0 { (*c).fought } else { seg as f64 };
    (*r).passHow = (*c).how;
    tell(r, c, news::PASS, (*a).i as f64, ((*a).slowFor > 0.0 || (*a).damage > 0.3) as i32 as f64);
}

// Starts a pass on one side of the road, left 1 or right -1, and keeps to it until the pass is over.
// In a pack the car may already be half past another one: that pass counts now.
unsafe fn pull_out(r: R, c: P, them: f64, lane: f64, how: f64) {
    if (*c).side >= 0.0 && (*c).side != them { let b = at(r, (*c).side as usize); if diff(r, c, b) > 0.0 { overtaken(r, c, b, (*c).seg as usize); } }
    (*c).side = them;
    (*c).lane = lane;
    (*c).how = how;
    (*c).decided = NONE;
    (*c).from = (*c).s;
}

// pit: 1 driving in, 2 standing, 3 driving out
unsafe fn pit_tick(r: R, c: P) {
    let (tr, l) = (track(r), (*r).length);
    let was = wrap((*c).d, l);
    if (*c).pit == 2.0 {
        (*c).pit_left -= DT;
        (*c).v = 0.0;
        if (*c).pit_left <= 0.0 { (*c).pit = 3.0; }
        for x in &mut (*c).T { *x = max((*r).air, *x - 0.02); }
        return;
    }
    (*c).v = PIT_SPEED;
    (*c).d += (*c).v * DT;
    let s = wrap((*c).d, l);
    (*c).s = s;
    let stop = tr.stop as f64 * tr.ds;
    if (*c).pit == 1.0 && s >= stop && was < stop { (*c).pit = 2.0; (*c).pit_left = pit_stop(r, c); }
    if s < was { new_lap(r, c); }
    if (*c).pit == 3.0 && s >= tr.exit as f64 * tr.ds && s < tr.n as f64 * tr.ds / 2.0 { (*c).pit = 0.0; (*c).v = PIT_SPEED + 6.0; (*c).seg = NONE; }
}

unsafe fn new_lap(r: R, c: P) {
    (*c).lap += 1.0;
    if (*c).lap > 1.0 || (*c).d > (*r).length * 0.5 {
        let time = (((*r).t - (*c).lapStart) * 100.0 + 0.5).floor() / 100.0;
        (*c).last = time;
        (*c).tyreLaps += 1.0;
        if (*c).best == 0.0 || time < (*c).best { (*c).best = time; }
        tell(r, c, news::LAP, time, 0.0);
    }
    (*c).lapStart = (*r).t;
    if (*r).flag != 0.0 { if (*c).done == 0.0 { (*c).done = (*r).t; (*c).status = FINISHED; } } else if (*c).lap > (*r).laps || ((*r).t >= (*r).duration && c == lead(r)) {
        (*r).flag = 1.0;
        (*c).done = (*r).t;
        (*c).status = FINISHED;
        tell(r, core::ptr::null_mut(), news::FLAG, 0.0, 0.0);
    }
}
unsafe fn lead(r: R) -> P {
    let mut a: P = core::ptr::null_mut();
    for i in 0..(*r).cars.len() { let b = at(r, i); if (*b).out_ == 0.0 && (a.is_null() || (*b).d > (*a).d) { a = b; } }
    a
}
unsafe fn retire(r: R, c: P, why: f64) {
    (*c).out_ = 1.0;
    (*c).status = why;
    tell(r, c, news::OUT, why, 0.0);
    // A practice run has no cautions at all.
    if (*c).done == 0.0 && (*r).next_caution != usize::MAX && why != DAMAGE && (*c).rnd.next() < 0.5 { caution(r, true); }
}
pub unsafe fn quiet(r: R) { (*r).next_caution = usize::MAX; }

// Running order. After the flag the comparison is not always consistent, so this sorts exactly as the original did.
fn compare(a: &Car, b: &Car) -> f64 {
    if a.done != 0.0 && b.done != 0.0 { let x = b.lap - a.lap; return if x != 0.0 { x } else { a.done - b.done }; }
    let x = (if b.out_ != 0.0 { -1e9 } else { 0.0 }) - (if a.out_ != 0.0 { -1e9 } else { 0.0 });
    if x != 0.0 { x } else { b.d - a.d }
}
unsafe fn sort_order(r: R) {
    let n = (*r).cars.len();
    let mut o = [0usize; MAX_CARS];
    for i in 0..n { o[i] = i; }
    let cmp = |a: usize, b: usize| compare(&*at(r, a), &*at(r, b));
    if n > 1 {
        let mut run = 2;
        let down = cmp(o[1], o[0]) < 0.0;
        while run < n { let x = cmp(o[run], o[run - 1]); if down != (x < 0.0) { break; } run += 1; }
        if down { o[..run].reverse(); }
        for i in run..n {
            let p = o[i];
            let (mut lo, mut hi) = (0, i);
            while lo < hi { let mid = lo + (hi - lo) / 2; if cmp(p, o[mid]) < 0.0 { hi = mid; } else { lo = mid + 1; } }
            o.copy_within(lo..i, lo + 1);
            o[lo] = p;
        }
    }
    let mut seen = [0.0; 2];
    for i in 0..n { let c = at(r, o[i]); (*r).order[i] = o[i] as f64; seen[(*c).cls as usize] += 1.0; (*r).place[o[i]] = seen[(*c).cls as usize]; }
}

unsafe fn slow_tick(r: R) {
    let (w, h, dt) = (&*(*r).weather, (*r).t / 3600.0, DT * SLOW);
    (*r).air = w.air(h);
    (*r).ground = w.ground(h);
    if (*r).fixed_wet.is_nan() {
        for z in 0..3 {
            let (mm, x) = (w.rain(h, z as f64), (*r).wet[z]);
            (*r).wet[z] = unit(x + if mm > 0.05 { (unit(0.25 + mm / 5.0) - x) * dt / 260.0 * (1.0 + mm / 3.0) } else { -(0.0006 + max(0.0, (*r).ground - 8.0) * 0.000035) * dt * (0.5 + x) * (&(*r).day)[day::DRYING] });
        }
    }
    if (*r).sc != 0.0 && (*r).t > (*r).scUntil { (*r).sc = 0.0; tell(r, core::ptr::null_mut(), news::GREEN, 0.0, 0.0); }
    if (*r).next_caution < (*r).cautions.len() && (*r).t > (&(*r).cautions)[(*r).next_caution] { (*r).next_caution += 1; caution(r, false); }
    sort_order(r);
    let (air, ground, tr, l) = ((*r).air, (*r).ground, track(r), (*r).length);
    let day = &(*r).day;
    for i in 0..(*r).cars.len() {
        let p = at(r, i);
        {
            let c = &mut *p;
            if c.crew != 0.0 && c.out_ == 0.0 && c.done == 0.0 && (*r).t > 0.0 {
                for d in 0..3 { if d as f64 == c.driver { c.driven[d] += dt / 3600.0; c.tired[d] += dt / 3600.0; } else { c.tired[d] = max(0.0, c.tired[d] - dt / 3600.0); } }
            }
            if c.out_ != 0.0 || c.pit != 0.0 { c.heat = [0.0; 4]; c.pw = 0.0; c.bw = 0.0; continue; }
            let (pw, v) = (c.pw / SLOW, c.v);
            let z = (*r).wet[zone((wrap(c.d, l) / tr.ds) as usize, tr.n)];
            let tyre = c.tyre as usize;
            let (kind, wet) = (&TYRES[tyre], c.tyre as usize == WET);
            let stiff = 0.93 + 0.14 * c.setup[STIFFNESS] / 100.0;
            let cool = (0.0072 + 0.00011 * v) * (1.0 + 2.2 * z) * if wet { 0.85 } else { 1.0 };
            for i in 0..4 {
                let q = c.heat[i] / SLOW;
                let soft = 1.0 + (50.0 - c.setup[if i < 2 { P_FRONT } else { P_REAR }]) / 100.0 * 0.35;
                c.T[i] += (q * 0.0182 * c.k.heat * soft * day[day::TYRE_HEAT] + (air * 0.45 + ground * 0.55 - c.T[i]) * cool) * dt;
                let over = max(0.0, c.T[i] - (kind.best + day[day::TYRE_BEST + tyre]) - 6.0) / 14.0;
                let hot = if over > 0.0 { pow(over, 1.6) } else { 0.0 };
                c.wear[i] = min(1.0, c.wear[i] + q * 2.95e-6 * c.k.wear * kind.wear * soft * stiff * (1.0 + hot) * if wet { 1.0 + 4.5 * unit(1.0 - z * 4.0) } else { 1.0 - 0.6 * z } * dt * day[day::TYRE_WEAR + tyre] * c.dev[DEV_TYRES]);
                c.heat[i] = 0.0;
            }
            c.Teng += (pw / c.k.power * 0.62 - (c.Teng - air) * 0.0062 * c.der.cool * (0.35 + v / 75.0) * (1.0 - 0.38 * c.tow * day[day::TRAFFIC_HEAT])) * dt;
            let lo = if c.pw > 0.0 { 0.30 + 1.9 * pow(c.out_engine / 100.0, 4.0) } else { 0.1 };
            c.engine = unit(c.engine - (lo * 3.3e-6 + max(0.0, c.Teng - 106.0) * 1.1e-6 * 6.0) * dt * of(day, c, day::ENGINE_WEAR) / c.dev[DEV_COOLING]);
        }
        if (*p).done == 0.0 && (*p).engine < 0.62 && (*p).rnd.next() < (0.62 - (*p).engine) * 0.0012 * dt { retire(r, p, ENGINE_GONE); continue; }
        let c = &mut *p;
        let (pw, bw, v) = (c.pw / SLOW, c.bw / SLOW * c.k.brake, c.v);
        let hot = bw * of(day, c, day::BRAKE_HEAT);
        let bf = clamp(0.62 + (c.setup[BIAS] - 52.0) / 160.0, 0.3, 0.9);
        c.Tbrk[0] += (hot * bf * 1.15e-4 - (c.Tbrk[0] - air) * 0.030 * c.der.ducts * (0.3 + v / 70.0)) * dt;
        c.Tbrk[1] += (hot * (1.0 - bf) * 1.65e-4 - (c.Tbrk[1] - air) * 0.030 * c.der.ducts * (0.3 + v / 70.0)) * dt;
        c.pads = max(0.0, c.pads - bw * 6.5e-11 * (1.0 + max(0.0, max(c.Tbrk[0], c.Tbrk[1]) - 560.0) / 160.0) * dt * of(day, c, day::PAD_WEAR));
        let f = pw * dt / 9.0e6 * of(day, c, day::FUEL) * c.dev[DEV_FUEL];
        c.fuel = max(0.0, c.fuel - f);
        c.fuelUsed += f;
        if c.fuel <= 0.0 { c.slow = 0.35; c.slowFor = 2.0; if c.d > 0.0 && c.wish == 0.0 { clear_wish(c); c.wish = 1.0; c.wishFuel = 60.0; } }
        c.pw = 0.0;
        c.bw = 0.0;
    }
}

pub unsafe fn advance(r: R, steps: f64) {
    let end = (*r).step + steps;
    while (*r).step < end && (*r).finished == 0.0 {
        tick(r);
        if (*r).flag != 0.0 && (*r).flagAt == 0.0 { (*r).flagAt = (*r).t; }
        if (*r).step % 50.0 == 0.0 && ((*r).cars.iter().all(|c| c.out_ != 0.0 || c.done != 0.0) || ((*r).flag != 0.0 && (*r).t > (*r).flagAt + 400.0)) { (*r).finished = 1.0; }
    }
}
