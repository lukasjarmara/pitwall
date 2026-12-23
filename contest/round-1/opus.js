export const name = 'Opus 5.6';
// All numbers below were measured on the track beforehand: the best controls for every corner, and what fuel, wear and rain cost per lap.
const D = {"frac":[0.959,0.043,0.138,0.169,0.335,0.346,0.37,0.432,0.46,0.575,0.638,0.658,0.698,0.731,0.838,0.876,0.95],"gt3":{"T":{"soft":[135.8,139.5,142.3,145,148.1,153.7,162.2,177.1,197.6],"medium":[137.8,142,145.5,148.9,152,158.8,168.1,183.9,201.6],"wet":[154.3,150.7,146.9,144.9,144.2,144,145.7,149.7,155.1]},"U":{"soft":[0.022,0.0218,0.0213,0.021,0.0205,0.0196,0.0179,0.015,0.0116],"medium":[0.0127,0.0125,0.0124,0.0121,0.012,0.0114,0.0105,0.0089,0.0066],"wet":[0.25,0.1685,0.0958,0.0533,0.0299,0.0134,0.0131,0.0133,0.0136]},"F":{"soft":[4.15,4.11,4.07,4.04,4.01,3.92,3.77,3.47,3],"medium":[4.12,4.08,4.04,3.99,3.94,3.83,3.65,3.3,2.9],"wet":[3.86,3.97,4.03,4.05,4.06,4.08,4.04,3.98,3.9]},"P":{"n":{"setup":{"wing":60.2,"gearing":36.2,"brakeBias":45.2,"balance":46.9,"stiffness":68.3,"rideHeight":81.4,"pressureFront":58.6,"pressureRear":61.8,"radiator":36.2,"brakeDucts":21.5},"c":{"corner":[85,37,84,80,79,80,84,82,84,80,80,78,83,54,87,83,80],"brake":[89,2,72,84,81,62,82,74,82,69,72,75,67,75,81,88,80],"exit":[87,94,84,85,85,85,87,87,94,82,86,88,68,87,73,83,86],"engine":[100,91,100,97,100,100,100,100,100,79,100,100,100,100,100,100,100],"limits":[16,4,21,13,19,14,25,11,31,16,25,29,13,1,33,20,12],"lift":[6,6,21,5,0,5,5,5,29,35,5,11,26,5,5,19,5]}},"w":{"setup":{"wing":60.2,"gearing":36.2,"brakeBias":47.6,"balance":46.9,"stiffness":68.3,"rideHeight":81.4,"pressureFront":76.8,"pressureRear":81.7,"radiator":36.2,"brakeDucts":21.5},"c":{"corner":[85,37,84,80,79,80,84,82,84,80,80,78,83,36,82,83,80],"brake":[100,4,79,89,75,64,84,76,83,79,75,83,75,68,83,90,87],"exit":[87,95,84,85,87,82,87,87,94,79,86,87,72,98,73,85,86],"engine":[100,82,100,96,98,100,100,100,100,86,100,100,100,100,100,100,100],"limits":[5,1,23,6,13,12,23,9,29,14,23,26,11,1,28,12,3],"lift":[0,0,0,0,0,0,0,0,35,34,22,0,21,0,13,18,0]}},"d":{"setup":{"wing":57.6,"gearing":28.7,"brakeBias":47.5,"balance":46.9,"stiffness":65.7,"rideHeight":80.7,"pressureFront":57.4,"pressureRear":62.3,"radiator":30.1,"brakeDucts":16.3},"c":{"corner":[85,36,84,84,81,80,84,82,84,80,80,78,85,54,85,83,80],"brake":[97,1,78,86,81,64,84,80,83,75,74,77,75,73,83,95,86],"exit":[86,91,83,78,84,84,83,86,93,79,85,85,74,86,64,88,85],"engine":[91,24,83,68,66,78,47,87,67,29,79,65,91,53,66,10,91],"limits":[19,1,38,17,23,20,29,15,24,27,28,19,33,1,39,37,19],"lift":[19,21,58,60,8,21,8,21,39,67,21,29,37,21,21,51,2]}},"s":{"setup":{"wing":60.2,"gearing":36.2,"brakeBias":45.2,"balance":42.8,"stiffness":68.3,"rideHeight":81.4,"pressureFront":58.6,"pressureRear":61.8,"radiator":36.2,"brakeDucts":21.5},"c":{"corner":[85,37,84,80,79,80,84,82,84,80,80,82,83,54,87,83,80],"brake":[89,1,72,84,75,62,82,74,82,69,71,75,72,64,76,87,80],"exit":[85,92,80,83,82,83,85,85,92,80,81,86,66,85,71,81,84],"engine":[100,85,100,91,98,100,99,100,100,66,100,100,100,100,100,100,100],"limits":[5,1,19,13,19,13,25,6,31,16,25,28,13,1,33,20,1],"lift":[1,1,16,0,8,0,15,0,49,43,0,16,21,0,0,0,0]}},"e":{"setup":{"wing":60.2,"gearing":31.7,"brakeBias":44.8,"balance":48.2,"stiffness":68.3,"rideHeight":81.4,"pressureFront":58.2,"pressureRear":61.8,"radiator":27,"brakeDucts":9.9},"c":{"corner":[85,33,84,80,79,80,85,85,85,82,82,78,83,55,85,87,80],"brake":[91,4,81,85,83,63,81,76,83,75,84,78,75,74,88,92,81],"exit":[89,96,84,83,85,87,87,89,96,77,87,83,80,89,76,82,88],"engine":[100,79,100,90,100,100,100,100,100,95,100,100,100,85,100,100,100],"limits":[16,1,22,23,16,13,27,28,32,30,26,17,26,1,24,21,13],"lift":[50,41,56,81,35,40,72,48,64,106,40,46,40,64,44,114,40]}}}},"hypercar":{"T":{"soft":[121.2,124.8,127.8,130.7,133.5,139.7,149.1,165.7,186.2],"medium":[123.1,127.4,130.9,134.3,137.8,145.2,156.1,172.1,190],"wet":[140.7,136.6,132.8,130.7,129.9,129.8,131.6,135.9,141.9]},"U":{"soft":[0.021,0.0209,0.0204,0.0201,0.0199,0.0189,0.0171,0.0136,0.0102],"medium":[0.0119,0.012,0.0119,0.0117,0.0115,0.0109,0.0097,0.0079,0.0059],"wet":[0.25,0.1588,0.0921,0.0523,0.0285,0.0126,0.0122,0.0125,0.0126]},"F":{"soft":[4.58,4.53,4.48,4.44,4.38,4.25,4.05,3.63,3.07],"medium":[4.54,4.49,4.43,4.36,4.3,4.13,3.87,3.46,2.96],"wet":[4.21,4.31,4.38,4.42,4.43,4.44,4.42,4.34,4.21]},"P":{"n":{"setup":{"wing":65.6,"gearing":11.9,"brakeBias":44.9,"balance":44.9,"stiffness":93.5,"rideHeight":60.6,"pressureFront":58.4,"pressureRear":62.2,"radiator":26.9,"brakeDucts":20.2},"c":{"corner":[83,51,83,83,83,78,85,79,84,81,83,78,83,75,74,80,83],"brake":[97,71,69,79,83,76,79,77,65,75,63,74,61,70,57,95,88],"exit":[92,83,84,82,83,87,82,82,82,82,82,79,84,95,71,81,93],"engine":[100,98,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100],"limits":[20,1,24,9,9,14,19,24,15,23,20,10,28,1,1,4,15],"lift":[0,23,27,34,0,9,14,12,18,74,0,17,14,0,0,44,10]}},"w":{"setup":{"wing":67.8,"gearing":12.8,"brakeBias":46.1,"balance":41.9,"stiffness":96.2,"rideHeight":60.1,"pressureFront":76.7,"pressureRear":81.6,"radiator":27.8,"brakeDucts":12.9},"c":{"corner":[87,54,86,79,81,82,87,80,85,83,82,84,84,27,81,82,87],"brake":[91,61,80,93,91,80,80,87,67,65,84,78,75,63,79,89,74],"exit":[94,81,83,84,86,88,87,85,86,89,83,84,85,88,73,82,90],"engine":[100,98,100,100,95,100,98,100,100,99,100,100,100,100,100,100,100],"limits":[22,1,29,1,19,1,26,20,25,12,12,12,17,1,2,16,1],"lift":[9,38,50,2,4,11,31,0,8,62,1,28,26,4,28,27,3]}},"d":{"setup":{"wing":68.5,"gearing":1,"brakeBias":46.5,"balance":43.2,"stiffness":100,"rideHeight":56.2,"pressureFront":58.9,"pressureRear":60.7,"radiator":24,"brakeDucts":13.2},"c":{"corner":[86,57,86,83,80,81,81,83,85,83,81,83,84,72,73,81,84],"brake":[92,76,76,86,86,80,78,85,83,68,86,77,50,73,65,93,75],"exit":[90,86,88,81,82,88,86,84,92,84,77,81,87,84,69,84,92],"engine":[78,51,78,66,50,69,53,78,83,42,65,66,93,78,66,1,78],"limits":[18,1,27,7,13,19,25,11,32,8,16,15,17,1,1,20,16],"lift":[3,19,38,0,4,4,30,7,5,49,0,23,17,10,6,25,9]}},"s":{"setup":{"wing":69,"gearing":10.8,"brakeBias":44.9,"balance":40.7,"stiffness":100,"rideHeight":54.6,"pressureFront":59.1,"pressureRear":62.2,"radiator":28.5,"brakeDucts":12.2},"c":{"corner":[85,52,84,84,84,79,86,80,85,82,79,79,84,73,74,80,84],"brake":[99,71,64,80,83,75,77,77,68,75,61,74,59,73,52,91,88],"exit":[96,84,90,85,87,87,86,86,86,82,86,86,86,99,74,84,97],"engine":[100,81,100,93,100,100,99,100,100,97,100,99,100,99,100,100,100],"limits":[15,1,24,11,6,13,19,24,15,23,19,3,27,1,1,1,9],"lift":[12,22,26,33,0,8,13,11,17,62,10,16,13,0,0,43,9]}},"e":{"setup":{"wing":60.4,"gearing":1,"brakeBias":47.3,"balance":48.8,"stiffness":100,"rideHeight":60.1,"pressureFront":58,"pressureRear":61.5,"radiator":13.9,"brakeDucts":1},"c":{"corner":[88,68,86,85,80,81,86,84,84,80,82,85,84,72,76,85,90],"brake":[96,66,73,93,97,84,83,91,77,62,87,79,87,74,60,100,92],"exit":[95,80,91,84,80,93,89,89,84,85,89,86,94,83,66,85,91],"engine":[100,94,100,100,100,100,100,100,100,99,100,100,100,100,100,100,100],"limits":[11,1,33,13,19,18,34,33,36,19,19,17,21,1,5,25,5],"lift":[110,93,79,128,39,55,107,57,138,173,57,81,40,59,66,140,39]}}}},"W":[0,0.05,0.1,0.15,0.2,0.3,0.45,0.7,1],"pass":[79,0,0,97,0,0,42,3,34,53,0,17,0,0,2,100,0]};
const KEYS = ['corner', 'brake', 'exit', 'engine', 'limits', 'lift'];
const OPT = { attack: 80, defend: 60, sc: 1, pushH: 1, pushG: 4, pushL: 0, cruise: 4, wetB: 0, slack: 0.5 };
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const interp = (tab, w) => { const X = D.W; let i = 1; while (i < X.length - 1 && w > X[i]) i++; const f = cl((w - X[i - 1]) / (X[i] - X[i - 1])); return tab[i - 1] + (tab[i] - tab[i - 1]) * f; };
const over3 = (tab, z) => (interp(tab, z[0]) + interp(tab, z[1]) + interp(tab, z[2])) / 3;
const KINDS = ['soft', 'medium', 'wet'];

// Weather ahead: average of every forecast heard so far, the nearest and most certain ones counting most.
function rainModel(samples, now, h) {
  const lead = Math.max(0, h - now), width = 0.05 + 0.15 * lead; let a = 0, b = 1e-9;
  for (const [t, mm, far] of samples) { const x = (t - h) / width; if (x > 3 || x < -3) continue; const w = Math.exp(-x * x) / (far + 0.06) ** 2; a += w * mm; b += w; }
  return a / b;
}
// Wetness of the three parts of the track in the coming laps.
function wetAhead(wet, rain, samples, now, lapT, n, ground) {
  const out = []; let z = [...wet]; const dt = 30; let next = 0;
  for (let t = 0; out.length < n; t += dt) {
    if (t >= next) { out.push([...z]); next += lapT; }
    const h = now + t / 3600, m = rainModel(samples, now, h), k = Math.exp(-t / 300);
    z = z.map((x, i) => { const mm = rain[i] * k + m * (1 - k); return cl(x + (mm > 0.05 ? (cl(0.25 + mm / 5) - x) * Math.min(1, dt / 260 * (1 + mm / 3)) : -(0.0006 + Math.max(0, ground - 8) * 0.000035) * dt * (0.5 + x))); });
  }
  return out;
}
const wearCost = w => 2.9 * w + (w > 0.7 ? 260 * (w - 0.7) ** 2 : 0);

// Cheapest way to the flag: every possible split into stints, tyres and fuel loads. Laps are counted from the next crossing of the line.
// st: { tyre, wear, fuel, damage, floor } now; n laps to go; free: the first stop costs nothing (before the start).
function solve(cls, wets, n, st, o) {
  const d = D[cls], H = Math.min(n, 64), LOSS = 30, eco = cls === 'gt3' ? 0.5 : 0.8, ecoK = cls === 'gt3' ? 3.6 : 3, wt = cls === 'gt3' ? 0.014 : 0.0175;
  const T = {}, U = {}, F = {}; for (const k of KINDS) { T[k] = []; U[k] = []; F[k] = []; for (let i = 0; i < H; i++) { T[k][i] = over3(d.T[k], wets[i]) + (k === 'wet' ? OPT.wetB : 0); U[k][i] = over3(d.U[k], wets[i]); F[k][i] = over3(d.F[k], wets[i]) * 0.99; } }
  const best = Array(H + 1).fill(1e9), pick = Array(H + 1).fill(null); best[H] = 0;
  const FULL = 110 - 1.2, dam = (cls === 'gt3' ? 11 : 14);
  for (let i = H - 1; i >= 0; i--) for (const k of KINDS) {
    let w = 0, t = 0, f = 0;
    for (let j = i + 1; j <= H + 30; j++) {
      const q = Math.min(j, H) - 1; if (j <= H) { t += T[k][q] + wearCost(w); } w = Math.min(1, w + U[k][q]); f += F[k][q];
      const len = j - i; if (f - FULL > eco * len) break; if (j > H && n <= H) break;
      const need = Math.max(0, f - FULL) / len, save = ecoK * need * need * len, part = j > H ? (H - i) / len : 1;
      const fuel = Math.min(f, FULL), c = t + wt * fuel / 2 * (Math.min(j, H) - i) + (LOSS + 13 + fuel / 2.7 + save) * part + (j < H ? best[j] : 0) + (j > H ? wearCost(0) : 0);
      if (c < best[i]) { best[i] = c; pick[i] = { to: j, tyre: k, fuel: f }; }
    }
  }
  if (!st) return { cost: best[0], pick: pick[0], best };
  // first stint: go on with what is on the car; stop after m laps
  const cand = []; let w = st.wear, t = 0, f = 0; const fix = (st.damage > 0.015 || st.floor > 0.015) ? st.damage * 150 + st.floor * 90 + 4 : 0, slow = st.damage * dam + st.floor * 12;
  for (let m = 0; m <= H; m++) {
    const need = m ? Math.max(0, f - st.fuel + 0.7) / m : 0; if (m && need > eco) break;
    const save = ecoK * need * need * m;
    if (m === H && n <= H) { cand.push({ m, c: t + save, end: true }); break; }
    if (m === H) break;
    const cheap = m === 0 ? o.now : 0, rep = Math.min(fix, slow * (n - m)), left = Math.max(0, st.fuel - f);
    // new tyres
    cand.push({ m, c: t + save + best[m] - left / 2.7 + rep - cheap, pick: pick[m], rep: rep === fix && fix > 0 });
    // fuel only, on the same tyres, to the end or for one more stint
    let w2 = w, t2 = 0, f2 = 0;
    for (let j = m + 1; j <= H; j++) {
      t2 += T[st.tyre][j - 1] + wearCost(w2); w2 = Math.min(1, w2 + U[st.tyre][j - 1]); f2 += F[st.tyre][j - 1]; if (f2 > FULL) break;
      if (j < H && j % 4) continue;
      cand.push({ m, c: t + save + t2 + LOSS + Math.max(0, f2 - left) / 2.7 + wt * f2 / 2 * (j - m) + (j < H ? best[j] : 0) + rep - cheap, pick: { to: j, tyre: null, fuel: f2 }, rep: rep === fix && fix > 0 });
    }
    t += T[st.tyre][m] + wearCost(w) + slow; w = Math.min(1, w + U[st.tyre][m]); f += F[st.tyre][m];
  }
  cand.sort((a, b) => a.c - b.c); const stay = cand.find(c => c.m > 0), go = cand.find(c => c.m === 0);
  return { best: cand[0], stay, go };
}

const setupFor = (cls, minutes) => { const P = D[cls].P, p = minutes <= 30 ? P.s : minutes > 600 ? P.d : P.n; const o = { ...p.setup }; if (p !== P.s) o.rideHeight += cls === 'gt3' ? 1 : 10; return o; };

export function prepare(b) {
  const cls = b.class, min = b.race.minutes ?? b.race.laps * b.classes[cls].typicalLap / 60, d = D[cls];
  const setup = setupFor(cls, min), samples = [[0, 0, 0.3]]; samples.length = 0;
  for (const f of b.forecast) samples.push([f.minutes / 60, f.mm, f.minutes / 60]);
  const wet0 = Math.max(...b.wet), rain = b.wet.map(w => w > 0.02 ? w * 3 : 0);
  const lap = over3(d.T.soft, b.wet) + 1, n = Math.ceil((min * 60 + 125) / lap), wets = wetAhead(b.wet, rain, samples, 0, lap, Math.min(n, 64) + 1, b.trackTemp);
  const r = solve(cls, wets, n, null, {}), tyre = r.pick?.tyre ?? (wet0 > 0.2 ? 'wet' : 'soft');
  let all = 0; for (let i = 0; i < n; i++) all += over3(d.F[tyre], wets[Math.min(i, wets.length - 1)]);
  if (tyre === 'wet') { setup.pressureFront = d.P.w.setup.pressureFront; setup.pressureRear = d.P.w.setup.pressureRear; setup.brakeBias = d.P.w.setup.brakeBias; }
  return { setup, tyre, fuel: Math.min(110, all + 2) };
}

// How many more times this car will cross the line, counting the one that ends this lap.
function lapsToGo(s, lapT, safe) {
  if (s.lapsLeft != null) return s.lapsLeft + 1;
  const m = s.memory, left = s.minutesLeft * 60, mine = (1 - D.frac[s.corner]) * lapT, me = s.position === 1, lead = me ? null : s.rivals.find(r => r.position === 1);
  if (left > 0) m.leadLap = me ? s.lap : lead?.lap; else if (lead && lead.lap > m.leadLap) return 1;
  let flag;                                          // when the leader next comes round after time is up
  if (me) flag = mine + Math.max(0, Math.ceil((left - mine) / lapT)) * lapT;
  else {
    const ll = lead.class === s.class ? lapT : lapT * (s.class === 'gt3' ? 0.895 : 1), ph = (((D.frac[s.corner] + lead.gap / (lead.lastLap || ll)) % 1) + 1) % 1, first = (1 - ph) * ll;
    flag = first + Math.max(0, Math.ceil((left - first) / ll)) * ll;
    if (safe) flag = left > 700 ? left + 0.95 * ll : flag + 0.1 * ll;     // the leader may still stop, which moves the flag
  }
  return Math.max(1, 1 + Math.ceil((flag + (safe && me ? 0.03 * lapT : 0) - mine) / lapT - 1e-6));
}

export function drive(s) {
  const m = s.memory, cls = s.class, d = D[cls], c = s.corner, now = s.time / 3600, wetT = s.tyres.kind === 'wet';
  const total = m.total ??= now * 60 + (s.minutesLeft ?? 60), P = d.P, base = wetT ? P.w : total <= 30 ? P.s : total > 600 ? P.d : P.n;
  m.f ??= []; const key = JSON.stringify(s.forecast[0]) + s.forecast[1].mm + s.forecast[5].mm;
  if (m.key !== key) { m.key = key; const b = Math.floor(now * 12) / 12; for (const f of s.forecast) m.f.push([b + f.minutes / 60, f.mm, f.minutes / 60]); m.f = m.f.filter(x => x[0] > now - 0.2); }
  if (s.safetyCar && !m.scSince) m.scSince = s.time; if (!s.safetyCar) m.scSince = 0;
  const wear = Math.max(...s.tyres.wear) / 100, lapT = over3(d.T[s.tyres.kind], s.wet) + wearCost(wear) + 0.8;
  let say = m.say, pit = null;
  const fr = D.frac[c], nSafe = lapsToGo(s, lapT, true);

  if (c === 15 || c === 7 || !m.plan) {
    const per = over3(d.F[s.tyres.kind], s.wet), togo = nSafe - 1, atLine = s.fuel - per * (1 - fr);   // at the line, laps still to do after this one
    if (togo <= 0) m.plan = { stay: { m: 0, end: true }, laps: 0 };
    else {
      const wets = wetAhead(s.wet, s.rain, m.f, now, lapT, Math.min(togo, 64) + 1, s.trackTemp);
      const age = m.scSince ? s.time - m.scSince : 0, now_ = s.safetyCar ? OPT.sc * (age < 170 ? 30 : age < 260 ? 16 : 4) : 0;
      const r = solve(cls, wets, togo, { tyre: s.tyres.kind, wear, fuel: atLine, damage: s.damage / 100, floor: s.floor / 100 }, { now: now_ });
      m.plan = { laps: r.stay ? r.stay.m : 0, end: !!r.stay?.end };
      const go = r.go && (!r.stay || r.go.c < r.stay.c - (s.safetyCar ? 0 : OPT.slack));
      if (c === 15 && go) {
        const p = r.go.pick, last = p.to >= togo, tyre = p.tyre;
        const other = (tyre ?? s.tyres.kind) === 'wet' ? P.w : total <= 30 ? P.s : total > 600 ? P.d : P.n;
        const want = Math.min(110, last ? p.fuel + 1.6 : togo > 64 || p.to > togo - 4 ? 110 : p.fuel + 3);
        const padNeed = (s.pads < 45 && s.stops > 0) ? (100 - s.pads) / Math.max(1, s.lap) * togo + 16 : 0;
        pit = { fuel: Math.max(0, want - s.fuel + per * (1 - fr)), tyre: tyre ?? null, repair: r.go.rep, pads: s.pads < 24 && padNeed > s.pads && togo > 25, setup: tyre ? { pressureFront: other.setup.pressureFront, pressureRear: other.setup.pressureRear } : {} };
        say = s.safetyCar ? 'Stopping now, it costs less behind the safety car' : tyre === 'wet' && !wetT ? 'Too wet for slicks, fitting wets' : tyre && tyre !== 'wet' && wetT ? 'Track is drying, back to slicks' : r.go.rep && s.damage > 8 ? 'Repairing damage that costs time every lap' : last ? 'Last stop: just enough fuel for the flag' : tyre ? 'Full tank and fresh tyres' : 'Fuel only, these tyres are still good';
      }
    }
  }
  // fuel: save just enough to reach the planned stop or the flag
  const pl = m.plan, ends = pl.end || nSafe <= 1, full = over3(d.F[s.tyres.kind], s.wet), eco = full * (cls === 'gt3' ? 0.905 : 0.86);
  if (c === 15 || c === 7) m.planLap = s.lap;
  const doneSince = s.lap - (m.planLap ?? s.lap), lapsTo = (ends ? nSafe : pl.laps - doneSince + 1) - fr, have = (s.fuel - (ends ? 0.7 : 0.5)) / Math.max(0.05, lapsTo);
  let x = cl((full * 0.995 - have) / (full - eco), 0, 2.2); if (s.safetyCar) x = Math.min(x, 1);
  // engine: spend its health evenly to the end
  const left = Math.max(1, s.minutesLeft * 60 / lapT), budget = (s.engineHealth / 100 - 0.64) / left, lo = cls === 'gt3' ? 0.0004 : 0.00032, hi = cls === 'gt3' ? 0.0008 : 0.00072, e = cl((budget - lo) / (hi - lo));
  const out = {}; for (const k of KEYS) { let v = base.c[k][c]; if (x > 0) v += (P.e.c[k][c] - P.n.c[k][c]) * x; out[k] = v; }
  out.engine = total > 600 ? P.d.c.engine[c] + (100 - P.d.c.engine[c]) * e : out.engine;
  if (s.engineHealth < 66 && left > 8) out.engine = Math.min(out.engine, 50);
  out.lift = Math.max(0, out.lift);
  // racing
  // risk: a slip costs a short race less than being slow, and with a safe lead there is nothing to win by pushing
  const calm = s.classPosition === 1 && s.classBehind && s.classBehind.gap > 30 + 0.8 * nSafe && !s.safetyCar;
  const push = calm ? -OPT.cruise : total <= 61 ? (cls === 'gt3' ? OPT.pushG : OPT.pushH) : OPT.pushL;
  for (const k of ['corner', 'brake', 'exit']) if (out[k] > 75) out[k] = Math.max(75, out[k] + push); if (calm) out.limits = Math.min(out.limits, 15);
  const heavy = s.damage > 25 ? 3 : 0; out.corner -= heavy;
  const next = D.pass[c], cb = s.classBehind, bh = s.behind, fight = cb && bh && bh.name === cb.name && cb.gap < 1 && bh.classPosition === cb.classPosition && bh.class === s.class;
  out.attack = OPT.attack; out.defend = fight && next > 15 ? OPT.defend : 1;
  if (nSafe <= 1) { const spare = s.fuel - full * (1 - fr); if (spare > 0.6) out.lift = Math.min(out.lift, base.c.lift[c]); }
  out.brakeBias = base.setup.brakeBias + (s.fuel - 55) / 110 * 14 * 0.6;
  if (!pit) {
    const ca = s.classAhead;
    say = s.safetyCar ? 'Safety car: holding position' : calm ? 'Big lead, taking no risks' : x > 0.35 ? (ends ? 'Saving fuel to reach the flag without stopping' : 'Saving fuel to stretch this stint') : fight ? `Defending from ${cb.name}` : ca && ca.gap < 0.9 ? `Attacking ${ca.name}` : wetT ? 'Fast pace on wets' : Math.max(...s.wet) > 0.06 ? 'Staying on slicks, a stop would cost more' : total > 600 ? 'Fast, but saving the engine for the finish' : 'Pushing at the best pace for the tyres';
    if (say !== m.say && m.sayAt && s.time - m.sayAt < 60) say = m.say; else if (say !== m.say) m.sayAt = s.time;
  } else m.sayAt = s.time;
  m.say = say; out.say = say; out.pit = pit;
  return out;
}
