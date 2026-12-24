// Opens the viewer and measures how much work it gives the processor and the graphics chip.
// The test browser has no graphics chip, so its fps is far below the real one. Judge draw calls, triangles and main thread instead.
// node measure.mjs [race-24h.js] [phone] [shot.png] [startSecond]
import { createRequire } from 'module'; import { pathToFileURL, fileURLToPath } from 'url'; import path from 'path';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright'), args = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url));
const race = args.find(a => a.endsWith('.js')), phone = args.includes('phone'), shot = args.find(a => a.endsWith('.png')), from = +(args.find(a => /^\d+$/.test(a)) ?? 1500);
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--ignore-gpu-blocklist', '--use-angle=gl-egl', '--enable-gpu', '--enable-precise-memory-info', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone }), errors = [];
p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.addInitScript(() => { const G = window.__gl = { calls: 0, tris: 0 }, P = WebGL2RenderingContext.prototype, tri = (m, n) => m === 4 ? n / 3 : m > 4 ? n - 2 : 0;
  for (const [k, n, i] of [['drawArrays', 2], ['drawElements', 1], ['drawArraysInstanced', 2, 3], ['drawElementsInstanced', 1, 4]]) { const f = P[k]; P[k] = function (...a) { G.calls++; G.tris += tri(a[0], a[n]) * (i ? a[i] : 1); return f.apply(this, a); }; } });
const t = Date.now(); await p.goto(pathToFileURL(path.join(here, 'index.html')).href + (race ? '?race=' + race : '')); await p.waitForFunction(() => window.PitFeed); await p.waitForTimeout(1500);
console.log('page ready after', Date.now() - t - 1500, 'ms; graphics:', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'; }));
const cpu = async () => (await c.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value, c = await p.context().newCDPSession(p); await c.send('Performance.enable');
for (const speed of [1, 10, 60]) {
  await p.evaluate(([s, f]) => { PitFeed.seek(f); PitFeed.setSpeed(s); PitFeed.play(); }, [speed, from]); await p.waitForTimeout(800); const a = await cpu(); await p.evaluate(() => { __gl.calls = __gl.tris = 0; });
  const r = await p.evaluate(() => new Promise(ok => { const d = []; let l = performance.now(), s = l; const f = n => { d.push(n - l); l = n; n - s < 5000 ? requestAnimationFrame(f) : (d.sort((x, y) => x - y), ok({ n: d.length, fps: d.length / (n - s) * 1000, calls: __gl.calls / d.length, tris: __gl.tris / d.length })); }; requestAnimationFrame(f); }));
  console.log(`${speed}x: ${r.fps.toFixed(0)} fps without a graphics chip; per frame ${r.calls.toFixed(0)} draw calls, ${(r.tris / 1000).toFixed(0)}k triangles, ${((await cpu() - a) / r.n * 1000).toFixed(1)} ms main thread`);
}
await p.evaluate(() => PitFeed.pause()); await p.waitForTimeout(700); const q = await cpu(); await p.waitForTimeout(2000); console.log('paused: main thread busy', ((await cpu() - q) / 2 * 100).toFixed(0), '%; memory', await p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6)), 'MB');
if (shot) { await p.screenshot({ path: shot }); console.log('screenshot', shot); } console.log('errors:', errors.length ? errors.slice(0, 5) : 'none'); await b.close();
