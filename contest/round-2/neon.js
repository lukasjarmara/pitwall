export const name = 'Apex Strategist';

export const development = {
  hypercar: { engine: 24, aero: 32, cooling: 8, tyres: 16, fuel: 12, pits: 8 },
  gt3: { engine: 23, aero: 30, cooling: 7, tyres: 18, fuel: 22, pits: 0 },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Spa corner tables (indices 0..16)
const FLAT_CORNERS = [1, 13];
const HEAVY_BRAKE = [0, 3, 6, 9, 15];
const MED_BRAKE = [8, 11];
const SLOW_EXIT = [0, 4, 5, 6, 10, 11, 16];
const SAFE_SLOW = [0, 15, 16]; // speed < 90 km/h: no crash roll possible
const POWER_SEG = [0, 2, 7, 12, 13, 14, 16];
const LIFT_FAST = [9, 15, 3, 8];       // best s/L (~1.5-2.8 s/L)
const LIFT_ALL = [9, 15, 3, 8, 0, 6];  // secondary fuel-saving corners

// Lagrange-optimal per-corner push weights: u_i ~ (timeGain_i)^(1/1.6), boosted at crash-free slow corners
const COR_W_HYPER = [1.55, 0, 1.50, 1.00, 0.85, 1.10, 1.30, 0.85, 1.10, 0.90, 0.55, 0.55, 1.10, 0, 0.55, 1.10, 1.10];
const COR_W_GT3   = [1.25, 0, 1.15, 1.00, 0.55, 0.90, 1.15, 0.85, 1.50, 1.15, 0.55, 0.55, 1.15, 0, 1.35, 1.10, 1.10];

// Analytically optimal per-corner track-limit weights: L_opt = 100 * sqrt(gain / 0.75)
const LIM_HYPER = [32, 1, 42, 24, 20, 22, 32, 20, 32, 32, 22, 1, 32, 1, 26, 1, 1];
const LIM_GT3   = [30, 1, 34, 24, 20, 22, 32, 20, 40, 32, 22, 1, 32, 1, 34, 1, 1];
const QUALI_LIM_CORNERS = [0, 2, 6, 8, 9, 12];

const TYRE_BEST = { soft: 84, medium: 91, hard: 98, wet: 62 };

function pitWorkFactor(devPitsPts) {
  const w = x => (1 - Math.exp(-x / 100)) / (1 - Math.exp(-1));
  return 1 - 0.55 * (w(devPitsPts || 0) - w(100 / 6));
}

function optBias(fuel, wing, dayBias) {
  return clamp(52 + (dayBias || 0) + (fuel / 110 - 0.5) * 14 - (wing - 50) * 0.16, 1, 100);
}

function pForTemp(T, tyre) {
  if (tyre === 'wet') return 76;
  const pHot = (527.4 / (T + 273) - 1.2) / 0.005;
  let p = Math.round(pHot * 0.72 + 52 * 0.28);
  // Prevent runaway thermal wear if tyre runs well above nominal peak
  const best = TYRE_BEST[tyre] || 84;
  if (T > best + 8) p += Math.min(6, Math.round((T - best - 8) * 0.6));
  return clamp(p, 32, 82);
}

function choosePressures(tyre, air, trackTemp, dark, mem) {
  if (tyre === 'wet') return { pf: 75, pr: 77 };
  const ref = mem && mem.tempRef;
  let Tf, Tr;
  if (ref && ref.tyre === tyre) {
    const dAmb = 0.45 * (air - ref.air) + 0.55 * (trackTemp - ref.trackTemp);
    Tf = ref.Tf + dAmb;
    Tr = ref.Tr + dAmb;
  } else {
    const amb = 0.45 * air + 0.55 * trackTemp;
    const baseAdd = dark ? 44 : 56;
    Tf = amb + baseAdd;
    Tr = amb + baseAdd - 5;
  }
  return { pf: pForTemp(Tf, tyre), pr: clamp(pForTemp(Tr, tyre), 34, 82) };
}

// Analytical nominal minimum safe rideHeight (exact car.rs physics, +/- 10 pts for realDay)
function nominalSafeRH(cls, wing, stiffness, fuel) {
  const isHyper = cls === 'hypercar';
  const mass = (isHyper ? 1110 : 1385) + fuel * 0.745;
  const spring = 260e3 * (isHyper ? 1.35 : 1.0) * (0.7 + 0.8 * (stiffness / 100));
  const cla = (isHyper ? 1.32 : 1.0) * (2.05 + 1.95 * Math.pow(wing / 100, 0.8)) * (0.97 + 0.05 * (stiffness / 100));
  const v = isHyper ? 71.5 : 64.5;
  const load = (mass * 0.00231 + 0.5 * 1.16 * cla * 0.55) * v * v;
  const needClear = load / spring;
  return clamp(Math.round(((needClear - 0.021) / 0.036) * 100), 15, 95);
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

function wrongTyrePenaltyPerLap(onWet, w) {
  if (onWet) {
    if (w >= 0.16) return 0;
    return (0.16 - w) * 90;
  }
  if (w <= 0.16) return 0;
  return (w - 0.16) * 58;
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

function estGearing(cls, maxV, headroom) {
  const gBase = cls === 'hypercar' ? 294 : 246;
  return clamp(Math.round((maxV + headroom - gBase) / 0.46), 1, 100);
}

function runProbe(b, opts) {
  let maxV = 0, maxTeng = 0, maxTbrk = 0, balSum = 0, balN = 0, padEnd = 100;
  let TfSum = 0, TrSum = 0, tN = 0;
  const eng = opts.engine ?? 100;
  const cor = opts.corner ?? 80;
  const brk = opts.brake ?? 82;
  const ex = opts.exit ?? 78;
  const lim = opts.limits ?? 1;
  const res = b.practice({
    setup: opts.setup,
    tyre: opts.tyre,
    fuel: opts.fuel,
    laps: opts.laps,
    driver: opts.driver,
    lead: opts.lead,
    controls(s) {
      if (s.speed > maxV) maxV = s.speed;
      if (s.engineTemp > maxTeng) maxTeng = s.engineTemp;
      const bt = Math.max(s.brakeTemp[0], s.brakeTemp[1]);
      if (bt > maxTbrk) maxTbrk = bt;
      padEnd = s.pads;
      if (s.lap >= 2) {
        balSum += s.balance;
        balN++;
        TfSum += (s.tyres.temp[0] + s.tyres.temp[1]) * 0.5;
        TrSum += (s.tyres.temp[2] + s.tyres.temp[3]) * 0.5;
        tN++;
      }
      const flat = s.corner === 1 || s.corner === 13;
      const heavyB = HEAVY_BRAKE.includes(s.corner);
      const slowE = SLOW_EXIT.includes(s.corner);
      return {
        lift: 0,
        corner: flat ? 75 : cor,
        brake: heavyB ? brk : 75,
        exit: slowE ? ex : 75,
        engine: eng,
        limits: flat ? 1 : lim,
        brakeBias: optBias(s.fuel, s.setup.wing, 0),
      };
    },
  });
  if (!res) return null;
  const warmLaps = res.history.length > 1 ? res.history.slice(1) : res.history;
  const cleanWarm = warmLaps.filter(h => !h.mistake && !h.floorHit);
  const use = cleanWarm.length ? cleanWarm : warmLaps;
  const avgWarm = use.reduce((a, h) => a + h.time, 0) / use.length;
  const wArr = res.tyreWear;
  const wearPerLap = Math.max(wArr[0], wArr[1], wArr[2], wArr[3]) / Math.max(1, res.laps.length);
  const floorHit = res.history.some(h => h.floorHit) || res.floor > 0;
  return {
    res,
    avgWarm,
    best: res.best,
    fuelPerLap: res.fuelPerLap,
    wearPerLap,
    maxV,
    maxTeng,
    maxTbrk,
    avgBal: balN ? balSum / balN : 0,
    Tf: tN ? TfSum / tN : (res.tyreTemp[0] + res.tyreTemp[1]) * 0.5,
    Tr: tN ? TrSum / tN : (res.tyreTemp[2] + res.tyreTemp[3]) * 0.5,
    padPerLap: (100 - padEnd) / Math.max(1, res.laps.length),
    floorHit,
    lapsLeft: res.lapsLeft,
  };
}

function estimateDrop(history, fuelPerLap) {
  if (!history || history.length < 4) return 1.55;
  const h1 = history[1], hN = history[history.length - 1];
  if (h1.mistake || hN.mistake || h1.floorHit || hN.floorHit) return 1.55;
  const dLaps = history.length - 2;
  const dW = (Math.max(...hN.tyreWear) - Math.max(...h1.tyreWear)) / 100;
  if (dW < 0.04) return 1.55;
  const fuelGain = fuelPerLap * dLaps * 0.017;
  const wearLoss = (hN.time - h1.time) + fuelGain;
  return clamp(wearLoss / (0.65 * 5.5 * dW), 0.8, 2.5);
}

function chooseDryTyre(mem, stintLaps, dark, isShort) {
  const stats = mem.tyres || {};
  const drop = mem.dropEst || 1.55;
  const candidates = isShort ? ['soft', 'medium'] : ['soft', 'medium', 'hard'];
  let best = 'medium', bestScore = 1e9;
  for (const t of candidates) {
    const st = stats[t];
    if (!st) continue;
    const wearEnd = st.wearPerLap * stintLaps;
    let cliffPen = 0;
    if (wearEnd > 73) cliffPen = (wearEnd - 73) * 1.7 + 10;
    if (wearEnd > 82) cliffPen += (wearEnd - 82) * 4.5;
    const avgWear = (wearEnd * 0.5) / 100;
    const wearTimeLoss = stintLaps * avgWear * 0.055 * drop * 65;
    const nightAdj = dark ? (t === 'soft' ? -1.4 : t === 'medium' ? 0 : 1.6) * stintLaps : 0;
    const total = st.lap * stintLaps + wearTimeLoss + cliffPen + nightAdj;
    if (total < bestScore) {
      bestScore = total;
      best = t;
    }
  }
  return best;
}

function getThermalPolicy(b, isQuali, isWet) {
  const isHyper = b.class === 'hypercar';
  const mins = b.race.minutes || 60;
  const is24 = mins >= 1200;
  if (isQuali) return { target: 103.5, margin: 1.03 };
  const grid = b.race.grid || 1;
  const classGrid = isHyper ? grid : Math.max(1, grid - 6);
  if (isHyper) {
    // Protect strongly against overheating in sprint/hour traffic, sleeker in long clean-air races
    let margin = classGrid <= 2 ? 1.20 : mins <= 65 ? 1.38 : 1.24;
    if (isWet) margin += 0.10;
    return { target: is24 ? 101.0 : 101.2, margin };
  }
  // GT3 runs in dense 16-car traffic: keep engine below 104 C!
  let margin = classGrid <= 2 ? 1.25 : 1.40;
  if (isWet) margin += 0.12;
  return { target: is24 ? 100.5 : 101.0, margin };
}

function runSessionPractice(b, isQuali) {
  const mem = b.memory;
  const cls = b.class;
  const isHyper = cls === 'hypercar';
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

  const baseWing = isWet ? (isHyper ? (isSprint ? 85 : 78) : 65) : (isHyper ? 65 : 62);
  const baseStiff = isWet ? (isHyper ? 75 : (isSprint ? 60 : 75)) : (isHyper ? 100 : 88);
  const rhFuel = isQuali ? 30 : isSprint ? 52 : 110;
  const nomRh = nominalSafeRH(cls, baseWing, baseStiff, rhFuel);
  const baseRad = isHyper ? 40 : 54;
  const baseDuct = is24 ? 54 : 44;
  const initBal = clamp(50 - (baseWing - 50) * 0.35 + (mem.balOffset || 0), 10, 90);
  const probeFuel = isQuali ? 30 : isSprint ? 48 : 75;
  const thermal = getThermalPolicy(b, isQuali, isWet);
  const targetTbrk = is24 ? 545 : 625;
  const useEng = is24 ? 86 : 100;

  const setup = {
    wing: mem.wing ?? baseWing,
    gearing: fromQuali && mem.maxV ? estGearing(cls, mem.maxV, 10) : 100,
    brakeBias: optBias(probeFuel, baseWing, 0),
    balance: initBal,
    stiffness: baseStiff,
    rideHeight: clamp(nomRh + 10, 15, 100),
    pressureFront: isWet ? 75 : 53,
    pressureRear: isWet ? 77 : 56,
    radiator: fromQuali && mem.qObsTeng ? calcRadiator(mem.qObsTeng, mem.qAir, mem.qObsRad, peakForecastAir(b), thermal.target, thermal.margin) : baseRad,
    brakeDucts: fromQuali && mem.qObsTbrk ? calcBrakeDucts(mem.qObsTbrk, mem.qAir, mem.qObsDucts, targetTbrk) : baseDuct,
  };

  if (!mem.tyres) mem.tyres = {};
  const peakAir = peakForecastAir(b);

  // STEP 1: Calibration probe (3 laps) — skipped in weekend race prepare if same weather as quali!
  const skipStep1 = fromQuali && (isWet === mem.qWet) && Math.abs(b.air - mem.qAir) < 5;
  if (!skipStep1 && canUse(3)) {
    const calTyre = isWet ? 'wet' : 'medium';
    const p1 = runProbe(b, { setup, tyre: calTyre, fuel: probeFuel, laps: 3, engine: useEng });
    if (p1) {
      left = p1.lapsLeft;
      mem.maxV = p1.maxV;
      mem.fuelPerLap = p1.fuelPerLap;
      mem.padPerLap = p1.padPerLap;
      mem.balOffset = clamp((mem.balOffset || 0) + p1.avgBal / 0.2, -16, 16);
      setup.balance = clamp(50 - (setup.wing - 50) * 0.35 + mem.balOffset, 10, 90);
      setup.gearing = estGearing(cls, p1.maxV, isQuali ? 9 : 11);
      if (isQuali) {
        mem.qObsTeng = p1.maxTeng;
        mem.qObsRad = setup.radiator;
        mem.qObsTbrk = p1.maxTbrk;
        mem.qObsDucts = setup.brakeDucts;
      }
      setup.radiator = calcRadiator(p1.maxTeng, b.air, setup.radiator, peakAir, thermal.target, thermal.margin);
      setup.brakeDucts = calcBrakeDucts(p1.maxTbrk, b.air, setup.brakeDucts, targetTbrk);
      mem.tempRef = { tyre: calTyre, air: b.air, trackTemp: b.trackTemp, Tf: p1.Tf, Tr: p1.Tr };
      if (isWet) mem.tyres.wet = { lap: p1.avgWarm, wearPerLap: p1.wearPerLap, Tf: p1.Tf, Tr: p1.Tr, bal: p1.avgBal };
    }
  }

  // STEP 2: Narrow-window warm-tyre rideHeight binary search around analytical physics prediction!
  if (!isWet && canUse(4)) {
    const realRhFuel = isQuali ? 30 : isSprint ? clamp(Math.ceil((mins * 60 / (isHyper ? 120 : 134) + 1.5) * (mem.fuelPerLap || 4.5)), 40, 75) : 110;
    const nRh = nominalSafeRH(cls, setup.wing, setup.stiffness, realRhFuel);
    let lo = clamp(nRh - 10, 15, 92);
    let hi = clamp(nRh + 12, lo + 8, 100);
    const prh = choosePressures('soft', b.air, b.trackTemp, darkStart, mem);
    const maxIt = isQuali ? 2 : 3; // 2 iters in quali (4 laps) leaves 3+3 laps for clean soft/med comparison!
    for (let it = 0; it < maxIt && canUse(2) && hi - lo > 3; it++) {
      const mid = (lo + hi) >> 1;
      const tRh = runProbe(b, {
        setup: { ...setup, rideHeight: mid, pressureFront: prh.pf, pressureRear: prh.pr },
        tyre: 'soft',
        fuel: realRhFuel,
        laps: 2,
        engine: useEng,
        corner: isQuali ? 84 : 83,
        limits: 35,
      });
      if (!tRh) break;
      left = tRh.lapsLeft;
      if (tRh.floorHit) lo = mid + 1;
      else hi = mid;
    }
    setup.rideHeight = clamp(hi + (isQuali ? 1 : 3), 1, 100);
    mem.safeRh = setup.rideHeight;
  } else if (isWet) {
    setup.rideHeight = clamp(nominalSafeRH(cls, setup.wing, setup.stiffness, isSprint ? 55 : 110) + (isSprint ? 6 : 12), 20, 100);
  }

  // STEP 3: TRUE APPLES-TO-APPLES tyre comparison on identical calibrated setup!
  if (!isWet) {
    const softLaps = isQuali ? 3 : (fromQuali ? 3 : 4);
    if (canUse(softLaps)) {
      const ps = choosePressures('soft', b.air, b.trackTemp, darkStart, mem);
      const pS = runProbe(b, {
        setup: { ...setup, pressureFront: ps.pf, pressureRear: ps.pr },
        tyre: 'soft',
        fuel: probeFuel,
        laps: softLaps,
        engine: useEng,
      });
      if (pS) {
        left = pS.lapsLeft;
        mem.tyres.soft = { lap: pS.avgWarm, wearPerLap: pS.wearPerLap, Tf: pS.Tf, Tr: pS.Tr, bal: pS.avgBal };
        mem.fuelPerLap = pS.fuelPerLap;
        if (softLaps >= 4) mem.dropEst = estimateDrop(pS.res.history, pS.fuelPerLap);
        mem.tempRef = { tyre: 'soft', air: b.air, trackTemp: b.trackTemp, Tf: pS.Tf, Tr: pS.Tr };
        setup.gearing = estGearing(cls, pS.maxV, isQuali ? 4 : 8);
        setup.radiator = calcRadiator(pS.maxTeng, b.air, setup.radiator, peakAir, thermal.target, thermal.margin);
        setup.brakeDucts = calcBrakeDucts(pS.maxTbrk, b.air, setup.brakeDucts, targetTbrk);
        if (pS.floorHit) setup.rideHeight = clamp(setup.rideHeight + 4, 1, 100);
      }
    }

    const medLaps = isQuali ? 3 : (fromQuali ? 3 : 4);
    if (canUse(medLaps)) {
      const pm = choosePressures('medium', b.air, b.trackTemp, darkStart, mem);
      const pM = runProbe(b, {
        setup: { ...setup, pressureFront: pm.pf, pressureRear: pm.pr },
        tyre: 'medium',
        fuel: probeFuel,
        laps: medLaps,
        engine: useEng,
      });
      if (pM) {
        left = pM.lapsLeft;
        mem.tyres.medium = { lap: pM.avgWarm, wearPerLap: pM.wearPerLap, Tf: pM.Tf, Tr: pM.Tr, bal: pM.avgBal };
      }
    }

    if (!isQuali && !isSprint && canUse(7)) {
      const ph = choosePressures('hard', b.air, b.trackTemp, darkStart, mem);
      const pH = runProbe(b, {
        setup: { ...setup, pressureFront: ph.pf, pressureRear: ph.pr },
        tyre: 'hard',
        fuel: probeFuel,
        laps: 3,
        engine: useEng,
      });
      if (pH) {
        left = pH.lapsLeft;
        mem.tyres.hard = { lap: pH.avgWarm, wearPerLap: pH.wearPerLap, Tf: pH.Tf, Tr: pH.Tr, bal: pH.avgBal };
      }
    }
  }

  // STEP 4: Smart directional wing check (test lower wing if high drag, higher wing if low drag!)
  if (!isQuali && canUse(7)) {
    const nomV = isHyper ? 298 : 260;
    const highDrag = (mem.maxV || nomV) < nomV;
    const altWing = isWet
      ? (isHyper ? 70 : 56)
      : highDrag ? (isHyper ? 53 : 50) : (isHyper ? 75 : 72);
    const altBal = clamp(50 - (altWing - 50) * 0.35 + (mem.balOffset || 0), 10, 90);
    const cmpTyre = isWet ? 'wet' : (mem.tyres.soft ? 'soft' : 'medium');
    const pc = choosePressures(cmpTyre, b.air, b.trackTemp, darkStart, mem);
    const altRh = clamp(setup.rideHeight + Math.round((altWing - setup.wing) * 0.35), 20, 100);
    const pAlt = runProbe(b, {
      setup: { ...setup, wing: altWing, balance: altBal, rideHeight: altRh, gearing: clamp(setup.gearing + (altWing < setup.wing ? 6 : 0), 1, 100), pressureFront: pc.pf, pressureRear: pc.pr },
      tyre: cmpTyre,
      fuel: probeFuel,
      laps: 3,
      engine: useEng,
    });
    if (pAlt && !pAlt.floorHit) {
      left = pAlt.lapsLeft;
      const baseRef = mem.tyres[cmpTyre]?.lap ?? 999;
      const fuelBonus = isLong ? (mem.fuelPerLap - pAlt.fuelPerLap) * 0.7 : 0;
      if (pAlt.avgWarm - fuelBonus < baseRef - 0.18) {
        setup.wing = altWing;
        setup.balance = altBal;
        setup.rideHeight = altRh;
        setup.gearing = estGearing(cls, pAlt.maxV, 8);
        mem.wing = altWing;
        mem.fuelPerLap = pAlt.fuelPerLap;
        mem.tyres[cmpTyre].lap = pAlt.avgWarm;
      }
    }
  }

  // Pick optimal tyre for THIS session!
  const typicalStint = isQuali ? 4 : isSprint ? 10 : mins <= 65 ? (isHyper ? 15 : 26) : 23;
  const finalTyre = isWet ? 'wet' : chooseDryTyre(mem, typicalStint, darkStart, isSprint || isQuali);
  if (mem.tyres[finalTyre] && typeof mem.tyres[finalTyre].bal === 'number') {
    mem.balOffset = clamp((mem.balOffset || 0) + (mem.tyres[finalTyre].bal * 0.75) / 0.2, -18, 18);
    setup.balance = clamp(50 - (setup.wing - 50) * 0.35 + mem.balOffset, 10, 90);
  }
  const pUse = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
  setup.pressureFront = pUse.pf;
  setup.pressureRear = pUse.pr;

  // STEP 5: Final verification run on race setup & tyre (with lead car when starting in traffic!)
  if (!isQuali && canUse(3)) {
    const verLaps = Math.min(4, left - reserve);
    const grid = b.race.grid || 1;
    const classGrid = isHyper ? grid : Math.max(1, grid - 6);
    const testTraffic = !isWet && ((isHyper && classGrid >= 3 && mins <= 65) || (!isHyper && classGrid >= 3));
    const verFuel = isSprint ? clamp(Math.ceil((mins * 60 / (isHyper ? 120 : 134) + 1.5) * (mem.fuelPerLap || 4.5)), 40, 75) : 110;
    const pVer = runProbe(b, {
      setup,
      tyre: finalTyre,
      fuel: verFuel,
      laps: verLaps,
      engine: useEng,
      corner: 83,
      brake: 86,
      exit: 82,
      limits: 35,
      lead: testTraffic ? true : undefined,
    });
    if (pVer) {
      left = pVer.lapsLeft;
      if (pVer.floorHit) setup.rideHeight = clamp(setup.rideHeight + 5, 1, 100);
      mem.fuelPerLap = pVer.fuelPerLap;
      if (!testTraffic) {
        mem.balOffset = clamp((mem.balOffset || 0) + (pVer.avgBal * 0.7) / 0.2, -18, 18);
        setup.balance = clamp(50 - (setup.wing - 50) * 0.35 + mem.balOffset, 10, 90);
        setup.gearing = estGearing(cls, pVer.maxV, 8);
      }
      const verMargin = testTraffic ? (isHyper ? 1.05 : 1.08) : thermal.margin;
      setup.radiator = calcRadiator(pVer.maxTeng, b.air, setup.radiator, peakAir, thermal.target, verMargin);
      setup.brakeDucts = calcBrakeDucts(pVer.maxTbrk, b.air, setup.brakeDucts, targetTbrk);
      mem.tempRef = { tyre: finalTyre, air: b.air, trackTemp: b.trackTemp, Tf: pVer.Tf, Tr: pVer.Tr };
      const np2 = choosePressures(finalTyre, b.air, b.trackTemp, darkStart, mem);
      setup.pressureFront = np2.pf;
      setup.pressureRear = np2.pr;
    }
  }

  if (isQuali) {
    mem.hadQuali = true;
    mem.qWet = isWet;
    mem.qAir = b.air;
  }
  mem.practiceLeft = left;
  mem.setup = { ...setup };
  mem.raceMinutes = mins;
  mem.startHour = b.race.startHour;
  mem.cls = cls;
  mem.pitWork = pitWorkFactor(b.development?.pits ?? development[cls].pits);
  return { setup, tyre: finalTyre };
}

export function qualify(b) {
  const { setup, tyre } = runSessionPractice(b, true);
  const mem = b.memory;
  const fpl = mem.fuelPerLap || (b.class === 'hypercar' ? 4.5 : 4.1);
  const fuel = clamp(Math.ceil(fpl * 6.8), 25, 36);
  setup.brakeBias = optBias(fuel, setup.wing, 0);
  const isBronze = b.class === 'gt3';
  const isHyper = b.class === 'hypercar';
  const corW = isHyper ? COR_W_HYPER : COR_W_GT3;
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
      const w = corW[c];
      const heavyB = HEAVY_BRAKE.includes(c);
      const medB = MED_BRAKE.includes(c);
      const slowE = SLOW_EXIT.includes(c);
      const banker = !s.bestLap;

      let cor, brk, ex, lim = 1;
      if (s.lap === 0 || cold) {
        cor = w > 0 ? Math.round(75 + 3.5 * w) : 75;
        brk = heavyB ? 82 : 75;
        ex = slowE ? 79 : 75;
      } else if (lapDirty) {
        cor = 75; brk = 75; ex = 75; lim = 1;
      } else if (banker) {
        const push = isBronze ? 5.8 : 8.2;
        cor = w > 0 ? Math.round(75 + push * w) : 75;
        brk = heavyB ? (isBronze ? 87 : 91) : medB ? 81 : 75;
        ex = slowE ? (isBronze ? 81 : 84) : 75;
        lim = 1;
      } else {
        const push = isBronze ? 7.2 : 9.8;
        cor = w > 0 ? Math.round(75 + push * w) : 75;
        brk = heavyB ? (isBronze ? 89 : 93) : medB ? 84 : 75;
        ex = slowE ? (isBronze ? 83 : 86) : 75;
        lim = QUALI_LIM_CORNERS.includes(c) ? 40 : 1;
      }
      const hotEng = s.engineTemp >= 106 ? 84 : s.engineTemp >= 105 ? 93 : 100;
      return {
        lift: 0,
        corner: clamp(cor, 1, 96),
        brake: clamp(brk, 1, 96),
        exit: clamp(ex, 1, 94),
        engine: hotEng,
        limits: lim,
        attack: s.classAhead && s.classAhead.gap < 1.5 ? 78 : 50,
        defend: 10,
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
  const { setup, tyre } = runSessionPractice(b, false);
  const mem = b.memory;
  const cls = b.class;
  const isHyper = cls === 'hypercar';
  const mins = b.race.minutes || 60;
  const fpl = mem.fuelPerLap || (isHyper ? 4.5 : 4.1);
  const lapEst = mem.tyres?.[tyre]?.lap || (isHyper ? 123 : 138);
  const estLaps = b.race.laps ? b.race.laps : (mins * 60) / lapEst;

  let fuel;
  if (mins <= 25) {
    // Generous margin so sprint NEVER risks an unplanned final-lap fuel splash
    const margin = isHyper ? 1.45 : 1.55;
    fuel = clamp(Math.ceil((estLaps + margin) * fpl), 30, 110);
  } else if (mins <= 65) {
    const needFull = (estLaps + (isHyper ? 1.35 : 1.55)) * fpl;
    if (needFull <= 120) {
      fuel = clamp(Math.ceil(needFull), 30, 110);
      mem.zeroStopHour = true;
    } else {
      fuel = clamp(Math.ceil(needFull * 0.53), 55, 110);
      mem.zeroStopHour = false;
    }
  } else {
    fuel = 110;
  }

  setup.brakeBias = optBias(fuel, setup.wing, 0);
  const avgWet = (b.wet[0] + b.wet[1] + b.wet[2]) / 3;
  const driver = chooseStartingDriver(b, avgWet > 0.17);
  mem.lastSay = '';
  mem.cleanLap = lapEst;
  mem.engTarget = mins >= 1200 ? 86 : 100;
  mem.lastPitLap = -10;
  mem.startFuel = fuel;
  mem.stuckLaps = 0;

  return { setup, tyre, fuel, driver };
}

function chooseNextDriver(s, isWet) {
  if (!s.crew) return null;
  const crew = s.crew;
  if (s.class === 'hypercar') {
    const mLeft = s.minutesLeft ?? 60;
    const need = d => Math.max(0, d.minimum + 3 - d.minutes);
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
  const needB = Math.max(0, bronze.minimum + 2.5 - bronze.minutes);
  const needS = Math.max(0, silver.minimum + 2.5 - silver.minutes);
  const needP = Math.max(0, pro.minimum + 2.5 - pro.minutes);
  const totalNonProNeed = needB + needS;

  if (mLeft <= totalNonProNeed + 12) {
    if (needB > 0 && needS > 0) {
      if ((isWet || s.dark) && silver.tired < 1.5 && mLeft - needB > 18) return 'silver';
      if (bronze.tired < 1.5) return 'bronze';
      return silver.tired <= bronze.tired ? 'silver' : 'bronze';
    }
    if (needB > 0) return 'bronze';
    if (needS > 0) return 'silver';
  }
  if (needP > 0 && mLeft <= needP + 12) return 'pro';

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
  const mins = mem.raceMinutes || (s.minutesLeft ? s.minutesLeft + s.time / 60 : 60);
  const is24 = mins >= 1200;
  const isSprint = mins <= 25;
  const isLong = mins >= 300;
  const c = s.corner;
  const pWork = mem.pitWork || pitWorkFactor(development[cls].pits);

  if (s.lastLap && s.lastLap > 105 && s.lastLap < 190 && !s.safetyCar && s.lap > (mem.lastPitLap || -10) + 1) {
    mem.cleanLap = mem.cleanLap ? mem.cleanLap * 0.7 + s.lastLap * 0.3 : s.lastLap;
  }
  const lapSec = mem.cleanLap || (isHyper ? 124 : 139);
  const fpl = s.fuelPerLap || mem.fuelPerLap || (isHyper ? 4.5 : 4.1);
  if (s.fuelPerLap) mem.fuelPerLap = s.fuelPerLap;

  if (c === 15) {
    if (!s.safetyCar && s.lap > 2 && s.classAhead && s.classAhead.gap < 0.7) mem.stuckLaps = (mem.stuckLaps || 0) + 1;
    else mem.stuckLaps = 0;
  }

  const rawLapsLeft = s.lapsLeft != null ? s.lapsLeft : (s.minutesLeft * 60) / lapSec;
  const flagMargin = isHyper ? 1.1 : 1.45;
  const fuelLapsLeft = s.lapsLeft != null ? s.lapsLeft : rawLapsLeft + flagMargin;

  // Weather & wetness prediction
  const avgWet = (s.wet[0] + s.wet[1] + s.wet[2]) / 3;
  const maxWet = Math.max(s.wet[0], s.wet[1], s.wet[2]);
  const maxRain = Math.max(s.rain[0], s.rain[1], s.rain[2]);
  const predWet1 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 1.2, lapSec);
  const predWet2 = predictWet(s.wet, s.rain, s.forecast, s.trackTemp, 2.5, lapSec);
  const f5 = s.forecast && s.forecast[0] ? s.forecast[0] : { mm: 0, chance: 0 };
  const f10 = s.forecast && s.forecast[1] ? s.forecast[1] : f5;

  const onWet = s.tyres.kind === 'wet';
  const maxWear = Math.max(...s.tyres.wear);
  const rangeLaps = s.fuel / fpl;
  const curWearRate = s.tyres.laps >= 2 ? maxWear / s.tyres.laps : (mem.tyres?.[s.tyres.kind]?.wearPerLap || (s.tyres.kind === 'soft' ? 2.6 : 1.5));

  // --- PIT DECISION (only up to corner 15, Bus Stop) ---
  let pit = null;
  let pitReason = '';

  const wantWet = onWet
    ? !(avgWet <= 0.16 && predWet1 <= 0.15 && maxRain < 0.12 && f5.mm < 0.35)
    : ((avgWet >= 0.19 || predWet1 >= 0.21) && (predWet2 >= 0.17 || maxRain >= 0.35 || avgWet >= 0.23));

  const expWet = 0.5 * predWet1 + 0.5 * predWet2;
  const weatherGainPerLap = wrongTyrePenaltyPerLap(onWet, expWet);
  const weatherPitCost = s.safetyCar ? 18 : 32;
  const wetBurnDanger = onWet && avgWet < 0.12 && maxWear > 35;
  const wrongTyre = (onWet !== wantWet) && rawLapsLeft >= 2.0 && (weatherGainPerLap * rawLapsLeft > weatherPitCost || wetBurnDanger || rawLapsLeft > 8);

  const needFuelNow = rangeLaps < 1.35 && rangeLaps < fuelLapsLeft - 0.1;
  const needTyreNow = (maxWear >= 74 || (onWet && maxWear >= 64)) && rawLapsLeft > 3.2;
  const canFinishFuel = rangeLaps >= fuelLapsLeft + 0.15;
  const canFinishTyres = maxWear + curWearRate * rawLapsLeft <= 79;

  // Driver mandatory time / fatigue check
  let driverMustPit = false;
  let driverWantSwap = false;
  let nextDriver = null;
  if (s.crew) {
    nextDriver = chooseNextDriver(s, wantWet);
    const curDrv = s.crew.find(d => d.name === s.driver);
    const otherNeed = s.crew.filter(d => d.name !== s.driver).reduce((acc, d) => acc + Math.max(0, d.minimum + 2.5 - d.minutes), 0);
    if (s.minutesLeft != null && s.minutesLeft <= otherNeed + 5 && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    if (curDrv && curDrv.tired >= 1.92 && rawLapsLeft > 4.5 && nextDriver !== s.driver) {
      driverMustPit = true;
    }
    if (cls === 'gt3' && s.driver === 'bronze' && curDrv && curDrv.minutes >= curDrv.minimum + 1 && nextDriver !== 'bronze' && rawLapsLeft > 7) {
      if (s.fuel < 55 || maxWear > 45 || wantWet || s.dark) driverWantSwap = true;
    }
  }

  const needRepair = (s.damage >= 18 || s.floor >= 14) && rawLapsLeft > 8 && (s.damage * 14 * rawLapsLeft > (s.damage * 140 + 4) * pWork + 28);

  const hoursElapsed = Math.max(0.1, s.time / 3600);
  const hoursLeft = s.minutesLeft != null ? s.minutesLeft / 60 : (rawLapsLeft * lapSec) / 3600;
  const padRateHr = (100 - s.pads) / hoursElapsed;
  const padsAtFinish = s.pads - padRateHr * hoursLeft;
  const needPadsEventually = is24 && padsAtFinish < 16 && s.time > 3600;
  const needPadsNow = needPadsEventually && s.pads < 19 && rawLapsLeft > 12;

  const rainImminent = !onWet && !wantWet && ((f5.mm > 0.8 && f5.chance >= 65) || (f10.mm > 1.5 && f10.chance >= 70));

  const willNeedStop = !canFinishFuel || !canFinishTyres || (s.crew && (driverMustPit || (cls === 'gt3' && s.crew.some(d => d.name !== s.driver && d.minutes < d.minimum + 2)))) || needPadsEventually;
  const scWorthFuel = !canFinishFuel && s.fuel < 68 && !(rainImminent && s.fuel > 24);
  const scWorthTyre = !canFinishTyres && maxWear >= 46 && !(rainImminent && maxWear < 64 && s.fuel > 24);
  const scWorthPads = needPadsEventually && s.pads < 40;
  const scWorthDamage = (s.damage >= 16 || s.floor >= 12) && rawLapsLeft > 6;
  const scOpportunity = s.safetyCar && willNeedStop && rawLapsLeft > 4.0 && (wrongTyre || scWorthFuel || scWorthTyre || scWorthPads || scWorthDamage);

  const undercut = !s.safetyCar && !isSprint && !canFinishFuel && !rainImminent && (mem.stuckLaps >= 2) && rawLapsLeft > 7 && (rangeLaps < 4.5 || maxWear > 62) && s.fuel < 55;

  if (c <= 15 && (wrongTyre || needFuelNow || needTyreNow || driverMustPit || driverWantSwap || needRepair || needPadsNow || scOpportunity || undercut)) {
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
        const remMin = nd ? Math.max(0, nd.minimum + 2 - nd.minutes) : 0;
        if (remMin >= 30 && remMin <= 56) {
          const stintFuel = ((remMin + 2) * 60 / lapSec) * fpl;
          targetAfter = clamp(stintFuel, 55, 110);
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
    const futureDark = s.dark || ((mem.startHour + s.time / 3600 + 0.5) % 24 < 6.5) || ((mem.startHour + s.time / 3600 + 0.5) % 24 > 20.5);
    const wantTyre = useWetTyre ? 'wet' : chooseDryTyre(mem, nextStintLaps, futureDark, false);

    let changeTyre = null;
    if (wrongTyre || earlyDrySwitch || earlyWetSwitch || onWet !== (wantTyre === 'wet')) {
      changeTyre = wantTyre;
    } else if (s.tyres.kind !== wantTyre && nextStintLaps > 10) {
      changeTyre = wantTyre;
    } else {
      const projectedWear = maxWear + curWearRate * nextStintLaps;
      const drop = mem.dropEst || 1.55;
      const keepLoss = nextStintLaps * (maxWear / 100) * 0.055 * drop * 65;
      const changeCost = 13 * pWork + (futureDark ? 5.5 : 3.5);
      if (projectedWear > 72 || keepLoss > changeCost) {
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
    const doRepair = (s.damage >= 12 || s.floor >= 10) && rawLapsLeft > 6;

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

    if (c === 15) mem.lastPitLap = s.lap;
  }

  // --- PROGRESSIVE FUEL SAVING (LIFT & COAST) ---
  let lift = 0;
  let fuelSaveSay = '';
  const fuelNeedFinish = (fuelLapsLeft + 0.3) * fpl;
  const deficit = fuelNeedFinish - s.fuel;

  const tyresCanFinish = !wrongTyre && (maxWear + curWearRate * rawLapsLeft <= 79);
  if (!pit && !s.safetyCar && deficit > 0.2 && deficit < 12.5 && rawLapsLeft > 1.5 && rawLapsLeft < 32 && tyresCanFinish) {
    const savePerLap = deficit / Math.max(1, rawLapsLeft);
    if (savePerLap < 0.16) {
      if (LIFT_FAST.includes(c)) lift = clamp(Math.round(savePerLap * 400), 25, 85);
      fuelSaveSay = 'Light lift and coast to skip a stop';
    } else if (savePerLap < 0.55) {
      if (LIFT_ALL.includes(c)) lift = clamp(Math.round(savePerLap * 270), 35, 165);
      fuelSaveSay = 'Lift and coast to skip a stop';
    }
  }
  if (rangeLaps < 1.15 && !pit) {
    lift = LIFT_ALL.includes(c) ? 260 : 120;
    fuelSaveSay = 'Emergency fuel save';
  }

  // --- ENGINE CONTROL (Thermal + 24h closed-loop health) ---
  let eng = 100;
  if (is24) {
    const frac = clamp(s.time / 86400, 0, 0.999);
    let baseE = 86;
    if (s.time > 3600) {
      const worn = Math.max(0.5, 100 - s.engineHealth);
      const remBudget = Math.max(0.5, s.engineHealth - 64.5);
      const remFrac = Math.max(0.02, 1 - frac);
      const curRate = worn / frac;
      const allowRate = remBudget / remFrac;
      const ratio = allowRate / curRate;
      const prev = mem.engTarget || 86;
      baseE = clamp(prev * (0.7 + 0.3 * Math.pow(ratio, 0.35)), 70, 96);
      mem.engTarget = baseE;
    }
    eng = clamp(Math.round(baseE + (POWER_SEG.includes(c) ? 3 : -3)), 65, 98);
  }
  if (s.engineTemp >= 107) eng = Math.min(eng, 76);
  else if (s.engineTemp >= 106) eng = Math.min(eng, 86);
  else if (is24 && s.engineTemp >= 105) eng = Math.min(eng, 90);
  if (rangeLaps < 1.1 && !pit) eng = Math.min(eng, 55);

  // --- PER-CORNER PACE (Lagrange-weighted corner, brake, exit, limits) ---
  const flat = FLAT_CORNERS.includes(c);
  const heavyB = HEAVY_BRAKE.includes(c);
  const medB = MED_BRAKE.includes(c);
  const slowE = SLOW_EXIT.includes(c);
  const corW = (isHyper ? COR_W_HYPER : COR_W_GT3)[c];

  const minT = Math.min(...s.tyres.temp);
  const bestT = TYRE_BEST[s.tyres.kind] || 84;
  const coldFactor = Math.max(0, bestT - 28 - minT) / 40;
  const baldFactor = Math.max(0, maxWear - 76) / 20;
  const slickWet = onWet ? avgWet * 0.35 : avgWet * 2.2;
  const curDrvObj = s.crew ? s.crew.find(d => d.name === s.driver) : null;
  const drvSlips = curDrvObj ? curDrvObj.mistakes : 1;
  const tiredMult = curDrvObj ? 1 + 0.5 * Math.max(0, curDrvObj.tired - 2) : 1;
  const riskMult = drvSlips * tiredMult * (1 + 1.6 * coldFactor + 1.6 * baldFactor + slickWet + (s.dark ? 0.25 : 0) + 0.06 * Math.abs(s.balance));

  const riskScale = Math.pow(Math.max(1, riskMult), -0.37);
  // Zero-DNF sweet spot, concentrated on highest-gain corners via Lagrange weights!
  const baseCorPush = isSprint ? 6.6 : mins <= 65 ? 5.8 : is24 ? 4.4 : 5.0;
  const baseBrkPush = isSprint ? 15 : mins <= 65 ? 13.5 : is24 ? 10 : 12;
  const baseExPush = isSprint ? 9.5 : mins <= 65 ? 8.5 : is24 ? 6.5 : 7.5;
  const brakeHotPen = Math.max(s.brakeTemp[0], s.brakeTemp[1]) > 640 ? 5 : 0;

  let cor, brk, ex;
  if (s.safetyCar) {
    cor = 75; brk = 75; ex = 75;
  } else if (!onWet && maxWet > 0.22) {
    cor = 72; brk = 72; ex = 72;
  } else {
    cor = flat ? 75 : Math.round(75 + baseCorPush * corW * riskScale);
    brk = heavyB ? Math.round(75 + Math.max(0, baseBrkPush - brakeHotPen) * riskScale) : medB ? Math.round(75 + baseBrkPush * 0.5 * riskScale) : 75;
    ex = slowE ? Math.round(75 + baseExPush * riskScale) : 75;
    if (s.tyres.laps === 0 && coldFactor > 0.25) {
      cor = Math.min(cor, 77);
      brk = Math.min(brk, 79);
      ex = Math.min(ex, 77);
    }
  }

  // Analytically optimal per-corner track limits
  let limits = 1;
  if (!s.safetyCar && !flat) {
    const baseLim = (isHyper ? LIM_HYPER : LIM_GT3)[c];
    if (baseLim > 1) {
      const wMod = s.warnings % 4;
      const pressured = s.behind && s.behind.gap < 0.5 ? 1 : 0;
      const wetDiv = Math.sqrt(1 + 0.4 * pressured + 0.5 * avgWet);
      if (isSprint) {
        limits = wMod < 3 ? clamp(Math.round((baseLim * 1.75) / wetDiv), 1, 72) : 1;
      } else if (wMod === 3 && rawLapsLeft < 20) {
        limits = 1;
      } else {
        limits = clamp(Math.round(baseLim / wetDiv), 1, 45);
      }
    }
  }

  // --- ATTACK / DEFEND / LINE ---
  let attack = 50, defend = 12, line = 48;
  const passingCorner = c === 0 || c === 3 || c === 6 || c === 9 || c === 15;
  const medPass = c === 8 || c === 11;

  const lappingAhead = s.ahead && s.ahead.gap < 1.5 && ((isHyper && s.ahead.class !== 'hypercar') || s.ahead.lap < s.lap);
  if (lappingAhead) {
    attack = 100;
  } else if (s.classAhead && s.classAhead.gap < 1.3) {
    const desperate = (isSprint || rawLapsLeft < 3) && s.classAhead.gap < 0.7;
    if (passingCorner) attack = desperate ? 84 : 78;
    else if (medPass) attack = desperate ? 72 : 58;
    else attack = 35;
  }

  if (s.classBehind && s.classBehind.gap < 0.85 && (passingCorner || medPass)) {
    if (isSprint || rawLapsLeft < 6) defend = 78;
    else if (!isLong || rawLapsLeft < 18) defend = 45;
    else defend = 15;
  }

  // --- VIEWER COMMENTARY (`say`) ---
  let say = mem.lastSay || 'Running to plan';
  if (pit && pitReason) say = pitReason;
  else if (s.safetyCar) say = 'Holding station behind safety car';
  else if (fuelSaveSay) say = fuelSaveSay;
  else if (s.engineTemp >= 106) say = 'Cooling the engine';
  else if (!onWet && maxWet > 0.22) say = 'Surviving on slicks in the rain';
  else if (s.classAhead && s.classAhead.gap < 0.8) say = `Attacking ${s.classAhead.name}`;
  else if (s.classBehind && s.classBehind.gap < 0.7 && defend >= 45) say = `Defending from ${s.classBehind.name}`;
  else if (s.tyres.laps === 0 && s.stops > 0) say = 'Warming fresh tyres';
  else if (isSprint && s.warnings >= 3) say = 'Clean lines on three warnings';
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
