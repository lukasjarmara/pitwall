import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { smooth } from '../feed/smooth.mjs';
const zigzags = (X, Y) => { const n = X.length, h = [...X].map((_, i) => Math.atan2(Y[(i + 1) % n] - Y[i], X[(i + 1) % n] - X[i])), d = h.map((a, i) => { const b = h[(i + 1) % n] - a; return Math.atan2(Math.sin(b), Math.cos(b)) * 180 / Math.PI; }); return d.filter((a, i) => { const b = d[(i + 1) % n]; return a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > .1; }).length; };
test('the recorded line of every track is smooth and stays on the road', () => {
  for (const f of fs.readdirSync(new URL('../tracks/', import.meta.url))) {
    const T = JSON.parse(fs.readFileSync(new URL('../tracks/' + f, import.meta.url))), X = smooth(T.x), Y = smooth(T.y);
    assert.ok(zigzags(T.x, T.y) > 100 && zigzags(X, Y) < 15, `${f}: ${zigzags(X, Y)}`);
    assert.ok(Math.max(...[...X].map((x, i) => Math.hypot(x - T.x[i], Y[i] - T.y[i]))) < 1.2, f);
  }
});
