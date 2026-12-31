/**
 * The data sheet of the injectors fitted, beside what the ECU has been told: what a tuner gets
 * from the seller with a set, and types in after changing them. ENTER writes all of it; the
 * settings under it take the same numbers by hand.
 *
 * @module
 */

import React from 'react';

import { SHEET_DP_KPA, adderAt, deadTimeOf, injectorDataMatches, injectorDeadTimeMs, injectorSheet, injectorShortPulse, tellInjector } from '../../../sim/index.js';
import { Button } from '../../primitives/Button.jsx';
import { Panel } from '../../primitives/Panel.jsx';
import { ACTIONS } from '../../state/reducer.js';
import { useBuild, useTune } from '../../state/StoreProvider.jsx';

import styles from './InjectorSheet.module.css';

const VOLTS = [10, 12, 13, 14, 15];
const OPENINGS = [0.375, 0.5, 0.75, 1, 1.5];

/**
 * Tells the ECU everything about an injector in one press: its flow rating, dead time and short
 * pulse adder.
 * @param {(a: any) => void} dispatch @param {any} ecu the calibration now @param {number} cc
 */
export function enterInjectorSheet(dispatch, ecu, cc) {
  dispatch({ type: ACTIONS.SET_BUILD_FIELD, field: 'ecuInjectorCc', value: cc });
  dispatch({ type: ACTIONS.SET_ECU, value: tellInjector(ecu, cc), label: `Enter ${cc} cc injector data` });
}

/** @param {{cc: number}} props the injectors fitted @returns {React.ReactElement} */
export function InjectorSheet({ cc }) {
  const [build] = useBuild();
  const [tune, dispatch] = useTune();
  const inj = tune.ecu.injector;
  const dp = build.fuelSystem?.basePressureKpa ?? SHEET_DP_KPA;
  const sheet = injectorSheet(cc);
  const ok = injectorDataMatches(inj, cc, dp);
  const right = ok.dead && ok.short && build.ecuInjectorCc === cc;
  const ms = (/** @type {number} */ v, /** @type {number} */ d) => `${v > 0 && d === 3 ? '+' : ''}${v.toFixed(d)}`;
  /** @param {string} head @param {string} unit @param {number[]} at @param {(x: number) => number} own @param {(x: number) => number} told @param {number} dec @param {number} tol */
  const table = (head, unit, at, own, told, dec, tol) => (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <caption>{head}</caption>
        <thead><tr><th scope="col">ms</th>{at.map((x) => <th scope="col" key={x}>{x} {unit}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Data sheet</th>{at.map((x) => <td key={x}>{ms(own(x), dec)}</td>)}</tr>
          <tr><th scope="row">ECU has</th>{at.map((x) => <td key={x} data-off={Math.abs(own(x) - told(x)) > tol || undefined}>{ms(told(x), dec)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
  return (
    <Panel tight title={`Data sheet: ${cc} cc injectors`} className={styles.sheet}>
      <p className={styles.line}>Flow {cc} cc/min at {SHEET_DP_KPA} kPa (3 bar). Repeats down to {sheet.minRepeatMs.toFixed(2)} ms open; below that each squirt varies.</p>
      {table(`Dead time, ${dp} kPa across the injector`, 'V', VOLTS, (v) => injectorDeadTimeMs(v, dp, cc), (v) => deadTimeOf(inj.deadTime, v, dp), 2, 0.03)}
      {table('Short pulse adder, by open time', 'ms', OPENINGS, (t) => adderAt(injectorShortPulse(cc), t), (t) => adderAt(inj.shortPulse, t), 3, 0.015)}
      {right
        ? <p className={styles.ok}>The ECU holds this injector&apos;s data.</p>
        : (
          <>
            <p className={styles.line}>The marked numbers do not match. Type them into the tables below, or enter the whole sheet at once.</p>
            <Button onClick={() => enterInjectorSheet(dispatch, tune.ecu, cc)}>Enter this data sheet</Button>
          </>
        )}
    </Panel>
  );
}
