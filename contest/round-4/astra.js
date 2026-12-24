export const name = 'Ardennes'
export const development = {
  hypercar: { aero: 58, engine: 10, tyres: 4, cooling: 14, fuel: 14 },
  gt3: { aero: 48, engine: 6, tyres: 4, fuel: 10, cooling: 32 }
}

const mean = a => a.reduce((x, y) => x + y, 0) / a.length
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const sq = x => x * x
const median = a => [...a].sort((a, b) => a-b)[Math.floor(a.length / 2)]
const ambient = s => .45 * s.air + .55 * s.trackTemp
const water = s => mean(s.wet)
const nominal = { soft: 84, medium: 91, hard: 98, wet: 62 }
const dry = ['soft', 'medium', 'hard']
const bias = s => 52 + 14 * (s.fuel / 110 - .5) - .16 * (s.setup.wing - 50)

// Work in distance steps. First brake backwards from each speed limit,
// then accelerate forwards through the resulting envelope. This estimates
// differences between setups, leaving absolute times to practice.
function survey(b, m) {
  const { corners, map, length, pit } = b.track
  const { sqrt, min, max, abs, sign, round } = Math
  const turnCount = corners.length, points = map.curve.length, ds = map.step
  const hyper = m.hyper, short = b.race.minutes <= 60
  const mass = (hyper ? 1110 : 1385) + (short ? 34 : 43)
  const motor = hyper ? 497000 : 399000
  const limit = new Float64Array(points), k = new Float64Array(points)
  const bank = new Float64Array(points), grade = new Float64Array(points)
  const seg = new Int32Array(points), out = new Int32Array(points)
  const turns = corners.map((c, i) => {
    const prev = corners[(i+turnCount-1)%turnCount]
    const from = (round(prev.end/ds)+1)%points, end = round(c.end/ds)
    const apex = round(c.apex/ds)
    let dip = 0
    for (let j = round(c.start/ds); j <= end; j++) dip = max(dip, map.dip[j])
    for (let j = from; j !== (end+1)%points; j = (j+1)%points) {
      seg[j] = i
      out[j] = j >= apex && j <= end ? i : (i+turnCount-1)%turnCount
      k[j] = abs(map.curve[j])+1e-6
      bank[j] = -sign(map.curve[j])*map.bank[j]*.0157
      grade[j] = map.slope[j]*9.81
    }
    const drop = max(0, c.entrySpeed-c.cornerSpeed)
    return {from, end, dip, drop, speed: c.cornerSpeed, passing: c.passing, safe: c.cornerSpeed < 90,
      metresToLine: (points-from)*ds, size: ((end+1+points-from)%points)*ds}
  })
  const v = new Float64Array(points), energy = new Float64Array(points)
  function lap({wing, gearing, rideHeight, stiffness}, change = -1, lever = '') {
    const w = wing/100, st = stiffness/100, rh = rideHeight/100
    const drag = .58*(hyper ? .929: .96)*(.99+.30*w+.36*w**2.4+.035*rh)/mass
    const down = .58*(hyper ? 1.32: 1)*(2.05+1.95*w**.8)*(1.02+.13*(.6-rh))*(.97+.05*st)/mass
    const mu = (hyper ? 1.66: 1.6)*(.975-.022*st**1.5)
    const top = ((hyper ? 294: 246)+.46*gearing)/3.6
    let ahead = 100
    for (let z = points+min(points-1, 95); z >= 0; z--) {
      const j = z%points, special = seg[j] === change
      const curve = k[j]*(special && lever === 'corner' ? 1.06: 1.007)
      const den = curve - mu*(down+map.dip[j])
      const cap = mu*(9.81+down*ahead)
      const used = min(.985, curve*ahead/cap)
      const dec = cap*(special && lever === 'brake' ? .835: .924)*sqrt(1-used*used)+drag*ahead+grade[j]
      ahead = min(den > 0 ? 9.81*(mu+bank[j])/den : 12100, ahead+2*ds*max(1.5, dec))
      limit[j] = ahead
    }
    let time = 0, fuel = 0, speed = 40
    for (let z = -min(points, 400); z < points; z++) {
      const j = (z+points)%points, a = speed*speed, special = out[j] === change
      const cap = mu*(9.81+down*a)
      const used = min(.99, k[j]*a/(cap*1.02))
      const p = motor*(special && lever === 'engine' ? .94: 1)*(1-gearing*.001*clamp((62-speed)/34, 0, 1))
      const acc = min(p/mass/speed, cap*(special && lever === 'exit' ? .536: .58)*sqrt(1-used*used))
      const resist = drag*a+.137+grade[j]
      const next = min(limit[(j+1)%points], top*top, a+2*ds*(acc-resist))
      const speed2 = sqrt(max(next, 16))
      if (z >= 0) {
        time += 2*ds/(speed+speed2)
        energy[j] = max(0, (next-a)*.5+ds*resist)*mass/9e6
        fuel += energy[j]
        v[j] = speed
      }
      speed = speed2
    }
    let height = 1
    for (const c of turns) if (c.dip > .0012) {
      const load = (mass*c.dip + .55*down*mass)*sq(v[(c.end+1)%points])
      const compression = load/(260000*(hyper ? 1.35: 1)*(.7+.8*st))
      height = max(height, (compression*1.065-.020)/.00036)
    }
    return {time, fuel, height}
  }

  let best = Infinity, setup
  const fuelCost = short ? .13 : .57
  function trial(wing, stiffness, gearing) {
    const opts = {wing, stiffness, gearing, rideHeight: 1}
    let result = lap(opts)
    if (result.height > 1) {
      opts.rideHeight = min(100, result.height*.93+2)
      result = lap(opts)
      opts.rideHeight = clamp(result.height, 1, 100)
      result = lap(opts)
    }
    const cost = result.time + result.fuel*fuelCost + max(0, result.height-102)*.04 +
      stiffness*(short ? .00075: .002)*m.scale
    if (cost < best) { best = cost; setup = opts }
  }
  for (const wing of [32, 52, 68, 84, 100]) for (const stiffness of [10, 45, 75, 100])
    trial(wing, stiffness, hyper ? 10: 43)
  const coarse = setup
  for (const wing of [coarse.wing-8, coarse.wing, min(100, coarse.wing+8)])
    for (const gear of (hyper ? [1, 20, 45, 72]: [12, 29, 46, 63, 82, 100])) trial(wing, coarse.stiffness, gear)
  // Leave top speed in reserve for the tow. Trim drag to pass in traffic.
  if (b.session !== 'qualifying') {
    setup.gearing = min(100, setup.gearing+(hyper ? (short ? 30: 9) : (short ? 40: 18)))
    const fast = setup.wing <= 60
    const trim = short ? (hyper ? (fast ? 19 : 14) : 26) : (hyper ? (fast ? 9 : 2) : (fast ? 15 : 10))
    setup.wing = max(1, setup.wing-trim)
  }
  const base = lap(setup)
  // At each call store the share of lap fuel still needed to get
  // to the line. A pit stop only needs fuel as far as the entry.
  let sum = 0, last = 0
  for (let j = points-1; j >= 0; j--) {
    sum += energy[j]
    if (j === turns[seg[j]].from) turns[seg[j]].fuelFraction = sum/base.fuel
    if (j >= round(pit.entry/ds)) last += energy[j]
  }
  m.pitFraction = max(0, turns[pit.corner].fuelFraction-last/base.fuel)
  m.pitLoss = (length-pit.entry+pit.exit)*.043+4
  m.lineTime = turns[pit.corner].metresToLine/55
  m.modelFuel = base.fuel
  // Isolate each control on each turn. The time difference tells us
  // where extra risk or extra engine wear buys the most pace.
  const use = turns.map(() => 0)
  for (let j = 0; j < points; j++) use[out[j]] += energy[j]
  for (let i = 0; i < turnCount; i++) {
    const c = turns[i]
    const gain = key => max(0, lap(setup, i, key).time-base.time)
    const turn = gain('corner'), brake = gain('brake'), exit = gain('exit')
    c.corner = clamp(9*(turn/.135)**.58, 0, 16)
    c.exit = clamp(10*(exit/.043)**.56, 0, 16)
    c.brake = clamp(6*(brake/.055)**.62, 0, 12)
    c.power = clamp(82+20*Math.log((gain('engine')+.003)/(.23*use[i]+.007)), 48, 100)
    c.coast = c.drop > 40 && c.size > 150 ? clamp(c.speed/135, .58, 1.3) : 0
  }
  m.turns = turns
  m.liftSum = max(1, turns.reduce((sum, c) => sum+c.coast, 0))
  return {...setup, balance: 47-.35*(setup.wing-50), radiator: 69, brakeDucts: 44}
}

// On a cold out lap the inside and outside tyres warm at different rates.
// Fit the balance reported at the next corner to the grip of those four
// tyres. A constant offset in the fit accounts for the chassis balance.
function temperatureFit(samples, setup, kind, wet, corners) {
  const scale = kind === 'wet' ? .9 * (1 + .02 * Math.min(1, wet*3) - .16*wet)
    : (kind === 'soft' ? 1.022 : kind === 'hard' ? .983 : 1) * (1 - .40 * wet**.65)
  let best = { error: Infinity }
  for (let shift = -10; shift <= 10; shift++) {
    const target = nominal[kind] + shift
    const offsets = []
    for (let j = 0; j < samples.length-1; j++) {
      const s = samples[j]
      const a = corners[s.corner].direction === 'right' ? .68 : .32
      const g = s.tyres.temp.map((temp, i) => {
        const p = i < 2 ? setup.pressureFront : setup.pressureRear
        const hot = (1.2 + .005*p) * (temp+273) / 293
        return (1 - Math.min(.22, sq((temp-target)/(temp < target ? 90 : 68)))) *
          (1 - Math.min(.09, sq((hot-1.8)/.75))) * (1 - .0009*s.tyres.wear[i])
      })
      const front = a*g[0]+(1-a)*g[1], rear = a*g[2]+(1-a)*g[3]
      const under = setup.balance - 50 + .35*(setup.wing-50) - 12*(s.fuel/110-.5)
      offsets.push((front - rear - samples[j+1].balance/(100*scale))*1000/(front+rear) - under)
    }
    const offset = mean(offsets)
    const error = mean(offsets.map(x => sq(x-offset))) + .35*sq(shift/10) + 2*sq(Math.max(0, Math.abs(offset)-6))
    if (error < best.error) best = { error, target, offset }
  }
  return best
}

function hotPressure(target) {
  const pressure = (1.8*293/(273+target)-1.2)*200
  return {pressureFront: pressure+2, pressureRear: pressure+1}
}

const axle = (t, i) => .72*Math.max(t[i], t[i+1]) + .28*Math.min(t[i], t[i+1])
function levers(s, m, target, push, mode, lift, engine) {
  const c = m.turns[s.corner], t = s.tyres.temp
  const wet = s.tyres.kind === 'wet', test = mode === 'test', qual = mode === 'qualify'
  const front = axle(t, 0)-(c.front ?? 0), rear = axle(t, 2)-(c.rear ?? 0)
  const hot = front-target, back = rear-target
  const stress = Math.max(.7*hot+.3*back, .35*hot+.65*back)
  const trim = clamp((stress-4)*1.58, 0, 45)
  const risk = mode === 'endurance' ? (m.day ? .70: .79) : 1
  const level = push*(c.safe ? 1.26 : c.speed > 150 ? risk : 1)
  const flat = !wet && c.corner < 1 && water(s) < .06
  let corner = flat ? 75 : 75 + (c.corner || 6)*level - trim
  let brake = 75 + c.brake*level + clamp(-1.72*hot, -44, 5+5*level)
  let exit = 75 + c.exit*level + clamp(-.87*back, -30, 3)
  if (mode === 'endurance') {
    // When the whole set is cold, build heat in heavy braking zones.
    // Avoid committing to a fast corner on tyres straight from the pit.
    const cold = clamp((-stress-4)/16, 0, 1)
    const fresh = Math.min(...t) < target-30
    if (c.safe) {
      corner += cold*4
      brake += cold*6
      exit += cold*4
    } else {
      brake = Math.min(brake, 81 + c.brake*.5 + cold*(fresh ? 2 : 5))
      if (c.size > 900 && c.drop < 70) brake += 6*cold
      if (fresh) {
        corner = Math.min(corner, 79)
        exit = Math.min(exit, 82)
      } else {
        exit += cold*(c.speed > 150 ? 5 : 1)
        if (!flat) corner += cold
      }
    }
  }
  if (qual) {
    corner = flat ? 75 : 100
    brake = clamp(90+c.brake-hot*1.35, 55, 100)
    exit = 100
  }
  let limits = m.day ? 12: 17
  if (!test && (mode === 'sprint' || mode === 'hour' || s.minutesLeft < 17)) {
    const laps = Math.max(.65, s.minutesLeft*60/m.pace)
    limits = s.warnings%4 === 3 ? 15 : clamp(87*((3-s.warnings%4)/laps*17/m.turns.length)**(1/3), 21, 88)
  }
  if (test) limits = 22
  if (qual) limits = 42
  limits *= flat ? .05 : Math.sqrt((c.corner || 5)/8.6)
  // Move some braking load rearward when the fronts run hotter.
  const shift = clamp((front-rear-1)*.92, 0, 6)*clamp((hot+7)/8, 0, 1)
  return {corner, brake, exit, limits, engine, lift, brakeBias: bias(s)-shift}
}

// Each corner has its own point in the heating cycle. Learn this from
// practice so that a long straight doesn't trick us into overheating.
function measure(b, m, kind, laps, setup, learn) {
  const samples = [], byTurn = m.turns.map(() => [])
  let fit, target = m.data[kind]?.target ?? nominal[kind]
  const config = {...setup, ...pressures(b, m, kind)}
  const fuel = clamp(53+m.modelFuel*laps*.5, 64, 110)
  const result = b.practice({laps, fuel, setup: config, tyre: kind, controls(s) {
    if (s.lap <= 2) samples.push(s)
    if (s.lap === 3 && !fit) {
      fit = temperatureFit(samples, config, kind, water(b), b.track.corners)
      target = fit.target
    }
    if (s.lap > 1 && s.damage < 14) byTurn[s.corner].push(s)
    return levers(s, m, target, .91, 'test', 0, 100)
  }})
  if (!result?.history.length || samples.length < 4) return
  const history = result.history
  fit ??= temperatureFit(samples, config, kind, water(b), b.track.corners)
  const usable = history.map((h, i) => ({...h, i})).filter(h => h.i >= 2 && !h.mistake)
  if (!usable.length) usable.push({...history.at(-1), i: history.length-1})
  const normal = usable.map(h => h.time-m.scale*((h.fuel-48)*(m.hyper ? .018: .014)+.044*mean(h.tyreWear)-.012*h.i))
  const last = history.at(-1), wear = Math.max(...last.tyreWear)/history.length
  const burn = history.slice(1).flatMap((h, i) => h.mistake ? []: [history[i].fuel-h.fuel])
  const turns = byTurn.flatMap(a => a.slice(-3))
  const temp = turns.length ? mean(turns.map(s => (axle(s.tyres.temp, 0)+axle(s.tyres.temp, 2))*.5)) : mean(last.tyreTemp)
  const data = {target: fit.target, offset: fit.offset, pace: median(normal), wear, temp,
    fuel: burn.length ? mean(burn) : result.fuelPerLap, engine: last.engineTemp,
    brakes: Math.max(...last.brakeTemp, ...turns.flatMap(s => s.brakeTemp)), floor: history.some(h => h.floorHit)}
  if (learn && byTurn.every(a => a.length)) {
    for (const [key, i] of [['front', 0], ['rear', 2]]) {
      const curve = byTurn.map(a => mean(a.slice(-2).map(s => axle(s.tyres.temp, i))))
      const avg = mean(curve)
      m.turns.forEach((c, j) => c[key] = clamp((curve[j]-avg)*.8, -12, 12))
    }
    const atCall = byTurn[b.track.pit.corner].slice(-2)
    m.lineTime = mean(atCall.map(s => history.slice(0, s.lap).reduce((sum, h) => sum+h.time, 0)-s.time))
    m.lineTime = clamp(m.lineTime, 1, m.typical*.45)
    if (kind !== 'wet') m.heat = temp-ambient(b)
  }
  return data
}

function calibrate(b, qualifying) {
  const m = b.memory
  m.hyper = b.class === 'hypercar'
  m.typical = b.classes[b.class].typicalLap
  m.scale = m.typical/(m.hyper ? 126: 140)
  m.base = ambient(b)
  m.wetTest = water(b)
  m.data = {}
  const damp = m.wetTest > .12
  const setup = survey(b, m)
  // Two cold laps fit the tyre model. Compare warm laps at equal fuel
  // and wear. Qualifying uses nine laps, leaving twenty-one to race setup.
  const kinds = damp ? ['wet', 'soft', 'medium']: dry
  const laps = qualifying ? 3: b.qualifying ? 5: 8
  const probe = qualifying ? null: measure(b, m, damp ? 'wet': 'medium', 6, setup, true)
  if (probe) {
    setup.balance -= clamp(probe.offset, -6, 6)
    if (probe.floor) setup.rideHeight = Math.min(100, setup.rideHeight+9)
  }
  for (const kind of kinds) {
    const d = measure(b, m, kind, laps, setup, false)
    if (d) m.data[kind] = d
  }
  const tested = Object.values(m.data)
  const ref = m.data[damp ? 'wet': 'medium'] ?? probe ?? tested[0]
  if (tested.length) {
    setup.balance = 47-.35*(setup.wing-50)-clamp(median(tested.map(x => x.offset)), -6, 6)
    if (tested.some(x => x.floor)) setup.rideHeight = Math.min(100, setup.rideHeight+6)
    if (qualifying) setup.rideHeight = Math.max(1, setup.rideHeight-6)
  }
  const rise = Math.max(52, (ref?.engine ?? 96)-b.air)
  const air = Math.max(b.air, ...b.forecast.slice(0, 5).map(x => x.air))
  const cooling = (.55+.0075*setup.radiator)*rise/((qualifying ? 104: 101)-air)
  const traffic = qualifying ? 0 : b.race.minutes <= 60 ? (m.hyper ? 62 : 72) : 38
  setup.radiator = clamp((cooling-.55)/.0075+traffic+(damp ? 15: 0), 38, 100)
  setup.brakeDucts = clamp(44+((ref?.brakes ?? 580)-560)*.16+(b.race.minutes > 360 ? 9: 0), 20, 85)
  m.setup = setup
  // Slicks on a soaked circuit can use much less fuel than the car
  // will need when it dries. Anchor the estimate to a run on wets.
  const typicalFuel = tested.length ? median(tested.map(x => x.fuel)): m.modelFuel
  const fuel = damp ? Math.max(typicalFuel, ref?.fuel ?? 0, m.modelFuel*.9) : typicalFuel
  m.referenceFuel = m.burn = clamp(fuel*(damp ? 1.05: 1), .84*m.modelFuel, 1.15*m.modelFuel)
  m.pace = damp || !tested.length ? m.typical*.98 : clamp(Math.min(...tested.map(x => x.pace)), .88*m.typical, 1.04*m.typical)
}

function choose(s, m, laps, noStop = false) {
  const driverCooling = s.driver === 'bronze' ? 3.5: s.driver === 'silver' ? 1.5: 0
  const airChange = ambient(s)-m.base-driverCooling
  const compare = m.wetTest < .09 && dry.some(k => m.data[k])
  let best = {cost: Infinity}
  for (const kind of dry) {
    const data = m.data[kind], target = data?.target ?? nominal[kind]
    let pace, wear
    if (compare) {
      if (!data) continue
      // In the cold the control adjustments can only recover part of
      // the missing heat. Compare compounds by their actual optimum.
      const was = data.temp-target
      const now = was+airChange*.64
      const thermal = x => .006*sq(Math.min(0, x+2))+.008*sq(Math.max(0, x-2))
      const cold = ambient(s)+(m.heat ?? 63)-driverCooling-target
      const penalty = .0038*sq(Math.min(0, cold+4))
      pace = data.pace+m.scale*clamp(thermal(now)-thermal(was)+
        (airChange < -5 ? penalty*Math.min(1, (-airChange-5)/10) : 0), -3, 7)
      // A race stint has gentler inputs and more coasting than the
      // practice runs. That saves most wear on a hot, loaded tyre.
      const relief = (m.mode === 'sprint' ? 0 : .024)*Math.max(0, was+1)
      wear = data.wear*clamp(.99-relief+.024*(Math.max(0, now)-Math.max(0, was)), .58, 1.6)
      if (m.mode === 'endurance') pace += m.scale*.035*(data.temp-91)
    } else {
      const heat = ambient(s)+63-target
      pace = m.scale*((kind === 'soft' ? -1.05: kind === 'hard' ? .85: 0)+.006*sq(heat))
      wear = (kind === 'soft' ? 3.4: kind === 'hard' ? 1.1: 1.9)*m.scale
    }
    const length = Math.min(laps, Math.max(3, Math.floor(70/wear)))
    const extraStop = length < laps ? (noStop ? (m.pitLoss+24)/laps : (m.pitLoss+25)*(1/length-1/laps)) : 0
    const cost = pace+.017*m.scale*wear*length+extraStop
    if (cost < best.cost) best = {kind, length, cost, wear}
  }
  return best
}

function pressures(s, m, kind) {
  const target = m.data[kind]?.target ?? nominal[kind]
  if (kind === 'wet') {
    const chill = clamp(23-ambient(s), 0, 13)
    return hotPressure(clamp(72-water(s)*22-chill, 39, 68))
  }
  const temp = ambient(s)+(m.heat ?? 63)
  const hot = clamp(temp-target, 0, 15)
  const p = hotPressure(clamp(temp*.51+target*.49, 66, 102))
  return {pressureFront: p.pressureFront+hot*.48+1, pressureRear: p.pressureRear+hot*.31+3}
}

export function qualify(b) {
  const m = b.memory
  calibrate(b, true)
  const tyre = water(b) > .23 ? 'wet': choose(b, m, 4).kind
  const setup = {...m.setup, ...pressures(b, m, tyre)}
  const fuel = m.referenceFuel*(720/m.pace+1.23)
  return {setup, tyre, fuel, controls(s) {
    const mode = s.lap < 2 && m.pace < 210 ? 'test': 'qualify'
    return {...levers(s, m, m.data[tyre]?.target ?? nominal[tyre], 1, mode, 0, 100), attack: 72, defend: 1}
  }}
}

// Look a lap ahead through each sector, including the drying time after
// the shower. The five-minute forecast is updated in five-minute blocks.
function rainPlan(s, m, laps, due) {
  const z = [...s.wet]
  const onWet = s.tyres?.kind === 'wet'
  const dt = m.pace*1.07
  const rain = s.rain ?? s.wet.map(x => 3*x)
  const forecast = s.forecast
  // Cold slicks fall away sooner in a shower. Allow for both the
  // temperature of the road and the heat this layout puts in the tyres.
  const chill = clamp((23-ambient(s))*.008 + (63-(m.heat ?? 63))*.002, -.04, .10)
  const soft = !s.tyres || onWet || s.tyres.kind === 'soft'
  const crossover = clamp((soft ? .20 : s.tyres.kind === 'hard' ? .125 : .16)-chill, .075, .245)
  const price = (s.safetyCar ? .55 : 1)*m.pitLoss + (laps < 7 ? 11 : 16)
  const age = ((s.time ?? 0)%300)/60
  let gain = 0, first = 0, next = 0
  for (let lap = 0; lap < Math.min(7, laps); lap++) {
    for (let i = 0; i < 3; i++) {
      const t = age+(lap+.5)*dt/60
      const fc = forecast[t < 7 ? 0: t < 14 ? 1: 2]
      const r = rain[i]
      const mm = lap === 0 ? r : lap === 1 ? .55*r+.45*fc.mm :
        fc.mm || (r > .5 && forecast[1].mm > 0 ? .55*r : 0)
      const update = seconds => {
        if (mm > .05) {
          const steady = Math.min(1, .25+mm/5)
          z[i] = steady + (z[i]-steady)*Math.exp(-seconds*(1+mm/3)/260)
        } else {
          const drying = .0006+Math.max(0, s.trackTemp-8)*.000035
          z[i] = Math.max(0, (z[i]+.5)*Math.exp(-seconds*drying)-.5)
        }
      }
      update(dt*.5)
      const x = z[i]
      if (!lap) first += x/3
      if (lap === 1) next += x/3
      gain += m.scale*clamp((x-crossover)*(soft ? 43 : 54)*(1+4*chill), -16, 42)/3
      update(dt*.5)
    }
    if (!onWet && lap > 0 && mean(z) < .08 && forecast[0].mm === 0) break
  }
  if (onWet) {
    const wear = Math.max(...s.tyres.wear)
    if (!due && laps*m.scale < 2.4 && wear + laps*m.scale*19 < 77 && gain > -price) return true
    return first > crossover || (first > .08 && next > crossover+.045)
  }
  if (due && laps <= 3 && s.tyres && gain < 15 && first < .43) return false
  if (due) return first > crossover+.055 || (first > .08 && gain > 10) || (first > .06 && next > .28)
  const nearStop = s.fuel < m.burn*4 || Math.max(...s.tyres.wear) > 61
  const cost = nearStop && s.minutesLeft > 15 ? price*.55 : price
  return first > Math.max(.085,crossover-.05) && (gain > cost || (first > .48 && gain > 34))
}

function startingDriver(b, m, wet) {
  if (!b.crew) return null
  if (m.hyper) return 'first'
  if (wet) return b.race.minutes > 360 ? 'pro' : 'silver'
  return 'bronze'
}

export function prepare(b) {
  const m = b.memory
  calibrate(b, false)
  m.minutes = b.race.minutes
  m.mode = m.minutes === 20 ? 'sprint': m.minutes === 60 ? 'hour': 'endurance'
  m.day = m.minutes > 360
  const total = Math.ceil(m.minutes*60/m.pace+(m.hyper ? .04: .42))
  const wet = rainPlan(b, m, total, true)
  const capacity = Math.floor(109/m.referenceFuel)
  const noStop = m.mode === 'hour' && total*m.referenceFuel < (m.hyper ? 129: 125)
  const opening = m.mode === 'sprint' || noStop ? total: m.mode === 'hour' ? Math.min(capacity, Math.ceil(total*.78)): capacity
  let choice = choose(b, m, opening, noStop || m.mode === 'sprint')
  if (noStop && !wet) {
    const split = choose(b, m, Math.ceil(total*.55))
    if (choice.cost-split.cost > (m.pitLoss+22)/total || choice.length < total*.9) {
      choice = split
      m.split = true
    }
  }
  const tyre = wet ? 'wet': choice.kind
  m.economy = noStop && !m.split
  const setup = {...m.setup, ...pressures(b, m, tyre)}
  const fuel = m.mode === 'sprint' ? (total+1)*m.referenceFuel+(m.hyper ? 2.8: 6.2) :
    m.split ? (choice.length+2)*m.referenceFuel : Math.min(110, (total+2.6)*m.referenceFuel)
  m.lift = m.economy ? liftFor(m, m.referenceFuel+.04-109/total): 0
  m.startTime = 0
  m.paceNow = m.pace
  m.target = m.data[tyre]?.target ?? nominal[tyre]
  m.rate = m.data[tyre]?.wear ?? 2*m.scale
  m.lastWear = 0
  m.hotCount = 0
  m.stintCalls = 0
  m.stops = 0
  m.pitCorner = b.track.pit.corner
  return {setup, tyre, fuel, driver: startingDriver(b, m, wet)}
}

function liftFor(m, deficit) {
  return deficit < .012 ? 0: clamp(11+deficit*2250/m.liftSum, 15, 180)
}

function nextDriver(s, m, wet) {
  if (!s.crew) return null
  const driver = s.crew.find(d => d.name === s.driver)
  const rest = s.crew.filter(d => d !== driver)
  const due = d => Math.max(0, d.minimum-d.minutes)
  const fresh = rest.sort((a, b) => a.tired-b.tired)
  if (m.day) {
    const owed = s.crew.filter(d => due(d) > 0)
    if (s.minutesLeft < 230 && owed.length) {
      if (due(driver) > 0) return s.driver
      return owed.sort((a, b) => due(b)-due(a))[0].name
    }
    if (driver.tired < .75 && (!wet || driver.slower === 0)) return s.driver
    if (wet && !m.hyper && s.minutesLeft > 440 && driver.name !== 'pro' && rest.find(d => d.name === 'pro').tired < 1)
      return 'pro'
    if (!owed.length && !m.hyper && driver.name === 'pro' && driver.tired < 1.10) return s.driver
    const score = d => Math.min(65, due(d)) + due(d)*.15 - d.tired*25 - d.slower*10
    return rest.sort((a, b) => score(b)-score(a))[0].name
  }
  if (m.hyper) return driver.tired < .8 ? s.driver : fresh[0].name
  if (due(driver) > 0) return s.driver
  const other = rest.find(d => due(d) > 0)
  if (other) return other.name
  return 'pro'
}

// A timed race ends when the overall leader next crosses the line.
// Convert the leader's gap back into a fraction of a lap. Include a
// margin for changes of pace, particularly when planning a long stint.
function remaining(s, m) {
  const secs = m.minutes*60-s.time
  const pace = m.paceNow
  if (s.position === 1) return Math.max(0, Math.ceil((secs-m.lineTime+3)/pace))
  const lead = s.rivals[0]
  const leaderPace = clamp(lead.lastLap || pace*.95, pace*.77, pace*1.12)
  const fraction = lead.gap/(lead.lastLap || m.typical)
  const next = (1+m.lineTime/pace-fraction%1)%1 * leaderPace
  const flag = next+Math.ceil((secs-next)/leaderPace)*leaderPace
  const delay = clamp(flag-secs, 0, leaderPace)
  const margin = clamp(.12+secs/pace*.052, .12, 1)
  const reserve = delay < margin*leaderPace ? .95: Math.min(1, delay/leaderPace+margin)
  return Math.max(secs > m.lineTime ? 1: 0, Math.ceil((secs-m.lineTime+reserve*leaderPace)/pace))
}

function planStop(s, m) {
  const laps = remaining(s, m)
  const burn = m.burn
  const toLine = m.turns[m.pitCorner].fuelFraction*m.referenceFuel
  const fuel = s.fuel-toLine
  const range = fuel/burn
  const wear = Math.max(...s.tyres.wear)
  const rate = m.rate
  const kind = s.tyres.kind
  const wet = kind === 'wet'
  m.finalRun = !laps
  if (!laps) return null
  const needsTyres = wear+rate*1.25 > (laps <= 3 ? 81: 74)
  const traffic = s.classAhead?.gap < 2.2 || s.safetyCar
  const low = s.fuel < m.pitFraction*m.referenceFuel+Math.max(burn*1.07, m.referenceFuel*(traffic ? 1.14: 1.07))+.22
  const damage = s.damage+.36*s.floor
  const unsafe = damage > 29 && laps*m.scale > 8 && range*m.scale > 4
  const driver = s.crew?.find(d => d.name === s.driver)
  const owed = s.crew?.filter(d => d.minutes < d.minimum && d !== driver) ?? []
  const outstanding = owed.reduce((sum, d) => sum+d.minimum-d.minutes, 0)
  const crewDue = outstanding > 0 && s.minutesLeft < outstanding+13 && driver.minutes >= driver.minimum
  const finish = range >= laps+.04 && wear+rate*laps <= 77 && !outstanding
  const early = m.mode !== 'sprint' && s.safetyCar && !finish && (s.time-m.startTime) > 1050 &&
    laps*m.scale > 4 && range < laps-1 && s.fuel < 75 && (!m.economy || fuel < laps*m.referenceFuel*.79)
  const pads = s.pads < 17 && laps*m.scale > 14
  const shift = !m.day && !m.hyper && driver && driver.name !== 'pro' &&
    driver.minutes >= driver.minimum && (range*m.scale <= 8 || s.safetyCar || driver.minutes >= 129)
  const due = low || needsTyres || unsafe || early || crewDue || pads || shift
  const wantWet = rainPlan(s, m, laps, due)
  const switchTyres = wet !== wantWet
  // A slow lap in traffic can burn much more than a clear lap.
  // Keep the clean-air target while the tank can still reach the flag.
  const committed = m.economy && !s.stops
  const closeOnFuel = committed && !m.hyper && s.minutesLeft < 18
  const expected = Math.min(burn, m.referenceFuel*(closeOnFuel ? 1.1 : committed ? 1.025 : 1.04))
  const deficit = expected-(fuel-.42)/laps
  const wearAllowsSaving = wear+rate*laps < 80 || (committed && wear < 55 && laps > 5)
  const stretch = (!low || (laps === 1 && fuel > Math.max(burn*.98, m.referenceFuel*.96)+.08)) &&
    deficit < expected*(committed ? .18: .09) && !outstanding && wearAllowsSaving
  m.lift = !switchTyres && stretch ? liftFor(m, deficit) : 0
  const canStayOut = stretch && !unsafe && !needsTyres && !pads && !crewDue && !shift
  if (!switchTyres && (!due || canStayOut)) return null

  const capacity = Math.floor(109/(m.referenceFuel+.012))
  const after = Math.max(1, Math.ceil((s.minutesLeft*60-m.pitLoss-m.lineTime-26)/Math.max(m.pace*.99, m.paceNow*.99)+.64))
  const stints = after <= capacity+1 ? 1: Math.ceil(after/capacity)
  let length = stints === 1 ? after: Math.ceil(after/stints)
  if (after > 2*capacity || outstanding > 0) length = Math.min(after, capacity)
  let driverIn = nextDriver(s, m, wantWet)
  if (m.day && driver.tired < .9 && s.fuel > 72 && !crewDue && s.minutesLeft > 260) driverIn = s.driver
  // Target a stop just after the minimum. Allocate two similar runs
  // if the driver needs more than a full tank of track time.
  let align = false
  if (driverIn && !m.day && !m.hyper && driverIn !== 'pro') {
    const incoming = s.crew.find(d => d.name === driverIn)
    const owedMinutes = incoming.minimum - incoming.minutes
    const lapsDue = Math.ceil(owedMinutes*60 / (m.pace + incoming.slower))
    if (lapsDue*m.scale >= 9 && lapsDue <= capacity) {
      length = Math.min(capacity, lapsDue+1)
      align = true
    } else if (lapsDue > capacity && lapsDue <= 2*capacity) {
      length = Math.min(capacity, Math.ceil(lapsDue/2)+1)
      align = true
    }
  }
  const choice = choose(s, m, length, stints === 1 || align)
  const newKind = wantWet ? 'wet' : choice.kind
  if (!wantWet) length = Math.min(length, choice.length)
  const change = switchTyres || needsTyres || wear+rate*length > 73 ||
    (length*m.scale > 6 && wear*length*m.scale > 590) || (newKind !== kind && length*m.scale > 10 && wear > 20)
  const repair = (s.damage >= 2 || s.floor >= 3) && after*m.scale > 7 + 18/Math.max(1, damage)
  const replacePads = m.day && s.pads < 23 && after*m.scale*0.19 > s.pads-15
  const reserve = stints === 1 ? (length < 8 ? 1.22 : .81) : 1.2
  const targetFuel = stints > 1 && !align && length >= capacity-2 ? 110 : Math.min(110, (length+reserve)*m.referenceFuel + .6)
  const add = Math.max(0, targetFuel-s.fuel+m.pitFraction*m.referenceFuel)
  if (early && !change && !repair && !replacePads && !low &&
      (!driverIn || s.driver === driverIn) && add < (stints === 1 ? 6 : 42)) return null
  const tyre = change ? newKind : null
  const setup = change ? pressures(s, m, tyre) : {}
  if (m.hotCount > m.stintCalls*.16 && m.stintCalls > 20 && s.setup.radiator < 95 && after*m.scale > 14)
    setup.radiator = Math.min(100, s.setup.radiator+20)
  const reason = switchTyres ? (wantWet ? 'Rain settling in. Fit wets' : 'Dry line forming. Back to slicks') :
    early ? 'Save time under the safety car' :
    shift ? 'Minimum time reached. Change drivers' :
    crewDue ? 'Driver change to meet minimum time' :
    unsafe ? 'Repair the car now' : needsTyres ? 'Tyres losing grip' :
    replacePads ? 'Fresh brake pads' :
    driverIn && driverIn !== s.driver ? 'Refuel while we change drivers' :
    change ? 'Refuel and take fresh tyres' : 'Keep the warm tyres and refuel'
  return {pit: {fuel: add, tyre, driver: driverIn, setup, repair, pads: replacePads}, reason}
}

// Use high power on the long runs. In a 24-hour race, spend less of
// the engine life on short exits where traction limits acceleration.
function power(s, m) {
  let engine = 100
  if (m.day) {
    const budget = 100 - 35.1*s.time/86400
    const error = budget-s.engineHealth
    const correction = clamp(error*(4.6+10/(1+s.minutesLeft/65)), -32, 55)
    engine = m.turns[s.corner].power-correction+5
  }
  // Tucked into a queue, short bursts of throttle are mostly lost
  // to braking. Leave cooling capacity for the next passing straight.
  if (s.classAhead?.gap <= .5 && s.engineTemp >= 99 && !s.alongside &&
      m.turns[s.corner].power < 75 && s.minutesLeft > 2)
    engine = Math.min(engine, clamp(75-8*(s.engineTemp-99), 24, 75))
  if (s.engineHealth <= 64) engine = Math.min(engine, s.engineHealth === 64 ? 55 : 18)
  if (s.safetyCar) engine = 40
  if (s.engineTemp >= 104 && m.day) engine = Math.min(engine, 100-4*(s.engineTemp-104))
  return engine
}

export function drive(s) {
  const m = s.memory, kind = s.tyres.kind, wet = kind === 'wet'
  const wear = Math.max(...s.tyres.wear), c = m.turns[s.corner]
  const stopped = s.stops !== m.stops
  if (stopped) {
    m.hotCount = 0
    m.stintCalls = 0
    m.stops = s.stops
    m.startTime = s.time
    m.lift = 0
    m.target = m.data[kind]?.target ?? nominal[kind]
    m.callFuel = null
    if (wear < 2) {
      m.lastWear = 0
      m.rate = m.data[kind]?.wear ?? 2*m.scale
    }
    m.reason = null
    m.fresh = wear < 2
  }
  m.hotCount += (s.engineTemp >= 105 ? 1: 0)
  m.stintCalls++
  if (s.safetyCar) m.caution = s.lap
  let pit = null
  if (s.lastPitCall) {
    if (m.callFuel != null && s.lap > (m.caution ?? -10)+1) {
      const burn = m.callFuel-s.fuel+Math.max(0, m.lift-11)*m.liftSum/2150
      if (burn > m.referenceFuel*.78 && burn < m.referenceFuel*1.36) {
        m.burn = .58*m.burn+.42*burn
        if (m.wetTest > .09 && water(s) < .04 && !m.lift) m.referenceFuel = .92*m.referenceFuel+.08*m.burn
      }
      if (s.lastLap && s.lastLap > m.pace*.94 && s.lastLap < m.pace*1.23)
        m.paceNow = .65*m.paceNow+.35*s.lastLap
    }
    m.callFuel = s.fuel
    m.rate = .66*m.rate+.34*Math.max(.45*m.scale, wear-m.lastWear)
    m.lastWear = wear
    const plan = planStop(s, m)
    if (plan) { pit = plan.pit; m.reason = plan.reason }
  }
  const long = m.mode === 'endurance'
  const inFight = s.classAhead?.gap < 1.6 || s.classBehind?.gap < 1.2
  let level = long ? (m.day ? .45: .62) : m.mode === 'sprint' ? 1.02: .86
  if (inFight && !s.safetyCar) level += long ? .11: .10
  if (s.driver === 'bronze') level *= .74
  if (s.dark || wet) level *= .94
  if (s.minutesLeft < 8 && inFight) level = 1.13
  if (long && s.classPosition === 1 && s.classBehind?.gap > 35 && s.minutesLeft < 40) level *= .76
  if (s.safetyCar) level = .45
  const hot = axle(s.tyres.temp, 0)-(c.front ?? 0)-m.target
  const heatLift = clamp((hot+7)/10, 0, 1)
  // Short coasts save fuel and front wear. Cold tyres need the heat
  // from full braking, unless the fuel plan requires a longer coast.
  const baseLift = (long ? 48 : m.mode === 'hour' ? 46: 17)*heatLift
  const lift = s.safetyCar ? 0: c.coast*Math.max(m.lift, inFight ? baseLift*.58: baseLift)
  const controls = levers(s, m, m.target, level, m.mode, lift, power(s, m))
  // Check again between pit calls in case of traffic or a spin.
  const call = m.turns[m.pitCorner]
  const pastCall = c.metresToLine < call.metresToLine || (s.lastPitCall && !pit)
  const toPit = c.fuelFraction + (pastCall ? 1 : 0) - call.fuelFraction + m.pitFraction
  const margin = s.fuel-Math.max(m.referenceFuel, m.burn)*(m.finalRun ? c.fuelFraction: toPit)
  if (margin < .25 && !stopped && s.lap > 0) {
    controls.lift = Math.max(controls.lift, clamp(115-350*margin, 40, 400))
    controls.engine = Math.min(controls.engine, margin < 0 ? 10: 70)
  }
  const defend = c.passing > 15 && (!long || s.minutesLeft < 18 || inFight) ? 100: 3
  const lapping = m.hyper && !(s.classAhead?.gap < 3)
  const attack = lapping || s.minutesLeft < 3 || (m.mode === 'sprint' && s.lap < 2) ? 100 :
    long && s.minutesLeft > 18 ? 69 : 80
  const opening = s.time-m.startTime < m.pace
  const message = m.reason || (
    s.safetyCar ? 'Save fuel behind the safety car':
    m.lift > 0 ? 'Coast into braking zones to avoid a stop':
    opening && !s.stops ? (wet ? 'Start on wets for the rain': 'Start on '+kind+' tyres for pace'):
    opening && m.fresh ? 'Build heat in the new tyres':
    wet ? 'Stay on wets until the racing line dries':
    s.minutesLeft < 3 && inFight ? 'Push for position before the flag':
    m.day ? 'Save the engine on short exits':
    long ? 'Protect the tyres for a full stint': 'Push where the tyres can take it'
  )
  const say = m.message !== message ? message: undefined
  m.message = message
  return {...controls, attack, defend, line: 50, pit, say}
}
