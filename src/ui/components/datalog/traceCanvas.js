/**
 * The datalog viewer's drawing: one lane a channel, all on one axis, onto a canvas.
 *
 * Drawn, not built from elements, because a minute of the engine stand's log is 1,200 rows and
 * eight channels redrawn at every move of the cursor. It knows nothing of React or of the
 * store: it is given what to draw and the colours to draw it in.
 */

/** Lane geometry, px. */
export const LANE = Object.freeze({ title: 18, gap: 8, left: 40, right: 8, axis: 22 });

/** The height of a stack of `n` lanes with a plot `plot` px tall in each. */
export const stackHeight = (n, plot) => n * (LANE.title + plot + LANE.gap) + LANE.axis;

/** Where the pointer is on the log's axis. */
export const xAt = (px, width, [a, b]) => a + ((px - LANE.left) / Math.max(1, width - LANE.left - LANE.right)) * (b - a);
const pxAt = (x, width, [a, b]) => LANE.left + ((x - a) / Math.max(1e-9, b - a)) * (width - LANE.left - LANE.right);

/** Round steps along an axis, about `count` of them. */
export function niceTicks(a, b, count) {
  const rough = (b - a) / Math.max(1, count);
  if (!(rough > 0)) return [];
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-6; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** A tick's figure, with the decimals its step needs: 0.80, 0.85, 0.90. */
function tickText(t, ticks) {
  if (Math.abs(t) >= 10000) return `${t / 1000}k`;
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(t) || 1;
  return t.toFixed(Math.max(0, Math.min(3, -Math.floor(Math.log10(step) + 1e-9))));
}

/** The rows inside a view, with the one either side so a line runs to the edge. Rows ascend along `x`. */
function visible(rows, x, [a, b]) {
  const first = (/** @type {(v: number) => boolean} */ past) => { let i = 0; let j = rows.length; while (i < j) { const m = (i + j) >> 1; if (past(rows[m][x])) j = m; else i = m + 1; } return i; };
  return [Math.max(0, first((v) => v >= a) - 1), Math.min(rows.length, first((v) => v > b) + 1)];
}

/**
 * One channel of a log as it falls on the screen's columns, half a pixel wide: the first, least,
 * greatest and last value in each, null where the channel has a gap.
 * @typedef {{lo: number, hi: number, cols: (number[]|null)[]}} Columns
 */

/** The last view worked out for each channel of a log, so moving the cursor redraws lines, not rows. */
/** @type {WeakMap<any[], Map<string, {key: string, made: Columns}>>} */
const seen = new WeakMap();

/** @returns {Columns} */
function columnsOf(rows, x, id, view, width) {
  let byId = seen.get(rows);
  if (!byId) { byId = new Map(); seen.set(rows, byId); }
  const key = `${view[0]} ${view[1]} ${width}`;
  const had = byId.get(id);
  if (had?.key === key) return had.made;
  const [i, j] = visible(rows, x, view);
  const scale = (2 * (width - LANE.left - LANE.right)) / Math.max(1e-9, view[1] - view[0]);
  const cols = []; let lo = Infinity; let hi = -Infinity; let at = NaN; let cur = null;
  for (let k = i; k < j; k += 1) {
    const v = rows[k][id];
    if (typeof v !== 'number' || v - v !== 0) { if (cur) cols.push(null); cur = null; at = NaN; continue; }
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    const c = Math.round((rows[k][x] - view[0]) * scale);
    if (c !== at) { at = c; cur = [LANE.left + c / 2, v, v, v, v]; cols.push(cur); } else { if (v < cur[2]) cur[2] = v; if (v > cur[3]) cur[3] = v; cur[4] = v; }
  }
  const made = { lo, hi, cols };
  byId.set(id, { key, made });
  return made;
}

/** The least and the most of some channels on screen: `[Infinity, -Infinity]` with nothing there. */
function extent(rows, x, view, ids, width) {
  const all = ids.map((id) => columnsOf(rows, x, id, view, width));
  return [Math.min(...all.map((c) => c.lo)), Math.max(...all.map((c) => c.hi))];
}

/** A lane's scale: what is on screen in it, with a little room, and never a scale of zero. */
export function laneRange(rows, x, view, ids, digits, width = 400) {
  let [lo, hi] = extent(rows, x, view, ids, width);
  if (lo > hi) return null;
  // Flat to its last written digit: a scale a few digits tall, so rounding is not drawn as a swing.
  const least = 4 * 10 ** -digits;
  if (hi - lo < least) { const mid = (hi + lo) / 2; lo = mid - least / 2; hi = mid + least / 2; }
  const pad = (hi - lo) * 0.06;
  return [lo - pad, hi + pad];
}

/** Events as spans of one tone each, joined where they overlap: two at once are not twice as bad. */
export function eventSpans(events) {
  /** @type {{tone: string, from: number, to: number}[]} */
  const out = [];
  for (const e of [...events].sort((a, b) => a.from - b.from)) {
    const last = [...out].reverse().find((s) => s.tone === e.tone);
    if (last && e.from <= last.to) last.to = Math.max(last.to, e.to); else out.push({ tone: e.tone, from: e.from, to: e.to });
  }
  return out;
}

/**
 * One channel's line. Where rows are closer than pixels, each column is drawn from its lowest
 * to its highest row, so a one-row spike still shows when a whole log is in view.
 */
function line(ctx, rows, x, id, view, width, y) {
  ctx.beginPath();
  let pen = false;
  for (const c of columnsOf(rows, x, id, view, width).cols) {
    if (!c) { pen = false; continue; }
    if (pen) ctx.lineTo(c[0], y(c[1])); else ctx.moveTo(c[0], y(c[1]));
    if (c[2] !== c[3]) { ctx.lineTo(c[0], y(c[2])); ctx.lineTo(c[0], y(c[3])); ctx.lineTo(c[0], y(c[4])); }
    pen = true;
  }
  ctx.stroke();
}

/**
 * @typedef {object} TraceLane
 * @property {string} id
 * @property {string} label
 * @property {string} unit
 * @property {string} [target]
 * @property {string} colour a palette key
 * @property {(v: number) => number} to the row's unit to the one on screen
 * @property {number} digits
 */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} o
 * @param {number} o.width @param {number} o.plot a lane's plot height, px
 * @param {any[]} o.rows @param {'t'|'rpm'} o.x
 * @param {{rows: any[], shift: number}|null} o.reference another log on the same axis
 * @param {TraceLane[]} o.lanes
 * @param {[number, number]} o.view
 * @param {any|null} o.at the row under the cursor
 * @param {{a: number|null, b: number|null}} o.marks
 * @param {import('../../../sim/datalog.js').LogEvent[]} o.events
 * @param {Record<string, string>} o.colours
 * @param {string} o.font
 */
export function drawTraces(ctx, { width, plot, rows, x, reference, lanes, view, at, marks, events, colours, font }) {
  const height = stackHeight(lanes.length, plot);
  const right = width - LANE.right;
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = 'round';
  const inPlot = (/** @type {() => void} */ f, top, h) => { ctx.save(); ctx.beginPath(); ctx.rect(LANE.left, top, right - LANE.left, h); ctx.clip(); f(); ctx.restore(); };
  const spans = eventSpans(events).filter((e) => e.to >= view[0] && e.from <= view[1]);
  const ticks = niceTicks(view[0], view[1], Math.max(2, Math.floor((width - LANE.left) / 80)));

  lanes.forEach((lane, n) => {
    const top = n * (LANE.title + plot + LANE.gap) + LANE.title;
    const ids = lane.target ? [lane.id, lane.target] : [lane.id];
    const range = laneRange(rows, x, view, ids, lane.digits, width);
    // The lane's name with its own colour's key, and the value at the cursor.
    ctx.textBaseline = 'middle';
    ctx.font = `600 11px ${font}`;
    ctx.strokeStyle = colours[lane.colour]; ctx.lineWidth = 2; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(LANE.left, top - 10); ctx.lineTo(LANE.left + 12, top - 10); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillStyle = colours.ink;
    const v = at?.[lane.id];
    const value = Number.isFinite(v) ? `${lane.to(v).toFixed(lane.digits)}${lane.unit ? ` ${lane.unit}` : ''}` : '–';
    ctx.fillText(value, right, top - 10);
    let taken = ctx.measureText(value).width;
    // Where there is width, the least and the most on screen beside the value, as the table has them.
    if (width >= 560) {
      const [least, most] = extent(rows, x, view, ids.slice(0, 1), width);
      if (least <= most) {
        ctx.font = `500 11px ${font}`; ctx.fillStyle = colours.ink2;
        const text = `min ${lane.to(least).toFixed(lane.digits)}   max ${lane.to(most).toFixed(lane.digits)}`;
        const at0 = Math.max(taken, 74) + 16;
        ctx.fillText(text, right - at0, top - 10);
        taken = at0 + ctx.measureText(text).width;
      }
    }
    const room = right - LANE.left - 26 - taken;
    ctx.textAlign = 'left'; ctx.fillStyle = colours.ink2; ctx.font = `500 11px ${font}`;
    let name = lane.label;
    while (name.length > 4 && ctx.measureText(name).width > room) name = `${name.slice(0, -2).trimEnd()}…`;
    ctx.fillText(name, LANE.left + 18, top - 10);

    ctx.fillStyle = colours.well; ctx.fillRect(LANE.left, top, right - LANE.left, plot);
    // Events tint the lanes from top to bottom, so a knock lines up with what every channel did.
    inPlot(() => {
      for (const e of spans) {
        const p = pxAt(e.from, width, view); const q = pxAt(e.to, width, view);
        ctx.globalAlpha = 0.08; ctx.fillStyle = colours[e.tone] ?? colours.warn;
        ctx.fillRect(p, top, Math.max(2, q - p), plot);
      }
    }, top, plot);
    ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.strokeStyle = colours.line;
    for (const t of ticks) { const px = Math.round(pxAt(t, width, view)) + 0.5; if (px > LANE.left && px < right) { ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + plot); ctx.stroke(); } }
    // A solid bar along the top says where an event starts and stops; the tint alone fought the trace.
    inPlot(() => {
      for (const e of spans) {
        const p = pxAt(e.from, width, view);
        ctx.fillStyle = colours[e.tone] ?? colours.warn; ctx.fillRect(p, top, Math.max(2, pxAt(e.to, width, view) - p), 3);
      }
    }, top, plot);
    if (!range) return;
    const y = (/** @type {number} */ val) => top + plot - ((val - range[0]) / (range[1] - range[0])) * plot;
    ctx.fillStyle = colours.ink2; ctx.font = `10px ${font}`; ctx.textAlign = 'right';
    const shown = [lane.to(range[0]), lane.to(range[1])];
    // The scale is picked in the unit on screen, and placed back in the log's own.
    const perUnit = (range[1] - range[0]) / Math.max(1e-9, shown[1] - shown[0]);
    // Round steps, so a level reads off the grid. A lane too narrow for two of them is lettered
    // with its least and most instead.
    const steps = niceTicks(shown[0], shown[1], plot > 60 ? 4 : 3);
    const placed = steps.map((t) => ({ t, py: y(range[0] + (t - shown[0]) * perUnit) })).filter((p) => p.py >= top + 5 && p.py <= top + plot - 4);
    for (const { t, py } of placed) {
      ctx.beginPath(); ctx.moveTo(LANE.left, Math.round(py) + 0.5); ctx.lineTo(right, Math.round(py) + 0.5); ctx.stroke();
      ctx.fillText(tickText(t, steps), LANE.left - 6, py);
    }
    if (placed.length < 2) {
      for (const v of extent(rows, x, view, ids, width)) if (placed.every((p) => Math.abs(p.py - y(v)) >= 12)) ctx.fillText(lane.to(v).toFixed(Math.min(lane.digits, 2)), LANE.left - 6, y(v));
    }
    inPlot(() => {
      if (reference) {
        ctx.save(); ctx.translate(pxAt(reference.shift, width, view) - pxAt(0, width, view), 0);
        ctx.globalAlpha = 0.5; ctx.strokeStyle = colours[lane.colour]; ctx.lineWidth = 1.25; ctx.setLineDash([4, 3]);
        line(ctx, reference.rows, x, lane.id, [view[0] - reference.shift, view[1] - reference.shift], width, y);
        ctx.restore();
      }
      if (lane.target) { ctx.strokeStyle = colours.ink3; ctx.lineWidth = 1.25; line(ctx, rows, x, lane.target, view, width, y); }
      ctx.strokeStyle = colours[lane.colour]; ctx.lineWidth = 2;
      line(ctx, rows, x, lane.id, view, width, y);
    }, top, plot);
    // The cursor, in the lane and not through its name and value, then its dot whole at the edge.
    for (const [where, colour] of /** @type {[number|null, string][]} */ ([[marks.a, colours.inkSoft], [marks.b, colours.inkSoft], [at ? at[x] : null, colours.ink]])) {
      if (where == null) continue;
      const px = Math.round(pxAt(where, width, view)) + 0.5;
      if (px < LANE.left - 1 || px > right + 1) continue;
      ctx.strokeStyle = colour; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + plot); ctx.stroke();
    }
    if (at && Number.isFinite(v) && at[x] >= view[0] && at[x] <= view[1]) {
      ctx.fillStyle = colours[lane.colour]; ctx.strokeStyle = colours.well; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pxAt(at[x], width, view), y(v), 4, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
    }
  });

  const foot = height - LANE.axis;
  ctx.font = `10px ${font}`; ctx.fillStyle = colours.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of ticks) { const px = pxAt(t, width, view); if (px > LANE.left + 6 && px < right - 34) ctx.fillText(x === 'rpm' ? t.toLocaleString('en-US') : String(t), px, foot + 10); }
  ctx.textAlign = 'right'; ctx.fillText(x === 'rpm' ? 'rpm' : 's', right, foot + 10);

  for (const [where, name] of /** @type {[number|null, string][]} */ ([[marks.a, 'A'], [marks.b, 'B']])) {
    if (where == null) continue;
    const px = Math.round(pxAt(where, width, view)) + 0.5;
    if (px < LANE.left - 1 || px > right + 1) continue;
    ctx.fillStyle = colours.inkSoft; ctx.fillRect(px - 7, foot + 2, 14, 14);
    ctx.fillStyle = colours.well2; ctx.font = `700 10px ${font}`; ctx.textAlign = 'center'; ctx.fillText(name, px, foot + 9.5);
  }
}
