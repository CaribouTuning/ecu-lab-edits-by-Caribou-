/**
 * Knock cylinder by cylinder on the live engine (src/sim/ecu/liveKnock.js): each has its own
 * limit and its own loudness at the sensor, the ECU listens in a window of crank angle, and it
 * retards the one it heard.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

import { makeEngine, runLive } from './ecuHarness.js';

/** The spark table with degrees added everywhere. */
const withSpark = (eng, deg) => ({
  ...eng, liveCfg: (aux) => { const c = eng.liveCfg(aux); return { ...c, timing: c.timing.map((r) => r.map((v) => v + deg)) }; },
});
const wot = (eng, rpm = 3000, seconds = 8) => runLive(eng, { seconds: seconds + 3, pedal: (t) => (t < 3 ? 0 : 100), holdRpm: rpm });
const cyls = (r, k = 'kr') => Array.from({ length: 6 }, (_, i) => r[`${k}${i + 1}`]);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Each cylinder's own retard over the last ten seconds of a run: it saws up and down, and three
 * seconds caught different parts of the saw on different cylinders. */
const settled = (run, k) => cyls(run.rows.at(-1), k).map((_, i) => mean(run.rows.slice(-200).map((r) => cyls(r, k)[i])));

describe('each cylinder\'s limit', () => {
  it.each(['vq35de-revup', 'ls1', 'ej257'])('%s: two extra solves give what solving every cylinder gives, near enough', (preset) => {
    const eng = makeEngine({ preset, cal: { 'config.cylinderModel': true } });
    const dist = S.cylinderDistribution(eng.derived, eng.hw.cfg.configuration);
    const mapKpa = eng.build.turboOn ? 170 : 96; const rpm = 3500;
    const solve = (cylIdx) => {
      const { input } = S.resolveEcuPoint({
        cal: eng.cal, hw: { ...eng.hw, derived: eng.derived, mods: eng.build.mods, turboOn: eng.build.turboOn, turbine: eng.turbine, compressor: eng.compressor, injectorCc: 650, ecuInjectorCc: 650, mafScalar: 1, mafErrorBase: 1, fuel: eng.fuel },
        cond: S.dynoConditions(), tables: eng.tables, rpm, mapKpa, boostPsi: Math.max(0, (mapKpa - 101.3) / 6.895), veActual: 90,
        cam: S.camStateOf(eng.hw.cfg, { intakeAdvDeg: 0, exhaustRetDeg: 0 }), empKpa: 110,
        ...(cylIdx == null ? { dyn: {} } : { cylIdx, dyn: { dist, bank: 0 } }),
      });
      return { input, pt: S.evaluatePoint(input) };
    };
    const avg = solve(null);
    let calls = 0;
    const at = {
      cal: eng.cal, dist, shut: [], rpm, mapKpa, dt: 0.05, listening: true, marginDeg: 0, limitDeg: avg.pt.threshold, peakBar: 60, thresholdV: 5, derived: eng.derived, random: () => 1,
      limitWith: (air, chamberK) => { calls += 1; return S.evaluatePoint({ ...avg.input, veActualVal: avg.input.veActualVal * air, ecu: { ...avg.input.ecu, chamberOffsetK: chamberK } }).threshold; },
    };
    let st = null;
    for (let i = 0; i < 100; i += 1) st = S.stepLiveKnock(st, at).state;
    // Cheap: two solves for this operating point, however long it holds there and however many cylinders.
    expect(calls).toBe(2);
    const full = dist.map((_, i) => solve(i).pt.threshold - avg.pt.threshold);
    expect(Math.max(...full) - Math.min(...full)).toBeGreaterThan(0.8);
    // Closest on the cylinders that knock first, which are the ones that count; those with room to
    // spare are put a little nearer their limit than they are. 0.35 was 0.3 before the residual gas
    // came from the gas exchange, which spread the cylinders a little further.
    full.forEach((d, i) => expect(Math.abs(st.room[i] - d), `cylinder ${i + 1}`).toBeLessThan(d <= 0 ? 0.35 : 0.6));
    expect(Math.min(...st.room)).toBe(st.room[full.indexOf(Math.min(...full))]);
  });

  it('is not solved for at all far from knock', () => {
    const eng = makeEngine({ preset: 'vq35de-revup' });
    let calls = 0;
    S.stepLiveKnock(null, {
      cal: eng.cal, dist: S.cylinderDistribution(eng.derived, 'V6'), shut: [], rpm: 2000, mapKpa: 35, dt: 0.05, listening: true, marginDeg: 20, limitDeg: 50,
      peakBar: 20, thresholdV: 1, derived: eng.derived, random: () => 1, limitWith: () => { calls += 1; return 50; },
    });
    expect(calls).toBe(0);
  });
});

describe('knock control on the live engine', () => {
  const stock = makeEngine({ preset: 'vq35de-revup' });
  const hot = withSpark(stock, 6);
  const run = wot(hot, 3000, 20);
  const kr = settled(run);

  it('a stock engine at full throttle hears nothing on any cylinder', () => {
    expect(Math.max(...wot(stock).rows.slice(20).flatMap((r) => cyls(r)))).toBe(0);
  });

  it('too much spark knocks the hottest cylinder first, and the ECU takes most out of that one', () => {
    const dist = S.cylinderDistribution(stock.derived, 'V6');
    const worst = kr.indexOf(Math.max(...kr)); const best = kr.indexOf(Math.min(...kr));
    // One in the middle of its bank, between two hot neighbours.
    expect(kr[worst] - kr[best]).toBeGreaterThan(0.7);
    expect(dist[worst].chamberK).toBe(Math.max(...dist.map((d) => d.chamberK)));
    for (const r of run.rows.slice(20)) expect(r.knockRetard).toBe(Math.max(...cyls(r)));
  });

  it('told to retard them all together, every cylinder gives up what only the worst one needed', () => {
    const all = wot(withSpark(makeEngine({ preset: 'vq35de-revup', cal: { 'ignition.knockPerCylinder': false } }), 6), 3000, 20);
    const last = all.rows.at(-1);
    expect(new Set(cyls(last)).size).toBe(1);
    const spark = (x) => mean(x.rows.slice(-200).map((r) => r.timing));
    expect(spark(all)).toBeLessThan(spark(run) - 0.25);
  });

  it('gain on a cylinder finds knock the sensor missed there, and on a quiet engine at high speed turns its valve noise into knock', () => {
    // A threshold too high to hear anything.
    const deaf = { ...stock.cal.ignition.knockThreshold, z: stock.cal.ignition.knockThreshold.z.map((v) => v * 4) };
    const worst = kr.indexOf(Math.max(...kr));
    const gains = Array(6).fill(0).map((_, i) => (i === worst ? 200 : 0));
    const mk = (cal, deg) => withSpark(makeEngine({ preset: 'vq35de-revup', cal }), deg);
    const none = settled(wot(mk({ 'ignition.knockThreshold': deaf }, 6)));
    const one = settled(wot(mk({ 'ignition.knockThreshold': deaf, 'ignition.knockGain': gains }, 6)));
    expect(one[worst]).toBeGreaterThan(none[worst] + 0.3);
    const quiet = settled(wot(mk({ 'ignition.knockGain': gains }, 0), 6000));
    expect(quiet[worst]).toBeGreaterThan(1);
    quiet.forEach((v, i) => { if (i !== worst) expect(v).toBe(0); });
  });

  it('a window that opens after the ring has died lets knock run unheard', () => {
    const late = wot(withSpark(makeEngine({ preset: 'vq35de-revup', cal: { 'ignition.knockWindowFrom': 75 } }), 6));
    expect(Math.max(...settled(late))).toBeLessThan(Math.max(...kr) - 1);
    expect(late.rows.at(-1).knockCount).toBeGreaterThan(run.rows.at(-1).knockCount * 1.5);
  });

  it('has a retard and a signal channel for each cylinder, and none for cylinders it has not got', () => {
    const row = run.rows.at(-1);
    for (const c of S.LOG_CHANNELS.filter((x) => x.cyl)) expect(c.id in row, c.id).toBe(c.cyl <= 6);
    expect(row.knockV).toBeCloseTo(Math.max(...cyls(row, 'kv')), 2);
  });

  it('the factory window and gains change nothing: a save without them hears as it did', () => {
    const old = S.defaultEcuCalibration({}); const { ignition } = old;
    expect(S.knockEar(ignition, 5000, 2)).toEqual({ noise: 1, ring: 1 });
    expect(S.knockEar({}, 5000, 2)).toEqual({ noise: 1, ring: 1 });
    // A window half as long lets in less noise; one that opens late loses the ring.
    expect(S.knockEar({ ...ignition, knockWindowLength: 30 }, 3000).noise).toBeLessThan(0.8);
    expect(S.knockEar({ ...ignition, knockWindowFrom: 60 }, 3000).ring).toBeLessThan(0.3);
  });
});
