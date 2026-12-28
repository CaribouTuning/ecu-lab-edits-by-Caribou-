/**
 * GM's high- and low-octane spark tables and the learned blend (src/sim/ecu/knockLearn.js).
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { sweepToCsv } from '../src/ui/components/dynoCsv.js';
import { makeEngine } from './ecuHarness.js';

const ON = { 'ignition.knockLearnEnabled': true };
const ls1 = (cal = {}) => makeEngine({ preset: 'ls1', cal });
/**
 * A pull with the main spark table moved by `add` degrees, from a learned value.
 * @param {any} eng
 * @param {{learn?: number, add?: number}} [opts]
 */
const pull = (eng, { learn, add = 0 } = {}) => {
  const a = eng.pullArgs();
  return S.simulateSweep({
    ...a, timing: a.timing.map((r) => r.map((v) => v + add)),
    ecu: { ...a.ecu, cond: { ...a.ecu.cond, ...(learn != null ? { knockLearn: learn } : {}) } },
  });
};
const note = (r) => r.events.find((e) => e.type === 'knocklearn');
const RUN = { knockRetardDeg: 0, rpm: 4000, mapKpa: 95, ectC: 90, iatC: 30, dt: 1 };

describe('the option', () => {
  it('is off in every factory calibration and changes nothing there', () => {
    const eng = ls1();
    expect(eng.cal.ignition.knockLearnEnabled).toBe(false);
    expect(pull(eng, { learn: 0.8, add: 8 })).toEqual(pull(eng, { add: 8 }));
  });

  it('is offered on the GM Gen III engines only, and runs on no other', () => {
    const gm = S.ENGINE_PRESETS.filter((p) => S.ecuHardwareOf({ originPresetId: p.id }).gmKnockLearn).map((p) => p.id);
    expect(gm.sort()).toEqual(['lm7', 'lq4', 'lr4', 'ls1', 'ls6']);
    expect(S.ecuHardwareOf({}).gmKnockLearn).toBe(false);
    const other = makeEngine({ preset: S.ENGINE_PRESETS.find((p) => !gm.includes(p.id)).id, cal: ON });
    const r = pull(other, { learn: 0.8 });
    expect(r.knockLearn).toBeUndefined();
    expect(r).toEqual(pull(other));
  });

  it('leaves TUNE judging the table as typed: a pull carrying no learned value does not blend', () => {
    expect(pull(ls1(ON), { add: 8 }).points).toEqual(pull(ls1(), { add: 8 }).points);
  });

  it('loads a calibration saved before it existed, switched off', () => {
    const old = JSON.parse(JSON.stringify(ls1().cal));
    delete old.ignition.knockLearnEnabled;
    delete old.ignition.lowOctaneDrop;
    const up = S.upgradeEcuCalibration(old);
    expect(up.ignition.knockLearnEnabled).toBe(false);
    expect(up.ignition.lowOctaneDrop.z.flat().every((v) => v >= 0)).toBe(true);
    // Read before it is upgraded, it still runs.
    const a = ls1().pullArgs();
    expect(S.simulateSweep({ ...a, ecu: { ...a.ecu, cal: old } }).peakHp).toBeGreaterThan(0);
  });
});

describe('the learned value', () => {
  it('moves to the low-octane table on knock and back, more slowly, without it', () => {
    const down = S.stepKnockLearn(0.5, { ...RUN, knockRetardDeg: 5 }) - 0.5;
    const back = 0.5 - S.stepKnockLearn(0.5, RUN);
    expect(down).toBeGreaterThan(back);
    expect(back).toBeGreaterThan(0);
  });

  it('holds for small retard, and outside the learning window', () => {
    for (const at of [{ knockRetardDeg: 1 }, { knockRetardDeg: 16 }, { mapKpa: 40 }, { rpm: 6300 }, { ectC: 40 }]) {
      expect(S.stepKnockLearn(0.5, { ...RUN, ...at })).toBe(0.5);
    }
  });

  it('stays between the two tables', () => {
    expect(S.stepKnockLearn(0.99, { ...RUN, knockRetardDeg: 5, dt: 60 })).toBe(1);
    expect(S.stepKnockLearn(0.01, { ...RUN, dt: 60 })).toBe(0);
  });
});

describe('a pull', () => {
  const eng = ls1(ON);
  const knocking = pull(eng, { learn: 0, add: 8 });

  it('learns down when it knocks, and takes that out of the spark commanded', () => {
    expect(knocking.knockLearn).toBeGreaterThan(0.02);
    const typed = pull(eng, { add: 8 });
    const cut = knocking.points.map((p, i) => typed.points[i].commandedTiming - p.commandedTiming);
    expect(Math.max(...cut)).toBeGreaterThan(0.2);
    knocking.points.forEach((p, i) => expect(cut[i]).toBeCloseTo(p.learnDeg, 0));
  });

  it('carries it to the next pull, which runs less spark than typed, says why, and recovers', () => {
    const next = pull(eng, { learn: 0.6 });
    const clean = pull(eng, { learn: 0 });
    expect(next.points[10].commandedTiming).toBeLessThan(clean.points[10].commandedTiming - 2);
    expect(next.points[10].breakdown.timing.some((s) => /Knock learn \(\d+% to low octane\)/.test(s.label))).toBe(true);
    expect(next.knockLearn).toBeLessThan(0.6);
    expect(next.knockLearn).toBeGreaterThan(0.2);
    const e = note(next);
    expect(e.msg).toMatch(/out of your spark table/);
    expect(e.cause).toMatch(/low-octane/);
    expect(e.fix).toMatch(/Reset knock learn/);
    expect(e.note).toBe(true);
    expect(note(clean)).toBeUndefined();
    expect(sweepToCsv(next.points).split('\n')[0]).toMatch(/knock_learn_pct,knock_learn_deg$/);
    expect(sweepToCsv(pull(ls1()).points).split('\n')[0]).not.toMatch(/knock_learn/);
  });

  it('commands no more spark than the main table at any learned value', () => {
    const main = pull(eng);
    for (const learn of [0, 0.3, 1]) pull(eng, { learn }).points.forEach((p, i) => expect(p.commandedTiming).toBeLessThanOrEqual(main.points[i].commandedTiming));
  });
});

describe('the store', () => {
  const bank = (state, knockLearn) => reducer(state, {
    type: ACTIONS.BANK_PULL, pullScore: 1, scores: {}, run: { id: 'x' },
    result: { wear: { piston: 0, bearing: 0, valve: 0 }, ...(knockLearn != null ? { knockLearn } : {}) },
  });

  it('keeps it between pulls until it is reset or another engine is loaded', () => {
    let s = bank(makeInitialState(), 0.4);
    expect(s.session.knockLearn).toBe(0.4);
    s = bank(s);
    expect(s.session.knockLearn).toBe(0.4);
    expect(reducer(s, { type: ACTIONS.SET_SESSION_FIELD, field: 'knockLearn', value: 0 }).session.knockLearn).toBe(0);
    expect(reducer(s, { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('ls1')) }).session.knockLearn).toBe(0);
  });
});

describe('LIVE', () => {
  it('runs on the same learned value and hands it back', () => {
    const eng = ls1(ON);
    const cfg = /** @type {any} */ (eng.liveCfg());
    cfg.ecu.knockLearn = 0.5;
    let s = { ...S.makeLiveState(), running: true, rpm: 3000, coolantC: 90, oilC: 90, ecu: { ...S.makeEcuLiveState(), sEct: 90 } };
    for (let i = 0; i < 20; i += 1) { s = S.liveStep(s, 0.05, { throttle: 100, load: 300 }, cfg); cfg.ecu.knockLearn = s.ecu.knockLearn; }
    const row = s.ecu.log[s.ecu.log.length - 1];
    expect(row.learnDeg).toBeGreaterThan(1);
    expect(s.ecu.knockLearn).not.toBe(0.5);
    expect(row.knockLearn).toBeCloseTo(s.ecu.knockLearn * 100, 0);
  });
});
