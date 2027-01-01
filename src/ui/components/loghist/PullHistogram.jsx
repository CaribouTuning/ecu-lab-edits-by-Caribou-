/**
 * DYNO > DATA's histogram: the last pull and the engine stand's log on the VE table's own
 * cells, with the correction for the cells selected. The same samples, figures and write as
 * TUNE > AIRFLOW's Correct VE from logs, so the two pages cannot disagree.
 */

import React from 'react';

import { knockFromLive, knockFromPull, layoutById, mixtureFrom, veCorrections } from '../../../sim/index.js';
import { useTune } from '../../state/StoreProvider.jsx';
import { TuningGrid } from '../TuningGrid.jsx';

import { LogOverlayBar } from './LogOverlayBar.jsx';
import styles from './LogHist.module.css';
import { leftOutText, overlayOf, VIEWS } from './logOverlay.js';
import { SelectedCorrection } from './SelectedCorrection.jsx';
import { useTuneLogs, useWriteVe } from './useTuneLogs.js';

/** @returns {React.ReactElement} */
export function PullHistogram() {
  const [tune] = useTune();
  const { points, rows, fuel, changed } = useTuneLogs();
  const write = useWriteVe();
  const axes = layoutById(tune.layout).ve;
  const [view, setView] = React.useState(/** @type {import('./logOverlay.js').LogView} */ ('error'));
  const [minHits, setMinHits] = React.useState(0);
  const [selection, setSelection] = React.useState(/** @type {import('../selection.js').Selection|null} */ (null));
  const [rangeMode, setRangeMode] = React.useState(false);
  const corr = React.useMemo(() => veCorrections(fuel.samples, axes, minHits), [fuel.samples, axes, minHits]);
  const overlay = React.useMemo(() => overlayOf({
    view, axes, minHits, ratio: corr.ratio, fuel: mixtureFrom(fuel.samples), knock: [...knockFromPull(points), ...knockFromLive(rows)],
  }), [view, axes, minHits, corr, fuel.samples, points, rows]);
  const maf = tune.ecu?.config?.airModel === 'maf';
  return (
    <section aria-label="Log histogram" className={styles.hist}>
      {changed.length > 0 && <p className={styles.stale}>You have changed {changed.join(', ')} since this pull. A log only describes the tune it was run on, so it is left out here: run another pull.</p>}
      <LogOverlayBar views={VIEWS.ve.filter((v) => v.id !== 'off')} view={view} onView={setView} minHits={minHits} onMinHits={setMinHits} overlay={overlay} used={leftOutText(fuel.samples.length, fuel.left)} />
      <div className={styles.row}>
        <button type="button" className={styles.chip} aria-pressed={rangeMode} onClick={() => { setRangeMode(!rangeMode); setSelection(null); }}>Select a range</button>
        {selection && <button type="button" className={styles.chip} onClick={() => setSelection(null)}>Clear the selection</button>}
      </div>
      <TuningGrid data={tune.ve} min={10} max={130} decimals={0} selection={selection} setSelection={setSelection} rangeMode={rangeMode} axes={axes} overlay={overlay} />
      {maf ? <p className={styles.note}>The ECU is running on the MAF, so the VE table is not in the fuel path and there is nothing to correct here. This error belongs to the MAF calibration, on TUNE, SENSORS.</p>
        : corr.cells > 0 && <SelectedCorrection ve={tune.ve} ratio={corr.ratio} samples={fuel.samples} axes={axes} selection={selection} onWrite={write} />}
    </section>
  );
}
