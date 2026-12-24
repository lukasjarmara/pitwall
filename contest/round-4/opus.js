const MA = Math, Floats = Float64Array;
// ---- the track, worked out from what prepare gets ----
let TN = 0, TDS = 5, PIT_IN = 0, PIT_OUT = 0, PC = 0, PP = 0, SCALE = 1, TYPE = 1, curve, kay, slope, camber, kzz, zoneOf, segAt, afterAt, CN = [], NC = 0, START = [], REL = null, LAPS = { gt3: 140, hypercar: 126 };
const signOf = x => x > 0 ? 1 : x < 0 ? -1 : 0;
function useTrack(t) {
  const M = t.map, n = M.curve.length, at = x => ((MA.round(x / M.step) % n) + n) % n; TN = n; TDS = M.step; SCALE = n * TDS / 6925;
  kay = Floats.from(M.curve); curve = Floats.from(kay, k => MA.abs(k) + 1e-6); slope = Floats.from(M.slope, g => 9.81 * g); camber = Floats.from(M.bank, (b, j) => signOf(kay[j]) * -b * 0.01745); kzz = Floats.from(M.dip);
  zoneOf = new Uint8Array(n); segAt = new Uint8Array(n); afterAt = new Uint8Array(n); for (let j = 0; j < n; j++) zoneOf[j] = MA.min(2, MA.floor(j / n * 3));
  CN = t.corners.map(c => ({ name: c.name, start: at(c.start), end: at(c.end), tight: at(c.apex), speed: c.cornerSpeed, entry: c.entrySpeed, passing: c.passing, run: c.straightBefore })); NC = CN.length;
  CN.forEach((c, i) => { const p = CN[(i + NC - 1) % NC]; c.from = (p.end + 1) % n; c.turn = 0; c.squeeze = 0; for (let j = c.start; ; j = (j + 1) % n) { c.turn += kay[j] * TDS; c.squeeze = MA.max(c.squeeze, kzz[j]); if (j === c.end) break; }
    for (let j = c.from; ; j = (j + 1) % n) { segAt[j] = i; if (j === c.end) break; } for (let j = c.tight; ; j = (j + 1) % n) { afterAt[j] = 1; if (j === c.end) break; } });
  START = CN.map(c => c.from / n); PIT_IN = t.pit.entry; PIT_OUT = t.pit.exit; PC = t.pit.corner; PP = (PC + NC - 1) % NC;
}
const TYK = ['soft', 'medium', 'hard', 'wet'], TBEST = [84, 91, 98, 62], TGRIP = [1.022, 1, 0.983, 0.9], TWEAR = [1.75, 1, 0.62, 1];
const KL = { gt3: { mass: 1385, power: 402e3, mu: 1.60, cla: 1.0, cda: 1.0, vmax: 0, heat: 1, wear: 1, brake: 1, spring: 1 }, hypercar: { mass: 1110, power: 500e3, mu: 1.66, cla: 1.32, cda: 0.98, vmax: 48, heat: 0.86, wear: 0.8, brake: 0.95, spring: 1.35 } };
const SK = ['wing', 'gearing', 'brakeBias', 'balance', 'stiffness', 'rideHeight', 'pressureFront', 'pressureRear', 'radiator', 'brakeDucts'], CK = ['lift', 'brake', 'corner', 'exit', 'engine', 'limits'];
const worth = x => (1 - MA.exp(-x / 100)) / (1 - MA.exp(-1)), DV = { engine: 0.03, aero: -0.09, cooling: 0.4, tyres: -0.4, fuel: -0.17, pits: -0.55 };
const devOf = d => { const o = {}; for (const k in DV) o[k] = 1 + DV[k] * (worth(d ? d[k] ?? 0 : 100 / 6) - worth(100 / 6)); return o; };
// what is unknown about the weekend, seen from one class
const DAY0 = () => ({ grip: 1, tg: [1, 1, 1, 1], tw: [1, 1, 1, 1], tb: [0, 0, 0, 0], drop: 1, cliff: 0, heat: 1, drying: 1, drag: 1, down: 1, power: 1, fuel: 1, cooling: 1, ewear: 1, bheat: 1, pwear: 1, bal: 0, bias: 0, clear: 0 });
const sq = x => x * x, un = x => x < 0 ? 0 : x > 1 ? 1 : x, o75 = x => x > 75 ? (x - 75) / 25 : 0;
function newCar(cls, o) { return { cls, k: KL[cls], v: o.v ?? 42, s: o.s ?? TN * TDS - 20, seg: -1, fuel: o.fuel ?? 60, used: 0, tyre: TYK.indexOf(o.tyre ?? 'medium'), T: o.T ?? [65, 65, 65, 65], wear: o.wear ? [...o.wear] : [0, 0, 0, 0], Tb: o.Tb ? [...o.Tb] : [280, 280], Te: o.Te ?? 86, eng: o.eng ?? 1, pads: o.pads ?? 1, dmg: 0, floor: 0, setup: { ...o.setup }, dev: o.dev, pace: o.pace ?? 0, slips: o.slips ?? 1, tired: o.tired ?? 0, bal: 0, t: 0, evoT: o.evoT ?? 0, risk: 0, warn: 0, plan: new Floats(TN), h: [0, 0, 0, 0], pw: 0, bw: 0, step: 0, outE: 80, outX: 80, latched: false, mu: 1.5, clan: 3, der: null }; }
function derive(c, D) {
  const s = c.setup, k = c.k, w = s.wing / 100, st = s.stiffness / 100, rh = s.rideHeight / 100;
  c.der = { cda: k.cda * (0.95 + 0.30 * w + 0.36 * MA.pow(w, 2.4) + 0.055 * MA.pow(s.radiator / 100, 1.4) + 0.03 * MA.pow(s.brakeDucts / 100, 1.4) + 0.035 * rh) * D.drag * c.dev.aero, cla: k.cla * (2.05 + 1.95 * MA.pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st) * D.down, vmax: (246 + k.vmax + 0.46 * s.gearing) / 3.6, low: 1 - 0.10 * s.gearing / 100, mech: 1 - 0.022 * MA.pow(st, 1.5), under: (s.balance - 50) / 100 + (w - 0.5) * 0.35 + D.bal, clear: 0.021 + 0.036 * rh + D.clear, spring: 260e3 * k.spring * (0.7 + 0.8 * st), cool: (0.55 + 0.75 * s.radiator / 100) * D.cooling * c.dev.cooling, ducts: 0.42 + 0.8 * s.brakeDucts / 100 };
}
function tyGrip(D, kind, t, w, p, wet, slick) {
  const dt = t - (TBEST[kind] + D.tb[kind]), old = w - D.cliff; let g = TGRIP[kind] * (1 - MA.min(0.22, dt < 0 ? sq(dt / 90) : sq(dt / 68)));
  g *= 1 - 0.055 * D.drop * w - (old > 0.8 ? 0.32 * sq((old - 0.8) / 0.2) : 0);
  g *= 1 - MA.min(0.09, sq(((1.2 + 0.005 * p) * (t + 273) / 293 - 1.8) / 0.75));
  g *= kind === 3 ? 1 + 0.02 * MA.min(1, wet * 3) - 0.16 * wet : slick; return MA.max(0.3, g * D.tg[kind]);
}
function gripOf(c, D, wet) {
  const a = CN[c.seg < 0 ? 0 : c.seg].turn < 0 ? 0.68 : 0.32, k = c.tyre, sl = wet > 0 ? 1 - 0.40 * MA.pow(wet, 0.65) : 1, pf = c.setup.pressureFront, pr = c.setup.pressureRear, T = c.T, W = c.wear;
  const front = a * tyGrip(D, k, T[0], W[0], pf, wet, sl) + (1 - a) * tyGrip(D, k, T[1], W[1], pf, wet, sl), rear = a * tyGrip(D, k, T[2], W[2], pr, wet, sl) + (1 - a) * tyGrip(D, k, T[3], W[3], pr, wet, sl);
  const u = c.der.under + (c.fuel / 110 - 0.5) * -0.12, f = front * (1 - 0.10 * u), b = rear * (1 + 0.10 * u); c.bal = f - b;
  return c.k.mu * c.der.mech * (0.72 * MA.min(f, b) + 0.28 * MA.max(f, b)) * (0.985 + 0.015 * un((c.evoT + c.t) / 14400)) * (1 - 0.035 * wet * c.setup.stiffness / 100) * (1 - 0.12 * c.dmg) * D.grip;
}
const idealBias = (D, fuel, wing, off) => MA.max(1, MA.min(100, 52 + D.bias + (fuel / 110 - 0.5) * 14 - (wing - 50) * 0.16 + off));
const mu3 = [0, 0, 0];
function planLap(c, D, ctl, E) {
  const seg = c.seg, from = CN[seg].from, nx = CN[(seg + 1) % NC], m = c.k.mass + c.fuel * 0.745, len = (nx.end + TN - from) % TN + 1, cla = c.der.cla * (1 - 0.5 * c.floor - 0.35 * c.dmg), dn = 0.58 * cla / m, wet = E.wet;
  const short = c.pace * (1 + 0.6 * MA.max(wet[0], wet[1], wet[2])) + 0.005 * MA.max(0, c.tired + c.t / 3600 - 2), lat = (0.925 + 0.085 * ctl.corner / 100) * (1 + 0.010 * ctl.limits / 100) * (1 - short);
  const bb = 1 - 0.35 * MA.abs((c.setup.brakeBias - 52 - D.bias - (c.fuel / 110 - 0.5) * 14 + (c.setup.wing - 50) * 0.16) / 100), bias = bb < 0.7 ? 0.7 : bb > 1 ? 1 : bb;
  const stop = (0.66 + 0.34 * ctl.brake / 100) * bias * (1 - 0.32 * un((MA.max(c.Tb[0], c.Tb[1]) - 640) / 260)) * (c.pads < 0.15 ? 0.8 : 1) * (1 - 1.5 * short);
  mu3[0] = gripOf(c, D, wet[0]); if (wet[1] === wet[0] && wet[2] === wet[0]) mu3[1] = mu3[2] = mu3[0]; else { mu3[1] = gripOf(c, D, wet[1]); mu3[2] = gripOf(c, D, wet[2]); }
  const lat2 = lat * lat, P = c.plan; let ahead = 200, j = (from + len) % TN;
  for (let i = 0; i < len; i++) {
    j = j === 0 ? TN - 1 : j - 1;
    const mu = mu3[zoneOf[j]], cu = curve[j], base = mu * 9.81 * (1 + camber[j] * 0.9 / mu), den = cu / lat2 - mu * dn - mu * kzz[j], vm = den > 1e-5 ? MA.min(110, MA.sqrt(base / den)) : 110, v2 = ahead * ahead, cap = mu * (9.81 + dn * v2);
    const us = MA.min(0.985, cu * v2 / MA.max(cap * lat2, 1)), dec = cap * stop * MA.sqrt(1 - us * us) + 0.58 * c.der.cda * v2 / m + slope[j], reach = MA.sqrt(v2 + 2 * MA.max(1.5, dec) * TDS);
    ahead = vm < reach ? vm : reach; P[j] = ahead;
  }
  c.mu = mu3[1]; c.clan = cla;
}
// chance of a mistake at this corner
function riskOf(c, D, ctl, id, E) {
  const cn = CN[id], z = E.wet[zoneOf[cn.tight]], fast = un(cn.speed / 230), cold = MA.max(0, TBEST[c.tyre] + D.tb[c.tyre] - 28 - MA.min(c.T[0], c.T[1], c.T[2], c.T[3])) / 40, bald = MA.max(0, MA.max(c.wear[0], c.wear[1], c.wear[2], c.wear[3]) - 0.8) / 0.2, sl = c.tyre === 3 ? z * 0.35 : z * 2.2;
  const push = MA.pow(o75(ctl.corner), 2.6) * 5 + MA.pow(o75(ctl.brake), 2.8) * 2 * un((cn.entry - cn.speed) / 120) + MA.pow(o75(ctl.exit), 2.8) * 2.4 * (1 - fast) + 0.15 * ctl.limits / 100;
  return (0.00006 + 0.0034 * push * (1 + 1.6 * cold + 1.6 * bald + sl + (E.dark ? 0.25 : 0) + 6 * MA.abs(c.bal)) + 0.0010 * (cold + bald + sl * sl * 0.5) * sq(0.3 + ctl.corner / 140)) * c.slips * (1 + 0.5 * MA.max(0, c.tired + c.t / 3600 - 2));
}
// Drives until the line is crossed `laps` times. `ctlOf(c, seg)` gives the controls; E: air, ground, wet, dark. `seen(c, seg)` is called at every corner.
function runLaps(c, D, E, ctlOf, laps, seen, onLap) {
  if (!c.der) derive(c, D); const L = TN * TDS, k = c.k, T = c.T, W = c.wear, h = c.h, P = c.plan, dev = c.dev, tk = c.tyre, times = [], S = c.setup; let bf = MA.min(0.9, MA.max(0.3, 0.62 + (S.brakeBias - 52) / 160)), frb = 0.60 + (S.brakeBias - 52) / 250, ctl = c.ctl ?? null, n = 0, t0 = c.lap0 ?? c.t;
  const stiff = 0.93 + 0.14 * S.stiffness / 100, softF = 1 + (50 - S.pressureFront) / 100 * 0.35, softR = 1 + (50 - S.pressureRear) / 100 * 0.35, amb = E.air * 0.45 + E.ground * 0.55, tBest = TBEST[tk] + D.tb[tk];
  const wk = 2.95e-6 * k.wear * TWEAR[tk] * stiff * D.tw[tk] * dev.tyres * 0.5 * (c.age ?? 1), pAir = 1 - 0.0011 * MA.max(0, E.air - 15);
  while (n < laps) {
    if (c.step % 5 === 0) {
      const v = c.v, z = E.wet[zoneOf[MA.floor(c.s / TDS) % TN]], pw = c.pw / 5, bw = c.bw / 5 * k.brake, cool = (0.0072 + 0.00011 * v) * (1 + 2.2 * z) * (tk === 3 ? 0.85 : 1), wz = tk === 3 ? 1 + 4.5 * un(1 - z * 4) : 1 - 0.6 * z;
      for (let i = 0; i < 4; i++) { const q = h[i] / 5, so = i < 2 ? softF : softR; T[i] += (q * 0.0182 * k.heat * so * D.heat + (amb - T[i]) * cool) * 0.5; const over = (T[i] - tBest - 6) / 14; W[i] = MA.min(1, W[i] + q * wk * so * (over > 0 ? 1 + MA.pow(over, 1.6) : 1) * wz); h[i] = 0; }
      c.Te += (pw / k.power * 0.62 - (c.Te - E.air) * 0.0062 * c.der.cool * (0.35 + v / 75) * (1 - 0.38 * (E.tow ?? E.warm ?? 0))) * 0.5;
      c.eng -= ((c.pw > 0 ? 0.30 + 1.9 * MA.pow(c.outE / 100, 4) : 0.1) * 3.3e-6 + MA.max(0, c.Te - 106) * 6.6e-6) * 0.5 * D.ewear / dev.cooling;
      const hot = bw * D.bheat, da = 0.030 * c.der.ducts * (0.3 + v / 70); c.Tb[0] += (hot * bf * 1.15e-4 - (c.Tb[0] - E.air) * da) * 0.5; c.Tb[1] += (hot * (1 - bf) * 1.65e-4 - (c.Tb[1] - E.air) * da) * 0.5;
      c.pads = MA.max(0, c.pads - bw * 6.5e-11 * (1 + MA.max(0, MA.max(c.Tb[0], c.Tb[1]) - 560) / 160) * 0.5 * D.pwear);
      const f = pw * 0.5 / 9e6 * D.fuel * dev.fuel; c.fuel = MA.max(0, c.fuel - f * (c.age ?? 1)); c.used += f; c.pw = 0; c.bw = 0;
    }
    c.step++;
    const j = MA.floor(c.s / TDS) % TN, seg = segAt[j];
    if (seg !== c.seg) {
      if (c.seg >= 0) {
        const id = c.seg; c.risk += riskOf(c, D, ctl, id, E) * (E.even ? 1 : PRICE[id]); c.warn += 0.10 * MA.pow(ctl.limits / 100, 3) * (1 + E.wet[zoneOf[CN[id].tight]] * 0.5);
        if (CN[id].squeeze > 0.0012) { const room = c.der.clear - ((k.mass + c.fuel * 0.745) * CN[id].squeeze + 0.58 * c.der.cla * 0.55) * c.v * c.v / c.der.spring; if (room < c.room || c.room === undefined) c.room = room; if (room < 0) { c.floor = MA.min(0.6, c.floor - room * 0.4 * (c.age ?? 1)); c.hits = (c.hits ?? 0) + 1; c.bump = (c.bump ?? 0) + MA.min(1, -room * 12); } }
      }
      if (c.biasOff !== undefined) { S.brakeBias = idealBias(D, c.fuel, S.wing, c.biasOff); bf = MA.min(0.9, MA.max(0.3, 0.62 + (S.brakeBias - 52) / 160)); frb = 0.60 + (S.brakeBias - 52) / 250; }
      c.seg = seg; c.latched = false; ctl = ctlOf(c, seg); if (seen) seen(c, seg); planLap(c, D, ctl, E);
    }
    if (!c.latched && afterAt[j]) { c.latched = true; c.outX = ctl.exit; c.outE = ctl.engine; }
    const v = c.v, m = k.mass + c.fuel * 0.745, look = (c.s + v * 0.1) / TDS, pj = MA.floor(look), pf = look - pj, target = P[pj % TN] * (1 - pf) + P[(pj + 1) % TN] * pf;
    const drag = (0.58 * c.der.cda * (1 + 0.25 * c.dmg) * (1 - 0.20 * (E.tow ?? 0)) * v * v + 0.014 * m * 9.81) / m + slope[j], cap = c.mu * (9.81 + 0.58 * c.clan * v * v / m), ay = MA.abs(kay[j]) * v * v, us = MA.min(0.99, ay / (cap * 1.02)), left = MA.sqrt(1 - us * us);
    let ax, mode, pw = 0;
    if (v > target + 0.02) { ax = MA.max((target - v) / 0.1, -cap * left * 1.02 - drag); mode = ax < -drag - 0.6 ? 2 : 1; }
    else {
      let coast = false; if (ctl.lift > 0) { const rest = ((CN[seg].tight + TN - j) % TN) * TDS; if (rest < 900) coast = P[(j + MA.floor(MA.min(ctl.lift, rest) / TDS + 0.5)) % TN] < v - 0.5; }
      if (coast) { ax = -drag - 0.45; mode = 1; } else {
        const e = c.outX / 100, hot = 1 - 0.30 * un((c.Te - 104) / 16), gear = v < 62 ? 1 - (1 - c.der.low) * un((62 - v) / 34) : 1, p = k.power * (0.80 + 0.20 * c.outE / 100) * hot * (0.92 + 0.08 * c.eng) * gear * pAir * D.power * dev.engine, gr = cap * 0.60 * (0.74 + 0.28 * e) * left, want = p / MA.max(v, 8) / m;
        c.spin = want > gr ? e : 0; ax = MA.min(want, gr) - drag; if (v > c.der.vmax && ax > 0) ax = 0; if (v + ax * 0.1 > target) ax = (target - v) / 0.1; mode = 0; pw = MA.max(0, (ax + drag) * m * v);
      }
    }
    c.v = MA.max(4, v + ax * 0.1); const go = (v + c.v) * 0.05; c.pw += pw; if (mode === 2) c.bw += -(ax + drag) * m * v;
    const along = mode === 2 ? ax + drag : mode === 0 ? pw / m / MA.max(v, 8) * 0.75 : 0, load = MA.min(1.15, MA.sqrt(ay * ay + along * along) / MA.max(cap, 1)), l2 = load * load, rub = (0.10 * l2 + 0.90 * l2 * l2 * l2) * v * (9.81 + 0.58 * c.clan * v * v / m);
    const sg = MA.sign(kay[j]) * MA.min(1, ay / 6), slip = c.spin && mode === 0 ? 1 + 1.1 * MA.max(0, c.spin - 0.6) : 1, lock = mode === 2 ? 1 + 0.9 * MA.max(0, ctl.brake / 100 - 0.75) : 1, bb = c.bal * 1.2, fr = mode === 2 ? frb : mode === 0 && ay < 8 ? 0.30 : 0.5 - (bb < -0.12 ? -0.12 : bb > 0.12 ? 0.12 : bb), lf = 0.5 - 0.23 * sg;
    h[0] += rub * fr * lf * lock; h[1] += rub * fr * (1 - lf) * lock; h[2] += rub * (1 - fr) * lf * slip; h[3] += rub * (1 - fr) * (1 - lf) * slip;
    c.t += 0.1; if (c.s >= PIT_IN || c.s < PIT_OUT) c.lane = (c.lane ?? 0) + 0.1; c.s += go;
    if (c.s >= L) { c.s -= L; const at = c.t - c.s / c.v; if (c.started) { n++; times.push(at - t0); if (onLap) onLap(c, at - t0); } c.started = true; t0 = at; c.lap0 = t0; }
  }
  c.ctl = ctl; return times;
}
// ---- learning the real track from practice ----
const FP = []; // name, index, mean, sd, tyre it belongs to
for (let k = 0; k < 4; k++) { FP.push(['tg', k, 1, 0.0145, k], ['tw', k, 1, 0.2, k], ['tb', k, 0, 5.8, k]); }
for (const [n, m, s] of [['drop', 1.65, 0.5], ['heat', 1, 0.058], ['drag', 1, 0.023], ['down', 1, 0.029], ['power', 1, 0.0115], ['fuel', 1, 0.035], ['cooling', 1, 0.07], ['ewear', 1, 0.14], ['bheat', 1, 0.058], ['pwear', 1, 0.115], ['bal', 0, 0.035], ['bias', 0, 2.9], ['clear', 0, 0.00145], ['cliff', 0, 0.046]]) FP.push([n, -1, m, s, -1]);
const dayFrom = x => { const D = DAY0(); FP.forEach(([n, k, m, s], i) => { const v = m + s * x[i]; if (k < 0) D[n] = v; else D[n][k] = v; }); return D; };
const SD = [0.6, 0.08, 0.7, 0.7, 0.7, 0.7, 0.45, 0.45, 0.45, 0.45, 0.6, 5, 5, 0.1, 0.03, 0.4, 0.45, 0.4], NR = SD.length;
const rowOf = (v, dt, T, W, Te, Tb, bal, fuel, floor, pads, eng) => [v, dt, T[0], T[1], T[2], T[3], W[0], W[1], W[2], W[3], Te, Tb[0], Tb[1], bal, fuel, floor, pads, eng];
function practiceRun(b, o) {
  const rows = []; let last = 0; const ctl = o.controls;
  const r = b.practice({ setup: o.setup, tyre: o.tyre, fuel: o.fuel, laps: o.laps, controls: s => { rows.push(rowOf(s.speed, s.time - last, s.tyres.temp, s.tyres.wear, s.engineTemp, s.brakeTemp, s.balance, s.fuel, s.floor, s.pads, s.engineHealth)); last = s.time; return ctl; } });
  return r ? { ...o, rows, n: r.laps.length, res: r } : null;
}
function modelRun(run, D, cls, dv, E, pace) {
  const c = newCar(cls, { setup: run.setup, tyre: run.tyre, fuel: run.fuel, dev: dv, T: [E.air, E.air, E.air, E.air], pace }), rows = []; let last = 0;
  runLaps(c, D, E, () => run.controls, run.n, c => { rows.push(rowOf(c.v * 3.6, c.t - last, c.T, c.wear.map(x => x * 100), c.Te, c.Tb, c.bal * 100, c.fuel, c.floor * 100, c.pads * 100, c.eng * 100)); last = c.t; });
  return rows;
}
function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (MA.abs(A[r][i]) > MA.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (f) { for (let k = i; k < n; k++) A[r][k] -= f * A[i][k]; b[r] -= f * b[i]; } } } for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; } return b; }
function fitDay(runs, cls, dv, E, pace, rounds = 5) {
  let x = FP.map(() => 0); const nP = FP.length, kinds = runs.map(r => TYK.indexOf(r.tyre)); let J = null;
  const flat = rows => { const f = new Floats(rows.length * NR); rows.forEach((r, i) => { for (let k = 0; k < NR; k++) f[i * NR + k] = r[k] / SD[k]; }); return f; };
  const real = runs.map(r => flat(r.rows)), sims = x => runs.map(r => flat(modelRun(r, dayFrom(x), cls, dv, E, pace)));
  for (let it = 0; it < rounds; it++) {
    const now = sims(x); if (it < 3) J = FP.map((p, i) => { const y = [...x], z = [...x]; y[i] += 0.8; z[i] -= 0.8; const D = dayFrom(y), D2 = dayFrom(z); return runs.map((r, q) => { if (p[4] >= 0 && p[4] !== kinds[q]) return null; const a = flat(modelRun(r, D, cls, dv, E, pace)), c = flat(modelRun(r, D2, cls, dv, E, pace)); return a.map((v, j) => (v - c[j]) / 1.6); }); });
    const A = FP.map((_, i) => FP.map((_, j) => i === j ? 1 : 0)), g = x.map(v => -v);
    runs.forEach((r, q) => { const n = MA.min(real[q].length, now[q].length), on = FP.map((_, i) => i).filter(i => J[i][q]);
      for (let j = 0; j < n; j++) { const e = real[q][j] - now[q][j], w = MA.min(1, 2 / MA.max(1e-9, MA.abs(e))) * 0.25; for (const a of on) { const Ja = J[a][q][j]; if (Ja === 0) continue; g[a] += w * Ja * e; const Aa = A[a]; for (const b of on) if (b <= a) Aa[b] += w * Ja * J[b][q][j]; } } });
    for (let i = 0; i < nP; i++) for (let j = i + 1; j < nP; j++) A[i][j] = A[j][i];
    const d = solve(A, g); x = x.map((v, i) => MA.max(-2.2, MA.min(2.2, v + MA.max(-1.5, MA.min(1.5, d[i]))))); if (MA.max(...d.map(MA.abs)) < 0.01) break;
  }
  return x;
}
const mid = { lift: 0, brake: 78, corner: 78, exit: 80, engine: 95, limits: 8 };
const TESTS = (hyper, wetNow) => { const S = o => ({ wing: 50, gearing: 30, brakeBias: 48, balance: 48, stiffness: 80, rideHeight: hyper ? 72 : 82, pressureFront: 58, pressureRear: 60, radiator: 35, brakeDucts: 25, ...o }); return wetNow ? [
  { tyre: 'wet', laps: 9, fuel: 70, setup: S({ wing: 65, stiffness: 50 }), controls: mid }, { tyre: 'wet', laps: 6, fuel: 50, setup: S({ wing: 35, brakeBias: 60, balance: 60 }), controls: mid }, { tyre: 'medium', laps: 5, fuel: 60, setup: S({ brakeBias: 40, balance: 38 }), controls: { ...mid, corner: 60, brake: 60, exit: 60 } }, { tyre: 'soft', laps: 4, fuel: 60, setup: S({ rideHeight: 45 }), controls: { ...mid, corner: 60, brake: 60, exit: 60 } }, { tyre: 'hard', laps: 3, fuel: 60, setup: S(), controls: { ...mid, corner: 60, brake: 60, exit: 60 } }] : [
  { tyre: 'soft', laps: 9, fuel: 60, setup: S({ wing: 68, brakeBias: 40, balance: 38 }), controls: { ...mid, engine: 100 } }, { tyre: 'medium', laps: 8, fuel: 80, setup: S({ wing: 38, brakeBias: 58, balance: 60 }), controls: { ...mid, corner: 82, brake: 82, exit: 85 } }, { tyre: 'hard', laps: 6, fuel: 50, setup: S({ pressureFront: 45, pressureRear: 45 }), controls: { ...mid, corner: 82, exit: 85, lift: 130 } }, { tyre: 'soft', laps: 3, fuel: 100, setup: S({ rideHeight: hyper ? 40 : 50 }), controls: mid }, { tyre: 'wet', laps: 4, fuel: 40, setup: S(), controls: mid }]; };
function learn(b, cls, dv) {
  const wet = b.wet.reduce((a, x) => a + x, 0) / 3, E = { air: b.air, ground: b.trackTemp, wet: [wet, wet, wet], dark: false }, pace = b.session === 'qualifying' && cls === 'gt3' ? 0.0145 : 0, runs = [];
  for (const t of TESTS(cls === 'hypercar', wet > 0.12)) { t.fuel = MA.min(110, MA.max(t.fuel, t.laps * 4.9 * SCALE + 6)); const r = practiceRun(b, t); if (r && r.rows.length) runs.push(r); }
  return fitDay(runs, cls, dv, E, pace);
}
// ---- the strategist ----
export const name = 'Trackside Learner';
export const development = { hypercar: { engine: 5, aero: 41, cooling: 9, tyres: 17, fuel: 28 }, gt3: { engine: 10, aero: 33, cooling: 16, tyres: 22, fuel: 19 } };
let LANE = 27, PRICE = []; const WARN = 2.5, BUMP = 2.2, BASE = 3, TYT = 13, FLOW = 2.7, WARM = 0.6;
// Seconds a mistake costs at each corner: a slip or a spin, and in the quicker ones now and then a crash.
const setPrice = crash => { PRICE = CN.map(c => c.speed < 90 ? 8 : 8 + 0.035 * crash * (0.6 + 0.4 * un(c.speed / 230))); };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, lim = (x, a, b) => x < a ? a : x > b ? b : x;
const FIRST = { gt3: { setup: { wing: 58, gearing: 29, brakeBias: 48, balance: 47, stiffness: 84, rideHeight: 80, pressureFront: 57, pressureRear: 61, radiator: 38, brakeDucts: 26 }, off: -1, g: { lift: 0, brake: 85, corner: 82.5, exit: 85, engine: 100, limits: 22 } },
  hypercar: { setup: { wing: 60, gearing: 12, brakeBias: 46, balance: 48, stiffness: 86, rideHeight: 70, pressureFront: 58, pressureRear: 61, radiator: 26, brakeDucts: 21 }, off: -2, g: { lift: 5, brake: 84, corner: 82.5, exit: 86, engine: 100, limits: 20 } } };
// Pushing is spent where it buys time: every corner gets its own share, from what a little more grip, braking or throttle is worth there on this track.
function lapTime(k, m, cda, cla, lat, stop, exit, mu) {
  const n = TN, V = new Floats(n), dn = 0.58 * cla / m, cap = new Floats(n);
  for (let j = 0; j < n; j++) { const den = curve[j] / sq(lat[segAt[j]]) - mu * dn - mu * kzz[j]; V[j] = den > 1e-5 ? MA.min(95, MA.sqrt(mu * 9.81 * (1 + camber[j] * 0.9 / mu) / den)) : 95; }
  for (let q = 0, j = n - 1; q < 2 * n; q++, j = j ? j - 1 : n - 1) { const v2 = sq(V[(j + 1) % n]), c = mu * (9.81 + dn * v2), i = segAt[j], us = MA.min(0.985, curve[j] * v2 / (c * sq(lat[i]))), r = MA.sqrt(v2 + 2 * MA.max(1.5, c * stop[i] * MA.sqrt(1 - us * us) + 0.58 * cda * v2 / m + slope[j]) * TDS); if (r < V[j]) V[j] = r; }
  for (let q = 0, j = 0; q < 2 * n; q++, j = (j + 1) % n) { const v = V[j], c = mu * (9.81 + dn * v * v), us = MA.min(0.99, curve[j] * v * v / c), i = (j - CN[segAt[j]].tight + n) % n < n / 2 ? segAt[j] : (segAt[j] + NC - 1) % NC, ax = MA.min(k.power / v / m, c * 0.6 * exit[i] * MA.sqrt(1 - us * us)) - 0.58 * cda * v * v / m - 0.137 - slope[j], r = MA.sqrt(MA.max(16, v * v + 2 * ax * TDS)), w = (j + 1) % n; if (r < V[w]) V[w] = r; }
  let t = 0; for (let j = 0; j < n; j++) t += TDS / V[j]; return t;
}
function shares(cls) {
  const k = KL[cls], m = k.mass + 40, f = (a, b, c) => lapTime(k, m, k.cda * 1.25, k.cla * 3.4, a, b, c, k.mu * 0.97), L = CN.map(() => 0.994), B = CN.map(() => 0.93), X = CN.map(() => 0.97), t0 = f(L, B, X), up = (A, i, d) => A.map((x, q) => q === i ? x + d : x);
  const gain = { corner: CN.map((_, i) => t0 - f(up(L, i, 0.02125), B, X)), brake: CN.map((_, i) => t0 - f(L, up(B, i, 0.085), X)), exit: CN.map((_, i) => t0 - f(L, B, up(X, i, 0.07))) }, fast = c => un(c.speed / 230);      // for 25 points on the slider
  const best = (g, a, pw) => MA.min(1, MA.pow(MA.max(0, g) / MA.max(1e-6, pw * a), 1 / (pw - 1)));
  const x = { corner: CN.map((c, i) => best(gain.corner[i], 0.0034 * 5 * PRICE[i] * 1.3, 2.6)), brake: CN.map((c, i) => best(gain.brake[i], 0.0034 * 2 * un((c.entry - c.speed) / 120) * PRICE[i] * 1.3, 2.8)), exit: CN.map((c, i) => best(gain.exit[i], 0.0034 * 2.4 * (1 - fast(c)) * PRICE[i] * 1.3, 2.8)) };
  const top = mean(gain.corner); REL = { limits: gain.corner.map(g => MA.min(1.6, MA.sqrt(MA.max(0.02, g / top)))) };
  for (const q in x) { const u = mean(x[q].filter(v => v > 0.02)) || 1; REL[q] = x[q].map(v => MA.min(2.2, v / u)); } return x;
}
const spread = (g, r) => g <= 75 ? g : MA.min(97, 75 + (g - 75) * r);
const shape = (g, i) => { const o = { ...g }; if (!REL) return o; o.corner = spread(g.corner, REL.corner[i]); o.brake = spread(g.brake, REL.brake[i]); o.exit = spread(g.exit, REL.exit[i]); o.limits = MA.min(100, g.limits * REL.limits[i]); if (CN[(i + 1) % NC].run < 25) o.engine = MA.min(g.engine, 80); return o; };
const sheet = g => CN.map((_, i) => shape(g, i));
const airCurve = (b, h) => { const f = x => MA.cos((b.start + x - 15) / 24 * 6.283); return b.air + 6 * (f(h) - f(0)); };
const groundAt = (start, air, h, rain) => air + 1 + 17 * 0.65 * un(MA.sin(((start + h) % 24 - 6.5) / 14 * MA.PI)) * (rain ? 0.15 : 1);
const nightAt = (start, h) => { const x = (start + h) % 24; return x < 6.5 || x > 20.5; };

// Cost of one lap in a stint of n laps: time, risk, refuelling and its share of the stops.
function stintCost(X, p, o) {
  const { D, E, cls, dv } = X, n = o.n, most = lim(MA.round(6 / SCALE), 3, 9), sims = o.sims ?? (n > 2 * most ? most : MA.max(3, MA.round(n / 2)));
  const c = newCar(cls, { setup: p.setup, tyre: o.tyre, fuel: MA.min(110, o.fuel ?? n * (X.per ?? 4.4 * SCALE) * 1.07 + 1.5), dev: dv, Tb: [430, 400], Te: 92, pace: o.pace ?? 0 }); c.age = n / sims; c.biasOff = p.off;
  const S = sheet(p.g), t = runLaps(c, D, o.E ?? E, (_, s) => S[s], sims), T = mean(t), per = c.used / (sims + 0.0144), eng = (1 - c.eng) / sims, pads = (1 - c.pads) / sims;
  const risk = (c.risk + c.warn * WARN + (c.bump ?? 0) * BUMP) / sims, W = MA.max(...c.wear);
  return { T, per, eng, pads, risk, W, wear: c.wear, Te: c.Te, c, over: MA.max(0, per * (n + 0.4) - 109.5) };
}
function raceCost(X, p, plan) {
  const N = X.N, n = N / (plan.stops + 1), x = stintCost(X, p, { n, tyre: plan.tyre }), refuel = plan.stops ? MA.max(0, x.per * N - 110) / FLOW + (110 / x.per > N ? N * x.per / FLOW / 2 : 0) : 0;
  const stops = plan.stops * (LANE + BASE * X.dv.pits + TYT * X.dv.pits) + refuel + (x.pads * N > 0.8 ? 35 * X.dv.pits * MA.min(1, (x.pads * N - 0.8) * 10) : 0), wear = x.eng * N;
  return x.T + x.risk + stops / N + x.over * 6 / n + MA.max(0, wear - 0.33) * 40 + wear * 1.7 + MA.max(0, x.W - 0.78 - X.D.cliff) * 8;
}
function tune(f, p, rounds, keys) {
  p = { setup: { ...p.setup }, off: p.off, g: { ...p.g } }; let best = f(p);
  const K = keys ?? ['s.wing', 's.rideHeight', 's.pressureFront', 's.pressureRear', 's.balance', 's.radiator', 's.gearing', 's.stiffness', 's.brakeDucts', 'off', 'g.corner', 'g.exit', 'g.brake', 'g.engine', 'g.lift', 'g.limits'], way = {};
  const get = k => k === 'off' ? p.off : k[0] === 's' ? p.setup[k.slice(2)] : p.g[k.slice(2)], set = (k, v) => { if (k === 'off') p.off = v; else if (k[0] === 's') p.setup[k.slice(2)] = v; else p.g[k.slice(2)] = v; };
  for (let r = 0; r < rounds; r++) for (const k of K) {
    const step = (k === 'g.lift' ? 24 : k === 'off' ? 5 : k[0] === 'g' ? 4 : 12) * [1, 0.5, 0.25, 0.12][MA.min(r, 3)], lo = k === 'off' ? -30 : k === 'g.lift' ? 0 : 1, hi = k === 'off' ? 30 : k === 'g.lift' ? 300 : 100;
    for (const d of (way[k] ?? 1) > 0 ? [1, -1] : [-1, 1]) { let won = false; for (let q = 0; q < 5; q++) { const was = get(k), v = lim(was + d * step * (q > 1 ? 1.6 : 1), lo, hi); if (v === was) break; set(k, v); const c = f(p); if (c < best - 0.0005) { best = c; won = true; way[k] = d; } else { set(k, was); break; } } if (won) break; }
  }
  return { p, best };
}
// The best values hang together (wing with balance, ride height with stiffness), so one at a time gets stuck: this tries them all at once and learns which way pays (an evolution strategy).
const DIALS = [['s.wing', 12], ['s.rideHeight', 18], ['s.pressureFront', 6], ['s.pressureRear', 6], ['s.balance', 8], ['s.radiator', 10], ['s.gearing', 14], ['s.stiffness', 18], ['s.brakeDucts', 12], ['off', 4], ['g.corner', 3], ['g.exit', 3], ['g.brake', 4], ['g.engine', 5], ['g.lift', 22], ['g.limits', 5]];
function polish(f, from, best, n, sig = 0.35) {
  const d = DIALS.length, u = (s => () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296; })(7), N = () => MA.sqrt(-2 * MA.log(u())) * MA.cos(6.2832 * u()), ccov = 2 / (d * d + 6), cc = 2 / (d + 2), pt = 2 / 11, cp = 1 / 12;
  const vec = p => DIALS.map(([k, s]) => (k === 'off' ? p.off : k[0] === 's' ? p.setup[k.slice(2)] : p.g[k.slice(2)]) / s);
  const back = v => { const o = { setup: { ...from.setup }, g: { ...from.g }, off: 0 }; DIALS.forEach(([k, s], i) => { const x = k === 'off' ? lim(v[i] * s, -30, 30) : k === 'g.lift' ? lim(v[i] * s, 0, 300) : lim(v[i] * s, 1, 100); if (k === 'off') o.off = x; else if (k[0] === 's') o.setup[k.slice(2)] = x; else o.g[k.slice(2)] = x; }); return o; };
  let x = vec(from), ps = pt, pc = x.map(() => 0), C = x.map((_, i) => x.map((_, j) => i === j ? 1 : 0)), A = C;
  const root = C => { const L = C.map(r => r.map(() => 0)); for (let i = 0; i < d; i++) for (let j = 0; j <= i; j++) { let t = C[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = i === j ? MA.sqrt(MA.max(1e-10, t)) : t / L[j][j]; } return L; };
  for (let q = 0; q < n; q++) {
    const z = x.map(N), y = A.map(r => r.reduce((a, v, j) => a + v * z[j], 0)), v = vec(back(x.map((a, i) => a + sig * y[i]))), c = f(back(v)), ok = c < best; ps = (1 - cp) * ps + (ok ? cp : 0);
    if (ok) { best = c; x = v; const go = ps < 0.44; pc = pc.map((a, i) => (1 - cc) * a + (go ? MA.sqrt(cc * (2 - cc)) * y[i] : 0)); C = C.map((r, i) => r.map((a, j) => (1 - ccov) * a + ccov * (pc[i] * pc[j] + (go ? 0 : cc * (2 - cc) * a)))); A = root(C); }
    sig *= MA.exp((ps - pt / (1 - pt) * (1 - ps)) / (1 + d / 2));
  }
  return { p: back(x), best };
}
// Three cars to start from: for a track with dips to clear, for one that is flat and slow, and one in between.
const starts = cls => { const F = FIRST[cls]; return [F, { ...F, setup: { ...F.setup, wing: 85, stiffness: 15, rideHeight: 20, balance: 36, radiator: 50 } }, { ...F, setup: { ...F.setup, wing: 62, stiffness: 45, rideHeight: 60, balance: 42, radiator: 50 } }]; };
const firstOf = (f, cls) => starts(cls).map(p => tune(f, p, 1)).sort((a, b) => a.best - b.best)[0].p;
const cached = (m, b, cls, dv) => { if (!m.x) m.x = learn(b, cls, dv); const D = dayFrom(m.x); D.clear -= 0.0006; return D; };

const RATIO = () => LAPS.hypercar / LAPS.gt3 - 0.012;
const begin = b => { useTrack(b.track); for (const k in LAPS) LAPS[k] = b.classes[k].typicalLap; };
export function prepare(b) {
  begin(b); const cls = b.class, dv = devOf(development[cls]), m = b.memory, D = cached(m, b, cls, dv), mins = b.race.minutes, start = b.race.startHour, w0 = mean(b.wet); setPrice(m.crash = mins > 900 ? 420 : mins > 200 ? 280 : mins > 30 ? 160 : 110);
  const hrs = mins / 60, at = Array.from({ length: 12 }, (_, i) => (i + 0.5) / 12 * hrs), air = mean(at.map(h => airCurve({ air: b.air, start }, h))), ground = mean(at.map(h => groundAt(start, airCurve({ air: b.air, start }, h), h)));
  const near = b.forecast.filter(f => f.minutes <= MA.max(20, mins)), rainy = near.filter(f => f.chance > 50 && f.mm > 0.4).length / near.length, soak = mins <= 60 && (w0 > 0.3 && rainy > 0.4);
  const X = { D, E: { air, ground: soak ? air + 3 : ground, wet: soak ? [0.55, 0.55, 0.55] : [0, 0, 0], dark: false, warm: WARM }, cls, dv }; shares(cls); const quick = stintCost(X, FIRST[cls], { n: MA.max(4, MA.round(12 / SCALE)), tyre: 'medium' }), lap0 = quick.T * 0.995; X.per = quick.per;
  { const c = quick.c, on = c.lane / (c.t / quick.T); LANE = m.lane = (TN * TDS - PIT_IN + PIT_OUT) / (60 / 3.6) - on + 1.5; }
  // how many laps, and which tyre and number of stops go best with this track
  const plans = []; X.N = MA.ceil(mins * 60 / lap0 + 0.15) * (mins > 100 ? 0.965 : 1); const least = MA.max(0, MA.ceil(X.N * quick.per * 0.985 / 110 - 0.02) - 1);
  for (const tyre of soak ? ['wet'] : ['soft', 'medium', 'hard']) for (const k of [0, 1, 2]) if (mins > 30 || k === 0) plans.push({ tyre, stops: least + k });
  const root = firstOf(p => raceCost(X, p, plans[0]), cls); for (const q of plans) { const t = tune(p => raceCost(X, p, q), root, 1, ['s.wing', 's.pressureFront', 's.pressureRear', 's.rideHeight', 'g.lift', 'g.corner']); q.p = t.p; q.cost = t.best; }
  plans.sort((a, b) => a.cost - b.cost); const top = plans.slice(0, 3); for (const q of top) { const t = tune(p => raceCost(X, p, q), q.p, 2); q.p = t.p; q.cost = t.best; } top.sort((a, b) => a.cost - b.cost);
  const best = top[0], fb = p => raceCost(X, p, best), pol = polish(fb, best.p, best.cost, 260), fin = tune(fb, pol.p, 3); let p = fin.p;
  m.p = p; m.start = start; m.plan = best.tyre + '/' + best.stops; m.cost = fin.best; m.dev = dv; m.air0 = b.air;
  const s = stintCost(X, p, { n: MA.min(25 / SCALE, X.N / (best.stops + 1)), tyre: best.tyre }); m.per = s.per; m.padRate = s.pads * 100; m.lap = s.T;
  const slickNow = w0 < 0.14, tyre = slickNow ? (soak || best.tyre === 'wet' ? 'medium' : best.tyre) : 'wet';
  // enough for the whole race if it fits
  const lead = cls === 'gt3' ? s.T * RATIO() : s.T, flag = MA.ceil((mins * 60 - 4) / lead) * lead, N = MA.ceil((flag - 3) / s.T), tight = 1 - ((flag / s.T) % 1), all = (N + 0.35) * s.per + (cls === 'gt3' && tight < 0.12 ? 2 : 0);
  let fuel = MA.min(110, all); if (best.stops > 0 && all > 110) fuel = 110; if (best.stops > 0 && all < 215 && mins < 100) fuel = lim(all * 0.62, all - 108, 110);
  m.tables = null; m.fuel0 = fuel; tablesNow(m, D, cls, X.E, true);
  // a day in traffic is hotter than practice, and the GT3 engine suffers most
  if (mins > 900 && cls === 'gt3') p.setup.radiator = MA.min(100, p.setup.radiator + 18);
  return { setup: p.setup, tyre, fuel, driver: b.crew ? b.crew[0].name : undefined };
}
export function qualify(b) {
  begin(b); const cls = b.class, dv = devOf(development[cls]), m = b.memory, D = cached(m, b, cls, dv), w = mean(b.wet), pace = cls === 'gt3' ? 0.0145 : 0, E = { air: b.air, ground: b.trackTemp, wet: [w, w, w], dark: nightAt(b.race.startHour, 0), even: true }; setPrice(200); shares(cls);
  const guess = LAPS[cls] * 0.985, runs = lim(MA.floor(720 / guess), 2, 9), FQ = (720 / guess + 1.05) * 4.1 * SCALE;
  let best = null, need = 0; for (const tyre of w > 0.14 ? ['wet'] : ['soft', 'medium']) {
    const f = p => { const c = newCar(cls, { setup: p.setup, tyre, fuel: FQ, dev: dv, T: [b.air, b.air, b.air, b.air], pace, slips: cls === 'gt3' ? 2 : 1 }); c.biasOff = p.off; const S = sheet(p.g), t = runLaps(c, D, E, (_, s) => S[s], runs), z = t.slice(1).sort((a, b) => a - b); need = c.used; return z[0] * 0.8 + (z[1] ?? z[0]) * 0.2 + (c.risk * 2.5 + c.warn * 1.0 + (c.bump ?? 0) * 1) / runs; };
    let t = tune(f, firstOf(f, cls), 1); t = polish(f, t.p, t.best, 200); t = tune(f, t.p, 3); if (!best || t.best < best.best) { f(t.p); best = { ...t, tyre, fuel: need / (runs + 0.01) * (720 / (t.best || guess) + 1.05) + 0.4 }; } }
  const S = sheet(best.p.g), p = best.p;
  return { setup: p.setup, tyre: best.tyre, fuel: MA.min(110, best.fuel), driver: b.crew?.[0].name, controls: s => ({ ...S[s.corner], brakeBias: idealBias(D, s.fuel, p.setup.wing, p.off), attack: 30, defend: 1, say: s.lap < 2 ? 'Warming the tyres' : 'Pushing for a lap time' }) };
}
// Lap cost by tyre and age, by fuel, by water and by fuel saving: what the race planner works with.
let AGES = 46; const WETS = [0, 0.06, 0.12, 0.2, 0.32, 0.5, 0.75, 1], LIFTS = [0, 50, 100, 170, 250, 340];
function tableJobs(m, D, cls, E) {
  AGES = MA.ceil(MA.max(30, 48 / SCALE)); const NL = lim(MA.round(30 / SCALE), 14, 48);
  const p = m.p, dv = m.dev, S = sheet(p.g), N = { tyre: {}, wear: {}, wet: {}, eco: [] }, car = (tyre, o) => { const c = newCar(cls, { setup: p.setup, tyre, fuel: 55, dev: dv, Tb: [430, 400], Te: 92, ...o }); c.biasOff = p.off; return c; }, cost = c => c.risk + c.warn * WARN + (c.bump ?? 0) * BUMP, jobs = [];
  const D0 = { ...D, fuel: 0 }; // the tank stays as it is
  for (const k of ['soft', 'medium', 'hard']) jobs.push(() => { const c = car(k, { T: [E.air, E.air, E.air, E.air] }), a = []; let was = 0; const W = []; runLaps(c, D0, { ...E, wet: [0, 0, 0] }, (_, s) => S[s], NL, null, (c, t) => { const r = cost(c); a.push(t + r - was); was = r; W.push(MA.max(...c.wear)); });
    const rate = W[NL - 1] - W[NL - 2]; while (a.length < AGES) { const w = MA.min(1, W.at(-1) + rate), cl = w - D.cliff; a.push(a[NL - 1] + SCALE * (0.7 * (cl > 0.8 ? 0.32 * sq((cl - 0.8) / 0.2) * 100 : 0) + (a.length - NL + 1) * 0.1)); W.push(w); } for (let i = 2; i < AGES; i++) if (W[i] > 0.86 + D.cliff) a[i] += 3 * SCALE; N.tyre[k] = a; N.wear[k] = W; });
  jobs.push(() => { const f = fuel => { const c = car('medium', { fuel, T: [85, 85, 80, 80] }); return mean(runLaps(c, D0, { ...E, wet: [0, 0, 0] }, (_, s) => S[s], 4)) + cost(c) / 4; }; N.cf = MA.max(0.01, (f(95) - f(15)) / 80); });
  jobs.push(() => { const f = d => { const c = car('medium', { T: [85, 85, 80, 80] }); c.dmg = d; return mean(runLaps(c, D0, { ...E, wet: [0, 0, 0] }, (_, s) => S[s], 3)); }; N.dmg = (f(0.1) - f(0)) / 0.1; });
  for (const k of ['soft', 'medium', 'hard', 'wet']) WETS.forEach((w, i) => jobs.push(() => { (N.wet[k] ??= [])[i] = (() => { if (k !== 'wet' && w > 0.8) return LAPS[cls] * 1.65; const c = car(k, { T: k === 'wet' ? [60, 60, 56, 56] : [75, 75, 70, 70] }), t = runLaps(c, D0, { ...E, wet: [w, w, w] }, (_, s) => soften(S[s], k, w), 3); return t[2] * 0.6 + t[1] * 0.4 + cost(c) / 3; })(); }));
  LIFTS.forEach((l, i) => jobs.push(() => { N.eco[i] = (() => { const c = car(m.kind && m.kind !== 'wet' ? m.kind : 'medium', { fuel: 60, T: [85, 85, 80, 80] }), t = runLaps(c, D, { ...E, wet: [0, 0, 0] }, (_, s) => ({ ...S[s], lift: MA.max(S[s].lift, l) }), 5); return { lift: MA.max(l, p.g.lift), t: mean(t.slice(1)) + cost(c) / 5, per: c.used / 5.0144, eng: (1 - c.eng) / 5 }; })(); }));
  jobs.push(() => { N.per = N.eco[0].per; const t0 = N.eco[0].t; let low = 0; for (const e of N.eco) { e.t = low = MA.max(low, e.t - t0); e.f = e.per / N.per; } N.eng = N.eco[0].eng; });
  return { N, jobs };
}
function tablesNow(m, D, cls, E) { const { N, jobs } = tableJobs(m, D, cls, E); for (const j of jobs) j(); m.tables = N; }
// How hard to push when mistakes are likelier than usual: water, night, cold tyres, a tired or less experienced driver.
const ease = (c, f) => { if (f <= 1.02) return c; const q = MA.pow(f, -0.6), e = x => x > 75 ? 75 + (x - 75) * q : x; return { ...c, corner: e(c.corner), brake: e(c.brake), exit: e(c.exit) }; };
const soften = (c, kind, w) => ease(c, 1 + (kind === 'wet' ? 0.35 : 2.2) * w);
const at1 = (xs, ys, x) => { let i = 1; while (i < xs.length - 1 && xs[i] < x) i++; const f = lim((x - xs[i - 1]) / (xs[i] - xs[i - 1]), 0, 1); return ys[i - 1] + f * (ys[i] - ys[i - 1]); };
// extra time a lap for using only this share of the normal fuel
const ecoCost = (T, f) => { if (f >= 1) return 0; const e = T.eco; for (let i = 1; i < e.length; i++) if (f >= e[i].f) return e[i - 1].t + (e[i - 1].f - f) / MA.max(1e-6, e[i - 1].f - e[i].f) * (e[i].t - e[i - 1].t); return 1e3; };
const ecoLift = (T, f) => { if (f >= 1) return T.eco[0].lift; const e = T.eco; for (let i = 1; i < e.length; i++) if (f >= e[i].f) return e[i - 1].lift + (e[i - 1].f - f) / MA.max(1e-6, e[i - 1].f - e[i].f) * (e[i].lift - e[i - 1].lift); return e.at(-1).lift; };
// Water on the track over the next laps, from the forecast.
function waterAhead(s, D, lap, n) {
  const F = s.forecast, now = mean(s.rain), mmAt = t => { let a = { minutes: 0, mm: now, chance: now > 0.05 ? 99 : 0 }; for (const f of F) { const y = f.chance > 50 ? f.mm : 0, x = a.chance > 50 ? a.mm : 0; if (t <= f.minutes) return x + (y - x) * (t - a.minutes) / (f.minutes - a.minutes); a = f; } return 0; };
  let w = mean(s.wet); const out = [], g = s.trackTemp; for (let i = 0; i < n; i++) { let sum = 0; const q = lap / 6; for (let j = 0; j < 6; j++) { const mm = mmAt((i + (j + 0.5) / 6) * lap / 60); for (let u = 0; u < 4; u++) w = un(w + (mm > 0.05 ? (un(0.25 + mm / 5) - w) * q / 4 / 260 * (1 + mm / 3) : -(0.0006 + MA.max(0, g - 8) * 0.000035) * q / 4 * (0.5 + w))); sum += w; } out.push(sum / 6); if (i * lap > 11000) { while (out.length < n) out.push(0); break; } } return out;
}
// What a stop really costs behind the safety car: the queue is driven on paper with and without it. Cheap for a car that can catch the queue again,
// but a car that lets the leader go by while it stands in the pits is held up behind him and loses a good part of a lap.
function cautionStop(s, m, lap, work) {
  const key = s.time; if (m.paperAt !== key) {
    m.paperAt = key; const L = TN * TDS, me = START[s.corner] * L, cars = s.rivals.filter(r => !r.inPit).map(r => me + (r.position < s.position ? 1 : -1) * r.gap * MA.max(20, L / (r.lastLap ?? 140))), gone = s.time - m.scFrom, ends = [0.2, 0.5, 0.8].map(q => { const a = MA.max(260, gone); return a >= 460 ? 5 : a + (460 - a) * q - gone; });
    const free = 0.9 * MA.min(50, L / lap), inAt = MA.floor(me / L) * L + PIT_IN + (PIT_IN < me % L ? L : 0), lane = (L - PIT_IN + PIT_OUT) / (60 / 3.6), T = MA.ceil(ends[2] / 2) * 2 + 2;
    const run = wk => { const d = [me, ...cars], n = d.length, v = d.map(() => 0), at = []; let pit = 0, left = 0;
      for (let t = 0; t <= T; t += 2) { for (const e of ends) if (t <= e && t + 2 > e) at.push(pit === 1 ? d[0] + (L - PIT_IN + PIT_OUT) * (1 - left / (lane + wk)) : d[0]);
        let top = -1; for (let i = 0; i < n; i++) if ((i || pit !== 1) && (top < 0 || d[i] > d[top])) top = i;
        for (let i = pit === 1 ? 1 : 0; i < n; i++) { let g = L; for (let j = pit === 1 ? 1 : 0; j < n; j++) if (j !== i) { const x = (((d[j] - d[i]) % L) + L) % L; if (x < g) g = x; } v[i] = i === top ? 30 : g < 16 ? 29 : g < 40 ? 34 : free; }
        for (let i = pit === 1 ? 1 : 0; i < n; i++) d[i] += v[i] * 2;
        if (wk !== null && pit === 0 && d[0] >= inAt) { pit = 1; left = lane + wk; } else if (pit === 1) { left -= 2; if (left <= 0) { pit = 2; d[0] = inAt + L - PIT_IN + PIT_OUT; } } }
      return at; };
    const stay = run(null); m.paper = [0, 25, 50, 80].map(w => { const x = run(w); return x.reduce((a, d, i) => a + (stay[i] - d), 0) / x.length / (L / lap); });
  }
  return 10 + 0.8 * at1([0, 25, 50, 80], m.paper, work) + 0.1 * work;      // measured against races with and without the stop
}
// Best way to the flag: V[i] is the cheapest way to drive the last i laps, starting in the pits.
function planRace(s, m, N, lap, o) {
  const T = m.tables, P = m.dev.pits, per = T.per * m.cal, W = waterAhead(s, null, lap, N + 1), K = TYK, base = MA.min(...K.slice(0, 3).map(k => T.tyre[k][3]));
  const wetX = K.map(k => W.map(w => w > 0.02 || k === 'wet' ? at1(WETS, T.wet[k], w) - (k === 'wet' ? base : T.wet[k][0]) : 0)), dry = K.map(k => k === 'wet' ? null : T.tyre[k]);
  // wet tyres are gone in ten laps on a dry road, and a worn-out tyre is hopeless in water
  const eat = W.map(w => SCALE * (1.8 + 8 * MA.exp(-w / 0.12))), gone = (x, w) => SCALE * (x < 80 ? 0 : x < 100 ? (x - 80) * 0.25 : 8 + 150 * w);
  const lapOf = (k, age, j, x = 0) => k === 3 ? wetX[3][j] + 0.03 * SCALE * SCALE * age + gone(x, W[j]) + (age === 0 ? 1.5 : 0) : dry[k][MA.min(AGES - 1, age)] - base + wetX[k][j];
  const tank = 109, nMax = MA.min(AGES - 1, MA.floor(tank / per / T.eco[3].f)), V = new Floats(N + 1), how = new Array(N + 1), pit = LANE + BASE * P;
  for (let i = 1; i <= N; i++) { V[i] = 1e9; const from = N - i; for (let k = 0; k < 4; k++) { let c = 0, x3 = 0; for (let n = 1; n <= nMax && n <= i; n++) { c += lapOf(k, n - 1, from + n - 1, x3); x3 += eat[from + n - 1]; const need = n * per, f = need > tank ? tank / need : 1, x = pit + TYT * P + MA.min(tank, need) / FLOW + c + T.cf * per * n * n / 2 + (f < 1 ? n * ecoCost(T, f) : 0) + V[i - n]; if (x < V[i]) { V[i] = x; how[i] = { k, n }; } } } }
  // from here: m more laps on these tyres, then a stop with or without new ones
  const kind = K.indexOf(s.tyres.kind), age0 = o.age, F = s.fuel - per * o.rest - 0.35, res = { cost: 1e12 };
  let c = 0, x3 = o.worn; const cum = [0], used = [x3]; for (let j = 0; j <= N && j < AGES; j++) { cum.push(c += lapOf(kind, age0 + j, j, x3) + (o.extra ?? 0)); used.push(x3 += eat[j] ?? 5); }
  // behind the safety car: GT3 plays the queue on paper, the hypercar uses a fixed discount (each was quicker that way in tests)
  const scPit = x => { if (!s.safetyCar) return x; if (s.class === 'gt3') return cautionStop(s, m, lap, x - LANE); const spare = MA.max(0, 345 - (s.time - m.scFrom) - 25); return (x - 6) - MA.min(0.78 * (x - 6), spare / 1.45); };
  for (let q = 0; q <= N && q < cum.length; q++) {
    const need = q * per, f = need > F ? F / MA.max(need, 1e-6) : 1; if (q > 0 && f < T.eco.at(-1).f) break; if (F < 0 && q > 0) break;
    const run = cum[q] + (f < 1 ? q * ecoCost(T, f) : 0) + T.cf * (F * q - per * q * q / 2);
    if (q === N) { if (run < res.cost) Object.assign(res, { cost: run, m: q, f, end: true }); break; }
    const left = N - q, now = q === 0 ? scPit : x => x, tank0 = MA.max(0, F - need);
    { const h = how[left], lit = MA.max(0, MA.min(tank, h.n * per) - tank0), work = pit + TYT * P + lit / FLOW, x = run + V[left] - (pit + TYT * P + MA.min(tank, h.n * per) / FLOW) + now(work); if (x < res.cost) Object.assign(res, { cost: x, m: q, f, end: false, k: h.k, n: h.n, keep: false }); }
    // fuel only
    let y = 0, z3 = used[q]; for (let n = 1; n <= left && n * per <= tank && age0 + q + n < AGES; n++) { y += lapOf(kind, age0 + q + n - 1, q + n - 1, z3); z3 += eat[q + n - 1]; const lit = MA.max(0, n * per - tank0), x = run + now(pit + lit / FLOW) + y + T.cf * per * n * n / 2 + V[left - n]; if (x < res.cost) Object.assign(res, { cost: x, m: q, f, end: false, k: kind, n, keep: true }); }
  }
  res.W = W; return res;
}
// Laps still to drive after this one.
function lapsLeft(s, m, frac, lap) {
  const left = s.minutesLeft * 60, sc = s.safetyCar ? MA.max(20, 350 - (s.time - m.scFrom)) : 0, lost = sc * MA.max(0, 1 - lap / (TN * TDS / 30)), lead = s.position === 1 ? null : s.rivals.find(r => r.position === 1), long = left > 4000 ? 1.028 : left > 2500 ? 1.012 : 1;
  const leadLap = (lead ? lim(lead.class === s.class ? lap : m.leadLap ?? (s.class === 'gt3' ? lap * RATIO() : lap), LAPS.hypercar * 0.84, LAPS.hypercar * 1.9) : lap) * long, own = lap * long, f = lead ? (((s.lap + frac) + lead.gap / MA.max(40, lead.lastLap ?? leadLap)) % 1 + 1) % 1 : frac;
  const t0 = (1 - f) * leadLap + (lead && lead.inPit ? 28 : 0), work = MA.max(0, left - lost), flag = t0 >= work ? t0 : t0 + MA.ceil((work - t0) / leadLap) * leadLap, x = (flag - (1 - frac) * own) / own; return { N: MA.max(0, MA.ceil(x - 0.004)), edge: MA.ceil(x) - x, x, spare: MA.ceil(x + (lead ? 0.33 : 0.05) + MA.max(0, x) * 0.006) > MA.ceil(x - 0.004) };
}
// How old the tyres are by their real wear, not by their laps.
function ageNow(s, T) { const w = T.wear[s.tyres.kind], x = MA.max(...s.tyres.wear) / 100, n = s.tyres.laps + 1; if (!w || n < 4) return n; let i = 0; while (i < w.length - 1 && w[i] < x) i++; return MA.max(2, MA.round((i * 2 + n) / 3)); }
function chooseDriver(s, stint) {
  const crew = s.crew; if (!crew) return null; const left = s.minutesLeft, day = crew.every(d => d.minimum > 200), due = d => d.minimum ? MA.max(0, d.minimum + 3 - d.minutes) : 0, fast = MA.min(...crew.map(d => d.slower)), by = [...crew].sort((a, b) => a.tired - b.tired);
  const owed = crew.filter(d => due(d) > 0).sort((a, b) => b.slower - a.slower || due(b) - due(a)), sum = owed.reduce((a, d) => a + due(d), 0), pro = crew.filter(d => d.slower === fast).sort((a, b) => a.tired - b.tired)[0], sameAll = crew.every(d => d.slower === fast);
  if (sameAll) { const u = owed.filter(d => d.tired < 1.4 || sum > left - 90).sort((a, b) => due(b) - due(a)); if (u.length && (sum > left * 0.6 || u[0].tired <= by[0].tired + 0.5)) return u[0].name; return by[0].name; }
  const slow = owed.filter(d => d.slower > fast), slowSum = slow.reduce((a, d) => a + due(d), 0); if (!slow.length) return pro.name;
  const pick = slow.filter(d => d.tired < 1.2)[0] ?? [...slow].sort((a, b) => a.tired - b.tired)[0];
  if (day) return pro.tired < 0.35 && slowSum < left * 0.52 + 20 ? pro.name : [...slow].sort((a, b) => a.tired - b.tired || due(b) - due(a))[0].name;
  if (mean(s.wet) > 0.3 && left - sum > 80 && pro.tired < 1.2) return pro.name; return pick.name;
}
export function drive(s) {
  const m = s.memory, cls = s.class, seg = s.corner; if (!m.p) return {};
  const D = m.D ??= (() => { const d = dayFrom(m.x); d.clear -= 0.0006; return d; })(), T = m.tables, p = m.p, wet = mean(s.wet); m.kind = s.tyres.kind; m.cal ??= 1; m.scFrom ??= 0; m.say ??= 'Racing on the plan from practice';
  if (s.safetyCar && !m.sc) { m.sc = true; m.scFrom = s.time; } if (!s.safetyCar) m.sc = false;
  // a new lap: how much fuel do we really use?
  if (seg === 0 && m.lapNo !== s.lap) { if (m.f0 && !m.dirty && !s.safetyCar && s.stops === m.st) { const used = m.f0 - s.fuel, exp = T.per * m.eco; if (used > 1) m.cal = lim(m.cal * 0.8 + 0.2 * used / exp, 0.9, 1.25); } m.f0 = s.fuel; m.st = s.stops; if (s.crew) m.wore = (m.wore ?? 0) + T.eng * (0.30 + 1.9 * MA.pow((m.ran ?? p.g.engine) / 100, 4)) / (0.30 + 1.9 * MA.pow(p.g.engine / 100, 4)); m.lapNo = s.lap; m.dirty = s.safetyCar || wet > 0.05; m.eco = 1; }
  if (s.safetyCar) m.dirty = true;
  // now and then the tables are made again for the air and track of this hour, a little at every corner
  if (m.jobs) { const j = m.jobs.jobs.shift(); if (j) j(); else { m.tables = m.jobs.N; m.jobs = null; } } else if (s.time - (m.made ?? 0) > 2700 && s.minutesLeft > 20) { m.made = s.time; m.jobs = tableJobs(m, D, cls, { air: s.air, ground: s.trackTemp, wet: [0, 0, 0], dark: s.dark, warm: WARM }); }
  const base = T.tyre[s.tyres.kind] ?? T.tyre.medium, drv = s.crew?.find(d => d.name === s.driver), lap = MA.min(...['soft', 'medium', 'hard'].map(k => T.tyre[k][4])) + 0.8 + MA.max(0, MA.min(at1(WETS, T.wet.wet, wet) , at1(WETS, T.wet.medium, wet)) - T.wet.medium[0]) + (drv?.slower ?? 0) * 0.7;
  const lead = s.rivals.find(r => r.position === 1); if (lead && lead.class === 'hypercar' && cls === 'gt3' && lead.lastLap > LAPS.hypercar * 0.87 && !s.safetyCar && !lead.inPit) m.leadLap = m.leadLap ? MA.min(m.leadLap + 0.3, lead.lastLap + 0.3) : lead.lastLap;
  const g = { ...p.g }, out = (m.seen ?? 0) !== s.stops, frac = out ? PIT_OUT / (TN * TDS) : START[seg]; m.seen = s.stops; let pit = null;      // out: just left the pits, somewhere in this corner
  // nobody in the class can catch us and there is nobody to catch: no reason to risk a crash
  { const lapsN = s.minutesLeft * 60 / lap, up = s.classAhead, down = s.classBehind, k = m.calm ? 0.8 : 1; m.calm = s.minutesLeft > 3 && !s.safetyCar && (!up || up.gap > k * (90 + 2.5 * lapsN)) && (!down || down.gap > k * (75 + 1.3 * lapsN)); if (m.calm) { g.corner = MA.min(g.corner, 76); g.brake = MA.min(g.brake, 76); g.exit = MA.min(g.exit, 76); g.limits = MA.min(g.limits, 10); g.engine = MA.min(g.engine, 82); } }
  if (!out && (seg === PC || seg === PP) || !m.next) {
    const rest = 1 - frac, L = lapsLeft(s, m, frac, lap), due = d => MA.max(0, d.minimum + 3 - d.minutes), extra = drv && drv.minimum && due(drv) <= 0 && s.minutesLeft > 25 ? MA.max(0, drv.slower - s.crew.find(d => d.name === chooseDriver(s)).slower) : drv && drv.tired > 2 ? 0.8 * (drv.tired - 2) : 0;
    const per = T.per * m.cal, plan = planRace(s, m, L.N, lap, { age: ageNow(s, T), worn: MA.max(...s.tyres.wear), rest, extra }); m.next = plan; m.left = L; m.goal = s.lap + 1 + plan.m;
    let go = !plan.end && plan.m === 0 && L.N > 0, why = null, W = plan.W;
    if ((seg === PC || seg === PP) && !out && s.lap > 0) {
      const wrongTyre = go && !plan.keep && (plan.k === 3) !== (s.tyres.kind === 'wet');
      if (go) why = wrongTyre ? (plan.k === 3 ? 'Rain: wet tyres are quicker now' : 'Track is drying, back to slicks') : s.safetyCar ? 'Safety car: a stop is cheap now' : s.fuel < per * 2.6 ? 'Fuel is low, stopping as planned' : 'Stopping now is the quickest way to the flag';
      const sure = MA.max(L.N, MA.ceil(L.x + 0.015)); if (!go && sure > 0 && s.fuel < per * (1 + rest) * T.eco[4].f + 0.3 && s.fuel < per * (sure + rest) * T.eco[4].f) { go = true; why = 'Fuel is nearly gone'; }
      const loss = T.dmg * s.damage / 100 + s.floor * 0.07 * SCALE, fix = (s.damage * 1.5 + s.floor * 0.9 + 4) * m.dev.pits; if (!go && L.N > 2 && loss * MA.min(L.N, plan.end ? L.N : plan.m) > fix + LANE + 6) { go = true; why = 'Damage costs too much time, repairing it'; }
      if (s.crew && !go) { const others = s.crew.filter(d => d.name !== s.driver && due(d) > 0).reduce((a, d) => a + due(d), 0); if (others > 0 && s.minutesLeft - 2 * lap / 60 - 2 < others) { go = true; why = 'The other drivers still owe time at the wheel'; } }
      if (go) {
        const n = plan.m === 0 && !plan.end ? plan.n : MA.min(L.N, MA.floor(108 / per)), last = n >= L.N, k = plan.m === 0 && !plan.end ? (plan.keep ? null : TYK[plan.k]) : s.tyres.laps > 5 ? s.tyres.kind : null, stay = s.fuel - per * rest;
        const want = MA.min(110, (n + (last ? 0.45 : 0.6) + (last && L.spare ? 0.8 : 0)) * per), rate = m.padRate ?? 0.12 * SCALE, pads = s.pads < 17 + rate * MA.min(L.N, n + 3) && L.N > 8 || s.safetyCar && s.pads - rate * L.N < 17 && s.pads < 50;
        const tk = k ?? s.tyres.kind, stint = n * lap / 60; pit = { fuel: MA.max(0, want - stay), tyre: k, repair: (loss * L.N > fix), pads, driver: chooseDriver(s, stint) }; m.say = why;
      }
    }
  }
  const N = m.left?.N ?? 99, plan = m.next, rate = T.eng;
  // fuel: lift just enough to reach the next stop or the flag
  if (plan && !s.safetyCar && !pit) { const x = m.left?.x ?? 0, more = plan.end && m.left && x < 12 && MA.ceil(x + 0.02 + 0.01 * MA.max(0, x)) > m.left.N ? 1 : 0, togo = MA.max(0.05, m.goal + more - s.lap - frac), per = T.per * m.cal, have = s.fuel - (plan.end ? 0.6 : 0.8), f = have / (togo * per); if (f < 1 && togo < 60) { g.lift = MA.max(g.lift, ecoLift(T, f)); m.eco = m.eco * 0.95 + 0.05 * MA.max(f, T.eco.at(-1).f); if (s.engineTemp > 103 && f < 0.97) g.engine = MA.min(g.engine, MA.max(50, 100 - 250 * (1 - f))); if (g.lift > 45) m.say2 = plan.end ? 'Saving fuel to reach the flag without a stop' : 'Saving fuel to stop a lap later'; if (s.engineTemp > 103 && f < 0.97 && g.lift > 45) m.say2 = 'Hot engine drinks more fuel: turning it down'; } }
  // engine: it has to last to the flag. Behind other cars it runs hotter and wears faster than in practice, so go by what it has really lost
  if (s.minutesLeft > 100) { const laps = MA.max(1, s.minutesLeft * 60 / lap), burnt = MA.max(0, 1 - s.engineHealth / 100 - (m.wore ?? 0)) / (s.lap + 60), can = (s.engineHealth / 100 - 0.655) / laps - burnt, r = can / MA.max(1e-7, rate / (0.30 + 1.9 * MA.pow(p.g.engine / 100, 4))); const top = 100 * MA.pow(lim((r - 0.3) / 1.9, 0.05, 1), 0.25); if (top < g.engine) g.engine = MA.max(45, top); }
  m.whole ??= s.minutesLeft; if (m.whole > 900 && s.minutesLeft > 45 && s.engineTemp > 104) { const over = s.engineTemp - 104; g.engine = MA.min(g.engine, MA.max(0, 90 - 18 * over)); g.lift = MA.max(g.lift, MA.min(120, 20 * over)); } else if (s.engineTemp > 106 && s.minutesLeft > 45) g.engine = MA.min(g.engine, 88);
  m.ran = g.engine;
  const worn = MA.max(...s.tyres.wear); if (worn > 80 + 100 * D.cliff) { g.corner -= 3; g.brake -= 3; }
  // warnings: every fourth costs ten seconds, so use up free ones only at the end
  const free = 3 - s.warnings % 4; if (s.minutesLeft < 25 && !m.calm) { const lapsN = MA.max(0.5, s.minutesLeft * 60 / lap + 0.5); g.limits = lim(100 * MA.pow(MA.max(0.0001, (free - 0.9) * 0.45) / (1.45 * lapsN), 1 / 3), 14, 60); }
  const cb = s.classBehind, ca = s.classAhead, kd = TYK.indexOf(s.tyres.kind), cold = MA.max(0, TBEST[kd] + D.tb[kd] - 28 - MA.min(...s.tyres.temp)) / 40, bald = MA.max(0, worn - 80) / 20, c = ease(shape(g, seg), (1 + 1.6 * cold + 1.6 * bald + (kd === 3 ? 0.35 : 2.2) * wet + (s.dark ? 0.25 : 0)) * (drv?.mistakes ?? 1) * (1 + 0.5 * MA.max(0, (drv?.tired ?? 0) - 2)));
  let say = m.say; if (pit) say = m.say; else if (g.lift > 45 && m.say2) say = m.say2; else if (s.safetyCar) say = 'Safety car: staying out, no stop needed yet'; else if (ca && ca.gap < 0.9 && !ca.inPit) say = `Looking for a way past ${ca.name}`; else if (cb && cb.gap < 0.7 && !cb.inPit) say = `Defending from ${cb.name}`; else if (m.calm) say = 'Safe lead in class: no risks now'; else say = `Running the ${s.tyres.kind} tyre at the pace found in practice`;
  const o = { ...c, brakeBias: idealBias(D, s.fuel, s.setup.wing, p.off), attack: m.calm ? 45 : ATT, defend: m.calm ? 25 : DEF, line: 50, say }; if (seg === PC || seg === PP) o.pit = pit; return o;
}
const ATT = 80, DEF = 95;
