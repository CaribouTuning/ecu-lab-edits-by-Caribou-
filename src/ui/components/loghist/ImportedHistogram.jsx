/**
 * An imported log on the VE table's axes: where it spent its time, its fuel error and its
 * knock. To read only: the log is from another engine than the one on the bench, so nothing
 * here offers to correct a table from it.
 */

import React from 'react';

import { importedSamples } from '../../../sim/index.js';
import { TuningGrid } from '../TuningGrid.jsx';

import { LogOverlayBar } from './LogOverlayBar.jsx';
import styles from './LogHist.module.css';
import { overlayOf, VIEWS } from './logOverlay.js';

/**
 * @param {{log: import('../../../sim/datalog.js').Datalog, axes: import('../../../sim/layouts.js').TableAxes}} props
 * @returns {React.ReactElement}
 */
export function ImportedHistogram({ log, axes }) {
  const [view, setView] = React.useState(/** @type {import('./logOverlay.js').LogView} */ ('hits'));
  const [minHits, setMinHits] = React.useState(0);
  const [selection, setSelection] = React.useState(/** @type {any} */ (null));
  const { fuel, knock, ran, missing } = React.useMemo(() => importedSamples(log), [log]);
  const overlay = React.useMemo(() => overlayOf({ view, axes, minHits, fuel, knock: view === 'hits' ? ran : knock, countKnock: true }), [view, axes, minHits, fuel, knock, ran]);
  if (!ran.length) return <p className={styles.note}>No histogram: this log has no {missing.join(' or ') || 'usable rows'}.</p>;
  const views = VIEWS.ve.filter((v) => v.id !== 'off' && (v.id === 'error' ? fuel.length : v.id === 'hits' || knock.length));
  const blank = axes.load.map(() => axes.rpm.map(() => 0));
  return (
    <section aria-label="Imported log histogram" className={styles.hist}>
      <LogOverlayBar views={views} view={view} onView={setView} minHits={minHits} onMinHits={setMinHits} overlay={overlay}
        used="Fuel error is from the steady, warm rows only. A file does not say which rows were on enrichment or a protection, so this is coarser than the program's own logs." />
      <TuningGrid data={blank} min={0} max={1} decimals={0} selection={selection} setSelection={setSelection} axes={axes} overlay={overlay} overlayOnly />
      <p className={styles.note}>On this tune's rpm and manifold pressure steps. Nothing is corrected from it: it is another engine's log.</p>
    </section>
  );
}
