/** The simulator off the drawing thread. */

import {
  applyPreset, breathingSnapshot, presetById, seedBreathing,
} from '../../sim/index.js';
import { safeBaseMap } from '../state/safeBaseMap.js';
import * as SCENARIOS from '../tutorial/scenarios.js';
import { solveAdvice } from './solveAdvice.js';

/** The grids this task added to: only those go back. */
function changedSince(before) {
  const snap = breathingSnapshot();
  return { grids: snap.grids.filter(([k, nodes]) => (before.get(k) ?? 0) < nodes.length), runners: snap.runners };
}

/** @param {{task: string, payload: any}} msg */
function run({ task, payload }) {
  // Breathing another thread solved, or this device solved in an earlier session: the numbers
  // this thread would compute, taken in so it does not compute them again.
  if (task === 'seed') { seedBreathing(payload.snap, { verify: !!payload.verify }); return null; }
  // The preset itself goes back too: the page puts it on the bench as it is, rather than
  // working its calibration out a second time on the drawing thread.
  if (task === 'preset') return applyPreset(presetById(payload.id), payload.layout ?? null);
  // The pull and the advice go back too: the page shows them as they are.
  if (task === 'advice') return solveAdvice(payload.state, payload.health);
  if (task === 'safemap') {
    safeBaseMap(payload.state);
  } else if (task === 'demo') {
    // `veHalfPasses` takes its pass count: the four the guide shows.
    for (const name of payload.names) { const f = /** @type {any} */ (SCENARIOS)[name]; if (typeof f === 'function') f(name === 'veHalfPasses' ? 4 : undefined); }
  }
}

/** The worker's own global: `self` in a worker, written so the linter's browser globals accept it. */
const scope = /** @type {any} */ (globalThis);

scope.onmessage = (e) => {
  const { id } = e.data;
  try {
    const before = new Map(breathingSnapshot().grids.map(([k, n]) => [k, n.length]));
    const result = run(e.data);
    scope.postMessage({ id, ok: true, snap: changedSince(before), result: result ?? null });
  } catch (err) {
    scope.postMessage({ id, ok: false, error: String(/** @type {any} */ (err)?.message ?? err) });
  }
};
