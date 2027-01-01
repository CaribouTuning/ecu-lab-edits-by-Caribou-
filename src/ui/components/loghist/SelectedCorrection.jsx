/**
 * Part of a logged correction on the cells the player picked: how much of the error, what each
 * cell would become, and what the same log would have read then. Nothing is written until
 * Apply, and that is one undo step.
 */

import React from 'react';

import { applyVeCorrections, correctionsWithin, predictedError } from '../../../sim/index.js';
import { Button } from '../../primitives/Button.jsx';
import { Seg } from '../../primitives/Seg.jsx';
import { countLabel, rectOf } from '../selection.js';
import { loadAxisText, ThrottleLoadContext } from '../TuningGrid.jsx';

import styles from './LogHist.module.css';

const SHARES = [25, 50, 75, 100];
/** Rows of the preview shown before the rest are counted instead. */
const SHOWN = 8;

/**
 * @param {object} props
 * @param {number[][]} props.ve
 * @param {(number|null)[][]} props.ratio
 * @param {import('../../../sim/veLearn.js').VeSample[]} props.samples
 * @param {import('../../../sim/layouts.js').TableAxes} props.axes
 * @param {import('../selection.js').Selection|null} props.selection none = every logged cell
 * @param {(value: number[][], label: string) => void} props.onWrite
 * @returns {React.ReactElement}
 */
export function SelectedCorrection({ ve, ratio, samples, axes, selection, onWrite }) {
  const [share, setShare] = React.useState(50);
  const lx = loadAxisText(axes.loadUnit, React.useContext(ThrottleLoadContext));
  const rect = selection ? rectOf(selection, { rows: axes.load.length, cols: axes.rpm.length }) : null;
  const picked = rect ? correctionsWithin(ratio, rect) : ratio;
  const next = applyVeCorrections(ve, picked, share / 100);
  const changes = picked.flatMap((row, ri) => row.flatMap((r, ci) => (r == null ? [] : [{ ri, ci, pct: (r - 1) * 100, from: ve[ri][ci], to: next[ri][ci] }])))
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  const moved = changes.filter((c) => Math.abs(c.to - c.from) >= 0.05);
  const expect = moved.length ? predictedError(samples, ve, next, axes) : null;
  const sign = (/** @type {number} */ v) => `${v > 0 ? '+' : ''}${(Number(v.toFixed(1)) || 0).toFixed(1)}`;
  return (
    <div className={styles.selected} role="group" aria-label="Correct the selected cells">
      <div className={styles.selectedHead}>{rect ? 'The selected cells' : 'Every logged cell'}</div>
      {!rect && <p className={styles.note}>Select cells on the table to correct only those.</p>}
      {changes.length === 0 ? <p className={styles.note}>No logged data in the cells you selected, so there is nothing to correct them by.</p> : (
        <>
          <div className={styles.row}>
            <span className={styles.label}>Share of the error</span>
            <Seg label="Share of the error to apply" value={share} onChange={(v) => setShare(Number(v))} options={SHARES.map((s) => ({ id: s, label: `${s}%` }))} />
          </div>
          <div className={styles.previewBox}>
            <table className={styles.preview} aria-label="What the correction would write">
              <thead><tr><th scope="col">Cell</th><th scope="col">Off by</th><th scope="col">Now</th><th scope="col">After</th></tr></thead>
              <tbody>
                {changes.slice(0, SHOWN).map((c) => (
                  <tr key={`${c.ri}:${c.ci}`}>
                    <th scope="row">{axes.rpm[c.ci]} rpm, {lx.text(axes.load[c.ri])} {lx.unit}</th>
                    <td>{sign(c.pct)}%</td><td>{c.from.toFixed(1)}</td><td>{c.to.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {changes.length > SHOWN && <p className={styles.note}>And {changes.length - SHOWN} more, each off by less.</p>}
          {expect && <p className={styles.note}>Average error over this log: {expect.before.toFixed(1)}% now, {expect.after.toFixed(1)}% worked out for the new cells. A new log is the proof.</p>}
          <Button size="sm" disabled={!moved.length} onClick={() => onWrite(next, countLabel(`VE from logs ${share}%`, moved.length))}>
            {moved.length ? `Apply ${share}% to ${moved.length} ${moved.length === 1 ? 'cell' : 'cells'}` : 'Nothing left to apply'}
          </Button>
        </>
      )}
    </div>
  );
}
