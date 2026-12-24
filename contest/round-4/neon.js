export const name = 'Apex Strategist v2';

export const development = {
  hypercar: { engine: 20, aero: 29, cooling: 12, tyres: 21, fuel: 18, pits: 0 },
  gt3: { engine: 20, aero: 26, cooling: 14, tyres: 20, fuel: 20, pits: 0 },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const RHO = 1.16;
const G = 9.81;

const CLS_K = {
  gt3: { mass: 1385, power: 402e3, mu: 1.60, cla: 1.0, cda: 1.0, vmax: 0, heat: 1.0, wear: 1.0, brake: 1.0, spring: 1.0 },
  hypercar: { mass: 1110, power: 500e3, mu: 1.66, cla: 1.32, cda: 0.98, vmax: 48, heat: 0.86, wear: 0.80, brake: 0.95, spring: 1.35 },
};

const TYRE_SPEC = {
  soft: { best: 84, grip: 1.022, wear: 1.75 },
  medium: { best: 91, grip: 1.0, wear: 1.0 },
  hard: { best: 98, grip: 0.983, wear: 0.62 },
  wet: { best: 62, grip: 0.90, wear: 1.0 },
};
const TYRE_BEST = { soft: 84, medium: 91, hard: 98, wet: 62 };
const DEV_VAL = { engine: 0.03, aero: -0.09, cooling: 0.4, tyres: -0.4, fuel: -0.17, pits: -0.55 };

function devWorth(x) {
  return (1 - Math.exp(-x / 100)) / (1 - Math.exp(-1));
}

function devFactors(devObj, cls) {
  const src = devObj || development[cls] || {};
  const even = devWorth(100 / 6);
  const out = {};
  for (const k in DEV_VAL) {
    const pts = clamp(Number(src[k]) || 0, 0, 100);
    out[k] = 1 + DEV_VAL[k] * (devWorth(pts) - even);
  }
  return out;
}

function optBias(fuel, wing, dayBias) {
  return clamp(52 + (dayBias || 0) + (fuel / 110 - 0.5) * 14 - (wing - 50) * 0.16, 1, 100);
}

function pForTemp(T, tyre, bestShift) {
  if (tyre === 'wet') return 75;
  const best = (TYRE_BEST[tyre] || 91) + (bestShift || 0);
  const pHot = (527.4 / (T + 273) - 1.2) / 0.005;
  const excess = T - best;
  let adj = 0;
  if (excess > 1) adj = clamp((excess - 1) * 0.85, 0, 15);
  else if (excess < -5) adj = clamp((excess + 5) * 0.40, -10, 0);
  return clamp(Math.round(pHot + adj), 25, 86);
}

function choosePressures(tyre, air, trackTemp, dark, mem) {
  if (tyre === 'wet') return { pf: 74, pr: 76 };
  const shift = (mem && mem.bestShift && mem.bestShift[tyre]) || 0;
  const best = (TYRE_BEST[tyre] || 91) + shift;
  const ref = (mem && mem.tyreTemps && mem.tyreTemps[tyre]) || (mem && mem.tempRef);
  let Tf, Tr;
  if (ref) {
    const dAmb = 0.45 * (air - ref.air) + 0.55 * (trackTemp - ref.trackTemp);
    Tf = ref.Tf + dAmb;
    Tr = ref.Tr + dAmb;
  } else {
    const amb = 0.45 * air + 0.55 * trackTemp;
    const baseAdd = dark ? 44 : 56;
    Tf = Math.min(best + 8, amb + baseAdd);
    Tr = Math.min(best + 4, amb + baseAdd - 6);
  }
  return { pf: pForTemp(Tf, tyre, shift), pr: pForTemp(Tr, tyre, shift) };
}

function buildTrackModel(pt) {
  const ds = pt.map.step;
  const n = pt.map.curve.length;
  const curve = new Float64Array(n);
  const camber = new Float64Array(n);
  const slope = new Float64Array(n);
  const kz = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const k = pt.map.curve[j];
    curve[j] = Math.abs(k) + 1e-6;
    camber[j] = (k > 0 ? 1 : k < 0 ? -1 : 0) * -pt.map.bank[j] * 0.01745;
    slope[j] = G * pt.map.slope[j];
    kz[j] = pt.map.dip[j];
  }
  const nc = pt.corners.length;
  const seg = new Uint16Array(n);
  const engSeg = new Uint16Array(n);
  const corners = pt.corners.map((c, i) => {
    const start = clamp(Math.round(c.start / ds), 0, n - 1);
    const end = clamp(Math.round(c.end / ds), 0, n - 1);
    const tight = clamp(Math.round(c.apex / ds), 0, n - 1);
    let sq = 0;
    for (let j = start; j <= end; j++) {
      if (kz[j] > sq) sq = kz[j];
    }
    return {
      i,
      start,
      end,
      tight,
      sq,
      entry: c.entrySpeed,
      speed: c.cornerSpeed,
      passing: c.passing,
      straightBefore: c.straightBefore,
      startM: c.start,
      endM: c.end,
    };
  });
  for (let i = 0; i < nc; i++) {
    const c = corners[i];
    const prev = corners[(i + nc - 1) % nc];
    for (let j = (prev.end + 1) % n; ; j = (j + 1) % n) {
      seg[j] = i;
      if (j === c.end) break;
    }
    const next = corners[(i + 1) % nc];
    const lastEng = (next.tight - 1 + n) % n;
    for (let j = c.tight; ; j = (j + 1) % n) {
      engSeg[j] = i;
      if (j === lastEng) break;
    }
  }
  const pit = pt.pit;
  const length = pt.length;
  const pitDist = ((pit.exit - pit.entry) % length + length) % length;
  const prevPitCorner = corners[(pit.corner - 1 + nc) % nc];
  const callToEntryM = ((pit.entry - prevPitCorner.endM) % length + length) % length;
  const callToEntryLaps = callToEntryM / length;
  const dipCorners = corners.filter(c => c.sq > 0.0012);
  return {
    n, ds, length, nc, curve, camber, slope, kz, seg, engSeg, corners, pit, pitDist, callToEntryLaps, dipCorners,
    _vPlan: new Float64Array(n),
    _vArr: new Float64Array(n),
    _dtArr: new Float64Array(n),
    _thrTime: new Float64Array(nc),
    _corRub: new Float64Array(nc),
    _brkRub: new Float64Array(nc),
  };
}

function simLap(tm, cls, setup, df, opts) {
  const k = CLS_K[cls];
  const { n, ds, curve, camber, slope, kz, seg, engSeg, corners } = tm;
  const w = setup.wing / 100;
  const st = setup.stiffness / 100;
  const rh = setup.rideHeight / 100;
  const rad = (setup.radiator ?? 40) / 100;
  const du = (setup.brakeDucts ?? 42) / 100;
  const cda = k.cda * (0.95 + 0.30 * w + 0.36 * Math.pow(w, 2.4) + 0.055 * Math.pow(rad, 1.4) + 0.03 * Math.pow(du, 1.4) + 0.035 * rh) * df.aero * (opts.dragMul ?? 1);
  const cla = k.cla * (2.05 + 1.95 * Math.pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st) * (opts.dfMul ?? 1);
  const vmax = (246 + k.vmax + 0.46 * setup.gearing) / 3.6;
  const lowGear = 1 - 0.10 * (setup.gearing / 100);
  const mech = 1 - 0.022 * Math.pow(st, 1.5);
  const fuel = opts.fuel ?? 60;
  const m = k.mass + fuel * 0.745;
  const dn = (0.5 * RHO * cla) / m;
  const wet = opts.wet ?? 0;
  const tyreGrip = opts.tyreGrip ?? (wet > 0.18 ? 0.90 * (1 + 0.02 * Math.min(1, wet * 3) - 0.16 * wet) : 0.99);
  const mu = k.mu * mech * tyreGrip * 0.99 * (1 - 0.035 * wet * st) * (opts.gripMul ?? 1);
  const air = opts.air ?? 20;
  const airFactor = 1 - 0.0011 * Math.max(0, air - 15);
  const pwrBase = k.power * airFactor * df.engine * (opts.pwrMul ?? 1);

  const defCor = opts.corner ?? 75;
  const defBrk = opts.brake ?? 75;
  const defEx = opts.exit ?? 75;
  const defEng = opts.engine ?? 100;
  const defLim = opts.limits ?? 1;
  const pC = opts.pCorner ?? -1;
  const pCorV = opts.pCorV ?? defCor;
  const pBrkV = opts.pBrkV ?? defBrk;
  const pExV = opts.pExV ?? defEx;
  const pEngV = opts.pEngV ?? defEng;
  const pLimV = opts.pLimV ?? defLim;
  const pLiftV = opts.pLiftV ?? 0;

  const vPlan = tm._vPlan;
  let minV = 999, minJ = 0;
  for (let j = 0; j < n; j++) {
    const c = seg[j];
    const q = (c === pC ? pCorV : defCor) / 100;
    const lim = (c === pC ? pLimV : defLim) / 100;
    const lat = (0.925 + 0.085 * q) * (1 + 0.010 * lim);
    const lat2 = lat * lat;
    const base = mu * (G * (1 + (camber[j] * 0.9) / mu));
    const up = mu * dn + mu * kz[j];
    const den = curve[j] / lat2 - up;
    const v = den > 1e-5 ? Math.min(110, Math.sqrt(base / den)) : 110;
    vPlan[j] = v;
    if (v < minV) { minV = v; minJ = j; }
  }
  let ahead = minV;
  for (let step = 0; step < n; step++) {
    const j = (minJ - step + n) % n;
    const c = seg[j];
    const q = (c === pC ? pCorV : defCor) / 100;
    const lim = (c === pC ? pLimV : defLim) / 100;
    const lat = (0.925 + 0.085 * q) * (1 + 0.010 * lim);
    const stop = 0.66 + 0.34 * ((c === pC ? pBrkV : defBrk) / 100);
    const v2 = ahead * ahead;
    const cap = mu * (G + dn * v2);
    const used = Math.min(0.985, (curve[j] * v2) / Math.max(cap * lat * lat, 1));
    const dec = cap * stop * Math.sqrt(1 - used * used) + (0.5 * RHO * cda * v2) / m + slope[j];
    const reach = Math.sqrt(v2 + 2 * Math.max(1.5, dec) * ds);
    ahead = Math.min(vPlan[j], reach);
    vPlan[j] = ahead;
  }

  let v = vPlan[minJ];
  let time = 0, fuelUsed = 0, maxV = 0, rubFront = 0, rubRear = 0;
  const needTrace = !!opts.trace;
  const vArr = needTrace ? tm._vArr : null;
  const dtArr = needTrace ? tm._dtArr : null;
  const thrTime = needTrace ? tm._thrTime : null;
  const corRub = needTrace ? tm._corRub : null;
  const brkRub = needTrace ? tm._brkRub : null;
  if (needTrace) {
    thrTime.fill(0);
    corRub.fill(0);
    brkRub.fill(0);
  }

  for (let step = 0; step < n; step++) {
    const j = (minJ + step) % n;
    const nj = (j + 1) % n;
    const c = seg[j];
    const ec = engSeg[j];
    const target = vPlan[nj];
    const drag = (0.5 * RHO * cda * v * v + 0.014 * m * G) / m + slope[j];
    const cap = mu * (G + dn * v * v);
    const ay = curve[j] * v * v;
    const used = Math.min(0.99, ay / (cap * 1.02));
    let ax = 0, pw = 0, mode = 0;
    let coast = false;
    if (pLiftV > 0 && c === pC) {
      const left = ((corners[c].tight + n - j) % n) * ds;
      if (left < 900) {
        const lj = (j + Math.floor(Math.min(pLiftV, left) / ds + 0.5)) % n;
        if (vPlan[lj] < v - 0.5) coast = true;
      }
    }
    if (v > target + 0.02) {
      ax = (target * target - v * v) / (2 * ds);
      mode = ax < -drag - 0.6 ? 2 : 1;
    } else if (coast) {
      ax = -drag - 0.45;
      mode = 1;
    } else {
      const e = (ec === pC ? pExV : defEx) / 100;
      const eng = (ec === pC ? pEngV : defEng) / 100;
      const gear = v < 62 ? 1 - (1 - lowGear) * clamp((62 - v) / 34, 0, 1) : 1;
      const p = pwrBase * (0.80 + 0.20 * eng) * gear;
      const grip = cap * 0.60 * (0.74 + 0.28 * e) * Math.sqrt(1 - used * used);
      const want = p / Math.max(v, 8) / m;
      ax = Math.min(want, grip) - drag;
      if (v > vmax && ax > 0) ax = 0;
      const vNextTry = Math.sqrt(Math.max(16, v * v + 2 * ax * ds));
      if (vNextTry > target) ax = (target * target - v * v) / (2 * ds);
      pw = Math.max(0, (ax + drag) * m * v);
      mode = 0;
    }
    const vNext = Math.max(4, Math.sqrt(Math.max(16, v * v + 2 * ax * ds)));
    const dt = ds / ((v + vNext) * 0.5);
    time += dt;
    fuelUsed += (pw * dt) / 9.0e6 * df.fuel * (opts.fuelMul ?? 1);
    if (vNext > maxV) maxV = vNext;

    const along = mode === 2 ? (ax + drag) : mode === 0 ? (pw / m / Math.max(v, 8)) * 0.75 : 0;
    const load = Math.min(1.15, Math.hypot(ay, along) / Math.max(cap, 1));
    const l2 = load * load;
    const rub = (0.10 * l2 + 0.90 * l2 * l2 * l2) * v * (G + dn * v * v) * dt;
    const fr = mode === 2 ? 0.60 : (mode === 0 && ay < 8 ? 0.30 : 0.50);
    rubFront += rub * fr * 0.60;
    rubRear += rub * (1 - fr) * 0.60;

    if (needTrace) {
      vArr[j] = v;
      dtArr[j] = dt;
      if (pw > 0) thrTime[ec] += dt;
      if (mode === 2) brkRub[c] += rub * 0.60;
      else if (ay > 4) corRub[c] += rub * 0.50;
    }
    v = vNext;
  }

  // Estimate steady-state front tyre temperature & base wear per lap (for setup scoring)
  const avgV = tm.length / Math.max(10, time);
  const amb = air * 0.45 + (opts.trackTemp ?? (air + 10)) * 0.55;
  const cool = (0.0072 + 0.00011 * avgV) * (1 + 2.2 * wet);
  const qFront = rubFront / Math.max(10, time);
  const estTf = amb + (qFront * 0.0182 * k.heat) / Math.max(0.004, cool);
  const stiffFactor = 0.93 + 0.14 * st;
  const estWear = rubFront * 2.95e-6 * k.wear * stiffFactor * df.tyres * 100;

  return { time, fuelUsed, maxV: maxV * 3.6, estTf, estWear, vArr, dtArr, thrTime, corRub, brkRub };
}

function calcSafeRH(tm, cls, wing, stiffness, fuel, vExitByDip, extraClearM) {
  if (!tm.dipCorners.length) return { rh: 1, rawRh: 1, infeasible: false };
  const k = CLS_K[cls];
  const mass = k.mass + fuel * 0.745;
  const spring = 260e3 * k.spring * (0.7 + 0.8 * (stiffness / 100));
  const claNoRh = k.cla * (2.05 + 1.95 * Math.pow(wing / 100, 0.8)) * (0.97 + 0.05 * (stiffness / 100));
  let rhEst = 50;
  for (let it = 0; it < 3; it++) {
    const cla = claNoRh * (1.02 + 0.13 * (0.6 - rhEst / 100));
    let maxNeed = 0;
    for (let i = 0; i < tm.dipCorners.length; i++) {
      const dc = tm.dipCorners[i];
      const v = vExitByDip ? vExitByDip[i] : Math.max(dc.speed, dc.entry * 0.88) / 3.6;
      const load = (mass * dc.sq + 0.5 * RHO * cla * 1.05 * 0.55) * v * v;
      const need = load / spring + (extraClearM || 0);
      if (need > maxNeed) maxNeed = need;
    }
    rhEst = Math.ceil(((maxNeed - 0.021) / 0.036) * 100);
  }
  return { rh: clamp(rhEst, 1, 100), rawRh: rhEst, infeasible: rhEst > 93 };
}

function estGearing(cls, maxV, headroom) {
  const gBase = cls === 'hypercar' ? 294 : 246;
  return clamp(Math.round((maxV + headroom - gBase) / 0.46), 1, 100);
}

function optimizeGearingJS(tm, cls, setup, df, opts, isQuali) {
  const res100 = simLap(tm, cls, { ...setup, gearing: 100 }, df, opts);
  const g0 = estGearing(cls, res100.maxV, 0);
  const isHyper = cls === 'hypercar';
  const maxStraight = Math.max(...tm.corners.map(c => c.straightBefore || 0), 300);
  const longStr = maxStraight >= 900;
  const cands = isQuali
    ? [1, clamp(g0 - 14, 1, 100), clamp(g0 - 6, 1, 100), clamp(g0, 1, 100), clamp(g0 + 5, 1, 100)]
    : (isHyper || longStr)
      ? [1, clamp(g0 - 6, 1, 100), clamp(g0 + 2, 1, 100), clamp(g0 + 10, 1, 100), clamp(g0 + 20, 1, 100)]
      : [1, clamp(g0 - 12, 1, 100), clamp(g0 - 4, 1, 100), clamp(g0 + 4, 1, 100), clamp(g0 + 12, 1, 100)];
  const seen = new Set();
  let bestG = 1, bestScore = 1e9;
  const baseDrag = opts.dragMul ?? 1;
  // On tracks with long straights (Spa, Monza, Fuji, Le Mans, COTA, Barcelona), model real slipstream passing speed!
  const towW = isHyper ? 0.45 : (longStr ? 0.42 : 0.28);
  const towDrag = isHyper ? 0.84 : (longStr ? 0.85 : 0.88);
  const evalG = g => {
    const rClean = simLap(tm, cls, { ...setup, gearing: g }, df, opts);
    if (isQuali) return rClean.time;
    const rTow = simLap(tm, cls, { ...setup, gearing: g }, df, { ...opts, dragMul: baseDrag * towDrag });
    return (1 - towW) * rClean.time + towW * rTow.time;
  };
  for (const g of cands) {
    if (seen.has(g)) continue;
    seen.add(g);
    const score = evalG(g);
    if (score < bestScore) { bestScore = score; bestG = g; }
  }
  for (const dg of [-5, 5]) {
    const g = clamp(bestG + dg, 1, 100);
    if (seen.has(g)) continue;
    seen.add(g);
    const score = evalG(g);
    if (score < bestScore) { bestScore = score; bestG = g; }
  }
  return bestG;
}

function optimizeSetupJS(tm, cls, df, opts) {
  const { fuel, wet, expectedWet, isLong, isQuali, isSprint, air, trackTemp, dragMul, dfMul, pwrMul, gripMul, classGrid, centerW, centerSt } = opts;
  const head = isQuali ? 0 : 4;

  const stGrid = centerSt != null
    ? [clamp(centerSt - 18, 1, 100), centerSt, clamp(centerSt + 18, 1, 100)]
    : (wet > 0.16 ? [1, 25, 55] : [1, 25, 55, 85, 100]);
  const wGrid = centerW != null
    ? [clamp(centerW - 14, 1, 100), clamp(centerW - 7, 1, 100), centerW, clamp(centerW + 7, 1, 100), clamp(centerW + 14, 1, 100)]
    : [1, 15, 30, 45, 60, 75, 90, 100];

  const fuelVal = isLong ? 0.72 : (isSprint || isQuali) ? 0.0 : 0.35;
  const wearVal = isQuali ? 0.0 : isSprint ? 0.05 : isLong ? 0.45 : 0.25;
  // Straight-line speed bonus in races to pass traffic on straights (especially from mid/back grid!)
  const straightVal = isQuali ? 0.0 : ((classGrid || 1) >= 3 && !isLong ? 0.032 : (!isLong ? 0.020 : 0.015));

  let dipV0 = null;
  if (tm.dipCorners.length) {
    const ref = simLap(tm, cls, { wing: 60, gearing: 100, stiffness: 65, rideHeight: 60, radiator: 40, brakeDucts: 42 }, df, { fuel, wet, air, trackTemp, dragMul, dfMul, pwrMul, gripMul, trace: true });
    dipV0 = tm.dipCorners.map(dc => ref.vArr[dc.end] || dc.speed / 3.6);
  }
  const worstRhCheck = calcSafeRH(tm, cls, 100, 1, fuel, dipV0, 0.0028);
  const hasDipRisk = tm.dipCorners.length > 0 && worstRhCheck.rawRh > 1;

  const evalCand = (wing, stiffness) => {
    const rhObj = hasDipRisk ? calcSafeRH(tm, cls, wing, stiffness, fuel, dipV0, 0.0018) : { rh: 1, rawRh: 1, infeasible: false };
    const res0 = simLap(tm, cls, { wing, gearing: 100, stiffness, rideHeight: rhObj.rh, radiator: 40, brakeDucts: 42 }, df, { fuel, wet, air, trackTemp, dragMul, dfMul, pwrMul, gripMul, trace: hasDipRisk });
    const g = estGearing(cls, res0.maxV, head);
    const gearGain = (100 - g) * 0.0042 * (tm.length / 6925);
    let rhFinal = rhObj;
    let dipV = dipV0;
    if (hasDipRisk) {
      dipV = tm.dipCorners.map(dc => res0.vArr[dc.end] || dc.speed / 3.6);
      rhFinal = calcSafeRH(tm, cls, wing, stiffness, fuel, dipV, 0.0018);
    }
    const rhDeltaPen = (rhFinal.rh - rhObj.rh) * 0.016;
    // Penalize excessive front tyre heat above 96 C (causes thermal grip loss or forced lift-off on hot tracks)
    const heatPen = (!isQuali && wet <= 0.16 && res0.estTf > 96) ? (res0.estTf - 96) * 0.035 : 0;
    let score = res0.time - gearGain + rhDeltaPen + fuelVal * res0.fuelUsed + wearVal * res0.estWear + heatPen - straightVal * res0.maxV;
    if (rhFinal.infeasible) score += 30 + (rhFinal.rawRh - 93) * 2;
    if (expectedWet > 0.05 && wet <= 0.16) {
      score += expectedWet * (stiffness / 100) * 1.3;
    }
    return { wing, gearing: g, stiffness, rideHeight: rhFinal.rh, rawRh: rhFinal.rawRh, score, time: res0.time - gearGain, fuelUsed: res0.fuelUsed, maxV: res0.maxV, estTf: res0.estTf, dipV };
  };

  let best = { score: 1e9 };
  for (const w of wGrid) {
    for (const st of stGrid) {
      const c = evalCand(w, st);
      if (c.score < best.score) best = c;
    }
  }
  if (centerW == null) {
    for (const dw of [-7, 0, 7]) {
      for (const ds of [-12, 0, 12]) {
        if (dw === 0 && ds === 0) continue;
        const w = clamp(best.wing + dw, 1, 100);
        const st = clamp(best.stiffness + ds, 1, 100);
        const c = evalCand(w, st);
        if (c.score < best.score) best = c;
      }
    }
  }
  return { ...best, hasDipRisk };
}

function simLocalWindow(tm, cls, setup, df, opts, baseV, baseDt, startJ, lenJ) {
  const k = CLS_K[cls];
  const { n, ds, curve, camber, slope, kz, seg, engSeg, corners } = tm;
  const w = setup.wing / 100;
  const st = setup.stiffness / 100;
  const rh = setup.rideHeight / 100;
  const rad = (setup.radiator ?? 40) / 100;
  const du = (setup.brakeDucts ?? 42) / 100;
  const cda = k.cda * (0.95 + 0.30 * w + 0.36 * Math.pow(w, 2.4) + 0.055 * Math.pow(rad, 1.4) + 0.03 * Math.pow(du, 1.4) + 0.035 * rh) * df.aero;
  const cla = k.cla * (2.05 + 1.95 * Math.pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st);
  const vmax = (246 + k.vmax + 0.46 * setup.gearing) / 3.6;
  const lowGear = 1 - 0.10 * (setup.gearing / 100);
  const mech = 1 - 0.022 * Math.pow(st, 1.5);
  const fuel = opts.fuel ?? 60;
  const m = k.mass + fuel * 0.745;
  const dn = (0.5 * RHO * cla) / m;
  const wet = opts.wet ?? 0;
  const tyreGrip = wet > 0.18 ? 0.90 * (1 + 0.02 * Math.min(1, wet * 3) - 0.16 * wet) : 0.99;
  const mu = k.mu * mech * tyreGrip * 0.99 * (1 - 0.035 * wet * st);
  const air = opts.air ?? 20;
  const pwrBase = k.power * (1 - 0.0011 * Math.max(0, air - 15)) * df.engine;

  const defCor = 75, defBrk = 75, defEx = 75, defEng = 90, defLim = 1;
  const pC = opts.pCorner;
  const pCorV = opts.pCorV ?? defCor;
  const pBrkV = opts.pBrkV ?? defBrk;
  const pExV = opts.pExV ?? defEx;
  const pEngV = opts.pEngV ?? defEng;
  const pLimV = opts.pLimV ?? defLim;
  const pLiftV = opts.pLiftV ?? 0;

  const vPlan = tm._vPlan;
  for (let s = 0; s <= lenJ; s++) {
    const j = (startJ + s) % n;
    const c = seg[j];
    const q = (c === pC ? pCorV : defCor) / 100;
    const lim = (c === pC ? pLimV : defLim) / 100;
    const lat = (0.925 + 0.085 * q) * (1 + 0.010 * lim);
    const lat2 = lat * lat;
    const base = mu * (G * (1 + (camber[j] * 0.9) / mu));
    const up = mu * dn + mu * kz[j];
    const den = curve[j] / lat2 - up;
    vPlan[j] = den > 1e-5 ? Math.min(110, Math.sqrt(base / den)) : 110;
  }
  const endJ = (startJ + lenJ) % n;
  let ahead = Math.min(vPlan[endJ], baseV[endJ]);
  vPlan[endJ] = ahead;
  for (let s = lenJ - 1; s >= 0; s--) {
    const j = (startJ + s) % n;
    const c = seg[j];
    const q = (c === pC ? pCorV : defCor) / 100;
    const lim = (c === pC ? pLimV : defLim) / 100;
    const lat = (0.925 + 0.085 * q) * (1 + 0.010 * lim);
    const stop = 0.66 + 0.34 * ((c === pC ? pBrkV : defBrk) / 100);
    const v2 = ahead * ahead;
    const cap = mu * (G + dn * v2);
    const used = Math.min(0.985, (curve[j] * v2) / Math.max(cap * lat * lat, 1));
    const dec = cap * stop * Math.sqrt(1 - used * used) + (0.5 * RHO * cda * v2) / m + slope[j];
    const reach = Math.sqrt(v2 + 2 * Math.max(1.5, dec) * ds);
    ahead = Math.min(vPlan[j], reach);
    vPlan[j] = ahead;
  }

  let v = baseV[startJ];
  let dtNew = 0, dtBase = 0, fuelNew = 0, fuelBase = 0;
  for (let s = 0; s < lenJ; s++) {
    const j = (startJ + s) % n;
    const nj = (j + 1) % n;
    const c = seg[j];
    const ec = engSeg[j];
    const target = vPlan[nj];
    const drag = (0.5 * RHO * cda * v * v + 0.014 * m * G) / m + slope[j];
    const cap = mu * (G + dn * v * v);
    const ay = curve[j] * v * v;
    const used = Math.min(0.99, ay / (cap * 1.02));
    let ax = 0, pw = 0;
    let coast = false;
    if (pLiftV > 0 && c === pC) {
      const left = ((corners[c].tight + n - j) % n) * ds;
      if (left < 900) {
        const lj = (j + Math.floor(Math.min(pLiftV, left) / ds + 0.5)) % n;
        if (vPlan[lj] < v - 0.5) coast = true;
      }
    }
    if (v > target + 0.02) {
      ax = (target * target - v * v) / (2 * ds);
    } else if (coast) {
      ax = -drag - 0.45;
    } else {
      const e = (ec === pC ? pExV : defEx) / 100;
      const eng = (ec === pC ? pEngV : defEng) / 100;
      const gear = v < 62 ? 1 - (1 - lowGear) * clamp((62 - v) / 34, 0, 1) : 1;
      const p = pwrBase * (0.80 + 0.20 * eng) * gear;
      const grip = cap * 0.60 * (0.74 + 0.28 * e) * Math.sqrt(1 - used * used);
      const want = p / Math.max(v, 8) / m;
      ax = Math.min(want, grip) - drag;
      if (v > vmax && ax > 0) ax = 0;
      const vNextTry = Math.sqrt(Math.max(16, v * v + 2 * ax * ds));
      if (vNextTry > target) ax = (target * target - v * v) / (2 * ds);
      pw = Math.max(0, (ax + drag) * m * v);
    }
    const vNext = Math.max(4, Math.sqrt(Math.max(16, v * v + 2 * ax * ds)));
    const dt = ds / ((v + vNext) * 0.5);
    dtNew += dt;
    dtBase += baseDt[j];
    fuelNew += (pw * dt) / 9.0e6 * df.fuel;
    if (pLiftV > 0) {
      const vb = baseV[j], vb2 = baseV[nj];
      const dragB = (0.5 * RHO * cda * vb * vb + 0.014 * m * G) / m + slope[j];
      const axB = (vb2 * vb2 - vb * vb) / (2 * ds);
      const pwB = vb2 >= vb - 0.02 ? Math.max(0, (axB + dragB) * m * vb) : 0;
      fuelBase += (pwB * baseDt[j]) / 9.0e6 * df.fuel;
    }
    v = vNext;
  }
  return { dTime: dtNew - dtBase, dFuel: fuelBase - fuelNew };
}

function computeCornerTables(tm, cls, setup, df, opts) {
  const base = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 90, limits: 1, trace: true });
  const baseV = Float64Array.from(base.vArr);
  const baseDt = Float64Array.from(base.dtArr);
  const thrTime = Array.from(base.thrTime);
  const corRubArr = Array.from(base.corRub);
  const brkRubArr = Array.from(base.brkRub);
  const nc = tm.nc, n = tm.n;
  const dtCor = new Array(nc).fill(0);
  const dtBrk = new Array(nc).fill(0);
  const dtEx = new Array(nc).fill(0);
  const dtLim = new Array(nc).fill(0);
  const dtEng = new Array(nc).fill(0);
  const liftDt = new Array(nc).fill(0);
  const liftDf = new Array(nc).fill(0);

  for (let c = 0; c < nc; c++) {
    const prev = tm.corners[(c - 1 + nc) % nc];
    const next = tm.corners[(c + 1) % nc];
    const startJ = prev.tight;
    const lenJ = Math.min(n - 1, ((next.end - startJ) % n + n) % n + 2);
    const corner = tm.corners[c];

    const rCor = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pCorV: 85 }, baseV, baseDt, startJ, lenJ);
    dtCor[c] = Math.max(0, -rCor.dTime);

    if (corner.entry - corner.speed > 12) {
      const rBrk = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pBrkV: 90 }, baseV, baseDt, startJ, lenJ);
      dtBrk[c] = Math.max(0, -rBrk.dTime);
    }
    if (corner.speed < 195) {
      const rEx = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pExV: 90 }, baseV, baseDt, startJ, lenJ);
      dtEx[c] = Math.max(0, -rEx.dTime);
    }
    if (dtCor[c] > 0.003) {
      const rLim = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pLimV: 51 }, baseV, baseDt, startJ, lenJ);
      dtLim[c] = Math.max(0, -rLim.dTime * 2.0);
    }
    if (thrTime[c] > 1.0) {
      const rEng = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pEngV: 100 }, baseV, baseDt, startJ, lenJ);
      dtEng[c] = Math.max(0, -rEng.dTime);
    }
    if (corner.entry > 150 && corner.entry - corner.speed > 35) {
      const rLift = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pLiftV: 100 }, baseV, baseDt, startJ, lenJ);
      liftDt[c] = Math.max(0.005, rLift.dTime);
      liftDf[c] = Math.max(0, rLift.dFuel);
    }
  }

  const rLowGrip = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 90, limits: 1, gripMul: (opts.gripMul ?? 1) * 0.95 });
  const gripSens = Math.max(15, (rLowGrip.time - base.time) / 0.05);
  const rHeavy = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 90, limits: 1, fuel: 100 });
  const rLight = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 90, limits: 1, fuel: 20 });
  const fuelWeightSec = Math.max(0.005, (rHeavy.time - rLight.time) / 80);

  const pitStartJ = Math.floor(tm.pit.entry / tm.ds) % tm.n;
  const pitEndJ = Math.floor(tm.pit.exit / tm.ds) % tm.n;
  let trackPitTime = 0;
  for (let j = pitStartJ; j !== pitEndJ; j = (j + 1) % tm.n) trackPitTime += base.dtArr[j];
  const pitLossSec = Math.max(12, tm.pitDist / (60 / 3.6) - trackPitTime);

  const corG = new Array(nc).fill(0);
  const brkG = new Array(nc).fill(0);
  const brkRisk = new Array(nc).fill(0);
  const exG = new Array(nc).fill(0);
  const exRisk = new Array(nc).fill(0);
  const limG = new Array(nc).fill(0);
  const engShift = new Array(nc).fill(0);
  const passing = new Array(nc).fill(0);
  const cornerSpeed = new Array(nc).fill(120);
  const corHeatW = new Array(nc).fill(1);
  const brkHeatW = new Array(nc).fill(1);

  const avgCorRub = corRubArr.reduce((a, b) => a + b, 0) / Math.max(1, nc);
  const avgBrkRub = brkRubArr.reduce((a, b) => a + b, 0) / Math.max(1, nc);

  const engEff = new Array(nc).fill(0);
  let engEffSum = 0, engThrSum = 0, limA = 0;
  for (let c = 0; c < nc; c++) {
    const corner = tm.corners[c];
    passing[c] = corner.passing;
    cornerSpeed[c] = corner.speed;
    corG[c] = dtCor[c] >= 0.005 ? dtCor[c] * 2.5 : 0;
    brkG[c] = dtBrk[c] >= 0.004 ? dtBrk[c] * (25 / 15) : 0;
    brkRisk[c] = clamp((corner.entry - corner.speed) / 120, 0, 1);
    exG[c] = dtEx[c] >= 0.004 ? dtEx[c] * (25 / 15) : 0;
    exRisk[c] = 1 - clamp(corner.speed / 230, 0, 1);
    limG[c] = dtLim[c] >= 0.005 ? dtLim[c] : 0;
    if (limG[c] > 0) limA += Math.pow(limG[c], 1.5) / Math.sqrt(0.10);
    // Relative heat intensity per corner (fast/long corners shed much more heat per second lost!)
    corHeatW[c] = clamp(avgCorRub > 1 ? Math.pow(corRubArr[c] / avgCorRub, 0.55) : Math.pow(corner.speed / 130, 1.3), 0.35, 1.85);
    brkHeatW[c] = clamp(avgBrkRub > 1 ? Math.pow(brkRubArr[c] / avgBrkRub, 0.55) : clamp((corner.entry - corner.speed) / 110, 0.25, 1.6), 0.25, 1.75);
    engEff[c] = thrTime[c] > 0.5 ? dtEng[c] / thrTime[c] : 0;
    engEffSum += dtEng[c];
    engThrSum += thrTime[c];
  }
  const avgEngEff = engThrSum > 0 ? engEffSum / engThrSum : 0.01;
  for (let c = 0; c < nc; c++) {
    const rel = avgEngEff > 1e-5 ? engEff[c] / avgEngEff : 1;
    engShift[c] = clamp(Math.round((rel - 1) * 7), -9, 6);
  }

  const liftTable = [];
  for (let c = 0; c < nc; c++) {
    if (liftDf[c] > 0.010) {
      liftTable.push({ c, sPerL: +(liftDt[c] / liftDf[c]).toFixed(2), df100: +liftDf[c].toFixed(4) });
    }
  }
  liftTable.sort((a, b) => a.sPerL - b.sPerL);

  const qualiLim = limG
    .map((g, c) => ({ c, g }))
    .filter(x => x.g >= 0.022)
    .sort((a, b) => b.g - a.g)
    .slice(0, Math.max(4, Math.ceil(nc * 0.42)))
    .map(x => x.c);

  return {
    nc,
    length: tm.length,
    pitCorner: tm.pit.corner,
    callToEntryLaps: tm.callToEntryLaps,
    pitLossSec,
    gripSens,
    fuelWeightSec,
    corG,
    brkG,
    brkRisk,
    exG,
    exRisk,
    limG,
    limA: Math.max(0.01, limA),
    qualiLim,
    engShift,
    passing,
    cornerSpeed,
    corHeatW,
    brkHeatW,
    liftTable,
    baseLap: base.time,
    baseFuel: base.fuelUsed,
    baseMaxV: base.maxV,
  };
}

function predictWet(wetArr, rainArr, forecast, trackTemp, lapsAhead, lapSec) {
  const w = [wetArr[0], wetArr[1], wetArr[2]];
  const curRain = (rainArr[0] + rainArr[1] + rainArr[2]) / 3;
  const f5 = forecast && forecast[0] ? forecast[0] : { mm: curRain };
  const f10 = forecast && forecast[1] ? forecast[1] : f5;
  const totalSec = lapsAhead * lapSec;
  const steps = Math.max(1, Math.round(totalSec / 15));
  const dt = totalSec / steps;
  for (let k = 0; k < steps; k++) {
    const tMin = ((k + 0.5) * dt) / 60;
    let mm;
    if (tMin < 1.5) mm = curRain;
    else if (tMin < 6) {
      const a = clamp((tMin - 1.5) / 4.5, 0, 1);
      mm = curRain * (1 - a) + f5.mm * a;
    } else {
      const a = clamp((tMin - 6) / 6, 0, 1);
      mm = f5.mm * (1 - a) + f10.mm * a;
    }
    for (let z = 0; z < 3; z++) {
      const rz = tMin < 1.5 ? rainArr[z] : mm;
      if (rz > 0.05) {
        const target = clamp(0.25 + rz / 5, 0, 1);
        w[z] = clamp(w[z] + ((target - w[z]) * dt) / 260 * (1 + rz / 3), 0, 1);
      } else {
        const dry = (0.0006 + Math.max(0, trackTemp - 8) * 0.000035) * dt * (0.5 + w[z]);
        w[z] = clamp(w[z] - dry, 0, 1);
      }
    }
  }
  return (w[0] + w[1] + w[2]) / 3;
}

// Accurate slick vs wet lap time delta including wet-slick caution/slip penalty
function wrongTyrePenaltyPerLap(onWet, w, gripSens, lapSec) {
  const gs = gripSens || 55;
  const scale = (lapSec || 130) / 130;
  const slickG = 1.0 * (1.0 - 0.40 * Math.pow(clamp(w, 0, 1), 0.65));
  const wetG = 0.90 * (1.0 + 0.02 * Math.min(1, w * 3) - 0.16 * w);
  const wetDryOverheat = w < 0.14 ? (0.14 - w) * 1.15 : 0;
  if (onWet) {
    const diff = slickG - (wetG - wetDryOverheat);
    return Math.max(0, diff * gs);
  }
  const diff = wetG - slickG;
  const slickCaution = w > 0.18 ? (w - 0.16) * 24 * scale : 0;
  return Math.max(0, diff * gs + slickCaution);
}

function peakForecastAir(b) {
  let hi = b.air;
  const maxMin = b.race.minutes || 120;
  if (b.forecast) {
    for (const f of b.forecast) {
      if (f.minutes <= maxMin + 30 && f.air > hi) hi = f.air;
    }
  }
  if (Math.max(...b.wet) > 0.15) hi = Math.max(hi, b.air + 2.5);
  // Forecast only looks 3h ahead: in 24h races (start 16:00), Day 2 afternoon at 15:00 can be slightly warmer
  if (maxMin >= 1200) hi = Math.max(hi, b.air + 1.5);
  return hi;
}

function forecastRainChance(b, horizonMin) {
  if (!b.forecast) return 0;
  let worst = 0;
  for (const f of b.forecast) {
    if (f.minutes <= horizonMin && f.mm >= 0.5) {
      const p = (f.chance / 100) * clamp(f.mm / 1.5, 0.3, 1);
      if (p > worst) worst = p;
    }
  }
  return worst;
}

function calcRadiator(obsTeng, obsAir, obsRad, targetAir, targetTeng, trafficMargin) {
  const obsCool = 0.55 + 0.75 * (obsRad / 100);
  const dT = Math.max(18, obsTeng - obsAir);
  const wantDT = Math.max(18, targetTeng - targetAir);
  const needCool = obsCool * (dT / wantDT) * trafficMargin;
  return clamp(Math.round(((needCool - 0.55) / 0.75) * 100), 1, 100);
}

function calcBrakeDucts(obsTbrk, obsAir, obsDucts, targetTbrk, fuelScale) {
  const obsD = 0.42 + 0.8 * (obsDucts / 100);
  const dT = Math.max(80, (obsTbrk - obsAir) * (fuelScale || 1));
  const wantDT = Math.max(80, targetTbrk - obsAir);
  const needD = obsD * (dT / wantDT);
  return clamp(Math.round(((needD - 0.42) / 0.8) * 100), 1, 100);
}

function thermalControls(s, tbl, tyre, bestShift, baseCor, baseBrk, baseEx, maxBrkCool, thermalActive, wearTighten, isSprint) {
  const c = s.corner;
  const best = (TYRE_BEST[tyre] || 91) + (bestShift || 0);
  const fT = Math.max(s.tyres.temp[0], s.tyres.temp[1]);
  const rT = Math.max(s.tyres.temp[2], s.tyres.temp[3]);
  const tight = wearTighten || 0;
  // In sprints or low-wear stints (tight == 0), let tyres run warmer (+9.5 C) before pulling pace;
  // in wear-limited stints (tight > 0), lock tightly onto best + 3..5 C to slash wear & prevent thermal runaway!
  const trigCor = best + Math.max(2.5, (isSprint ? 9.5 : 6.2) - tight * 0.75);
  const trigBrk = best + Math.max(1.5, (isSprint ? 7.5 : 4.2) - tight * 0.65);
  const trigRear = best + Math.max(3.5, (isSprint ? 10.0 : 6.8) - tight * 0.65);
  const overCor = Math.max(0, fT - trigCor);
  const overBrk = Math.max(0, fT - trigBrk);
  const overR = Math.max(0, rT - trigRear);
  const slopeMul = 0.90 + tight * 0.09;

  let cor = baseCor;
  let brk = baseBrk;
  let ex = baseEx;

  if (thermalActive && tyre !== 'wet') {
    const vW = tbl ? (tbl.corHeatW[c] || 1) : 1;
    const bW = tbl ? (tbl.brkHeatW[c] || 1) : 1;
    if (overBrk > 0) {
      const brkBase = Math.min(brk, 75);
      brk = Math.round(clamp(brkBase - overBrk * 1.10 * slopeMul * bW, 46, 75));
    } else if (fT <= best + (isSprint ? 4 : 1.5)) {
      brk = Math.min(maxBrkCool, brk);
    } else {
      const loT = best + (isSprint ? 4 : 1.5);
      const frac = clamp((fT - loT) / Math.max(1, trigBrk - loT), 0, 1);
      const capB = Math.round(maxBrkCool * (1 - frac) + 75 * frac);
      brk = Math.min(capB, brk);
    }
    if (overCor > 0) {
      cor = Math.round(clamp(cor - overCor * 1.10 * slopeMul * vW, 48, baseCor));
    }
    if (overR > 0) {
      ex = Math.round(clamp(ex - overR * 0.95 * slopeMul, 56, baseEx));
    }
  }
  return { cor, brk, ex };
}

function runProbe(b, tbl, opts) {
  let maxTeng = 0, maxTbrk = 0, balSum = 0, balN = 0, padEnd = 100;
  let TfSum = 0, TrSum = 0, tN = 0;
  const eng = opts.engine ?? 100;
  const nLaps = opts.laps ?? 3;
  const tyre = opts.tyre || 'medium';
  const bestShift = opts.bestShift || 0;
  const useTherm = opts.thermal !== false && tyre !== 'wet';
  const res = b.practice({
    setup: opts.setup,
    tyre,
    fuel: opts.fuel,
    laps: nLaps,
    driver: opts.driver,
    lead: opts.lead,
    controls(s) {
      if (s.engineTemp > maxTeng) maxTeng = s.engineTemp;
      const bt = Math.max(s.brakeTemp[0], s.brakeTemp[1]);
      if (bt > maxTbrk) maxTbrk = bt;
      padEnd = s.pads;
      const steadyFrom = nLaps >= 4 ? 3 : 2;
      if (s.lap >= steadyFrom) {
        balSum += s.balance;
        balN++;
        TfSum += Math.max(s.tyres.temp[0], s.tyres.temp[1]) * 0.70 + Math.min(s.tyres.temp[0], s.tyres.temp[1]) * 0.30;
        TrSum += Math.max(s.tyres.temp[2], s.tyres.temp[3]) * 0.70 + Math.min(s.tyres.temp[2], s.tyres.temp[3]) * 0.30;
        tN++;
      }
      const c = s.corner;
      const hasC = !tbl || tbl.corG[c] > 0.015;
      const hasB = !tbl || tbl.brkG[c] > 0.012;
      const hasE = !tbl || tbl.exG[c] > 0.012;
      const baseCor = hasC ? clamp(75 + (opts.corPush ?? 7), 75, 86) : 75;
      const baseBrk = hasB ? clamp(75 + (opts.brkPush ?? 3), 75, 84) : 75;
      const baseEx = hasE ? clamp(75 + (opts.exPush ?? 7), 75, 86) : 75;
      const tc = thermalControls(s, tbl, tyre, bestShift, baseCor, baseBrk, baseEx, 82, useTherm, opts.wearTighten ?? 0.5, !!opts.isSprint);
      return {
        lift: 0,
        corner: tc.cor,
        brake: tc.brk,
        exit: tc.ex,
        engine: eng,
        limits: hasC ? (opts.limits ?? 1) : 1,
        brakeBias: optBias(s.fuel, s.setup.wing, 0),
      };
    },
  });
  if (!res) return null;
  const h = res.history;
  const warmLaps = h.length > 1 ? h.slice(1) : h;
  const cleanWarm = warmLaps.filter(x => !x.mistake && !x.floorHit);
  const use = cleanWarm.length ? cleanWarm : warmLaps;
  const avgWarm = use.reduce((a, x) => a + x.time, 0) / use.length;
  const steadySlice = use.length >= 2 ? use.slice(-2) : use;
  const steadyLap = steadySlice.reduce((a, x) => a + x.time, 0) / steadySlice.length;
  const lap2 = h.length >= 2 && !h[1].mistake ? h[1].time : avgWarm;

  // Exponential equilibration for engineTemp
  const totalSec = res.laps.reduce((a, x) => a + x, 0);
  const avgV = (b.track.length * res.laps.length) / Math.max(30, totalSec);
  const dfCool = opts.coolDev || 1;
  const obsCool = (0.55 + 0.75 * ((opts.setup.radiator ?? 40) / 100)) * dfCool;
  const tau = 1 / Math.max(0.001, 0.0062 * obsCool * (0.35 + avgV / 75.0));
  const eqFrac = clamp(1 - Math.exp(-totalSec / tau), 0.35, 0.99);
  const endTeng = res.engineTemp;
  const eqEndTeng = 86 + (endTeng - 86) / eqFrac;
  const eqMaxTeng = Math.max(maxTeng, eqEndTeng + Math.max(0, maxTeng - endTeng));

  // Clean warm-lap wear rate & best-temp shift detection from wear jump between lap 2 and final lap!
  let warmAvgWear;
  if (h.length >= 2) {
    const w0 = Math.max(...h[0].tyreWear);
    const wN = Math.max(...h[h.length - 1].tyreWear);
    warmAvgWear = Math.max(0.15, (wN - w0) / (h.length - 1));
  } else {
    warmAvgWear = Math.max(...res.tyreWear) / Math.max(1, res.laps.length);
  }
  let lastLapWear = warmAvgWear;
  let estBestShift = 0;
  if (h.length >= 3) {
    const w1 = Math.max(...h[0].tyreWear);
    const w2 = Math.max(...h[1].tyreWear);
    const wPrev = Math.max(...h[h.length - 2].tyreWear);
    const wLast = Math.max(...h[h.length - 1].tyreWear);
    const dw2 = Math.max(0.15, w2 - w1);
    lastLapWear = Math.max(0.15, wLast - wPrev);
    const t2 = Math.max(...h[1].tyreTemp);
    const tLast = Math.max(...h[h.length - 1].tyreTemp);
    const nomBest = TYRE_BEST[tyre] || 91;
    // If wear jumped markedly at moderate temp -> real best temp is slightly lower than nominal (conservative clamp [-5, +5])
    if (tyre !== 'wet' && tLast > t2 + 4 && lastLapWear > dw2 * 1.55 && tLast < nomBest + 6) {
      estBestShift = clamp(Math.round((tLast - nomBest - 9) * 0.5), -5, 0);
    } else if (tyre !== 'wet' && tLast > nomBest + 9 && lastLapWear < dw2 * 1.12 && !h[h.length - 1].mistake && h[h.length - 1].time <= h[1].time + 0.10) {
      estBestShift = clamp(Math.round((tLast - nomBest - 7) * 0.5), 0, 5);
    }
  }
  const wearPerLap = Math.max(warmAvgWear, lastLapWear * 1.03);
  const T = res.tyreTemp;
  const TfEnd = Math.max(T[0], T[1]) * 0.70 + Math.min(T[0], T[1]) * 0.30;
  const TrEnd = Math.max(T[2], T[3]) * 0.70 + Math.min(T[2], T[3]) * 0.30;
  const floorHit = h.some(x => x.floorHit) || res.floor > 0;
  return {
    res,
    avgWarm,
    steadyLap,
    lap2,
    best: res.best,
    fuelPerLap: res.fuelPerLap,
    wearPerLap,
    maxTeng: eqMaxTeng,
    maxTbrk,
    avgBal: balN ? balSum / balN : 0,
    Tf: tN ? TfSum / tN : TfEnd,
    Tr: tN ? TrSum / tN : TrEnd,
    Tmax: Math.max(...T),
    estBestShift,
    padPerLap: (100 - padEnd) / Math.max(1, res.laps.length),
    floorHit,
    lapsLeft: res.lapsLeft,
  };
}

function estimateDrop(history, fuelPerLap, tbl) {
  if (!history || history.length < 4) return 1.55;
  const h1 = history[1], hN = history[history.length - 1];
  if (h1.mistake || hN.mistake || h1.floorHit || hN.floorHit) return 1.55;
  const dLaps = history.length - 2;
  const dW = (Math.max(...hN.tyreWear) - Math.max(...h1.tyreWear)) / 100;
  if (dW < 0.03) return 1.55;
  if (Math.max(...hN.tyreTemp) - Math.max(...h1.tyreTemp) > 7) return 1.55;
  const fuelGain = fuelPerLap * dLaps * (tbl ? tbl.fuelWeightSec : 0.017);
  const wearLoss = (hN.time - h1.time) + fuelGain;
  const gs = tbl ? tbl.gripSens : 60;
  return clamp(wearLoss / (0.65 * 0.055 * gs * dW), 0.8, 2.5);
}

function scoreTyreStint(st, tName, stintLaps, dark, drop, gripSens, bestShift) {
  const wearEnd = st.wearPerLap * stintLaps;
  let cliffPen = 0;
  // Cliff can start as early as 72% (80% - 8%)
  if (wearEnd > 72) cliffPen = (wearEnd - 72) * 1.8 + 6;
  if (wearEnd > 78) cliffPen += (wearEnd - 78) * 5.0;
  const avgWear = (Math.min(100, wearEnd) * 0.5) / 100;
  const wearTimeLoss = stintLaps * avgWear * 0.055 * drop * gripSens;
  const best = (TYRE_BEST[tName] || 91) + (bestShift || 0);
  // At night (~10 C cooler track), cooler tyres gain on softs and lose on hards
  let nightAdj = 0;
  if (dark) {
    const tDay = st.Tf || st.Tmax || 85;
    const tNight = tDay - 10;
    const lossDay = Math.pow(Math.max(0, best - tDay) / 90, 2) + Math.pow(Math.max(0, tDay - best) / 68, 2);
    const lossNight = Math.pow(Math.max(0, best - tNight) / 90, 2) + Math.pow(Math.max(0, tNight - best) / 68, 2);
    nightAdj = (lossNight - lossDay) * gripSens * stintLaps;
  }
  const lapBase = stintLaps <= 4 ? (st.lap2 ?? st.steadyLap) : st.steadyLap;
  return lapBase * stintLaps + wearTimeLoss + cliffPen + nightAdj;
}

function chooseDryTyre(mem, stintLaps, dark, candidates) {
  const stats = mem.tyres || {};
  const shifts = mem.bestShift || {};
  const drop = mem.dropEst || 1.55;
  const gripSens = mem.tbl ? mem.tbl.gripSens : 60;
  const list = candidates || ['soft', 'medium', 'hard'];
  let best = 'medium', bestScore = 1e9;
  for (const t of list) {
    const st = stats[t];
    if (!st) continue;
    const total = scoreTyreStint(st, t, stintLaps, dark, drop, gripSens, shifts[t] || 0);
    if (total < bestScore) {
      bestScore = total;
      best = t;
    }
  }
  return { tyre: best, score: bestScore };
}

function calcLiftCost(liftTable, totalDeficit, lapsAvail) {
  if (totalDeficit <= 0) return { feasible: true, costSec: 0 };
  const savePerLap = totalDeficit / Math.max(1, lapsAvail);
  let rem = savePerLap;
  let costPerLap = 0;
  for (const item of liftTable) {
    const maxCornerSave = item.df100 * 1.65;
    const take = Math.min(rem, maxCornerSave);
    // Small lift (<= 60m) is even cheaper than 100m lift!
    const effMul = take < item.df100 * 0.6 ? 0.72 : (take > item.df100 ? 1.15 : 1.0);
    costPerLap += take * item.sPerL * effMul;
    rem -= take;
    if (rem <= 1e-4) break;
  }
  if (rem > 0.02) return { feasible: false, costSec: 1e9 };
  return { feasible: true, costSec: costPerLap * lapsAvail };
}

function runSessionPractice(b, isQuali) {
  const mem = b.memory;
  const cls = b.class;
  const isHyper = cls === 'hypercar';
  const df = devFactors(b.development, cls);
  const avgWet = (b.wet[0] + b.wet[1] + b.wet[2]) / 3;
  const isWet = avgWet > 0.17;
  const mins = b.race.minutes || 60;
  const is24 = mins >= 1200;
  const isSprint = mins <= 25 && !isQuali;
  const isLong = mins >= 300;
  const darkStart = b.race.startHour < 6.5 || b.race.startHour > 20.5;
  const fromQuali = !isQuali && !!mem.hadQuali;

  const reserve = isQuali ? 20 : 0;
  let left = mem.practiceLeft ?? 30;
  const canUse = n => left - reserve >= n;
  // Clear light-fuel qualifying tyre stats before race prepare so they NEVER pollute 6-hour compound selection!
  if (fromQuali) {
    mem.tyres = {};
    mem.tyreBal = {};
  }

  const tm = buildTrackModel(b.track);
  const grid = b.race.grid || 1;
  const classGrid = isHyper ? grid : Math.max(1, grid - 6);
  const expectedWet = isWet ? avgWet : forecastRainChance(b, Math.min(mins, 180)) * 0.4;
  const typLap = b.classes[cls]?.typicalLap || 130;
  const estLapsInit = b.race.laps || (mins * 60) / typLap;
  const rhFuelInit = isQuali
    ? clamp(Math.ceil((720 / typLap + 1.5) * 4.3 * tm.length / 6925), 14, 75)
    : isSprint
      ? clamp(Math.ceil((estLapsInit + 1.8) * 4.3 * tm.length / 6925), 22, 95)
      : 110;

  const opt0 = optimizeSetupJS(tm, cls, df, {
    fuel: rhFuelInit,
    wet: isWet ? avgWet : 0,
    expectedWet,
    isLong,
    isQuali,
    isSprint,
    air: b.air,
    trackTemp: b.trackTemp,
    classGrid,
  });

  // In 24h, sustainable engine setting scales with cooling dev!
  const eng24Init = clamp(Math.round(88 + (df.cooling - 1.0) * 28), 84, 96);
  const useEng = is24 ? eng24Init : 100;
  const peakAir = peakForecastAir(b);
  const maxStraight = Math.max(...tm.corners.map(c => c.straightBefore || 0), 300);
  const gearHead = isQuali ? 2.5 : (maxStraight > 900 ? 12 : 9);

  // Traffic-safe radiator targets: strong traffic margin in short/6h races, lean drag in 24h (lower eng + cool night!)
  const densityBoost = clamp((6925 / Math.max(3800, b.track.length) - 1) * 0.06, -0.02, 0.05);
  const radTarget = isQuali ? 102.5 : is24 ? 100.5 : 99.8;
  const radMargin = isQuali ? 1.03 : is24 ? ((isHyper ? 1.14 : 1.18) + densityBoost * 0.5) : ((isHyper ? 1.24 : 1.28) + densityBoost + (isWet ? 0.04 : 0));
  const targetTbrk = is24 ? 548 : isSprint ? 625 : 608;
  const probeFuel = isQuali ? clamp(rhFuelInit, 16, 60) : isSprint ? clamp(Math.round(rhFuelInit * 0.85), 22, 65) : 70;
  const brkFuelScale = (CLS_K[cls].mass + rhFuelInit * 0.745) / (CLS_K[cls].mass + probeFuel * 0.745);

  // NEVER reuse 1-lap qualifying wing/stiffness for a 6-hour race! Always start from race-optimized opt0!
  const setup = {
    wing: opt0.wing,
    gearing: opt0.gearing,
    brakeBias: optBias(probeFuel, opt0.wing, 0),
    balance: clamp(Math.round(50 - (opt0.wing - 50) * 0.35 + (mem.balOffset || 0)), 1, 100),
    stiffness: opt0.stiffness,
    rideHeight: opt0.hasDipRisk ? clamp(opt0.rideHeight + 8, 1, 100) : 1,
    pressureFront: isWet ? 74 : 52,
    pressureRear: isWet ? 76 : 50,
    radiator: (fromQuali && mem.qObsTeng) ? calcRadiator(mem.qObsTeng, mem.qAir, mem.qObsRad, peakAir, radTarget, radMargin) : (isHyper ? 42 : 48),
    brakeDucts: (fromQuali && mem.qObsTbrk) ? calcBrakeDucts(mem.qObsTbrk, mem.qAir, mem.qObsDucts, targetTbrk, brkFuelScale) : (is24 ? 52 : 44),
  };

  const probeTbl = {
    corG: tm.corners.map(c => (c.speed < 225 ? 0.05 : 0)),
    brkG: tm.corners.map(c => (c.entry - c.speed > 35 ? 0.05 : 0)),
    exG: tm.corners.map(c => (c.speed < 150 ? 0.05 : 0)),
    corHeatW: tm.corners.map(c => clamp(Math.pow(c.speed / 130, 1.3), 0.35, 1.8)),
    brkHeatW: tm.corners.map(c => clamp((c.entry - c.speed) / 110, 0.25, 1.7)),
    gripSens: 60 * (typLap / 130),
    fuelWeightSec: 0.017 * (typLap / 130),
    baseLap: opt0.time,
    baseFuel: opt0.fuelUsed,
  };
  let tbl = probeTbl;
  if (!mem.tyres) mem.tyres = {};
  if (!mem.tyreTemps) mem.tyreTemps = {};
  if (!mem.tyreBal) mem.tyreBal = {};
  if (!mem.bestShift) mem.bestShift = {};

  // Helper: compute exact physics-optimal gearing via simLap at full power (so 24h never clips vmax when eng rises or in tow!)
  const updateGearingJS = (stObj, dragM) => optimizeGearingJS(tm, cls, stObj, df, { fuel: probeFuel, wet: isWet ? avgWet : 0, air: b.air, trackTemp: b.trackTemp, engine: 100, dragMul: dragM || 1 }, isQuali);
  setup.gearing = updateGearingJS(setup, 1.0);

  let estDragMul = 1.0;

  // STEP 1: Calibration probe (3 laps quali / 3-4 laps race on medium or wet)
  // Always calibrate in race prepare (since wing/stiffness/fuel differ from qualifying!), using 3 laps if fromQuali
  const calLaps = isQuali ? 3 : (fromQuali ? 3 : 4);
  if (canUse(calLaps)) {
    const calTyre = isWet ? 'wet' : 'medium';
    const p1 = runProbe(b, tbl, { setup, tyre: calTyre, fuel: probeFuel, laps: calLaps, engine: useEng, coolDev: df.cooling });
    if (p1) {
      left = p1.lapsLeft;
      mem.fuelPerLap = p1.fuelPerLap;
      mem.padPerLap = p1.padPerLap;
      if (p1.estBestShift) mem.bestShift[calTyre] = p1.estBestShift;

      // Calibrate balance: aim for slight positive balance (+0.5..+1.5) if fronts run much hotter than rears!
      const heatDiff = p1.Tf - p1.Tr;
      const targetBal = !isWet && heatDiff > 6 ? clamp((heatDiff - 5) * 0.14, 0, 1.8) : 0;
      const baseBal = 50 - (setup.wing - 50) * 0.35;
      mem.balOffset = clamp((setup.balance - baseBal) + (p1.avgBal - targetBal) / 0.25, -40, 35);
      setup.balance = clamp(Math.round(baseBal + mem.balOffset), 1, 100);
      mem.tyreBal[calTyre] = setup.balance;

      if (isQuali) {
        mem.qObsTeng = p1.maxTeng;
        mem.qObsRad = setup.radiator;
        mem.qObsTbrk = p1.maxTbrk;
        mem.qObsDucts = setup.brakeDucts;
      }
      setup.radiator = calcRadiator(p1.maxTeng, b.air, setup.radiator, peakAir, radTarget, radMargin);
      setup.brakeDucts = calcBrakeDucts(p1.maxTbrk, b.air, setup.brakeDucts, targetTbrk, brkFuelScale);
      mem.tempRef = { tyre: calTyre, air: b.air, trackTemp: b.trackTemp, Tf: p1.Tf, Tr: p1.Tr };
      mem.tyreTemps[calTyre] = { air: b.air, trackTemp: b.trackTemp, Tf: p1.Tf, Tr: p1.Tr };
      const p1Press = choosePressures(calTyre, b.air, b.trackTemp, darkStart, mem);
      setup.pressureFront = p1Press.pf;
      setup.pressureRear = p1Press.pr;
      setup.gearing = updateGearingJS(setup, estDragMul);

      if (isWet) {
        mem.tyres.wet = { steadyLap: p1.steadyLap, lap2: p1.lap2, wearPerLap: p1.wearPerLap, Tf: p1.Tf, Tr: p1.Tr, Tmax: p1.Tmax, bal: p1.avgBal };
      } else {
        mem.tyres[calTyre] = { steadyLap: p1.steadyLap, lap2: p1.lap2, wearPerLap: p1.wearPerLap, Tf: p1.Tf, Tr: p1.Tr, Tmax: p1.Tmax, bal: p1.avgBal };
      }
    }
  }

  // STEP 2: RideHeight binary search — ONLY on tracks with actual dip risk (Spa, Interlagos)
  const realRhFuel = isQuali
    ? clamp(Math.ceil((720 / (tbl.baseLap || typLap) + 1.5) * (mem.fuelPerLap || tbl.baseFuel)), 14, 80)
    : isSprint
      ? clamp(Math.ceil((estLapsInit + 1.5) * (mem.fuelPerLap || tbl.baseFuel)), 20, 95)
      : 110;

  if (opt0.hasDipRisk) {
    const nRh = calcSafeRH(tm, cls, setup.wing, setup.stiffness, realRhFuel, opt0.dipV, 0).rh;
    if (!isWet && canUse(4)) {
      let lo = clamp(nRh - 9, 1, 90);
      let hi = clamp(nRh + 10, lo + 6, 100);
      const prh = choosePressures('soft', b.air, b.trackTemp, darkStart, mem);
      const maxIt = isQuali ? 2 : 3;
      for (let it = 0; it < maxIt && canUse(2) && hi - lo > 3; it++) {
        const mid = (lo + hi) >> 1;
        const tRh = runProbe(b, tbl, {
          setup: { ...setup, rideHeight: mid, pressureFront: prh.pf, pressureRear: prh.pr },
          tyre: 'soft',
          fuel: realRhFuel,
          laps: 2,
          engine: useEng,
          corPush: 7,
          limits: 20,
          thermal: false,
        });
        if (!tRh) break;
        left = tRh.lapsLeft;
        if (tRh.floorHit) lo = mid + 1;
        else hi = mid;
      }
      setup.rideHeight = clamp(hi + (isQuali ? 1 : 2), 1, 100);
      mem.safeRh = setup.rideHeight;
    } else {
      setup.rideHeight = clamp(nRh + (isSprint ? 5 : 10), 1, 100);
    }
  } else {
    setup.rideHeight = 1;
    mem.safeRh = 1;
  }

  // STEP 3: Apples-to-apples dry compound comparison WITH thermal control active (ALWAYS re-test medium on calibrated setup!)
  if (!isWet) {
    const testOrder = isQuali ? ['soft', 'medium'] : ['soft', 'medium', 'hard'];
    for (const compound of testOrder) {
      const lapsNeed = isQuali ? 3 : (fromQuali ? 3 : 4);
      if (!canUse(lapsNeed)) continue;
      const pComp = choosePressures(compound, b.air, b.trackTemp, darkStart, mem);
      const compBal = mem.tyreBal[compound] ?? setup.balance;
      const pR = runProbe(b, tbl, {
        setup: { ...setup, balance: compBal, pressureFront: pComp.pf, pressureRear: pComp.pr },
        tyre: compound,
        fuel: probeFuel,
        laps: lapsNeed,
        engine: useEng,
        coolDev: df.cooling,
        bestShift: mem.bestShift[compound] || 0,
      });
      if (pR) {
        left = pR.lapsLeft;
        if (pR.estBestShift) mem.bestShift[compound] = pR.estBestShift;
        const heatDiff = pR.Tf - pR.Tr;
        const targetBal = heatDiff > 6 ? clamp((heatDiff - 5) * 0.14, 0, 1.8) : 0;
        const balAdj = clamp(Math.round(compBal + (pR.avgBal - targetBal) / 0.25), 1, 100);
        mem.tyreBal[compound] = balAdj;
        mem.tyreTemps[compound] = { air: b.air, trackTemp: b.trackTemp, Tf: pR.Tf, Tr: pR.Tr };
        const balPen = Math.min(0.7, Math.abs(pR.avgBal - targetBal) * 0.035);
        mem.tyres[compound] = {
          steadyLap: pR.steadyLap - balPen * 0.5,
          lap2: pR.lap2,
          wearPerLap: pR.wearPerLap,
          Tf: pR.Tf,
          Tr: pR.Tr,
          Tmax: pR.Tmax,
          bal: pR.avgBal,
        };
        mem.fuelPerLap = pR.fuelPerLap;
        if (lapsNeed >= 4) {
          const dEst = estimateDrop(pR.res.history, pR.fuelPerLap, tbl);
          if (dEst !== 1.55 || !mem.dropEst) mem.dropEst = dEst;
        }
        setup.radiator = calcRadiator(pR.maxTeng, b.air, setup.radiator, peakAir, radTarget, radMargin);
        setup.brakeDucts = calcBrakeDucts(pR.maxTbrk, b.air, setup.brakeDucts, targetTbrk, brkFuelScale);
        if (pR.floorHit) setup.rideHeight = clamp(setup.rideHeight + 4, 1, 100);
      }
    }
  }

  // STEP 4: Smart directional wing check on real track (if enough laps left & not quali)
  if (!isQuali && canUse(6)) {
    const altWing = setup.wing >= 70 ? clamp(setup.wing - 18, 1, 100) : setup.wing <= 30 ? clamp(setup.wing + 18, 1, 100) : clamp(setup.wing - 15, 1, 100);
    if (Math.abs(altWing - setup.wing) >= 10) {
      const cmpTyre = isWet ? 'wet' : chooseDryTyre(mem, isSprint ? estLapsInit : 22, darkStart).tyre;
      const baseBal = mem.tyreBal[cmpTyre] ?? setup.balance;
      const altBal = clamp(Math.round(baseBal - (altWing - setup.wing) * 0.35), 1, 100);
      const pc = choosePressures(cmpTyre, b.air, b.trackTemp, darkStart, mem);
      const altRh = opt0.hasDipRisk ? clamp(setup.rideHeight + Math.round((altWing - setup.wing) * 0.32), 1, 100) : 1;
      const altGear = updateGearingJS({ ...setup, wing: altWing, rideHeight: altRh }, estDragMul);
      const pAlt = runProbe(b, tbl, {
        setup: { ...setup, wing: altWing, balance: altBal, rideHeight: altRh, gearing: altGear, pressureFront: pc.pf, pressureRear: pc.pr },
        tyre: cmpTyre,
        fuel: probeFuel,
        laps: 3,
        engine: useEng,
        coolDev: df.cooling,
        bestShift: mem.bestShift[cmpTyre] || 0,
      });
      if (pAlt && !pAlt.floorHit) {
        left = pAlt.lapsLeft;
        const baseRef = mem.tyres[cmpTyre]?.steadyLap ?? 999;
        const fuelBonus = isLong ? (mem.fuelPerLap - pAlt.fuelPerLap) * 0.60 : 0;
        const wearBonus = !isSprint && mem.tyres[cmpTyre] ? (mem.tyres[cmpTyre].wearPerLap - pAlt.wearPerLap) * 0.35 : 0;
        if (pAlt.steadyLap - fuelBonus - wearBonus < baseRef - 0.14) {
          setup.wing = altWing;
          setup.balance = altBal;
          setup.rideHeight = altRh;
          setup.gearing = altGear;
          mem.wing = altWing;
          const heatDiff = pAlt.Tf - pAlt.Tr;
          const targetBal = !isWet && heatDiff > 6 ? clamp((heatDiff - 5) * 0.14, 0, 1.8) : 0;
          mem.tyreBal[cmpTyre] = clamp(Math.round(altBal + (pAlt.avgBal - targetBal) / 0.25), 1, 100);
          mem.fuelPerLap = pAlt.fuelPerLap;
          if (mem.tyres[cmpTyre]) {
            mem.tyres[cmpTyre].steadyLap = pAlt.steadyLap;
            mem.tyres[cmpTyre].wearPerLap = pAlt.wearPerLap;
            mem.tyres[cmpTyre].Tf = pAlt.Tf;
            mem.tyres[cmpTyre].Tr = pAlt.Tr;
          }
        }
      }
    }
  }

  // Finalize gearing from JS simLap with final wing/rad/ducts/rh
  setup.gearing = updateGearingJS(setup, estDragMul);

  // Recompute final exact track corner tables for finalized setup
  tbl = computeCornerTables(tm, cls, setup, df, { fuel: probeFuel, wet: isWet ? avgWet : 0, air: b.air, trackTemp: b.trackTemp });
  mem.tbl = tbl;

  // Choose optimal tyre and starting fuel plan
  const fpl = mem.fuelPerLap || tbl.baseFuel;
  const bestDryLap = Math.min(
    mem.tyres.soft?.steadyLap ?? 999,
    mem.tyres.medium?.steadyLap ?? 999,
    mem.tyres.hard?.steadyLap ?? 999,
    typLap
  );
  const lapEst = isWet ? (mem.tyres.wet?.steadyLap || typLap * 1.10) : bestDryLap;
  const estLaps = b.race.laps ? b.race.laps : (mins * 60) / lapEst;
  const tankLaps = 108 / fpl;
  const flagMargin = isHyper ? 1.15 : 1.30;
  const pWork = df.pits;

  let finalTyre;
  let planFuel = 110;
  mem.zeroStopHour = false;

  if (isQuali) {
    finalTyre = isWet ? 'wet' : chooseDryTyre(mem, 3, darkStart, ['soft', 'medium']).tyre;
    planFuel = clamp(Math.ceil((720 / lapEst + 1.3) * fpl), 12, 110);
  } else if (isSprint) {
    finalTyre = isWet ? 'wet' : chooseDryTyre(mem, estLaps, darkStart, ['soft', 'medium', 'hard']).tyre;
    // Account for possible wet-to-dry drying during sprint so we NEVER start short on fuel!
    const dryLapRef = Math.min(lapEst, bestDryLap * 0.99, tbl.baseLap * 0.99);
    const dryFplRef = Math.max(fpl, tbl.baseFuel * 1.04);
    const sprintLaps = Math.ceil((mins * 60 + 85) / dryLapRef) + 0.65;
    planFuel = clamp(Math.ceil(sprintLaps * dryFplRef), 18, 110);
  } else if (mins <= 65) {
    const rainProb = forecastRainChance(b, 55);
    const needFull = (estLaps + flagMargin) * fpl;
    if (isWet) {
      finalTyre = 'wet';
      planFuel = clamp(Math.ceil(Math.min(110, needFull * 0.65)), 45, 110);
    } else {
      const def = Math.max(0, needFull - 110);
      const liftEval = calcLiftCost(tbl.liftTable, def, estLaps);
      const c0 = chooseDryTyre(mem, estLaps, darkStart, ['soft', 'medium', 'hard']);
      const st0 = mem.tyres[c0.tyre];
      const zeroFeasible = liftEval.feasible && st0 && (st0.wearPerLap * estLaps <= 80) && rainProb < 0.65;
      const startFuel0 = clamp(Math.ceil((estLaps + flagMargin + 0.2) * fpl), 30, 110);
      const score0 = zeroFeasible ? c0.score + liftEval.costSec + 0.5 * startFuel0 * tbl.fuelWeightSec * estLaps : 1e9;

      const s1 = estLaps * 0.52, s2 = estLaps * 0.48;
      const c1a = chooseDryTyre(mem, s1, darkStart, ['soft', 'medium', 'hard']);
      const c1b = chooseDryTyre(mem, s2, darkStart, ['soft', 'medium', 'hard']);
      const startFuel1 = clamp(Math.ceil((s1 + 1.2) * fpl), 35, 110);
      const fuelAdd1 = Math.max(0, needFull - startFuel1);
      const pitCost1 = tbl.pitLossSec + 3 * pWork + fuelAdd1 / 2.7 + 13 * pWork + 4.0 + 4;
      const score1 = c1a.score + c1b.score + pitCost1 + 0.5 * startFuel1 * tbl.fuelWeightSec * s1 + 0.5 * fuelAdd1 * tbl.fuelWeightSec * s2;

      // Only commit to 0-stop if fuel deficit is modest (<= 10L) so we never have to lift heavily!
      if (def <= 10 && score0 < score1 - (rainProb > 0.35 ? 6 : 2)) {
        finalTyre = c0.tyre;
        planFuel = startFuel0;
        mem.zeroStopHour = true;
      } else {
        finalTyre = c1a.tyre;
        planFuel = rainProb > 0.60 ? clamp(Math.ceil(needFull * 0.45), 35, 90) : startFuel1;
      }
    }
  } else {
    const stintL = Math.min(estLaps, tankLaps);
    finalTyre = isWet ? 'wet' : chooseDryTyre(mem, stintL, darkStart, ['soft', 'medium', 'hard']).tyre;
    const rainSoon = !isWet && forecastRainChance(b, 22) > 0.72;
    planFuel = rainSoon ? clamp(Math.ceil((28 * 60 / lapEst) * fpl), 45, 110) : 110;
  }

  if (mem.tyreBal[finalTyre] != null) setup.balance = mem.tyreBal[finalTyre];
  const pUse = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
  setup.pressureFront = pUse.pf;
  setup.pressureRear = pUse.pr;

  // STEP 5: Final verification run on exact race setup & tyre (clean air -> exact fpl, balance, Teng, Tbrk, floor!)
  if (!isQuali && canUse(3)) {
    const verLaps = Math.min(4, left - reserve);
    const pVer = runProbe(b, tbl, {
      setup,
      tyre: finalTyre,
      fuel: planFuel,
      laps: verLaps,
      engine: useEng,
      corPush: 5,
      brkPush: 2,
      exPush: 5,
      limits: 1,
      coolDev: df.cooling,
      bestShift: mem.bestShift[finalTyre] || 0,
    });
    if (pVer) {
      left = pVer.lapsLeft;
      if (pVer.floorHit) setup.rideHeight = clamp(setup.rideHeight + 4, 1, 100);
      mem.fuelPerLap = pVer.fuelPerLap;
      if (pVer.estBestShift) mem.bestShift[finalTyre] = pVer.estBestShift;
      const heatDiff = pVer.Tf - pVer.Tr;
      const targetBal = !isWet && heatDiff > 6 ? clamp((heatDiff - 5) * 0.14, 0, 1.8) : 0;
      setup.balance = clamp(Math.round(setup.balance + (pVer.avgBal - targetBal) / 0.25), 1, 100);
      mem.tyreBal[finalTyre] = setup.balance;
      setup.radiator = calcRadiator(pVer.maxTeng, b.air, setup.radiator, peakAir, radTarget, radMargin);
      setup.brakeDucts = calcBrakeDucts(pVer.maxTbrk, b.air, setup.brakeDucts, targetTbrk, 1.0);
      setup.gearing = updateGearingJS(setup, estDragMul);
      mem.tyreTemps[finalTyre] = { air: b.air, trackTemp: b.trackTemp, Tf: pVer.Tf, Tr: pVer.Tr };
      mem.tempRef = { tyre: finalTyre, air: b.air, trackTemp: b.trackTemp, Tf: pVer.Tf, Tr: pVer.Tr };
      const np2 = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
      setup.pressureFront = np2.pf;
      setup.pressureRear = np2.pr;
      if (isSprint) {
        const dryLapRef = Math.min(lapEst, bestDryLap * 0.99, tbl.baseLap * 0.99);
        const dryFplRef = Math.max(pVer.fuelPerLap, tbl.baseFuel * 1.04);
        const sprintLaps = Math.ceil((mins * 60 + 85) / dryLapRef) + 0.65;
        planFuel = clamp(Math.ceil(sprintLaps * dryFplRef), 18, 110);
      } else if (mem.zeroStopHour) {
        planFuel = clamp(Math.ceil((estLaps + flagMargin + 0.2) * pVer.fuelPerLap), 30, 110);
      }
    }
  }

  if (isQuali) {
    mem.hadQuali = true;
    mem.qWet = isWet;
    mem.qAir = b.air;
    mem.wing = setup.wing;
    mem.stiffness = setup.stiffness;
  }
  mem.practiceLeft = left;
  mem.setup = { ...setup };
  mem.raceMinutes = mins;
  mem.startHour = b.race.startHour;
  mem.cls = cls;
  mem.pitWork = pWork;
  mem.typLap = typLap;
  mem.eng24Init = eng24Init;
  return { setup, tyre: finalTyre, fuel: planFuel };
}

function lagrangePace(tbl, c, riskMult, costC, isSprint, isHour, is24, brakeHotPen) {
  const corG = tbl.corG[c] || 0;
  const brkG = tbl.brkG[c] || 0;
  const exG = tbl.exG[c] || 0;
  const speed = tbl.cornerSpeed[c] || 120;
  const slowSafe = speed < 90;
  const C = slowSafe ? Math.min(costC, 7.2) : costC * (1.0 + 0.34 * clamp(speed / 230, 0, 1));

  let cor = 75;
  if (corG > 0) {
    const u = Math.pow(corG / (0.0442 * C * riskMult), 1 / 1.6);
    const maxPush = slowSafe
      ? (isSprint ? 15 : isHour ? 14 : is24 ? 10 : 12)
      : (isSprint ? 13 : isHour ? 11 : is24 ? 7 : 9);
    cor = Math.round(75 + clamp(25 * u, 0, maxPush));
  }

  let brk = 75;
  if (brkG > 0) {
    const rB = Math.max(0.15, tbl.brkRisk[c] || 0.5);
    const u = Math.pow(brkG / (0.019 * rB * C * riskMult + 0.028), 1 / 1.8);
    const maxB = slowSafe
      ? (isSprint ? 15 : isHour ? 13 : is24 ? 10 : 12)
      : (isSprint ? 13 : isHour ? 11 : is24 ? 8 : 10);
    brk = Math.round(75 + Math.max(0, clamp(25 * u, 0, maxB) - brakeHotPen));
  }

  let ex = 75;
  if (exG > 0) {
    const rE = Math.max(0.15, tbl.exRisk[c] || 0.5);
    const u = Math.pow(exG / (0.023 * rE * C * riskMult + 0.032), 1 / 1.8);
    const maxE = slowSafe
      ? (isSprint ? 16 : isHour ? 14 : is24 ? 11 : 13)
      : (isSprint ? 14 : isHour ? 12 : is24 ? 9 : 11);
    ex = Math.round(75 + clamp(25 * u, 0, maxE));
  }
  return { cor, brk, ex };
}

export function qualify(b) {
  const { setup, tyre, fuel } = runSessionPractice(b, true);
  const mem = b.memory;
  const tbl = mem.tbl;
  setup.brakeBias = optBias(fuel, setup.wing, 0);
  const isBronze = b.class === 'gt3';
  const isHyper = b.class === 'hypercar';
  const shift = (mem.bestShift && mem.bestShift[tyre]) || 0;
  const bestT = (TYRE_BEST[tyre] || 84) + shift;
  mem.qLap = -1;
  mem.qLapWarns = 0;

  return {
    setup,
    tyre,
    fuel,
    driver: isHyper ? 'first' : 'bronze',
    controls(s) {
      if (s.lap !== mem.qLap) {
        mem.qLap = s.lap;
        mem.qLapWarns = s.warnings;
      }
      const lapDirty = s.warnings > mem.qLapWarns;
      const minT = Math.min(...s.tyres.temp);
      const cold = minT < bestT - 20;
      const c = s.corner;
      const banker = !s.bestLap;

      let cor = 75, brk = 75, ex = 75, lim = 1;
      if (s.lap === 0) {
        // Warm tyres smoothly on out-lap without overheating or spinning
        cor = 78; brk = 76; ex = 78; lim = 1;
      } else if (lapDirty) {
        // Lap already invalidated by warning: cool tyres for next flyer!
        cor = 55; brk = 55; ex = 62; lim = 1;
      } else if (banker) {
        const p = lagrangePace(tbl, c, isBronze ? 1.8 : 0.9, 10, true, false, false, 0);
        const tc = thermalControls(s, tbl, tyre, shift, p.cor, p.brk, p.ex, 86, true, 0, true);
        cor = tc.cor; brk = tc.brk; ex = tc.ex;
        lim = 1;
      } else {
        // Banked lap in hand: full send with track limits on top corners!
        const p = lagrangePace(tbl, c, isBronze ? 1.1 : 0.55, 6.0, true, false, false, 0);
        const tc = thermalControls(s, tbl, tyre, shift, Math.min(97, p.cor + 3), Math.min(94, p.brk + 3), Math.min(97, p.ex + 2), 90, true, 0, true);
        cor = tc.cor; brk = tc.brk; ex = tc.ex;
        if (tbl.qualiLim.includes(c) && Math.max(s.tyres.temp[0], s.tyres.temp[1]) <= bestT + 6) {
          lim = isBronze ? 72 : 84;
        }
      }
      if (cold && s.lap > 0 && !lapDirty) {
        cor = Math.min(cor, 80);
        brk = Math.min(brk, 78);
      }
      const hotEng = s.engineTemp >= 106 ? 84 : s.engineTemp >= 105 ? 93 : 100;
      const passing = tbl.passing[c] || 0;
      return {
        lift: 0,
        corner: clamp(cor, 1, 96),
        brake: clamp(brk, 1, 94),
        exit: clamp(ex, 1, 96),
        engine: hotEng,
        limits: lim,
        attack: s.classAhead && s.classAhead.gap < 1.5 && passing >= 25 ? 80 : 50,
        defend: 1,
        line: 50,
        brakeBias: optBias(s.fuel, s.setup.wing, 0),
        say: s.lap === 0 ? 'Warming tyres on out-lap' : lapDirty ? 'Cooling tyres for next flyer' : banker ? 'Banking a clean lap' : 'Pushing for pole',
      };
    },
  };
}

function chooseStartingDriver(b, isWet) {
  if (!b.crew) return null;
  if (b.class === 'hypercar') return 'first';
  const mins = b.race.minutes || 360;
  // In 6h evening starts (18:00), run Bronze immediately in dry daylight before nightfall!
  if (mins < 1200 && b.race.startHour >= 17 && !isWet) return 'bronze';
  return 'pro';
}

export function prepare(b) {
  const { setup, tyre, fuel } = runSessionPractice(b, false);
  const mem = b.memory;
  const mins = b.race.minutes || 60;
  setup.brakeBias = optBias(fuel, setup.wing, 0);
  const avgWet = (b.wet[0] + b.wet[1] + b.wet[2]) / 3;
  const driver = chooseStartingDriver(b, avgWet > 0.17);

  mem.lastSay = '';
  mem.cleanLap = mem.tyres?.[tyre]?.steadyLap || mem.tbl?.baseLap || mem.typLap || 130;
  mem.engTarget = mins >= 1200 ? (mem.eng24Init || 90) : 100;
  mem.lastPitLap = -10;
  mem.seenStops = 0;
  mem.startFuel = fuel;
  mem.stuckLaps = 0;
  mem.prevLapNum = 0;
  mem.prevLapFuel = fuel;
  mem.prevLapWear = 0;
  mem.prevLapClean = false;
  mem.cleanFpl = null;
  mem.cleanWearRate = null;
  mem.stintBaseWear = null;

  return { setup, tyre, fuel, driver };
}

function chooseNextDriver(s, isWet, lapMin) {
  if (!s.crew) return null;
  const crew = s.crew;
  const minBuf = Math.max(2.2, lapMin * 1.4);
  if (s.class === 'hypercar') {
    const mLeft = s.minutesLeft ?? 60;
    const need = d => Math.max(0, d.minimum + minBuf - d.minutes);
    const fresh = crew.filter(d => d.tired < 1.25);
    const pool = fresh.length ? fresh : crew;
    const sorted = [...pool].sort((a, b) => {
      if (mLeft < 600) {
        const dn = need(b) - need(a);
        if (Math.abs(dn) > 12) return dn;
      }
      return a.tired - b.tired || a.minutes - b.minutes;
    });
    return sorted[0].name;
  }

  const byName = Object.fromEntries(crew.map(d => [d.name, d]));
  const bronze = byName.bronze, silver = byName.silver, pro = byName.pro;
  const mLeft = s.minutesLeft ?? 60;
  const needB = Math.max(0, bronze.minimum + minBuf - bronze.minutes);
  const needS = Math.max(0, silver.minimum + minBuf - silver.minutes);
  const needP = Math.max(0, pro.minimum + minBuf - pro.minutes);
  const totalNonProNeed = needB + needS;
  const trig = Math.max(8, lapMin * 3.0);

  if (mLeft <= totalNonProNeed + trig) {
    if (needB > 0 && needS > 0) {
      if ((isWet || s.dark) && silver.tired < 1.45 && mLeft - needB > 18) return 'silver';
      if (bronze.tired < 1.45) return 'bronze';
      return silver.tired <= bronze.tired ? 'silver' : 'bronze';
    }
    if (needB > 0) return 'bronze';
    if (needS > 0) return 'silver';
  }
  if (needP > 0 && mLeft <= needP + trig) return 'pro';

  const spareForPro = mLeft - totalNonProNeed;
  const proCanDrive = pro.tired < (isWet || s.dark ? 1.45 : 1.15);
  if (proCanDrive && spareForPro >= 24) return 'pro';

  if (!isWet && !s.dark && needB > 0 && bronze.tired < 1.30) return 'bronze';
  if (needS > 0 && silver.tired < 1.30) return 'silver';
  if (needB > 0 && bronze.tired < 1.30) return 'bronze';
  if (pro.tired < 1.50) return 'pro';
  return [...crew].sort((a, b) => a.tired - b.tired || a.slower - b.slower)[0].name;
}

export function drive(s) {
  const mem = s.memory;
  const cls = s.class;
  const isHyper = cls === 'hypercar';
  const tbl = mem.tbl;
  const mins = mem.raceMinutes || (s.minutesLeft ? s.minutesLeft + s.time / 60 : 60);
  const is24 = mins >= 1200;
  const isSprint = mins <= 25;
  const isLong = mins >= 300;
  const c = s.corner;
  const pWork = mem.pitWork || devFactors(null, cls).pits;

  const justExitedPit = s.stops > (mem.seenStops || 0);
  if (justExitedPit) {
    mem.seenStops = s.stops;
    mem.lastPitLap = s.lap;
    mem.prevLapClean = false;
    mem.cleanWearRate = null;
    mem.stintBaseWear = null;
  }
  const atPitCall = !!s.lastPitCall && s.lap >= 1 && !justExitedPit;

  const typLap = mem.typLap || tbl?.baseLap || 130;
  if (s.lastLap && s.lastLap > typLap * 0.72 && s.lastLap < typLap * 1.45 && !s.safetyCar && s.lap > (mem.lastPitLap || -10) + 1) {
    mem.cleanLap = mem.cleanLap ? mem.cleanLap * 0.7 + s.lastLap * 0.3 : s.lastLap;
  }
  const lapSec = mem.cleanLap || typLap;
  const lapMin = lapSec / 60;

  const maxWear = Math.max(...s.tyres.wear);
  const fT = Math.max(s.tyres.temp[0], s.tyres.temp[1]);
  const rT = Math.max(s.tyres.temp[2], s.tyres.temp[3]);
  const onWet = s.tyres.kind === 'wet';
  if (!mem.bestShift) mem.bestShift = {};

  // Live clean-lap fuel, wear, and best-temp-shift learning once per lap at lastPitCall
  if (atPitCall) {
    if (s.lap === (mem.prevLapNum || 0) + 1 && mem.prevLapClean && !s.safetyCar && s.fuel < mem.prevLapFuel) {
      const dfLap = mem.prevLapFuel - s.fuel;
      if (dfLap > (tbl?.baseFuel || 2) * 0.65 && dfLap < (tbl?.baseFuel || 12) * 1.45) {
        mem.cleanFpl = mem.cleanFpl ? mem.cleanFpl * 0.6 + dfLap * 0.4 : dfLap;
      }
      if (s.tyres.laps >= 2 && maxWear > mem.prevLapWear) {
        const dwLap = maxWear - mem.prevLapWear;
        mem.cleanWearRate = mem.cleanWearRate ? mem.cleanWearRate * 0.6 + dwLap * 0.4 : dwLap;
      }
    }
    mem.prevLapNum = s.lap;
    mem.prevLapFuel = s.fuel;
    mem.prevLapWear = maxWear;
    mem.prevLapClean = !s.safetyCar && !mem.liftedLastLap;
    mem.liftedLastLap = false;

    if (!s.safetyCar && s.lap > 2 && s.classAhead && s.classAhead.gap < 0.75) {
      mem.stuckLaps = (mem.stuckLaps || 0) + 1;
    } else {
      mem.stuckLaps = 0;
    }
  }

  const fpl = mem.cleanFpl || s.fuelPerLap || mem.fuelPerLap || tbl?.baseFuel || 4.3;
  if (s.fuelPerLap && !mem.fuelPerLap) mem.fuelPerLap = s.fuelPerLap;

  const rawLapsLeft = s.lapsLeft != null ? s.lapsLeft : (s.minutesLeft * 60) / lapSec;
  const flagMargin = isHyper ? 1.15 : 1.28;
  const fuelLapsLeft = s.lapsLeft != null ? s.lapsLeft : rawLapsLeft + flagMargin;
  const callToEntry = tbl ? tbl.callToEntryLaps : 0.08;
  const pitLossSec = tbl ? tbl.pitLossSec : 35;
  const gripSens = tbl ? tbl.gripSens : 60;

  const avgWet = (s.wet[0] + s.wet[1] + s.wet[2]) / 3;
  const maxWet = Math.max(s.wet[0], s.wet[1], s.wet[2]);
  const maxRain = Math.max(s.rain[0], s.rain[1], s.rain[2]);
  const predWet1 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 1.15, lapSec);
  const predWet2 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 2.3, lapSec);
  const f5 = s.forecast && s.forecast[0] ? s.forecast[0] : { mm: 0, chance: 0 };
  const f10 = s.forecast && s.forecast[1] ? s.forecast[1] : f5;

  const rangeLaps = s.fuel / fpl;
  const curWearRate = mem.cleanWearRate || (s.tyres.laps >= 2 ? maxWear / s.tyres.laps : (mem.tyres?.[s.tyres.kind]?.wearPerLap || (s.tyres.kind === 'soft' ? 2.4 : 1.4)));

  // --- PIT DECISION (ONLY at lastPitCall!) ---
  let pit = null;
  let pitReason = '';

  const rainReturning = f10.mm >= 1.1 && f10.chance >= 65 && maxWear < 58;
  const wantWet = onWet
    ? !(avgWet <= 0.16 && predWet1 <= 0.14 && maxRain < 0.12 && f5.mm < 0.35 && !rainReturning)
    : ((avgWet >= 0.19 || predWet1 >= 0.21) && (predWet2 >= 0.18 || maxRain >= 0.35 || avgWet >= 0.24));

  const expWet = 0.5 * predWet1 + 0.5 * predWet2;
  const weatherGainPerLap = wrongTyrePenaltyPerLap(onWet, expWet, gripSens, lapSec);
  const weatherPitCost = (s.safetyCar ? pitLossSec * 0.45 : pitLossSec) + 13 * pWork + (isSprint ? 9.0 : 3.5);
  const wetBurnDanger = onWet && avgWet < 0.11 && maxWear > 32;
  const wrongTyre = (onWet !== wantWet) && rawLapsLeft >= 1.9 && (weatherGainPerLap * rawLapsLeft > weatherPitCost || wetBurnDanger || (rawLapsLeft * lapMin > 18 && weatherGainPerLap > 1.7));

  const needNextEntry = (1.0 + callToEntry + (s.lap < 3 ? 0.25 : 0.16)) * fpl;
  const needToFinishFuel = (fuelLapsLeft + 0.12) * fpl;
  const needFuelNow = s.fuel < needNextEntry && s.fuel < needToFinishFuel - 0.1 * fpl;
  const needTyreNow = (maxWear >= 74 || (onWet && maxWear >= 64)) && rawLapsLeft > 2.5 && (rawLapsLeft * lapMin > 5.5);
  const canFinishFuel = s.fuel >= needToFinishFuel;
  const canFinishTyres = maxWear + curWearRate * rawLapsLeft <= 79;

  // Driver mandatory time / fatigue check
  let driverMustPit = false;
  let driverWantSwap = false;
  let nextDriver = null;
  if (s.crew) {
    nextDriver = chooseNextDriver(s, wantWet, lapMin);
    const curDrv = s.crew.find(d => d.name === s.driver);
    const minBuf = Math.max(2.2, lapMin * 1.4);
    const otherNeed = s.crew.filter(d => d.name !== s.driver).reduce((acc, d) => acc + Math.max(0, d.minimum + minBuf - d.minutes), 0);
    const trigBuf = Math.max(4.5, lapMin * 2.2);
    if (otherNeed > 0 && s.minutesLeft != null && s.minutesLeft <= otherNeed + trigBuf && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    if (curDrv && curDrv.tired >= 1.92 && rawLapsLeft * lapMin > 10 && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    // Swap Bronze out promptly once minimum is met (avoid wasting 20+ min on Bronze!)
    if (cls === 'gt3' && s.driver === 'bronze' && curDrv && curDrv.minutes >= curDrv.minimum + 1 && nextDriver !== 'bronze' && rawLapsLeft * lapMin > 20 && (!canFinishFuel || !canFinishTyres || wantWet || s.dark)) {
      if (s.fuel < 60 || maxWear > 40 || wantWet || s.dark) driverWantSwap = true;
    }
  }

  const timeRemMin = s.minutesLeft != null ? s.minutesLeft : rawLapsLeft * lapMin;
  const dmgLossPerLap = (s.damage * 14 + s.floor * 8) * (lapSec / 130);
  const repairPitTime = (s.damage * 150 + s.floor * 90 + 4) * pWork + pitLossSec;
  const needRepair = (s.damage >= 16 || s.floor >= 14) && timeRemMin > 14 && (dmgLossPerLap * rawLapsLeft > repairPitTime);

  const hoursElapsed = Math.max(0.1, s.time / 3600);
  const hoursLeft = timeRemMin / 60;
  const padRateHr = (100 - s.pads) / hoursElapsed;
  const padsAtFinish = s.pads - padRateHr * hoursLeft;
  const needPadsEventually = is24 && padsAtFinish < 16 && s.time > 3600;
  const needPadsNow = needPadsEventually && s.pads < 19 && timeRemMin > 22;

  const rainImminent = !onWet && !wantWet && ((f5.mm > 0.8 && f5.chance >= 65) || (f10.mm > 1.5 && f10.chance >= 70));

  const willNeedStop = !canFinishFuel || !canFinishTyres || (s.crew && (driverMustPit || (cls === 'gt3' && s.crew.some(d => d.name !== s.driver && d.minutes < d.minimum + 2)))) || needPadsEventually;
  const fuelToFinishNow = Math.max(0, (fuelLapsLeft + 0.25) * fpl - s.fuel);
  const oneStopCanFinish = fuelToFinishNow <= 110 - s.fuel;
  const scWorthFuel = !isSprint && !canFinishFuel && s.fuel < 66 && !(rainImminent && s.fuel > 24) && (mins > 75 || oneStopCanFinish);
  const scWorthTyre = !isSprint && !canFinishTyres && maxWear >= 46 && !(rainImminent && maxWear < 64 && s.fuel > 24) && (mins > 75 || oneStopCanFinish);
  const scWorthPads = needPadsEventually && s.pads < 38;
  const scWorthDamage = (s.damage >= (isSprint ? 24 : 15) || s.floor >= 12) && timeRemMin > 10;
  const scOpportunity = s.safetyCar && (wrongTyre || scWorthDamage || (willNeedStop && timeRemMin > 7.5 && (scWorthFuel || scWorthTyre || scWorthPads)));

  const undercut = !s.safetyCar && !isSprint && !canFinishFuel && !rainImminent && (mem.stuckLaps >= 2) && timeRemMin > 14 && (mins > 75 ? (s.fuel < 36 || maxWear > 62) : (oneStopCanFinish && (rangeLaps < Math.max(4.5, 12 / lapMin) || maxWear > 58)));

  if (atPitCall && (wrongTyre || needFuelNow || needTyreNow || driverMustPit || driverWantSwap || needRepair || needPadsNow || scOpportunity || undercut)) {
    const fuelToFinish = Math.max(0, (fuelLapsLeft + 0.28) * fpl - s.fuel);
    let addFuel;
    if (fuelToFinish <= 110 - s.fuel) {
      addFuel = fuelToFinish;
    } else if (scOpportunity) {
      addFuel = 110 - s.fuel;
    } else {
      const totalFuelRem = (fuelLapsLeft + 0.30) * fpl;
      const stopsRem = Math.ceil((totalFuelRem - s.fuel) / 106.5);
      let targetAfter = stopsRem <= 1 ? Math.min(110, totalFuelRem) : clamp(totalFuelRem / stopsRem + 1.5, 65, 110);
      // In 6h GT3, size Bronze/Silver's final stint to land right at minimum + 2 min (maximizes Pro share with 0 extra stops!)
      if (cls === 'gt3' && !is24 && s.crew && nextDriver && nextDriver !== 'pro') {
        const nd = s.crew.find(d => d.name === nextDriver);
        const remMin = nd ? Math.max(0, nd.minimum + Math.max(2.0, lapMin) - nd.minutes) : 0;
        if (remMin >= 25 && remMin <= 65) {
          const stintFuel = ((remMin + Math.max(1.5, lapMin)) * 60 / lapSec) * fpl;
          if (stintFuel <= 110 && stintFuel >= 48) {
            // Only shrink if it doesn't increase total remaining stop count
            const remAfter = Math.max(0, totalFuelRem - stintFuel);
            const stopsWithShrink = 1 + Math.ceil(remAfter / 106.5);
            if (stopsWithShrink <= stopsRem) targetAfter = clamp(stintFuel, 48, 110);
          }
        }
      }
      addFuel = clamp(targetAfter - s.fuel, 0, 110 - s.fuel);
    }
    const freeDriverFuel = Math.ceil(20 * pWork * 2.7);
    if (nextDriver && nextDriver !== s.driver && fuelToFinish > freeDriverFuel) {
      addFuel = Math.max(addFuel, Math.min(freeDriverFuel + 1, 110 - s.fuel, fuelToFinish));
    }

    const earlyDrySwitch = onWet && predWet2 <= 0.16 && maxRain < 0.15 && f5.mm < 0.35;
    const earlyWetSwitch = !onWet && (avgWet >= 0.15 && (maxRain > 0.3 || predWet1 >= 0.19));
    const useWetTyre = earlyDrySwitch ? false : (earlyWetSwitch ? true : wantWet);

    const nextFuelTotal = s.fuel + addFuel;
    const nextStintLaps = Math.min(rawLapsLeft + 1, nextFuelTotal / fpl);
    const futureHr = (mem.startHour + s.time / 3600 + 0.5) % 24;
    const futureDark = s.dark || futureHr < 6.5 || futureHr > 20.5;
    const wantTyre = useWetTyre ? 'wet' : chooseDryTyre(mem, nextStintLaps, futureDark).tyre;

    let changeTyre = null;
    if (wrongTyre || earlyDrySwitch || earlyWetSwitch || onWet !== (wantTyre === 'wet')) {
      changeTyre = wantTyre;
    } else if (s.tyres.kind !== wantTyre && nextStintLaps * lapMin > 16) {
      changeTyre = wantTyre;
    } else {
      const projectedWear = maxWear + curWearRate * nextStintLaps;
      const drop = mem.dropEst || 1.55;
      const keepLoss = nextStintLaps * (maxWear / 100) * 0.055 * drop * gripSens;
      const changeCost = 13 * pWork + (futureDark ? 5.5 : 3.5);
      if (projectedWear > 73 || keepLoss > changeCost) {
        changeTyre = wantTyre;
      }
    }

    const setupChanges = {};
    if (changeTyre) {
      const p = choosePressures(changeTyre, s.air, s.trackTemp, futureDark, mem);
      setupChanges.pressureFront = p.pf;
      setupChanges.pressureRear = p.pr;
    }

    const doPads = needPadsNow || (scOpportunity && scWorthPads);
    const doRepair = (s.damage >= 12 || s.floor >= 10) && timeRemMin > 10;

    pit = {
      fuel: +addFuel.toFixed(1),
      tyre: changeTyre,
      repair: doRepair,
      pads: doPads,
      driver: nextDriver,
      setup: setupChanges,
    };

    if (wrongTyre || earlyDrySwitch || earlyWetSwitch) pitReason = useWetTyre ? 'Rain arriving, boxing for wets' : 'Track drying, switching to slicks';
    else if (scOpportunity) pitReason = 'Cheap stop behind safety car';
    else if (undercut) pitReason = 'Undercutting traffic into clean air';
    else if (driverMustPit || driverWantSwap) pitReason = 'Driver change stop';
    else if (needRepair) pitReason = 'Boxing for damage repair';
    else if (needPadsNow) pitReason = 'Changing worn brake pads';
    else if (needTyreNow) pitReason = 'Tyres near cliff, boxing';
    else pitReason = 'Scheduled fuel and tyre stop';
  }

  // --- PROGRESSIVE LIFT & COAST FUEL SAVING (skip a stop in hour, six, weekend, day!) ---
  let lift = 0;
  let fuelSaveSay = '';
  const fuelNeedFinish = (fuelLapsLeft + 0.18) * fpl;
  const deficitFinish = fuelNeedFinish - s.fuel;
  const tyresCanFinish = !wrongTyre && (maxWear + curWearRate * rawLapsLeft <= 77);

  let targetSavePerLap = 0;
  if (!pit && !s.safetyCar && rawLapsLeft > 1.4 && tbl && tbl.liftTable.length) {
    if (deficitFinish > 0.2 && tyresCanFinish) {
      // Trying to finish without another stop!
      const liftEval = calcLiftCost(tbl.liftTable, deficitFinish, rawLapsLeft);
      const stopSaveVal = pitLossSec + 3 * pWork + deficitFinish / 2.7;
      if (liftEval.feasible && liftEval.costSec < stopSaveVal * 0.90) {
        targetSavePerLap = deficitFinish / Math.max(1, rawLapsLeft);
        fuelSaveSay = deficitFinish < 4 ? 'Light lift and coast to skip a stop' : 'Lift and coast to skip a stop';
      }
    } else if (isLong && !canFinishFuel && rawLapsLeft > 10) {
      // Only in the final 2-3 stints (tanksRem <= 2.6): if barely above an integer tank count, lift lightly to skip 1 final stop!
      const totalRem = fuelNeedFinish - s.fuel;
      const tanksRem = totalRem / 106.5;
      const frac = tanksRem - Math.floor(tanksRem);
      if (tanksRem > 1.0 && tanksRem <= 2.6 && frac > 0.01 && frac < 0.16) {
        const trimL = frac * 106.5 + 1.5;
        const liftEval = calcLiftCost(tbl.liftTable, trimL, rawLapsLeft);
        const stopSaveVal = pitLossSec + (3 + 13) * pWork + trimL / 2.7;
        if (liftEval.feasible && liftEval.costSec < stopSaveVal * 0.72) {
          targetSavePerLap = trimL / rawLapsLeft;
          fuelSaveSay = 'Light lift to save a pit stop';
        }
      }
    }
  }

  if (targetSavePerLap > 0.005 && tbl && tbl.liftTable.length) {
    let rem = targetSavePerLap;
    for (const item of tbl.liftTable) {
      const maxSave = item.df100 * 1.65;
      const take = Math.min(rem, maxSave);
      if (item.c === c && take > 0.004) {
        lift = clamp(Math.round(100 * (take / item.df100)), 25, 220);
        mem.liftedLastLap = true;
        break;
      }
      rem -= take;
      if (rem <= 0.004) break;
    }
  }
  // Emergency fuel save ONLY if we actually don't have enough fuel to reach the finish line (NEVER on final lap when safe!)
  const emergNeed = s.fuel < (1.0 + callToEntry + 0.06) * fpl && s.fuel < (rawLapsLeft + 0.45) * fpl && rawLapsLeft > 0.65 && !pit && s.lap >= 1;
  if (emergNeed) {
    lift = (tbl && tbl.liftTable.some(x => x.c === c)) ? 260 : 120;
    mem.liftedLastLap = true;
    fuelSaveSay = 'Emergency fuel save';
  }

  // --- ENGINE CONTROL (Thermal + 24h closed-loop health) ---
  let eng = 100;
  if (is24) {
    const frac = clamp(s.time / 86400, 0, 0.999);
    let baseE = mem.eng24Init || 90;
    if (s.time > 3600) {
      const worn = Math.max(0.5, 100 - s.engineHealth);
      const remBudget = Math.max(0.5, s.engineHealth - 63.8);
      const remFrac = Math.max(0.02, 1 - frac);
      const curRate = worn / frac;
      const allowRate = remBudget / remFrac;
      const ratio = allowRate / curRate;
      const prev = mem.engTarget || baseE;
      baseE = clamp(prev * (0.72 + 0.28 * Math.pow(ratio, 0.35)), 68, 99);
      mem.engTarget = baseE;
    }
    const shift = tbl ? (tbl.engShift[c] || 0) : 0;
    eng = clamp(Math.round(baseE + shift), 64, 100);
  }
  if (s.engineTemp >= 107) eng = Math.min(eng, 68);
  else if (s.engineTemp >= 106) eng = Math.min(eng, 76);
  else if (s.engineTemp >= 105) eng = Math.min(eng, 85);
  else if (s.engineTemp >= 104) eng = Math.min(eng, 93);
  if (emergNeed && s.fuel < (1.0 + callToEntry + 0.02) * fpl) eng = Math.min(eng, 55);

  // --- UNIFIED THERMAL + PER-CORNER LAGRANGE PACE CONTROLLER ---
  const shift = mem.bestShift[s.tyres.kind] || 0;
  const bestT = (TYRE_BEST[s.tyres.kind] || 91) + shift;
  const minT = Math.min(...s.tyres.temp);
  const coldFactor = Math.max(0, bestT - 28 - minT) / 40;
  const baldFactor = Math.max(0, maxWear - 76) / 20;
  const slickWet = onWet ? avgWet * 0.35 : avgWet * 2.2;
  const curDrvObj = s.crew ? s.crew.find(d => d.name === s.driver) : null;
  const drvSlips = curDrvObj ? curDrvObj.mistakes : 1;
  const tiredMult = curDrvObj ? 1 + 0.5 * Math.max(0, curDrvObj.tired - 2) : 1;
  const riskMult = drvSlips * tiredMult * (1 + 1.6 * coldFactor + 1.6 * baldFactor + slickWet + (s.dark ? 0.25 : 0) + 0.06 * Math.abs(s.balance));

  const isHour = mins > 25 && mins <= 75;
  const costC = isSprint ? 11.5 : isHour ? 15.0 : is24 ? 32.0 : 25.0;
  const brakeHotPen = Math.max(s.brakeTemp[0], s.brakeTemp[1]) > 620 ? 8 : 0;

  // Wear-budget tightening: tighten thermal trigger when projected stint wear approaches the cliff!
  const stintLapsRem = Math.min(rawLapsLeft, rangeLaps);
  const projStintWear = maxWear + curWearRate * Math.max(0, stintLapsRem);
  const wearTighten = (!onWet && !isSprint && stintLapsRem > 2 && projStintWear > 56) ? clamp((projStintWear - 56) * 0.30, 0, 5.5) : 0;

  let cor = 75, brk = 75, ex = 75;
  if (s.safetyCar) {
    cor = 75; brk = 75; ex = 75;
  } else if (!onWet && maxWet > 0.22) {
    cor = 70; brk = 70; ex = 70;
  } else if (tbl) {
    const p = lagrangePace(tbl, c, riskMult, costC, isSprint, isHour, is24, brakeHotPen);
    const maxBrkCool = Math.max(s.brakeTemp[0], s.brakeTemp[1]) > 610 ? 75 : (is24 ? (Math.max(s.brakeTemp[0], s.brakeTemp[1]) > 590 ? 77 : 83) : 90);
    const tc = thermalControls(s, tbl, s.tyres.kind, shift, p.cor, p.brk, p.ex, maxBrkCool, !onWet, wearTighten, isSprint);
    cor = tc.cor; brk = tc.brk; ex = tc.ex;
    if (s.tyres.laps === 0 && coldFactor > 0.25) {
      cor = Math.min(cor, 77);
      brk = Math.min(brk, 76);
      ex = Math.min(ex, 77);
    }
  }

  // --- EXACT DYNAMIC TRACK LIMITS BUDGETING (harvest ~2.9 FREE warnings, ZERO penalties!) ---
  let limits = 1;
  if (!s.safetyCar && tbl && tbl.limG[c] > 0) {
    const g = tbl.limG[c];
    const wMod = s.warnings % 4;
    const freeW = 3 - wMod;
    const pressured = s.behind && s.behind.gap < 0.5 ? 1 : 0;
    const fC = 1 + 0.4 * pressured + 0.5 * avgWet;
    const lRem = Math.max(1.0, rawLapsLeft);
    // Reduce limits if fronts are hot (limits raises lat -> load^6 -> heat!)
    const overF = onWet ? 0 : Math.max(0, fT - (bestT + 6));
    const heatScale = clamp(1 - overF * 0.08, 0.25, 1.0);

    let wBudget = 0;
    if (freeW > 0) {
      wBudget = freeW + 0.35;
    } else if (is24 && timeRemMin > 300) {
      // Early in 24h: only cross penalty threshold if 4 more warnings net > 18s!
      const extraGain = Math.pow(lRem * tbl.limA, 2 / 3) * Math.pow(4, 1 / 3);
      if (extraGain > 18.0) wBudget = 4.0;
    }

    if (wBudget > 0) {
      const K = Math.pow(wBudget / (lRem * tbl.limA), 1 / 3);
      const lOpt = K * Math.sqrt(g / (0.10 * fC)) * heatScale;
      // Cap lOpt when mistake risk is high (wet/bronze/cold)
      const capL = riskMult > 1.8 ? 0.50 : 0.92;
      limits = clamp(Math.round(lOpt * 100), 1, Math.round(capL * 100));
    }
  }

  // --- ATTACK / DEFEND / LINE ---
  let attack = 48, defend = 5, line = 45;
  const passing = tbl ? (tbl.passing[c] || 0) : 30;
  const passingCorner = passing >= 40;
  const medPass = passing >= 15 && passing < 40;

  const closeClassAhead = s.classAhead && s.classAhead.gap < 1.8;
  if (s.alongside && s.alongside.class !== s.class) {
    attack = 100;
  } else if (closeClassAhead) {
    const desperate = (isSprint || timeRemMin < 6) && s.classAhead.gap < 0.7;
    if (passingCorner) attack = desperate ? 80 : 78;
    else if (medPass) attack = desperate ? 72 : 58;
    else attack = 30;
  } else if (isHyper) {
    // Respect passing corners so we never lunge into a lapped/rejoining Hypercar at a tight bend!
    attack = passingCorner ? 78 : medPass ? 64 : 38;
  }

  if (s.classBehind && s.classBehind.gap < 0.85 && passing > 10) {
    if (isSprint || timeRemMin < 10) defend = 76;
    else if (!isLong && timeRemMin < 25) defend = 40;
    else defend = 8;
  }

  // --- VIEWER COMMENTARY (`say`) ---
  let say = mem.lastSay || 'Running to plan';
  if (pit && pitReason) say = pitReason;
  else if (s.safetyCar) say = 'Holding station behind safety car';
  else if (fuelSaveSay) say = fuelSaveSay;
  else if (s.engineTemp >= 106) say = 'Cooling the engine';
  else if (!onWet && maxWet > 0.22) say = 'Surviving on slicks in the rain';
  else if (!onWet && fT > bestT + 5) say = 'Managing front tyre temperature';
  else if (closeClassAhead && s.classAhead.gap < 0.8) say = `Attacking ${s.classAhead.name}`;
  else if (s.classBehind && s.classBehind.gap < 0.7 && defend >= 40) say = `Defending from ${s.classBehind.name}`;
  else if (s.tyres.laps === 0 && s.stops > 0) say = 'Warming fresh tyres';
  else if (s.warnings % 4 === 3) say = 'Clean lines on three warnings';
  else say = onWet ? 'Managing wet pace' : 'Pushing in clean air';
  mem.lastSay = say;

  return {
    lift,
    brake: clamp(brk, 1, 100),
    corner: clamp(cor, 1, 100),
    exit: clamp(ex, 1, 100),
    engine: clamp(eng, 1, 100),
    limits: clamp(limits, 1, 100),
    attack: clamp(attack, 1, 100),
    defend: clamp(defend, 1, 100),
    line,
    brakeBias: optBias(s.fuel, s.setup.wing, 0),
    pit,
    say,
  };
}
