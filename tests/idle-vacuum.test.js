/**
 * What a tuner reads first: the manifold pressure at a warm idle and on the overrun, on the
 * running engine, and what a big cam does to it.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

/** A warm engine started on the stand and left to idle, then blipped and closed. */
function run(rig, { seconds = 14, pedal = (/** @type {number} */ _t) => /** @type {number} */ (0), idleRpm = null } = {}) {
  const cfg = rig.liveCfg({});
  if (idleRpm) cfg.ecu.cal.idle.target.z = cfg.ecu.cal.idle.target.z.map((z) => z - rig.derived.idleRpm + idleRpm);
  let s = { ...S.makeLiveState(), cranking: true, coolantC: 88, oilC: 88, ecu: { ...S.makeEcuLiveState(), sEct: 88 } };
  const rows = [];
  for (let i = 0; i < seconds * 20; i += 1) {
    s = S.liveStep(s, 0.05, { throttle: pedal(i * 0.05), load: 0 }, cfg);
    rows.push({ t: i * 0.05, rpm: s.rpm, running: s.running, map: s.live?.map, residual: s.live?.residualFrac, volts: s.ecu.log.at(-1) });
  }
  return rows;
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const spread = (xs) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

describe('manifold vacuum on the running engine', () => {
  // LS1: owners log 29-30 kPa on a warm C5 (Corvette Forum); its 650 RPM is GM's in Park.
  // VQ35DE: 650 +/- 50 RPM on Nissan's chart, and 20 inHg or more of vacuum, 23-33 kPa.
  it.each([['ls1', 27, 31], ['vq35de-revup', 23, 33]])('%s idles warm at its factory speed and vacuum', (preset, lo, hi) => {
    const idle = run(S.buildRig({ preset })).slice(-100);
    expect(idle.every((r) => r.running)).toBe(true);
    expect(mean(idle.map((r) => r.rpm))).toBeCloseTo(650, -1);
    expect(spread(idle.map((r) => r.rpm))).toBeLessThan(8);
    expect(mean(idle.map((r) => r.map))).toBeGreaterThan(lo);
    expect(mean(idle.map((r) => r.map))).toBeLessThan(hi);
  });

  it('the overrun holds air, not the deep vacuum of a shut plate, and the engine comes back to idle', () => {
    const rows = run(S.buildRig({ preset: 'vq35de-revup' }), { seconds: 26, pedal: (t) => (t > 12 && t < 13.2 ? 100 : 0) });
    const over = rows.filter((r) => r.t > 13.4 && r.rpm > 2500 && r.rpm < 5000);
    expect(over.length).toBeGreaterThan(5);
    expect(Math.min(...over.map((r) => r.map))).toBeGreaterThan(14);
    expect(Math.max(...over.map((r) => r.map))).toBeLessThan(28);
    const after = rows.slice(-60);
    expect(Math.min(...rows.filter((r) => r.t > 14).map((r) => r.rpm))).toBeGreaterThan(600);
    expect(Math.abs(mean(after.map((r) => r.rpm)) - 650)).toBeLessThan(15);
  });

  it('a big cam idles rougher on less vacuum, from the exhaust its overlap lets back in', () => {
    const stock = S.buildRig({ preset: 'ls1' });
    const engineConfig = { ...stock.build.engineConfig, camDuration: 236, exhaustCamDuration: 242, lsaDeg: 110, iclDeg: 106 };
    const cam = S.buildRig({ preset: 'ls1', build: { engineConfig } });
    const [a, b] = [stock, cam].map((rig) => run(rig, { seconds: 16, idleRpm: 950 }).slice(-120));
    expect(b.every((r) => r.running)).toBe(true);
    expect(mean(b.map((r) => r.residual))).toBeGreaterThan(mean(a.map((r) => r.residual)) + 0.1);
    expect(mean(b.map((r) => r.map))).toBeGreaterThan(mean(a.map((r) => r.map)) + 12);
    expect(spread(b.map((r) => r.rpm))).toBeGreaterThan(3 * spread(a.map((r) => r.rpm)));
  });

  it('the knock channels wander, differ by cylinder, and pull no spark at idle', () => {
    const rows = run(S.buildRig({ preset: 'vq35de-revup' })).slice(-100).map((r) => r.volts);
    expect(spread(rows.map((r) => r.kv1))).toBeGreaterThan(0.001);
    expect(Math.abs(mean(rows.map((r) => r.kv1)) - mean(rows.map((r) => r.kv3)))).toBeGreaterThan(0.002);
    expect(rows.every((r) => r.knockRetard === 0)).toBe(true);
    // and the mixture is held near its target, not frozen on it
    expect(spread(rows.map((r) => r.lambda))).toBeGreaterThan(0.002);
    expect(spread(rows.map((r) => r.lambda))).toBeLessThan(0.02);
  });
});

describe('the residual the gas exchange leaves', () => {
  it('is the one the cycle burns with, and a retarded exhaust cam lowers it against a high backpressure', () => {
    const p = S.buildRig({ preset: 'ls1' });
    const read = p.hw.veTruthByPhase[0].burnedAt;
    expect(read(2000, 30)).toBeGreaterThan(2 * read(2000, 100));
    const ej = S.buildRig({ preset: 'ej257' }).hw.veTruthByPhase[0].burnedAt;
    expect(ej(6400, 180, 30)).toBeLessThan(0.8 * ej(6400, 180, 0));
  });
});
