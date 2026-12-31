/**
 * What the final tuner's review found: full boost at 14.7:1 scored a perfect tune on every
 * direct-injected turbo engine, a lean pull from any other cause still read "Dialed In", and a
 * pump that ran out was blamed on the VE table.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { advice, pull } from './guidedPlayer.js';

const preset = (id) => reducer(makeInitialState(), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById(id)) });
const at147 = (st) => ({ ...st, tune: { ...st.tune, afr: st.tune.afr.map((r) => r.map(() => 14.7)) } });
const wearOf = (p) => p.wear.valve + p.wear.piston;

describe('lean on boost is never a good tune', () => {
  for (const id of ['fa20dit', 'audi-25-tfsi', 'ej257']) {
    it(`${id}: its own map is clean, the same map at 14.7:1 is not`, () => {
      const st = preset(id); const stock = pull(st);
      expect(stock.points.some((p) => p.leanBoostBy > 0)).toBe(false);
      expect(advice(st, stock).wrongMix).toEqual([]);
      // With the lean protection off, as many a cheap tune is left: with it on, the boost is cut first.
      const at = at147(st); const lean = { ...at, tune: { ...at.tune, ecu: S.setCal(at.tune.ecu, 'protect.leanEnabled', false) } }; const p = pull(lean);
      expect(p.events.some((e) => e.type === 'lean')).toBe(true);
      expect(S.computeTuningScore(p).score).toBeLessThan(75);
      expect(advice(lean, p).wrongMix.length).toBeGreaterThan(10);
      expect(wearOf(p)).toBeGreaterThan(1);
    }, 120000);
  }
  it('leaves the B58 the 14.7:1 BMW maps it to', () => {
    const st = preset('b58-m0'); const p = pull(st);
    expect(Math.max(...p.points.map((q) => q.afr))).toBeGreaterThan(14.5);
    expect(p.points.some((q) => q.leanBoostBy > 0)).toBe(false);
    expect(advice(st, p).wrongMix).toEqual([]);
  }, 120000);
  it('caps the score whatever made it lean', () => {
    const st = preset('ej257');
    const p = pull({ ...st, build: { ...st.build, mafScalar: st.build.mafScalar * 0.88 } });
    expect(S.computeTuningScore(p).score).toBeLessThan(75);
    expect(S.computeTuningScore(p).deductions.join(' ')).toMatch(/Lean on boost/);
  }, 120000);
});

describe('a fuel pump that runs out', () => {
  it('is named, and neither the VE table nor more base pressure is', () => {
    const p = pull(reducer(preset('m177'), { type: ACTIONS.SET_BUILD_FIELD, field: 'octaneIdx', value: 3 }));
    const fuel = p.events.filter((e) => ['rail', 'leanprot'].includes(e.type));
    expect(fuel.length).toBeGreaterThan(0);
    for (const e of fuel) { expect(e.fix).toMatch(/higher-flow fuel pump/); expect(e.fix).not.toMatch(/raise the VE cells|raise base fuel pressure/); }
  }, 120000);
});
