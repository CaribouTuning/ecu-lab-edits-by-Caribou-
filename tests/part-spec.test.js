/** The engine's spec sheet (sim/partSpec.js): nothing moves without a figure, every figure is read. */

import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';
import { throttleBoreM } from '../src/sim/throttle.js';

const preset = S.ENGINE_PRESETS.find((p) => p.id === 'vq35de-revup');
const cfg = preset.engine;
const base = S.deriveEngine(cfg);
const at = (over) => S.deriveEngine({ ...cfg, ...over });
const cycle = (derived) => S.cycleInputsFor({
  rpm: 4800, mapKpa: 98, empKpa: 108, intakeK: 305, airChargeG: 0.68, burnedFuelG: 0.046, lambda: 0.88,
  fuel: S.FUEL_CHOICES[preset.parts.octaneIdx], derived,
});
const run = (derived) => S.runCycle({ ...cycle(derived), sparkBtdc: 22 });
const ve = (over) => S.hardwareVeAt({ ...cfg, ...over }, preset.mods)(4800, 98);

describe('the engine spec sheet', () => {
  it('adds nothing to an engine that states none of its parts', () => {
    for (const p of S.ENGINE_PRESETS) {
      if (S.PART_SPECS.some((s) => p.engine[s.key] != null)) continue;
      expect(S.partFiguresOf(p.engine), p.id).toEqual({});
    }
  });

  it('gives the same answer when an engine states exactly the shared figure', () => {
    const shared = Object.fromEntries(S.PART_SPECS.filter((s) => s.key !== 'throttleBoreMm')
      .map((s) => [s.key, s.shared({ stroke: cfg.stroke, displacementL: base.displacementL })]));
    const a = run(base); const b = run(at(shared));
    for (const k of ['imepGrossPa', 'peakPressurePa', 'knockIntegral', 'exhaustK', 'blowbyFrac']) {
      expect(b[k] / a[k], k).toBeCloseTo(1, 9);
    }
    expect(ve(shared) / ve({})).toBeCloseTo(1, 9);
  });

  it('a longer rod dwells the piston near TDC, so the charge is squeezed harder', () => {
    expect(at({ rodLengthMm: 170 }).rodRatio).toBeCloseTo(170 / 40.7, 6);
    expect(run(at({ rodLengthMm: 170 })).peakPressurePa).toBeGreaterThan(run(at({ rodLengthMm: 125 })).peakPressurePa);
    expect(S.pistonMotion(81.4, 7000, 3.0).peakAccelMs2).toBeGreaterThan(S.pistonMotion(81.4, 7000, 4.0).peakAccelMs2);
  });

  it('a cooler wall takes more heat, worn rings leak more', () => {
    expect(run(at({ chamberWallK: 400 })).imepGrossPa).toBeLessThan(run(base).imepGrossPa);
    expect(run(at({ blowbyPerBarS: 0.001 })).blowbyFrac).toBeGreaterThan(run(base).blowbyFrac * 3);
  });

  it('a slower chamber asks for more spark', () => {
    const mbt = (d) => S.mbtFromBurn(cycle(d).burnDeg, cycle(d).flameDevDeg);
    expect(mbt(at({ burnBaseDeg: 50 }))).toBeGreaterThan(mbt(base) + 2);
    expect(mbt(at({ flameDevDeg: 12 }))).toBeCloseTo(mbt(base) + 4, 6);
  });

  it('the breathing reads the plenum and the manifold', () => {
    expect(ve({ plenumL: 12 })).not.toBe(ve({}));
    expect(ve({ manifoldPrimaryMm: 450 })).not.toBe(ve({}));
  });

  it('a stated throttle is the throttle, for a deactivated engine too', () => {
    const d = at({ throttleBoreMm: 70 });
    expect(throttleBoreM(d)).toBe(0.07);
    expect(throttleBoreM({ ...d, displacementL: 1.7, whole: d })).toBe(0.07);
  });

  it('says where each figure came from, and never calls an unsourced one published', () => {
    const sheet = S.partSheet({ ...cfg, rodLengthMm: 144.2, plenumL: 3, partSources: { rodLengthMm: 'published' } },
      { displacementL: base.displacementL, throttleBoreM: throttleBoreM(base) });
    const by = Object.fromEntries(sheet.map((r) => [r.key, r]));
    expect(by.rodLengthMm).toMatchObject({ value: 144.2, source: 'published' });
    expect(by.plenumL.source).toBe('estimated');
    expect(by.chamberWallK).toMatchObject({ value: S.COEFF.WALL_TEMP_K, source: 'shared' });
    for (const r of sheet) expect(Number.isFinite(r.value) && r.value > 0, r.key).toBe(true);
  });
});
