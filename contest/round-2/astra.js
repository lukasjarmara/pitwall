export const name = 'Ardennes'
export const development = {
  hypercar: { aero: 68, engine: 18, tyres: 14 },
  gt3: { aero: 45, engine: 13, tyres: 10, fuel: 25, cooling: 7 }
}

const mean = a => a.reduce((x, y) => x + y, 0) / a.length
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const sq = x => x * x
const median = a => [...a].sort((a,b) => a-b)[Math.floor(a.length / 2)]
const ambient = s => .45 * s.air + .55 * s.trackTemp
const water = s => mean(s.wet)
const nominal = { soft: 84, medium: 91, hard: 98, wet: 62 }
const dry = ['soft', 'medium', 'hard']
const bias = s => 52 + 14 * (s.fuel / 110 - .5) - .16 * (s.setup.wing - 50)
const heavy = [0, 3, 6, 8, 9, 11, 15]

function chassis(hyper, minutes) {
  const short = minutes<=60
  const wing = hyper ? (short ? 73 : 79) : (short ? 60 : 68)
  return {
    wing, gearing: hyper ? (short ? 20 : 6) : (short ? 49 : 38), stiffness: hyper ? 100 : 87,
    rideHeight: hyper ? 86 : 91, balance: 46 - .35 * (wing - 50),
    radiator: hyper ? 64 : 73, brakeDucts: 36,
    pressureFront: 53, pressureRear: 54
  }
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
      const g = s.tyres.temp.map((temp,i) => {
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

// Braking is also a way to control front tyre temperature. Bias follows
// fuel load. Take heat out of the smaller braking zones first.
function levers(s, target, level, mode, lift, engine) {
  const i = s.corner, t = s.tyres.temp
  const wet = s.tyres.kind === 'wet', hyper = s.class === 'hypercar'
  const front = (t[0]+t[1])/2, rear = (t[2]+t[3])/2
  // Typical temperature variation around a lap, from La Source onward.
  const delta = [2,3,-4,-1,-5,-4,-3,0,1,4,7,8,10,11,0,3,4][i]
  const cold = clamp(target - front + delta, -18, 19)
  const rearCold = clamp(target - rear + delta*.7, -15, 20)
  const sprint = mode === 'sprint', qual = mode === 'qualify', test = mode === 'test'
  const push = qual ? 1.85 : sprint ? 1.14 : level
  // Relative lap time gained from carrying more speed through each turn.
  const weight = [11,0,13,9,6,7,10,8,13,10,7,7,9,0,11,8,8][i]
  const flat = !wet && (i === 1 || i === 13 || (hyper && i === 14))
  const safe = i === 0 || i >= 15
  const extra = safe ? push * 1.15 : push
  const fast = i===2 || i===8 || i===14
  const risk = fast && mode==='endurance' ? .86 : 1
  let corner = flat ? 75 : 75 + (weight || 6) * extra * risk
  const strong = i === 0 || i === 3 || i === 15
  let brake = 75 + (strong ? 7 : i === 6 ? 4 : 1) * extra + clamp(.67*cold, -13, strong ? 7 : 12)
  brake = Math.min(brake, 75 + (strong ? 14 : 12)*extra)
  let exit = 75 + [12,0,2,4,9,8,9,8,11,5,6,7,8,1,1,2,14][i]*extra
  exit += clamp(rearCold*.42, -8, 5)
  if (qual) { corner = flat ? 75 : 100; exit = 99; brake += 3 }
  if (test) { corner = flat ? 75 : 85; exit = 85 }
  let limits = 21
  if (sprint || mode === 'hour' || s.minutesLeft < 18) {
    const laps = Math.max(.6, s.minutesLeft / (hyper ? 2 : 2.25))
    limits = s.warnings%4 === 3 ? 16 : clamp(87*((3-s.warnings%4)/laps)**(1/3),23,86)
  }
  limits *= flat ? .05 : Math.sqrt((weight || 6)/10)
  if (test || qual) limits = flat ? 1 : qual ? 46 : 23
  return {corner, brake, exit, engine, lift, limits, brakeBias: bias(s)}
}

function practice(b, m, kinds, laps) {
  const setup = chassis(m.hyper,b.race.minutes)
  for (const kind of kinds) {
    const samples = []
    let fit, cleanLaps = laps
    let target = m.data[kind]?.target ?? nominal[kind]
    const config = {...setup, ...hotPressure(kind === 'wet' ? 60 : clamp(target,83,94))}
    const result = b.practice({
      laps, fuel: 76, setup: config, tyre: kind,
      controls(s) {
        if (s.damage || s.safetyCar) cleanLaps = Math.min(cleanLaps,s.lap-1)
        if (s.lap <= 2) samples.push(s)
        if (s.lap === 3 && s.corner === 1) {
          fit = temperatureFit(samples, config, kind, water(b), b.track.corners)
          target = fit.target
        }
        return levers(s, target, 1, 'test', 0, 100)
      }
    })
    if (!result?.history.length || samples.length < 10 || cleanLaps<1) {
      delete m.data[kind]
      continue
    }
    fit ??= temperatureFit(samples, config, kind, water(b), b.track.corners)
    const history = result.history.slice(0,cleanLaps)
    const clean = history.map((h,i) => ({...h,i})).filter(h => !h.mistake && h.i >= 2)
    const usable = clean.length ? clean : history.slice(-1).map(h => ({...h,i:history.length-1}))
    const last = history.at(-1), wear = Math.max(...last.tyreWear)/history.length
    const burn = history.slice(1).flatMap((h,i) => h.mistake ? [] : [history[i].fuel-h.fuel])
    // Compare clean laps at equal fuel, wear and track evolution.
    const normal = usable.map(h => h.time - (h.fuel-48)*(m.hyper ? .018 : .014)
      - .044*mean(h.tyreWear) + .012*h.i)
    m.data[kind] = {
      target: fit.target, offset: fit.offset, pace: median(normal),
      fuel: burn.length ? mean(burn) : 76-history[0].fuel,
      wear, temp: mean(last.tyreTemp), engine: last.engineTemp, floor: history.some(h=>h.floorHit),
      brakes: Math.max(...last.brakeTemp)
    }
  }
}

function calibrate(b, qualifying) {
  const m = b.memory
  m.hyper = b.class === 'hypercar'
  m.data ??= {}
  const damp = water(b) > .09
  const kinds = damp ? ['wet','soft','medium'] : dry
  // Share the thirty laps between qualifying and the race.
  const laps = qualifying ? 3 : m.probed ? 7 : 10
  practice(b, m, kinds, laps)
  m.probed = true
  const setup = chassis(m.hyper,b.race.minutes)
  const tested = kinds.map(k=>m.data[k]).filter(Boolean)
  if (!tested.length) {
    // All three runs ended before a representative lap.
    m.setup = {...setup, radiator: 100}
    m.base = ambient(b)
    m.wetTest = water(b)
    m.per = m.burn = m.hyper ? 5.2 : 4.4
    m.pace = m.hyper ? 123 : 137
    return
  }
  const ref = m.data[damp?'wet':'medium'] ?? tested[0]
  setup.balance -= clamp(median(tested.map(x=>x.offset)), -6, 6)
  if (tested.some(x=>x.floor)) setup.rideHeight += 6
  if (qualifying) setup.rideHeight -= 9
  const rise = Math.max(50, ref.engine - b.air)
  const air = Math.max(b.air,...b.forecast.slice(0,5).map(x=>x.air))
  const goal = (qualifying ? 104 : 100) - air
  const cooling = (.55+.0075*setup.radiator)*rise/goal
  setup.radiator = clamp((cooling-.55)/.0075 + (damp ? 16 : 2), 34, 100)
  const pole = b.race.grid === (m.hyper ? 1 : 7)
  const traffic = b.race.minutes<=60 ? (pole ? 31 : 48) : 28
  if (!qualifying) setup.radiator = Math.min(100, setup.radiator + traffic)
  setup.brakeDucts = clamp(36+(ref.brakes-515)*.10, 25, 55)
  m.setup = setup
  m.base = ambient(b)
  m.wetTest = water(b)
  const typical = median(tested.map(x=>x.fuel))
  const fuel = !damp && Math.abs(ref.fuel-typical)>.12 ? typical : ref.fuel
  m.per = fuel * (damp ? 1.045 : 1)
  m.pace = damp ? (m.hyper ? 123 : 137) : Math.min(...tested.map(x=>x.pace))
  m.burn = m.per
}

// Compare whole stints. A short-lived compound has to pay for a pit
// visit, cold tyres and fuel weight over the distance it can actually do.
function choose(s, m, laps, noStop = false) {
  const airChange = ambient(s)-m.base
  const compareTimes = m.wetTest < .1 && dry.some(kind=>m.data[kind])
  let best = {cost:Infinity}
  for (const kind of dry) {
    const data = m.data[kind]
    const target = data?.target ?? nominal[kind]
    const heat = ambient(s)+60 - target
    let pace, wear
    if (compareTimes && !data) continue
    if (compareTimes) {
      const thermal = x => .006*sq(Math.min(0,x+3)) + .009*sq(Math.max(0,x-3))
      const was = data.temp-target
      const now = was + airChange*.78
      pace = data.pace + clamp(thermal(now)-thermal(was),-3,3.8)
      wear = data.wear * clamp(1+.045*(Math.max(0,now)-Math.max(0,was)),.57,1.7)
    } else {
      pace = (kind==='soft' ? -1.05 : kind==='hard' ? .85 : 0) + .006*sq(heat)
      wear = kind==='soft' ? 3.9 : kind==='hard' ? 1.2 : 2.1
    }
    const length = Math.min(laps, Math.max(5,Math.floor(70/wear)))
    const extraStop = length < laps ? (noStop ? 56/laps : 46*(1/length - 1/laps)) : 0
    const cost = pace + .019*wear*length + extraStop
    if (cost < best.cost) best = { kind, length, cost, wear }
  }
  return best
}

function pressures(s,m,kind) {
  const target = m.data[kind]?.target ?? nominal[kind]
  if (kind === 'wet') return hotPressure(clamp(68 - water(s)*17,51,63))
  const temp = clamp((ambient(s)+60)*.55 + target*.45, 75, 96)
  return hotPressure(temp)
}

export function qualify(b) {
  const m = b.memory
  calibrate(b,true)
  const tyre = water(b)>.18 ? 'wet' : choose(b,m,4).kind
  const setup = {...m.setup, ...pressures(b,m,tyre)}
  const fuel = m.per * (m.hyper ? 7.35 : 6.95)
  return { setup, tyre, fuel, controls(s) {
    const mode = s.lap < 2 ? 'test' : 'qualify'
    return {...levers(s,m.data[tyre]?.target ?? nominal[tyre],1,mode,0,100),attack:72,defend:1}
  }}
}

// Look a lap ahead through each sector, including the drying time after
// the shower. The five-minute forecast is updated in five-minute blocks.
function rainPlan(s, m, laps, due) {
  const z = [...s.wet]
  const onWet = s.tyres?.kind === 'wet'
  const dt = m.hyper ? 125 : 140
  const rain = s.rain ?? s.wet.map(x=>3*x)
  const forecast = s.forecast
  let gain = 0, first = 0, next = 0
  for (let lap = 0; lap < Math.min(7,laps); lap++) {
    for (let i=0;i<3;i++) {
      const t = (lap+.5)*dt/60
      const fc = forecast[t<7?0:t<14?1:2]
      const r = rain[i]
      const mm = lap === 0 ? r : lap === 1 ? .55*r+.45*fc.mm :
        fc.mm || (r > .5 && forecast[1].mm>0 ? .55*r : 0)
      const update = seconds => {
        if (mm>.05) {
          const steady = Math.min(1,.25+mm/5)
          z[i] = steady + (z[i]-steady)*Math.exp(-seconds*(1+mm/3)/260)
        } else {
          const drying = .0006+Math.max(0,s.trackTemp-8)*.000035
          z[i] = Math.max(0,(z[i]+.5)*Math.exp(-seconds*drying)-.5)
        }
      }
      update(dt*.5)
      const x = z[i]
      if (!lap) first += x/3
      if (lap === 1) next += x/3
      const crossover = s.tyres?.kind === 'soft' ? .21 : .17
      gain += clamp((x-crossover)*50,-10,42)/3
      update(dt*.5)
    }
    if (!onWet && lap>0 && mean(z)<.08 && forecast[0].mm===0) break
  }
  if (onWet) {
    if (!due && laps<=2 && first>.07 && Math.max(...s.tyres.wear)<53) return true
    return first > .18 || (first>.12 && next>.2)
  }
  if (due && laps<=3 && s.tyres && gain<20 && first<.43) return false
  if (due) return first > .24 || (first>.13 && gain>10) || (first>.09 && next>.28)
  const cost = s.safetyCar ? 23 : laps<7 ? 40 : 52
  return first>.12 && (gain>cost || (first>.46 && gain>32))
}

function startingDriver(b,m,wet) {
  if (!b.crew) return null
  if (m.hyper) return 'first'
  if (wet) return b.race.minutes>360 ? 'pro' : 'silver'
  return 'bronze'
}

export function prepare(b) {
  const m = b.memory
  calibrate(b,false)
  m.minutes = b.race.minutes
  m.mode = m.minutes === 20 ? 'sprint' : m.minutes === 60 ? 'hour' : 'endurance'
  m.day = m.minutes > 360
  const total = Math.ceil(m.minutes*60/m.pace)
  const wet = rainPlan(b,m,total,true)
  const capacity = Math.floor(109/m.per)
  const noStop = !m.hyper && m.mode==='hour' && m.per<4.48
  const opening = m.mode==='sprint' ? total : noStop ? total :
    m.mode==='hour' ? Math.min(capacity,Math.ceil(total*.67)) : capacity
  let choice = choose(b,m,opening,noStop)
  if (noStop && !wet) {
    const split = choose(b,m,Math.ceil(total*.55))
    if (choice.cost - split.cost > 1.86 || choice.length < total-1) {
      choice = split
      m.split = true
    }
  }
  const tyre = wet ? 'wet' : choice.kind
  m.economy = noStop && !m.split
  const setup = {...m.setup, ...pressures(b,m,tyre)}
  const fuel = m.mode==='sprint' ? (m.hyper ? 11.40 : 10.84)*m.per :
    m.split ? (choice.length+1.5)*m.per : 110
  m.lift = m.economy ? liftFor(m.per+.015-109.4/total) : 0
  m.startLap = 0
  m.startTime = 0
  m.paceNow = m.pace
  m.target = m.data[tyre]?.target ?? nominal[tyre]
  m.rate = m.data[tyre]?.wear ?? 2
  m.lastWear = 0
  return { setup, tyre, fuel, driver: startingDriver(b,m,wet) }
}

function liftFor(deficit) {
  return deficit < .018 ? 0 : clamp(9+deficit*242, 14, 155)
}

function nextDriver(s,m,wet) {
  if (!s.crew) return null
  const driver = s.crew.find(d=>d.name===s.driver)
  const rest = s.crew.filter(d=>d!==driver)
  const due = d => Math.max(0,d.minimum-d.minutes)
  const fresh = rest.sort((a,b)=>a.tired-b.tired)
  if (m.day) {
    const owed = s.crew.filter(d=>due(d)>0)
    if (s.minutesLeft < 230 && owed.length) {
      if (due(driver)>0) return s.driver
      return owed.sort((a,b)=>due(b)-due(a))[0].name
    }
    if (driver.tired<.75 && (!wet || driver.slower===0)) return s.driver
    if (wet && !m.hyper && s.minutesLeft>440 && driver.name!=='pro' && rest.find(d=>d.name==='pro').tired<1)
      return 'pro'
    const score = d => Math.min(65,due(d)) + due(d)*.15 - d.tired*25 - d.slower*4
    return rest.sort((a,b)=>score(b)-score(a))[0].name
  }
  if (m.hyper) return driver.tired < .8 ? s.driver : fresh[0].name
  if (due(driver)>0) return s.driver
  const other = rest.find(d=>due(d)>0)
  if (other) return other.name
  return 'pro'
}

// The race ends at the leader's first crossing after time runs out.
// Keep a reserve for the cars that will cross just before the leader.
function remaining(s,m) {
  const secs = s.minutesLeft*60 - 15
  const pace = m.paceNow
  if (secs<=-2 && (s.position===1 || s.rivals[0].lap===s.lap)) return 0
  return Math.max(1,Math.ceil(secs/pace + (s.position===1 ? .03 : .81)))
}

function planStop(s,m) {
  // At Blanchimont exit, roughly 0.6 L remains to the line.
  const laps = remaining(s,m)
  const burn = m.burn
  const fuel = s.fuel-.72
  const range = fuel/burn
  const wear = Math.max(...s.tyres.wear)
  const rate = m.rate
  const kind = s.tyres.kind
  const wet = kind==='wet'
  if (!laps) return null
  const needsTyres = wear + rate*1.15 > (laps<=3 ? 81 : 74)
  const low = fuel < Math.max(burn*1.06+.11,m.per*1.04)
  const damage = s.damage + .36*s.floor
  const unsafe = damage > 36 && laps>8 && range>4
  const driver = s.crew?.find(d=>d.name===s.driver)
  const owed = s.crew?.filter(d=>d.minutes<d.minimum && d!==driver) ?? []
  const outstanding = owed.reduce((sum,d)=>sum+d.minimum-d.minutes,0)
  const crewDue = outstanding>0 && s.minutesLeft < outstanding+9 && driver.minutes>=driver.minimum
  const finish = range >= laps+.04 && wear+rate*laps<=77 && !outstanding
  const early = m.mode!=='sprint' && s.safetyCar && !finish && s.lap-m.startLap>=6 &&
    laps>4 && range < laps-1 && (!m.economy || range < laps*.83)
  const pads = s.pads<17 && laps>14
  const shift = !m.day && !m.hyper && driver && driver.name!=='pro' &&
    driver.minutes >= driver.minimum && (range <= 7 || s.safetyCar || driver.minutes>=138)
  const due = low || needsTyres || unsafe || early || crewDue || pads || shift
  const wantWet = rainPlan(s,m,laps,due)
  const switchTyres = wet!==wantWet
  const deficit = Math.min(burn, m.per+.08) - (fuel-.51)/Math.max(1,laps)
  const stretch = (!low || (laps===1 && fuel>Math.max(burn-.16,m.per-.17))) &&
    deficit < (m.economy ? .61 : .44) && range > laps*.82 && !outstanding && wear+rate*laps<80
  m.lift = m.mode!=='sprint' && !switchTyres && stretch ? liftFor(deficit) : 0
  const canStayOut = stretch && !unsafe && !needsTyres && !pads && !crewDue && !shift
  if (!switchTyres && (!due || canStayOut)) return null

  const capacity = Math.floor(109/(m.per+.012))
  const after = Math.max(1, Math.ceil((s.minutesLeft*60-72)/Math.max(m.pace-1,m.paceNow-1) + .47))
  const stints = after<=capacity+1 ? 1 : Math.ceil(after/capacity)
  let length = stints===1 ? after : Math.ceil(after/stints)
  if (after > 2*capacity || outstanding>0) length = Math.min(after,capacity)
  const driverIn = nextDriver(s,m,wantWet)
  // Target a stop just after the minimum. Allocate two similar runs
  // if the driver needs more than a full tank of track time.
  let align = false
  if (driverIn && !m.day && !m.hyper && driverIn!=='pro') {
    const incoming = s.crew.find(d=>d.name===driverIn)
    const owedMinutes = incoming.minimum - incoming.minutes
    const lapsDue = Math.ceil(owedMinutes*60 / (m.pace + incoming.slower))
    if (lapsDue >= 10 && lapsDue <= capacity) {
      length = Math.min(capacity,lapsDue+1)
      align = true
    } else if (lapsDue>capacity && lapsDue<=2*capacity) {
      length = Math.min(capacity,Math.ceil(lapsDue/2)+1)
      align = true
    }
  }
  const choice = choose(s,m,length, stints===1 || align)
  const newKind = wantWet ? 'wet' : choice.kind
  if (!wantWet) length = Math.min(length, choice.length)
  const change = switchTyres || needsTyres || wear+rate*length>73 ||
    (length>6 && wear*length>480) || (newKind!==kind && length>10 && wear>20)
  const repair = (s.damage>=2 || s.floor>=3) && after > 7 + 18/Math.max(1,damage)
  const replacePads = m.day && s.pads<23 && after*0.19 > s.pads-15
  const reserve = stints===1 ? (length<6 ? 1.16 : .68) : .48
  const targetFuel = Math.min(110, (length+reserve)*m.per + .6)
  const add = Math.max(0,targetFuel-s.fuel+.27)
  if (early && !change && !repair && !replacePads && !low &&
      (!driverIn || s.driver===driverIn) && add < (stints===1 ? 6 : 42)) return null
  const tyre = change ? newKind : null
  const setup = change ? pressures(s,m,tyre) : {}
  const reason = switchTyres ? (wantWet ? 'Rain settling in. Fit wets' : 'Dry line forming. Back to slicks') :
    early ? 'Save time under the safety car' :
    shift ? 'Minimum time reached. Change drivers' :
    crewDue ? 'Driver change to meet minimum time' :
    unsafe ? 'Repair the car now' : needsTyres ? 'Tyres losing grip' :
    replacePads ? 'Fresh brake pads' :
    driverIn && driverIn!==s.driver ? 'Refuel while we change drivers' :
    change ? 'Refuel and take fresh tyres' : 'Keep the warm tyres and refuel'
  return {pit:{fuel:add, tyre, driver:driverIn, setup, repair, pads:replacePads}, reason}
}

// Use high power on the long runs. In a 24-hour race, spend less of
// the engine life on short exits where traction limits acceleration.
function power(s,m) {
  let engine = 100
  if (m.day) {
    const budget = 100 - 34.8*s.time/86400
    const error = budget-s.engineHealth
    const correction = clamp(error*(3.3+9/(1+s.minutesLeft/65)), -16, 55)
    const map = [96,69,95,52,63,84,59,92,93,55,77,80,100,92,86,52,94]
    engine = map[s.corner]-correction
  }
  if (s.engineHealth<=64) engine = Math.min(engine, s.engineHealth===64 ? 55 : 18)
  if (s.safetyCar) engine = 38
  if (s.engineTemp>=104) engine = Math.min(engine, 96-9*(s.engineTemp-104))
  return engine
}

export function drive(s) {
  const m = s.memory
  const kind = s.tyres.kind
  const wear = Math.max(...s.tyres.wear)
  const wet = kind==='wet'
  const i = s.corner
  if (s.stops !== (m.stops??0)) {
    m.stops = s.stops
    m.startLap = s.lap-1
    m.startTime = s.time
    m.lift = 0
    m.target = m.data[kind]?.target ?? nominal[kind]
    m.fuelAt15 = null
    if (wear<2) {
      m.lastWear = 0
      m.rate = m.data[kind]?.wear ?? 2
    }
    m.reason = null
    m.fresh = wear<2
  }
  if (s.safetyCar) m.caution = s.lap
  let pit = null
  if (i===15) {
    if (m.fuelAt15!=null && s.lap>(m.caution??-10)+1) {
      const burn = m.fuelAt15 - s.fuel + Math.max(0,m.lift-9)/242
      if (burn>m.per*.82 && burn<m.per*1.14) m.burn = .58*m.burn+.42*burn
      if (s.lastLap && s.lastLap > m.pace-6 && s.lastLap<m.pace+26)
        m.paceNow = .65*m.paceNow+.35*s.lastLap
    }
    m.fuelAt15 = s.fuel
    m.rate = .66*m.rate+.34*Math.max(.5,wear-m.lastWear)
    m.lastWear = wear
    const plan = planStop(s,m)
    if (plan) { pit=plan.pit; m.reason=plan.reason }
  }
  const long = m.mode==='endurance'
  const inFight = s.classAhead?.gap<1.6 || s.classBehind?.gap<1.2
  let level = long ? (m.day ? .58 : .82) : 1
  if (inFight && !s.safetyCar) level += long ? .12 : .21
  if (s.driver==='bronze') level *= .8
  if (s.dark || wet) level *= .94
  if (s.minutesLeft<8 && inFight) level=1.27
  if (s.safetyCar) level=.45
  const lift = heavy.includes(i) && !s.safetyCar ? m.lift : 0
  const controls = levers(s,m.target,level,m.mode,lift,power(s,m))
  // Fuel spikes when trapped in a queue. Recheck the margin during
  // the lap, while there's still time to coast to the pit entrance.
  const fraction = [.06,.97,.85,.82,.67,.66,.63,.58,.55,.43,.38,.36,.32,.28,.16,.13,.07][i]
  const margin = s.fuel - m.per*fraction
  if (margin < .20 && i>0 && i<16) {
    controls.lift = Math.max(controls.lift, clamp(100-400*margin,40,400))
    controls.engine = Math.min(controls.engine,margin < 0 ? 10 : 70)
  }
  const defend = heavy.includes(i) && (!long || s.minutesLeft<18 || inFight) ? 100 : 4
  const attack = long && s.minutesLeft>18 ? 74 : 80
  const opening = s.time-m.startTime < 110
  const message = m.reason || (
    s.safetyCar ? 'Save fuel behind the safety car' :
    m.lift>0 ? 'Lift early to make the finish' :
    opening && !s.stops ? (wet ? 'Start on wets for the rain' : 'Start on '+kind+' tyres for pace') :
    opening && m.fresh ? 'Build heat in the new tyres' :
    wet ? 'Hold the wets until the surface dries' :
    m.day ? 'Save the engine on short exits' :
    long ? 'Keep the tyres in their best range' : 'Push where the tyres can take it'
  )
  const say = m.message !== message ? message : undefined
  m.message = message
  return {...controls, attack, defend, line:50, pit, say}
}
