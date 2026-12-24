/**
 * Where a GM computer's learned blend stands, and the button that clears it, under the
 * SPARK settings (sim/ecu/knockLearn.js). Shown only while the two-table scheme is running:
 * the learned value is the reason a log can show less spark than the table above it.
 */

import React from 'react';

import { ecuHardwareOf } from '../../../sim/index.js';
import { Button } from '../../primitives/Button.jsx';
import { ACTIONS } from '../../state/reducer.js';
import { useBuild, useSession, useTune } from '../../state/StoreProvider.jsx';

import styles from './KnockLearnNote.module.css';

/** @returns {React.ReactElement|null} */
export function KnockLearnNote() {
  const [build] = useBuild();
  const [tune] = useTune();
  const [session, dispatch] = useSession();
  if (!tune.ecu?.ignition?.knockLearnEnabled || !ecuHardwareOf(build).gmKnockLearn) return null;
  const pct = Math.round((session.knockLearn ?? 0) * 100);
  return (
    <div className={styles.note} role="status">
      <span className={styles.text}>
        Knock learn: <b>{pct}%</b> toward the low-octane table.{' '}
        {pct > 0
          ? 'The ECU is running less spark than you typed. Fix any knock before you reset this, or it will learn it again.'
          : 'The ECU is running the table you typed.'}
      </span>
      <Button variant="ghost" size="sm" disabled={!(session.knockLearn > 0)}
        onClick={() => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'knockLearn', value: 0 })}>
        Reset knock learn
      </Button>
    </div>
  );
}
