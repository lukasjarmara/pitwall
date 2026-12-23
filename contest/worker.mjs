import { parentPort } from 'worker_threads'; import { runRace } from './race.mjs';
parentPort.on('message', job => { try { parentPort.postMessage({ job: job.id, rows: runRace(job) }); } catch (e) { parentPort.postMessage({ job: job.id, fail: String(e?.stack ?? e) }); } });
