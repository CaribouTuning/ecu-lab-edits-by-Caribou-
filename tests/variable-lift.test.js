import { describe, expect, it } from 'vitest';
import { airBodyOf, breathingGeometry, camStateOf, hardwareVeAt, liftSamplesOf, liftStateAt, veTruthByPhaseFor } from '../src/sim/index.js';
import { requestLoadKpa, solveAirState } from '../src/sim/ecu/airPath.js';

/** A 3.7 V6 with a continuously variable intake lobe; `max` is the setting its cam figures describe. */
const V6 = /** @type {any} */ ({
  configuration: 'V6', bore: 95.5, stroke: 86, compression: 11, valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
  camDuration: 250, exhaustCamDuration: 220, intakeLiftMm: 11.79, exhaustLiftMm: 10.54, springRate: 78, iclDeg: 118, lsaDeg: 117,
  intakeValveMm: 36.75, exhaustValveMm: 30.35, intakePortCfm: 304, exhaustPortCfm: 208, runnerMm: 350, vvt: 'intake', intakePhaserDeg: 65, redline: 7500,
  lift: { type: 'continuous', min: 27, max: 72, nominal: 72, step: 5, maxOpenBtdc: 63, law: [[25, 0.75], [70, 11.5], [77, 12.5]] },
});
const mods = { intake: false, exhaust: false, headers: false, intercooler: false };
const hw = { exhaustDia: 2.5 };

describe('Variable intake lift: the lobe', () => {
  it("turns a quoted duration into the cam card's: 248 degrees at 10.54 mm is 214 at 0.050 inch", () => {
    const s = liftStateAt({ lift: { type: 'continuous', min: 60, max: 64, step: 2, law: [[60, 10.54], [64, 10.54]] } }, 62);
    expect(s.quotedDeg).toBe(248);
    expect(Math.abs(s.durationDeg - 214)).toBeLessThan(2);
  });
  it('shuts the valve earlier and opens it less as the setting falls', () => {
    const [low, high] = [30, 72].map((x) => breathingGeometry(V6, { lift: x }).events);
    expect(low.ivc).toBeLessThan(high.ivc);
    expect(camStateOf(V6, { intakeAdvDeg: 0, exhaustRetDeg: 0 }, 30).ivcAbdcDeg).toBeLessThan(0);
  });
  it('breathes at its full setting as the same engine with that cam fixed', () => {
    const { lift, ...fixed } = V6;
    const plain = hardwareVeAt({ ...fixed, camDuration: liftStateAt(V6, 72).durationDeg }, mods, hw);
    const reader = /** @type {any} */ (veTruthByPhaseFor(V6, mods, hw)[0]).liftReader;
    for (const rpm of [2000, 4000, 7000]) expect(Math.abs(reader.veAt(rpm, 100, 0, 72) - plain(rpm, 100))).toBeLessThan(0.6);
    expect(lift.max).toBe(72);
  });
  it('takes separate lobes as well', () => {
    // The full step is the cam card's own cam.
    const steps = { ...V6, camDuration: 214, intakeLiftMm: 10.5, lift: { type: 'steps', steps: [{ durationDeg: 170, liftMm: 5, iclDeg: 100 }, { durationDeg: 214, liftMm: 10.5 }] } };
    expect(liftSamplesOf(steps.lift)).toEqual([0, 1]);
    const r = /** @type {any} */ (veTruthByPhaseFor(steps, mods, hw)[0]).liftReader;
    expect(r.veAt(5000, 100, 0, 0)).toBeLessThan(r.veAt(5000, 100, 0, 1) - 10);
  });
});

describe('Load control by lift and blade', () => {
  const breathing = veTruthByPhaseFor(V6, mods, hw);
  const body = airBodyOf(V6, mods);
  const at = (lift, requestKpa, intakeAdvDeg = 60) => solveAirState({ cfg: V6, breathing, valves: { lift, intakeAdvDeg }, requestKpa, refKpa: 95, rpm: 2000, body });
  it('the same air with less lift leaves the manifold nearer atmosphere', () => {
    const [low, high] = [at(37.5, 60), at(60, 60, 0)];
    expect(low.fillKpa).toBeCloseTo(high.fillKpa, 1);
    expect(low.mapKpa).toBeGreaterThan(high.mapKpa + 10);
    expect(low.airLoadKpa).toBeCloseTo(60, 1);
  });
  it('valves set too small run out of air with the blade wide open, and say so', () => {
    const s = at(27, 70);
    expect(s).toMatchObject({ short: true, bladeFrac: 1 });
    expect(s.airLoadKpa).toBeLessThan(60);
  });
  it('full pedal asks for full load, and a part pedal for what a plain throttle would pass', () => {
    const ask = (throttleFrac, rpm = 3000) => requestLoadKpa({ throttleFrac, refKpa: 95, rpm, boreM: body.boreM, displacementL: body.displacementL });
    expect(ask(1)).toBeCloseTo(101.3, 1);
    expect(ask(0.1)).toBeLessThan(ask(0.4));
    expect(ask(0.1, 6000)).toBeLessThan(ask(0.1, 2000));
  });
});
