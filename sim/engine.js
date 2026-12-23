import { CORE } from './core.js';
// The compiled simulator (sim/core, written in Rust) and its memory. Every value the two sides share is a 64-bit number.
const drivers = new Map(), host = race => drivers.get(race);
const module = new WebAssembly.Module(Uint8Array.from(atob(CORE), c => c.charCodeAt(0)));
export const core = new WebAssembly.Instance(module, { env: {
  ask: (race, car) => host(race).ask(car), news: (race, car, kind, a, b) => host(race).news(car, kind, a, b),
  pow: Math.pow, hypot: Math.hypot, ln: Math.log, sin: Math.sin, cos: Math.cos,
} }).exports;
// The memory moves when it grows, which leaves the old view empty.
let view = new Float64Array(core.memory.buffer);
export const mem = () => view.length ? view : view = new Float64Array(core.memory.buffer);
export const at = pointer => pointer / 8;
// Where each field is, counted in numbers from the start of a race or a car.
const layout = car => {
  const text = new TextDecoder().decode(new Uint8Array(core.memory.buffer, core.fields(car), core.fields_length(car))), out = {}; let i = 0;
  for (const f of text.trim().split(' ')) { const [name, n] = f.split(':'); out[name] = i; i += n ? +n : 1; }
  return out;
};
export const CAR = layout(1), RACE = layout(0);
const bin = new FinalizationRegistry(([free, pointer]) => { drivers.delete(pointer); core[free](pointer); });
export const own = (object, free, pointer) => { bin.register(object, [free, pointer]); return pointer; };
// Runs the race with someone to answer for the drivers; nobody is kept in between, so a race nobody uses any more is freed.
export const during = (race, answers, work) => { drivers.set(race, answers); try { return work(); } finally { drivers.delete(race); } };
