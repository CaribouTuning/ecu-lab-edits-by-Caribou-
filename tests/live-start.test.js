/**
 * Starting, idling and breathing on the day: what a tuner sees before the first pull.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { runLive } from './ecuHarness.js';

/** One of each kind: naturally aspirated, pushrod, turbo, flat four. */
const ENGINES = ['vq35de-revup', 'ls1', 'b58-m0', 'fa20d'];

describe.each(ENGINES)('%s starts and idles', (preset) => {
  const eng = S.buildRig({ preset });

  it.each([-15, 0, 20, 88])('catches from %i °C within a second and stays running', (coolantC) => {
    const { rows, state } = runLive(eng, { seconds: 12, coolantC });
    const caught = rows.findIndex((r) => r.running);
    expect(caught, 'never fired').toBeGreaterThanOrEqual(0);
    expect(caught * 0.05).toBeLessThan(1);
    expect(state.running).toBe(true);
  });

  it('idles fast when cold and slow when warm', () => {
    const idle = (coolantC) => {
      const { rows } = runLive(eng, { seconds: 14, coolantC });
      const last = rows.slice(-60).map((r) => r.rpm);
      return last.reduce((a, b) => a + b, 0) / last.length;
    };
    const cold = idle(-15);
    const warm = idle(88);
    expect(cold).toBeGreaterThan(warm + 200);
    expect(cold).toBeLessThan(1500);
    expect(warm).toBeGreaterThan(550);
    expect(warm).toBeLessThan(950);
  });

  it('idles at a manifold vacuum a gauge would show, 22-45 kPa absolute', () => {
    const { rows } = runLive(eng, { seconds: 12, coolantC: 88 });
    const map = rows.slice(-40).map((r) => r.map).reduce((a, b) => a + b, 0) / 40;
    expect(map).toBeGreaterThan(22);
    expect(map).toBeLessThan(46);
  });
});

describe("the day's air", () => {
  const F = (f) => ((f - 32) * 5) / 9 + 273.15;

  it('SAE J1349 is 1 on its own standard day, and corrects a hot or thin one upward', () => {
    expect(S.saeJ1349Factor({ ambientK: 298, baroKpa: 99 })).toBeCloseTo(1, 6);
    expect(S.saeJ1349Factor({ ambientK: F(100), baroKpa: 99 })).toBeGreaterThan(1.01);
    expect(S.saeJ1349Factor({ ambientK: 298, baroKpa: 83 })).toBeGreaterThan(1.15);
    expect(S.saeJ1349Factor({ ambientK: F(40), baroKpa: 101.3 })).toBeLessThan(1);
  });

  it('a naturally aspirated engine corrected for the day reads near the same on a hot day and a cool one', () => {
    const read = (ambientK) => {
      const env = S.envFrom({ ambientC: ambientK - 273.15, altitudeM: 0 });
      const raw = S.buildRig({ preset: 'ls1', env: { ambientC: ambientK - 273.15, altitudeM: 0 } }).pull(100).peakHp;
      return { raw, corrected: raw * S.saeJ1349Factor(env) };
    };
    const cool = read(F(50));
    const hot = read(F(95));
    expect(cool.raw).toBeGreaterThan(hot.raw * 1.02);
    expect(Math.abs(cool.corrected / hot.corrected - 1)).toBeLessThan(0.03);
  });
});

describe('a pull that cannot fire', () => {
  it('reads no power rather than negative power', () => {
    const p = S.buildRig({ preset: 'ls1', faults: { oil: 'low' } }).pull(100);
    expect(p.peakHp).toBe(0);
    expect(p.events.map((e) => e.type)).toContain('oilprot');
  });
});
