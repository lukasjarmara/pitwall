import vm from 'node:vm';
// Loads one strategy script so that it can only see what the rules give it: no files, clock, network, chance or other cars.
// Everything crosses the border as text, so a script never holds an object that belongs to the race.
const LIMIT = { load: 1000, prepare: 20000, drive: 250 };      // milliseconds; far above what an honest script needs
const INSIDE = `(() => {
  const { parse, stringify } = JSON, memory = {}; let practise;
  delete globalThis.Date; delete Math.random; delete globalThis.WebAssembly; delete globalThis.SharedArrayBuffer; delete globalThis.Atomics; delete globalThis.console;
  let controls;
  return {
    api(host) { practise = host; },
    ask(s) { return stringify(controls(parse(s))) ?? 'null'; },
    prepare(b) {
      b = parse(b); b.memory = memory;
      b.practice = (o = {}) => { const mine = typeof o.controls === 'function', was = controls; if (mine) controls = o.controls; try { return parse(practise(stringify({ ...o, controls: mine ? null : o.controls }), mine)); } finally { controls = was; } };
      return stringify(__script.prepare?.(b)) ?? 'null';
    },
    drive(s) { s = parse(s); s.memory = memory; return stringify(__script.drive?.(s)) ?? 'null'; },
  };
})()`;

export function sandbox(source, file = 'script.js') {
  if (/^\s*import\b/m.test(source)) throw new Error('A script is one file and cannot import anything');
  const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
  const run = (code, timeout, name) => vm.runInContext(code, ctx, { timeout, filename: name });
  const inside = run(INSIDE, LIMIT.load, 'border.js');
  const body = source.replace(/(^|[;}])(\s*)export\s+(?=(async\s+)?(const|let|var|function)\b)/gm, '$1$2');
  run(`const __script = (() => { 'use strict'; ${body}\n;return { name: typeof name === 'undefined' ? null : String(name), prepare: typeof prepare === 'undefined' ? null : prepare, drive: typeof drive === 'undefined' ? null : drive }; })();`, LIMIT.load, file);
  // Runs one of the inside functions under a time limit. Only text goes in and only text comes out.
  const go = new vm.Script('__call(__text)', { filename: file });
  const call = (what, value) => { ctx.__call = inside[what]; ctx.__text = JSON.stringify(value); return JSON.parse(String(go.runInContext(ctx, { timeout: LIMIT[what] }))); };
  let dead = null;
  const safe = (what, value) => {
    if (dead) throw new Error(dead);
    try { return call(what, value); } catch (e) { const m = String(e?.message ?? 'error').slice(0, 200); if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') dead = `Switched off after running too long in ${what}`; throw new Error(dead ?? m); }
  };
  return {
    name: String(run('__script.name ?? ""', LIMIT.load)).slice(0, 40),
    prepare(b) {
      const { practice, memory, ...rest } = b;
      inside.api((text, own) => { try { const o = JSON.parse(text); if (own) o.controls = s => { const { memory, ...x } = s; return JSON.parse(inside.ask(JSON.stringify(x))); }; return JSON.stringify(practice(o) ?? null); } catch { return 'null'; } });
      return safe('prepare', rest);
    },
    drive(s) { const { memory, ...rest } = s; return safe('drive', rest); },
  };
}
