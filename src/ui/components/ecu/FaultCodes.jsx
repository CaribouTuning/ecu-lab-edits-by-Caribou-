/**
 * The scan tool: the codes the LIVE engine's ECU has stored, what each means and where to look.
 *
 * Pending and confirmed are kept apart because they are different evidence: one bad moment, or a
 * fault that came back. Clearing erases the freeze frames too, so the panel says to read first.
 */

import React from 'react';

import { FAULT_CODES, milOn } from '../../../sim/index.js';

import styles from './FaultCodes.module.css';

/**
 * @param {object} props
 * @param {import('../../../sim/ecu/faultCodes.js').DtcState} [props.dtc]
 * @param {() => void} props.onClear
 * @returns {React.ReactElement|null} nothing while no code is stored
 */
export function FaultCodes({ dtc, onClear }) {
  const codes = Object.entries(dtc?.codes ?? {}).sort(([a, x], [b, y]) => Number(y.confirmed) - Number(x.confirmed) || a.localeCompare(b));
  if (!codes.length) return null;
  const lamp = milOn(dtc);
  return (
    <section className={styles.panel} aria-label="Fault codes">
      <div className={styles.head}>
        <b className={lamp ? styles.on : undefined}>{lamp ? 'Check engine lamp on' : 'Pending fault codes'}</b>
        <button type="button" className={styles.clear} onClick={onClear}>Clear codes</button>
      </div>
      {codes.map(([id, c]) => {
        const f = FAULT_CODES[id];
        const z = c.freeze;
        return (
          <details key={id} className={styles.code}>
            <summary><b className={styles.id}>{id}</b> {f.name}{c.confirmed ? '' : ' (pending)'}</summary>
            <p>{f.means}</p>
            <p><b>Check:</b> {f.check}</p>
            <p className={styles.freeze}>When it set: {z.rpm} rpm, {z.sMap} kPa read, throttle {z.throttle}%, coolant read {z.ect} °C, short-term trim {z.stft}%, long-term {z.ltft}%, λ {z.lambda}</p>
            {!c.confirmed && <p className={styles.freeze}>Seen on one drive. If it comes back after the next start, the lamp comes on.</p>}
          </details>
        );
      })}
      <p className={styles.freeze}>Read the codes before clearing them: clearing also erases what the engine was doing when they set. A code that is not fixed comes back.</p>
    </section>
  );
}
