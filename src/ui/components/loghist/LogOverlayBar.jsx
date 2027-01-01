/** Which log view is on the table, the least data a cell needs, and what was left out. */

import React from 'react';

import { Info } from '../../primitives/Info.jsx';
import { Seg } from '../../primitives/Seg.jsx';

import { HIT_STEPS } from './logOverlay.js';
import styles from './LogHist.module.css';

/**
 * @param {object} props
 * @param {{id: string, label: string}[]} props.views
 * @param {import('./logOverlay.js').LogView} props.view
 * @param {(view: any) => void} props.onView
 * @param {number} props.minHits
 * @param {(n: number) => void} props.onMinHits
 * @param {import('./logOverlay.js').CellOverlay|null} props.overlay
 * @param {string} props.used what was used and left out, in a line
 * @returns {React.ReactElement}
 */
export function LogOverlayBar({ views, view, onView, minHits, onMinHits, overlay, used }) {
  return (
    <div className={styles.bar}>
      <div className={styles.row}>
        <span className={styles.label}>From the log</span>
        <Seg label="Log shown on the table" value={view} onChange={onView} options={views} />
        {overlay && (
          <label className={styles.least}>
            Least hits
            <select value={minHits} aria-label="Least hits a cell needs" onChange={(e) => onMinHits(Number(e.target.value))}>
              {HIT_STEPS.map((n) => <option key={n} value={n}>{n || 'any'}</option>)}
            </select>
          </label>
        )}
      </div>
      {overlay && <div className={styles.note}><Info label="What is in these figures" text={used}><span>{overlay.note}</span></Info></div>}
    </div>
  );
}
