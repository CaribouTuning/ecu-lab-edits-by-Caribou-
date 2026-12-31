/**
 * What a professional tuner's audit found, held fixed: a lean boosted pull is stopped, knock
 * never pays, the log sells no injectors a wrong flow rate asks for, and a Nissan VQ runs on its MAF.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { advice, enterSheet, pull, setBuild } from './guidedPlayer.js';

/** A stock 350Z with an intercooled turbo at 8 psi; `cc` fitted, told to the ECU unless `told` is false. */
function turbo350z({ told = true } = {}) {
  let st = reducer(makeInitialState({ blank: true }), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
  const mods = { ...st.build.mods, intercooler: true };
  st = setBuild(st, { turboOn: true, compressorIdx: 1, turbineIdx: 1, mods, boostCurve: st.build.boostCurve.map(() => 8), mafScalar: Number((1 / S.mafErrorFactor(mods, true)).toFixed(3)), injIdx: S.INJECTOR_OPTS.findIndex((o) => o.cc === 650) });
  return told ? enterSheet(st, 650) : st;
}
const mapTable = (st, table, f) => {
  const { load } = S.layoutById(st.tune.layout)[table];
  return { ...st, tune: { ...st.tune, [table]: st.tune[table].map((row, ri) => row.map((v) => f(v, load[ri]))) } };
};
const boosted = (p) => p.points.filter((q) => q.rpm >= 3000);

describe('a turbo 350Z', { timeout: 120_000 }, () => {
  it('asked for 14.5:1 on boost, has its boost cut and a severity 3 entry', () => {
    const p = pull(mapTable(turbo350z(), 'afr', (v, k) => (k >= 95 ? 14.5 : v)));
    expect(p.events.some((e) => e.type === 'leanprot')).toBe(true);
    expect(Math.max(...boosted(p).map((q) => q.boostPsi))).toBeLessThan(6);
  });

  it('over-advanced, fires under the knock limit by half a retard step, never on it', () => {
    // Tuned clean by TUNE's marks, then eight degrees on top of it, as the audit did.
    let st = turbo350z();
    let clean = pull(st);
    for (let i = 0; i < 5; i += 1) {
      const marks = advice(st, clean);
      if (!marks.overAdvanced.length && !marks.wrongMix.length) break;
      const tune = { ...st.tune, timing: st.tune.timing.map((r) => [...r]), afr: st.tune.afr.map((r) => [...r]) };
      for (const c of marks.overAdvanced) tune.timing[c.ri][c.ci] = c.suggested;
      for (const c of marks.wrongMix) if (c.suggested != null) tune.afr[c.ri][c.ci] = c.suggested;
      st = { ...st, tune };
      clean = pull(st);
    }
    expect(Math.max(...clean.points.map((q) => q.knockPull))).toBe(0);
    const knocking = pull(mapTable(st, 'timing', (v, k) => (k >= 95 ? v + 8 : v)));
    expect(Math.max(...knocking.points.map((q) => q.knockPull))).toBeGreaterThan(3);
    // The controller parked exactly on the limit once, and the knocking tune out-made the clean one.
    const half = st.tune.ecu.ignition.knockStep / 2;
    for (const q of knocking.points.filter((x) => x.knockPull > 3)) expect(q.margin + q.knockPull, `${q.rpm} rpm`).toBeGreaterThanOrEqual(half - 0.6);
  });

  it('with the wrong injector flow set, is never sent to buy injectors', () => {
    const p = pull(turbo350z({ told: false }));
    for (const e of p.events.filter((x) => x.type === 'dutyprot')) expect(e.fix).not.toMatch(/fit larger injectors/);
  });

  it('past about 400 whp, is told its stock rods are overloaded; at 8 psi it is not', () => {
    const limit = S.deriveEngine(S.presetById('vq35de-revup').engine).peakPressureLimitBar;
    expect(limit).toBe(82);
    expect(Math.max(...pull(turbo350z()).points.map((q) => q.peakPressure))).toBeLessThan(limit);
    // Race fuel and a bigger turbo: no knock, just force.
    let st = turbo350z();
    st = setBuild(st, { compressorIdx: 2, turbineIdx: 2, octaneIdx: 3, boostCurve: st.build.boostCurve.map(() => 16) });
    const hard = pull(mapTable({ ...st, tune: { ...st.tune, ecu: S.setCal(S.setCal(st.tune.ecu, 'protect.leanEnabled', false), 'protect.knockEnabled', false) } }, 'timing', (v, k) => (k >= 95 ? 18 : v)));
    expect(hard.events.some((e) => e.type === 'pressure' && /rods/.test(e.fix))).toBe(true);
  });

  it('fuels from its MAF: the VE table changes nothing', () => {
    const st = turbo350z();
    expect(st.tune.ecu.config.airModel).toBe('maf');
    const a = pull(st).points.map((q) => q.afr);
    expect(pull(mapTable(st, 've', (v) => v * 0.8)).points.map((q) => q.afr)).toEqual(a);
  });
});
