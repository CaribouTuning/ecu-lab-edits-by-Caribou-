/**
 * The LIVE engine's diagnostics: which code a fault sets, when the lamp comes on, and the
 * protections that depend on the sensor a code is about.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeEngine, runLive } from './ecuHarness.js';

const codes = (s) => Object.keys(s.ecu.dtc.codes);
const restart = (s) => ({ ...s, rpm: 0, running: false, cranking: true });

describe('fault codes', () => {
  it('stores none on a healthy engine, idling, revved and held under load', () => {
    const { state } = runLive(makeEngine({ preset: 'vq35de-revup' }), { seconds: 14, pedal: (t) => (t < 6 ? 0 : 60), holdRpm: 3000 });
    expect(state.running).toBe(true);
    expect(codes(state)).toEqual([]);
  });

  it.each([
    ['map', 'P0108', 'P0107'], ['iat', 'P0113', 'P0112'], ['ect', 'P0118', 'P0117'], ['tps', 'P0123', 'P0122'],
    ['wideband', 'P0132', 'P0131'], ['fuelPressure', 'P0193', 'P0192'], ['oilPressure', 'P0523', 'P0522'],
  ])('an open and a shorted %s set %s and %s, and the lamp', (sensor, open, short) => {
    for (const [fault, id] of [['open', open], ['short', short]]) {
      const { state } = runLive(makeEngine({ faults: { [sensor]: fault } }), { seconds: 3 });
      expect(codes(state)).toContain(id);
      expect(S.milOn(state.ecu.dtc)).toBe(true);
    }
  });

  it('a sensor reading wrong but believable sets no circuit code', () => {
    const { state } = runLive(makeEngine({ faults: { iat: 'bias' } }), { seconds: 4 });
    expect(codes(state)).not.toContain('P0112');
    expect(codes(state)).not.toContain('P0113');
  });

  it('a lean base tune is pending on one drive and lights the lamp on the next', () => {
    const stock = makeEngine({ preset: 'vq35de-revup' });
    const eng = makeEngine({ preset: 'vq35de-revup', build: { mafScalar: stock.build.mafScalar * 0.68 } });
    const drive = { seconds: 45, pedal: () => 12, holdRpm: 2500 };
    const one = runLive(eng, drive).state;
    expect(one.ecu.dtc.codes.P0171).toMatchObject({ confirmed: false });
    expect(S.milOn(one.ecu.dtc)).toBe(false);
    const two = runLive(eng, { ...drive, from: restart(one) }).state;
    expect(two.ecu.dtc.codes.P0171).toMatchObject({ confirmed: true });
    expect(two.ecu.dtc.codes.P0171.freeze.ltft).toBeGreaterThan(5);
    // Cleared from the panel, it starts again.
    const cleared = runLive({ ...eng, liveCfg: (aux) => eng.liveCfg({ ...aux, dtcClears: 1 }) }, { seconds: 0.05, from: two }).state;
    expect(codes(cleared)).toEqual([]);
  });

  it('every code a test can set is one the panel can explain', () => {
    for (const [id, f] of Object.entries(S.FAULT_CODES)) {
      expect(id).toMatch(/^P([01]\d{3}|34\d{2})$/);   // P1xxx is a maker's own: Nissan's VVEL codes. P34xx is cylinder deactivation's
      for (const k of ['name', 'means', 'check']) expect(f[k].length).toBeGreaterThan(10);
    }
  });
});

describe('what a sensor fault does to the ECU', () => {
  it('low oil cuts fuel and sets P0524; with the sensor unplugged the ECU cannot see it', () => {
    const low = { 'protect.oilMinKpa': { x: [800, 8000], z: [900, 900] } };
    const seen = runLive(makeEngine({ cal: low }), { seconds: 6 });
    expect(seen.rows.some((r) => r.protect.includes('oil pressure'))).toBe(true);
    expect(codes(seen.state)).toContain('P0524');
    const blind = runLive(makeEngine({ cal: low, faults: { oilPressure: 'open' } }), { seconds: 6 });
    expect(blind.rows.some((r) => r.protect.includes('oil pressure'))).toBe(false);
    expect(codes(blind.state)).toContain('P0523');
  });

  it('a dead wideband ends closed loop', () => {
    const { state } = runLive(makeEngine({ faults: { wideband: 'open' } }), { seconds: 8 });
    expect(state.closedLoop).toBe(false);
    expect(Math.abs(state.stft)).toBeLessThan(0.5);
  });

  it('LIVE knock control listens only inside its window, as the dyno does', () => {
    const run = (cal) => {
      const eng = makeEngine({ preset: 'vq35de-revup', cal });
      for (const row of eng.tables.timing) row.forEach((v, i) => { row[i] = v + 12; });
      return Math.max(...runLive(eng, { seconds: 12, pedal: (t) => (t < 4 ? 0 : 100), holdRpm: 3000 }).rows.map((r) => r.knockRetard));
    };
    expect(run({})).toBeGreaterThan(1);
    expect(run({ 'ignition.knockMinRpm': 6500 })).toBe(0);
  });

  it('LIVE holds the torque limit of its gear', () => {
    const limited = makeEngine({ cal: { 'torque.limitByGear': { x: [1, 6], z: [120, 120] } } });
    const { rows } = runLive(limited, { seconds: 10, pedal: (t) => (t < 4 ? 0 : 100), holdRpm: 3500 });
    expect(rows.some((r) => r.protect.includes('torque'))).toBe(true);
  });
});
