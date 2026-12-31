/**
 * The datalog viewer: a log's channels stacked on one axis, one cursor through all of them,
 * and what each read at the cursor and over the part chosen. A dyno pull runs along rpm, the
 * engine stand and an imported log along time.
 *
 * It only reads. The rows, channels and events come from src/sim/datalog.js; the lanes are
 * drawn by traceCanvas.js. The canvas is one slider to the keyboard and a screen reader: the
 * arrows step the cursor row by row and its value reads every channel shown; the table under
 * it holds the same numbers as text.
 */

import React from 'react';

import { LOG_PRESETS, MAX_TRACES, nearestRow, presetChannels, windowStats } from '../../../sim/index.js';
import { Seg } from '../../primitives/Seg.jsx';
import { useUnits } from '../../units.js';

import { shownAs } from './channelUnits.js';
import styles from './Datalog.module.css';
import { drawTraces, LANE, stackHeight, xAt } from './traceCanvas.js';

/** @typedef {import('../../../sim/datalog.js').Datalog} Datalog */

/** Each family keeps one colour whichever channels are on: read off the canvas as tokens. */
const COLOURS = { engine: '--ink-soft', air: '--acc', fuel: '--data2', spark: '--violet', other: '--ink2', ink: '--ink', inkSoft: '--ink-soft', ink2: '--ink2', ink3: '--ink3', line: '--line', well: '--input', well2: '--bg', danger: '--danger', warn: '--warn', quiet: '--ink3', violet: '--violet' };
const GROUP_NAMES = /** @type {[string, string][]} */ ([['engine', 'Engine'], ['air', 'Air and boost'], ['fuel', 'Fuel'], ['spark', 'Spark and knock'], ['other', 'Other']]);
/** Seconds of a running log kept in view. */
const FOLLOW_S = 20;

/** The view kept inside the log, and never closer than a few rows. */
function heldView([a, b], [lo, hi], least) {
  const span = Math.min(hi - lo, Math.max(least, b - a));
  const mid = (a + b) / 2;
  const from = Math.min(Math.max(lo, mid - span / 2), hi - span);
  return /** @type {[number, number]} */ ([from, from + span]);
}

/**
 * @param {object} props
 * @param {Datalog} props.log
 * @param {Datalog|null} [props.reference] another log on the same axis, drawn dashed
 * @param {boolean} [props.follow] the log is still being written: hold the newest rows in view
 * @param {number|null} [props.cursor] where the cursor is, when the screen shares it
 * @param {(x: number) => void} [props.onCursor]
 * @param {React.ReactNode} [props.tools] the log's own buttons, at the end of the toolbar
 * @param {string} [props.empty] what to say while there is nothing to draw
 * @returns {React.ReactElement}
 */
export function DatalogViewer({ log, reference = null, follow = false, cursor, onCursor, tools, empty = 'Nothing logged yet.' }) {
  const U = useUnits();
  const { rows, x, events } = log;
  const lo = rows[0]?.[x] ?? 0;
  const hi = rows[rows.length - 1]?.[x] ?? 1;
  const [preset, setPreset] = React.useState('fuel');
  const [picked, setPicked] = React.useState(/** @type {string[]|null} */ (null));
  const [chosenView, setView] = React.useState(/** @type {[number, number]|null} */ (null));
  const [ownCursor, setOwnCursor] = React.useState(/** @type {number|null} */ (null));
  const [marks, setMarks] = React.useState({ a: /** @type {number|null} */ (null), b: /** @type {number|null} */ (null) });
  const [width, setWidth] = React.useState(0);
  const [picking, setPicking] = React.useState(!rows.length);
  const canvasRef = React.useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const boxRef = React.useRef(/** @type {HTMLDivElement|null} */ (null));

  const byId = React.useMemo(() => new Map(log.channels.map((c) => [c.id, c])), [log.channels]);
  const chosen = LOG_PRESETS.find((p) => p.id === preset) ?? LOG_PRESETS[0];
  const presetIds = React.useMemo(() => presetChannels(chosen, log), [chosen, log]);
  const ids = (picked ?? presetIds).filter((id) => byId.has(id));
  const idKey = ids.join(' ');
  const lanes = ids.map((id) => { const c = /** @type {any} */ (byId.get(id)); return { ...c, ...shownAs(U, c.unit), colour: c.group }; });

  const least = rows.length > 1 ? Math.max(1e-6, ((hi - lo) / (rows.length - 1)) * 4) : 1;
  const view = chosenView ? heldView(chosenView, [lo, hi], least) : /** @type {[number, number]} */ (follow && hi - lo > FOLLOW_S ? [hi - FOLLOW_S, hi] : [lo, Math.max(hi, lo + least)]);
  const at = cursor ?? ownCursor;
  const row = rows.length ? rows[at == null ? (follow ? rows.length - 1 : 0) : nearestRow(rows, x, at)] : null;
  // Following the newest row, the slider holds still: read out, it would change 20 times a second.
  const newest = follow && at == null;
  const plot = width > 0 && width < 560 ? 42 : 54;

  const moveCursor = (/** @type {number} */ to) => {
    if (!rows.length) return;
    const v = rows[nearestRow(rows, x, to)][x];
    setOwnCursor(v);
    onCursor?.(v);
  };
  /** Puts the cursor somewhere and brings the view along when it is outside. */
  const goTo = (/** @type {number} */ to) => {
    moveCursor(to);
    if (to < view[0] || to > view[1]) { const half = (view[1] - view[0]) / 2; setView([to - half, to + half]); }
  };
  const zoom = (/** @type {number} */ by, about = row?.[x] ?? (view[0] + view[1]) / 2) => {
    const next = heldView([about - (about - view[0]) * by, about + (view[1] - about) * by], [lo, hi], least);
    setView(next[1] - next[0] >= (hi - lo) * 0.999 ? null : next);
  };
  const nextEvent = (/** @type {1|-1} */ dir) => {
    const here = row?.[x] ?? lo;
    const e = dir > 0 ? events.find((v) => v.from > here) : [...events].reverse().find((v) => v.from < here);
    if (e) goTo(e.from);
  };

  // The box's width, and again when the window or the phone turns.
  React.useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const measure = () => setWidth(Math.floor(box.clientWidth));
    measure();
    if (typeof window.ResizeObserver !== 'function') return undefined;
    const ro = new window.ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // The store writes 20 times a second while the engine stand's clock runs, and every write
  // renders whatever reads it: drawn again only when something in the picture has changed.
  React.useEffect(() => {
    const canvas = canvasRef.current;
    // No canvas where there is no browser drawing (a test's page): the table still reads it.
    let ctx = null;
    try { ctx = canvas?.getContext?.('2d') ?? null; } catch { ctx = null; }
    if (!canvas || !ctx || !width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const height = stackHeight(lanes.length, plot);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = window.getComputedStyle(canvas);
    const colours = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, css.getPropertyValue(v).trim()]));
    drawTraces(ctx, {
      width, plot, rows, x, lanes, view, at: row, marks, events, colours, font: css.fontFamily,
      // Two recordings start at different times: they are laid start on start.
      reference: reference?.rows.length ? { rows: reference.rows, shift: x === 't' ? lo - reference.rows[0].t : 0 } : null,
    });
    // `lanes` is `idKey` in the units on screen; `view` and `lo` are numbers off the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, x, events, reference, idKey, U.system, view[0], view[1], row, marks, width, plot]);

  // ---- pointer: a mouse hovers the cursor and drags the view; one finger moves the cursor,
  // two pinch and drag. A finger moving up or down still scrolls the page.
  const pointers = React.useRef(new Map());
  const drag = React.useRef(/** @type {{px: number, view: [number, number], moved: boolean}|null} */ (null));
  const pinch = React.useRef(/** @type {{gap: number, mid: number, view: [number, number]}|null} */ (null));
  const localX = (e) => e.clientX - /** @type {HTMLCanvasElement} */ (canvasRef.current).getBoundingClientRect().left;
  const twoFingers = () => { const [p, q] = [...pointers.current.values()]; return { gap: Math.max(20, Math.abs(p - q)), mid: (p + q) / 2 }; };
  const onPointerDown = (e) => {
    pointers.current.set(e.pointerId, localX(e));
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (pointers.current.size === 2) { pinch.current = { ...twoFingers(), view }; drag.current = null; return; }
    if (e.pointerType === 'mouse') drag.current = { px: localX(e), view, moved: false };
    moveCursor(xAt(localX(e), width, view));
  };
  const onPointerMove = (e) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, localX(e));
    if (pinch.current && pointers.current.size === 2) {
      const now = twoFingers(); const from = pinch.current;
      const span = (from.view[1] - from.view[0]) * (from.gap / now.gap);
      const held = xAt(from.mid, width, from.view);
      const share = (now.mid - LANE.left) / Math.max(1, width - LANE.left - LANE.right);
      setView(heldView([held - share * span, held + (1 - share) * span], [lo, hi], least));
      return;
    }
    const d = drag.current;
    if (d && Math.abs(localX(e) - d.px) > 3) d.moved = true;
    if (d?.moved && d.view[1] - d.view[0] < (hi - lo) * 0.999) {
      const by = xAt(d.px, width, d.view) - xAt(localX(e), width, d.view);
      setView(heldView([d.view[0] + by, d.view[1] + by], [lo, hi], least));
      return;
    }
    if (e.pointerType === 'mouse' || pointers.current.has(e.pointerId)) moveCursor(xAt(localX(e), width, view));
  };
  const onPointerEnd = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    drag.current = null;
  };
  // Leaving a log that is still being written lets the cursor go back to the newest row.
  const onPointerLeave = () => { if (follow && !pointers.current.size) setOwnCursor(null); };

  // The wheel zooms once the chart has been clicked (or with Ctrl held, as a trackpad's pinch
  // arrives); before that the page scrolls under it as anywhere else. Sideways always pans.
  const wheel = React.useRef((/** @type {WheelEvent} */ _e) => {});
  wheel.current = (e) => {
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
    if (!sideways && !e.ctrlKey && !e.metaKey && document.activeElement !== canvasRef.current) return;
    e.preventDefault();
    if (sideways) { const by = ((e.deltaX || e.deltaY) / Math.max(1, width)) * (view[1] - view[0]); setView(heldView([view[0] + by, view[1] + by], [lo, hi], least)); return; }
    zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.003)), xAt(e.offsetX, width, view));
  };
  React.useEffect(() => {
    const c = canvasRef.current;
    const on = (/** @type {WheelEvent} */ e) => wheel.current(e);
    c?.addEventListener('wheel', on, { passive: false });
    return () => c?.removeEventListener('wheel', on);
  }, []);

  const setMark = (/** @type {'a'|'b'} */ k) => { if (row) setMarks((m) => ({ ...m, [k]: row[x] })); };
  const onKeyDown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !row) return;
    const i = rows.indexOf(row);
    const step = (/** @type {number} */ n) => goTo(rows[Math.min(rows.length - 1, Math.max(0, i + n))][x]);
    /** @type {Record<string, () => void>} */
    const keys = {
      ArrowRight: () => step(e.shiftKey ? 10 : 1), ArrowLeft: () => step(e.shiftKey ? -10 : -1),
      PageUp: () => step(50), PageDown: () => step(-50), Home: () => goTo(lo), End: () => goTo(hi),
      '+': () => zoom(0.7), '=': () => zoom(0.7), '-': () => zoom(1 / 0.7), 0: () => setView(null),
      a: () => setMark('a'), b: () => setMark('b'), n: () => nextEvent(1), p: () => nextEvent(-1),
      Escape: () => setMarks({ a: null, b: null }),
    };
    const act = keys[e.key] ?? keys[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  };

  const place = (/** @type {number} */ v) => (x === 'rpm' ? `${Math.round(v).toLocaleString('en-US')} rpm` : `${v.toFixed(2)} s`);
  const ranged = marks.a != null && marks.b != null && marks.a !== marks.b;
  const span = /** @type {[number, number]} */ (ranged ? [Math.min(marks.a, marks.b), Math.max(marks.a, marks.b)] : view);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stats = React.useMemo(() => ids.map((id) => windowStats(rows, x, id, span[0], span[1])), [rows, x, idKey, span[0], span[1]]);
  const num = (l, v) => (Number.isFinite(v) ? l.to(v).toFixed(l.digits) : '–');
  const here = row ? events.filter((e) => row[x] >= e.from && row[x] <= e.to) : [];

  const toggle = (/** @type {string} */ id) => setPicked(ids.includes(id) ? ids.filter((c) => c !== id) : [...ids, id].slice(-MAX_TRACES));

  return (
    <div className={styles.viewer}>
      <div className={styles.bar}>
        <Seg label="Channels to show" value={picked ? '' : preset} onChange={(id) => { setPreset(String(id)); setPicked(null); }}
          options={LOG_PRESETS.filter((p) => !rows.length || presetChannels(p, log).length > 1).map((p) => ({ id: p.id, label: p.label }))} />
        {tools}
      </div>

      <div ref={boxRef} className={styles.box}>
        <canvas
          ref={canvasRef} className={styles.canvas} style={{ height: stackHeight(lanes.length, plot) }} hidden={rows.length < 2}
          tabIndex={0} role="slider" aria-label={`${log.name} log, cursor`}
          aria-valuemin={newest ? 0 : lo} aria-valuemax={newest ? 1 : hi} aria-valuenow={newest ? 1 : row?.[x] ?? lo}
          aria-valuetext={newest ? 'The newest row. Press an arrow key to stop on one.' : row ? `${place(row[x])}: ${lanes.map((l) => `${l.label} ${num(l, row[l.id])} ${l.unit}`).join(', ')}` : 'empty'}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onPointerLeave={onPointerLeave}
          onKeyDown={onKeyDown}
        />
      </div>

      {rows.length < 2 && <p className={styles.note}>{empty}</p>}
      {rows.length > 1 && (
        <>
          <div className={styles.bar} role="group" aria-label="Move through the log">
            <span className={styles.keys}>
              <button type="button" className={styles.key} aria-label="Zoom out" onClick={() => zoom(1 / 0.6)}>−</button>
              <button type="button" className={styles.key} aria-label="Zoom in" onClick={() => zoom(0.6)}>+</button>
              <button type="button" className={styles.key} onClick={() => { setView(null); if (follow) setOwnCursor(null); }} disabled={!chosenView && !(follow && ownCursor != null)}>{follow ? 'Latest' : 'Whole log'}</button>
            </span>
            <span className={styles.keys}>
              <button type="button" className={styles.key} aria-pressed={marks.a != null} aria-label="Set marker A at the cursor" onClick={() => setMark('a')}>A</button>
              <button type="button" className={styles.key} aria-pressed={marks.b != null} aria-label="Set marker B at the cursor" onClick={() => setMark('b')}>B</button>
              {(marks.a != null || marks.b != null) && <button type="button" className={styles.key} onClick={() => setMarks({ a: null, b: null })}>Clear</button>}
            </span>
            {events.length > 0 && (
              <span className={styles.keys}>
                <button type="button" className={styles.key} aria-label="Previous event" onClick={() => nextEvent(-1)}>‹</button>
                <select className={styles.events} aria-label="Go to an event" value="" onChange={(e) => goTo(events[Number(e.target.value)].from)}>
                  <option value="" disabled>{events.length === 1 ? '1 event' : `${events.length} events`}</option>
                  {events.map((e, i) => <option key={`${e.kind}-${e.from}-${i}`} value={i}>{`${place(e.from)}: ${e.label}`}</option>)}
                </select>
                <button type="button" className={styles.key} aria-label="Next event" onClick={() => nextEvent(1)}>›</button>
              </span>
            )}
          </div>
          {here.length > 0 && <p className={styles.event} data-tone={here[0].tone}>{here.map((e) => e.label).join('. ')}</p>}

          <div className={styles.tableBox}>
            <table className={styles.table} aria-label="Channel values">
              <thead>
                <tr>
                  <th scope="col">Channel</th>
                  <th scope="col">{row ? `At ${place(row[x])}` : 'Cursor'}</th>
                  <th scope="col">Min</th><th scope="col">Avg</th><th scope="col">Max</th>
                </tr>
              </thead>
              <tbody>
                {lanes.map((l, i) => (
                  <tr key={l.id}>
                    <th scope="row"><i data-group={l.group} aria-hidden="true" />{l.label}{l.unit && <small> {l.unit}</small>}</th>
                    <td>{num(l, row?.[l.id])}</td>
                    <td>{num(l, stats[i]?.min)}</td><td>{num(l, stats[i]?.mean)}</td><td>{num(l, stats[i]?.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>
            {ranged ? `Min, average and max are from A to B: ${place(span[0])} to ${place(span[1])}.` : 'Min, average and max are over the part on screen. Set A and B to measure between two moments.'}
            {reference ? ` Dashed: ${reference.name}.` : ''}
          </p>
        </>
      )}

      <details className={styles.picker} open={picking} onToggle={(e) => setPicking(e.currentTarget.open)}>
        <summary>Channels ({ids.length} of {log.channels.length})</summary>
        {GROUP_NAMES.map(([g, name]) => {
          const inGroup = log.channels.filter((c) => c.group === g);
          return inGroup.length > 0 && (
            <div key={g} role="group" aria-label={`${name} channels`} className={styles.group}>
              <span className={styles.groupName}>{name}</span>
              {inGroup.map((c) => <button key={c.id} type="button" className={styles.channel} aria-pressed={ids.includes(c.id)} onClick={() => toggle(c.id)}>{c.label}</button>)}
            </div>
          );
        })}
        <p className={styles.note}>Up to {MAX_TRACES} at once; adding another drops the oldest. A grey line behind a trace is what the ECU asked for.</p>
        <p className={styles.note}>Click the chart, then the wheel zooms and a drag pans; pinch on a phone. Keys: arrows step, Shift for ten rows, + and − zoom, 0 shows all, A and B set the markers, N and P go to the next and previous event.</p>
      </details>
    </div>
  );
}
