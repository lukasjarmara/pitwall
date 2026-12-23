export const name = 'Apex Strategist';

const FLAT_OUT = new Set([1, 13, 14]);
const HEAVY_BRAKE = new Set([0, 3, 6, 9, 15]);
const SLOW_EXIT = new Set([0, 4, 6, 16]);
const CHEAP_LIFT = new Set([2, 3, 6, 9, 11, 12]);
const PASS_CORNERS = new Set([0, 3, 6, 8, 9, 15]);
const TYRE_BEST = { soft: 84, medium: 91, hard: 98, wet: 62 };

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

function optimalBias(fuel, wing) {
  return clamp(52 + (fuel / 110 - 0.5) * 14 - (wing - 50) * 0.16, 1, 100);
}

function targetPressures(tyre, air, trackTemp, isHyper) {
  if (tyre === 'wet') {
    const adj = clamp((air - 16) * 0.4, -4, 4);
    return {
      pressureFront: Math.round(clamp(75 + adj, 65, 86)),
      pressureRear: Math.round(clamp(73 + adj, 63, 84)),
    };
  }
  const baseF = tyre === 'soft' ? 54 : tyre === 'medium' ? 49 : 44;
  const baseR = tyre === 'soft' ? 50 : tyre === 'medium' ? 45 : 40;
  const tempRef = isHyper ? 26 : 24;
  const adj = clamp((trackTemp - tempRef) * 0.35 + (air - 20) * 0.25, -8, 8);
  return {
    pressureFront: Math.round(clamp(baseF + adj, 30, 72)),
    pressureRear: Math.round(clamp(baseR + adj, 25, 68)),
  };
}

export function prepare(b) {
  const isHyper = b.class === 'hypercar';
  const typLap = b.classes[b.class].typicalLap;
  const mins = b.race.minutes ?? (b.race.laps * typLap / 60);
  const isSprint = mins <= 30;
  const isHour = mins > 30 && mins <= 90;
  const isSix = mins > 90 && mins <= 450;
  const isDay = mins > 450;

  const avgWet0 = (b.wet[0] + b.wet[1] + b.wet[2]) / 3;
  const fc5 = b.forecast && b.forecast[0] ? b.forecast[0] : { chance: 0, mm: 0, air: b.air };

  const startWet = avgWet0 >= 0.14 || (avgWet0 >= 0.10 && fc5.mm >= 1.0 && fc5.chance >= 60);
  const tyre = startWet ? 'wet' : 'soft';

  // Peak air temperature from current + forecast
  let peakAir = b.air;
  if (b.forecast) {
    for (let i = 0; i < b.forecast.length; i++) {
      if (b.forecast[i].minutes <= mins + 10 && b.forecast[i].air > peakAir) {
        peakAir = b.forecast[i].air;
      }
    }
  }
  if (isDay) peakAir = Math.max(peakAir, b.air + 4, 25);

  // Estimate starting fuel
  const estLap = startWet ? (isHyper ? 131 : 145) : (isHyper ? 121.8 : 136.2);
  const estFpl = isHyper ? 4.68 : 4.22;
  let fuel = 110;
  if (isSprint) {
    const estLaps = Math.ceil((mins * 60 + 135) / estLap);
    fuel = clamp(Math.ceil(estLaps * estFpl + 3.5), 30, 110);
  } else if (b.race.laps) {
    fuel = clamp(Math.ceil((b.race.laps + 1.2) * estFpl), 25, 110);
  }

  const wing = isHyper ? 65 : (isSprint ? 68 : 65);
  const gearing = isHyper ? 10 : 30;
  // Stiff springs on Hypercar allow low rideHeight (68) with high aero and minimal/zero floor wear
  const stiffness = isHyper ? 92 : 80;
  const rideHeight = isHyper ? 70 : (isSprint ? 81 : 83);
  const balance = Math.round(clamp(50 - (wing - 50) * 0.35, 1, 100));
  const brakeDucts = isDay ? (isHyper ? 40 : 42) : (isHyper ? 24 : 28);
  const radiator = Math.round(clamp((isHyper ? 40 : 48) + (peakAir - 22) * 1.9, 20, 72));
  const press = targetPressures(tyre, b.air, b.trackTemp, isHyper);

  const setup = {
    wing,
    gearing,
    brakeBias: optimalBias(fuel, wing),
    balance,
    stiffness,
    rideHeight,
    pressureFront: press.pressureFront,
    pressureRear: press.pressureRear,
    radiator,
    brakeDucts,
  };

  // Verify cooling & fuel consumption in a single short practice run
  if (typeof b.practice === 'function') {
    const testFuel = isSprint ? fuel : 110;
    const testEng = isDay ? 91 : 100;
    const testCtl = { lift: 0, brake: 75, corner: 80, exit: 80, engine: testEng, limits: 1, attack: 50, defend: 1 };

    const res = b.practice({ setup, tyre: 'soft', fuel: testFuel, controls: testCtl, laps: 4, air: peakAir, wet: 0 });
    if (res) {
      if (res.floor > 0) {
        setup.rideHeight = Math.min(100, setup.rideHeight + 4);
      }

      if (res.engineTemp > 101) {
        setup.radiator = Math.round(clamp(setup.radiator + (res.engineTemp - 100) * 3.5, 20, 85));
      } else if (res.engineTemp < 96) {
        setup.radiator = Math.round(clamp(setup.radiator - (97 - res.engineTemp) * 2.5, 16, 85));
      }

      const maxBrk = res.brakeTemp ? Math.max(res.brakeTemp[0], res.brakeTemp[1]) : 550;
      const brkTarget = isDay ? 545 : 620;
      if (maxBrk > brkTarget) {
        setup.brakeDucts = Math.round(clamp(setup.brakeDucts + (maxBrk - brkTarget) * 0.25, 15, 75));
      }

      b.memory.practicedFpl = res.fuelPerLap;
    }
  }

  b.memory.totalMins = mins;
  b.memory.isSprint = isSprint;
  b.memory.isHour = isHour;
  b.memory.isSix = isSix;
  b.memory.isDay = isDay;
  b.memory.isHyper = isHyper;
  b.memory.lastSay = '';
  b.memory.lastScPitLap = -10;

  return { setup, tyre, fuel };
}

export function drive(s) {
  const m = s.memory;
  const isHyper = m.isHyper ?? (s.class === 'hypercar');
  const totalMins = m.totalMins ?? (s.minutesLeft != null ? s.minutesLeft : 60);
  const isSprint = m.isSprint ?? (totalMins <= 30);
  const isSix = m.isSix ?? (totalMins > 90 && totalMins <= 450);
  const isDay = m.isDay ?? (totalMins > 450);
  const corner = s.corner;

  const avgWet = (s.wet[0] + s.wet[1] + s.wet[2]) / 3;
  const maxWet = Math.max(s.wet[0], s.wet[1], s.wet[2]);
  const avgRain = (s.rain[0] + s.rain[1] + s.rain[2]) / 3;
  const maxRain = Math.max(s.rain[0], s.rain[1], s.rain[2]);
  const onWet = s.tyres.kind === 'wet';
  const maxWear = Math.max(s.tyres.wear[0], s.tyres.wear[1], s.tyres.wear[2], s.tyres.wear[3]);
  const minTemp = Math.min(s.tyres.temp[0], s.tyres.temp[1], s.tyres.temp[2], s.tyres.temp[3]);
  const bestTemp = TYRE_BEST[s.tyres.kind] || 84;

  const defaultFpl = m.practicedFpl ?? (isHyper ? 4.65 : 4.20);
  const fpl = s.fuelPerLap ? s.fuelPerLap : defaultFpl;
  const estLap = s.lastLap ?? (onWet ? (isHyper ? 132 : 146) : (isHyper ? 122.0 : 136.5));

  let lapsLeft;
  if (s.lapsLeft != null) {
    lapsLeft = s.lapsLeft;
  } else {
    // Leader triggers chequered flag at duration + up to 1 hypercar lap;
    // non-leaders then complete their current lap after the flag.
    const flagPad = isHyper ? 125 : 210;
    lapsLeft = (s.minutesLeft * 60 + flagPad) / estLap;
  }
  const fuelRange = s.fuel / Math.max(2.5, fpl);

  const fc5 = s.forecast && s.forecast[0] ? s.forecast[0] : { chance: 0, mm: 0 };

  // Dynamic brakeBias (free every corner)
  let brakeBias = optimalBias(s.fuel, s.setup.wing);
  if (s.brakeTemp[0] > 635 && s.brakeTemp[1] < 580) brakeBias = clamp(brakeBias - 3, 1, 100);
  else if (s.brakeTemp[1] > 635 && s.brakeTemp[0] < 580) brakeBias = clamp(brakeBias + 3, 1, 100);

  // --- WET / DRY TYRE DECISION ---
  const dryingFast = avgRain < 0.05 && fc5.mm < 0.2;
  let wantWet;
  if (onWet) {
    wantWet = avgWet > 0.13 && !(dryingFast && avgWet <= 0.16);
    if (!wantWet && (avgRain >= 0.2 || (fc5.mm >= 0.6 && fc5.chance >= 55))) wantWet = true;
  } else {
    wantWet =
      (avgWet >= 0.145 && (avgRain >= 0.12 || avgWet >= 0.22)) ||
      (avgWet >= 0.105 && maxRain >= 1.2);
  }

  const wrongTyre = (wantWet !== onWet) && lapsLeft > 2.2;
  const mustFuel = fuelRange < 1.45 && (fuelRange < lapsLeft - 0.10 || s.fuel < fpl * 1.25);
  const mustWear = maxWear >= 71 && lapsLeft > 2.2;
  // Break-even for dedicated repair stop (~37s + 1.5*dmg) vs pace loss (~0.15*dmg s/lap)
  const heavyDamage = s.damage >= 35 && lapsLeft * (s.damage * 0.15) > 37 + s.damage * 1.5;
  const needPads = s.pads < 18 && lapsLeft > 12;

  // Safety car stop logic:
  // - In short races (lapsLeft <= 32), only pit under SC if it does NOT add an extra stop!
  // - In long endurance races (lapsLeft > 32), harvest cheap SC stops once >= ~45% of tank or tyres used.
  const totalFuelRem = Math.max(0, (lapsLeft + 0.65) * fpl);
  const tankUsable = 110 - fpl * 1.1;
  const stopsWithout = totalFuelRem <= s.fuel ? 0 : Math.ceil((totalFuelRem - s.fuel) / tankUsable);
  const stopsWithNow = 1 + (totalFuelRem <= 110 ? 0 : Math.ceil((totalFuelRem - 110) / tankUsable));
  const wearPerLap = onWet ? 1.2 : (isHyper ? 1.95 : 2.05);
  const projWearRem = maxWear + lapsLeft * wearPerLap;

  let scFuelGood = false;
  if (lapsLeft <= 32) {
    scFuelGood = stopsWithout > 0 && stopsWithNow <= stopsWithout && (110 - s.fuel >= 20 || totalFuelRem - s.fuel >= 15);
  } else {
    scFuelGood = s.fuel < 74;
  }
  const scWearGood = projWearRem > 72 && maxWear > 36 && lapsLeft > 8;
  const scStop =
    s.safetyCar &&
    lapsLeft > 3 &&
    s.lap - (m.lastScPitLap ?? -10) >= 3 &&
    (wrongTyre || scFuelGood || scWearGood || (s.damage >= 10 && lapsLeft > 6));

  // --- PIT EXECUTION (at corner 14-15 only) ---
  let pit = null;
  let pitReason = '';

  if (corner >= 14 && corner <= 15) {
    if (wrongTyre || mustFuel || mustWear || heavyDamage || needPads || scStop) {
      const targetTyre = wantWet ? 'wet' : 'soft';
      const lapsToFill = lapsLeft + 0.80;
      const fuelToFinish = Math.max(0, lapsToFill * fpl - s.fuel);
      const fillFuel = clamp(fuelToFinish, 0, 110 - s.fuel);

      const fuelAfter = s.fuel + fillFuel;
      const nextStintLaps = Math.min(lapsLeft, fuelAfter / Math.max(2.5, fpl));

      let changeTyre = null;
      if (targetTyre !== s.tyres.kind) {
        changeTyre = targetTyre;
      } else if (mustWear) {
        changeTyre = targetTyre;
      } else if (targetTyre === 'wet') {
        if (maxWear + nextStintLaps * 1.3 > 68) changeTyre = 'wet';
      } else {
        const nextWearEnd = maxWear + nextStintLaps * (isHyper ? 1.95 : 2.05);
        const estLossSec = 0.033 * maxWear * nextStintLaps;
        if (nextWearEnd > 70 || estLossSec > 13.5) {
          changeTyre = 'soft';
        }
      }

      // Break-even for repair during an existing stop (~4s + 1.5*dmg) vs pace loss (~0.15*dmg s/lap)
      const repairWorth = s.damage >= 12 && lapsLeft * (s.damage * 0.15) > 6 + s.damage * 1.5;
      const repair = repairWorth || (s.safetyCar && s.damage >= 10 && lapsLeft > 10) || (s.floor >= 5 && lapsLeft > 12);
      const pads = s.pads < 20 && lapsLeft > 12;

      const fuelReq = fillFuel > 0.8 ? Math.ceil(fillFuel) : 0;

      if (fuelReq > 0 || changeTyre || repair || pads) {
        const pitSetup = {};
        if (changeTyre) {
          const pr = targetPressures(changeTyre, s.air, s.trackTemp, isHyper);
          pitSetup.pressureFront = pr.pressureFront;
          pitSetup.pressureRear = pr.pressureRear;
        }

        pit = {
          fuel: fuelReq,
          tyre: changeTyre,
          repair,
          pads,
          setup: Object.keys(pitSetup).length ? pitSetup : undefined,
        };

        if (s.safetyCar && corner === 15) m.lastScPitLap = s.lap;

        if (wrongTyre) pitReason = wantWet ? 'Rain arriving, boxing for wets' : 'Track drying, switching to softs';
        else if (scStop) pitReason = 'Cheap stop under the safety car';
        else if (heavyDamage) pitReason = 'Boxing to repair damage';
        else if (mustWear) pitReason = 'Tyres worn, pitting for fresh rubber';
        else pitReason = 'Scheduled fuel stop';
      }
    }
  }

  // --- ENGINE POWER ---
  let engine = 100;
  let say = pitReason;

  if (s.safetyCar) {
    engine = 35;
    if (!say) say = 'Saving fuel behind the safety car';
  } else if (isDay) {
    // Closed-loop 24h engine health management: aim to finish at ~64% health (above 62% cliff)
    const fracDone = clamp(1 - (s.minutesLeft ?? 0) / Math.max(1, totalMins), 0, 1);
    const targetHealth = 100 - 36.0 * fracDone;
    const diff = s.engineHealth - targetHealth;
    if (s.engineHealth <= 63) engine = 50;
    else if (diff >= 2.0) engine = 95;
    else if (diff >= 0.5) engine = 92;
    else if (diff >= -1.0) engine = 88;
    else if (diff >= -2.5) engine = 82;
    else engine = 74;
  }

  if (s.engineTemp >= 105) {
    engine = Math.min(engine, 72);
    if (!say) say = 'Cooling the engine';
  } else if (s.engineTemp >= 104) {
    engine = Math.min(engine, 86);
  }

  // --- FUEL SAVING (LIFT & COAST) ---
  let lift = 0;
  if (s.safetyCar) {
    lift = 100;
  } else {
    const needFuel = (lapsLeft + 0.75) * fpl;
    const deficit = needFuel - s.fuel;
    const tyresWillLast = projWearRem < 73;

    if (deficit > 0 && deficit < 15.0 && lapsLeft > 1.0 && lapsLeft < 30 && tyresWillLast && !wrongTyre) {
      const savePerLap = deficit / Math.max(1, lapsLeft);
      if (savePerLap <= 0.72) {
        const baseLift = clamp(savePerLap / 0.0068, 15, 160);
        lift = CHEAP_LIFT.has(corner) ? Math.round(baseLift * 1.25) : Math.round(baseLift * 0.75);
        if (!say) say = 'Lifting and coasting to skip a stop';
      }
    }

    if ((s.fuel < fpl * 1.25 || (s.minutesLeft === 0 && s.fuel < fpl * 1.35)) && corner !== 15 && !pit) {
      lift = Math.max(lift, 260);
      engine = Math.min(engine, 50);
      if (!say) say = 'Conserving fuel to reach the finish';
    }
  }

  // --- PACE CONTROLS (CORNER, BRAKE, EXIT) ---
  const cold = minTemp < bestTemp - 24 || s.tyres.laps === 0;
  const bald = maxWear > 68;
  const slickWet = !onWet && maxWet > 0.09;
  const closeFight = (s.classAhead && s.classAhead.gap < 0.7) || (s.classBehind && s.classBehind.gap < 0.7);

  let cVal = isSprint ? 81 : (isDay ? 78 : 80);
  let bVal = HEAVY_BRAKE.has(corner) ? 77 : 75;
  let eVal = SLOW_EXIT.has(corner) ? (isSprint ? 82 : 80) : 75;

  if (FLAT_OUT.has(corner) || s.safetyCar) {
    cVal = 75;
    bVal = 75;
    eVal = 75;
  } else {
    if (s.dark) { cVal = Math.min(cVal, 78); eVal = Math.min(eVal, 78); bVal = 75; }
    if (onWet && avgWet > 0.25) { cVal = Math.min(cVal, 77); eVal = Math.min(eVal, 77); bVal = 75; }
    if (closeFight) { cVal = Math.min(cVal, 78); bVal = 75; }
    if (cold || bald || slickWet) {
      cVal = slickWet && avgWet > 0.25 ? 72 : 75;
      bVal = 75;
      eVal = 75;
      if (!say && slickWet && avgWet > 0.14) say = 'Careful on slicks in the damp';
      if (!say && cold && s.tyres.laps === 0) say = 'Warming up fresh tyres';
    }
  }

  // --- TRACK LIMITS ---
  // Every 4th warning is a 10s penalty. Use free allowance, then drop to 1!
  const freeWarn = 3 - (s.warnings % 4);
  let limits = 1;
  if (!FLAT_OUT.has(corner) && !s.safetyCar && freeWarn > 0 && !slickWet) {
    if (lapsLeft <= 12) {
      limits = freeWarn === 3 ? 60 : freeWarn === 2 ? 48 : 34;
    } else if (lapsLeft <= 32) {
      limits = freeWarn === 3 ? 46 : freeWarn === 2 ? 35 : 24;
    } else {
      limits = freeWarn === 3 ? 32 : freeWarn === 2 ? 24 : 16;
    }
    if (avgWet > 0.15) limits = Math.round(limits * 0.8);
  }

  // --- ATTACK & DEFEND ---
  let attack = 50;
  let defend = 1;

  if (!s.safetyCar) {
    if (s.classAhead && s.classAhead.gap < 1.8 && !s.classAhead.inPit) {
      if (PASS_CORNERS.has(corner)) {
        attack = (slickWet || s.damage > 20) ? 55 : 78;
      } else if (corner === 11) {
        attack = 62;
      } else {
        attack = 35;
      }
      if (!say && s.classAhead.gap < 0.9) say = 'Attacking ' + s.classAhead.name;
    }

    if (s.classBehind && s.classBehind.gap < 1.1 && !s.classBehind.inPit) {
      const lateRace = lapsLeft <= (isSprint ? 4 : 8);
      if (lateRace) {
        defend = PASS_CORNERS.has(corner) ? 68 : 40;
      } else if (PASS_CORNERS.has(corner)) {
        defend = 35;
      } else {
        defend = 10;
      }
      if (!say && lateRace && s.classBehind.gap < 0.7) say = 'Defending from ' + s.classBehind.name;
    }
  }

  if (!say) {
    if (onWet) say = 'Pushing on wet tyres';
    else if (isDay) say = 'Managing endurance pace';
    else say = 'Pushing on softs';
  }

  const out = {
    lift,
    brake: bVal,
    corner: cVal,
    exit: eVal,
    engine,
    limits,
    attack,
    defend,
    brakeBias,
    pit,
  };
  if (say !== m.lastSay) {
    out.say = say;
    m.lastSay = say;
  }
  return out;
}
