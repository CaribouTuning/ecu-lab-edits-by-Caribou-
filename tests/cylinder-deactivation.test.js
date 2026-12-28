import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';

const ID = 'audi-40-tfsi';
const rig = (patch = {}, opts = {}) => {
  const r = S.buildRig({ preset: ID, ...opts });
  Object.assign(r.cal.deac, patch);
  return r;
};
const OFF = { enabled: false };
/** @param {any[]} points @param {number} rpm */
const at = (points, rpm) => points.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));
/** Hold the engine near a speed on the stand at a fixed pedal. */
function hold({ patch = {}, faults = {}, pedal = /** @type {(t: number) => number} */ (() => 4.2), seconds = 14, ect = 88, rpm = 1800 }) {
  const cfg = rig(patch).liveCfg();
  cfg.ecu.cond = { ...cfg.ecu.cond, faults };
  let st = { ...S.makeLiveState(), cranking: true, coolantC: ect, oilC: ect, ecu: { ...S.makeEcuLiveState(), sEct: ect } };
  let integ = 0;
  const rows = [];
  for (let i = 0; i < seconds * 20; i += 1) {
    const t = i * 0.05;
    const err = (st.rpm - rpm) / 100;
    if (t >= 4) integ = Math.max(0, integ + err * 0.5);
    st = S.liveStep(st, 0.05, { throttle: t < 4 ? 0 : pedal(t), load: t < 4 ? 0 : Math.max(0, err * 10 + integ) }, cfg);
    rows.push({ ...st.ecu.log.at(-1), t });
  }
  return { st, rows };
}

describe('the shut cylinder', () => {
  const spring = (rpm) => S.gasSpringMepPa({ rpm, boreM: 0.0845, strokeM: 0.089, compression: 10.5, rodRatio: S.COEFF.ROD_RATIO });
  it('gives back most of what squeezing its gas takes', () => {
    for (const rpm of [1000, 2000, 3500]) {
      const s = spring(rpm);
      expect(s.mepPa).toBeGreaterThan(1000);
      expect(s.mepPa).toBeLessThan(10000);
      expect(s.peakPa).toBeGreaterThan(10 * s.bottomPa);
    }
  });
  it('still rubs: friction on the ones that fire is more than their own share', () => {
    const whole = S.deriveEngine(S.presetById(ID).engine);
    const firing = S.firingEngine(whole, 4);
    expect(firing.cyl).toBe(4);
    expect(firing.displacementL).toBeCloseTo(whole.displacementL / 2, 6);
    expect(S.deacFrictionPa(2000, firing, 60) * firing.displacementL).toBeGreaterThan(0.95 * S.rubbingFmepPa(2000, whole.springPa || 0, whole, 45) * whole.displacementL);
    expect(S.firingEngine(whole, 0)).toBe(whole);
  });
});

describe('a part-load pull', () => {
  const four = at(rig().pull(10).points, 2000);
  const eight = at(rig(OFF).pull(10).points, 2000);
  it('makes the same torque on four cylinders with less pumping and less fuel', () => {
    expect([four.cylinders, eight.cylinders]).toEqual([4, 8]);
    expect(Math.abs(four.torque / eight.torque - 1)).toBeLessThan(0.08);
    expect(four.map).toBeGreaterThan(1.4 * eight.map);
    // Pumping is per litre that fires, and half of them do.
    expect(four.pmep / 2).toBeLessThan(0.6 * eight.pmep);
    const saved = 1 - four.bsfc / eight.bsfc;
    expect(saved).toBeGreaterThan(0.05);
    expect(saved).toBeLessThan(0.25);
  });
  it('meters what the four breathe: the mixture stays on target and the air meter reads less', () => {
    expect(Math.abs(four.lambda - 1)).toBeLessThan(0.02);
    expect(four.knockPull).toBe(0);
    expect(four.maf).toBeLessThan(eight.maf);
  });
  it('says so when the torque line asks more than four can give', () => {
    const r = rig({ maxNm: { x: [1000, 3500], z: [300, 300] } }).pull(18);
    expect(r.events.some((e) => e.type === 'deac')).toBe(true);
    expect(rig().pull(10).events.some((e) => e.type === 'deac')).toBe(false);
  });
  it('keeps every cylinder on when cold or with the actuators failed', () => {
    const r = rig();
    expect(S.deacWindow({ c: r.cal.deac, rpm: 2000, ectC: 20, gear: 4, active: false })).toBe(false);
    expect(S.deacWindow({ c: r.cal.deac, rpm: 2000, ectC: 90, gear: 2, active: false })).toBe(false);
    expect(S.deacWindow({ c: r.cal.deac, rpm: 2000, ectC: 90, gear: 4, active: false })).toBe(true);
    expect(rig({}, { faults: { deac: 'stuck' } }).pull(10).points.every((p) => p.cylinders === 8)).toBe(true);
  });
  it('solves only the cylinders that fire in the cylinder-by-cylinder model', () => {
    const r = rig();
    r.cal.config.cylinderModel = true;
    const p = at(r.pull(10).points, 2000);
    expect(p.cyl).toHaveLength(4);
    expect(Math.abs(p.torque / four.torque - 1)).toBeLessThan(0.06);
  });
});

describe('at full throttle', () => {
  it('nothing changes', () => {
    const strip = (r) => r.pull(100).points.map(({ cylinders, ...p }) => { expect(cylinders).toBe(8); return p; });
    expect(strip(rig())).toEqual(strip(rig(OFF)));
  });
});

describe('LIVE', () => {
  it('shuts four in a steady cruise without a jolt, and trims stay small', () => {
    const { rows } = hold({});
    const last = rows.at(-1);
    expect(last.cylinders).toBe(4);
    expect(Math.abs(last.stft + last.ltft)).toBeLessThan(6);
    expect(Math.abs(last.lambda - 1)).toBeLessThan(0.03);
    // One change, and no hunting after it.
    const changes = rows.filter((r, i) => i && r.cylinders !== rows[i - 1].cylinders);
    expect(changes.length).toBeLessThanOrEqual(4);
    const i = rows.findIndex((r) => r.cylinders < 8);
    const around = rows.slice(i - 6, i + 8).map((r) => r.rpm);
    expect(Math.max(...around) - Math.min(...around)).toBeLessThan(120);
  });
  it('brings all eight back within half a second of a harder pedal', () => {
    const { rows } = hold({ pedal: (t) => (t < 13 ? 4.2 : 40) });
    expect(rows.find((r) => r.t >= 12.9).cylinders).toBe(4);
    expect(rows.filter((r) => r.t >= 13.5).every((r) => r.cylinders === 8)).toBe(true);
  });
  it('with the actuators failed it runs on eight and sets its code', () => {
    const { st, rows } = hold({ faults: { deac: 'stuck' } });
    expect(rows.every((r) => (r.cylinders ?? 8) === 8)).toBe(true);
    expect(Object.keys(st.ecu.dtc.codes)).toContain('P3400');
  });
  it('waits for the coolant', () => {
    expect(hold({ ect: 5, seconds: 9 }).rows.every((r) => (r.cylinders ?? 8) === 8)).toBe(true);
  });
});

describe('the exhaust note', () => {
  it('marks the four quiet cylinders, evenly spaced', () => {
    const { engine } = S.presetById(ID);
    const events = S.firingEvents('V8');
    const g = S.withShutCylinders({ events }, engine, 4);
    expect(g.events.map((/** @type {any} */ e) => !!e.shut)).toEqual([false, true, false, true, false, true, false, true]);
    expect(S.withShutCylinders({ events }, engine, 0).events).toBe(events);
  });
});

it('no other engine has it', () => {
  expect(S.ENGINE_PRESETS.filter((p) => S.deacCylinders(p.engine)).map((p) => p.id)).toEqual([ID]);
  expect(S.hasDeac(S.presetById('m177').engine, {})).toBe(false);
});
