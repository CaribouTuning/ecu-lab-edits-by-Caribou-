/** The log as the viewer reads it: its channels, its events, and what a cursor or a window reads. */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { drawTraces, eventSpans, laneRange, niceTicks, stackHeight, xAt } from '../src/ui/components/datalog/traceCanvas.js';

import { makeEngine, runLive } from './ecuHarness.js';
import { seedRandomPerTest } from './seededRandom.js';

seedRandomPerTest();

/** @param {number} t @param {any} [o] @returns {any} */
const row = (t, o = {}) => ({ t, running: true, rpm: 3000, sMap: 95, sLambda: 0.85, lambdaTarget: 0.85, knockRetard: 0, cut: 0, misfire: 0, protect: [], ...o });
/** @param {number} n @param {(i: number) => any} [f] */
const rowsOf = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => row(i * 0.05, f(i)));

describe('channels', () => {
  it('a new channel in the logger\'s list shows up with no entry in the viewer', () => {
    S.LOG_CHANNELS.push({ id: 'mafVolts', label: 'MAF voltage', unit: 'V' });
    try {
      const log = S.liveDatalog(rowsOf(4, () => ({ mafVolts: 2.1 })));
      expect(log.channels.find((c) => c.id === 'mafVolts')).toMatchObject({ label: 'MAF voltage', unit: 'V', group: 'air' });
    } finally { S.LOG_CHANNELS.pop(); }
  });

  it('offers every listed channel an engine logs, and none it does not', () => {
    const { rows } = runLive(makeEngine(), { seconds: 2, coolantC: 90 });
    const ids = S.liveDatalog(rows).channels.map((c) => c.id);
    for (const c of S.LOG_CHANNELS) {
      if (c.id === 't') continue;
      expect(ids.includes(c.id), c.id).toBe(rows.some((r) => Number.isFinite(r[c.id])));
    }
    expect(ids).not.toContain('t');
  });

  it('knock logged cylinder by cylinder is named, and the ones that knocked lead the Knock preset', () => {
    const cyl = Object.fromEntries([1, 2, 3, 4, 5, 6, 10].flatMap((n) => [[`kr${n}`, n === 5 || n === 10 ? 3 : 0], [`kv${n}`, 0.4]]));
    const log = S.liveDatalog(rowsOf(4, () => ({ ...cyl, timing: 20, knockV: 0.5, knockCount: 1, iat: 40, knockRetard: 3 })));
    expect(log.channels.find((c) => c.id === 'kr10')).toMatchObject({ label: 'Knock retard, cyl 10', unit: '°', group: 'spark' });
    const picked = S.presetChannels(S.LOG_PRESETS.find((p) => p.id === 'knock'), log);
    expect(picked).toEqual(['rpm', 'sMap', 'timing', 'knockRetard', 'kr5', 'kr10', 'knockV', 'knockCount']);
    expect(picked.length).toBeLessThanOrEqual(S.MAX_TRACES);
  });

  it('a preset gives no lane to a turbo the engine has not got', () => {
    const boost = S.LOG_PRESETS.find((p) => p.id === 'boost');
    const na = S.presetChannels(boost, S.liveDatalog(rowsOf(5, () => ({ boost: 0, wgDuty: 0, throttle: 50 }))));
    expect(na).toEqual(expect.arrayContaining(['sMap']));
    expect(na).not.toContain('wgDuty');
    expect(S.presetChannels(boost, S.liveDatalog(rowsOf(5, (i) => ({ boost: i, wgDuty: 30 }))))).toEqual(expect.arrayContaining(['boost', 'wgDuty']));
  });

  it('a preset takes what a file has in a channel\'s place', () => {
    const log = { name: '', x: /** @type {'t'} */ ('t'), rows: [], events: [], channels: ['rpm', 'tps', 'sMap'].map((id) => ({ id, label: id, unit: '', group: /** @type {'air'} */ ('air') })) };
    expect(S.presetChannels(S.LOG_PRESETS.find((p) => p.id === 'boost'), log)).toEqual(['rpm', 'tps', 'sMap']);
  });

  it('a pull and the stand keep their torques apart: at the wheels in lb-ft, at the crank in Nm', () => {
    const log = S.pullDatalog(makeEngine().pull(100).points);
    expect(log.x).toBe('rpm');
    const ids = log.channels.map((c) => c.id);
    expect(ids).toContain('torqueLbft');
    expect(ids).not.toContain('torque');
    expect(ids).not.toContain('rpm');
    for (const id of ['hp', 'sMap', 'sLambda', 'fuelErr', 'timing', 'duty']) expect(ids).toContain(id);
  });
});

describe('the fuel error on a row', () => {
  it('is the wideband against the target of the moment that made the exhaust', () => {
    // The target steps rich at row 10; the sensor sees it four rows later.
    const rows = rowsOf(20, (i) => ({ o2DelayS: 0.2, lambdaTarget: i >= 10 ? 0.8 : 1, sLambda: i >= 14 ? 0.8 : 1 }));
    const errs = S.liveDatalog(rows).rows.slice(4).map((r) => r.fuelErr);
    expect(errs.every((e) => e === 0)).toBe(true);
    // Read against its own row's target, the step alone would be 25% lean.
    expect(S.liveDatalog(rows.map(({ o2DelayS: _d, ...r }) => r)).rows[11].fuelErr).toBeCloseTo(25, 6);
  });

  it('reads a row once: the next tick works out only the newest', () => {
    const rows = rowsOf(50);
    const a = S.liveDatalog(rows).rows;
    const b = S.liveDatalog([...rows.slice(1), row(2.5)]).rows;
    expect(b[0]).toBe(a[1]);
    expect(b.length).toBe(50);
  });
});

describe('events', () => {
  it('names knock, lean under load, protections, cuts and misfires where they happened', () => {
    const rows = rowsOf(200, (i) => ({
      knockRetard: i >= 20 && i < 25 ? 2 + (i === 22 ? 1.5 : 0) : 0,
      sLambda: i >= 60 && i < 70 ? 0.95 : 0.85,
      protect: i >= 100 && i < 110 ? ['egt'] : [],
      misfire: i === 150 ? 12 : 0,
    }));
    const { events } = S.liveDatalog(rows);
    expect(events.map((e) => e.kind)).toEqual(['knock', 'lean', 'protection', 'misfire']);
    expect(events[0]).toMatchObject({ from: 1, label: 'Knock control pulled 3.5°', tone: 'danger' });
    expect(events[0].to).toBeCloseTo(1.2, 9);
    expect(events[1].label).toMatch(/12% off target/);
  });

  it('a limiter\'s cut is the limiter\'s, and a lifted throttle\'s is the overrun, not a fault', () => {
    const rows = rowsOf(200, (i) => ({
      pedal: i >= 100 ? 0 : 100, cut: (i >= 20 && i < 40) || i >= 110 ? 100 : 0, misfire: i >= 20 && i < 40 ? 100 : 0,
      protect: i >= 20 && i < 40 ? ['limiter'] : [], sLambda: 0.85,
    }));
    expect(S.liveDatalog(rows).events.map((e) => [e.label, e.tone])).toEqual([['Protection: limiter', 'warn'], ['Fuel cut on the overrun', 'quiet']]);
  });

  it('two of a tone at once are shaded once', () => {
    const e = (from, to, tone) => ({ kind: 'x', label: '', from, to, tone });
    expect(eventSpans([e(4, 6, 'warn'), e(1, 3, 'warn'), e(2, 5, 'warn'), e(2, 3, 'danger')])).toEqual([{ tone: 'warn', from: 1, to: 6 }, { tone: 'danger', from: 2, to: 3 }]);
  });

  it('a gap shorter than the eye is one event, and a fuel cut\'s air is not a lean', () => {
    const rows = rowsOf(100, (i) => ({ knockRetard: i === 10 || i === 14 ? 1 : 0, cut: i >= 50 && i < 60 ? 100 : 0, sLambda: i >= 50 && i < 63 ? 1.6 : 0.85 }));
    expect(S.liveDatalog(rows).events.map((e) => e.kind)).toEqual(['knock', 'cut']);
    // At light load the trims are working: not an event.
    expect(S.liveDatalog(rowsOf(50, () => ({ sMap: 40, sLambda: 1 }))).events).toEqual([]);
  });
});

describe('what the cursor and the markers read', () => {
  const rows = [{ t: 0, v: 0 }, { t: 1, v: 10 }, { t: 2, v: 10 }, { t: 2.1, v: 40 }, { t: 10, v: 40 }];
  it('the nearest row', () => {
    expect([-5, 0.4, 0.6, 2.04, 2.06, 99].map((x) => S.nearestRow(rows, 't', x))).toEqual([0, 0, 1, 2, 3, 4]);
    expect(S.nearestRow([{ t: 3 }], 't', 0)).toBe(0);
  });
  it('averages over time, not over rows, and stops at the markers', () => {
    const all = S.windowStats(rows, 't', 'v', 0, 10);
    expect([all.min, all.max]).toEqual([0, 40]);
    expect(all.mean).toBeCloseTo((5 + 10 + 2.5 + 316) / 10, 9);
    expect(S.windowStats(rows, 't', 'v', 1, 2)).toEqual({ min: 10, mean: 10, max: 10 });
    expect(S.windowStats(rows, 't', 'v', 3, 4)).toBeNull();
    expect(S.windowStats(rows, 't', 'nothing', 0, 10)).toBeNull();
  });
});

describe('the drawing\'s sums', () => {
  it('ticks are round, and a pixel is a place on the axis', () => {
    expect(niceTicks(1500, 6900, 6)).toEqual([2000, 3000, 4000, 5000, 6000]);
    expect(niceTicks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(niceTicks(2, 2, 5)).toEqual([]);
    expect(xAt(40, 400, [10, 20])).toBe(10);
    expect(xAt(392, 400, [10, 20])).toBe(20);
    expect(stackHeight(0, 54)).toBeLessThan(stackHeight(1, 54));
  });
  it('a one-row spike still shows with a whole long log in view, and a gap in a channel is a gap in its line', () => {
    const rows = Array.from({ length: 20000 }, (_, i) => ({ t: i * 0.05, v: i === 12345 ? 9 : 1, g: i > 5000 && i < 9000 ? null : 1 }));
    const drawn = [];
    const ctx = new Proxy(/** @type {any} */ ({}), { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : (...a) => { if (k === 'moveTo' || k === 'lineTo') drawn.push([k, ...a]); }), set: () => true });
    const lane = (id) => ({ id, label: id, unit: '', colour: 'fuel', digits: 1, to: (v) => v });
    const draw = (id) => { drawn.length = 0; drawTraces(ctx, { width: 360, plot: 54, rows, x: 't', lanes: [lane(id)], view: [0, 999.95], at: null, marks: { a: null, b: null }, events: [], colours: {}, font: 'x', reference: null }); return drawn.filter(([, px]) => px > 40); };
    const top = Math.min(...draw('v').filter(([k]) => k === 'lineTo').map(([, , y]) => y));
    // The spike's column reaches the top of its lane; the picture has columns, not rows.
    expect(top).toBeLessThan(18 + 54 * 0.1);
    expect(drawn.length).toBeLessThan(3000);
    const jump = draw('g').filter(([k, px]) => k === 'moveTo' && px > 41 && Number.isInteger(px * 2));
    expect(jump.some(([, px]) => Math.abs(px - (40 + (450 / 999.95) * 312)) < 1.5)).toBe(true);
  });

  it('a flat trace is drawn flat: its scale is a few of its last digits, not none', () => {
    const flat = [{ t: 0, v: 14 }, { t: 1, v: 14.1 }];
    const [lo, hi] = laneRange(flat, 't', [0, 1], ['v'], 1);
    expect(hi - lo).toBeGreaterThan(0.4);
    expect(laneRange(flat, 't', [0, 1], ['other'], 1)).toBeNull();
  });
});
