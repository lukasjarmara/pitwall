import vm from 'node:vm';
// Loads one strategy script so that it can only see what the rules give it: no files, clock, network, chance or other cars.
// Everything crosses the border as text, so a script never holds an object that belongs to the race.
const LIMIT = { load: 1000, prepare: 20000, drive: 250 };      // milliseconds; far above what an honest script needs
const INSIDE = `(() => {
  const { parse, stringify } = JSON, memory = {}; let practise;
  delete globalThis.Date; delete globalThis.Promise; delete Math.random; delete globalThis.WebAssembly; delete globalThis.SharedArrayBuffer; delete globalThis.Atomics; delete globalThis.console;
  let controls, own;
  return {
    api(host) { practise = host; },
    ask(s) { s = parse(s); s.memory = own; return stringify(controls(s)) ?? 'null'; },
    prepare(b) {
      b = parse(b); b.memory = memory;
      b.practice = (o = {}) => { const mine = typeof o.controls === 'function', was = controls, had = own; own = {}; if (mine) controls = o.controls; try { return parse(practise(stringify({ ...o, controls: mine ? null : o.controls }), mine)); } finally { controls = was; own = had; } };
      return stringify(__script.prepare?.(b)) ?? 'null';
    },
    drive(s) { s = parse(s); s.memory = memory; return stringify(__script.drive?.(s)) ?? 'null'; },
  };
})()`;

export function sandbox(source, file = 'script.js') {
  if (/^\s*import\b/m.test(source)) throw new Error('A script is one file and cannot import anything');
  if (/\basync\b|\bawait\b|\bPromise\b|\bimport\s*\(/.test(source)) throw new Error('A script answers at once: async, await, Promise and import() are not allowed');
  const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
  const run = (code, timeout, name) => vm.runInContext(code, ctx, { timeout, filename: name });
  // Fixed in place before the script loads, so it cannot turn them into traps that run outside the time limit.
  run(`for (const k of ['__call', '__text']) Object.defineProperty(globalThis, k, { value: null, writable: true, configurable: false, enumerable: false });`, LIMIT.load, 'border.js');
  const inside = run(INSIDE, LIMIT.load, 'border.js');
  const body = source.replace(/(^|[;}])(\s*)export\s+(?=(async\s+)?(const|let|var|function)\b)/gm, '$1$2');
  run(`const __script = (() => { 'use strict'; ${body}\n;return { name: typeof name === 'undefined' ? null : String(name), prepare: typeof prepare === 'undefined' ? null : prepare, drive: typeof drive === 'undefined' ? null : drive }; })();`, LIMIT.load, file);
  // Runs one of the inside functions under a time limit. Only text goes in and only text comes out.
  const go = new vm.Script(`(() => { try { return '+' + __call(__text); } catch (e) { return '-' + String(e?.message ?? e); } })()`, { filename: file });
  const call = (what, value) => { ctx.__call = inside[what]; ctx.__text = JSON.stringify(value); const r = go.runInContext(ctx, { timeout: LIMIT[what] }); if (typeof r !== 'string') throw new Error('No usable answer'); if (r[0] === '-') throw new Error(r.slice(1, 200)); return JSON.parse(r.slice(1)); };
  let dead = null;
  const safe = (what, value) => {
    if (dead) throw new Error(dead);
    try { return call(what, value); } catch (e) { const m = String(e?.message ?? 'error').slice(0, 200); if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') dead = `Switched off after running too long in ${what}`; throw new Error(dead ?? m); }
  };
  const name = run('__script.name', LIMIT.load);
  return {
    name: typeof name === 'string' ? name.slice(0, 40) : '',
    prepare(b) {
      const { practice, memory, ...rest } = b;
      inside.api((text, own) => { try { const o = JSON.parse(text); if (own) o.controls = s => { const { memory, ...x } = s; return JSON.parse(inside.ask(JSON.stringify(x))); }; return JSON.stringify(practice(o) ?? null); } catch { return 'null'; } });
      return safe('prepare', rest);
    },
    drive(s) { const { memory, ...rest } = s; return safe('drive', rest); },
  };
}
