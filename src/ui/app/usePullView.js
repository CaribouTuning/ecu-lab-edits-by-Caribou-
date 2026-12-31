/** What the dyno's screens show of the last pull: the curves as drawn so far, and its scores. */

import { useMemo } from 'react';

import { isLocatable } from '../../sim/index.js';
import { eventBands } from '../components/eventBands.js';
import { problemsOf } from '../components/fixOrder.js';
import { ghostRun } from '../state/runLog.js';
import { useUnits } from '../units.js';

/**
 * The screens are handed a model rather than deriving one.
 * @param {import('../state/initialState.js').SessionState} session
 * @param {string} buildSignature the setup on screen now, signed (state/pullSignature.js)
 */
export function usePullView(session, buildSignature) {
  const U = useUnits();
  const { result: banked, runs, pinnedRunId, running, revealCount, dynoRpm, pullScores } = session;
  const result = /** @type {any} */ (banked);
  const ghost = ghostRun(runs, pinnedRunId);

  const chartData = useMemo(() => {
    if (!result) return [];
    // Keyed by RPM, not by array position. Today the two are the same thing —
    // SWEEP_START_RPM and SWEEP_STEP_RPM are constants, so points[i].rpm is always
    // 1500 + 100i — but a PINNED run may be any length, and the join should state
    // what it means rather than lean on an invariant two modules away.
    const ghostByRpm = new Map((ghost?.points ?? []).map((p) => [p.rpm, p]));
    return result.points.slice(0, running ? revealCount : result.points.length).map((p) => {
      const g = ghostByRpm.get(p.rpm);
      return {
        // Power and torque in the units on screen (units.js); everything else as simulated.
        rpm: p.rpm, hp: U.power(p.hp), torque: U.torque(p.torque), afr: p.afr, afrCommanded: p.afrCommanded,
        timing: p.timing, commandedTiming: p.commandedTiming, duty: p.duty, trimPct: p.trimPct,
        prevHp: g ? U.power(g.hp) : undefined, prevTorque: g ? U.torque(g.torque) : undefined,
      };
    });
  }, [result, ghost, running, revealCount, U]);

  const bands = useMemo(() => (result ? eventBands(result.events) : []), [result]);
  const wholePullCount = useMemo(
    () => (result ? problemsOf(result.events).filter((e) => !isLocatable(e)).length : 0),
    [result],
  );

  // During a pull the tach follows the pull's own clock, which includes the idle and the
  // overrun either side of the sweep; otherwise it reads the last point drawn.
  const currentRpm = running
    ? dynoRpm
    : (result ? (result.points[Math.min(revealCount, result.points.length - 1)]?.rpm ?? 1500) : 1500);
  // A SCORE IS A MEASUREMENT, SO IT IS TAKEN ONCE AND KEPT.
  //
  // Recomputing the Engineer and Pull scores from whatever hardware is selected now,
  // graded against the last pull's dyno output, would silently re-grade a finished run
  // as though it had been made on the new build: a number the engine never produced.
  // The Pull Score could then climb past `bestScore` with nobody running anything, and
  // the badge light up NEW BEST for a figure that was never banked. The app's whole
  // method is change one thing, measure, revert; a score that moves without a
  // measurement contradicts the thing it teaches.
  //
  // So `doRun` banks what it computed (BANK_PULL) and this only reads it back. The one
  // thing decided here is when to show it: `result` is replaced at sweep start,
  // so publishing the banked scores during `running` would give away the next pull's
  // final grade before its reveal has drawn a single point.
  const scores = running ? null : pullScores;

  // True when the setup has moved since the pull those scores came from. The evidence
  // stays on screen and is labelled, rather than being deleted: erasing the previous
  // pull would hide the exact before/after comparison the player is in the middle of
  // making. See ScoreScreen for how it says so.
  const scoresStale = !!scores && scores.signature !== buildSignature;

  /** The last pull is of the setup on screen now. */
  const pullFresh = !!result && !!pullScores && pullScores.signature === buildSignature;

  return { ghost, chartData, bands, wholePullCount, currentRpm, scores, scoresStale, pullFresh };
}
