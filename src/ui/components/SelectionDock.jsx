/**
 * The sticky editor for whatever `TuningGrid` selection is active: a cell, a row,
 * a column or a range. Shows the current value (the mean, for more than one cell), a
 * reference blurb for a single selected cell, a slider, and ADD / SCALE / SET steppers,
 * plus INTERPOLATE and SMOOTH once the selection covers more than one cell, and REVERT
 * once any of it differs from the calibration as loaded (issue 106).
 *
 * Every edit is one call to `setData(next, label)`: one table write, one undo step, and
 * a label saying what it did. The maths is `src/sim/tables.js`'s; this only picks the
 * rectangle and the op.
 *
 * Shared by TUNE's AIR, SPARK and FUEL screens — see `TuningGrid.jsx` and this
 * folder's README for why this lives here rather than beside any one screen.
 *
 * Relocated from EcuLab.jsx by the screen split, markup unchanged — still inline
 * styles, same as this folder's other shared components.
 */

import React from 'react';

import {
  GAME_LAYOUT, addRect, changedIn, interpolateRect, revertRect, scaleRect, setRect, smoothRect,
} from '../../sim/index.js';
import { Button } from '../primitives/Button.jsx';
import { Panel } from '../primitives/Panel.jsx';
import { Seg } from '../primitives/Seg.jsx';
import { T, shadowAlpha } from '../theme.js';

import { cellCount, countLabel, opLabel, rectOf, selectionKey, signed, stepsFor } from './selection.js';
import { loadAxisText, ThrottleLoadContext } from './TuningGrid.jsx';

import styles from './SelectionDock.module.css';

/** @typedef {import('./selection.js').Selection} Selection */

/** SCALE's steps, percent. */
const SCALE_STEPS = [-5, -1, 1, 5];

// Reference data for a selected cell. Deliberately DESCRIPTIVE, not predictive:
// it tells you what this parameter does and what range is normal here, but never
// simulates an outcome — only a real dyno pull produces results in this sandbox.
/**
 * @param {'ve'|'timing'|'afr'} kind
 * @param {number} row
 * @param {number} value
 * @param {import('../../sim/layouts.js').TableAxes} axes
 * @returns {{what: string, typical: string, affects: string, note: string|null}}
 */
function cellReference(kind, row, value, axes) {
  // On an axis of air per cylinder the row is placed by its share of the top row: a
  // rough stand-in for manifold pressure, used only to pick which typical range to quote.
  const map = axes.loadUnit === 'kPa' ? axes.load[row] : (100 * axes.load[row]) / (0.8 * axes.load[0]);
  const boosted = map > 105, wot = map >= 95, cruise = map <= 70;
  if (kind === 've') {
    // No textbook band here either: filling is this engine's own (its cam, its ports, its
    // runners), and "60-75%" sat beside a factory table that rightly reads 96% in that cell.
    return {
      what: 'Cylinder filling efficiency at this manifold pressure — how completely the cylinder fills relative to the pressure available.',
      typical: 'Filling belongs to the hardware, so the right figure is the one a pull measures: correct it from the log.',
      affects: 'Feeds the air-mass calculation (air per cylinder = VE × cylinder volume × MAP ÷ RT). Raising it raises fuel demand and pulse width at this point.',
      note: boosted ? 'Above ~105 kPa you are in boost — these rows only get used once a turbo is fitted.' : null,
    };
  }
  if (kind === 'timing') {
    // No textbook band here: the right advance is this engine's own (its compression, its
    // boost, its fuel), and a generic "32-45°" sat beside an advisor that had worked out a
    // 24° knock limit for the very same cell. The advisor's figures are the ones to read.
    return {
      what: 'Spark advance before top dead center, aiming to land peak cylinder pressure ~16° after TDC.',
      typical: 'This engine\'s knock limit and best-torque advance (MBT) for this cell are in the Advisor panel. Low manifold pressure tolerates more advance; boost much less.',
      affects: 'Torque rises toward MBT then flattens. Beyond the knock limit the ECU pulls it back during the pull.',
      note: boosted && value > 28 ? 'Aggressive for a boosted cell — cylinder pressure is already high here.' : null,
    };
  }
  const typical = boosted ? '11.5-12.3:1' : wot ? '12.5-13.2:1' : cruise ? '14.7:1 (stoich, closed loop)' : '13.5-14.5:1';
  return {
    what: 'Commanded air:fuel ratio, gasoline-equivalent. Divide by 14.7 for lambda.',
    typical: `Typical here: ${typical}.`,
    affects: 'Sets fuel mass, and therefore pulse width and duty cycle. Richer than best power cools combustion and resists knock; leaner raises EGT, and knock is worst near lambda 0.90.',
    note: boosted && value > 12.8 ? 'Lean for a boosted cell — this is where lean mixtures burn pistons.' : cruise && value < 14 ? 'Richer than needed for cruise — wastes fuel with no power gain at this load.' : null,
  };
}

/** A phone, or a window under 1000 px tall (most laptops): open, the explainer left one row of the table in sight. */
const shortOfRoom = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 560px), (max-height: 999px)').matches;

/**
 * Every key a range input responds to by changing its own value — the complete set
 * per the HTML spec's slider behaviour. A key release only commits the draft if it is
 * one of these, so the slider stays keyboard-usable while no other release
 * (a modifier's own keyup above all) can commit anything.
 */
const COMMIT_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'Home', 'End', 'PageUp', 'PageDown',
]);

/**
 * @param {object} props
 * @param {number[][]} props.data rows of values, indexed [row][col] against LOAD/RPM
 * @param {(next: number[][], label: string) => void} props.setData one table write,
 *   one undo step; `label` is the undo entry's detail, e.g. "scale +5% · 12 cells"
 * @param {Selection|null} props.selection
 * @param {number} props.min
 * @param {number} props.max
 * @param {number} props.decimals
 * @param {string} props.unit
 * @param {() => void} props.onClose
 * @param {'ve'|'timing'|'afr'} props.kind
 * @param {Record<string, number>|null} [props.marks] cells (`row:col`) named above the table, with the number for each
 * @param {number[][]} [props.baseline] the table as loaded — what REVERT puts back and
 *   the title's "was"/"changed" compare against. Without it, neither appears
 * @param {import('../../sim/layouts.js').TableAxes} [props.axes] the table's breakpoints:
 *   the ECU Lab grid unless the tune sits on an engine computer's own
 * @returns {React.ReactElement|null}
 */
export function SelectionDock({ data, marks = null, setData, selection, min, max, decimals, unit, onClose, kind, baseline, axes = GAME_LAYOUT.ve }) {
  const RPM = axes.rpm;
  const lx = loadAxisText(axes.loadUnit, React.useContext(ThrottleLoadContext));
  const LOAD = axes.load.map(lx.text);
  const lu = lx.unit;
  // The slider's in-flight value. React maps onChange on a range input to the `input`
  // event, so a drag fires it continuously; committing each one would turn a single
  // drag into eighteen undo steps. The draft holds the value while the finger is down
  // and commits exactly once on release.
  const [draft, setDraft] = React.useState(/** @type {number|null} */ (null));
  // Which op the stepper row applies, and SET's field. Local: nothing outside the dock
  // needs either, and both are forgotten when the dock closes (see the reset below).
  const [mode, setMode] = React.useState(/** @type {'add'|'scale'|'set'} */ ('add'));
  const [setText, setSetText] = React.useState('');

  // A new selection is a new cell: drop any draft left over from the last one, or the
  // slider would open showing the previous cell's in-flight value.
  const selKey = selectionKey(selection);
  // Adjusting state when a prop changes, done during render rather than in a
  // useEffect: an effect only runs after the browser has already painted this
  // render, so for one frame `shown` would show the PREVIOUS cell's draft against
  // the NEW cell's `current`. Comparing against the last-seen key here and
  // resetting before this render is returned avoids that frame entirely.
  const [prevSelKey, setPrevSelKey] = React.useState(selKey);
  // ...and the same treatment for the TABLE moving under a still-selected cell. An
  // undo (or any other external write) replaces `data` without touching `selection`,
  // and an abandoned draft used to survive that: the grid went back to 10 while the
  // dock's readout and slider still showed 42, and a late `pointerup` then wrote 42
  // back over the undo and destroyed the redo branch with it. `apply()` already
  // abandons the draft for exactly this reason when the write comes from a stepper;
  // this is the same reasoning applied to a write from outside.
  //
  // Safe against a live drag: a drag commits nothing, so `data` keeps the same
  // reference from the first `change` to the `pointerup` that ends it. The reference,
  // not a deep compare — every write path here goes through `clone2D`.
  const [prevData, setPrevData] = React.useState(data);
  if (selKey !== prevSelKey || data !== prevData) {
    setPrevSelKey(selKey);
    setPrevData(data);
    setDraft(null);
    // A closed dock forgets which op it was on: the next selection opens on ADD, the
    // one every table edit starts from.
    if (!selection) { setMode('add'); setSetText(''); }
  }

  if (!selection) return null;
  const rect = rectOf(selection, { rows: axes.load.length, cols: axes.rpm.length });
  const count = cellCount(rect);
  const bounds = { min, max };
  let sum = 0;
  for (let r = rect.r1; r <= rect.r2; r++) for (let c = rect.c1; c <= rect.c2; c++) sum += data[r][c];
  const current = sum / count;
  // The cells in the selection a mark gives a number for that they do not hold yet.
  const marked = Object.entries(marks ?? {}).map(([k, v]) => { const [r, c] = k.split(':').map(Number); return { r, c, v: Math.floor(v * 10 + 1e-6) / 10 }; })
    .filter(({ r, c, v }) => r >= rect.r1 && r <= rect.r2 && c >= rect.c1 && c <= rect.c2 && data[r][c] !== v);
  const changed = baseline ? changedIn(data, baseline, rect) : 0;

  /**
   * Every edit the dock makes goes through here: one table write, one undo step.
   *
   * A stepper click is a new intent on this selection: any draft left over from a drag
   * that never released is abandoned, not pending. Without this it survives and the
   * NEXT release overwrites the value this click just committed.
   * @param {number[][]} next
   * @param {string} desc
   */
  const write = (next, desc) => {
    setDraft(null);
    setData(next, opLabel(desc, rect));
  };
  const apply = (delta) => write(addRect(data, rect, delta, bounds), signed(delta));
  const scale = (pct) => write(scaleRect(data, rect, pct, bounds), `scale ${signed(pct)}%`);
  const useMarks = () => {
    const next = data.map((row) => [...row]);
    for (const { r, c, v } of marked) next[r][c] = Math.min(max, Math.max(min, v));
    setDraft(null);
    setData(next, countLabel('marked numbers', marked.length));
  };
  const setAbs = (v) => write(setRect(data, rect, v, bounds), `set ${Number(v.toFixed(2))}`);
  const applySet = () => {
    const v = Number(setText);
    if (setText.trim() === '' || !Number.isFinite(v)) return;
    setAbs(v);
    setSetText('');
  };
  // Its own label rather than `write`'s: the count is the cells that moved back, not the
  // selection's size — reverting a 12-cell range with 3 edits in it is "3 cells".
  const revert = () => {
    setDraft(null);
    setData(revertRect(data, rect, baseline), countLabel('revert', changed));
  };
  // What the slider and the big readout show: the finger's position while dragging,
  // the table's committed value otherwise.
  const shown = draft === null ? current : draft;
  const commitDraft = () => {
    if (draft === null) return;
    // A drag that ends where it began is not an edit. Committing it would burn an
    // undo slot AND, via SET_TABLE, clear build.presetId and set tablesDirty —
    // disowning a factory calibration the player never actually changed.
    //
    // A single cell only: for anything larger `current` is the MEAN, so landing on it
    // is a real edit that flattens every cell to that value, not a no-op.
    if (count === 1 && draft === current) { setDraft(null); return; }
    setAbs(draft);
    setDraft(null);
  };
  // Only a key that actually moved the slider may commit. A WHITELIST, not a
  // modifier blacklist: the browser's real sequence for undo is keydown Meta ->
  // keydown z -> keyup z -> keyup META, and on that last event `metaKey` is already
  // false (modifier flags on a keyup report the state AFTER it), so a
  // `if (e.metaKey || e.ctrlKey) return;` guard lets it through and commits the
  // pending draft — turning "press undo" into "commit an edit and burn an undo slot",
  // the exact bug the guard was added for. Naming the keys that CAN change a range
  // input's value leaves nothing to enumerate on the other side.
  const onSliderKeyUp = (e) => {
    if (!COMMIT_KEYS.has(e.key)) return;
    commitDraft();
  };
  // To the tenth where the table prints one: "105" over a cell reading 104.5 looked like another cell.
  const fmt = (v) => (decimals ? v.toFixed(decimals) : Math.abs(v - Math.round(v)) >= 0.05 ? v.toFixed(1) : String(Math.round(v)));
  const { small: smallStep, big: bigStep } = stepsFor(decimals);
  // LOAD runs high to low down the grid, so a range's bottom row is its LOW pressure.
  const span = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
  let sel;
  const mapWord = lx.word;
  if (selection.type === 'row') sel = `Row: ${LOAD[selection.row]} ${lu}${mapWord}`;
  else if (selection.type === 'col') sel = `Column: ${RPM[selection.col]} RPM`;
  else if (selection.type === 'range') {
    sel = `Range: ${span(RPM[rect.c1], RPM[rect.c2])} RPM × ${span(LOAD[rect.r2], LOAD[rect.r1])} ${lu}, ${count} ${count === 1 ? 'cell' : 'cells'}`;
  } else sel = `${RPM[selection.col]} RPM, ${LOAD[selection.row]} ${lu}${mapWord}`;
  if (changed && count === 1) {
    const was = baseline[rect.r1][rect.c1];
    sel += `, was ${fmt(was)}`;
  } else if (changed) sel += `, ${changed} changed`;

  return (
    <div data-testid="selection-dock" className={styles.dock} style={{ boxShadow: `0 -8px 20px ${shadowAlpha(0.45)}` }}>
      <div className={styles.head}>
        <div>
          <div style={{ fontSize: 12, color: 'var(--ink2)', fontVariantNumeric: 'tabular-nums' }}>{sel}</div>
          <div data-testid="dock-readout" style={{ fontSize: 24, fontWeight: 600, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em', lineHeight: 1.2 }}>
            {fmt(shown)}<span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink2)', marginLeft: 4 }}>{unit}</span>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>Done</Button>
      </div>
      {selection.type === 'cell' && kind && (() => {
        const ref = cellReference(kind, selection.row, current, axes);
        return (
          <div className={styles.explain} data-note={ref.note ? '' : undefined}>
          <Panel tight style={{ marginBottom: 9, fontSize: 12, lineHeight: 1.55, color: 'var(--ink2)' }}>
            {/* Folded where open it covered the table, and the cell being edited with it; open
                wherever there is room. */}
            <details open={!shortOfRoom()}>
              <summary style={{ fontSize: 12, color: 'var(--ink)', fontWeight: 600, cursor: 'pointer' }}>What this cell does</summary>
              <div style={{ marginTop: 4 }}>{ref.what}</div>
              <div style={{ marginTop: 4, color: 'var(--ink)' }}>{ref.typical}</div>
              <div style={{ marginTop: 4 }}><b style={{ color: T.inkSoft }}>Affects: </b>{ref.affects}</div>
            </details>
            {ref.note && <div style={{ marginTop: 4, color: T.warn }}>{ref.note}</div>}
          </Panel>
          </div>
        );
      })()}
      <input
        type="range" min={min} max={max} step={smallStep} value={shown}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commitDraft}
        onKeyUp={onSliderKeyUp}
        className={styles.slider}
      />
      {/* The op and its steps on one line where they fit, two on a phone. */}
      <div className={styles.ops} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '9px 12px', marginTop: 9 }}>
        <Seg
          label="Edit mode" value={mode}
          onChange={(id) => setMode(/** @type {'add'|'scale'|'set'} */ (id))}
          options={[{ id: 'add', label: 'Add' }, { id: 'scale', label: 'Scale' }, { id: 'set', label: 'Set' }]}
        />
      {mode === 'set' ? (
        <div style={{ display: 'flex', flex: '1 1 260px', gap: 7 }}>
          <input
            type="number" aria-label="Set value" value={setText} step={smallStep}
            onChange={(e) => setSetText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applySet(); }}
            style={{
              flex: 1, minWidth: 0, padding: '9px 10px', borderRadius: 8, border: `1px solid var(--line)`,
              background: 'var(--panel2)', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 14, fontVariantNumeric: 'tabular-nums',
            }}
          />
          <Button variant="ghost" size="sm" onClick={applySet}>Apply</Button>
        </div>
      ) : (
        <div style={{ display: 'flex', flex: '1 1 260px', gap: 7 }}>
          {/* One colour for all four: the +/- is already in the label. Painting the
              positive steps with the status green said "raising this cell is good", which
              is not something a stepper can know — and spending the status scale on a sign
              is what teaches a player to ignore it where it means something. */}
          {(mode === 'scale' ? SCALE_STEPS : [-bigStep, -smallStep, smallStep, bigStep]).map((d, i) => (
            <button key={i} type="button" onClick={() => (mode === 'scale' ? scale(d) : apply(d))} style={{
              flex: 1, minHeight: 40, padding: 0, borderRadius: 'var(--r-sm)', border: '1px solid var(--line-hi)', background: 'var(--panel2)',
              color: 'var(--ink)', fontWeight: 600, fontFamily: 'var(--sans)', fontSize: 14, fontVariantNumeric: 'tabular-nums', cursor: 'pointer',
            }}>{signed(d)}{mode === 'scale' ? '%' : ''}</button>
          ))}
        </div>
      )}
      </div>
      {(count > 1 || changed > 0 || marked.length > 0) && (
        <div className={styles.more}>
          {marked.length > 0 && <Button variant="ghost" size="sm" onClick={useMarks}>{marked.length === 1 ? 'Use marked number' : 'Use marked numbers'}</Button>}
          {count > 1 && <Button variant="ghost" size="sm" onClick={() => write(interpolateRect(data, rect, bounds), 'interpolate')}>Interpolate</Button>}
          {count > 1 && <Button variant="ghost" size="sm" onClick={() => write(smoothRect(data, rect, bounds), 'smooth')}>Smooth</Button>}
          {changed > 0 && <Button variant="ghost" size="sm" onClick={revert}>Revert</Button>}
        </div>
      )}
    </div>
  );
}
