// The race simulator. JavaScript sets a race up, runs it, answers for the drivers and keeps the log; see ../race.js.
#![allow(non_snake_case, clippy::missing_safety_doc, clippy::too_many_arguments)]
mod car;
mod math;
mod race;
mod track;
mod weather;
use race::{Options, Race};
use track::Track;
use weather::Weather;

fn give<T>(x: T) -> *mut T { Box::into_raw(Box::new(x)) }

#[no_mangle]
pub extern "C" fn fields(car: i32) -> *const u8 { if car != 0 { car::CAR_FIELDS.as_ptr() } else { race::RACE_FIELDS.as_ptr() } }
#[no_mangle]
pub extern "C" fn fields_length(car: i32) -> usize { if car != 0 { car::CAR_FIELDS.len() } else { race::RACE_FIELDS.len() } }

#[no_mangle]
pub extern "C" fn track_new(n: usize, corners: usize, ds: f64, entry: usize, stop: usize, exit: usize) -> *mut Track { give(Track::new(n, corners, ds, entry, stop, exit)) }
#[no_mangle]
pub unsafe extern "C" fn track_raw(t: *mut Track) -> *mut f64 { (*t).raw.as_mut_ptr() }
#[no_mangle]
pub unsafe extern "C" fn track_ready(t: *mut Track) { (*t).ready() }

#[no_mangle]
pub extern "C" fn weather_new(seed: u32, hours: f64, start: f64, rain: f64, air: f64) -> *mut Weather { give(Weather::new(seed, hours, start, rain, air)) }
#[no_mangle]
pub unsafe extern "C" fn weather_still(w: *const Weather) -> *mut Weather { give((*w).still()) }
#[no_mangle]
pub unsafe extern "C" fn weather_free(w: *mut Weather) { drop(Box::from_raw(w)) }
#[no_mangle]
pub unsafe extern "C" fn weather_rain(w: *const Weather, h: f64, zone: f64) -> f64 { (*w).rain(h, zone) }
#[no_mangle]
pub unsafe extern "C" fn weather_air(w: *const Weather, h: f64) -> f64 { (*w).air(h) }
#[no_mangle]
pub unsafe extern "C" fn weather_ground(w: *const Weather, h: f64) -> f64 { (*w).ground(h) }
#[no_mangle]
pub unsafe extern "C" fn weather_cells(w: *const Weather) -> *const weather::Cell { (*w).cells().as_ptr() }
#[no_mangle]
pub unsafe extern "C" fn weather_cell_count(w: *const Weather) -> usize { (*w).cells().len() }

#[no_mangle]
pub unsafe extern "C" fn race_new(track: *const Track, weather: *const Weather, count: usize, duration: f64, laps: f64, wet: f64, caution_seed: u32, caution_every: f64, sc_hash: u32) -> *mut Race {
    let r = give(Race::new(&*track, &*weather, count, Options { duration, laps, wet, caution_seed, caution_every, sc_hash }));
    if caution_every <= 0.0 { race::quiet(r); }
    r
}
#[no_mangle]
pub unsafe extern "C" fn race_free(r: *mut Race) { drop(Box::from_raw(r)) }
#[no_mangle]
pub unsafe extern "C" fn car_add(r: *mut Race, hyper: i32, seed: u32) { (*r).add(hyper != 0, seed) }
#[no_mangle]
pub unsafe extern "C" fn car_at(r: *mut Race, i: usize) -> *mut car::Car { (*r).car(i) }
#[no_mangle]
pub unsafe extern "C" fn car_ready(r: *mut Race, i: usize) { (*r).ready(i) }
#[no_mangle]
pub unsafe extern "C" fn car_plan(r: *mut Race, i: usize) -> *const f32 { (*(*r).car(i)).plan.as_ptr() }
#[no_mangle]
pub unsafe extern "C" fn tick(r: *mut Race) { race::tick(r) }
#[no_mangle]
pub unsafe extern "C" fn advance(r: *mut Race, steps: f64) { race::advance(r, steps) }
