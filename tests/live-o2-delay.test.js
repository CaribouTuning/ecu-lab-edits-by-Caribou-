/**
 * The wideband reads late (src/sim/ecu/o2Delay.js): the cycle, the pipe, then the sensor. The
 * closed loop has to live with it, and a gain too high for the delay swings for ever.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

import { makeEngine, runLive } from './ecuHarness.js';

const swing = (rows, k = 'stft') => Math.max(...rows.map((r) => r[k])) - Math.min(...rows.map((r) => r[k]));

describe('the delay', () => {
  it('is a cycle plus the pipe\'s volume over the gas flowing through it', () => {
    // 3.5 L V6 idling at 750 RPM: 160 ms of cycle, and 2.5 L of pipe at some 12 L/s.
    const at = S.o2Delay({ rpm: 750, exhaustGps: 5, exhaustK: 850, volumeL: 2.5 });
    expect(at.cycleS).toBeCloseTo(0.16, 3);
    expect(at.pipeS).toBeCloseTo((2.5 * 1.03e5) / (5 * S.R_AIR * 850), 3);
    // Twice the gas, half the wait in the pipe; headers hold more of it.
    expect(S.o2Delay({ rpm: 750, exhaustGps: 10, exhaustK: 850, volumeL: 2.5 }).pipeS).toBeCloseTo(at.pipeS / 2, 6);
    expect(S.o2PipeVolumeL({ displacementL: 3.5, mods: { headers: true } })).toBeGreaterThan(S.o2PipeVolumeL({ displacementL: 3.5, mods: {} }) * 1.5);
  });

  it('agrees with a delay measured on a real car, from idle to full throttle', () => {
    // A 2.0 L Volvo B20E, wideband after its header: 0.068 + 0.1405 x 120000 / (MAP x RPM) s, from
    // the change in pulse width to the change in reading (msefi.com, "Estimating O2 transport delay").
    for (const [rpm, mapKpa, ve, exhaustK] of [[900, 32, 0.6, 800], [2200, 45, 0.75, 900], [3000, 95, 0.85, 1050], [5000, 95, 0.9, 1100]]) {
      const airGps = 2 * (rpm / 120) * ve * ((mapKpa * 1000) / (S.R_AIR * 300));
      const at = S.o2Delay({ rpm, exhaustGps: airGps * 1.068, exhaustK, volumeL: S.o2PipeVolumeL({ displacementL: 2, mods: { headers: true } }) });
      const real = 0.068 + (0.1405 * 120000) / (mapKpa * rpm);
      const ours = at.delayS + S.ECU_COEFF.O2_SENSOR_TAU_S;
      expect(ours / real, `${rpm} RPM, ${mapKpa} kPa: ${ours.toFixed(3)} s against ${real.toFixed(3)} s`).toBeGreaterThan(0.75);
      expect(ours / real, `${rpm} RPM, ${mapKpa} kPa: ${ours.toFixed(3)} s against ${real.toFixed(3)} s`).toBeLessThan(1.25);
    }
  });

  it('is kept to a fraction of a step, at 20 Hz and at 100 Hz', () => {
    for (const dt of [0.05, 0.01]) {
      let pipe = null; let out = null;
      for (let i = 1; i * dt < 3; i += 1) {
        out = S.stepPipe(pipe, { t: i * dt, lambda: 0.8 + 0.1 * i * dt, target: 1 }, dt, 0.437);
        pipe = out.pipe;
      }
      const now = (Math.ceil(3 / dt) - 1) * dt;
      expect(out.ageS).toBeCloseTo(0.437, 4);
      expect(out.lambda).toBeCloseTo(0.8 + 0.1 * (now - 0.437), 4);
      expect(pipe.q.length).toBeLessThan(0.437 / dt + 4);
    }
  });

  it('shortens for the gas already on its way when the throttle opens', () => {
    let pipe = null; let t = 0; let out = null;
    for (; t < 2; t += 0.05) { out = S.stepPipe(pipe, { t, lambda: 1, target: 1 }, 0.05, 0.8); pipe = out.pipe; }
    let seen = null;
    for (const from = t; t < from + 1; t += 0.05) {
      out = S.stepPipe(pipe, { t, lambda: 1.2, target: 1 }, 0.05, 0.1); pipe = out.pipe;
      if (seen == null && out.lambda > 1.1) seen = t - from;
    }
    expect(seen).toBeLessThanOrEqual(0.2);
  });
});

describe('on the live engine', () => {
  it('a change of fuel at idle reaches the wideband about the logged delay later, and at speed almost at once', () => {
    const lagOf = (pedal, holdRpm) => {
      const opts = { pedal, holdRpm };
      const cal = { 'fuel.closedLoop': false };
      const from = runLive(makeEngine({ preset: 'vq35de-revup', cal }), { seconds: 14, ...opts }).state;
      // The same engine with 12% more fuel asked for everywhere.
      const rich = makeEngine({ preset: 'vq35de-revup', cal: { ...cal, 'fuel.comp': S.map2([600, 8000], [20, 200], () => 112) } });
      const { rows } = runLive(rich, { seconds: 3, ...opts, from });
      const first = (k) => rows.findIndex((r) => rows[0][k] - r[k] > 0.05) * 0.05;
      const made = rows.findIndex((r) => r.lambda < 0.95) * 0.05;
      return { lag: first('sLambda') - made, logged: rows[2].o2DelayS };
    };
    const idle = lagOf(() => 0); const busy = lagOf((t) => (t < 4 ? 15 : 45), 4500);
    expect(idle.logged).toBeGreaterThan(0.3);
    expect(idle.lag).toBeGreaterThan(idle.logged - 0.1);
    expect(idle.lag).toBeLessThan(idle.logged + 0.35);
    expect(busy.logged).toBeLessThan(0.08);
    expect(busy.lag).toBeLessThan(0.2);
  });

  it.each(S.ENGINE_PRESETS.map((p) => p.id))('%s: the factory gains settle at idle, at a cruise and at mid load', (id) => {
    const eng = makeEngine({ preset: id });
    const idle = runLive(eng, { seconds: 14 });
    const slow = runLive(eng, { seconds: 7, from: idle.state, pedal: () => 12, holdRpm: 2200 });
    const mid = runLive(eng, { seconds: 7, from: slow.state, pedal: () => 22, holdRpm: 3000 });
    for (const [what, run] of Object.entries({ idle, slow, mid })) {
      const rows = run.rows.slice(-80);
      expect(rows.every((r) => r.running), `${id} ${what} runs`).toBe(true);
      expect(swing(rows), `${id} ${what} trim swing`).toBeLessThan(4);
      expect(S.trimHunt(run.state.ecu.log, eng.cal.fuel), `${id} ${what}`).toBeNull();
    }
    expect(idle.rows.at(-1).closedLoop).toBe(true);
    expect(idle.rows.at(-1).o2DelayS).toBeGreaterThan(slow.rows.at(-1).o2DelayS * 2);
  });

  it.each(['vq35de-revup', 'ls1', 'n54'])('%s with long-tube headers, whose sensor sits further down, still settles on the factory gains', (id) => {
    const { build } = makeEngine({ preset: id });
    const eng = makeEngine({ preset: id, build: { mods: { ...build.mods, headers: true } } });
    const { rows, state } = runLive(eng, { seconds: 22 });
    expect(swing(rows.slice(-100))).toBeLessThan(5);
    expect(S.trimHunt(state.ecu.log, eng.cal.fuel)).toBeNull();
  });

  it('a gain raised too far swings for ever at idle but not at a cruise, and is named with the delay and the gain that cures it', () => {
    const hot = makeEngine({ preset: 'vq35de-revup', cal: { 'fuel.stftGain': 80 } });
    const idle = runLive(hot, { seconds: 30 });
    expect(swing(idle.rows.slice(-160))).toBeGreaterThan(15);
    const said = S.trimHunt(idle.state.ecu.log, hot.cal.fuel);
    expect(said.safeGain).toBeLessThan(40);
    expect(said.delayS).toBeGreaterThan(0.3);
    expect(said.text).toMatch(/gain is too high for that delay/);
    expect(said.text).toContain(`from 80 to about ${said.safeGain}`);

    const slow = runLive(hot, { seconds: 12, from: idle.state, pedal: () => 12, holdRpm: 2200 });
    expect(swing(slow.rows.slice(-60))).toBeLessThan(4);

    const cured = makeEngine({ preset: 'vq35de-revup', cal: { 'fuel.stftGain': said.safeGain } });
    const after = runLive(cured, { seconds: 25, from: idle.state });
    expect(swing(after.rows.slice(-160))).toBeLessThan(4);
    expect(S.trimHunt(after.state.ecu.log, cured.cal.fuel)).toBeNull();
  });

  it('a proportional part over 1 swings on its own, and that is the setting named', () => {
    const eng = makeEngine({ preset: 'vq35de-revup', cal: { 'fuel.stftP': 1.2 } });
    const said = S.trimHunt(runLive(eng, { seconds: 25 }).state.ecu.log, eng.cal.fuel);
    expect(said).toMatchObject({ safeP: 0.2, safeGain: eng.cal.fuel.stftGain });
    expect(said.text).toMatch(/proportional from 1\.2 to 0\.2/);
  });

  it('a save left at the old stock gain gets the new one; a gain a player set stays', () => {
    const old = (v) => { const c = S.defaultEcuCalibration({}); c.fuel.stftGain = v; delete c.fuel.stftP; return S.upgradeEcuCalibration(c).fuel; };
    expect(old(S.COEFF.STFT_GAIN).stftGain).toBe(S.defaultEcuCalibration({}).fuel.stftGain);
    expect(old(60).stftGain).toBe(60);
    expect(old(60).stftP).toBe(S.defaultEcuCalibration({}).fuel.stftP);
  });
});
