// These come from JavaScript, so that a race is the same to the last digit as in the original simulator (test/reference).
#[link(wasm_import_module = "env")]
extern "C" {
    #[link_name = "pow"]
    fn js_pow(x: f64, y: f64) -> f64;
    #[link_name = "hypot"]
    fn js_hypot(x: f64, y: f64) -> f64;
    #[link_name = "ln"]
    fn js_ln(x: f64) -> f64;
    #[link_name = "sin"]
    fn js_sin(x: f64) -> f64;
    #[link_name = "cos"]
    fn js_cos(x: f64) -> f64;
}
pub fn pow(x: f64, y: f64) -> f64 { unsafe { js_pow(x, y) } }
pub fn hypot(x: f64, y: f64) -> f64 { unsafe { js_hypot(x, y) } }
pub fn ln(x: f64) -> f64 { unsafe { js_ln(x) } }
pub fn sin(x: f64) -> f64 { unsafe { js_sin(x) } }
pub fn cos(x: f64) -> f64 { unsafe { js_cos(x) } }

#[inline(always)]
pub fn sq(x: f64) -> f64 { x * x }
#[inline(always)]
pub fn min(a: f64, b: f64) -> f64 { if b < a { b } else { a } }
#[inline(always)]
pub fn max(a: f64, b: f64) -> f64 { if b > a { b } else { a } }
#[inline(always)]
pub fn clamp(x: f64, a: f64, b: f64) -> f64 { if x < a { a } else if x > b { b } else { x } }
#[inline(always)]
pub fn unit(x: f64) -> f64 { clamp(x, 0.0, 1.0) }
#[inline(always)]
pub fn sign(x: f64) -> f64 { if x > 0.0 { 1.0 } else if x < 0.0 { -1.0 } else { 0.0 } }

// Exact remainder, as % gives it. Each subtraction is exact, so there is no rounding.
#[inline(always)]
fn rem(x: f64, y: f64) -> f64 {
    let mut a = x.abs();
    if a >= y {
        let mut m = y;
        while a >= m * 2.0 { m *= 2.0; }
        while m >= y { if a >= m { a -= m; } m *= 0.5; }
    }
    if x < 0.0 { -a } else { a }
}
#[inline(always)]
pub fn wrap(x: f64, y: f64) -> f64 { rem(rem(x, y) + y, y) }

// Small seeded generator, so a race can be repeated exactly.
#[derive(Clone, Copy)]
pub struct Rng(pub u32);
impl Rng {
    #[inline(always)]
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let a = self.0;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4294967296.0
    }
}
// Goes on hashing the digits of a whole number, as if they were the end of the text hashed so far.
pub fn hash_digits(mut h: u32, n: u32) -> u32 {
    let mut b = [0u8; 10];
    let (mut n, mut i) = (n, 10);
    loop { i -= 1; b[i] = b'0' + (n % 10) as u8; n /= 10; if n == 0 { break; } }
    for c in &b[i..] { h = (h ^ *c as u32).wrapping_mul(16777619); }
    h
}
