// Puts the race viewer into one folder that any web server can serve: node tools/viewer-site.mjs <folder>
import fs from 'fs'; import path from 'path';
const out = process.argv[2], here = f => new URL('../' + f, import.meta.url).pathname; fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(here('viewer/app'))) if (f !== 'index.html') fs.copyFileSync(here('viewer/app/' + f), path.join(out, f));
for (const f of ['viewer/race.js', 'feed/feed.js', 'viewer/kit/land.js', 'viewer/kit/three.js']) fs.copyFileSync(here(f), path.join(out, path.basename(f)));
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(here('viewer/app/index.html'), 'utf8').replaceAll('src="../', 'src="'));
