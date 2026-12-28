/**
 * Solves every factory engine once, at build time, and writes the answers beside the built game:
 * its factory calibration, and the gas exchange that it, the first pull and the advice read.
 * A player's first pick then loads in a moment, not the seconds the gas exchange takes on a phone.
 *
 *   node scripts/solve-engines.js [outDir=dist]
 *
 * Run by `npm run build` on the code it has just built, so the answers are always this build's
 * own; nothing here is committed. Without the files (`npm run dev`) the game solves each engine
 * itself, exactly as it does for a built or modified one (src/ui/sim/solved.js).
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { ENGINE_PRESETS } from '../src/sim/index.js';
import { solveEngine } from '../src/ui/sim/solveEngine.js';

const HERE = dirname(fileURLToPath(import.meta.url));

if (isMainThread) {
  const out = join(process.argv[2] ?? 'dist', 'solved');
  mkdirSync(out, { recursive: true });
  const stamp = readFileSync(join(HERE, '../tests/fixtures/fingerprint.sha256'), 'utf8').trim();
  const ids = ENGINE_PRESETS.map((p) => p.id);
  const started = Date.now();
  let next = 0; let bytes = 0;
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), ids.length) }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { out, stamp } });
    const give = () => { if (next < ids.length) w.postMessage(ids[next++]); else { w.terminate(); resolve(undefined); } };
    w.on('message', (n) => { bytes += n; give(); });
    w.on('error', reject);
    give();
  })));
  writeFileSync(join(out, 'index.json'), JSON.stringify({ stamp, ids }));
  console.log(`solved ${ids.length} engines in ${((Date.now() - started) / 1000).toFixed(0)} s, ${(bytes / 1e6).toFixed(1)} MB in ${out}`);
} else {
  parentPort?.on('message', (id) => {
    const text = JSON.stringify({ stamp: workerData.stamp, ...solveEngine(id) });
    writeFileSync(join(workerData.out, `${id}.json`), text);
    parentPort?.postMessage(text.length);
  });
}
