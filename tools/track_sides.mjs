// Road edges and barrier distance every 0.3 m, for build_surface.py: node tools/track_sides.mjs <race.js> <out.json>
import fs from 'fs'; import vm from 'vm';
const [race, out] = process.argv.slice(2), kit = 'viewer/kit/', c = vm.createContext({ console, atob, setInterval() {}, requestAnimationFrame() {}, document: {}, location: { search: '' }, performance }); c.window = c; c.addEventListener = () => {};
for (const f of [race, kit + 'feed.js', kit + 'ground.js', kit + 'three.js', 'viewer/app/world.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), c);
const V = c.V, r = { el: [], er: [], bl: [], br: [], pit: V.pp.map(p => { const q = V.near(p.x, p.y, {}); return [q.s, q.l]; }) }; for (let s = 0; s < V.L; s += .3) { r.el.push(+V.edgeL(s).toFixed(2)); r.er.push(+V.edgeR(s).toFixed(2)); r.bl.push(+V.barrier(s, 1).toFixed(2)); r.br.push(+V.barrier(s, -1).toFixed(2)); }
fs.writeFileSync(out, JSON.stringify(r)); console.log(r.el.length);
