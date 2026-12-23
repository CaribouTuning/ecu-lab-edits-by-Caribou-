// The cam card as an engine builder reads it: spring loads in pounds, lift against the
// springs, and the valve events where the cam is installed.
import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';

const ls1 = () => S.applyPreset(S.presetById('ls1')).engineConfig;

describe('valve springs in pounds', () => {
  it('puts a stock pushrod spring where a GM LS beehive sits', () => {
    // About 100 lb on the seat, 280-300 lb open at 0.55 in (GM LS6/LS2 beehive spring).
    const { seatLb, openLb, rateLbIn } = S.springLoads(50, 'ohv', 0.55);
    expect(seatLb).toBeGreaterThan(85);
    expect(seatLb).toBeLessThan(110);
    expect(openLb).toBeGreaterThan(260);
    expect(openLb).toBeLessThan(320);
    expect(rateLbIn).toBeGreaterThan(300);
  });

  it('runs an overhead-cam valvetrain on lighter springs than a pushrod one', () => {
    // A DOHC bucket follower moves far less mass: typically 50-70 lb seat.
    const dohc = S.springLoads(50, 'dohc', 0.4);
    expect(dohc.seatLb).toBeGreaterThan(50);
    expect(dohc.seatLb).toBeLessThan(70);
    expect(dohc.openLb).toBeLessThan(S.springLoads(50, 'ohv', 0.4).openLb);
  });
});

describe('lift against the springs', () => {
  it('floats a higher-lift cam sooner on the same springs, and a lower-lift one later', () => {
    const base = ls1();
    const typical = S.deriveEngine(base).floatRpm;
    const high = S.deriveEngine({ ...base, intakeLiftMm: 15.5, exhaustLiftMm: 15.5 }).floatRpm;
    // Under what the head's valves normally carry on both sides (the LS1's 1.55 in exhaust
    // valve normally lifts about 10.6 mm).
    const low = S.deriveEngine({ ...base, intakeLiftMm: 11, exhaustLiftMm: 9.5 }).floatRpm;
    expect(high).toBeLessThan(typical);
    expect(low).toBeGreaterThan(typical);
    // A real high-lift cam on stock springs loses a few hundred RPM, not thousands.
    expect(typical - high).toBeGreaterThan(150);
    expect(typical - high).toBeLessThan(1500);
  });

  it('moves the float speed by the side that asks most of its spring', () => {
    const base = ls1();
    const inOnly = S.deriveEngine({ ...base, intakeLiftMm: 15.5 }).floatRpm;
    const both = S.deriveEngine({ ...base, intakeLiftMm: 15.5, exhaustLiftMm: 15.5 }).floatRpm;
    expect(both).toBeLessThanOrEqual(inOnly);
  });

  it('recommends a spring that really holds a high-lift cam to the redline', () => {
    // The advice and the physics tell one story: the rate the pull log asks for is one at
    // which the valves stay on the lobes past the limiter, lift included.
    const cfg = { ...ls1(), camDuration: 236, exhaustCamDuration: 242, intakeLiftMm: 15.2, exhaustLiftMm: 15.2, redline: 7000 };
    const d = S.deriveEngine(cfg);
    const rate = S.springRateFor(cfg.redline, Math.max(cfg.camDuration, cfg.exhaustCamDuration), d.camLift);
    expect(rate).toBeGreaterThan(S.springRateFor(cfg.redline, Math.max(cfg.camDuration, cfg.exhaustCamDuration)));
    if (rate <= S.SPRING_RATE_MAX) {
      expect(S.deriveEngine({ ...cfg, springRate: rate }).floatRpm).toBeGreaterThanOrEqual(cfg.redline + S.COEFF.SPRING_MARGIN_RPM);
    }
  });

  it('does not float a cam sooner for more duration at the same stated lift', () => {
    // The same lift spread over more degrees accelerates the valve less: a grinder calls the
    // longer cam the easier one on the springs. Only with no lift stated does a longer cam
    // stand for the bigger cam that comes with more lift.
    const base = ls1();
    const long = { ...base, camDuration: base.camDuration + 16, exhaustCamDuration: base.exhaustCamDuration + 16 };
    expect(S.deriveEngine(long).floatRpm).toBeGreaterThanOrEqual(S.deriveEngine(base).floatRpm);
    const bare = (c) => ({ ...c, intakeLiftMm: undefined, exhaustLiftMm: undefined });
    expect(S.deriveEngine(bare(long)).floatRpm).toBeLessThan(S.deriveEngine(bare(base)).floatRpm);
  });

  it('leaves an engine without a cam card lift exactly as it was', () => {
    const { intakeLiftMm: _i, exhaustLiftMm: _e, ...bare } = ls1();
    const d = S.deriveEngine(bare);
    expect(d.camLift).toBeUndefined();
    expect(d.floatRpm).toBe(S.valveFloatRpm(d.springRate, Math.max(d.camDuration, d.exhaustCamDuration), d.valvetrain));
  });
});

describe('valve float by valvetrain', () => {
  it('floats a stock LS1 near where its owners report it, not at an overhead cam\'s speed', () => {
    const ls1 = S.presetById('ls1').engine;
    const d = S.deriveEngine(ls1);
    // Stock LS1 springs float from about 5,600-6,000 RPM once tired; new, a few hundred past
    // GM's 6,200 limiter.
    expect(d.floatRpm).toBeGreaterThan(6300);
    expect(d.floatRpm).toBeLessThan(6900);
    expect(S.valveFloatRpm(60, 196, 'ohv')).toBeLessThan(S.valveFloatRpm(60, 196, 'dohc'));
  });

  it('keeps every factory engine\'s valves on the cam past its own limiter', () => {
    for (const p of S.ENGINE_PRESETS) {
      expect(S.deriveEngine(p.engine).floatRpm, p.id).toBeGreaterThanOrEqual(p.engine.redline + S.COEFF.SPRING_MARGIN_RPM);
    }
  });

  it('sizes a pushrod engine\'s springs for its own valvetrain', () => {
    const cfg = { ...S.presetById('ls1').engine, redline: 7000 };
    const { camLift } = S.deriveEngine(cfg);
    const rate = S.springRateFor(cfg.redline, Math.max(cfg.camDuration, cfg.exhaustCamDuration), camLift, 'ohv');
    expect(S.deriveEngine({ ...cfg, springRate: rate }).floatRpm).toBeGreaterThanOrEqual(cfg.redline + S.COEFF.SPRING_MARGIN_RPM);
    expect(rate).toBeGreaterThan(S.springRateFor(cfg.redline, Math.max(cfg.camDuration, cfg.exhaustCamDuration), camLift && { ...camLift, valvetrain: 'dohc' }, 'dohc'));
  });
});

describe('cam card centreline alone', () => {
  it('keeps the model\'s lobe separation, so the whole cam moves (the exhaust with it)', () => {
    const ls1 = S.presetById('ls1').engine;
    const d0 = S.deriveEngine(ls1);
    const d = S.deriveEngine({ ...ls1, iclDeg: d0.intakeCentreDeg - 4 });
    expect(d.intakeCentreDeg).toBeCloseTo(d0.intakeCentreDeg - 4, 6);
    expect(d.exhaustCentreDeg).toBeCloseTo(d0.exhaustCentreDeg + 4, 6);
  });
});
