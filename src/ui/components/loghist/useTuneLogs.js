/**
 * The logs that describe the tune on screen: the last pull while nothing it measured has
 * changed since, and the engine stand's last minute.
 */

import React from 'react';

import { readLive, readPull, layoutById } from '../../../sim/index.js';
import { ACTIONS } from '../../state/reducer.js';
import { diffMeasuredInputs, measuredInputs, pullSignature } from '../../state/pullSignature.js';
import { useBuild, useSession, useTune } from '../../state/StoreProvider.jsx';

/** @type {any[]} */
const NONE = [];

/**
 * @param {boolean} [active] false while no view of the log is on: nothing is worked out then,
 *   since the engine stand's log grows 20 times a second whichever page is open
 * @returns {{points: any[], rows: any[], fuel: {samples: import('../../../sim/veLearn.js').VeSample[], left: Record<string, number>[]}, changed: string[]}}
 *   `points` is empty when the pull is stale, and `changed` then names what changed since
 */
export function useTuneLogs(active = true) {
  const [session] = useSession();
  const [tune] = useTune();
  const [build] = useBuild();
  const { result, runs, pullScores, loadKpa, env, faults, running } = session;
  const { ve, timing, afr, layout, ecu } = tune;
  // The pull is stale by the shell's own test (EcuLab `pullFresh`), so TUNE's overlay and Correct
  // VE from logs drop it together; the run's inputs then say what changed.
  const signature = /** @type {any} */ (pullScores)?.signature;
  const inputs = runs?.[0]?.inputs;
  const changed = React.useMemo(() => {
    if (!active || !result || !signature || signature === pullSignature(build, tune, loadKpa, { env, faults })) return NONE;
    const names = inputs ? diffMeasuredInputs(/** @type {any} */ (inputs), measuredInputs(build, tune, loadKpa, { env, faults })) : [];
    return names.length ? names : ['the setup'];
  },
    // Not `tune` whole: selecting a cell changes it, and compares every table again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, result, signature, inputs, build, ve, timing, afr, layout, ecu, loadKpa, env, faults]);
  const points = active && result && !running && !changed.length ? result.points : NONE;
  const rows = (active && /** @type {any} */ (session.live)?.ecu?.log) || NONE;
  const fuel = React.useMemo(() => {
    const pull = readPull(points);
    const live = readLive(rows, ve, layoutById(layout).ve);
    return { samples: [...pull.samples, ...live.samples], left: [pull.left, live.left] };
  }, [points, rows, ve, layout]);
  return { points, rows, fuel, changed };
}

/**
 * Writes a corrected VE table as one undo step, and resets the fuel trims, which had been
 * covering the error that is now in the table.
 */
export function useWriteVe() {
  const [, tuneDispatch] = useTune();
  const [session, dispatch] = useSession();
  const { liveAux } = session;
  return (/** @type {number[][]} */ value, /** @type {string} */ label) => {
    tuneDispatch({ type: ACTIONS.SET_TABLE, table: 've', value, label });
    dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'liveAux', value: { ...liveAux, trimResets: (liveAux.trimResets ?? 0) + 1 } });
  };
}
