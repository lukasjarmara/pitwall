export const name = 'Ardennes'
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const mean = a => (a[0] + a[1] + a[2]) / 3

// Estimate standing water when we reach each sector on the next few laps.
// Blend local rain into the forecast, whose time origin is the last five-minute mark.
function outlook(s, lap, delay, count) {
  const water = [...s.wet]
  const age = (s.time || 0) % 300
  const forecast = s.forecast
  let t = 0
  const laps = []
  for (let i = 0; i < count; i++) {
    let level = 0
    for (let zone = 0; zone < 3; zone++) {
      const end = delay + (i + (zone + .5) / 3) * lap
      while (t < end) {
        const dt = Math.min(end - t, 25)
        const future = (t + age) / 60
        const j = forecast.findIndex(f => f.minutes >= future)
        const next = forecast[j]
        for (let k = 0; k < 3; k++) {
          const start = j ? forecast[j - 1].minutes * 60 - age : 0
          const a = j ? forecast[j - 1].mm : s.rain?.[k] ?? water[k] * 3
          const rain = a + (next.mm - a) * (t - start) / (next.minutes * 60 - age - start)
          const w = water[k]
          water[k] = rain > .05
            ? w + (Math.min(1, .25 + rain / 5) - w) * dt / 260 * (1 + rain / 3)
            : Math.max(0, w - (.0006 + Math.max(0, s.trackTemp - 8) * .000035) * dt * (.5 + w))
        }
        t += dt
      }
      level += water[zone] / 3
    }
    laps.push(level)
  }
  return laps
}

function dryTyre(s, laps) {
  const ambient = .45 * s.air + .55 * s.trackTemp
  return ambient > (laps > 23 ? 32 : laps > 17 ? 34 : 36) ? 'medium' : 'soft'
}

function pressures(s, tyre) {
  const ambient = .45 * s.air + .55 * s.trackTemp
  const p = tyre === 'wet' ? 74 : tyre === 'medium' ? 51 : clamp(55 + (20 - ambient) * .75, 54, 65)
  return { pressureFront: p, pressureRear: p + 1 }
}

export function prepare(b) {
  const m = b.memory
  const h = m.hyper = b.class === 'hypercar'
  m.minutes = b.race.minutes
  m.sprint = m.minutes === 20
  m.endurance = m.minutes > 60
  m.pace = h ? 121 : 135
  m.burn = h ? 4.8 : 4.32
  const wing = h ? 80 : m.minutes === 60 ? 72 : 80
  const wet = outlook(b, m.pace, 0, 4)
  const rain = wet[0] > .21 || (wet[0] > .09 && mean(wet) > .25 && wet[3] > .29)
  const tyre = rain ? 'wet' : dryTyre(b, m.sprint ? 10 : h ? 22 : 27)
  const fuel = m.sprint ? (h ? 53.7 : 44.2) : 110
  const setup = {
    wing, gearing: h ? 1 : 25, stiffness: m.sprint ? (h ? 84 : 73) : h ? 100 : 82,
    rideHeight: m.sprint ? 63 : (h ? 75 : 81) + (m.endurance ? 5 : 0),
    balance: 60 - .35 * wing, ...pressures(b, tyre),
    radiator: (h ? 45 : 54) + clamp((b.air - 22) * 1.6, -6, 12),
    brakeDucts: m.minutes === 1440 ? 39 : 21
  }
  m.lift = !h && m.minutes === 60 ? 62 : 0
  return { tyre, fuel, setup }
}

// Each lap starts just before La Source. Allow for the leader completing
// a lap after the timer expires and for a late change in the weather.
function lapsNeeded(s) {
  const m = s.memory
  const seconds = s.minutesLeft * 60
  const pace = m.pace + 14 * mean(s.wet)
  if (s.position === 1) return Math.max(0, Math.ceil((seconds - 12) / pace))
  const leader = s.rivals.find(c => c.position === 1)
  const extra = s.safetyCar ? 230 : 139
  if (seconds === 0 && !s.safetyCar) return 1
  if (seconds < 210 && leader && leader.lap > s.lap && !s.safetyCar) {
    const gap = leader.gap / (leader.lastLap || 140)
    const phase = (gap + .876) % 1
    const toLine = (1 - phase) * (121 + 15 * mean(s.wet))
    if (toLine > seconds + 5 && toLine < pace + 5) return 1
  }
  return Math.max(1, Math.ceil((seconds + extra - 15) / pace))
}

function pitCall(s) {
  const m = s.memory
  const remaining = lapsNeeded(s)
  const wear = Math.max(...s.tyres.wear)
  const fuel = s.fuel - .62
  const wet = s.tyres.kind === 'wet'
  const water = outlook(s, m.pace, fuel < m.burn ? 70 : 25, 8)
  const burn = m.burn - .24 * mean(water)
  const laps = Math.min(remaining, 8)
  let gain = 0
  for (let i = 0; i < laps; i++) {
    const delta = water[i] - .19
    gain += delta * (delta > 0 ? 52 : 75)
  }
  const needFuel = fuel < burn * .975 && !(remaining === 1 && fuel > burn * .86)
  const worn = wear >= 76 || (wear >= 70 && remaining > 3)
  const repair = (s.damage >= 2 && remaining > 7) || s.floor > 4
  const urgent = repair && s.damage >= 12 && remaining > 10
  const scheduled = needFuel || worn || urgent
  const cost = scheduled ? 0 : s.safetyCar ? 12 : m.endurance ? 19 : 36
  const switchTyres = wet
    ? (water[0] < .19 && (gain < -cost || water[0] < .08 && remaining >= 2))
    : water[0] > (scheduled && water[2] > .26 ? .095 : .165) && gain > cost && (water[1] > .22 || water[0] > .4)
  const caution = s.safetyCar && m.endurance && fuel < 61 && remaining * burn > fuel + 3
  if (!remaining || !(scheduled || switchTyres || caution)) {
    if (remaining === 1 && fuel < burn * 1.05) m.finishSave = clamp(35 + (burn - fuel + .12) * 225, 40, 260)
    return null
  }
  m.finishSave = 0
  const nextWet = switchTyres !== wet
  const target = Math.min(110, remaining * m.burn + 1.5)
  const add = Math.max(0, target - fuel)
  const rate = Math.max(1.3, wear / Math.max(1, s.tyres.laps + 1))
  const change = switchTyres || worn || wear + Math.min(remaining, 24) * rate > 74 || wear > 36 && remaining >= 11
  const tyre = change ? nextWet ? 'wet' : dryTyre(s, Math.min(remaining, m.hyper ? 22 : 25)) : null
  const pads = s.pads < 23 && s.pads - remaining * .16 < 15
  m.stopReason = switchTyres ? nextWet ? 'Rain building, box for wets' : 'Drying track, back to slicks'
    : caution ? 'Refuel under the safety car' : urgent ? 'Box to repair damage'
    : worn ? 'Tyres worn, box this lap' : 'Box for fuel'
  return { fuel: add, tyre, pads, repair, setup: tyre ? pressures(s, tyre) : {} }
}

// Temperature offsets at each corner relative to the exit of La Source.
const heat = [3,0,-8,-5,-6,-6,-4,2,2,-1,5,5,9,13,3,1,3]
const cornerPush = [9,0,11,7,6,6,7,7,9,6,6,7,10,0,8,9,7]
const throttle = [14,0,2,5,10,10,10,8,6,3,9,9,5,0,0,3,13]
const coast = [.54,0,0,1.15,0,0,.92,0,1.15,1.35,0,.78,0,0,.83,1.22,0]
const powerTrim = [0,20,0,25,11,5,16,2,3,23,6,7,0,3,10,25,0]

export function drive(s) {
  const m = s.memory, i = s.corner, h = m.hyper
  const wet = s.tyres.kind === 'wet'
  if (i === 1) {
    if (m.minutes === 60 && !h && !s.stops) {
      const pace = 136 + 14 * mean(s.wet)
      const laps = Math.ceil((s.minutesLeft * 60 + 126) / pace)
      const need = (s.fuel - .85) / Math.max(1, laps)
      m.lift = clamp(12 + (4.27 - .22 * mean(s.wet) - need) * 220, 0, 185)
    } else m.lift = 0
  }
  const pit = i === 15 ? pitCall(s) : null
  const risk = m.sprint ? 1.54 : m.minutes === 1440 ? .57 : m.endurance ? .67 : 1.06
  const scale = risk * (wet ? .83 : 1) * (s.dark ? .9 : 1)
  const hot = s.tyres.temp[0] - heat[i] - (wet ? 68 : s.tyres.kind === 'soft' ? 89 : 96)
  const excess = clamp(hot, 0, 17)
  const cold = m.endurance && !wet ? clamp((-hot - 4) / 13, 0, 1) : 0
  const bigStop = i === 0 || i === 3 || i === 15
  const fast = i === 1 || i === 13 || i === 14 && h && mean(s.wet) < .08
  const corner = fast ? 75 : 75 + cornerPush[i] * scale + (m.minutes === 1440 ? 2 : 3) * cold - .37 * excess
  const exit = 75 + throttle[i] * scale + 4 * cold - .4 * excess
  const brake = bigStop ? 75 + 11 * scale + 4 * cold - 1.2 * excess
    : clamp(72 - hot * 1.85, 44, 75 + 5 * scale + 7 * cold)
  const limits = fast ? 1 : (m.sprint ? 53 : m.endurance ? 19 : 33) * cornerPush[i] / 8 * (s.warnings % 4 === 3 && !m.endurance ? .36 : 1)
  const brakeBias = 52 + (s.fuel / 110 - .5) * 14 - (s.setup.wing - 50) * .16 - Math.min(7, excess * .85)
  const saving = Math.max(m.finishSave || 0, m.lift, m.endurance ? clamp(25 + hot * 2, 0, 46) : 0, excess * 4)
  const lift = i === 14 && h ? 0 : saving * coast[i]
  let engine = 100
  if (m.minutes === 1440) {
    const target = 63 + 37 * s.minutesLeft / 1440
    engine = clamp(97 - powerTrim[i] + (s.engineHealth - target) * 4, 60, 100)
    if (s.safetyCar) engine = 45
  }
  const attack = m.endurance ? 80 : 100
  const defend = s.classBehind?.gap < 1.3 && (bigStop || i === 1 || i === 13) ? 96 : 1
  if (i === 1) m.cold = cold > .45
  const say = pit ? m.stopReason : s.safetyCar ? 'Safety car, save fuel'
    : m.finishSave ? 'Stretch fuel to the flag' : m.lift > 30 ? 'Coasting to avoid a stop'
    : wet ? 'Wets for the standing water' : m.cold ? 'Push to warm the tyres' : m.endurance ? 'Manage tyre wear for a full stint' : 'Push on slicks'
  return { corner, exit, brake, limits, brakeBias, lift, engine, attack, defend, pit, say }
}
