// A simple driver whose habits are set by a few numbers. The field is filled with these; the two baselines are the ones to beat.
import { clamp } from '../sim/util.js';
// Whoever still has to drive most among those who are fresh, and the fastest once all have done their share.
const next = s => { const fresh = s.crew.filter(d => d.tired < 1.3), all = fresh.length ? fresh : [...s.crew].sort((a, b) => a.tired - b.tired).slice(0, 1), due = d => Math.max(0, d.minimum + 2 - d.minutes) * (d.minimum > 0); return [...all].sort((a, b) => due(b) - due(a) || a.slower - b.slower || a.tired - b.tired)[0].name; };
const SETUP = { wing: 45, gearing: 45, brakeBias: 52, balance: 52, stiffness: 50, rideHeight: 45, pressureFront: 45, pressureRear: 45, radiator: 45, brakeDucts: 40 };
// Fuel for a lap goes with the length of the track; the habits were set at Spa.
const share = b => b.track.length / 6925;
export function driver(name, st = {}) {
  const S = { pace: 78, attack: 50, defend: 50, lift: 0, limits: 25, engine: 85, tyre: 'medium', wearStop: 70, stint: 1, rainNerve: 0.22, setup: {}, ...st };
  return {
    name, class: S.class ?? 'gt3', style: S,
    script: {
      qualify: b => ({ setup: { ...SETUP, ...S.setup }, tyre: Math.max(...b.wet) > 0.25 ? 'wet' : 'soft', fuel: 32 * share(b), controls: { corner: Math.min(82, S.pace + 3), brake: Math.min(82, S.pace + 3), exit: S.pace, engine: 95, limits: 20 } }),
      prepare: b => ({ setup: { ...SETUP, ...S.setup }, tyre: Math.max(...b.wet) > 0.25 ? 'wet' : S.tyre, driver: b.crew?.[0].name, fuel: b.race.minutes ? Math.min(110, (b.race.minutes * 60 / b.classes[b.class].typicalLap + 2) * 4.3 * share(b) * S.stint) : Math.min(110, (b.race.laps + 1.5) * 4.3 * share(b) * S.stint) }),
      drive(s) {
        const per = s.fuelPerLap ?? 4.2, left = s.lapsLeft ?? s.minutesLeft * 60 / (s.lastLap ?? (s.class === 'gt3' ? 141 : 128)) + 1.2, range = s.fuel / per, wet = (s.wet[0] + s.wet[1] + s.wet[2]) / 3, on = s.tyres.kind;
        const wear = Math.max(...s.tyres.wear), ends = range > left + 0.3;
        let pit = null, say;
        const want = wet > S.rainNerve ? 'wet' : S.tyre, wrong = (on === 'wet') !== (want === 'wet') && Math.abs(wet - S.rainNerve) > 0.05 && left > 2;
        const need = clamp((left + 1) * per - s.fuel, 0, 110 - s.fuel);
        const why = wrong ? (want === 'wet' ? 'Track is wet, going to wets' : 'Track is drying, back to slicks') : range < 1.6 && !ends ? 'Fuel is nearly gone' : wear > S.wearStop && left > 5 ? 'Tyres are finished' : s.damage > 22 && left > 6 ? 'Repairing the damage' : s.safetyCar && !ends && range < 14 ? 'Cheap stop behind the safety car' : null;
        if (why) { pit = { fuel: need, tyre: wrong || wear > 30 || on !== want ? want : null, repair: s.damage > 12, pads: s.pads < 25 && left > 15, driver: s.crew && next(s) }; say = why; }
        const short = !ends && left - range < 2.5 && left - range > 0 && left < 18, hot = s.engineTemp > 104;
        const calm = (wet > 0.1 && on !== 'wet' ? 14 : 0) + (wear > 60 ? 4 : 0) + (s.tyres.laps < 1 ? 5 : 0);
        if (!say) say = short ? 'Saving fuel to skip a stop' : hot ? 'Engine is hot, backing off' : s.classBehind && s.classBehind.gap < 0.8 ? `Covering ${s.classBehind.name}` : s.classAhead && s.classAhead.gap < 0.9 ? `Attacking ${s.classAhead.name}` : 'Managing the stint';
        return { lift: short ? 110 : S.lift, brake: S.pace - calm, corner: S.pace - calm, exit: S.pace - calm, engine: hot || short ? 45 : S.engine, limits: S.limits, attack: S.attack, defend: S.defend, pit, say };
      },
    },
  };
}
export const BASELINES = [
  driver('Steady', { pace: 70, engine: 65, attack: 25, defend: 25, limits: 5, lift: 20, wearStop: 62 }),
  driver('Flat out', { pace: 95, engine: 100, attack: 95, defend: 85, limits: 85, tyre: 'soft' }),
];
export const FIELD = [
  ...BASELINES,
  driver('Low wing', { setup: { wing: 15, gearing: 70 } }), driver('High wing', { setup: { wing: 85, gearing: 25 } }),
  driver('Fuel saver', { lift: 90, engine: 45, pace: 77 }), driver('Tyre saver', { pace: 72, tyre: 'hard', wearStop: 80 }),
  driver('Early stopper', { stint: 0.45, tyre: 'soft', wearStop: 55 }), driver('Long runner', { tyre: 'hard', wearStop: 85, engine: 75 }),
  driver('Rain gambler', { rainNerve: 0.38, pace: 79 }), driver('Brawler', { attack: 100, defend: 100, pace: 80 }),
  driver('Gentleman', { attack: 20, defend: 5, pace: 79 }), driver('Balanced'),
];
const H = { class: 'hypercar' };
export const HYPER = [
  driver('Cool head', { ...H, pace: 76, attack: 40, engine: 75 }), driver('Sprinter', { ...H, tyre: 'soft', stint: 0.5, wearStop: 58, pace: 80 }),
  driver('Slipstreamer', { ...H, setup: { wing: 20, gearing: 65 }, attack: 75 }), driver('Corner king', { ...H, setup: { wing: 80, gearing: 30 } }),
  driver('Engine saver', { ...H, engine: 50, lift: 60 }), driver('Hothead', { ...H, pace: 90, attack: 95, defend: 90, limits: 70 }),
];
