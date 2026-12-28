/**
 * A stock engine at altitude: the ECU reads its fuel table as a share of the air outside
 * (strategy.js `ambientNormalized`), so wide open is wide open on any day. It reads its VE and
 * cam tables the same way, because the engine's own filling follows that ratio: on raw pressure,
 * a stock B58 ran 4% lean on boost at 1600 m, tripped its lean protection and wore its valves.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { ambientNormalized } from '../src/sim/ecu/strategy.js';
import { makeEngine, runLive } from './ecuHarness.js';

const pull = (altitudeM, preset = 'vq35de-revup') => makeEngine({ preset, env: { altitudeM } }).pull(100);
const at = (r, rpm) => r.points.find((p) => p.rpm === rpm);

describe('ambientNormalized', () => {
  it('is the identity at sea level, so a default day reads exactly as it always did', () => {
    for (const kpa of [20, 55, 100, 150, 210]) expect(ambientNormalized(kpa, S.BARO_KPA)).toEqual({ mapKpa: kpa, scale: 1 });
  });

  it('reads wide open as wide open: ambient is the same row at any altitude', () => {
    for (const baro of [95, 89, 79.5, 70]) expect(ambientNormalized(baro, baro).mapKpa).toBeCloseTo(S.BARO_KPA, 9);
  });

  it('scales part throttle with the air, and reads boost as it is from ambient up', () => {
    const baro = 80;
    expect(ambientNormalized(40, baro).mapKpa).toBeCloseTo(40 * S.BARO_KPA / baro, 9);
    expect(ambientNormalized(baro + 30, baro)).toEqual({ mapKpa: S.BARO_KPA + 30, scale: 1 });
    // Continuous where the two meet.
    expect(ambientNormalized(baro + 1e-9, baro).mapKpa).toBeCloseTo(ambientNormalized(baro, baro).mapKpa, 6);
  });
});

describe('a stock engine at altitude', () => {
  it('keeps its wide-open enrichment: the same lambda at 2000 m as at sea level', () => {
    // Read unnormalized, 78 kPa was a cruise cell: lambda 0.84 at sea level, 1.00 at 2000 m.
    const sea = pull(0); const high = pull(2000);
    for (const rpm of [3000, 4500, 6000]) expect(at(high, rpm).lambda).toBeCloseTo(at(sea, rpm).lambda, 1);
  });

  it('makes less power the higher it goes, by about what the air takes and the friction does not give back', () => {
    const peaks = [0, 1000, 2000, 3000].map((a) => pull(a).peakHp);
    for (let i = 1; i < peaks.length; i += 1) expect(peaks[i]).toBeLessThan(peaks[i - 1]);
    // Pressure alone: 0.887 at 1000 m, 0.785 at 2000 m. Friction is not thinner air, so
    // brake power falls a little faster than the pressure does.
    expect(peaks[1] / peaks[0]).toBeGreaterThan(0.82);
    expect(peaks[1] / peaks[0]).toBeLessThan(0.89);
    expect(peaks[2] / peaks[0]).toBeGreaterThan(0.70);
    expect(peaks[2] / peaks[0]).toBeLessThan(0.79);
  });
});

describe('a stock turbo engine at 1600 m', () => {
  /** How far off its target the worst open-loop point ran, share. */
  const worstMiss = (p) => Math.max(...p.points.filter((q) => q.openLoop).map((q) => Math.abs(q.sensedLambda / (q.afrCommanded / 14.7) - 1)));
  // All thirteen were run by hand at both throttles; these are the ones that were worst before.
  it.each(['b58-m0', 'ea888-gti', 'audi-25-tfsi', 'ej257'])('%s: holds its mixture and wears nothing, at full and part throttle', (preset) => {
    const eng = makeEngine({ preset, env: { altitudeM: 1600 } });
    for (const throttle of [100, 40]) {
      const p = eng.pull(throttle);
      expect(worstMiss(p), `${throttle}%`).toBeLessThan(0.02);
      expect(p.events.map((e) => e.type).filter((t) => ['lean', 'leanprot', 'valve', 'missedmix'].includes(t)), `${throttle}%`).toEqual([]);
      expect(p.wear.valve + p.wear.piston, `${throttle}%`).toBe(0);
    }
  }, 120_000);
});

describe('Correct VE from logs at altitude', () => {
  const PRESET = 'ej257';
  const stock = S.applyPreset(S.presetById(PRESET));
  const axes = S.layoutById(stock.layout).ve;
  const low = () => stock.ve.map((r) => r.map((v) => v * 0.93));
  const engine = (altitudeM, ve) => { const e = makeEngine({ preset: PRESET, env: { altitudeM } }); e.tables.ve = ve; return e; };

  it('a VE table 7% low comes right from the pulls, in the cells the ECU read', () => {
    let ve = low(); let p;
    for (let i = 0; i < 4; i += 1) {
      p = engine(1600, ve).pull(100);
      ve = S.applyVeCorrections(ve, S.veCorrections(S.veSamplesFromPull(p.points), axes).ratio, 1);
    }
    expect(p.events.map((e) => e.type)).not.toContain('missedmix');
    const off = ve.flatMap((r, ri) => r.map((v, ci) => Math.abs(v / stock.ve[ri][ci] - 1)));
    // Sorted by raw pressure instead, one cell ended 26% out.
    expect(Math.max(...off)).toBeLessThan(0.08);
  }, 120_000);

  it('a LIVE log teaches the table the same numbers in the mountains as at the coast', () => {
    const learned = (altitudeM) => {
      const ve = low();
      const { rows } = runLive(engine(altitudeM, ve), { seconds: 24, holdRpm: 4000, pedal: (t) => (t < 6 ? 0 : Math.min(100, 15 + (t - 6) * 5)) });
      return S.applyVeCorrections(ve, S.veCorrections(S.veSamplesFromLive(rows, ve, axes), axes).ratio, 1);
    };
    const coast = learned(0); const mountain = learned(1600);
    const ci = axes.rpm.indexOf(4000);
    const both = axes.load.map((load, ri) => ({ load, coast: coast[ri][ci] / stock.ve[ri][ci], mountain: mountain[ri][ci] / stock.ve[ri][ci] }))
      .filter((c) => Math.abs(c.coast - 0.93) > 1e-6 && Math.abs(c.mountain - 0.93) > 1e-6);
    expect(both.length).toBeGreaterThan(5);
    for (const c of both) expect(Math.abs(c.mountain - c.coast), `${c.load} kPa`).toBeLessThan(0.035);
  }, 60_000);
});
