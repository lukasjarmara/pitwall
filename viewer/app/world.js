// The place: track lookup, ground heights, barriers and pit lane. What it looks like is in light.js, scenery.js and trees.js.
// Scene space is metres: X east, Y up (0 = BASE metres above sea level), Z south.
window.V = {};
(() => {
const T = PitFeed.track, n = T.x.length, L = T.length, BASE = 380, G = PIT_GROUND, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, f) => a + (b - a) * f, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const wrap = s => ((s % L) + L) % L, delta = (a, b) => { const d = wrap(a - b); return d > L / 2 ? d - L : d; };
const hash = i => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
Object.assign(V, { T, L, BASE, clamp, mix, smooth, wrap, delta, hash });

/* ---------- track ---------- */
const at = i => ((i % n) + n) % n;
const blur = (a, times) => { let o = Float32Array.from(a); for (let k = 0; k < times; k++) { const p = o; o = p.map((v, i) => (p[at(i - 1)] + 2 * v + p[at(i + 1)]) / 4); } return o; };
const X = Float32Array.from(T.x), Y = Float32Array.from(T.y), H = blur(T.height, 1), B = blur(T.bank, 2).map(b => Math.tan(b * Math.PI / 180));
const dL = blur(X.map((x, i) => Math.hypot(T.left[0][i] - x, T.left[1][i] - Y[i])), 4), dR = blur(X.map((x, i) => Math.hypot(T.right[0][i] - x, T.right[1][i] - Y[i])), 4);
const tx = new Float32Array(n), ty = new Float32Array(n), K0 = new Float32Array(n);
for (let i = 0; i < n; i++) { const x = X[at(i + 1)] - X[at(i - 1)], y = Y[at(i + 1)] - Y[at(i - 1)], l = Math.hypot(x, y); tx[i] = x / l; ty[i] = y / l; }
for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i + 1); K0[i] = Math.asin(clamp(tx[a] * ty[b] - ty[a] * tx[b], -1, 1)) / (2 * L / n); }
const K = blur(K0, 4);
const lin = (a, f) => { const i = Math.floor(f), t = f - i; return a[at(i)] * (1 - t) + a[at(i + 1)] * t; };
const cr = (a, i, t) => { const p = a[at(i - 1)], q = a[at(i)], r = a[at(i + 1)], s = a[at(i + 2)]; return q + .5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p))); };
const cd = (a, i, t) => { const p = a[at(i - 1)], q = a[at(i)], r = a[at(i + 1)], s = a[at(i + 2)]; return .5 * (r - p + 2 * t * (2 * p - 5 * q + 4 * r - s) + 3 * t * t * (3 * (q - r) + s - p)); };
// a point of the road: s metres into the lap, l metres left of the racing line
V.road = (s, l, o = {}) => {
  const f = wrap(s) / L * n, i = Math.floor(f), t = f - i; let a = cd(X, i, t), b = cd(Y, i, t); const m = Math.hypot(a, b); a /= m; b /= m;
  o.tx = a; o.ty = b; o.bank = lin(B, f); o.slope = cd(H, i, t) / (L / n);
  o.x = cr(X, i, t) - b * l; o.y = cr(Y, i, t) + a * l; o.h = cr(H, i, t) + o.bank * l - BASE; return o;
};
V.edgeL = s => lin(dL, wrap(s) / L * n); V.edgeR = s => lin(dR, wrap(s) / L * n); V.curve = s => lin(K, wrap(s) / L * n);
V.cornerAt = s => { let best = null, d = 1e9; for (const c of T.corners) { const e = s >= c.from - 40 && s <= c.to + 40 ? Math.abs(s - c.at) : 1e9; if (e < d) { d = e; best = c; } } return best; };
// nearest point of the track, through a grid of buckets
const CELL = 60, buckets = new Map(), key = (a, b) => a * 1000 + b;
for (let i = 0; i < n; i++) { const k = key(Math.floor(X[i] / CELL), Math.floor(Y[i] / CELL)); (buckets.get(k) ?? buckets.set(k, []).get(k)).push(i); }
const near = (x, y, o = {}) => {
  const a = Math.floor(x / CELL), b = Math.floor(y / CELL); let best = 1e12, bi = -1;
  for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { const l = buckets.get(key(a + u, b + v)); if (l) for (const i of l) { const p = x - X[i], q = y - Y[i], d = p * p + q * q; if (d < best) { best = d; bi = i; } } }
  if (bi < 0) { o.edge = 999; o.i = -1; return o; }
  const p = x - X[bi], q = y - Y[bi], along = p * tx[bi] + q * ty[bi], l = p * -ty[bi] + q * tx[bi], f = bi + along / (L / n);
  o.i = bi; o.f = f; o.l = l; o.s = wrap(f * L / n); o.edge = Math.max(Math.sqrt(best) * Math.sign(1) - (l > 0 ? dL[bi] : dR[bi]), Math.abs(l) - (l > 0 ? dL[bi] : dR[bi])); o.h = lin(H, f) + B[bi] * clamp(l, -dR[bi], dL[bi]) - BASE; return o;
};
V.near = near;
V.nearestS = (x, y) => { let b = 1e12, k = 0; for (let i = 0; i < n; i++) { const d = (x - X[i]) ** 2 + (y - Y[i]) ** 2; if (d < b) { b = d; k = i; } } return k * L / n; };

/* ---------- ground heights, pressed down to meet the road ---------- */
const nx = G.nx, ny = G.ny, hts = new Float32Array(nx * ny), sOf = new Float32Array(nx * ny), eOf = new Float32Array(nx * ny).fill(99), q = {};
for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
  const k = j * nx + i, x = G.x0 + i * G.step, y = G.y0 + j * G.step; let h = G.heights[k] - BASE; near(x, y, q); sOf[k] = -1;
  if (q.i >= 0) { const w = 1 - smooth(6, 34, q.edge); h = mix(h, q.h - .9 * (1 - smooth(9, 26, q.edge)), w); sOf[k] = q.s; eOf[k] = Math.max(0, q.edge); } hts[k] = h;
}
const ground = (x, y) => { const u = clamp((x - G.x0) / G.step, 0, nx - 1.001), v = clamp((y - G.y0) / G.step, 0, ny - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * nx + i;
  return a + b <= 1 ? hts[k] + a * (hts[k + 1] - hts[k]) + b * (hts[k + nx] - hts[k]) : hts[k + nx + 1] + (1 - a) * (hts[k + nx] - hts[k + nx + 1]) + (1 - b) * (hts[k + 1] - hts[k + nx + 1]); };
// how far the verge can reach before it meets another part of the track (the sharp photo ends 41 m from the racing line)
const reach = side => { let r = new Float32Array(n); for (let i = 0; i < n; i++) { const e = side > 0 ? dL[i] : dR[i]; let w = 1; for (; w < 40.5 - e; w += 1.5) { near(X[i] - ty[i] * side * (e + w + 1.5), Y[i] + tx[i] * side * (e + w + 1.5), q); if (q.edge < w - .4) break; } r[i] = Math.min(w, 40.8 - e); }
  for (let k = 0; k < 3; k++) r = r.map((v, i) => Math.min(r[at(i - 1)] + 3, v, r[at(i + 1)] + 3)); return r; };
const wideL = reach(1), wideR = reach(-1);
const vergeH = (x, y, f, side, w, W) => { const l = side * ((side > 0 ? lin(dL, f) : lin(dR, f))), road = lin(H, f) + lin(B, f) * l - BASE, g = ground(x, y); return Math.max(mix(road - .03, g + .04, smooth(2, Math.max(4, W), w)), g + .04); };
V.floor = (x, y) => { near(x, y, q); if (q.i < 0) return ground(x, y); if (q.edge <= 0) return q.h; const side = q.l > 0 ? 1 : -1, W = side > 0 ? wideL[q.i] : wideR[q.i]; return q.edge < W ? vergeH(x, y, q.f, side, q.edge, W) : ground(x, y); };

/* ---------- pit lane, traced from the aerial photo ---------- */
const PIT = T.pit, pts = [];
for (let s = PIT.entry; s <= 6600; s += 8) { const p = V.road(s, -(V.edgeR(s) - 1.7) * smooth(PIT.entry, PIT.entry + 70, s)); pts.push([p.x, p.y]); }
for (const p of [[262,-436],[266,-420],[260,-396],[249,-374],[236,-352],[218,-327],[199,-305],[184,-287],[168,-262],[151,-231],[134,-200],[116,-166],[99,-131],[84,-100],[66,-66],[51,-40],[35,-18],[21,0],[12.5,14],[10,27],[14,37],[24,42]]) pts.push(p);
for (let s = 338; s <= PIT.exit; s += 7) { const p = V.road(s, -(V.edgeR(s) - 1.9)); pts.push([p.x, p.y]); }
const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal'), pitN = 420, pitLen = curve.getLength(), pp = curve.getSpacedPoints(pitN), pitH = new Float32Array(pitN + 1);
for (let i = 0; i <= pitN; i++) { const c = pp[i], d = pp[Math.min(pitN, i + 1)], e = pp[Math.max(0, i - 1)], m = Math.hypot(d.x - e.x, d.y - e.y), ux = (d.x - e.x) / m, uy = (d.y - e.y) / m, u = i / pitN, k = smooth(.12, .2, u) * (1 - smooth(.84, .9, u)); let h = V.floor(c.x, c.y), top = h; for (const l of [2.7, -2.7, -5, -7.3]) top = Math.max(top, V.floor(c.x - uy * l, c.y + ux * l)); pitH[i] = mix(h, top + .03, k); } for (let k = 0; k < 6; k++) for (let i = 1; i < pitN; i++) pitH[i] = (pitH[i - 1] + 2 * pitH[i] + pitH[i + 1]) / 4;
V.pitLen = pitLen;
V.lane = (u, l, o = {}) => { const f = clamp(u / pitLen, 0, .9999) * pitN, i = Math.floor(f), t = f - i, a = pp[i], b = pp[i + 1], c = pp[Math.max(0, i - 1)], d = pp[Math.min(pitN, i + 2)]; let x = mix(b.x - c.x, d.x - a.x, t), y = mix(b.y - c.y, d.y - a.y, t); const m = Math.hypot(x, y); x /= m; y /= m; o.tx = x; o.ty = y; o.bank = 0; o.x = mix(a.x, b.x, t) - y * l; o.y = mix(a.y, b.y, t) + x * l; o.h = mix(pitH[i], pitH[i + 1], t) + .07; o.slope = (pitH[i + 1] - pitH[i]) / (pitLen / pitN); return o; };
const laneAt = y => { let b = 1e9, k = 0; for (let i = 100; i <= pitN; i++) { const d = Math.abs(pp[i].y - y); if (d < b) { b = d; k = i; } } return k / pitN * pitLen; };
const boxA = laneAt(-222), boxB = laneAt(-36); V.box = c => mix(boxA, boxB, (c + .5) / PitFeed.race.cars.length); V.boxA = boxA; V.boxB = boxB;
// the garages stand in a straight line and the lane does not: how far to the right of it a car stops, 2.7 m clear of the doors
V.garage = [[161, -231], [48.5, -24.2]]; const stopOut = u => { const [[ax, ay], [bx, by]] = V.garage, m = Math.hypot(bx - ax, by - ay), q = V.lane(u, 0); return clamp(((q.x - ax) * (ay - by) + (q.y - ay) * (bx - ax)) / m - 2.7, 2.2, 5.2); }; V.stopOut = PitFeed.race.cars.map((_, i) => stopOut(V.box(i)));
const nearLane = (x, y) => { let b = 1e9; for (let i = 0; i <= pitN; i += 2) b = Math.min(b, (pp[i].x - x) ** 2 + (pp[i].y - y) ** 2); return Math.sqrt(b); };

/* ---------- barriers, traced from the aerial photo: [metres into the lap, metres from the racing line]. T = tyre wall, W = steel barrier ---------- */
const LEFT = [
  ['W', 0,7.5, 60,6.5, 108,5.4, 122,13.5, 160,13.6, 228,13.2], ['T', 228,12.8, 242,14, 249,18, 252,23], ['T', 286,40, 292,30, 300,25.5, 310,24.2, 358,24.2], ['T', 362,29.8, 450,32.2], ['W', 450,33, 520,34.2, 550,32.8, 580,30, 610,26, 640,23.8, 690,23.8, 727,26.7, 800,26.7, 850,23.7, 900,18.6, 945,11.4],
  ['T', 978,31.5, 995,33.5, 1030,34, 1078,33.5], ['T', 1080,39, 1106,35, 1130,35.5, 1160,36.5, 1214,29], ['W', 1214,29.5, 1250,23.7, 1290,17.8, 1310,15, 1335,13.2, 1350,11, 1400,11.4, 1440,12, 1480,11.7, 1510,10.2, 1560,8, 1600,6.8, 1700,6, 1750,5.7, 1850,6.4, 1950,7.3, 2010,8, 2080,9, 2140,10, 2200,10.8, 2225,11.2, 2250,14.2, 2265,17.4, 2278,26, 2290,36],
  ['T', 2462,40, 2475,22, 2490,15.8, 2500,14.8, 2515,19, 2530,28, 2550,31, 2563,28.5, 2600,16, 2620,10.4, 2640,8.4, 2676,8], ['W', 2676,8.4, 2800,8.4, 2825,10.8, 2845,16.5, 2860,25.5, 2870,38], ['T', 2905,40, 2915,34.5, 2930,33.5, 2975,33], ['T', 2978,39, 2990,31, 3005,27.8, 3045,28.7],
  ['W', 3045,29.2, 3070,32, 3098,33, 3130,30, 3150,32, 3175,36, 3200,36.5, 3230,33.7, 3280,24.3, 3330,18.3, 3400,15.5, 3480,15, 3560,14.8, 3590,13.8, 3630,8.9, 3650,8, 3700,8, 3740,11.4, 3770,15.2, 3790,14.3, 3840,10.4, 3900,8.2, 3950,8.6, 3980,11.3, 4010,14, 4060,14.2, 4100,13.3, 4160,9.8, 4220,7.9, 4260,7.9, 4285,10.7],
  ['T', 4285,10.7, 4305,15.7, 4325,25, 4340,36, 4350,39.5], ['W', 4382,39, 4400,31.5, 4430,28.5, 4500,26.8, 4550,19.8], ['T', 4550,19.8, 4580,14.3, 4610,13.3, 4650,10.8, 4690,8, 4720,8, 4745,11.3, 4770,20.3, 4783,32, 4787,38, 4800,29.4, 4825,21.8, 4850,20.6, 4890,20.8, 4930,23.3, 4945,25.6], ['T', 4952,27, 4975,33, 5000,40, 5025,40.5, 5040,38.4, 5080,32.8, 5115,27.4],
  ['T', 5122,37.5, 5135,30.3, 5150,27, 5250,26.4, 5300,26.4, 5350,30.3, 5400,32.8, 5450,32.8, 5490,31.8, 5515,27.8, 5550,20, 5580,15.4], ['W', 5580,16, 5600,12.3, 5650,9.3, 5700,7.9, 5760,8.3, 5800,10.7, 5850,15.2, 5900,15.7, 5940,17.6, 5980,17.2, 6020,12.8, 6050,12.3, 6100,14.7, 6150,14.3, 6250,14.7, 6310,15.2, 6350,14.3, 6390,14.4, 6420,16.6, 6500,13.6, 6520,16.4, 6535,20, 6545,30],
  ['T', 6627,13, 6640,17.2, 6655,17.8, 6700,16.4, 6712,16], ['W', 6727,17.5, 6750,12.8, 6800,11.3, 6850,9.7, 6925,7.5]];
const RIGHT = [
  ['W', 0,14.8, 100,16.4, 150,17.2, 230,16.8, 245,14.2, 252,10.4, 262,7.6, 272,7.8, 285,11.8, 300,15.6, 315,17], ['W', 392,11.2, 440,7.9, 490,5.9, 515,6.6, 530,6.6, 555,4, 580,2.6, 620,3.6, 650,3.9, 700,4.2, 750,3.8, 800,3.8, 870,5.8, 900,8.8, 915,10.4], ['W', 925,16.8, 940,17.2, 960,19.6, 990,22, 1010,21.6, 1040,17.4, 1070,12, 1100,12, 1120,15.4, 1150,28, 1160,32.5],
  ['T', 1160,32.3, 1200,27, 1240,24.7, 1290,24.3, 1325,19.4], ['T', 1330,24, 1340,17.3, 1360,13.4, 1388,9.4], ['W', 1388,9.4, 1410,6, 1430,5, 1460,5, 1510,7.4, 1560,10.8, 1610,12.6, 1708,13.3, 1722,15.7, 1750,16, 2140,15.6, 2205,14], ['W', 2208,17, 2240,13.4, 2275,8, 2300,9.8, 2320,13.5, 2348,22.5], ['T', 2348,22.5, 2365,26.7, 2380,23.3, 2400,17.4, 2425,17, 2437,18.6], ['W', 2437,19.3, 2460,19, 2480,16.2, 2500,11.4, 2520,10.2, 2555,10.2],
  ['T', 2557,14.2, 2580,13.8, 2698,13.8], ['W', 2698,14.6, 2800,14.6, 2830,12.3, 2860,9.4, 2880,8.6, 2950,8.7, 2990,8.8], ['W', 2994,12.7, 3020,13.2, 3050,11.4, 3090,9, 3105,9.4, 3135,16.7], ['T', 3136,21, 3152,28, 3165,23.2, 3180,17.4, 3200,12.9, 3230,10, 3280,8], ['W', 3282,8.9, 3480,8.9, 3510,9.3, 3580,9.6, 3610,11.4, 3640,17.4, 3660,26, 3673,36], ['T', 3717,40.5, 3740,36.8, 3770,35.3], ['T', 3778,40, 3784,38, 3800,40.5],
  ['T', 3922,40.5, 3945,35.3, 3970,29.4, 3990,27.4, 4060,27.4, 4100,28.4, 4130,29.8], ['W', 4130,30.6, 4160,31.3, 4200,28.3, 4250,22.4], ['T', 4250,20.4, 4268,15.4], ['W', 4272,19.6, 4290,12.4, 4320,9, 4360,8.4, 4420,10.4, 4440,14.4, 4460,23.4, 4478,34], ['T', 4478,34.3, 4490,38, 4500,37.2, 4520,29.3, 4540,20.4, 4560,14.9, 4580,12.4, 4625,9.4], ['T', 4628,14.6, 4642,12.6, 4672,12.9],
  ['W', 4680,14.8, 4710,14.3, 4740,11.4, 4760,8.5, 4790,8.5, 4820,11.3, 4850,14.6, 4905,15.5], ['W', 4908,20.6, 4920,15.4, 4950,10.4, 4980,7.4, 5000,6.4, 5040,7.4, 5070,11.3, 5100,13.3, 5125,12.9], ['W', 5128,22.6, 5150,14.4, 5170,12.4, 5200,11.9, 5250,11.9, 5300,12, 5340,10.4, 5370,7.4, 5410,5.4, 5550,5.7, 5590,6.9, 5620,9.4, 5647,12.4], ['W', 5648,18.2, 5670,21.7, 5690,28, 5705,31.4],
  ['T', 5710,29.8, 5760,29.8, 5785,28.3, 5800,26.8, 5830,22.3, 5860,19.4, 5900,19.4, 5930,21.4, 5960,26.3, 6000,33.3, 6015,35.3, 6035,35.3], ['T', 6039,39.6, 6060,36.8, 6100,32.8, 6150,29.3, 6190,24.3, 6230,22.8, 6275,22.3], ['W', 6278,23.7, 6310,25.3, 6340,29.8, 6370,35.4, 6383,40], ['T', 6624,21, 6640,17.3, 6660,15.4, 6690,17.7, 6720,17.7, 6740,14.3, 6773,9.6], ['W', 6773,9.8, 6800,11, 6850,12.8, 6925,14.8]];
const kerbs = { L: [[250,420],[900,946],[1000,1178],[2145,2262],[2303,2395],[2417,2478],[2543,2652],[2775,2840],[2968,3047],[3128,3175],[3605,3720],[3832,3985],[4228,4500],[4680,4740],[4815,4942],[5050,5515],[5987,6038],[6463,6632]], R: [[247,277],[978,1095],[1190,1280],[2235,2310],[2385,2545],[2815,2990],[3040,3120],[3180,3270],[3517,3612],[3728,3880],[3970,4090],[4277,4415],[4555,4620],[4735,4830],[4932,5125],[6068,6150],[6268,6318],[6540,6565],[6635,6717]] };
// distance of the barrier from the edge of the road; across a gap in the wall it runs on from one end to the next
const barrier = side => { const all = (side > 0 ? LEFT : RIGHT).flatMap(r => { const o = []; for (let i = 1; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; }); return new Float32Array(n).map((_, i) => { const s = i * L / n; let k = all.findIndex(p => p[0] > s); if (k < 1) k = k < 0 ? all.length - 1 : 1; const [a, b] = [all[k - 1], all[k]]; return Math.max(1, mix(a[1], b[1], clamp((s - a[0]) / Math.max(.1, b[0] - a[0]), 0, 1)) - (side > 0 ? dL[i] : dR[i])); }); };
const barL = barrier(1), barR = barrier(-1); V.barrier = (s, side) => lin(side > 0 ? barL : barR, wrap(s) / L * n);
Object.assign(V, { G, TAU, n, at, blur, lin, X, Y, H, B, dL, dR, tx, ty, K, hts, sOf, eOf, nx, ny, ground, wideL, wideR, vergeH, PIT, pp, pitN, nearLane, LEFT, RIGHT, kerbs });
})();
