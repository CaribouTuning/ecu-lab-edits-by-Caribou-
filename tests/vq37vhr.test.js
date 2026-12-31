import { beforeAll, describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';
import { ECU_META, fieldOn } from '../src/sim/ecu/calibration.js';
import { runLive } from './ecuHarness.js';

/** The VQ37VHR through its ECU: the VVEL table, the blade, the log and the fail-safe. */
describe('VQ37VHR: VVEL', () => {
  /** @type {any} */ let r;
  beforeAll(() => { r = S.buildRig({ preset: 'vq37vhr' }); });
  const pull = (edit = (/** @type {any} */ _v) => {}, { load = 100, faults = {} } = {}) => {
    const a = r.pullArgs(load);
    const cal = JSON.parse(JSON.stringify(r.cal)); edit(cal.vvt);
    return S.simulateSweep({ ...a, ecu: { ...a.ecu, cal, cond: { ...a.ecu.cond, faults } } });
  };
  const flat = (/** @type {any} */ m, /** @type {number} */ v) => { m.z = m.z.map((/** @type {number[]} */ row) => row.map(() => v)); };
  // Problems, not notes: a stock pull carries one note, the factory's own low-speed pedal cap
  // (tests/pedal-request.test.js).
  const types = (/** @type {any} */ s) => s.events.filter((/** @type {any} */ e) => !e.note).map((/** @type {any} */ e) => e.type);

  it('is clean on a stock pull at 100, 70 and 40% throttle', () => {
    for (const load of [100, 70, 40]) expect(types(pull(undefined, { load }))).toEqual([]);
  });

  it('burns less fuel for the same torque than a fixed lobe on the throttle, with more manifold pressure', () => {
    const at = (/** @type {(v: any) => void} */ edit) => {
      let [lo, hi] = [1, 100]; let p;
      for (let i = 0; i < 18; i++) {
        p = pull(edit, { load: (lo + hi) / 2 }).points.find((/** @type {any} */ q) => q.rpm === 2000);
        if (p.torque < 68) lo = (lo + hi) / 2; else hi = (lo + hi) / 2;
      }
      return { map: p.map, fuel: p.maf / p.lambda, torque: p.torque };
    };
    const vvel = at(() => {});
    const fixed = at((v) => { flat(v.lift.target, 60); flat(v.intakeTarget, 0); });
    // Both searches end where the logged whole number turns to 68, so the torques are the same.
    expect(Math.abs(vvel.torque - fixed.torque)).toBeLessThanOrEqual(1);
    expect(vvel.map).toBeGreaterThan(fixed.map + 10);
    // Nissan's JSME paper says 10% for the whole system; the model has the pumping part only.
    const saved = 1 - vvel.fuel / fixed.fuel;
    expect(saved).toBeGreaterThan(0.02);
    expect(saved).toBeLessThan(0.1);
  });

  it('names a VVEL table that starves full throttle, and the table to put right', () => {
    const s = pull((v) => { v.lift.target.z = v.lift.target.z.map((/** @type {number[]} */ row) => row.map((x) => Math.min(x, 45))); });
    const e = s.events.find((/** @type {any} */ x) => x.type === 'vvel');
    expect(e.cause).toMatch(/open too little/);
    expect(e.fix).toMatch(/TUNE → VVT.*VVEL valve duration near 6\d/);
    expect(s.peakHp).toBeLessThan(0.75 * pull().peakHp);
  });

  it('names valves held open too long at low speed', () => {
    const e = pull((v) => flat(v.lift.target, 72)).events.find((/** @type {any} */ x) => x.type === 'vvel');
    expect(e.cause).toMatch(/open too long/);
  });

  it('falls back on a fault: small fixed lift, fuel cut above 3,500 RPM, one entry that says so', () => {
    for (const vvel of ['relay', 'sensor']) {
      const s = pull(undefined, { faults: { vvel } });
      expect(types(s)).toEqual(['vvelfault']);
      expect(Math.max(...s.points.filter((/** @type {any} */ p) => p.rpm > 3600).map((/** @type {any} */ p) => p.torque))).toBeLessThanOrEqual(0);
    }
  });

  it('idles LIVE on small lift, and sets the code when the motor loses power', () => {
    const ok = runLive(r, { seconds: 20 });
    const last = ok.rows[ok.rows.length - 1];
    expect(Math.abs(last.rpm - 800)).toBeLessThan(100);
    expect(last.vvelLift).toBeLessThan(5);
    expect(Object.keys(ok.state.ecu.dtc.codes)).toEqual([]);
    const bad = runLive(S.buildRig({ preset: 'vq37vhr', faults: { vvel: 'relay' } }), { seconds: 10 });
    expect(Object.keys(bad.state.ecu.dtc.codes)).toContain('P1091');
  });

  it('shows the VVEL fields only on an engine that has it, and the cam table by load', () => {
    const hw = S.ecuHardwareOf(r.build);
    const plain = S.ecuHardwareOf(S.buildRig({ preset: 'vq35hr' }).build);
    expect(hw.vvel).toBe(true);
    expect(plain.vvel).toBeUndefined();
    const m = ECU_META.find((x) => x.path === 'vvt.intakeTarget');
    expect(fieldOn(m, hw)).toMatchObject({ yLabel: 'Load kPa', max: 65 });
    expect(fieldOn(m, plain)).toBe(m);
  });
});
