/**
 * What the second tuner's review found: a turbo far too big for the engine made full boost at
 * 1500 RPM, past its compressor's surge line, and said nothing; a dead sensor halved the power
 * and still scored "Dialed In"; and a target far from best power cost nothing.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { pull, setCal } from './guidedPlayer.js';

const preset = (id) => reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById(id)) });
const sized = (st, idx) => ({ ...st, build: { ...st.build, compressorIdx: idx, turbineIdx: idx } });
const boostAt = (p, rpm) => p.points.find((q) => q.rpm === rpm).boostPsi;
const types = (p) => p.events.map((e) => e.type);
const faulted = (st, faults) => ({ ...st, session: { ...st.session, faults } });

describe('surge', () => {
  it('holds a big compressor back at low speed, and says which part and which target', () => {
    const st = preset('ej257'); const stock = pull(st);
    // The compressor alone: a Large turbine to go with it cannot drive it as far as its surge line.
    const big = pull({ ...st, build: { ...st.build, compressorIdx: 2 } });
    expect(types(stock)).not.toContain('surge');
    expect(boostAt(big, 1500)).toBeLessThan(boostAt(stock, 1500) - 2);
    const e = big.events.find((x) => x.type === 'surge');
    expect(e.fix).toMatch(/smaller compressor/);
    expect(e.fix).toMatch(/TUNE → BOOST/);
    // Never past the line, and never told to go bigger still where it is.
    expect(big.points.filter((q) => q.surgeLimited).every((q) => q.boostPsi < q.boostTarget)).toBe(true);
  }, 120000);
  it('never makes less for being asked for more', () => {
    const st = sized(preset('ej257'), 2);
    const more = { ...st, build: { ...st.build, boostCurve: st.build.boostCurve.map((b) => b + 6) } };
    expect(boostAt(pull(more), 1500)).toBeGreaterThanOrEqual(boostAt(pull(st), 1500) - 0.05);
  }, 120000);
  it('is on no factory turbo engine', () => {
    for (const id of ['fa20dit', 'rb26dett', '2jz-gte']) expect(types(pull(preset(id)))).not.toContain('surge');
  }, 120000);
});

describe('a failed sensor', () => {
  it('is named with its code and its limp mode, never blamed on the torque limit', () => {
    const p = pull(faulted(preset('ej257'), { map: 'open' }));
    const e = p.events.find((x) => x.type === 'sensor');
    expect(e.msg).toMatch(/MAP sensor failed \(P0108\).*limp mode/);
    expect(types(p)).not.toContain('torquelimit');
    expect(S.computeTuningScore(p).score).toBeLessThanOrEqual(70);
  }, 120000);
  it('is named on an engine with no boost to give up, too', () => {
    const p = pull(faulted(preset('vq35de'), { iat: 'short' }));
    expect(p.events.find((x) => x.type === 'sensor').msg).toMatch(/^Intake air temperature sensor failed \(P0112\): limp mode/);
  }, 120000);
  it('holds the throttle and the revs in limp mode, as LIVE does, whichever sensor it needs is gone', () => {
    for (const sensor of ['map', 'tps']) {
      const p = pull(faulted(preset('vq35de'), { [sensor]: 'open' }));
      expect(p.peakHp).toBeLessThan(0.6 * pull(preset('vq35de')).peakHp);
      expect(p.points.filter((q) => q.rpm > 3600).every((q) => q.cutPct === 100)).toBe(true);
    }
  }, 120000);
  it('is the only thing to fix: no other entry asks for a new sensor, a scaling or a table', () => {
    for (const id of ['ej257', 'ls1']) {
      const p = pull(faulted(preset(id), { map: 'open' }));
      expect(types(p)).toContain('sensor');
      for (const t of ['mapsensor', 'tempsensor', 'egtprot', 'trims', 'missedmix', 'rich']) expect(types(p)).not.toContain(t);
    }
  }, 120000);
  it('costs points for the sensor, never for the fuel or spark table', () => {
    for (const id of ['ej257', 'ls1', 'vq35de']) for (const sensor of ['ect', 'tps', 'iat']) {
      const { deductions } = S.computeTuningScore(pull(faulted(preset(id), { [sensor]: 'open' })));
      expect(deductions.join(' '), `${id} ${sensor}`).toMatch(/sensor failed/);
      expect(deductions.join(' '), `${id} ${sensor}`).not.toMatch(/TUNE → (FUEL|SPARK)/);
    }
  }, 120000);
  it('that reads high is named as the sensor, not its scaling', () => {
    const e = pull(faulted(preset('ej257'), { map: 'bias' })).events.find((x) => x.type === 'mapsensor');
    expect(e.msg).toMatch(/reading high/);
    expect(e.fix).toMatch(/Key on, engine off/);
  }, 120000);
});

describe('a soft rev limiter', () => {
  // It cuts a share of the cylinders on the way to the limit, and their air passes the wideband
  // unburned: read as lean, the log told the player to change a wideband scaling that was right.
  it('is not taken for a lean engine or a wrong wideband', () => {
    const st = preset('ej257');
    const p = pull(setCal(st, 'limiter.softWindowRpm', 500));
    expect(p.points.some((q) => q.cutPct > 0)).toBe(true);
    expect(types(p)).not.toContain('leanprot');
    expect(p.points.some((q) => (q.protect ?? []).includes('lean'))).toBe(false);
    expect(S.computeTuningScore(p).score).toBeGreaterThanOrEqual(90);
  }, 120000);
});

describe('the full-throttle target on an engine with no boost', () => {
  const at = (st, afr) => ({ ...st, tune: { ...st.tune, afr: st.tune.afr.map((r) => r.map(() => afr)) } });
  it('costs points far lean or far rich of best power, and none on the factory map', () => {
    const st = preset('ls1');
    expect(S.computeTuningScore(pull(st)).deductions.join(' ')).not.toMatch(/AFR target averages/);
    const lean = S.computeTuningScore(pull(at(st, 14.7))); const rich = S.computeTuningScore(pull(at(st, 11)));
    expect(lean.score).toBeLessThan(90);
    expect(lean.deductions.join(' ')).toMatch(/leaner than best power/);
    expect(rich.score).toBeLessThan(95);
    expect(rich.deductions.join(' ')).toMatch(/richer than best power/);
    // Lean low down does not hide rich at the top.
    const ax = S.layoutById(st.tune.layout).afr;
    const both = { ...st, tune: { ...st.tune, afr: st.tune.afr.map((r) => r.map((_, ci) => (ax.rpm[ci] < 3500 ? 14.3 : 11))) } };
    expect(S.computeTuningScore(pull(both)).deductions.join(' ')).toMatch(/AFR target averages/);
  }, 120000);
});
