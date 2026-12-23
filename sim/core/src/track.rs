// Track tables shared by all cars. JavaScript fills `raw`: seven tables of n numbers, then PER_CORNER numbers for each corner.
use crate::math::sign;
pub const PER_CORNER: usize = 9;
#[derive(Clone, Copy)]
pub struct Corner { pub start: usize, pub end: usize, pub from: usize, pub tight: usize, pub turn: f64, pub speed: f64, pub entry: f64, pub passing: f64, pub squeeze: f64 }
#[derive(Clone, Copy, Default)]
pub struct Point { pub curve: f64, pub camber: f64, pub kz: f64, pub slope: f64, pub zone: usize }
pub struct Track {
    pub raw: Vec<f64>, pub n: usize, pub ds: f64, pub length: f64, pub entry: usize, pub stop: usize, pub exit: usize,
    pub points: Vec<Point>, pub k: Vec<f64>, pub seg: Vec<u16>, pub after: Vec<bool>, pub open: Vec<bool>, pub corners: Vec<Corner>,
}
pub fn zone(j: usize, n: usize) -> usize { ((j as f64 / n as f64 * 3.0) as usize).min(2) }
impl Track {
    pub fn new(n: usize, corners: usize, ds: f64, entry: usize, stop: usize, exit: usize) -> Track {
        Track { raw: vec![0.0; n * 7 + corners * PER_CORNER], n, ds, length: n as f64 * ds, entry, stop, exit, points: vec![], k: vec![], seg: vec![], after: vec![], open: vec![], corners: vec![] }
    }
    pub fn ready(&mut self) {
        let n = self.n;
        let t = |i: usize, j: usize| self.raw[i * n + j];
        self.points = (0..n).map(|j| Point { curve: t(0, j).abs() + 1e-6, camber: sign(t(0, j)) * -t(2, j) * 0.01745, slope: crate::car::G * t(1, j), kz: t(3, j), zone: zone(j, n) }).collect();
        self.k = self.raw[..n].to_vec();
        self.seg = (0..n).map(|j| t(4, j) as u16).collect();
        self.after = (0..n).map(|j| t(5, j) != 0.0).collect();
        self.open = (0..n).map(|j| t(6, j) != 0.0).collect();
        self.corners = self.raw[n * 7..].chunks_exact(PER_CORNER).map(|c| Corner { start: c[0] as usize, end: c[1] as usize, from: c[2] as usize, tight: c[3] as usize, turn: c[4], speed: c[5], entry: c[6], passing: c[7], squeeze: c[8] }).collect();
    }
}
