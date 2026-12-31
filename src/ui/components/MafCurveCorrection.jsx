/**
 * TUNE > SENSORS: the air meter's curve corrected by volts from what was logged, beside Correct
 * VE from logs on AIRFLOW, which does the same for the VE table by speed and pressure.
 *
 * It reads the last pull while that still describes the tune on screen, and the engine stand's
 * log. Nothing changes until the player presses the button.
 */

import React from 'react';

import { ecuHardwareOf, ecuMeterCurve, foreignCurve, getCal, mafCurveCorrections, signalText } from '../../sim/index.js';
import { Button } from '../primitives/Button.jsx';
import { ACTIONS } from '../state/reducer.js';
import { useBuild, useSession, useTune } from '../state/StoreProvider.jsx';

import styles from './VeLogCorrection.module.css';

/** Within this of what was logged, a curve is as close as a wideband can tell, percent. */
const GOOD_PCT = 1;

/**
 * @param {object} props
 * @param {any[]|null} props.pullPoints the last pull's points, while it describes the tune on screen
 * @returns {React.ReactElement|null}
 */
export function MafCurveCorrection({ pullPoints }) {
  const [build] = useBuild();
  const [tune, dispatch] = useTune();
  const [session, sessionDispatch] = useSession();
  const maf = React.useMemo(() => ecuHardwareOf(build).airMeter ?? null, [build]);
  const airModel = getCal(tune.ecu, 'config.airModel');
  const rows = session.live?.ecu?.log;
  const curve = maf ? ecuMeterCurve(tune.ecu, maf) : null;
  const corr = React.useMemo(
    () => (curve ? mafCurveCorrections(pullPoints ?? [], rows ?? [], curve, airModel, build.mafScalar) : null),
    [pullPoints, rows, curve, airModel, build.mafScalar],
  );
  if (!maf || !curve || airModel === 'sd' || airModel === 'alphan') return null;

  const at = (/** @type {number} */ s) => signalText(s, maf.fitted.unit);
  const settled = !!corr && corr.samples > 0 && corr.worstPct < GOOD_PCT;
  const apply = () => {
    if (!corr?.points) return;
    dispatch({ type: ACTIONS.SET_ECU, path: 'airflow.mafCurve', value: corr.curve });
    // The long-term trim had been covering the error just moved into the curve.
    const aux = /** @type {any} */ (session.liveAux ?? {});
    sessionDispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'liveAux', value: { ...aux, trimResets: (aux.trimResets ?? 0) + 1 } });
  };

  return (
    <section className={styles.panel} aria-label="Correct the curve from logs">
      <div className={styles.head}>Correct the curve from logs</div>
      {foreignCurve(tune.ecu, maf) ? (
        <p className={styles.hint}>The ECU still holds another meter&apos;s curve. Load this meter&apos;s curve below first: a log corrects a curve that is nearly right, not the wrong one.</p>
      ) : !corr || corr.samples === 0 ? (
        <p className={styles.hint}>
          {corr?.saturated ? 'The meter was at its ceiling in this log, and there is nothing to learn there: the same signal stood for many airflows.'
            : corr?.twice ? 'The cam was pushing air back through the meter in this log, so its signal does not stand for one airflow there. Log it higher in the revs.'
              : 'No usable data yet. Run a dyno pull, or run it warm on the engine stand at a steady throttle.'}
        </p>
      ) : (
        <>
          <p className={styles.summary}>
            {corr.samples} samples between {at(corr.lo)} and {at(corr.hi)}. {settled
              ? 'The curve is within 1% of all of them.'
              : <>The curve is off by up to <b>{corr.worstPct.toFixed(1)}%</b>.</>}
          </p>
          <div className={styles.actions}>
            <Button size="sm" onClick={apply} disabled={settled || !corr.points}>Correct the curve from logs</Button>
          </div>
          <p className={styles.hint}>
            Each point moves by what the log shows at its own signal; points no log reached stay as they are, so log light throttle too.
            {corr.saturated > 0 && ` ${corr.saturated} samples with the meter at its ceiling are left out.`}
            {corr.twice > 0 && ` ${corr.twice} samples where the cam pushed air back through the meter are left out.`}
            {airModel === 'blend' && ' Only the meter’s own share of the miss is used here. The rest is the VE table’s, on TUNE › AIRFLOW.'}
          </p>
        </>
      )}
    </section>
  );
}
