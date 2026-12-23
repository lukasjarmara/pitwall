use crate::math::*;

pub const TANK: f64 = 110.0;
pub const FUEL_KG: f64 = 0.745;
pub const RHO: f64 = 1.16;
pub const G: f64 = 9.81;
pub const LEN: f64 = 4.7;
pub const PIT_SPEED: f64 = 60.0 / 3.6;
pub const FUEL_RATE: f64 = 2.7;
pub const TYRE_TIME: f64 = 13.0;
pub const PAD_TIME: f64 = 35.0;
pub const DRIVER_TIME: f64 = 20.0; // while refuelling, so it only costs what it takes longer than that

// What a team developed, as factors. The order is the one in sim/car.js.
pub const DEV_ENGINE: usize = 0;
pub const DEV_AERO: usize = 1;
pub const DEV_COOLING: usize = 2;
pub const DEV_TYRES: usize = 3;
pub const DEV_FUEL: usize = 4;
pub const DEV_PITS: usize = 5;


// Setup sliders and controls, in the order JavaScript sends them.
pub const WING: usize = 0;
pub const GEARING: usize = 1;
pub const BIAS: usize = 2;
pub const BALANCE: usize = 3;
pub const STIFFNESS: usize = 4;
pub const RIDE: usize = 5;
pub const P_FRONT: usize = 6;
pub const P_REAR: usize = 7;
pub const RADIATOR: usize = 8;
pub const DUCTS: usize = 9;
// Seconds in the pits to change each one; below zero means it is fixed for the race.
pub const PIT_TIME: [f64; 10] = [7.0, -1.0, 0.0, 6.0, 10.0, -1.0, 0.0, 0.0, 5.0, 5.0];
pub const LIFT: usize = 0;
pub const BRAKE: usize = 1;
pub const CORNER: usize = 2;
pub const EXIT: usize = 3;
pub const ENGINE: usize = 4;
pub const LIMITS: usize = 5;
pub const ATTACK: usize = 6;
pub const DEFEND: usize = 7;
pub const LINE: usize = 8;

pub struct Tyre { pub best: f64, pub grip: f64, pub wear: f64 }
pub const WET: usize = 3;
pub static TYRES: [Tyre; 4] = [
    Tyre { best: 84.0, grip: 1.022, wear: 1.75 },
    Tyre { best: 91.0, grip: 1.0, wear: 1.0 },
    Tyre { best: 98.0, grip: 0.983, wear: 0.62 },
    Tyre { best: 62.0, grip: 0.9, wear: 1.0 },
];

pub struct Class { pub mass: f64, pub power: f64, pub mu: f64, pub cla: f64, pub cda: f64, pub vmax: f64, pub heat: f64, pub wear: f64, pub brake: f64, pub spring: f64 }
pub const HYPERCAR: f64 = 1.0;
pub static CLASSES: [Class; 2] = [
    Class { mass: 1385.0, power: 402e3, mu: 1.60, cla: 1.0, cda: 1.0, vmax: 0.0, heat: 1.0, wear: 1.0, brake: 1.0, spring: 1.0 },
    Class { mass: 1110.0, power: 500e3, mu: 1.66, cla: 1.32, cda: 0.98, vmax: 48.0, heat: 0.86, wear: 0.80, brake: 0.95, spring: 1.35 },
];

// Numbers that follow from the setup alone.
#[derive(Clone, Copy, Default)]
pub struct Derived { pub cda: f64, pub cla: f64, pub vmax: f64, pub low_gear: f64, pub mech: f64, pub under: f64, pub clearance: f64, pub spring: f64, pub cool: f64, pub ducts: f64 }
pub fn derive(s: &[f64; 10], k: &Class) -> Derived {
    let (w, st, rh, rad, du) = (s[WING] / 100.0, s[STIFFNESS] / 100.0, s[RIDE] / 100.0, s[RADIATOR] / 100.0, s[DUCTS] / 100.0);
    Derived {
        cda: k.cda * (0.95 + 0.30 * w + 0.36 * pow(w, 2.4) + 0.055 * pow(rad, 1.4) + 0.03 * pow(du, 1.4) + 0.035 * rh),
        cla: k.cla * (2.05 + 1.95 * pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st),
        vmax: (246.0 + k.vmax + 0.46 * s[GEARING]) / 3.6,
        low_gear: 1.0 - 0.10 * (s[GEARING] / 100.0),
        mech: 1.0 - 0.022 * pow(st, 1.5),
        under: (s[BALANCE] - 50.0) / 100.0 + (w - 0.5) * 0.35, // above 0 the front gives up first, below 0 the rear
        clearance: 0.021 + 0.036 * rh,
        spring: 260e3 * k.spring * (0.7 + 0.8 * st),
        cool: 0.55 + 0.75 * rad,
        ducts: 0.42 + 0.8 * du,
    }
}

// How this weekend differs from the simulator, in the order sim/day.js lists it. Factors are 1 and shifts are 0 when it does not.
pub mod day {
    pub const GRIP: usize = 0;
    pub const TYRE_GRIP: usize = 1; // one for each kind of tyre
    pub const TYRE_WEAR: usize = 5;
    pub const TYRE_BEST: usize = 9; // shift
    pub const DROP: usize = 13;
    pub const CLIFF: usize = 14; // shift
    pub const TYRE_HEAT: usize = 15;
    pub const DRYING: usize = 16;
    pub const SLIPSTREAM: usize = 17;
    pub const DIRTY_AIR: usize = 18;
    pub const TRAFFIC_HEAT: usize = 19;
    // then these for each class
    pub const CARS: usize = 20;
    pub const EACH: usize = 11;
    pub const DRAG: usize = 0;
    pub const DOWNFORCE: usize = 1;
    pub const POWER: usize = 2;
    pub const FUEL: usize = 3;
    pub const COOLING: usize = 4;
    pub const ENGINE_WEAR: usize = 5;
    pub const BRAKE_HEAT: usize = 6;
    pub const PAD_WEAR: usize = 7;
    pub const BALANCE: usize = 8; // shift
    pub const BIAS: usize = 9; // shift
    pub const CLEARANCE: usize = 10; // shift
    pub const COUNT: usize = CARS + 2 * EACH;
    pub fn same() -> [f64; COUNT] {
        let mut d = [1.0; COUNT];
        for i in 0..4 { d[TYRE_BEST + i] = 0.0; }
        d[CLIFF] = 0.0;
        for c in 0..2 { for x in [BALANCE, BIAS, CLEARANCE] { d[CARS + c * EACH + x] = 0.0; } }
        d
    }
}
pub type Day = [f64; day::COUNT];

// Grip of one tyre. Order: front left, front right, rear left, rear right. `slick` is what a wet track costs a dry tyre.
pub fn tyre_grip(day: &Day, kind: usize, t: f64, w: f64, p: f64, wet: f64, slick: f64) -> f64 {
    let k = &TYRES[kind];
    let dt = t - (k.best + day[day::TYRE_BEST + kind]);
    let old = w - day[day::CLIFF];
    let mut g = k.grip * (1.0 - min(0.22, if dt < 0.0 { sq(dt / 90.0) } else { sq(dt / 68.0) }));
    g *= 1.0 - 0.055 * day[day::DROP] * w - if old > 0.80 { 0.32 * sq((old - 0.80) / 0.20) } else { 0.0 };
    let hot = (1.2 + 0.005 * p) * (t + 273.0) / 293.0;
    g *= 1.0 - min(0.09, sq((hot - 1.8) / 0.75));
    g *= if kind == WET { 1.0 + 0.02 * min(1.0, wet * 3.0) - 0.16 * wet } else { slick };
    max(0.3, g * day[day::TYRE_GRIP + kind])
}

// JavaScript reads and writes these fields by name; `layout` tells it where each one is. Every one is a 64-bit number.
macro_rules! shared {
    ($name:ident, $text:ident { $($f:ident),* $(,)? } [ $($a:ident $n:literal),* $(,)? ] private { $($p:ident : $t:ty),* $(,)? }) => {
        #[repr(C)]
        pub struct $name { $(pub $f: f64,)* $(pub $a: [f64; $n],)* $(pub $p: $t,)* }
        pub static $text: &str = concat!($(stringify!($f), " ",)* $(stringify!($a), ":", $n, " ",)*);
    };
}
pub(crate) use shared;
shared!(Car, CAR_FIELDS {
    cls, d, v, s, seg, mode, fuel, fuelUsed, tyre, tyreLaps, Teng, engine, pads, damage, floor, slow, slowFor, balanceNow,
    warnings, penalty, stops, passes, passed, mistakes, lap, lapStart, last, best, done, out_, status, pit, side, hold, lane, bottomed, stuck,
    wish, wishFuel, wishTyre, wishRepair, wishPads, stopTime, stopPenalty, stopAdd, stopTyre, stopPads, stopRepair, stay, crew, driver, wishDriver, stopDriver,
} [ dev 6, driverPace 3, driverSlips 3, driven 3, tired 3, T 4, wear 4, Tbrk 2, setup 10, ctl 9, wishSetup 10, stopFrom 10, stopTo 10 ] private {
    k: &'static Class, der: Derived, rnd: Rng, i: usize, plan: Vec<f32>, heat: [f64; 4], pw: f64, bw: f64,
    out_exit: f64, out_engine: f64, tow: f64, dirty: f64, spin: f64, pit_left: f64, hold_until: f64, from: f64, sized: f64, nerve: f64, guard: f64, decided: f64, fought: f64,
    mu: f64, cla_now: f64, gap: f64, behind_gap: f64, ahead: i32, behind: i32, beside: i32,
    braked: bool, latched: bool, pressured: bool, fight: bool, cover: bool, how: f64,
});
