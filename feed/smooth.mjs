// Track files hold the road rounded to 10 cm, one point every 5 m. Drawn as it is, a car would twitch by a degree or more at every point.
// This takes out what the rounding put in: the closed curve closest to the points that bends smoothly.
export function smooth(a, stiff = 3) {
  const n = a.length, re = new Float64Array(n), im = new Float64Array(n), out = new Float64Array(n), C = Float64Array.from({ length: n }, (_, i) => Math.cos(2 * Math.PI * i / n)), S = Float64Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * i / n));
  for (let k = 0; k <= n >> 1; k++) { let p = 0, q = 0; for (let i = 0, j = 0; i < n; i++, j = (j + k) % n) { p += a[i] * C[j]; q += a[i] * S[j]; } const w = (k && 2 * k !== n ? 2 : 1) / n / (1 + stiff * (2 - 2 * C[k]) ** 3); re[k] = p * w; im[k] = q * w; }
  for (let i = 0; i < n; i++) { let v = 0; for (let k = 0, j = 0; k <= n >> 1; k++, j = (j + i) % n) v += re[k] * C[j] + im[k] * S[j]; out[i] = v; }
  return out;
}
