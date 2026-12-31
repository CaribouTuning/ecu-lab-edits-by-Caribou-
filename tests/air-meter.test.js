import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { buildRig } from '../src/sim/rig.js';

const P = 'vq35de-revup';
const hwOf = (maf) => ({ ...S.DEFAULT_ECU_HW.sensorHw, maf });
const buildOf = (maf, patch = {}) => ({ ...S.applyPreset(S.presetById(P)), originPresetId: P, sensorHw: hwOf(maf), ...patch });
const curveOf = (maf) => S.airMeterHw(buildOf(maf)).fitted.table;
const typesOf = (r) => r.events.map((e) => e.type);
const event = (r, type) => r.events.find((e) => e.type === type);
/** A pull's points without the meter's own channels and the breakdown. */
const bare = (r) => r.points.map(({ mafSig: _s, mafRead: _r, breakdown: _b, ...p }) => p);
/** The Rev-Up with a turbo and its fuel system big enough for it, on the factory air meter. */
const boosted = (maf, cal = {}, patch = {}) => buildRig({
  preset: P, cal,
  build: { sensorHw: hwOf(maf), turboOn: true, boostCurve: S.DEFAULT_BOOST.map(() => 16), mafScalar: 1.087, octaneIdx: 3, mods: { ...S.DEFAULT_MODS, intercooler: true }, turbineIdx: 2, compressorIdx: 2, injIdx: 6, ecuInjectorCc: S.INJECTOR_OPTS[6].cc, fuelSystem: { regulator: 'return', basePressureKpa: 300, pumpIdx: 3 }, ...patch },
});

describe('the air meter on a stock engine', () => {
  it.each([P, 'ls1', 'ej257'])('%s: a meter read with its own curve changes nothing at all', (preset) => {
    const old = buildRig({ preset }).pull();
    const now = buildRig({ preset, build: { sensorHw: hwOf('stock') } }).pull();
    expect(bare(now)).toEqual(bare(old));
    expect(now.points.every((p) => p.mafSig > 0 && !p.mafSat)).toBe(true);
  }, 120_000);

  it('a build with no meter modelled, as an old save has none, gains no channel and no ceiling', () => {
    const r = buildRig({ preset: P }).pull();
    expect(r.points.some((p) => 'mafSig' in p || 'mafSat' in p)).toBe(false);
    expect(S.ecuHardwareOf({ ...buildOf('stock'), sensorHw: { map: '3bar' } }).airMeter).toBeUndefined();
  });

  it('the factory meter has room for the coldest day, on every engine in the catalogue', () => {
    for (const p of S.ENGINE_PRESETS) {
      const m = S.factoryMeterOf({ ...p, engineConfig: p.engine, originPresetId: p.id });
      const psi = p.induction.turboOn ? p.induction.boost : null;
      const L = S.deriveEngine(p.engine).displacementL;
      const peak = Math.max(...S.CURVE_RPM.filter((r) => r <= p.engine.redline)
        .map((r) => L * (r / 120) * S.RHO_AIR * (psi ? (1 + (S.curveAt(psi, r) * S.PSI_TO_KPA) / S.BARO_KPA) * 0.8 : 1)));
      expect(m.full, p.id).toBeGreaterThan(peak * 1.15);
      // A curve that is not rising could not be read backwards.
      expect(m.table.z.every((z, i) => i === 0 || z >= m.table.z[i - 1]), p.id).toBe(true);
    }
  });
});

describe('what the meter does when the parts around it change', () => {
  it('runs out of range under boost, reads flat, and the log says a bigger one is the fix', () => {
    const r = boosted('stock').pull();
    const sat = r.points.filter((p) => p.mafSat);
    expect(sat.length).toBeGreaterThan(3);
    expect(new Set(sat.map((p) => p.mafSig)).size).toBe(1);
    // The more air goes past unseen, the leaner it runs.
    const [a, b] = [sat[0], sat.reduce((x, y) => (y.maf > x.maf ? y : x))];
    expect(b.trimPct).toBeLessThan(a.trimPct - 2);
    const e = event(r, 'mafsat');
    expect(e.msg).toContain('5.12 V');
    expect(e.fix).toMatch(/Rescaling cannot fix this/);
    expect(e.fix).toMatch(/BUILD → INDUCTION, fit a bigger air meter/);
    expect(e.fix).toMatch(/Speed-density/);
    expect(typesOf(r).filter((t) => t === 'mafsat')).toHaveLength(1);
  }, 60_000);

  it('a protection that takes the boost out does not hide why the engine went lean', () => {
    // Held to 15 psi with a hair trigger, the lean protection pulls the air back under the ceiling.
    const r = boosted('stock', { 'protect.leanLambda': 0.88, 'protect.boostCutPsi': 10, 'ignition.knockEnabled': false }).pull();
    const hidden = r.points.filter((p) => p.mafTrip && !p.mafSat);
    expect(hidden.length).toBeGreaterThan(2);
    const e = event(r, 'mafsat');
    expect(e.rpmEnd).toBeGreaterThanOrEqual(hidden[hidden.length - 1].rpm);
    expect(e.cause).toMatch(/took the boost out/);
    expect(event(r, 'leanprot').fix).not.toMatch(/raise the VE cells/);
  }, 60_000);

  it('the meter the log names clears it, once its curve is loaded', () => {
    const r = boosted('hfm82', { 'airflow.mafCurve': curveOf('hfm82') }, { mafScalar: 1 }).pull();
    expect(typesOf(r).filter((t) => t.startsWith('maf'))).toEqual([]);
    expect(Math.max(...r.points.map((p) => Math.abs(p.trimPct)))).toBeLessThan(0.5);
  }, 60_000);

  it('speed-density does not care that the meter is pegged', () => {
    const r = boosted('stock', { 'config.airModel': 'sd' }).pull();
    expect(r.points.some((p) => p.mafSat)).toBe(true);
    expect(typesOf(r)).not.toContain('mafsat');
  }, 60_000);

  it('a bigger tube read with the old curve runs lean by the ratio of the areas, and the curve cures it', () => {
    const rig = buildRig({ preset: P, build: { sensorHw: hwOf('hit76') } });
    const r = rig.pull();
    for (const p of r.points) expect(p.trimPct).toBeCloseTo(((66 / 76.2) ** 2 - 1) * 100, 0);
    expect(event(r, 'mafcurve').fix).toMatch(/press Load this meter's curve/);
    expect(typesOf(r)).not.toContain('maf');
    const miss = S.setupMismatches(rig.hw, rig.cal).find((m) => m.path === 'airflow.mafCurve');
    const cured = buildRig({ preset: P, build: { sensorHw: hwOf('hit76') }, cal: { 'airflow.mafCurve': miss.fix.value } });
    expect(typesOf(cured.pull()).filter((t) => t.startsWith('maf'))).toEqual([]);
    expect(S.setupMismatches(cured.hw, cured.cal)).toEqual([]);
  });

  it('a bolt-on intake reads low everywhere, a little less so at a trickle, and is still the scalar\'s to fix', () => {
    const r = buildRig({ preset: P, build: { sensorHw: hwOf('stock'), mods: { ...S.DEFAULT_MODS, intake: true } } }).pull();
    expect(r.points[0].trimPct).toBeGreaterThan(r.points[r.points.length - 1].trimPct + 1);
    expect(event(r, 'maf').fix).toMatch(/raise the MAF scalar from 1\.00 to about 1\.1/);
    expect(typesOf(r)).not.toContain('mafcurve');
  });

  it('a long cam makes it count air twice at low speed on an open throttle only', () => {
    const cam = { ...S.applyPreset(S.presetById(P)).engineConfig, camDuration: 270, exhaustCamDuration: 270, runnerMm: 300 };
    const rig = buildRig({ preset: P, build: { sensorHw: hwOf('stock'), engineConfig: cam } });
    const r = rig.pull();
    expect(r.points[0].mafRevPct).toBeGreaterThan(3);
    expect(r.points[r.points.length - 1].mafRevPct ?? 0).toBeLessThan(1);
    expect(event(r, 'mafrev').cause).toMatch(/counts that charge/);
    const shut = rig.pull(30);
    expect(shut.points[shut.points.length - 1].mafRevPct ?? 0).toBeLessThan(0.1);
  }, 60_000);
});

describe('correcting the curve by volts', () => {
  const good = curveOf('stock');
  const bent = { x: good.x, z: good.z.map((z, i) => (good.x[i] >= 3 && good.x[i] <= 4 ? Math.round(z * 90) / 100 : z)) };

  it('the log names the volts where the curve is off, not the scalar', () => {
    const e = event(buildRig({ preset: P, build: { sensorHw: hwOf('stock') }, cal: { 'airflow.mafCurve': bent } }).pull(), 'mafcurve');
    const [, lo, hi] = /from ([\d.]+) V to ([\d.]+) V/.exec(e.msg);
    expect(Number(lo)).toBeGreaterThan(2.85);
    expect(Number(hi)).toBeLessThan(4.15);
    expect(e.fix).toMatch(/raise the MAF curve/);
  });

  it.each(['blend', 'maf'])('one log puts it back, on the %s strategy, and leaves what it never ran alone', (airModel) => {
    const cal = { 'airflow.mafCurve': bent, 'config.airModel': airModel };
    const r = buildRig({ preset: P, build: { sensorHw: hwOf('stock') }, cal }).pull();
    const fix = S.mafCurveCorrections(r.points, [], bent, airModel);
    expect(fix.points).toBeGreaterThan(8);
    expect(fix.curve.z[0]).toBe(bent.z[0]);
    expect(fix.curve.z[63]).toBe(bent.z[63]);
    const again = buildRig({ preset: P, build: { sensorHw: hwOf('stock') }, cal: { ...cal, 'airflow.mafCurve': fix.curve } }).pull();
    expect(Math.max(...again.points.map((p) => Math.abs(p.trimPct)))).toBeLessThan(3.5);
    expect(typesOf(again).filter((t) => t === 'mafcurve')).toEqual([]);
    // Pressed twice on the same log, it moves nothing the second time.
    expect(S.mafCurveCorrections(r.points, [], fix.curve, airModel).worstPct).toBeLessThan(3.5);
  });

  it('learns nothing from a pegged meter', () => {
    const r = boosted('stock').pull();
    const fix = S.mafCurveCorrections(r.points.filter((p) => p.mafSat), [], good);
    expect(fix.points).toBe(0);
    expect(fix.saturated).toBeGreaterThan(3);
  }, 60_000);
});

describe('a saved calibration', () => {
  it('from before the curve keeps its trim and scalar and reads the factory curve', () => {
    const cal = S.defaultEcuCalibration();
    delete cal.airflow.mafCurve;
    cal.airflow.mafTrim.z[3] = 5;
    const up = S.upgradeEcuCalibration(cal);
    expect(up.airflow.mafCurve).toBeNull();
    expect(up.airflow.mafTrim.z[3]).toBe(5);
  });
  it('with a curve of its own keeps it', () => {
    const cal = S.setCal(S.defaultEcuCalibration(), 'airflow.mafCurve', { x: [1, 5], z: [3, 300] });
    expect(S.upgradeEcuCalibration(cal).airflow.mafCurve).toEqual({ x: [1, 5], z: [3, 300] });
  });
  it('GM meters are read in hertz, the rest in volts', () => {
    const meta = S.ECU_META.find((m) => m.path === 'airflow.mafCurve');
    const gm = { ...S.applyPreset(S.presetById('ls1')), originPresetId: 'ls1', sensorHw: hwOf('stock') };
    expect(S.fieldOn(meta, S.ecuHardwareOf(gm)).xLabel).toBe('MAF Hz');
    expect(S.fieldOn(meta, S.ecuHardwareOf(buildOf('stock'))).xLabel).toBe('MAF volts');
    expect(S.airMetersFor(gm).every((m) => m.unit === 'Hz')).toBe(true);
  });
});
