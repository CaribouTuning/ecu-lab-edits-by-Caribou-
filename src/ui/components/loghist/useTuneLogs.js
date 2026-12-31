/**
 * The logs that describe the tune on screen: the last pull while nothing it measured has
 * changed since, and the engine stand's last minute.
 */

import React from 'react';

import { readLive, readPull, layoutById } from '../../../sim/index.js';
import { ACTIONS } from '../../state/reducer.js';
import { diffMeasuredInputs, measuredInputs } from '../../state/pullSignature.js';
import { useBuild, useSession, useTune } from '../../state/StoreProvider.jsx';

/** @type {any[]} */
const NONE = [];

/**
 * @returns {{points: any[], rows: any[], fuel: {samples: import('../../../sim/veLearn.js').VeSample[], left: Record<string, number>[]}, changed: string[]}}
 *   `points` is empty when the pull is stale, and `changed` then names what changed since
 */
export function useTuneLogs() {
  const [session] = useSession();
  const [tune] = useTune();
  const [build] = useBuild();
  const { result, runs, loadKpa, env, faults, running } = session;
  const { ve, timing, afr, layout, ecu } = tune;
  // The last pull's inputs against the ones on screen, as the shell's own test for a stale
  // score does it. With no run banked there is nothing to hold it against.
  const inputs = runs?.[0]?.inputs;
  const changed = React.useMemo(() => (result && inputs ? diffMeasuredInputs(/** @type {any} */ (inputs), measuredInputs(build, tune, loadKpa, { env, faults })) : NONE),
    // Not `tune` whole: selecting a cell changes it, and compares every table again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, inputs, build, ve, timing, afr, layout, ecu, loadKpa, env, faults]);
  const points = result && !running && !changed.length ? result.points : NONE;
  const rows = /** @type {any} */ (session.live)?.ecu?.log ?? NONE;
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
