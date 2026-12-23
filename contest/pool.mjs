import { Worker } from 'worker_threads';
// Runs races side by side, longest first.
export const pool = (jobs, size) => new Promise((ok, bad) => { const todo = jobs.map((j, id) => ({ ...j, id })).sort((a, b) => a.minutes - b.minutes), out = []; let left = jobs.length; if (!left) return ok(out);
  const all = Array.from({ length: Math.min(size, jobs.length) }, () => { const w = new Worker(new URL('./worker.mjs', import.meta.url)), next = () => { const j = todo.pop(); if (j) w.postMessage(j); else w.terminate(); }; w.on('message', m => { if (m.fail) { all.forEach(w => w.terminate()); return bad(new Error(m.fail)); } out[m.job] = m.rows; if (!--left) ok(out); next(); }); w.on('error', bad); next(); return w; }); });
