// Weather for a whole race, fixed by the seed. Rain moves along the lap, so one end of Spa can be wet while the other is dry.
use crate::math::*;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct Cell { t: f64, len: f64, mm: f64, shift: f64 }
pub struct Weather { base: f64, swing: f64, cloud: f64, pub start: f64, still: bool, cells: Vec<Cell> }

impl Weather {
    pub fn new(seed: u32, hours: f64, start: f64, rain: f64, air: f64) -> Weather {
        let mut r = Rng(seed);
        let base = if air.is_nan() { 15.0 + r.next() * 11.0 } else { air };
        let swing = 4.0 + r.next() * 4.0;
        let (mut cells, mut t) = (Vec::new(), -0.5);
        while rain > 0.0 && t < hours + 2.0 {
            t += -ln(1.0 - r.next()) * 5.0 / rain * 0.55;
            let len = 0.15 + r.next() * r.next() * 1.8;
            let mm = 0.4 + r.next() * r.next() * 7.0;
            cells.push(Cell { t, len, mm, shift: (r.next() - 0.5) * 0.16 });
        }
        Weather { base, swing, cloud: r.next() * 6.28, start, still: false, cells }
    }
    // The weather as it is at the start, which then stays like that: what practice is driven in.
    pub fn still(&self) -> Weather { Weather { still: true, cells: self.cells.clone(), ..*self } }
    #[inline(always)]
    fn at(&self, h: f64) -> f64 { if self.still { 0.0 } else { h } }
    pub fn rain(&self, h: f64, zone: f64) -> f64 {
        let h = self.at(h);
        let mut mm = 0.0;
        for c in &self.cells {
            let x = (h - c.t - c.shift * (zone - 1.0)) / c.len;
            if x > 0.0 && x < 1.0 { mm += c.mm * min(min(1.0, 4.0 * x), 4.0 * (1.0 - x)); }
        }
        mm
    }
    pub fn air(&self, h: f64) -> f64 {
        let h = self.at(h);
        self.base + self.swing * cos((self.start + h - 15.0) / 24.0 * 6.283) - self.swing * 0.4 - min(3.0, self.rain(h, 1.0) * 0.8)
    }
    pub fn ground(&self, h: f64) -> f64 {
        let h = self.at(h);
        let sun = unit(sin(((self.start + h) % 24.0 - 6.5) / 14.0 * core::f64::consts::PI)) * (0.65 + 0.35 * sin(h * 1.7 + self.cloud)) * if self.rain(h, 1.0) > 0.1 { 0.15 } else { 1.0 };
        self.air(h) + 1.0 + sun * 17.0
    }
    pub fn dark(&self, h: f64) -> bool { let h = self.at(h); let x = (self.start + h) % 24.0; x < 6.5 || x > 20.5 }
    pub fn cells(&self) -> &[Cell] { &self.cells }
}
