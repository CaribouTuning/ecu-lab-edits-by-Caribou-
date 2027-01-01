/**
 * What a turbine housing's size does: when boost comes in, what it costs ahead of the turbine and
 * what it leaves at the top. Checked against published housing swaps:
 *
 * - Garrett (garrettmotion.com, "Turbo tech: how to turbo..."): a GTX3076R Gen II on a 1.9 L Honda,
 *   0.83 to 1.01 A/R: full boost from 5250 to almost 6000 RPM, 50 whp more.
 * - GT3076R 0.63 to 0.82 on an S2000: about 250 RPM later (s2ki.com); about 300 (rennlist.com).
 *   GT3582R 0.63 to 0.82: about 300 (hybridz.org).
 * - Perrin reads those two housings at about 23 and 28 lb/min of exhaust (a GT3582R).
 * - Single-turbo 2JZ owners: full boost at 3200 (60 mm) to 4500 RPM (T67) (mkivsupra.net).
 * - A 6466 on a 2.0 L DSM: 30 psi at 4815 RPM in 3rd gear, 4050 in 5th (dsmtuners.com).
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { makeEngine, runLive } from './ecuHarness.js';

const [SMALL, MEDIUM, LARGE] = S.TURBINE_OPTS;
const compressorOf = (/** @type {string} */ size) => /** @type {any} */ (S.COMPRESSOR_OPTS.find((c) => c.size === size && !c.factory));
const derivedOf = (/** @type {string} */ id) => S.deriveEngine(/** @type {any} */ (S.presetById(id)).engine);

/** The turbo alone on an engine that fills to 95% at every speed, so only the turbo is on trial. */
const solve = (/** @type {any} */ e, /** @type {number} */ rpm, extra = {}) => S.solveInduction({
  rpm, loadKpa: S.BARO_KPA, turboOn: true, boostTargetPsi: e.psi, targetIsFinal: true, turbine: e.turbine, compressor: e.compressor,
  veAt: () => 95, derived: e.derived, intakeKAt: (b) => S.chargeTempK(b, true), lambda: 1, exhaustK: S.INDUCTION_REF_EXHAUST_K, ...extra,
});

/** Speed where a ramp first holds the target within half a psi. */
function fullBoostRpm(/** @type {any} */ e, rpmPerS = 500) {
  let last = null;
  for (let rpm = 1500; rpm <= 8000; rpm += 50) {
    last = solve(e, rpm, last ? { spool: { boostPsi: last.boostPsi, dtS: 50 / rpmPerS } } : {});
    if (last.boostPsi >= e.psi - 0.5) return rpm;
  }
  return Infinity;
}

const BUILDS = [
  { name: 'VQ35DE, 10 psi', derived: derivedOf('vq35de-revup'), compressor: compressorOf('large'), psi: 10 },
  { name: 'EJ257, 18 psi', derived: derivedOf('ej257'), compressor: compressorOf('medium'), psi: 18 },
  { name: '2JZ-GTE single, 18 psi', derived: derivedOf('2jz-gte'), compressor: compressorOf('large'), psi: 18 },
];

describe('the turbine as a nozzle', () => {
  it('passes what real housings of these sizes pass', () => {
    const [s, m, l] = [SMALL, MEDIUM, LARGE].map((t) => S.turbineChokeFlowLbMin(t.effectiveAreaM2));
    // Small sits by a GT3076R 0.82 or a GT3582R 0.63 (23), Medium past a GT3582R 0.82 (28).
    expect(s).toBeGreaterThan(18); expect(s).toBeLessThan(25);
    expect(m).toBeGreaterThan(28); expect(m).toBeLessThan(38);
    expect(l).toBeGreaterThan(42); expect(l).toBeLessThan(58);
  });

  it('holds almost nothing at low flow and pays in proportion at high flow', () => {
    const drop = (/** @type {number} */ kgS) => S.turbineBackPressureKpa(kgS, 1200, LARGE.effectiveAreaM2) - S.BARO_KPA;
    expect(drop(0.08) / drop(0.04)).toBeGreaterThan(3);
    expect(drop(0.8) / drop(0.4)).toBeLessThan(2.6);
  });

  it('raises a higher pulse on fewer cylinders and in a smaller housing', () => {
    const at = (/** @type {object} */ o) => S.pulseManifoldKpa({ exhaustFlowKgS: 0.08, exhaustK: 1150, effectiveAreaM2: MEDIUM.effectiveAreaM2, baroKpa: 101.3, blowdownMass: 0.7, cylPerScroll: 3, ...o });
    expect(at({})).toBeGreaterThan(at({ cylPerScroll: 6 }) * 1.2);
    expect(at({ effectiveAreaM2: SMALL.effectiveAreaM2 })).toBeGreaterThan(at({}) * 1.2);
  });
});

describe('when boost comes in', () => {
  for (const b of BUILDS) {
    it(`${b.name}: a housing one A/R step up comes in 150 to 900 RPM later, as swapped ones do`, () => {
      const base = { ...MEDIUM };
      const up = { ...base, effectiveAreaM2: base.effectiveAreaM2 * (28 / 23) };
      // On the Medium compressor: a Large one's surge line can be what holds the boost back.
      const swap = { ...b, compressor: compressorOf('medium') };
      const later = fullBoostRpm({ ...swap, turbine: up }) - fullBoostRpm({ ...swap, turbine: base });
      expect(later).toBeGreaterThanOrEqual(150);
      expect(later).toBeLessThanOrEqual(900);
    });

    it(`${b.name}: Small, then Medium, then Large, and Large is a big step`, () => {
      const [s, m, l] = [SMALL, MEDIUM, LARGE].map((turbine) => fullBoostRpm({ ...b, turbine }));
      expect(m).toBeGreaterThanOrEqual(s);
      expect(l).toBeGreaterThanOrEqual(m + 300);
      expect(l).toBeGreaterThanOrEqual(s + 500);
      expect(l).toBeLessThanOrEqual(m + 1800);
    });
  }

  it('a big single on a 2JZ is up where owners see it, 3200 to 4500 RPM', () => {
    const rpm = fullBoostRpm({ ...BUILDS[2], turbine: LARGE });
    expect(rpm).toBeGreaterThanOrEqual(3200);
    expect(rpm).toBeLessThanOrEqual(4500);
  });
});

describe('the shaft takes time', () => {
  const jz = { ...BUILDS[2], turbine: LARGE };

  it('a quick ramp has boost later than a slow one, and both later than an engine held at each speed', () => {
    const steady = fullBoostRpm(jz, 1);
    const [slow, dyno, quick] = [250, 500, 1500].map((r) => fullBoostRpm(jz, r));
    expect(dyno).toBeGreaterThan(steady + 100);
    expect(dyno).toBeGreaterThanOrEqual(slow);
    expect(quick).toBeGreaterThan(dyno + 200);
  });

  it('never makes more than the steady balance, and gets there given time', () => {
    for (const rpm of [2500, 3500, 4500]) {
      const held = solve(jz, rpm).boostPsi;
      let b = 0; let last = -1;
      for (let i = 0; i < 400; i += 1) {
        b = solve(jz, rpm, { spool: { boostPsi: b, dtS: 0.05 } }).boostPsi;
        expect(b).toBeGreaterThanOrEqual(last - 1e-6);
        expect(b).toBeLessThanOrEqual(held + 1e-6);
        last = b;
      }
      expect(b).toBeCloseTo(held, 0);
    }
  });

  it('climbs the same whether the time is cut fine or coarse', () => {
    const after = (/** @type {number} */ steps) => { let b = 0; for (let i = 0; i < steps; i += 1) b = solve(jz, 3600, { spool: { boostPsi: b, dtS: 0.6 / steps } }).boostPsi; return b; };
    expect(Math.abs(after(3) - after(30))).toBeLessThan(0.8);
  });

  it('LIVE waits longer for a Large than for a Small', () => {
    const p = S.applyPreset(S.presetById('vq35de-revup'));
    const wait = (/** @type {number} */ turbineIdx) => {
      const eng = makeEngine({ preset: 'vq35de-revup', build: { turboOn: true, turbineIdx, compressorIdx: 2, boostCurve: S.RPM.map(() => 8), octaneIdx: 3, mods: { ...p.mods, intercooler: true } } });
      const { rows } = runLive(eng, { seconds: 7, pedal: (t) => (t < 4 ? 12 : 100), holdRpm: 2500 });
      return rows.slice(80).findIndex((r) => r.boost >= 6);
    };
    const [small, large] = [wait(0), wait(2)];
    expect(small).toBeGreaterThanOrEqual(0);
    expect(large).toBeGreaterThanOrEqual(small + 6);
  }, 120000);
});

describe('what the size is traded for, on the dyno', () => {
  const p = S.applyPreset(S.presetById('vq35de-revup'));
  const pulls = [0, 1, 2].map((turbineIdx) => makeEngine({
    preset: 'vq35de-revup',
    build: { turboOn: true, turbineIdx, compressorIdx: 2, boostCurve: S.RPM.map(() => 10), octaneIdx: 3, injIdx: S.INJECTOR_OPTS.findIndex((o) => o.cc === 850), ecuInjectorCc: 850, mods: { ...p.mods, intercooler: true } },
  }).pull(100, { legacy: true }));
  const point = (/** @type {any} */ r, /** @type {number} */ rpm) => r.points.find((/** @type {any} */ q) => q.rpm === rpm);

  it('less exhaust pressure per intake pressure and more power at the top, the bigger it is', () => {
    const [s, m, l] = pulls.map((r) => point(r, 6500));
    const ratio = (/** @type {any} */ q) => q.emp / q.map;
    // HP Academy's tutors: 1.5 to 2.5 times is usual for road-car sized turbos, 1 about the best.
    expect(ratio(s)).toBeGreaterThan(1.8); expect(ratio(s)).toBeLessThan(2.8);
    expect(ratio(m)).toBeLessThan(ratio(s) - 0.3);
    expect(ratio(l)).toBeLessThan(ratio(m) - 0.2);
    expect(pulls[1].peakHp).toBeGreaterThan(pulls[0].peakHp * 1.05);
    expect(pulls[2].peakHp).toBeGreaterThan(pulls[1].peakHp * 1.05);
  });

  it('less torque below 2500 RPM, the bigger it is', () => {
    const [s, m, l] = pulls.map((r) => point(r, 2000).torque);
    expect(m).toBeLessThan(s * 0.99);
    expect(l).toBeLessThan(m * 0.9);
  });
});

describe('the pull log', () => {
  it('names a turbo still spooling above 4000 RPM as one too big, not one too small', () => {
    const eng = makeEngine({ preset: 'ej257', build: { turbineIdx: 2, turbineCount: 2, compressorIdx: 1, boostCurve: S.RPM.map(() => 16), octaneIdx: 3 } });
    const r = eng.pull(100, { legacy: true });
    const e = r.events.find((/** @type {any} */ x) => x.type === 'underboost');
    expect(e?.msg).toContain('still spooling');
    expect(e?.fix).toContain('smaller turbine housing');
  });
});
