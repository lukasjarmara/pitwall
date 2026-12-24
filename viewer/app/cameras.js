// Cameras and the TV director. Every shot returns a position, a point to look at and a lens angle.
(() => {
const { T, L, clamp, mix, smooth, wrap, delta, road, floor } = V, P = V.pose, TAU = Math.PI * 2;
const spots = V.spots = [
  { name: 'La Source', at: 238, side: 1, off: 7, h: 5.5, look: 262, fov: 62 }, { name: 'Eau Rouge', at: 850, side: 1, off: 1.5, h: 4, look: 1010, fov: 46 }, { name: 'Raidillon', at: 1150, side: 1, off: 5, h: 5, look: 1000, fov: 46 }, { name: 'Kemmel straight', at: 1700, side: -1, off: 6, h: 3, look: 1560, fov: 40 }, { name: 'Les Combes', at: 2322, side: 1, off: 9, h: 6, look: 2262, fov: 58 },
  { name: 'Bruxelles', at: 2935, side: 1, off: 12, h: 7, look: 2862, fov: 58 }, { name: 'Pouhon', at: 3800, side: -1, off: 14, h: 8, look: 3690, fov: 52 }, { name: 'Fagnes', at: 4385, side: 1, off: 10, h: 5, look: 4310, fov: 52 }, { name: 'Campus', at: 4800, side: 1, off: 11, h: 6, look: 4715, fov: 52 }, { name: 'Blanchimont', at: 5790, side: -1, off: 9, h: 5, look: 5665, fov: 46 }, { name: 'Bus Stop', at: 6590, side: 1, off: 7, h: 6.5, look: 6545, fov: 64 }, { name: 'Pit lane', pit: true, fov: 56 }, { name: 'Finish line', at: 6860, side: 1, off: 5, h: 4.5, look: 28, fov: 50 } ];
const shot = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, up: 0 }), o = {}, o2 = {};
const put = (v, x, y, h) => v.set(x, h, -y);
// a trackside place: s along the lap, on the outside of the bend unless told otherwise
V.spotAt = s => { const c = T.corners.find(c => s > c.from - 30 && s < c.to + 30); return { name: c ? c.name : 'Trackside', at: s, side: V.curve(s) > 0 ? -1 : 1, off: 6, h: 4.5, look: s - 90, fov: 52 }; };
const spotPos = (v, sp) => { const e = sp.side > 0 ? V.edgeL(sp.at) : V.edgeR(sp.at); road(sp.at, sp.side * (e + Math.min(sp.off, Math.max(2.2, V.barrier(sp.at, sp.side) - 1))), o); put(v, o.x, o.y, Math.max(o.h, floor(o.x, o.y)) + sp.h); };
// trackside cameras and clear helicopter angles, worked out beforehand by tools/viewer-sight.mjs with the real walls, fences, trees and hills in the way
const SHOTS = V.sight.shots.map(([x, h, z, from, len, at, near], i) => ({ i, x, h, z, from, len, at, near })), into = (c, s) => wrap(s - c.from);
for (const sp of spots) if (['Raidillon', 'Les Combes', 'Bruxelles', 'Pouhon', 'Fagnes', 'Campus', 'Blanchimont'].includes(sp.name)) { let best = null, top = -1e9; for (const c of SHOTS) { const k = into(c, sp.look), pass = delta(c.from + c.at, sp.look); if (k > c.len || pass < -20 || pass > 150) continue; const score = Math.min(k, 170) + Math.min(c.len - k, 110) - Math.abs(c.near - 24) * 5 - Math.abs(pass - 45) * .8; if (score > top) { top = score; best = c; } } if (best) { sp.cam = best; sp.aim = best.from + best.at - 42; } }
const trackside = sp => { const c = shot(); if (sp.pit) { V.lane(V.boxA - 26, 1.6, o); put(c.pos, o.x, o.y, o.h + 3.4); V.lane(V.boxA + 60, -3.5, o); put(c.look, o.x, o.y, o.h + .6); } else if (sp.cam) { c.pos.set(sp.cam.x, sp.cam.h, sp.cam.z); road(sp.aim, 0, o); put(c.look, o.x, o.y, o.h + .8); } else { spotPos(c.pos, sp); road(sp.look, 0, o); put(c.look, o.x, o.y, o.h + .8); } c.fov = sp.fov; return c; };
// the lowest angle from which a helicopter sees a car at s, looking from direction a
const LOW = V.sight.low, LN = LOW.length / 24, lowAt = (n, k) => (LOW.charCodeAt((n % LN) * 24 + (k + 48) % 24) - 48) * 3 * Math.PI / 180;
const clearAngle = (s, a) => { const n = Math.floor(wrap(s) / 20), k = Math.floor(((a / TAU * 24) % 24 + 24) % 24); return Math.max(lowAt(n, k), lowAt(n, k + 1), lowAt(n + 1, k), lowAt(n + 1, k + 1)); };
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
let heliState = null; const LOOKS = [[62, .55, 2.5, 33], [115, .72, 1.75, 27], [48, .5, 3.6, 40], [150, .85, -2.2, 26], [80, .6, -2.9, 30], [40, .75, -1.6, 46], [185, .95, 2.9, 24]];
const heli = (id, dt, now, snap) => { const p = P[id], c = shot(); let q = heliState; const yaw = Math.atan2(p.ty, p.tx); if (!q || q.id !== id || snap) { q = heliState = { id, yaw, n: (id * 3) % LOOKS.length, since: now, a: null, cl: .4, k: 0 }; }
  if (now - q.since > 13 + (q.n % 3) * 3) { q.from = q.a; q.n = (q.n + 1) % LOOKS.length; q.since = now; }
  if (p.pit) { const a = yaw + Math.PI / 2 + .75 + Math.sin(now * .1) * .2, r = 13; put(c.pos, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.h + 13); put(c.look, p.x, p.y, p.h + .6); c.fov = V.portrait ? 48 : 36; q.a = null; return c; }
  let w = LOOKS[q.n]; if (q.from) { const f = smooth(0, 7, now - q.since); let d = (w[2] - q.from[2]) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; w = [mix(q.from[0], w[0], f), mix(q.from[1], w[1], f), q.from[2] + d * f, mix(q.from[3], w[3], f)]; }
  q.a = w; let dy = (yaw - q.yaw) % TAU; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU; q.yaw += clamp(dy * ease(dt, 3.2), -.55 * dt, .55 * dt);
  const drift = Math.sin(now * .13) * .22, az = q.yaw + w[2] + drift, dist = w[0] * (1 + .12 * Math.sin(now * .17 + 1)), ax = Math.cos(az), ay = Math.sin(az); const f = 2 + 4 * smooth(0, 60, p.v);
  // it climbs before the car goes behind something, not after
  let need = 0; for (let k = 0; k < 6; k++) need = Math.max(need, clearAngle(p.s + p.v * k * .5, az)); need = clamp(need + .04, .2, 1.45); if (q.fresh !== false) { q.cl = need; q.fresh = false; } q.cl += (need - q.cl) * ease(dt, need > q.cl ? .45 : 2.5); const el = Math.max(w[1], q.cl);
  put(c.pos, p.x + ax * Math.cos(el) * dist, p.y + ay * Math.cos(el) * dist, p.h + Math.sin(el) * dist); put(c.look, p.x + p.tx * f, p.y + p.ty * f, p.h + .5); c.pos.y += Math.sin(now * .7) * .4; c.fov = w[3] * (V.portrait ? 1.25 : 1); return c; };
let fy = null; const chase = (id, dt, snap, playback) => { const p = P[id], c = shot(), back = 8.6 + (playback - 1) * 4 + (V.portrait ? 1.5 : 0), h = 2.75 + (playback - 1) * 1.6; if (p.pit) { put(c.pos, p.x - p.tx * back + p.ty * 1.2, p.y - p.ty * back - p.tx * 1.2, p.h + h); put(c.look, p.x + p.tx * 6, p.y + p.ty * 6, p.h + .8); c.fov = 52; return c; }
  if (!fy || fy.id !== id || snap) fy = { id, lat: p.lat }; fy.lat += (p.lat - fy.lat) * ease(dt * playback, .45); road(p.s - back, fy.lat * .85 + p.lat * .15, o); put(c.pos, o.x, o.y, Math.max(o.h, p.h - p.slope * back * .7) + h); road(p.s + 9, mix(p.lat, 0, .3), o2); put(c.look, mix(p.x, o2.x, .75), mix(p.y, o2.y, .75), mix(p.h, o2.h, .75) + .95); c.fov = (47 + p.v * .11) * (V.portrait ? 1.12 : 1); return c; };
// from high up: used whenever the race runs too fast for a camera at the car
let aero = null; const CX = 330, CY = -860;
const aerial = (id, dt, playback, snap) => { const p = P[id], c = shot(), whole = smooth(18, 45, playback), H = mix(clamp(playback * 40, 160, 900), whole > 0 ? circuitDist() : 0, whole); if (!aero || snap) aero = { x: p.x, y: p.y, H, yaw: V.portrait ? 0 : -Math.PI / 2 };
  const tau = .10 + playback * .012; const k = ease(dt, tau); aero.x += (mix(p.x, CX, whole) - aero.x) * k; aero.y += (mix(p.y, CY, whole) - aero.y) * k; aero.H += (H - aero.H) * ease(dt, .8); const g = floor(clamp(aero.x, -700, 1300), clamp(aero.y, -2400, 500)), a = aero.yaw; put(c.look, aero.x, aero.y, g * (1 - whole)); const t = mix(.62, .5, whole); put(c.pos, aero.x - Math.cos(a + Math.PI / 2) * aero.H * t, aero.y - Math.sin(a + Math.PI / 2) * aero.H * t, g * (1 - whole) + aero.H * .84); c.fov = 38; return c; };
const circuitDist = () => { const a = V.size.free / V.size.h; return V.portrait || a < .95 ? Math.max(3950, 1560 / a / .62) : Math.max(2450, 5000 / a); };
const circuit = () => { const c = shot(), H = circuitDist(), a = V.portrait || V.size.free / V.size.h < .95 ? 0 : -Math.PI / 2; put(c.look, CX, CY, 0); const t = .5; put(c.pos, CX - Math.cos(a + Math.PI / 2) * H * t, CY - Math.sin(a + Math.PI / 2) * H * t, H * .866); c.fov = 38; return c; };

/* ---------- TV director: finds a story, then films it in calm, long shots ---------- */
const tv = V.tv = { id: 0, other: null, kind: '', why: '', since: -99, story: -99, n: 0, recent: [], used: [] };
const ord = V.ord = k => k + (k % 10 === 1 && k !== 11 ? 'st' : k % 10 === 2 && k !== 12 ? 'nd' : k % 10 === 3 && k !== 13 ? 'rd' : 'th');
const stories = s => { const r = [], cls = {}; for (const c of s.cars) (cls[c.class] ??= []).push(c); const by = id => s.cars.find(c => c.id === id);
  for (const k in cls) { const l = cls[k]; for (let i = 0; i < l.length; i++) { const c = l[i]; if (c.status !== 'racing') continue; if (!i) r.push({ id: c.id, other: null, score: k === 'hypercar' ? 2 : 1.4, why: `Leads ${V.CLASSNAME[k]}` }); const a = l[i - 1]; if (a && a.status === 'racing' && c.gapClassAhead < 1.6 && Math.abs(c.distance - a.distance) < 130) r.push({ id: c.id, other: a.id, score: 9 - c.gapClassAhead * 3.2 + (i === 1 ? 3 : i < 4 ? 1.5 : 0) + (c.pulledOut ? 1.5 : 0) + (s.flag === 'safety' ? -4 : 0), why: 'fight' }); } }
  for (let i = s.events.length - 1; i >= 0; i--) { const e = s.events[i], d = s.time - e.time; if (d > 14) break; if (e.car == null || !by(e.car)) continue; const v = { spin: 13, crash: 16, contact: 9, out: 10, pit: s.events.filter(x => x.type === 'pit' && s.time - x.time < 40).length > 3 ? 7 : 8.5, slip: 6 }[e.type]; if (v) r.push({ id: e.car, other: null, score: v - d * .2, why: e.text, event: e.type }); }
  for (const c of s.cars) if (c.status === 'racing' && c.lapsBehind === 0 && s.left < 40 && c.classPosition === 1) r.push({ id: c.id, other: null, score: 12, why: `Leads ${V.CLASSNAME[c.class]}` });
  for (const x of r) { const seen = tv.recent.find(q => q.id === x.id); if (seen) x.score -= 3 * Math.max(0, 1 - (V.now - seen.t) / 70); } return r.sort((a, b) => b.score - a.score); };
let tvCam = null;
const direct = (s, playback, snap) => { if (tv.kind === 'side' && !snap && playback <= 2.5 && leaving(playback)) { next(s, playback, true); return; } const now = V.now, fast = playback > 2.5, held = now - tv.since, story = now - tv.story; let cut = snap || held > 60; const me = P[tv.id], done = me.c && (me.c.status === 'out' && !me.show);
  if (!snap && held < (fast ? 11 : 8)) { if (!done) return; } const list = stories(s), best = list[0], cur = list.find(x => x.id === tv.id);
  if (!fast && !cut && held < 14 && !(best && best.score > (cur ? cur.score : 0) + 5)) return;
  if (best && (snap || !cur || story > 34 || best.score > cur.score + 3)) { if (best.id !== tv.id || snap) { tv.recent = [{ id: tv.id, t: now }, ...tv.recent].slice(0, 6); tv.id = best.id; tv.story = now; tv.n = snap ? 0 : tv.n + 1; } else tv.story = now - 12; }
  next(s, playback, false); };
// the clear stretch ahead of this camera is about to end, or the car has driven far away from it
const leaving = playback => { const p = P[tv.id], c = tvCam.shot, k = into(c, p.s); return p.pit || k > c.len - Math.max(12, p.v * playback * .35) || k - c.at > Math.max(90, p.v * playback * 2.6); };
const next = (s, playback, over) => { const now = V.now, p = P[tv.id], last = tv.kind; tv.since = now; if (playback > 2.5) { tv.kind = 'air'; return; } tv.n++; tv.kind = p.pit ? 'heli' : ['heli', 'side', 'chase', 'side'][tv.n % 4]; if (over && tv.kind === 'side') tv.kind = ['heli', 'chase'][tv.n >> 1 & 1]; if (tv.kind === last && last === 'chase') tv.kind = 'heli';
  if (tv.kind === 'side') { const v = Math.max(12, p.v * playback); let best = null, top = 0; for (const c of SHOTS) { const k = into(c, p.s); if (k > c.len) continue; const left = Math.min((c.len - k) / v, (c.at - k) / v + 2.6), pass = (c.at - k) / v; if (left < 5.5 || pass < 1.8 || pass > 11) continue; const score = Math.min(left, 9) - Math.abs(c.near - 17) * .12 - (tv.used.includes(c.i) ? 6 : 0) + V.hash(c.i + tv.n * 31) * 2.5; if (score > top) { top = score; best = c; } }
    if (best) { tv.used = [best.i, ...tv.used].slice(0, 14); tvCam = { at: best.from + best.at, c: shot(), shot: best, look: null }; tvCam.c.pos.set(best.x, best.h, best.z); } else tv.kind = last === 'heli' ? 'chase' : 'heli'; }
  heliState = null; fy = null; tv.cut = true; };
V.subject = () => V.mode === 'tv' ? tv.id : V.pick;
V.resetTv = () => { tv.reset = true; };
const side = (dt, playback) => { const p = P[tv.id], c = tvCam.c, d = Math.hypot(c.pos.x - p.x, c.pos.z + p.y); const t = new THREE.Vector3(p.x + p.tx * 3, p.h + .7, -(p.y + p.ty * 3)); tvCam.look = tvCam.look ? tvCam.look.lerp(t, ease(dt * playback, .10)) : t; c.look.copy(tvCam.look); const want = clamp(2 * Math.atan((V.portrait ? 11 : 8.5) / d) * 57.3, 13, 58); c.fov = tvCam.fov = tvCam.fov ? mix(tvCam.fov, want, ease(dt, .6)) : want; return c; };

/* ---------- choosing and blending ---------- */
V.mode = 'tv'; V.pick = 0; V.spot = spots[1]; V.user = { yaw: 0, tilt: 0, zoom: 1 };
let prev = null, blend = null, last = '';
V.aim = (s, cam, dt, playback, snap) => {
  const now = V.now; if (V.mode === 'tv') { direct(s, playback, snap || tv.reset); tv.reset = false; }
  const id = V.subject(), fast = playback > 2.5; let kind = V.mode === 'tv' ? tv.kind : V.mode; if (fast && (kind === 'side' || kind === 'chase' || kind === 'heli' || kind === 'follow')) kind = 'air'; if (!fast && kind === 'air') { tv.since = -99; direct(s, playback, true); kind = tv.kind; }
  const tag = V.mode + kind + (kind === 'static' ? V.spot.name + V.spot.at : ''), hard = snap || tv.cut || last !== tag && !last.startsWith(V.mode); tv.cut = false; if (hard) V.cuts = (V.cuts || 0) + 1;
  const c = kind === 'heli' ? heli(id, dt, now, snap) : kind === 'follow' || kind === 'chase' ? chase(id, dt, snap, playback) : kind === 'static' ? trackside(V.spot) : kind === 'side' ? side(dt, playback) : kind === 'circuit' ? circuit() : aerial(id, dt, playback, snap || (last !== tag && !last.endsWith('air')));
  // changing playback speed or the car glides; a new camera cuts
  if (prev && !hard && last && last !== tag && last.startsWith(V.mode) && kind !== 'static') blend = { t: now, pos: prev.pos.clone(), look: prev.look.clone(), fov: prev.fov }; if (hard || last !== tag && !last.startsWith(V.mode)) blend = null; last = tag;
  if (blend) { const f = smooth(0, 1.3, now - blend.t); if (f >= 1) blend = null; else { c.pos.lerpVectors(blend.pos, c.pos, f); c.look.lerpVectors(blend.look, c.look, f); c.fov = mix(blend.fov, c.fov, f); } }
  prev = { pos: c.pos.clone(), look: c.look.clone(), fov: c.fov }; V.kind = kind;
  // the viewer's own turn and zoom, on top of the shot
  const u = V.user; if (u.yaw || u.tilt || u.zoom !== 1) { if (kind === 'static' || kind === 'side') { const d = c.look.clone().sub(c.pos), l = d.length(), y = Math.atan2(d.z, d.x) + u.yaw, t = clamp(Math.asin(d.y / l) + u.tilt, -1.2, 1); c.look.set(c.pos.x + Math.cos(y) * Math.cos(t) * l, c.pos.y + Math.sin(t) * l, c.pos.z + Math.sin(y) * Math.cos(t) * l); c.fov = clamp(c.fov * u.zoom, 8, 90); } else { const d = c.pos.clone().sub(c.look), l = d.length() * u.zoom, y = Math.atan2(d.z, d.x) + u.yaw, t = clamp(Math.asin(d.y / d.length()) + u.tilt, .05, 1.5); c.pos.set(c.look.x + Math.cos(y) * Math.cos(t) * l, c.look.y + Math.sin(t) * l, c.look.z + Math.sin(y) * Math.cos(t) * l); } }
  if (kind !== 'static') c.pos.y = Math.max(c.pos.y, floor(c.pos.x, -c.pos.z) + 1.3);
  const dist = c.pos.distanceTo(c.look), near = kind === 'circuit' || kind === 'air' ? Math.max(2, dist * .2) : .5; cam.position.copy(c.pos); cam.up.set(0, 1, 0); cam.lookAt(c.look); if (cam.fov !== c.fov || cam.near !== near) { cam.fov = c.fov; cam.near = near; cam.updateProjectionMatrix(); } return { kind, dist };
};
})();
