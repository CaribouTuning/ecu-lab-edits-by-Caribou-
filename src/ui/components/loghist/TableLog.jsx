/**
 * The log laid over one of TUNE's tables: the bar that chooses the view, and the overlay the
 * grid draws. One hook so SPARK, FUEL and AIRFLOW each add two lines.
 */

import React from 'react';

import { knockFromLive, knockFromPull, mixtureFrom } from '../../../sim/index.js';

import { LogOverlayBar } from './LogOverlayBar.jsx';
import { leftOutText, overlayOf, VIEWS } from './logOverlay.js';
import { chooseOverlay, useOverlayChoice } from './overlayChoice.js';
import { useTuneLogs } from './useTuneLogs.js';

/**
 * @param {'ve'|'afr'|'timing'} kind
 * @param {import('../../../sim/layouts.js').TableAxes} axes
 * @param {{ratio: (number|null)[][], samples: import('../../../sim/veLearn.js').VeSample[]}|null} [ve] AIRFLOW's
 *   own correction and the samples it was worked out from
 * @returns {{overlay: import('./logOverlay.js').CellOverlay|null, bar: React.ReactElement, view: import('./logOverlay.js').LogView, minHits: number}}
 */
export function useTableLog(kind, axes, ve = null) {
  const { view: asked, minHits } = useOverlayChoice();
  const view = VIEWS[kind].some((v) => v.id === asked) ? asked : 'off';
  const logs = useTuneLogs(view !== 'off');
  const samples = ve?.samples ?? logs.fuel.samples;
  const ratio = ve?.ratio ?? null;
  const overlay = React.useMemo(() => (view === 'off' ? null : overlayOf({
    view, axes, minHits, ratio, countKnock: kind === 'timing',
    // A fuel sample is placed by the pressure VE was read at; a table on air per cylinder has no place for it.
    fuel: axes.loadUnit === 'kPa' ? mixtureFrom(samples) : [],
    knock: [...knockFromPull(logs.points, axes.loadUnit), ...knockFromLive(logs.rows, axes.loadUnit)],
  })), [view, axes, minHits, ratio, kind, samples, logs.points, logs.rows]);
  const used = [
    leftOutText(logs.fuel.samples.length, logs.fuel.left),
    'Knock is read from every running sample.',
    logs.changed.length ? `The last pull was run before you changed ${logs.changed.join(', ')}, so it is not in these figures.` : '',
    logs.rows.length ? 'The engine stand\'s last minute is included; its knock is from the tune it was run on, so run it again after a change.' : '',
    axes.loadUnit !== 'kPa' ? 'This table runs on air per cylinder, which the engine stand does not log: only the pull\'s knock can be placed on it.' : '',
  ].filter(Boolean).join(' ');
  const bar = <LogOverlayBar views={VIEWS[kind]} view={view} onView={(v) => chooseOverlay({ view: v })} minHits={minHits} onMinHits={(n) => chooseOverlay({ minHits: n })} overlay={overlay} used={used} />;
  return { overlay, bar, view, minHits };
}
