import vm from 'node:vm';
// Loads one strategy script so that it can only see what the rules give it: no files, clock, network, chance or other cars.
// Everything crosses the border as text, so a script never holds an object that belongs to the race.
const LIMIT = { load: 1000, prepare: 20000, qualify: 20000, drive: 250, lap: 250 };      // milliseconds; far above what an honest script needs
const INSIDE = `(() => {
  const { parse, stringify } = JSON, memory = {}; let practise;
  delete globalThis.Date; delete globalThis.Promise; delete Math.random; delete globalThis.WebAssembly; delete globalThis.SharedArrayBuffer; delete globalThis.Atomics; delete globalThis.console;
  let controls, own, lap;
  const guard = f => text => { try { return '+' + f(text); } catch (e) { try { return '-' + String(e?.message ?? e); } catch { return '-unknown error'; } } };
  const meet = b => {
    b = parse(b); b.memory = memory;
    b.practice = (o = {}) => { const mine = typeof o.controls === 'function', was = controls, had = own; own = {}; if (mine) controls = o.controls; try { return parse(practise(stringify({ ...o, controls: mine ? null : o.controls }), mine)); } finally { controls = was; own = had; } };
    return b;
  };
  return {
    api(host) { practise = host; },
    ask(s) { s = parse(s); s.memory = own; return stringify(controls(s)) ?? 'null'; },
    prepare: guard(b => stringify(__script.prepare?.(meet(b))) ?? 'null'),

    qualify: guard(b => {
      if (!__script.qualify) return 'null';
      const r = __script.qualify(meet(b)); lap = typeof r?.controls === 'function' ? r.controls : null; return stringify({ ...r, controls: lap ? null : r?.controls, own: !!lap }) ?? 'null';
    }),
    lap: guard(s => { s = parse(s); s.memory = memory; return stringify(lap(s)) ?? 'null'; }),
    drive: guard(s => { s = parse(s); s.memory = memory; return stringify(__script.drive?.(s)) ?? 'null'; }),
  };
})()`;

// A time limit costs more than most answers do. So a race can put one limit around many calls instead of one around each.
// `work` is cut off after `ms`, wherever it is. False means that it was cut off or that a script took longer than its own limit:
// what `work` did is then worthless, and has to be done again from the start without this, which switches off the script to blame.
let shared = false, slow = false;
const outer = vm.createContext({ work: null }), start = new vm.Script('work()');
export function sharedLimit(ms, work) {
  outer.work = work; shared = true; slow = false;
  try { start.runInContext(outer, { timeout: ms }); return !slow; } catch (e) { if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return false; throw e; } finally { shared = false; outer.work = null; }
}

export function sandbox(source, file = 'script.js') {
  if (/^\s*import\b/m.test(source)) throw new Error('A script is one file and cannot import anything');
  if (/\basync\b|\bawait\b|\bPromise\b|\bimport\s*\(/.test(source)) throw new Error('A script answers at once: async, await, Promise and import() are not allowed');
  const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
  const run = (code, timeout, name) => vm.runInContext(code, ctx, { timeout, filename: name });
  // Fixed in place before the script loads, so it cannot turn them into traps that run outside the time limit.
  run(`for (const k of ['__call', '__text']) Object.defineProperty(globalThis, k, { value: null, writable: true, configurable: false, enumerable: false });`, LIMIT.load, 'border.js');
  const inside = run(INSIDE, LIMIT.load, 'border.js');
  const body = source.replace(/(^|[;}])(\s*)export\s+(?=(async\s+)?(const|let|var|function)\b)/gm, '$1$2');
  run(`const __script = (() => { 'use strict'; ${body}\n;return { name: typeof name === 'undefined' ? null : String(name), prepare: typeof prepare === 'undefined' ? null : prepare, qualify: typeof qualify === 'undefined' ? null : qualify, development: typeof development === 'undefined' ? null : development, drive: typeof drive === 'undefined' ? null : drive }; })();`, LIMIT.load, file);
  // Runs one of the inside functions. Only text goes in and only text comes out. The guard is made before the script loads.
  const go = new vm.Script(`__call(__text)`, { filename: file });
  const limited = (what, text) => { ctx.__call = inside[what]; ctx.__text = text; return go.runInContext(ctx, { timeout: LIMIT[what] }); };
  const direct = (what, text) => { const from = performance.now(), r = inside[what](text); if (performance.now() - from > LIMIT[what]) slow = true; return r; };
  const call = (what, value) => { const text = JSON.stringify(value), r = shared && (what === 'drive' || what === 'lap') ? direct(what, text) : limited(what, text); if (typeof r !== 'string') throw new Error('No usable answer'); if (r[0] === '-') throw new Error(r.slice(1, 200)); return JSON.parse(r.slice(1)); };
  let dead = null;
  const safe = (what, value) => {
    if (dead) throw new Error(dead);
    try { return call(what, value); } catch (e) { const m = String(e?.message ?? 'error').slice(0, 200); if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') dead = `Switched off after running too long in ${what}`; throw new Error(dead ?? m); }
  };
  const name = run('__script.name', LIMIT.load);
  let development; try { development = JSON.parse(run('JSON.stringify(__script.development)', LIMIT.load)); } catch { development = null; }
  const meet = (what, b) => {
      const { practice, memory, ...rest } = b;
      inside.api((text, own) => { try { const o = JSON.parse(text); if (own) o.controls = s => { const { memory, ...x } = s; return JSON.parse(inside.ask(JSON.stringify(x))); }; return JSON.stringify(practice(o) ?? null); } catch { return 'null'; } });
      return safe(what, rest);
  };
  return {
    name: typeof name === 'string' ? name.slice(0, 40) : '', development,
    prepare: b => meet('prepare', b),
    qualify(b) { const r = meet('qualify', b); return r?.own ? { ...r, controls: s => { const { memory, ...rest } = s; return safe('lap', rest); } } : r; },
    drive(s) { const { memory, ...rest } = s; return safe('drive', rest); },
  };
}
