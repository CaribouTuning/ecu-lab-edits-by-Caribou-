/**
 * An injector's own data: dead time by volts and pressure, the short pulse adder, and how well
 * it repeats a shot. The hardware does what its data sheet says; the ECU does what its tables
 * say; a set of big injectors with only the flow rate changed idles and cruises wrong until the
 * two agree.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeInitialState } from '../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../src/ui/state/reducer.js';
import { openSandboxSave } from '../src/ui/state/savedBench.js';
import { makeEngine, runLive } from './ecuHarness.js';

const idx = (cc) => S.INJECTOR_OPTS.findIndex((o) => o.cc === cc);
const event = (r, type) => r.events.find((e) => e.type === type);
/** `cc` injectors on a car, the ECU told their flow rate but holding `sheet`'s data for the rest. */
const fitted = (preset, cc, sheet, cal = {}) => {
  const d = S.injectorDataFor(sheet);
  return makeEngine({ preset, build: { injIdx: idx(cc), ecuInjectorCc: cc }, cal: { 'injector.deadTime': d.deadTime, 'injector.shortPulse': d.shortPulse, ...cal } });
};
const span = (rows, k) => { const v = rows.map((r) => r[k]); return Math.max(...v) - Math.min(...v); };
const mean = (rows, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;

describe('the data sheets', () => {
  it('hold the published figures they name', () => {
    // Injector Dynamics, ID1050x at 43.5 psid (300 kPa): 1425, 1125, 925 µs at 10, 12, 14 V.
    expect([10, 12, 14].map((v) => S.injectorDeadTimeMs(v, 300, 1050))).toEqual([1.425, 1.125, 0.925]);
    // The same table at 60 psid (414 kPa), 14 V: 1.000 ms.
    expect(S.injectorDeadTimeMs(14, 414, 1050)).toBeCloseTo(1.0, 1);
    // ID1300-XDS at 300 kPa: 0.970 ms at 14 V; 1.033 ms at 400 kPa.
    expect(S.injectorDeadTimeMs(14, 300, 1300)).toBeCloseTo(0.97, 2);
    expect(S.injectorDeadTimeMs(14, 400, 1300)).toBeCloseTo(1.033, 1);
  });

  it('give the pulse Ford\'s own two slopes give, above and below the breakpoint', () => {
    // M-9593-M39: low and high slope lb/s, breakpoint lb, offset 0.904 ms at 14 V and 1.177 at 12 V, all at
    // 39.15 psid (270 kPa).
    const low = 0.013548; const high = 0.011133; const bkpt = 0.00001526;
    for (const [v, offset] of [[14, 0.904], [12, 1.177]]) {
      for (const lb of [0.000004, 0.00001, 0.00001526, 0.00003, 0.00008]) {
        const ford = (lb <= bkpt ? lb / low : bkpt / low + (lb - bkpt) / high) * 1000 + offset;
        const open = (lb / high) * 1000;
        const ours = open + S.adderAt(S.injectorShortPulse(440), open) + S.injectorDeadTimeMs(v, 270, 440);
        expect(Math.abs(ours - ford), `${v} V, ${lb} lb`).toBeLessThan(0.03);
      }
    }
  });

  it('keep the 315 cc reference at the 1.0 ms used where no ECU is modelled', () => {
    expect(S.injectorDeadTimeMs(13.5, 300, 315)).toBe(S.INJ_DEADTIME_MS);
  });

  it('take longer to open on low volts and against more pressure, for every size', () => {
    for (const { cc } of S.INJECTOR_OPTS) {
      expect(S.injectorDeadTimeMs(11, 300, cc)).toBeGreaterThan(S.injectorDeadTimeMs(14, 300, cc) * 1.2);
      expect(S.injectorDeadTimeMs(14, 500, cc)).toBeGreaterThan(S.injectorDeadTimeMs(14, 300, cc) * 1.05);
      expect(S.injectorDeadTimeMs(6, 300, cc)).toBeGreaterThan(S.injectorDeadTimeMs(8, 300, cc));
    }
  });

  it('give back the opening the pulse was made for, on every sheet and at every length', () => {
    for (const { cc } of S.INJECTOR_OPTS) {
      const t = S.injectorShortPulse(cc);
      for (let open = 0.02; open < 6; open += 0.07) expect(S.openingOf(t, open + S.adderAt(t, open))).toBeCloseTo(open, 9);
      expect(S.openingOf(t, S.adderAt(t, 0) - 0.05)).toBeLessThanOrEqual(0);
    }
  });
});

describe('a factory car', { timeout: 60000 }, () => {
  it('leaves the factory with its own injectors\' data in the ECU, on 315, 440, 650 and 850 cc', () => {
    for (const p of ['vq35de-revup', 'vq37vhr', 'n54', 'b58-m1'].map((id) => S.presetById(id))) {
      const s = S.applyPreset(p);
      const cc = S.INJECTOR_OPTS[p.parts.injectorIdx].cc;
      expect(S.injectorDataMatches(s.ecu.injector, cc), p.id).toEqual({ dead: true, short: true });
      const err = S.injectorDataError({ injector: s.ecu.injector, cc, volts: 13.7, dpKpa: 330, openMs: 0.6 });
      expect(Math.abs(err.pct), p.id).toBeLessThan(1);
    }
  });
});

describe('1050 cc injectors on a VQ35DE Rev-Up: the size set, their data sheet not', { timeout: 60000 }, () => {
  let right; let wrong; let r; let w;
  beforeAll(() => {
    right = fitted('vq35de-revup', 1050, 1050);
    wrong = fitted('vq35de-revup', 1050, 315);
    [r, w] = [right, wrong].map((eng) => runLive(eng, { seconds: 20 }));
  }, 60000);
  const settled = (x) => x.rows.slice(-60);

  it('idles on target with the right data, and rich with the trim on its stop with the wrong', () => {
    expect(mean(settled(r), 'lambda')).toBeCloseTo(1, 1);
    expect(Math.abs(mean(settled(r), 'stft') + mean(settled(r), 'ltft'))).toBeLessThan(5);
    expect(mean(settled(w), 'stft')).toBe(-wrong.cal.fuel.stftLimit);
    expect(mean(settled(w), 'lambda')).toBeLessThan(0.92);
  });

  it('the stand says which data is wrong and gives numbers that are the injector\'s own', () => {
    const say = (x, eng) => S.injectorDataNote(x.rows.at(-1), 1050, eng.cal);
    expect(say(r, right)).toBeNull();
    const text = say(w, wrong);
    expect(text).toMatch(/not that of the 1050 cc injectors fitted.*too much fuel.*TUNE → INJECTORS/);
    const [, open, to] = /Short pulse adder at ([0-9.]+) ms open from [-0-9.]+ to ([-0-9.]+) ms/.exec(text);
    expect(Number(to)).toBeCloseTo(S.adderAt(S.injectorShortPulse(1050), Number(open)), 2);
  });

  it('drags the cruise trims with it, and hardly touches full throttle', () => {
    const light = [right, wrong].map((e) => e.pull(15).points.at(-1));
    expect(Math.abs(light[0].stft + light[0].ltft)).toBeLessThan(10);
    expect(light[1].stft + light[1].ltft).toBeLessThan(-35);
    const wot = [right, wrong].map((e) => e.pull(100));
    expect(Math.abs(wot[1].peakHp - wot[0].peakHp)).toBeLessThanOrEqual(2);
    wot[1].points.forEach((p, i) => expect(Math.abs(p.lambda / wot[0].points[i].lambda - 1)).toBeLessThan(0.015));
  });

  it('is named by the pull log, whose figures cure it when typed in', () => {
    const e = event(wrong.pull(15), 'shortpulse');
    expect(e.fix).toMatch(/TUNE → INJECTORS, set Short pulse adder from the data sheet of the 1050 cc/);
    const typed = [...e.fix.matchAll(/([+-]?[0-9.]+) ms at ([0-9.]+) ms open/g)].map((m) => [Number(m[2]), Number(m[1])]);
    expect(typed.length).toBe(4);
    const t = JSON.parse(JSON.stringify(wrong.cal.injector.shortPulse));
    t.x.forEach((x, i) => { const hit = typed.find(([at]) => at === x); t.z[i] = hit ? hit[1] : S.interp1(typed.map((q) => q[0]), typed.map((q) => q[1]), x); });
    const after = fitted('vq35de-revup', 1050, 315, { 'injector.shortPulse': t }).pull(15).points.at(-1);
    expect(Math.abs(after.stft + after.ltft)).toBeLessThan(20);
    // The whole sheet, as the button enters it, clears the log.
    const clean = right.pull(15);
    for (const type of ['deadtime', 'shortpulse']) expect(event(clean, type)).toBeUndefined();
  });

  it('is flagged on TUNE before any pull, with a fix that clears it', () => {
    const hw = S.ecuHardwareOf(wrong.build);
    const list = S.setupMismatches(hw, wrong.cal).filter((m) => m.path === 'injector.shortPulse' || m.path === 'injector.deadTime');
    expect(list.length).toBeGreaterThan(0);
    let cal = wrong.cal;
    for (const m of list) cal = S.setCal(cal, m.path, m.fix.value);
    expect(S.setupMismatches(hw, cal).filter((m) => m.section === 'injectors')).toEqual([]);
  });
});

describe('data that leaves the engine lean', { timeout: 60000 }, () => {
  it('1050s on 850 data: the dead time is named, and the idle wanders where the right data holds it', () => {
    const openLoop = { 'fuel.closedLoop': false };
    const lean = runLive(fitted('b58-m1', 1050, 850, openLoop), { seconds: 25 }).rows.slice(-260);
    const good = runLive(fitted('b58-m1', 1050, 1050, openLoop), { seconds: 25 }).rows.slice(-260);
    expect(mean(lean, 'lambda')).toBeGreaterThan(1.25);
    expect(span(good, 'rpm')).toBeLessThan(15);
    expect(span(lean, 'rpm')).toBeGreaterThan(30);
    const e = event(fitted('b58-m1', 1050, 850).pull(100), 'deadtime');
    expect(e.msg).toMatch(/too short/);
    for (const [, ms, v] of e.fix.matchAll(/([0-9.]+) ms at (\d+) V/g)) expect(Number(ms)).toBeCloseTo(S.injectorDeadTimeMs(Number(v), 300, 1050), 1);
  });
});

describe('uneven burning', () => {
  it('is nothing on a healthy idle, and grows once air and exhaust together thin the charge', () => {
    expect(S.workScatter(1, 0.25)).toBe(0);
    expect(S.workScatter(0.85, 0.25)).toBe(0);
    expect(S.workScatter(1.4, 0.23)).toBeGreaterThan(0.1);
    // The same lean mixture burns steadily under load, where little exhaust is left behind.
    expect(S.workScatter(1.3, 0.05)).toBe(0);
    expect(S.workScatter(1.3, 0.25)).toBeGreaterThan(0.08);
    expect(S.workScatter(0.58, 0.05)).toBeGreaterThan(0.05);
  });
});

describe('shot to shot', { timeout: 60000 }, () => {
  it('repeats at a normal opening and scatters below its shortest repeatable one', () => {
    for (const { cc } of S.INJECTOR_OPTS) {
      const { minRepeatMs } = S.injectorSheet(cc);
      expect(S.shotScatter(minRepeatMs * 1.01, cc)).toBe(0);
      expect(S.shotScatter(minRepeatMs * 0.5, cc)).toBeGreaterThan(S.shotScatter(minRepeatMs * 0.8, cc));
      expect(S.shotScatter(minRepeatMs * 0.8, cc)).toBeGreaterThan(0);
    }
  });

  it('is seeded: the same start makes the same idle', () => {
    const run = () => runLive(fitted('b58-m1', 850, 850), { seconds: 6 }).rows.map((q) => q.lambda);
    const a = run();
    expect(run()).toEqual(a);
  });
});

describe('an old save', () => {
  /** The dead time as every calibration held it before: one curve, whatever the injector. */
  const oldCurve = () => S.curve(S.VOLT_AXIS, (v) => S.injectorDeadTimeMs(v));
  const oldCal = (deadTime) => {
    const cal = JSON.parse(JSON.stringify(S.defaultEcuCalibration({})));
    cal.injector.deadTime = deadTime; delete cal.injector.shortPulse;
    return cal;
  };

  it('reads a curve by voltage as the same number at every pressure, without being converted', () => {
    const t = oldCurve();
    for (const dp of [150, 300, 550]) expect(S.deadTimeOf(t, 12, dp)).toBe(S.read1(t, 12));
    // And an ECU holding one runs, with no adder table at all.
    const eng = makeEngine({ preset: 'vq35de-revup', cal: { 'injector.deadTime': t, 'injector.shortPulse': undefined } });
    expect(eng.pull(100).peakHp).toBeGreaterThan(240);
  });

  it('gets the data of the injectors its ECU was set for, so a car that ran right still does', () => {
    const cal = S.upgradeEcuCalibration(oldCal(oldCurve()), 650);
    expect(S.injectorDataMatches(cal.injector, 650)).toEqual({ dead: true, short: true });
    expect(cal.injector.deadTime.z.length).toBe(S.DEADTIME_DP_AXIS.length);
  });

  it('keeps every voltage the player typed, at every pressure', () => {
    const t = oldCurve(); const i = t.x.indexOf(14); t.z[i] = 1.31;
    const { deadTime } = S.upgradeEcuCalibration(oldCal(t), 650).injector;
    for (const row of deadTime.z) expect(row[i]).toBe(1.31);
    expect(S.deadTimeOf(deadTime, 10, 300)).toBeCloseTo(S.injectorDeadTimeMs(10, 300, 650), 6);
    // Upgrading twice changes nothing.
    expect(S.upgradeEcuCalibration(S.upgradeEcuCalibration(oldCal(t), 650), 650)).toEqual(S.upgradeEcuCalibration(oldCal(t), 650));
  });

  it('opens from SANDBOX\'s own storage with them', () => {
    const s = reducer(makeInitialState({ blank: true }), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
    const car = openSandboxSave({ build: { ...s.build, injIdx: idx(650), ecuInjectorCc: 650 }, tune: { ...s.tune, ecu: oldCal(oldCurve()) } });
    expect(car).toBeTruthy();
    expect(S.injectorDataMatches(car.tune.ecu.injector, 650)).toEqual({ dead: true, short: true });
  });
});

describe('TUNE knows both tables', () => {
  it('lists them in the schema, neither hidden as a pro setting', () => {
    const meta = (path) => S.ECU_META.find((m) => m.path === path);
    expect(meta('injector.deadTime')).toMatchObject({ kind: 'map', section: 'injectors' });
    expect(meta('injector.shortPulse')).toMatchObject({ kind: 'curve', section: 'injectors' });
    expect([meta('injector.deadTime').pro, meta('injector.shortPulse').pro]).toEqual([undefined, undefined]);
  });
});
