/** One factory engine worked out in full: what the bench, the first pull and the advice need. */

import { applyPreset, breathingSnapshot, presetById } from '../../sim/index.js';
import { makeInitialState } from '../state/initialState.js';
import { ACTIONS, reducer } from '../state/reducer.js';
import { solveAdvice } from './solveAdvice.js';

/**
 * @param {string} id a factory preset
 * @returns {{id: string, patch: any, snap: ReturnType<typeof breathingSnapshot>}} its factory
 *   calibration as the bench takes it, and every breathing node solved for it on the way
 */
export function solveEngine(id) {
  const before = new Set(breathingSnapshot().grids.map(([k]) => k));
  const patch = applyPreset(presetById(id));
  solveAdvice(reducer(makeInitialState({ blank: true }), { type: ACTIONS.APPLY_PRESET, preset: patch }));
  const snap = breathingSnapshot();
  return { id, patch, snap: { grids: snap.grids.filter(([k]) => !before.has(k)), runners: snap.runners } };
}
