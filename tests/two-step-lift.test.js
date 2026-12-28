import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';

/** The same engine with its small lobes locked out. */
const fullOnly = (id) => {
  const r = S.buildRig({ preset: id });
  r.cal.vvt.lobes = { ...r.cal.vvt.lobes, switchKpa: { x: [1000, 7000], z: [0, 0] } };
  return r;
};
const at = (pull, rpm) => pull.points.find((p) => p.rpm === rpm);
const TWO_STEP = ['9a2-carrera', 'audi-25-tfsi'];

describe('two-step cam lobes', () => {
  it.each(TWO_STEP)('%s: a full-throttle pull never leaves the full lobes', (id) => {
    expect(S.buildRig({ preset: id }).pull(100).points).toEqual(fullOnly(id).pull(100).points);
  });

  it.each(TWO_STEP)('%s: the small lobes run the mixture the table asks for, without knock', (id) => {
    const p = at(S.buildRig({ preset: id }).pull(15), 2500);
    expect(Math.abs(p.lambda - 1)).toBeLessThan(0.02);
    expect(p.knockPull).toBe(0);
  });

  it('the RS 3 burns less for its torque at light load on the short exhaust lobe, not more', () => {
    const [two, full] = [S.buildRig({ preset: 'audi-25-tfsi' }), fullOnly('audi-25-tfsi')].map((r) => at(r.pull(15), 2500));
    expect(two.bsfc / full.bsfc).toBeLessThan(0.97);
    expect(two.bsfc / full.bsfc).toBeGreaterThan(0.85);
  });

  it('switches with room between, so a cruise near the line does not go back and forth', () => {
    const vvtCal = S.applyPreset(S.presetById('audi-25-tfsi')).ecu.vvt;
    const line = S.read1(vvtCal.lobes.switchKpa, 2500);
    expect(S.lobeTarget({ vvtCal, rpm: 2500, mapKpa: line + 1, now: 0 })).toBe(1);
    expect(S.lobeTarget({ vvtCal, rpm: 2500, mapKpa: line - 1, now: 0 })).toBe(0);
    // The full lobe carries that same air at another pressure (its VE is not the short lobe's).
    const same = (line + 1) * (1 + S.read2(vvtCal.lobes.lowVe, 2500, line) / 100);
    expect(S.lobeTarget({ vvtCal, rpm: 2500, mapKpa: same, now: 1 })).toBe(1);
    expect(S.lobeTarget({ vvtCal, rpm: 2500, mapKpa: 40, now: 1 })).toBe(0);
    // Audi's own chart: the long lobe always, past about 3750 RPM.
    expect(S.lobeTarget({ vvtCal, rpm: 4000, mapKpa: 30, now: 0 })).toBe(1);
  });

  it.each(TWO_STEP)('%s: another cam on BUILD changes the full lobes and leaves the small ones', (id) => {
    const p = S.presetById(id);
    const ve = (patch, x) => S.veAtPhase(S.veTruthByPhaseFor({ ...p.engine, ...patch }, p.mods, { turboOn: true, peakBoostPsi: 15 }), 2000, 100, 0, x);
    const bigger = { camDuration: p.engine.camDuration + 20 };
    // At low speed a longer cam costs filling; the small lobe hardly notices.
    expect(ve({}, 1) - ve(bigger, 1)).toBeGreaterThan(2);
    expect(Math.abs(ve(bigger, 0) - ve({}, 0))).toBeLessThan(1);
  });

  it('only an engine with two sets of lobes has the settings', () => {
    const with2 = S.ENGINE_PRESETS.filter((p) => S.ecuHardwareOf({ engineConfig: p.engine, octaneIdx: 0 }).lobes).map((p) => p.id);
    expect(with2).toEqual(TWO_STEP);
  });

  it('LIVE idles on the small lobes and logs which set is in', () => {
    const cfg = S.buildRig({ preset: 'audi-25-tfsi' }).liveCfg();
    let st = { ...S.makeLiveState(), cranking: true, coolantC: 88, oilC: 88, ecu: { ...S.makeEcuLiveState(), sEct: 88 } };
    for (let i = 0; i < 240; i += 1) st = S.liveStep(st, 0.05, { throttle: 0, load: 0 }, cfg);
    const seen = st.ecu.log.at(-1);
    expect(st.running).toBe(true);
    expect(Math.abs(seen.stft + seen.ltft)).toBeLessThan(6);
    expect(seen?.lobe).toBe(1);
  });
});
