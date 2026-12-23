// Compiles sim/core (needs Rust with the wasm32-unknown-unknown target) and packs it into sim/core.js, so that the simulator runs in Node and in a page without loading anything else.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process';
const dir = new URL('../sim/core/', import.meta.url).pathname, target = path.join(os.tmpdir(), 'pitwall-core');
execFileSync('cargo', ['build', '--release', '--quiet', '--target', 'wasm32-unknown-unknown', '--target-dir', target], { cwd: dir, stdio: 'inherit', env: { ...process.env, PATH: `${process.env.PATH}:${os.homedir()}/.cargo/bin` } });
const wasm = fs.readFileSync(path.join(target, 'wasm32-unknown-unknown/release/pitwall_core.wasm'));
fs.writeFileSync(new URL('../sim/core.js', import.meta.url), `// Made by tools/core.mjs from sim/core. Do not edit.\nexport const CORE = '${wasm.toString('base64')}';\n`);
console.log('sim/core.js', Math.round(wasm.length / 1024) + ' KB');
