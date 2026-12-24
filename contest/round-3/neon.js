export const name = 'Apex Strategist';

export const development = {
  hypercar: { engine: 23, aero: 29, cooling: 12, tyres: 14, fuel: 16, pits: 6 },
  gt3: { engine: 22, aero: 28, cooling: 11, tyres: 16, fuel: 19, pits: 4 },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const RHO = 1.16;
const G = 9.81;

const CLS_K = {
  gt3: { mass: 1385, power: 402e3, mu: 1.60, cla: 1.0, cda: 1.0, vmax: 0, spring: 1.0 },
  hypercar: { mass: 1110, power: 500e3, mu: 1.66, cla: 1.32, cda: 0.98, vmax: 48, spring: 1.35 },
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

function pForTemp(T, tyre) {
  if (tyre === 'wet') return 75;
  const best = TYRE_BEST[tyre] || 91;
  const pHot = (527.4 / (T + 273) - 1.2) / 0.005;
  const excess = T - best;
  let adj = 0;
  if (excess > 0) adj = clamp(excess * 0.72, 0, 13);
  else if (excess < -4) adj = clamp((excess + 4) * 0.35, -10, 0);
  return clamp(Math.round(pHot + adj), 28, 84);
}

function choosePressures(tyre, air, trackTemp, dark, mem) {
  if (tyre === 'wet') return { pf: 74, pr: 76 };
  const ref = (mem && mem.tyreTemps && mem.tyreTemps[tyre]) || (mem && mem.tempRef);
  let Tf, Tr;
  if (ref) {
    const dAmb = 0.45 * (air - ref.air) + 0.55 * (trackTemp - ref.trackTemp);
    Tf = ref.Tf + dAmb;
    Tr = ref.Tr + dAmb;
  } else {
    const amb = 0.45 * air + 0.55 * trackTemp;
    const baseAdd = dark ? 46 : 58;
    Tf = amb + baseAdd;
    Tr = amb + baseAdd - 6;
  }
  return { pf: pForTemp(Tf, tyre), pr: pForTemp(Tr, tyre) };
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
  };
}

function simLap(tm, cls, setup, df, opts) {
  const k = CLS_K[cls];
  const { n, ds, curve, camber, slope, kz, seg, engSeg, corners } = tm;
  const w = setup.wing / 100;
  const st = setup.stiffness / 100;
  const rh = setup.rideHeight / 100;
  const rad = (setup.radiator ?? 45) / 100;
  const du = (setup.brakeDucts ?? 40) / 100;
  const cda = k.cda * (0.95 + 0.30 * w + 0.36 * Math.pow(w, 2.4) + 0.055 * Math.pow(rad, 1.4) + 0.03 * Math.pow(du, 1.4) + 0.035 * rh) * df.aero * (opts.dragMul ?? 1);
  const cla = k.cla * (2.05 + 1.95 * Math.pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st) * (opts.dfMul ?? 1);
  const vmax = (246 + k.vmax + 0.46 * setup.gearing) / 3.6;
  const lowGear = 1 - 0.10 * (setup.gearing / 100);
  const mech = 1 - 0.022 * Math.pow(st, 1.5);
  const fuel = opts.fuel ?? 60;
  const m = k.mass + fuel * 0.745;
  const dn = (0.5 * RHO * cla) / m;
  const wet = opts.wet ?? 0;
  const tyreGrip = opts.tyreGrip ?? (wet > 0.18 ? 0.90 * (1 + 0.02 * Math.min(1, wet * 3) - 0.16 * wet) : 0.985);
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
  let time = 0, fuelUsed = 0, maxV = 0;
  const needTrace = !!opts.trace;
  const vArr = needTrace ? tm._vArr : null;
  const dtArr = needTrace ? tm._dtArr : null;
  const thrTime = needTrace ? tm._thrTime : null;
  if (needTrace) thrTime.fill(0);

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
    time += dt;
    fuelUsed += (pw * dt) / 9.0e6 * df.fuel * (opts.fuelMul ?? 1);
    if (vNext > maxV) maxV = vNext;
    if (needTrace) {
      vArr[j] = v;
      dtArr[j] = dt;
      if (pw > 0) thrTime[ec] += dt;
    }
    v = vNext;
  }
  return { time, fuelUsed, maxV: maxV * 3.6, vArr, dtArr, thrTime };
}

function calcSafeRH(tm, cls, wing, stiffness, fuel, vExitByDip, extraClearM) {
  if (!tm.dipCorners.length) return { rh: 1, rawRh: 1, infeasible: false };
  const k = CLS_K[cls];
  const mass = k.mass + fuel * 0.745;
  const spring = 260e3 * k.spring * (0.7 + 0.8 * (stiffness / 100));
  const claNoRh = k.cla * (2.05 + 1.95 * Math.pow(wing / 100, 0.8)) * (0.97 + 0.05 * (stiffness / 100));
  let rhEst = 50;
  for (let it = 0; it < 2; it++) {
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
  return { rh: clamp(rhEst, 1, 100), rawRh: rhEst, infeasible: rhEst > 92 };
}

function estGearing(cls, maxV, headroom) {
  const gBase = cls === 'hypercar' ? 294 : 246;
  return clamp(Math.round((maxV + headroom - gBase) / 0.46), 1, 100);
}

function optimizeSetupJS(tm, cls, df, opts) {
  const { fuel, wet, expectedWet, isLong, isQuali, isSprint, air, dragMul, dfMul, pwrMul, gripMul, classGrid, centerW, centerSt } = opts;
  const maxStraight = Math.max(...tm.corners.map(c => c.straightBefore || 0), 300);
  const head = isQuali ? 3 : (maxStraight > 1000 ? 10 : 8);
  const stGrid = centerSt != null
    ? [clamp(centerSt - 18, 5, 98), centerSt, clamp(centerSt + 18, 5, 98)]
    : (wet > 0.16 ? [5, 30, 60] : [5, 32, 65, 95]);
  const wGrid = centerW != null
    ? [clamp(centerW - 14, 10, 98), clamp(centerW - 7, 10, 98), centerW, clamp(centerW + 7, 10, 98), clamp(centerW + 14, 10, 98)]
    : [18, 36, 54, 68, 82, 96];
  const wearPenaltyBase = isQuali ? 0 : isSprint ? 0.35 : 0.80;
  const fuelVal = isLong ? 0.55 : (isSprint || isQuali) ? 0.0 : 0.25;
  // Straight-line speed value for overtaking in traffic (high wing gets trapped behind house cars on straights!)
  const straightVal = isQuali ? 0 : ((classGrid || 1) >= 3 && !isLong ? 0.036 : (!isLong ? 0.020 : 0.015));

  let dipV0 = null;
  if (tm.dipCorners.length) {
    const ref = simLap(tm, cls, { wing: 65, gearing: 80, stiffness: 65, rideHeight: 60, radiator: 45, brakeDucts: 40 }, df, { fuel, wet, air, dragMul, dfMul, pwrMul, gripMul, trace: true });
    dipV0 = tm.dipCorners.map(dc => ref.vArr[dc.end] || dc.speed / 3.6);
  }
  const worstRhCheck = calcSafeRH(tm, cls, 100, 5, fuel, dipV0, 0.0028);
  const hasDipRisk = tm.dipCorners.length > 0 && worstRhCheck.rawRh > 1;

  const evalCand = (wing, stiffness) => {
    const rhObj = hasDipRisk ? calcSafeRH(tm, cls, wing, stiffness, fuel, dipV0, 0.0008) : { rh: 1, rawRh: 1, infeasible: false };
    // Single simLap per candidate with high gearing so maxV is drag-limited, then apply gearing low-speed adjustment analytically
    const res = simLap(tm, cls, { wing, gearing: 85, stiffness, rideHeight: rhObj.rh, radiator: 45, brakeDucts: 40 }, df, { fuel, wet, air, dragMul, dfMul, pwrMul, gripMul, trace: hasDipRisk });
    const g = estGearing(cls, res.maxV, head);
    // Approximate low-gear gain from dropping gearing from 85 to g (~0.0045 s/pt)
    const gearGain = (85 - g) * 0.0045 * (tm.length / 6925);
    let rhFinal = rhObj;
    let dipV = dipV0;
    if (hasDipRisk) {
      dipV = tm.dipCorners.map(dc => res.vArr[dc.end] || dc.speed / 3.6);
      rhFinal = calcSafeRH(tm, cls, wing, stiffness, fuel, dipV, 0.0008);
    }
    const rhDeltaPen = (rhFinal.rh - rhObj.rh) * 0.015;
    let score = res.time - gearGain + rhDeltaPen + fuelVal * res.fuelUsed + wearPenaltyBase * (0.14 * stiffness / 100) - straightVal * res.maxV;
    if (rhFinal.infeasible) score += 30 + (rhFinal.rawRh - 92) * 2;
    if (expectedWet > 0.05 && wet <= 0.16) {
      score += expectedWet * (stiffness / 100) * 1.4;
    }
    return { wing, gearing: g, stiffness, rideHeight: rhFinal.rh, rawRh: rhFinal.rawRh, score, time: res.time - gearGain, fuelUsed: res.fuelUsed, maxV: res.maxV, dipV };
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

// Fast local-window corner perturbation (~10x faster than full-lap simLap!)
function simLocalWindow(tm, cls, setup, df, opts, baseV, baseDt, startJ, lenJ) {
  const k = CLS_K[cls];
  const { n, ds, curve, camber, slope, kz, seg, engSeg, corners } = tm;
  const w = setup.wing / 100;
  const st = setup.stiffness / 100;
  const rh = setup.rideHeight / 100;
  const rad = (setup.radiator ?? 45) / 100;
  const du = (setup.brakeDucts ?? 40) / 100;
  const cda = k.cda * (0.95 + 0.30 * w + 0.36 * Math.pow(w, 2.4) + 0.055 * Math.pow(rad, 1.4) + 0.03 * Math.pow(du, 1.4) + 0.035 * rh) * df.aero;
  const cla = k.cla * (2.05 + 1.95 * Math.pow(w, 0.8)) * (1.02 + 0.13 * (0.6 - rh)) * (0.97 + 0.05 * st);
  const vmax = (246 + k.vmax + 0.46 * setup.gearing) / 3.6;
  const lowGear = 1 - 0.10 * (setup.gearing / 100);
  const mech = 1 - 0.022 * Math.pow(st, 1.5);
  const fuel = opts.fuel ?? 60;
  const m = k.mass + fuel * 0.745;
  const dn = (0.5 * RHO * cla) / m;
  const wet = opts.wet ?? 0;
  const tyreGrip = wet > 0.18 ? 0.90 * (1 + 0.02 * Math.min(1, wet * 3) - 0.16 * wet) : 0.985;
  const mu = k.mu * mech * tyreGrip * 0.99 * (1 - 0.035 * wet * st);
  const air = opts.air ?? 20;
  const pwrBase = k.power * (1 - 0.0011 * Math.max(0, air - 15)) * df.engine;

  const defCor = 75, defBrk = 75, defEx = 75, defEng = 88, defLim = 1;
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
    // Also compute baseline fuel over window only when needed (pLiftV > 0)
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
  const base = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 88, limits: 1, trace: true });
  const baseV = Float64Array.from(base.vArr);
  const baseDt = Float64Array.from(base.dtArr);
  const thrTime = Array.from(base.thrTime);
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
    if (corner.speed < 190) {
      const rEx = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pExV: 90 }, baseV, baseDt, startJ, lenJ);
      dtEx[c] = Math.max(0, -rEx.dTime);
    }
    if (dtCor[c] > 0.004) {
      const rLim = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pLimV: 51 }, baseV, baseDt, startJ, lenJ);
      dtLim[c] = Math.max(0, -rLim.dTime * 2.0);
    }
    if (thrTime[c] > 1.2) {
      const rEng = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pEngV: 98 }, baseV, baseDt, startJ, lenJ);
      dtEng[c] = Math.max(0, -rEng.dTime);
    }
    if (corner.entry > 155 && corner.entry - corner.speed > 35) {
      const rLift = simLocalWindow(tm, cls, setup, df, { ...opts, pCorner: c, pLiftV: 120 }, baseV, baseDt, startJ, lenJ);
      liftDt[c] = Math.max(0.01, rLift.dTime);
      liftDf[c] = Math.max(0, rLift.dFuel);
    }
  }

  // Exact grip sensitivity & fuel weight sensitivity
  const rLowGrip = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 88, limits: 1, gripMul: (opts.gripMul ?? 1) * 0.95 });
  const gripSens = Math.max(15, (rLowGrip.time - base.time) / 0.05); // seconds lost per 100% grip loss (i.e. dLap / d(frac grip))
  const rHeavy = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 88, limits: 1, fuel: 100 });
  const rLight = simLap(tm, cls, setup, df, { ...opts, corner: 75, brake: 75, exit: 75, engine: 88, limits: 1, fuel: 20 });
  const fuelWeightSec = Math.max(0.005, (rHeavy.time - rLight.time) / 80);

  // Exact pit lane transit loss
  const pitStartJ = Math.floor(tm.pit.entry / tm.ds) % tm.n;
  const pitEndJ = Math.floor(tm.pit.exit / tm.ds) % tm.n;
  let trackPitTime = 0;
  for (let j = pitStartJ; j !== pitEndJ; j = (j + 1) % tm.n) trackPitTime += base.dtArr[j];
  const pitLossSec = Math.max(12, tm.pitDist / (60 / 3.6) - trackPitTime);

  // Build Lagrange weights per corner
  const corG = new Array(nc).fill(0); // gain per 25 pts of corner
  const brkG = new Array(nc).fill(0);
  const brkRisk = new Array(nc).fill(0);
  const exG = new Array(nc).fill(0);
  const exRisk = new Array(nc).fill(0);
  const limBase = new Array(nc).fill(1);
  const engShift = new Array(nc).fill(0);
  const passing = new Array(nc).fill(0);
  const cornerSpeed = new Array(nc).fill(120);

  const engEff = new Array(nc).fill(0);
  let engEffSum = 0, engThrSum = 0;
  for (let c = 0; c < nc; c++) {
    const corner = tm.corners[c];
    passing[c] = corner.passing;
    cornerSpeed[c] = corner.speed;
    corG[c] = dtCor[c] >= 0.006 ? dtCor[c] * 2.5 : 0;
    brkG[c] = dtBrk[c] >= 0.004 ? dtBrk[c] * (25 / 15) : 0;
    brkRisk[c] = clamp((corner.entry - corner.speed) / 120, 0, 1);
    exG[c] = dtEx[c] >= 0.004 ? dtEx[c] * (25 / 15) : 0;
    exRisk[c] = 1 - clamp(corner.speed / 230, 0, 1);
    if (dtLim[c] >= 0.007) {
      // Exact analytical L_opt = 100 * sqrt(gain / 0.75)
      limBase[c] = clamp(Math.round(100 * Math.sqrt(Math.max(0, dtLim[c] - 0.002) / 0.75)), 1, 52);
    }
    engEff[c] = thrTime[c] > 0.5 ? dtEng[c] / thrTime[c] : 0;
    engEffSum += dtEng[c];
    engThrSum += thrTime[c];
  }
  const avgEngEff = engThrSum > 0 ? engEffSum / engThrSum : 0.01;
  for (let c = 0; c < nc; c++) {
    const rel = avgEngEff > 1e-5 ? engEff[c] / avgEngEff : 1;
    engShift[c] = clamp(Math.round((rel - 1) * 6), -8, 6);
  }

  // Lift-and-coast efficiency ranking
  const liftTable = [];
  for (let c = 0; c < nc; c++) {
    if (liftDf[c] > 0.012) {
      liftTable.push({ c, sPerL: +(liftDt[c] / liftDf[c]).toFixed(2), df120: +liftDf[c].toFixed(4) });
    }
  }
  liftTable.sort((a, b) => a.sPerL - b.sPerL);

  // Qualifying top track-limit corners (top 35% of corners by dtLim)
  const qualiLim = dtLim
    .map((g, c) => ({ c, g }))
    .filter(x => x.g >= 0.025)
    .sort((a, b) => b.g - a.g)
    .slice(0, Math.max(3, Math.ceil(nc * 0.35)))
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
    limBase,
    qualiLim,
    engShift,
    passing,
    cornerSpeed,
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

function wrongTyrePenaltyPerLap(onWet, w, lapSec) {
  const scale = lapSec / 130;
  if (onWet) {
    if (w >= 0.16) return 0;
    return (0.16 - w) * 90 * scale;
  }
  if (w <= 0.16) return 0;
  return (w - 0.16) * 58 * scale;
}

function peakForecastAir(b) {
  let hi = b.air;
  if (b.forecast) {
    const maxMin = b.race.minutes || 120;
    for (const f of b.forecast) {
      if (f.minutes <= maxMin + 30 && f.air > hi) hi = f.air;
    }
  }
  if (Math.max(...b.wet) > 0.15) hi = Math.max(hi, b.air + 2.5);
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
  const dT = Math.max(20, obsTeng - obsAir);
  const wantDT = Math.max(20, targetTeng - targetAir);
  const needCool = obsCool * (dT / wantDT) * trafficMargin;
  return clamp(Math.round(((needCool - 0.55) / 0.75) * 100), 1, 100);
}

function calcBrakeDucts(obsTbrk, obsAir, obsDucts, targetTbrk) {
  const obsD = 0.42 + 0.8 * (obsDucts / 100);
  const dT = Math.max(80, obsTbrk - obsAir);
  const wantDT = Math.max(80, targetTbrk - obsAir);
  const needD = obsD * (dT / wantDT);
  return clamp(Math.round(((needD - 0.42) / 0.8) * 100), 1, 100);
}

function runProbe(b, tbl, opts) {
  let maxV = 0, maxTeng = 0, maxTbrk = 0, balSum = 0, balN = 0, padEnd = 100;
  let TfSum = 0, TrSum = 0, tN = 0;
  const eng = opts.engine ?? 100;
  const corPush = opts.corPush ?? 5;
  const brkPush = opts.brkPush ?? 7;
  const exPush = opts.exPush ?? 4;
  const lim = opts.limits ?? 1;
  const nLaps = opts.laps ?? 3;
  const res = b.practice({
    setup: opts.setup,
    tyre: opts.tyre,
    fuel: opts.fuel,
    laps: nLaps,
    driver: opts.driver,
    lead: opts.lead,
    controls(s) {
      if (s.speed > maxV) maxV = s.speed;
      if (s.engineTemp > maxTeng) maxTeng = s.engineTemp;
      const bt = Math.max(s.brakeTemp[0], s.brakeTemp[1]);
      if (bt > maxTbrk) maxTbrk = bt;
      padEnd = s.pads;
      // Sample balance and tyre temps on steady-state laps (lap >= 2 for 3-lap, lap >= 3 for 4-lap)
      const steadyFrom = nLaps >= 4 ? 3 : 2;
      if (s.lap >= steadyFrom) {
        balSum += s.balance;
        balN++;
        TfSum += Math.max(s.tyres.temp[0], s.tyres.temp[1]) * 0.65 + Math.min(s.tyres.temp[0], s.tyres.temp[1]) * 0.35;
        TrSum += Math.max(s.tyres.temp[2], s.tyres.temp[3]) * 0.65 + Math.min(s.tyres.temp[2], s.tyres.temp[3]) * 0.35;
        tN++;
      }
      const c = s.corner;
      const hasC = tbl && tbl.corG[c] > 0.02;
      const hasB = tbl && tbl.brkG[c] > 0.015;
      const hasE = tbl && tbl.exG[c] > 0.015;
      return {
        lift: 0,
        corner: hasC ? clamp(75 + corPush, 75, 84) : 75,
        brake: hasB ? clamp(75 + brkPush, 75, 86) : 75,
        exit: hasE ? clamp(75 + exPush, 75, 82) : 75,
        engine: eng,
        limits: hasC ? lim : 1,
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

  // Exponential equilibration correction for engineTemp (critical on short tracks where 3-4 laps < 2*tau!)
  const totalSec = res.laps.reduce((a, x) => a + x, 0);
  const avgV = (b.track.length * res.laps.length) / Math.max(30, totalSec);
  const dfCool = opts.coolDev || 1;
  const obsCool = (0.55 + 0.75 * ((opts.setup.radiator ?? 45) / 100)) * dfCool;
  const tau = 1 / Math.max(0.001, 0.0062 * obsCool * (0.35 + avgV / 75.0) * (opts.lead ? 0.80 : 1.0));
  const eqFrac = clamp(1 - Math.exp(-totalSec / tau), 0.35, 0.99);
  const endTeng = res.engineTemp;
  const eqEndTeng = 86 + (endTeng - 86) / eqFrac;
  const eqMaxTeng = Math.max(maxTeng, eqEndTeng + Math.max(0, maxTeng - endTeng));

  // Warm-lap wear rate + steady-state thermal runaway extrapolation!
  let warmAvgWear;
  if (h.length >= 2) {
    const w0 = Math.max(...h[0].tyreWear);
    const wN = Math.max(...h[h.length - 1].tyreWear);
    warmAvgWear = Math.max(0.15, (wN - w0) / (h.length - 1));
  } else {
    warmAvgWear = Math.max(...res.tyreWear) / Math.max(1, res.laps.length);
  }
  const T = res.tyreTemp;
  const Tmax = Math.max(...T);
  const bestT = TYRE_BEST[opts.tyre] || 91;
  let lastLapWear = warmAvgWear;
  let Teq = Tmax;
  if (h.length >= 3) {
    const wPrev = Math.max(...h[h.length - 2].tyreWear);
    const wLast = Math.max(...h[h.length - 1].tyreWear);
    lastLapWear = Math.max(0.15, wLast - wPrev);
    const tPrev = Math.max(...h[h.length - 2].tyreTemp);
    const tLast = Math.max(...h[h.length - 1].tyreTemp);
    const dT = Math.max(0, tLast - tPrev);
    Teq = tLast + clamp(dT * 1.8, 0, 16);
  }
  const hotNow = 1 + Math.pow(Math.max(0, Tmax - bestT - 6) / 14, 1.6);
  const hotEq = 1 + Math.pow(Math.max(0, Teq - bestT - 6) / 14, 1.6);
  const wearPerLap = Math.max(warmAvgWear, lastLapWear * (hotEq / hotNow));
  // Extra steady-state thermal grip loss if tyre is still climbing past bestT
  const gripNow = Math.pow(Math.max(0, Tmax - bestT) / 68, 2);
  const gripEq = Math.pow(Math.max(0, Teq - bestT) / 68, 2);
  const thermalLapPen = Math.max(0, gripEq - gripNow) * (tbl ? tbl.gripSens : 65);
  const TfEnd = Math.max(T[0], T[1]) * 0.65 + Math.min(T[0], T[1]) * 0.35;
  const TrEnd = Math.max(T[2], T[3]) * 0.65 + Math.min(T[2], T[3]) * 0.35;
  const floorHit = h.some(x => x.floorHit) || res.floor > 0;
  return {
    res,
    avgWarm,
    steadyLap: steadyLap + thermalLapPen,
    lap2,
    best: res.best,
    fuelPerLap: res.fuelPerLap,
    wearPerLap,
    maxV,
    maxTeng: eqMaxTeng,
    rawMaxTeng: maxTeng,
    maxTbrk,
    avgBal: balN ? balSum / balN : 0,
    Tf: tN ? TfSum / tN : TfEnd,
    Tr: tN ? TrSum / tN : TrEnd,
    Tmax: Teq,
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
  // Exclude runs where tyre temperature jumped > 8 C between lap 2 and lap N (thermal drop, not wear drop)
  if (Math.max(...hN.tyreTemp) - Math.max(...h1.tyreTemp) > 8) return 1.55;
  const fuelGain = fuelPerLap * dLaps * (tbl ? tbl.fuelWeightSec : 0.017);
  const wearLoss = (hN.time - h1.time) + fuelGain;
  const gs = tbl ? tbl.gripSens : 65;
  return clamp(wearLoss / (0.65 * 0.055 * gs * dW), 0.8, 2.5);
}

function scoreTyreStint(st, tName, stintLaps, dark, drop, gripSens) {
  const wearEnd = st.wearPerLap * stintLaps;
  let cliffPen = 0;
  if (wearEnd > 74) cliffPen = (wearEnd - 74) * 1.9 + 8;
  if (wearEnd > 82) cliffPen += (wearEnd - 82) * 5.0;
  const avgWear = (Math.min(100, wearEnd) * 0.5) / 100;
  const wearTimeLoss = stintLaps * avgWear * 0.055 * drop * gripSens;
  // Night makes hotter-window tyres cooler -> favors softer compounds; hot tracks reverse that!
  const best = TYRE_BEST[tName] || 91;
  const nightAdj = dark ? (st.Tmax < best + 5 ? (tName === 'soft' ? -1.1 : tName === 'medium' ? 0 : 1.3) : 0) * stintLaps * (gripSens / 65) : 0;
  const lapBase = stintLaps <= 4 ? (st.lap2 ?? st.steadyLap) : st.steadyLap;
  return lapBase * stintLaps + wearTimeLoss + cliffPen + nightAdj;
}

function chooseDryTyre(mem, stintLaps, dark, candidates) {
  const stats = mem.tyres || {};
  const drop = mem.dropEst || 1.55;
  const gripSens = mem.tbl ? mem.tbl.gripSens : 65;
  const list = candidates || ['soft', 'medium', 'hard'];
  let best = 'medium', bestScore = 1e9;
  for (const t of list) {
    const st = stats[t];
    if (!st) continue;
    const total = scoreTyreStint(st, t, stintLaps, dark, drop, gripSens);
    if (total < bestScore) {
      bestScore = total;
      best = t;
    }
  }
  return { tyre: best, score: bestScore };
}

function getThermalPolicy(b, isQuali, isWet) {
  const isHyper = b.class === 'hypercar';
  const mins = b.race.minutes || 60;
  const is24 = mins >= 1200;
  if (isQuali) return { target: 103.5, margin: 1.03 };
  const grid = b.race.grid || 1;
  const classGrid = isHyper ? grid : Math.max(1, grid - 6);
  // Shorter tracks pack the same 16 cars closer -> higher traffic slipstream heat
  const densityBoost = clamp((6925 / Math.max(3500, b.track.length) - 1) * 0.10, -0.03, 0.08);
  if (isHyper) {
    let margin = (classGrid <= 2 ? 1.18 : mins <= 65 ? 1.28 : 1.22) + densityBoost;
    if (isWet) margin += 0.06;
    return { target: is24 ? 100.2 : 100.8, margin };
  }
  let margin = (classGrid <= 2 ? 1.22 : 1.32) + densityBoost;
  if (isWet) margin += 0.08;
  return { target: is24 ? 99.8 : 100.5, margin };
}

function calcLiftCost(liftTable, totalDeficit, lapsAvail) {
  if (totalDeficit <= 0) return { feasible: true, costSec: 0 };
  const savePerLap = totalDeficit / Math.max(1, lapsAvail);
  let rem = savePerLap;
  let costPerLap = 0;
  for (const item of liftTable) {
    const maxCornerSave = item.df120 * 1.45; // up to ~200 m lift
    const take = Math.min(rem, maxCornerSave);
    costPerLap += take * item.sPerL * (take > item.df120 ? 1.12 : 1.0);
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

  const reserve = isQuali ? 17 : 0;
  let left = mem.practiceLeft ?? 30;
  const canUse = n => left - reserve >= n;

  // Build exact physics model of THIS track (0 practice laps, ~10 ms!)
  const tm = buildTrackModel(b.track);
  const grid = b.race.grid || 1;
  const classGrid = isHyper ? grid : Math.max(1, grid - 6);
  const expectedWet = isWet ? avgWet : forecastRainChance(b, Math.min(mins, 180)) * 0.4;
  const typLap = b.classes[cls]?.typicalLap || 130;
  const estLapsInit = b.race.laps || (mins * 60) / typLap;
  const rhFuelInit = isQuali ? clamp(Math.ceil((720 / typLap + 1.8) * 4.3 * tm.length / 6925), 18, 80) : isSprint ? clamp(Math.ceil((estLapsInit + 2.0) * 4.3 * tm.length / 6925), 25, 95) : 110;

  const opt0 = optimizeSetupJS(tm, cls, df, {
    fuel: rhFuelInit,
    wet: isWet ? avgWet : 0,
    expectedWet,
    isLong,
    isQuali,
    isSprint,
    air: b.air,
    classGrid,
  });

  const thermal = getThermalPolicy(b, isQuali, isWet);
  const targetTbrk = is24 ? 548 : 622;
  const useEng = is24 ? 88 : 100;
  const probeFuel = isQuali ? clamp(rhFuelInit, 20, 65) : isSprint ? clamp(Math.round(rhFuelInit * 0.85), 25, 70) : 75;
  const peakAir = peakForecastAir(b);

  const setup = {
    wing: (fromQuali && mem.qWet === isWet && mem.wing) ? mem.wing : opt0.wing,
    gearing: (fromQuali && mem.maxV) ? estGearing(cls, mem.maxV, isQuali ? 4 : 11) : opt0.gearing,
    brakeBias: optBias(probeFuel, opt0.wing, 0),
    balance: clamp(50 - (opt0.wing - 50) * 0.35 + (mem.balOffset || 0), 1, 100),
    stiffness: (fromQuali && mem.qWet === isWet && mem.stiffness) ? mem.stiffness : opt0.stiffness,
    rideHeight: opt0.hasDipRisk ? clamp(opt0.rideHeight + 10, 1, 100) : 1,
    pressureFront: isWet ? 74 : 50,
    pressureRear: isWet ? 76 : 52,
    radiator: (fromQuali && mem.qObsTeng) ? calcRadiator(mem.qObsTeng, mem.qAir, mem.qObsRad, peakAir, thermal.target, thermal.margin) : (isHyper ? 42 : 52),
    brakeDucts: (fromQuali && mem.qObsTbrk) ? calcBrakeDucts(mem.qObsTbrk, mem.qAir, mem.qObsDucts, targetTbrk) : (is24 ? 52 : 42),
  };

  // Lightweight probe table (no full computeCornerTables yet — only run full tables ONCE after setup is finalized!)
  const probeTbl = {
    corG: tm.corners.map(c => (c.speed < 225 ? 0.05 : 0)),
    brkG: tm.corners.map(c => (c.entry - c.speed > 40 ? 0.05 : 0)),
    exG: tm.corners.map(c => (c.speed < 140 ? 0.05 : 0)),
    gripSens: 65 * (typLap / 130),
    fuelWeightSec: 0.017 * (typLap / 130),
    baseLap: opt0.time,
    baseFuel: opt0.fuelUsed,
  };
  let tbl = probeTbl;
  if (!mem.tyres) mem.tyres = {};
  if (!mem.tyreTemps) mem.tyreTemps = {};
  if (!mem.tyreBal) mem.tyreBal = {};

  // STEP 1: Calibration probe (3 laps quali / 4 laps race on medium or wet)
  const maxStraight = Math.max(...tm.corners.map(c => c.straightBefore || 0), 300);
  const gearHead = isQuali ? 3 : (maxStraight > 1000 ? 10 : 8);
  const skipStep1 = fromQuali && (isWet === mem.qWet) && Math.abs(b.air - mem.qAir) < 5;
  const calLaps = isQuali ? 3 : 4;
  if (!skipStep1 && canUse(calLaps)) {
    const calTyre = isWet ? 'wet' : 'medium';
    const calSetup = { ...setup, gearing: clamp(setup.gearing + 18, 1, 100) };
    const p1 = runProbe(b, tbl, { setup: calSetup, tyre: calTyre, fuel: probeFuel, laps: calLaps, engine: useEng, coolDev: df.cooling });
    if (p1) {
      left = p1.lapsLeft;
      mem.maxV = p1.maxV;
      mem.fuelPerLap = p1.fuelPerLap;
      mem.padPerLap = p1.padPerLap;
      // Compare p1.maxV against JS simLap at the EXACT SAME calSetup and engine!
      const jsCal = simLap(tm, cls, calSetup, df, { fuel: probeFuel, wet: isWet ? avgWet : 0, air: b.air, engine: useEng });
      const vRatio = clamp(p1.maxV / Math.max(180, jsCal.maxV), 0.95, 1.05);
      const estDragMul = clamp(Math.pow(1 / vRatio, 2.5), 0.94, 1.06);
      if (!isQuali && Math.abs(estDragMul - 1) > 0.015) {
        const opt1 = optimizeSetupJS(tm, cls, df, {
          fuel: rhFuelInit,
          wet: isWet ? avgWet : 0,
          expectedWet,
          isLong,
          isQuali,
          isSprint,
          air: b.air,
          dragMul: estDragMul,
          classGrid,
          centerW: setup.wing,
          centerSt: setup.stiffness,
        });
        setup.wing = opt1.wing;
        setup.stiffness = opt1.stiffness;
        setup.rideHeight = opt1.hasDipRisk ? clamp(opt1.rideHeight + 10, 1, 100) : 1;
      }
      setup.gearing = estGearing(cls, p1.maxV, gearHead);
      // Drive balNow -> 0 cleanly (accounting for wing change & thermal coupling)
      const baseBal = 50 - (setup.wing - 50) * 0.35;
      mem.balOffset = clamp((calSetup.balance - (50 - (calSetup.wing - 50) * 0.35)) + p1.avgBal / 0.30, -45, 40);
      setup.balance = clamp(Math.round(baseBal + mem.balOffset), 1, 100);
      mem.tyreBal[calTyre] = setup.balance;
      if (isQuali) {
        mem.qObsTeng = p1.maxTeng;
        mem.qObsRad = setup.radiator;
        mem.qObsTbrk = p1.maxTbrk;
        mem.qObsDucts = setup.brakeDucts;
      }
      setup.radiator = calcRadiator(p1.maxTeng, b.air, calSetup.radiator, peakAir, thermal.target, thermal.margin);
      mem.cleanRadFloor = calcRadiator(p1.maxTeng, b.air, calSetup.radiator, peakAir, thermal.target, 1.12);
      setup.brakeDucts = calcBrakeDucts(p1.maxTbrk, b.air, calSetup.brakeDucts, targetTbrk);
      mem.tempRef = { tyre: calTyre, air: b.air, trackTemp: b.trackTemp, Tf: p1.Tf, Tr: p1.Tr };
      mem.tyreTemps[calTyre] = { air: b.air, trackTemp: b.trackTemp, Tf: p1.Tf, Tr: p1.Tr };
      const p1Press = choosePressures(calTyre, b.air, b.trackTemp, darkStart, mem);
      setup.pressureFront = p1Press.pf;
      setup.pressureRear = p1Press.pr;
      if (isWet) {
        mem.tyres.wet = { steadyLap: p1.steadyLap, lap2: p1.lap2, wearPerLap: p1.wearPerLap, Tf: p1.Tf, Tr: p1.Tr, Tmax: p1.Tmax, bal: p1.avgBal };
      }
    }
  }

  // STEP 2: RideHeight binary search — ONLY on tracks with dip risk (0 laps on Fuji/COTA/flat tracks!)
  const realRhFuel = isQuali
    ? clamp(Math.ceil((720 / (tbl.baseLap || typLap) + 1.8) * (mem.fuelPerLap || tbl.baseFuel)), 18, 90)
    : isSprint
      ? clamp(Math.ceil((estLapsInit + 1.5) * (mem.fuelPerLap || tbl.baseFuel)), 25, 95)
      : 110;

  if (opt0.hasDipRisk) {
    const nRh = calcSafeRH(tm, cls, setup.wing, setup.stiffness, realRhFuel, opt0.dipV, 0).rh;
    if (!isWet && canUse(4)) {
      let lo = clamp(nRh - 10, 1, 90);
      let hi = clamp(nRh + 12, lo + 6, 100);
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
          limits: 30,
        });
        if (!tRh) break;
        left = tRh.lapsLeft;
        if (tRh.floorHit) lo = mid + 1;
        else hi = mid;
      }
      setup.rideHeight = clamp(hi + (isQuali ? 1 : 3), 1, 100);
      mem.safeRh = setup.rideHeight;
    } else {
      setup.rideHeight = clamp(nRh + (isSprint ? 6 : 12), 1, 100);
    }
  } else {
    setup.rideHeight = 1;
    mem.safeRh = 1;
  }

  // STEP 3: Apples-to-apples dry compound comparison on calibrated setup!
  if (!isWet) {
    const testOrder = isQuali ? ['soft', 'medium'] : ['medium', 'hard', 'soft'];
    for (const compound of testOrder) {
      // In quali, skip hard; in weekend race prepare, always test hard + refresh medium/soft if needed
      const lapsNeed = isQuali ? 3 : 4;
      if (!canUse(lapsNeed)) continue;
      // Estimate compound-specific pressures & balance
      const pComp = choosePressures(compound, b.air, b.trackTemp, darkStart, mem);
      const compBal = mem.tyreBal[compound] ?? setup.balance;
      const pR = runProbe(b, tbl, {
        setup: { ...setup, balance: compBal, pressureFront: pComp.pf, pressureRear: pComp.pr },
        tyre: compound,
        fuel: probeFuel,
        laps: lapsNeed,
        engine: useEng,
        coolDev: df.cooling,
      });
      if (pR) {
        left = pR.lapsLeft;
        const balAdj = clamp(Math.round(compBal + pR.avgBal / 0.30), 1, 100);
        mem.tyreBal[compound] = balAdj;
        mem.tyreTemps[compound] = { air: b.air, trackTemp: b.trackTemp, Tf: pR.Tf, Tr: pR.Tr };
        // Give a small balance-correction credit if balance was significantly off during probe
        const balPenaltyEst = Math.min(0.9, Math.abs(pR.avgBal) * 0.04);
        mem.tyres[compound] = {
          steadyLap: pR.steadyLap - balPenaltyEst * 0.5,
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
        setup.gearing = estGearing(cls, pR.maxV, gearHead);
        setup.radiator = calcRadiator(pR.maxTeng, b.air, setup.radiator, peakAir, thermal.target, thermal.margin);
        setup.brakeDucts = calcBrakeDucts(pR.maxTbrk, b.air, setup.brakeDucts, targetTbrk);
        if (pR.floorHit) setup.rideHeight = clamp(setup.rideHeight + 4, 1, 100);
      }
    }
  }

  // STEP 4: Smart directional wing check on calibrated setup (if enough laps left & not quali)
  if (!isQuali && canUse(7)) {
    const jsNow = simLap(tm, cls, { ...setup, gearing: 100 }, df, { fuel: probeFuel, wet: isWet ? avgWet : 0, air: b.air, engine: useEng });
    const highDrag = (mem.maxV || jsNow.maxV) < jsNow.maxV - 1.5;
    const altWing = clamp(setup.wing + (highDrag ? -14 : (setup.wing > 75 ? -14 : 14)), 8, 98);
    if (Math.abs(altWing - setup.wing) >= 8) {
      const cmpTyre = isWet ? 'wet' : chooseDryTyre(mem, isSprint ? estLapsInit : 20, darkStart).tyre;
      const baseBal = mem.tyreBal[cmpTyre] ?? setup.balance;
      const altBal = clamp(Math.round(baseBal - (altWing - setup.wing) * 0.35), 1, 100);
      const pc = choosePressures(cmpTyre, b.air, b.trackTemp, darkStart, mem);
      const altRh = opt0.hasDipRisk ? clamp(setup.rideHeight + Math.round((altWing - setup.wing) * 0.32), 1, 100) : 1;
      const altGear = clamp(setup.gearing + (altWing < setup.wing ? 6 : -4), 1, 100);
      const pAlt = runProbe(b, tbl, {
        setup: { ...setup, wing: altWing, balance: altBal, rideHeight: altRh, gearing: altGear, pressureFront: pc.pf, pressureRear: pc.pr },
        tyre: cmpTyre,
        fuel: probeFuel,
        laps: 3,
        engine: useEng,
      });
      if (pAlt && !pAlt.floorHit) {
        left = pAlt.lapsLeft;
        const baseRef = mem.tyres[cmpTyre]?.steadyLap ?? 999;
        const fuelBonus = isLong ? (mem.fuelPerLap - pAlt.fuelPerLap) * 0.65 : 0;
        if (pAlt.steadyLap - fuelBonus < baseRef - 0.16) {
          setup.wing = altWing;
          setup.balance = altBal;
          setup.rideHeight = altRh;
          setup.gearing = estGearing(cls, pAlt.maxV, gearHead);
          mem.wing = altWing;
          mem.tyreBal[cmpTyre] = clamp(Math.round(altBal + pAlt.avgBal / 0.30), 1, 100);
          mem.fuelPerLap = pAlt.fuelPerLap;
          if (mem.tyres[cmpTyre]) mem.tyres[cmpTyre].steadyLap = pAlt.steadyLap;
        }
      }
    }
  }

  // Recompute final exact track corner tables for the finalized wing/gearing/stiffness/rh!
  tbl = computeCornerTables(tm, cls, setup, df, { fuel: probeFuel, wet: isWet ? avgWet : 0, air: b.air });
  mem.tbl = tbl;

  // Choose optimal tyre and starting fuel plan for THIS session
  const fpl = mem.fuelPerLap || tbl.baseFuel;
  const bestDryLap = Math.min(
    mem.tyres.soft?.steadyLap ?? 999,
    mem.tyres.medium?.steadyLap ?? 999,
    mem.tyres.hard?.steadyLap ?? 999,
    typLap
  );
  const lapEst = isWet ? (mem.tyres.wet?.steadyLap || typLap * 1.12) : bestDryLap;
  const estLaps = b.race.laps ? b.race.laps : (mins * 60) / lapEst;
  const tankLaps = 108 / fpl;
  const flagMargin = isHyper ? 1.30 : 1.50;
  const pWork = df.pits;

  let finalTyre;
  let planFuel = 110;
  mem.zeroStopHour = false;

  if (isQuali) {
    finalTyre = isWet ? 'wet' : chooseDryTyre(mem, 3, darkStart, ['soft', 'medium']).tyre;
    planFuel = clamp(Math.ceil((720 / lapEst + 1.8) * fpl), 12, 110);
  } else if (isSprint) {
    finalTyre = isWet ? 'wet' : chooseDryTyre(mem, estLaps, darkStart, ['soft', 'medium', 'hard']).tyre;
    // Generous fuel margin in sprint so we NEVER make an unplanned splash-and-dash stop!
    const sprintLaps = Math.ceil((mins * 60) / Math.min(lapEst, bestDryLap * 0.985)) + 1.8;
    planFuel = clamp(Math.ceil(sprintLaps * fpl), 15, 110);
  } else if (mins <= 65) {
    // Compare 0-stop vs 1-stop mathematically!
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
      const zeroFeasible = liftEval.feasible && st0 && (st0.wearPerLap * estLaps <= 83) && rainProb < 0.65;
      const startFuel0 = clamp(Math.ceil((estLaps + flagMargin + 0.5) * fpl), 30, 110);
      const score0 = zeroFeasible ? c0.score + liftEval.costSec + 0.5 * startFuel0 * tbl.fuelWeightSec * estLaps : 1e9;

      const s1 = estLaps * 0.52, s2 = estLaps * 0.48;
      const c1a = chooseDryTyre(mem, s1, darkStart, ['soft', 'medium', 'hard']);
      const c1b = chooseDryTyre(mem, s2, darkStart, ['soft', 'medium', 'hard']);
      const startFuel1 = clamp(Math.ceil((s1 + 1.5) * fpl), 35, 110);
      const fuelAdd1 = Math.max(0, needFull - startFuel1);
      // Include +12 s track-position / traffic cost of pitting into the pack in a 1-hour race
      const pitCost1 = tbl.pitLossSec + 3 * pWork + fuelAdd1 / 2.7 + 13 * pWork + 3.5 + 12;
      const score1 = c1a.score + c1b.score + pitCost1 + 0.5 * startFuel1 * tbl.fuelWeightSec * s1 + 0.5 * fuelAdd1 * tbl.fuelWeightSec * s2;

      if (score0 < score1 - (rainProb > 0.35 ? 6 : 1)) {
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

  // Apply compound-specific balance & pressures
  if (mem.tyreBal[finalTyre] != null) setup.balance = mem.tyreBal[finalTyre];
  const pUse = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
  setup.pressureFront = pUse.pf;
  setup.pressureRear = pUse.pr;

  // STEP 5: Final verification run on exact race setup & tyre (with traffic lead to measure realDay TRAFFIC_HEAT!)
  if (!isQuali && canUse(3)) {
    const verLaps = Math.min(4, left - reserve);
    const denseTrack = tm.length < 5200;
    // Always test traffic cooling on sprint/hour/dense tracks or mid/back grid (a single lap-1 slip or lapping puts even P1 in traffic!)
    const testTraffic = !isWet && (mins <= 65 || denseTrack || classGrid >= 2);
    const cleanAirRad = setup.radiator;
    const pVer = runProbe(b, tbl, {
      setup,
      tyre: finalTyre,
      fuel: planFuel,
      laps: verLaps,
      engine: useEng,
      corPush: 6,
      brkPush: 10,
      exPush: 6,
      limits: 30,
      coolDev: df.cooling,
      lead: testTraffic ? { controls: { corner: 80, brake: 82, exit: 80, engine: useEng, limits: 10 } } : undefined,
    });
    if (pVer) {
      left = pVer.lapsLeft;
      if (pVer.floorHit) setup.rideHeight = clamp(setup.rideHeight + 5, 1, 100);
      // NEVER overwrite clean-air fuelPerLap with slipstream-reduced traffic probe!
      if (!testTraffic) {
        mem.fuelPerLap = pVer.fuelPerLap;
        setup.balance = clamp(Math.round(setup.balance + pVer.avgBal / 0.30), 1, 100);
        mem.tyreBal[finalTyre] = setup.balance;
        setup.gearing = estGearing(cls, pVer.maxV, gearHead);
      }
      if (testTraffic) {
        const tTarg = is24 ? 100.8 : (classGrid <= 2 ? 102.0 : 101.2);
        const trafficRad = calcRadiator(pVer.maxTeng, b.air, setup.radiator, peakAir, tTarg, 1.03);
        const floorRad = mem.cleanRadFloor || Math.max(1, cleanAirRad - 15);
        setup.radiator = clamp(trafficRad, floorRad, 100);
      } else {
        setup.radiator = calcRadiator(pVer.maxTeng, b.air, setup.radiator, peakAir, thermal.target, thermal.margin);
      }
      setup.brakeDucts = calcBrakeDucts(pVer.maxTbrk, b.air, setup.brakeDucts, targetTbrk);
      mem.tyreTemps[finalTyre] = { air: b.air, trackTemp: b.trackTemp, Tf: pVer.Tf, Tr: pVer.Tr };
      mem.tempRef = { tyre: finalTyre, air: b.air, trackTemp: b.trackTemp, Tf: pVer.Tf, Tr: pVer.Tr };
      const np2 = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
      setup.pressureFront = np2.pf;
      setup.pressureRear = np2.pr;
      // Update sprint / zero-stop fuel ONLY with clean-air fpl (never traffic-reduced fpl!)
      if (!testTraffic) {
        if (isSprint) {
          const sprintLaps = Math.ceil((mins * 60) / Math.min(lapEst, bestDryLap * 0.985)) + 1.8;
          planFuel = clamp(Math.ceil(sprintLaps * pVer.fuelPerLap), 15, 110);
        } else if (mem.zeroStopHour) {
          planFuel = clamp(Math.ceil((estLaps + flagMargin + 0.5) * pVer.fuelPerLap), 30, 110);
        }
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
  return { setup, tyre: finalTyre, fuel: planFuel };
}

function lagrangePace(tbl, c, riskMult, costC, isSprint, is24, brakeHotPen) {
  const corG = tbl.corG[c] || 0;
  const brkG = tbl.brkG[c] || 0;
  const exG = tbl.exG[c] || 0;
  const speed = tbl.cornerSpeed[c] || 120;
  // Below 90 km/h, race.rs NEVER rolls a crash (only slip/spin), so crash DNF risk is zero!
  const slowSafe = speed < 90;
  const C = slowSafe ? Math.min(costC, 8.5) : costC * (1.0 + 0.35 * clamp(speed / 230, 0, 1));

  let cor = 75;
  if (corG > 0) {
    const u = Math.pow(corG / (0.0442 * C * riskMult), 1 / 1.6);
    const maxPush = slowSafe ? (isSprint ? 13 : is24 ? 9 : 11) : (isSprint ? 11 : is24 ? 5.5 : 7.5);
    cor = Math.round(75 + clamp(25 * u, 0, maxPush));
  }

  let brk = 75;
  if (brkG > 0) {
    const rB = Math.max(0.15, tbl.brkRisk[c] || 0.5);
    const u = Math.pow(brkG / (0.019 * rB * C * riskMult + 0.03), 1 / 1.8);
    const maxB = slowSafe ? (isSprint ? 18 : is24 ? 13 : 15) : (isSprint ? 16 : is24 ? 10 : 13);
    brk = Math.round(75 + Math.max(0, clamp(25 * u, 0, maxB) - brakeHotPen));
  }

  let ex = 75;
  if (exG > 0) {
    const rE = Math.max(0.15, tbl.exRisk[c] || 0.5);
    const u = Math.pow(exG / (0.023 * rE * C * riskMult + 0.035), 1 / 1.8);
    const maxE = slowSafe ? (isSprint ? 14 : is24 ? 9 : 11) : (isSprint ? 12 : is24 ? 6.5 : 9);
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
  const bestT = TYRE_BEST[tyre] || 84;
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
      if (s.lap === 0 || cold) {
        const p = lagrangePace(tbl, c, 2.2, 22, true, false, 0);
        cor = Math.min(80, p.cor);
        brk = Math.min(82, p.brk);
        ex = Math.min(80, p.ex);
      } else if (lapDirty) {
        cor = 75; brk = 75; ex = 75; lim = 1;
      } else if (banker) {
        const p = lagrangePace(tbl, c, isBronze ? 2.0 : 1.0, 14, true, false, 0);
        cor = p.cor; brk = p.brk; ex = p.ex;
        lim = 1;
      } else {
        // Already have a banked lap: push harder and use track limits on top gain corners!
        const p = lagrangePace(tbl, c, isBronze ? 1.5 : 0.75, 9, true, false, 0);
        cor = Math.min(95, p.cor + (tbl.corG[c] > 0 ? 2 : 0));
        brk = Math.min(96, p.brk + (tbl.brkG[c] > 0 ? 2 : 0));
        ex = Math.min(93, p.ex + (tbl.exG[c] > 0 ? 1 : 0));
        lim = tbl.qualiLim.includes(c) ? 42 : 1;
      }
      const hotEng = s.engineTemp >= 106 ? 84 : s.engineTemp >= 105 ? 93 : 100;
      const passing = tbl.passing[c] || 0;
      return {
        lift: 0,
        corner: clamp(cor, 1, 96),
        brake: clamp(brk, 1, 96),
        exit: clamp(ex, 1, 94),
        engine: hotEng,
        limits: lim,
        attack: s.classAhead && s.classAhead.gap < 1.5 && passing >= 25 ? 78 : 45,
        defend: 5,
        line: 50,
        brakeBias: optBias(s.fuel, s.setup.wing, 0),
        say: s.lap === 0 ? 'Warming tyres on out-lap' : banker ? 'Banking a clean lap' : 'Pushing for pole',
      };
    },
  };
}

function chooseStartingDriver(b, isWet) {
  if (!b.crew) return null;
  if (b.class === 'hypercar') return 'first';
  const mins = b.race.minutes || 360;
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
  mem.engTarget = mins >= 1200 ? 88 : 100;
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

  return { setup, tyre, fuel, driver };
}

function chooseNextDriver(s, isWet, lapMin) {
  if (!s.crew) return null;
  const crew = s.crew;
  const minBuf = Math.max(2.5, lapMin * 1.5);
  if (s.class === 'hypercar') {
    const mLeft = s.minutesLeft ?? 60;
    const need = d => Math.max(0, d.minimum + minBuf - d.minutes);
    const fresh = crew.filter(d => d.tired < 1.35);
    const pool = fresh.length ? fresh : crew;
    const sorted = [...pool].sort((a, b) => {
      if (mLeft < 600) {
        const dn = need(b) - need(a);
        if (Math.abs(dn) > 15) return dn;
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
  const trig = Math.max(10, lapMin * 3.5);

  if (mLeft <= totalNonProNeed + trig) {
    if (needB > 0 && needS > 0) {
      if ((isWet || s.dark) && silver.tired < 1.5 && mLeft - needB > 18) return 'silver';
      if (bronze.tired < 1.5) return 'bronze';
      return silver.tired <= bronze.tired ? 'silver' : 'bronze';
    }
    if (needB > 0) return 'bronze';
    if (needS > 0) return 'silver';
  }
  if (needP > 0 && mLeft <= needP + trig) return 'pro';

  const spareForPro = mLeft - totalNonProNeed;
  const proCanDrive = pro.tired < (isWet || s.dark ? 1.45 : 1.15);
  if (proCanDrive && spareForPro >= 30) return 'pro';

  if (!isWet && !s.dark && needB > 0 && bronze.tired < 1.35) return 'bronze';
  if (needS > 0 && silver.tired < 1.35) return 'silver';
  if (needB > 0 && bronze.tired < 1.35) return 'bronze';
  if (pro.tired < 1.55) return 'pro';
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

  // Detect exact pit-exit call (critical on tracks where pit.corner === 0 and pit.exit lies in segment 0!)
  const justExitedPit = s.stops > (mem.seenStops || 0);
  if (justExitedPit) {
    mem.seenStops = s.stops;
    mem.lastPitLap = s.lap;
    mem.prevLapClean = false;
    mem.cleanWearRate = null;
  }
  const atPitCall = !!s.lastPitCall && s.lap >= 1 && !justExitedPit;

  const typLap = mem.typLap || tbl?.baseLap || 130;
  if (s.lastLap && s.lastLap > typLap * 0.72 && s.lastLap < typLap * 1.45 && !s.safetyCar && s.lap > (mem.lastPitLap || -10) + 1) {
    mem.cleanLap = mem.cleanLap ? mem.cleanLap * 0.7 + s.lastLap * 0.3 : s.lastLap;
  }
  const lapSec = mem.cleanLap || typLap;
  const lapMin = lapSec / 60;

  // Measure live clean-lap fuel use and wear rate once per lap at lastPitCall
  const maxWear = Math.max(...s.tyres.wear);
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
  const flagMargin = isHyper ? 1.15 : 1.40;
  const fuelLapsLeft = s.lapsLeft != null ? s.lapsLeft : rawLapsLeft + flagMargin;
  const callToEntry = tbl ? tbl.callToEntryLaps : 0.08;
  const pitLossSec = tbl ? tbl.pitLossSec : 35;
  const gripSens = tbl ? tbl.gripSens : 65;

  // Weather & wetness prediction
  const avgWet = (s.wet[0] + s.wet[1] + s.wet[2]) / 3;
  const maxWet = Math.max(s.wet[0], s.wet[1], s.wet[2]);
  const maxRain = Math.max(s.rain[0], s.rain[1], s.rain[2]);
  const predWet1 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 1.15, lapSec);
  const predWet2 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 2.3, lapSec);
  const f5 = s.forecast && s.forecast[0] ? s.forecast[0] : { mm: 0, chance: 0 };
  const f10 = s.forecast && s.forecast[1] ? s.forecast[1] : f5;

  const onWet = s.tyres.kind === 'wet';
  const rangeLaps = s.fuel / fpl;
  const curWearRate = mem.cleanWearRate || (s.tyres.laps >= 2 ? maxWear / s.tyres.laps : (mem.tyres?.[s.tyres.kind]?.wearPerLap || (s.tyres.kind === 'soft' ? 2.6 : 1.5)));

  // --- PIT DECISION (ONLY at lastPitCall!) ---
  let pit = null;
  let pitReason = '';

  const rainReturning = f10.mm >= 1.1 && f10.chance >= 65 && maxWear < 58;
  const wantWet = onWet
    ? !(avgWet <= 0.16 && predWet1 <= 0.15 && maxRain < 0.12 && f5.mm < 0.35 && !rainReturning)
    : ((avgWet >= 0.19 || predWet1 >= 0.21) && (predWet2 >= 0.17 || maxRain >= 0.35 || avgWet >= 0.23));

  const expWet = 0.5 * predWet1 + 0.5 * predWet2;
  const weatherGainPerLap = wrongTyrePenaltyPerLap(onWet, expWet, lapSec);
  const weatherPitCost = (s.safetyCar ? pitLossSec * 0.45 : pitLossSec) + 13 * pWork;
  const wetBurnDanger = onWet && avgWet < 0.12 && maxWear > 35;
  const wrongTyre = (onWet !== wantWet) && rawLapsLeft >= 1.8 && (weatherGainPerLap * rawLapsLeft > weatherPitCost || wetBurnDanger || rawLapsLeft * lapMin > 16);

  const needNextEntry = (1.0 + callToEntry + (s.lap < 3 ? 0.30 : 0.20)) * fpl;
  const needToFinishFuel = (fuelLapsLeft + 0.15) * fpl;
  const needFuelNow = s.fuel < needNextEntry && s.fuel < needToFinishFuel - 0.1 * fpl;
  const needTyreNow = (maxWear >= 74 || (onWet && maxWear >= 64)) && rawLapsLeft > 2.6 && (rawLapsLeft * lapMin > 5.5);
  const canFinishFuel = s.fuel >= needToFinishFuel;
  const canFinishTyres = maxWear + curWearRate * rawLapsLeft <= 80;

  // Driver mandatory time / fatigue check (scaled with lapMin so long tracks NEVER DNF!)
  let driverMustPit = false;
  let driverWantSwap = false;
  let nextDriver = null;
  if (s.crew) {
    nextDriver = chooseNextDriver(s, wantWet, lapMin);
    const curDrv = s.crew.find(d => d.name === s.driver);
    const minBuf = Math.max(2.5, lapMin * 1.5);
    const otherNeed = s.crew.filter(d => d.name !== s.driver).reduce((acc, d) => acc + Math.max(0, d.minimum + minBuf - d.minutes), 0);
    const trigBuf = Math.max(5.0, lapMin * 2.4);
    if (otherNeed > 0 && s.minutesLeft != null && s.minutesLeft <= otherNeed + trigBuf && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    if (curDrv && curDrv.tired >= 1.90 && rawLapsLeft * lapMin > 12 && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    if (cls === 'gt3' && s.driver === 'bronze' && curDrv && curDrv.minutes >= curDrv.minimum + 1 && nextDriver !== 'bronze' && rawLapsLeft * lapMin > 22 && (!canFinishFuel || !canFinishTyres || wantWet || s.dark)) {
      if (s.fuel < 55 || maxWear > 45 || wantWet || s.dark) driverWantSwap = true;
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
  const fuelToFinishNow = Math.max(0, (fuelLapsLeft + 0.5) * fpl - s.fuel);
  const oneStopCanFinish = fuelToFinishNow <= 110 - s.fuel;
  const scWorthFuel = !canFinishFuel && s.fuel < 68 && !(rainImminent && s.fuel > 24) && (mins > 75 || oneStopCanFinish);
  const scWorthTyre = !canFinishTyres && maxWear >= 46 && !(rainImminent && maxWear < 64 && s.fuel > 24) && (mins > 75 || oneStopCanFinish);
  const scWorthPads = needPadsEventually && s.pads < 40;
  const scWorthDamage = (s.damage >= 15 || s.floor >= 12) && timeRemMin > 10;
  const scOpportunity = s.safetyCar && willNeedStop && timeRemMin > 7.5 && (wrongTyre || scWorthFuel || scWorthTyre || scWorthPads || scWorthDamage);

  const undercut = !s.safetyCar && !isSprint && !canFinishFuel && !rainImminent && (mem.stuckLaps >= 2) && timeRemMin > 14 && (mins > 75 ? (s.fuel < 36 || maxWear > 64) : (oneStopCanFinish && (rangeLaps < Math.max(4.5, 12 / lapMin) || maxWear > 60)));

  if (atPitCall && (wrongTyre || needFuelNow || needTyreNow || driverMustPit || driverWantSwap || needRepair || needPadsNow || scOpportunity || undercut)) {
    const fuelToFinish = Math.max(0, (fuelLapsLeft + 0.5) * fpl - s.fuel);
    let addFuel;
    if (fuelToFinish <= 110 - s.fuel) {
      addFuel = fuelToFinish;
    } else if (scOpportunity) {
      addFuel = 110 - s.fuel;
    } else {
      const totalFuelRem = (fuelLapsLeft + 0.5) * fpl;
      const stopsRem = Math.ceil((totalFuelRem - s.fuel) / 106);
      let targetAfter = stopsRem <= 1 ? Math.min(110, totalFuelRem) : clamp(totalFuelRem / stopsRem + 2, 65, 110);
      if (cls === 'gt3' && !is24 && s.crew && nextDriver && nextDriver !== 'pro') {
        const nd = s.crew.find(d => d.name === nextDriver);
        const remMin = nd ? Math.max(0, nd.minimum + Math.max(2, lapMin) - nd.minutes) : 0;
        if (remMin >= 28 && remMin <= 58) {
          const stintFuel = ((remMin + Math.max(2, lapMin)) * 60 / lapSec) * fpl;
          targetAfter = clamp(stintFuel, 50, 110);
        }
      }
      addFuel = clamp(targetAfter - s.fuel, 0, 110 - s.fuel);
    }
    const freeDriverFuel = Math.ceil(20 * pWork * 2.7);
    if (nextDriver && nextDriver !== s.driver && fuelToFinish > freeDriverFuel) {
      addFuel = Math.max(addFuel, Math.min(freeDriverFuel + 1, 110 - s.fuel, fuelToFinish));
    }

    const earlyDrySwitch = onWet && predWet2 <= 0.16 && maxRain < 0.15 && f5.mm < 0.35;
    const earlyWetSwitch = !onWet && (avgWet >= 0.14 && (maxRain > 0.3 || predWet1 >= 0.18));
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

  // --- TRACK-AGNOSTIC PROGRESSIVE FUEL SAVING (LIFT & COAST) ---
  let lift = 0;
  let fuelSaveSay = '';
  const fuelNeedFinish = (fuelLapsLeft + 0.25) * fpl;
  const deficit = fuelNeedFinish - s.fuel;
  const tyresCanFinish = !wrongTyre && (maxWear + curWearRate * rawLapsLeft <= 80);

  if (!pit && !s.safetyCar && deficit > 0.2 && rawLapsLeft > 1.4 && tyresCanFinish && tbl && tbl.liftTable.length) {
    const liftEval = calcLiftCost(tbl.liftTable, deficit, rawLapsLeft);
    const stopSaveVal = pitLossSec + 3 * pWork + deficit / 2.7;
    if (liftEval.feasible && liftEval.costSec < stopSaveVal * 0.85) {
      let rem = deficit / Math.max(1, rawLapsLeft);
      for (const item of tbl.liftTable) {
        const maxSave = item.df120 * 1.5;
        const take = Math.min(rem, maxSave);
        if (item.c === c && take > 0.005) {
          lift = clamp(Math.round(120 * (take / item.df120)), 25, 200);
          mem.liftedLastLap = true;
          break;
        }
        rem -= take;
        if (rem <= 0.004) break;
      }
      fuelSaveSay = deficit < 4 ? 'Light lift and coast to skip a stop' : 'Lift and coast to skip a stop';
    }
  }
  if (s.fuel < (1.0 + callToEntry + 0.06) * fpl && !pit && s.lap >= 1) {
    lift = (tbl && tbl.liftTable.some(x => x.c === c)) ? 260 : 120;
    mem.liftedLastLap = true;
    fuelSaveSay = 'Emergency fuel save';
  }

  // --- ENGINE CONTROL (Thermal + 24h closed-loop health) ---
  let eng = 100;
  if (is24) {
    const frac = clamp(s.time / 86400, 0, 0.999);
    let baseE = 88;
    if (s.time > 3600) {
      const worn = Math.max(0.5, 100 - s.engineHealth);
      const remBudget = Math.max(0.5, s.engineHealth - 64.5);
      const remFrac = Math.max(0.02, 1 - frac);
      const curRate = worn / frac;
      const allowRate = remBudget / remFrac;
      const ratio = allowRate / curRate;
      const prev = mem.engTarget || 88;
      baseE = clamp(prev * (0.7 + 0.3 * Math.pow(ratio, 0.35)), 70, 97);
      mem.engTarget = baseE;
    }
    const shift = tbl ? (tbl.engShift[c] || 0) : 0;
    eng = clamp(Math.round(baseE + shift), 66, 98);
  }
  if (s.engineTemp >= 107) eng = Math.min(eng, 70);
  else if (s.engineTemp >= 106) eng = Math.min(eng, 78);
  else if (s.engineTemp >= 105) eng = Math.min(eng, 86);
  else if (s.engineTemp >= 104) eng = Math.min(eng, 94);
  if (s.fuel < (1.0 + callToEntry + 0.02) * fpl && !pit && s.lap >= 1) eng = Math.min(eng, 55);

  // --- TRACK-AGNOSTIC LAGRANGE PER-CORNER PACE ---
  const minT = Math.min(...s.tyres.temp);
  const bestT = TYRE_BEST[s.tyres.kind] || 91;
  const coldFactor = Math.max(0, bestT - 28 - minT) / 40;
  const baldFactor = Math.max(0, maxWear - 76) / 20;
  const slickWet = onWet ? avgWet * 0.35 : avgWet * 2.2;
  const curDrvObj = s.crew ? s.crew.find(d => d.name === s.driver) : null;
  const drvSlips = curDrvObj ? curDrvObj.mistakes : 1;
  const tiredMult = curDrvObj ? 1 + 0.5 * Math.max(0, curDrvObj.tired - 2) : 1;
  const riskMult = drvSlips * tiredMult * (1 + 1.6 * coldFactor + 1.6 * baldFactor + slickWet + (s.dark ? 0.25 : 0) + 0.06 * Math.abs(s.balance));

  const costC = isSprint ? 13 : mins <= 65 ? 20 : is24 ? 50 : 34;
  const brakeHotPen = Math.max(s.brakeTemp[0], s.brakeTemp[1]) > 640 ? 6 : 0;

  let cor = 75, brk = 75, ex = 75;
  if (s.safetyCar) {
    cor = 75; brk = 75; ex = 75;
  } else if (!onWet && maxWet > 0.22) {
    cor = 72; brk = 72; ex = 72;
  } else if (tbl) {
    const p = lagrangePace(tbl, c, riskMult, costC, isSprint, is24, brakeHotPen);
    cor = p.cor; brk = p.brk; ex = p.ex;
    if (s.tyres.laps === 0 && coldFactor > 0.25) {
      cor = Math.min(cor, 77);
      brk = Math.min(brk, 79);
      ex = Math.min(ex, 77);
    }
  }

  // Analytically optimal per-corner track limits (+ free warning harvest near end / sprint!)
  let limits = 1;
  if (!s.safetyCar && tbl) {
    const baseLim = tbl.limBase[c] || 1;
    if (baseLim > 1) {
      const wMod = s.warnings % 4;
      const pressured = s.behind && s.behind.gap < 0.5 ? 1 : 0;
      const wetDiv = Math.sqrt(1 + 0.4 * pressured + 0.5 * avgWet);
      const endHarvest = timeRemMin <= 22 && wMod < 3;
      if (isSprint || endHarvest) {
        limits = wMod < 3 ? clamp(Math.round((baseLim * 1.75) / wetDiv), 1, 74) : 1;
      } else if (wMod === 3 && timeRemMin < 40) {
        limits = 1;
      } else {
        limits = clamp(Math.round(baseLim / wetDiv), 1, 46);
      }
    }
  }

  // --- ATTACK / DEFEND / LINE (from track.corners[c].passing!) ---
  let attack = 50, defend = 10, line = 46;
  const passing = tbl ? (tbl.passing[c] || 0) : 30;
  const passingCorner = passing >= 40;
  const medPass = passing >= 15 && passing < 40;

  const lappingAhead = s.ahead && s.ahead.gap < 1.5 && ((isHyper && s.ahead.class !== 'hypercar') || s.ahead.lap < s.lap);
  if (lappingAhead) {
    attack = 100;
  } else if (s.classAhead && s.classAhead.gap < 1.35) {
    const desperate = (isSprint || timeRemMin < 6) && s.classAhead.gap < 0.7;
    if (passingCorner) attack = desperate ? 84 : 78;
    else if (medPass) attack = desperate ? 72 : 58;
    else attack = 32;
  }

  if (s.classBehind && s.classBehind.gap < 0.85 && passing > 10) {
    if (isSprint || timeRemMin < 12) defend = 78;
    else if (!isLong || timeRemMin < 35) defend = 42;
    else defend = 14;
  }

  // --- VIEWER COMMENTARY (`say`) ---
  let say = mem.lastSay || 'Running to plan';
  if (pit && pitReason) say = pitReason;
  else if (s.safetyCar) say = 'Holding station behind safety car';
  else if (fuelSaveSay) say = fuelSaveSay;
  else if (s.engineTemp >= 106) say = 'Cooling the engine';
  else if (!onWet && maxWet > 0.22) say = 'Surviving on slicks in the rain';
  else if (s.classAhead && s.classAhead.gap < 0.8) say = `Attacking ${s.classAhead.name}`;
  else if (s.classBehind && s.classBehind.gap < 0.7 && defend >= 42) say = `Defending from ${s.classBehind.name}`;
  else if (s.tyres.laps === 0 && s.stops > 0) say = 'Warming fresh tyres';
  else if ((isSprint || timeRemMin <= 22) && s.warnings % 4 === 3) say = 'Clean lines on three warnings';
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
