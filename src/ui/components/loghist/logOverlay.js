/**
 * What a log measured, laid over a table's own cells: the figure, the tint and the words for
 * each, which TuningGrid draws. Pure: the binning is src/sim/logBins.js and veLearn.js.
 */

import { binSamples } from '../../../sim/index.js';
import { amountTint, deltaHeat } from '../../theme.js';

/** @typedef {'off'|'hits'|'error'|'knock'|'knockMax'} LogView */

/**
 * @typedef {object} CellOverlay
 * @property {(ri: number, ci: number) => string|null} text the figure, or null with no data
 * @property {(ri: number, ci: number) => string|undefined} tint
 * @property {(ri: number, ci: number) => string} name for the cell's accessible name
 * @property {string} note what the figures are, in a line
 * @property {{ends: string[], stops: string[]}} key the tint's scale: its figures and its colours, low to high
 */

/** The views each table offers. SPARK has no fuel error of its own: a miss there is fixed on AIRFLOW. */
export const VIEWS = /** @type {Record<'ve'|'afr'|'timing', {id: LogView, label: string}[]>} */ ({
  ve: [{ id: 'off', label: 'Off' }, { id: 'hits', label: 'Hits' }, { id: 'error', label: 'Fuel error' }, { id: 'knock', label: 'Knock avg' }, { id: 'knockMax', label: 'Knock max' }],
  afr: [{ id: 'off', label: 'Off' }, { id: 'hits', label: 'Hits' }, { id: 'error', label: 'Fuel error' }, { id: 'knock', label: 'Knock avg' }, { id: 'knockMax', label: 'Knock max' }],
  timing: [{ id: 'off', label: 'Off' }, { id: 'hits', label: 'Hits' }, { id: 'knock', label: 'Knock avg' }, { id: 'knockMax', label: 'Knock max' }],
});

/** Least data a cell needs, in samples sitting right on it. 0 is the program's own floor. */
export const HIT_STEPS = [0, 1, 3, 10, 25, 50];

/** Measured, and nothing wrong: a slate a step off the unlogged cell, no hue at all. */
const LOGGED_CLEAN = 'var(--mac-control-hi)';
/** Percent of fuel error at which the tint is full. */
const ERROR_FULL_PCT = 12;
const FIVE = [0, 0.25, 0.5, 0.75, 1];

const signed = (/** @type {number} */ v) => { const r = Number(v.toFixed(1)) || 0; return `${r > 0 ? '+' : ''}${r.toFixed(1)}`; };
const hits = (/** @type {number} */ v) => (v >= 9.95 ? String(Math.round(v)) : v.toFixed(1));
/** Degrees of knock retard at which the tint is full: past this an ECU is in real trouble. */
const KNOCK_FULL_DEG = 6;

/**
 * @param {object} o
 * @param {LogView} o.view
 * @param {import('../../../sim/layouts.js').TableAxes} o.axes
 * @param {number} [o.minHits]
 * @param {import('../../../sim/logBins.js').BinSample[]} [o.fuel] fuel error samples, percent
 * @param {(number|null)[][]|null} [o.ratio] Correct VE from logs' own factors: the VE table
 *   shows these, so its figures are the ones the correction applies
 * @param {import('../../../sim/logBins.js').BinSample[]} [o.knock] knock retard samples, degrees
 * @param {boolean} [o.countKnock] hits count every running sample, not only the steady ones
 * @returns {CellOverlay|null}
 */
export function overlayOf({ view, axes, minHits = 0, fuel = [], ratio = null, knock = [], countKnock = false }) {
  if (view === 'off') return null;
  const knocks = view === 'knock' || view === 'knockMax';
  const cells = binSamples(knocks || (view === 'hits' && countKnock) ? knock : fuel, axes, minHits);
  if (view === 'hits') {
    const top = cells.reduce((m, row) => row.reduce((n, c) => Math.max(n, c?.hits ?? 0), m), 1);
    return {
      text: (ri, ci) => (cells[ri][ci] ? hits(cells[ri][ci].hits) : null),
      // On a log scale: an idle cell with a thousand samples would leave every other one blank.
      tint: (ri, ci) => (cells[ri][ci] ? amountTint(Math.log1p(cells[ri][ci].hits), Math.log1p(top), 'count') : undefined),
      key: { ends: ['few', `${hits(top)} samples`], stops: FIVE.map((t) => amountTint(t, 1, 'count')) },
      name: (ri, ci) => (cells[ri][ci] ? `${hits(cells[ri][ci].hits)} logged samples` : 'not logged'),
      note: `Samples in each cell. One between breakpoints counts in part in each cell around it, as the ECU blends them.${countKnock ? '' : ' Only samples that can say something about fuel are counted.'}`,
    };
  }
  if (view === 'error') {
    const pct = (ri, ci) => (ratio ? (ratio[ri]?.[ci] == null ? null : (/** @type {number} */ (ratio[ri][ci]) - 1) * 100) : cells[ri][ci]?.mean ?? null);
    // A cell past the log's fastest row that the ECU still blends in takes the last logged cell's
    // correction (veLearn.js): it has a figure and no data of its own, so it is told apart.
    const carried = (ri, ci) => !!ratio && !cells[ri][ci];
    return {
      text: (ri, ci) => { const p = pct(ri, ci); return p == null ? null : carried(ri, ci) ? `(${signed(p)})` : signed(p); },
      tint: (ri, ci) => { const p = pct(ri, ci); return p == null ? undefined : Math.abs(p) < 0.05 ? LOGGED_CLEAN : deltaHeat(p, ERROR_FULL_PCT); },
      key: { ends: [`-${ERROR_FULL_PCT}% rich`, '0', `+${ERROR_FULL_PCT}% lean`], stops: [-1, -0.5, -0.1, 0, 0.1, 0.5, 1].map((t) => (t ? deltaHeat(t * ERROR_FULL_PCT, ERROR_FULL_PCT) : LOGGED_CLEAN)) },
      name: (ri, ci) => { const p = pct(ri, ci); return p == null ? 'not logged' : carried(ri, ci) ? `not logged, ${signed(p)}% carried over from the last logged cell` : `logged ${signed(p)}%`; },
      note: ratio
        ? 'How far each VE cell is off, percent. Plus is lean: the engine got more air than the cell says, so the cell goes up. In brackets: past the end of the log, carried over from the last cell it reached.'
        : 'How far the mixture was from this table, percent, with the fuel trims put back. Plus is lean. Fix it on AIRFLOW, SENSORS or INJECTORS: a new target here would only hide it.',
    };
  }
  const deg = (ri, ci) => { const c = cells[ri][ci]; return c ? (view === 'knock' ? c.mean : c.max) : null; };
  return {
    text: (ri, ci) => { const d = deg(ri, ci); return d == null ? null : d.toFixed(1); },
    tint: (ri, ci) => { const d = deg(ri, ci); return d == null ? undefined : d < 0.05 ? LOGGED_CLEAN : amountTint(d, KNOCK_FULL_DEG, 'trouble'); },
    key: { ends: ['0°', `${KNOCK_FULL_DEG}° or more`], stops: [LOGGED_CLEAN, ...FIVE.slice(1).map((t) => amountTint(t, 1, 'trouble'))] },
    name: (ri, ci) => { const d = deg(ri, ci); return d == null ? 'not logged' : `${d.toFixed(1)} degrees of knock retard${view === 'knock' ? ' on average' : ' at most'}`; },
    note: view === 'knock'
      ? 'Knock retard in each cell, degrees, averaged over every running sample, quiet ones too. One hard knock among many quiet passes reads small here: look at the maximum as well.'
      : 'The most knock retard any sample in each cell saw, degrees. It may be false knock: the pull log says which.',
  };
}

/** What each reason a row was left out reads as. */
const WHY = /** @type {Record<string, string>} */ ({
  off: 'engine off, starting or just started', cold: 'cold engine', cut: 'fuel or spark cut', enrich: 'acceleration enrichment', protection: 'protection changing the fuel',
  nitrous: 'nitrous', misfire: 'misfire', limit: 'injectors or a fuel pump at its limit', transient: 'manifold pressure moving', unpaired: 'older than the log',
  closed: 'no wideband or trims to read', range: 'too far off to be the air estimate',
});

/**
 * "62 of 80 samples used. Left out: 12 acceleration enrichment, 6 fuel or spark cut."
 * @param {number} used @param {Record<string, number>[]} lefts
 */
export function leftOutText(used, lefts) {
  /** @type {Record<string, number>} */
  const sum = {};
  for (const l of lefts) for (const [k, n] of Object.entries(l)) sum[k] = (sum[k] ?? 0) + n;
  const parts = Object.entries(sum).sort((a, b) => b[1] - a[1]);
  const total = used + parts.reduce((n, [, v]) => n + v, 0);
  if (!total) return 'No log yet: run a pull, or the engine stand.';
  return `${used.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} samples used for fuel.${parts.length ? ` Left out: ${parts.map(([k, n]) => `${n} ${WHY[k] ?? k}`).join(', ')}.` : ''}`;
}
