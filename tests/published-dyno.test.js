/**
 * The GM truck engines against engine-dyno tests of the same engines, stock inside: long-tube
 * dyno headers, an electric water pump, no accessories, tuned for best power. A maker's rating
 * is certified with the truck's manifolds, exhaust and accessories; these are the cleaner check.
 */
import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';

const LAST_INJECTOR = S.INJECTOR_OPTS.length - 1;

/** A pull of a preset as the dyno cell ran it, its calibration written for the parts. */
function dynoCell(id, { psi = 0, parts = {}, engine = {} } = {}) {
  const stock = S.buildRig({ preset: id });
  const build = {
    ...stock.build,
    exhaustDiaIdx: 4,
    mods: { ...stock.build.mods, intake: true, headers: true, exhaust: true, catalyst: 'none', intercooler: psi > 0 },
    ...(psi > 0 ? {
      turboOn: true, turbineIdx: 2, turbineCount: 1, compressorIdx: 2, octaneIdx: 2,
      injIdx: LAST_INJECTOR, ecuInjectorCc: S.INJECTOR_OPTS[LAST_INJECTOR].cc,
      boostCurve: [0, 2, psi * 0.7, psi, psi, psi, psi, psi],
    } : {}),
    ...parts,
    engineConfig: { ...stock.build.engineConfig, ...engine },
  };
  const cal = S.factoryCalibration({
    id: 'dyno', name: '', manufacturer: '', years: '', blurb: '', factory: /** @type {any} */ ({}), engine: build.engineConfig,
    induction: { turboOn: build.turboOn, turbineIdx: build.turbineIdx, turbineCount: build.turbineCount ?? 1, compressorIdx: build.compressorIdx, boost: build.boostCurve },
    parts: { injectorIdx: build.injIdx, exhaustDiaIdx: build.exhaustDiaIdx, octaneIdx: build.octaneIdx },
    mods: build.mods, fuel: S.tankFuel(build), fuelPlanId: id,
  }, null);
  const rig = S.buildRig({ preset: id, build: { ...build, mafScalar: cal.mafScalar, boostCurve: cal.boost } });
  const a = rig.pullArgs(100);
  const { points } = S.simulateSweep({
    ...a, ve: cal.ve, timing: cal.timing, afr: cal.afr, layout: cal.layout, mafScalar: cal.mafScalar,
    ecu: { ...a.ecu, cal: cal.ecu },
  });
  return {
    points,
    hp: Math.max(...points.map((p) => p.hp)) / S.DRIVETRAIN_EFF,
    tq: Math.max(...points.map((p) => p.torque)) / S.DRIVETRAIN_EFF,
  };
}

describe('stock truck engines against published engine-dyno tests', () => {
  it.each([
    // enginelabs.com "Making an easy 500 horsepower from a junkyard 4.8 LS with Comp Cams";
    // a second stock 4.8 made 335 hp and 345 lb-ft (streetmusclemag.com/?p=8891).
    ['lr4', {}, 335, 344],
    // streetmusclemag.com/?p=8990, stock heads, cam and truck intake.
    ['lm7', {}, 345, 381],
  ])('%s with long tubes', (id, opts, hp, tq) => {
    const r = dynoCell(id, opts);
    expect(Math.abs(r.hp / hp - 1)).toBeLessThan(0.06);
    expect(Math.abs(r.tq / tq - 1)).toBeLessThan(0.06);
  });

  it('a stock LQ4 makes about 404 hp the same way (streetmusclemag.com/?p=6159)', () => {
    expect(Math.abs(dynoCell('lq4').hp / 404 - 1)).toBeLessThan(0.05);
  });

  it('a stock-cam 5.3 on one turbo gains what a real one does per psi', () => {
    const na = dynoCell('lm7').hp;
    const boosted = dynoCell('lm7', { psi: 11 }).hp;
    // streetmusclemag.com/?p=3650: 359 hp naturally aspirated, 603 at 11 psi (+68%).
    expect(boosted / na).toBeGreaterThan(1.55);
    expect(boosted / na).toBeLessThan(1.80);
  });
});

describe('a cam swap on the VQ35DE, against MotoIQ\'s JWT C2 test', () => {
  // motoiq.com, 'Project 350Z: Testing Jim Wolf Technology C2 Camshafts': a car that already had
  // headers, high-flow cats and an exhaust. +13.3 whp to 239.5 at 6600 RPM (5.9%), up to 6 whp
  // lost below 4400. The cam is Jim Wolf's own card: 225 degrees at 0.050 in, 0.456 in lift,
  // centred 123 / 112, against the stock 205.5, 0.377 in, 125 / 112. Each has a calibration
  // written for it, as the car had on the dyno. Turned to 7000 RPM, as the article allows the
  // stock bottom end; it does not say where its own limiter was.
  const { mods, exhaustDiaIdx } = S.buildRig({ preset: 'vq35de' }).build;
  const car = (cam = {}) => dynoCell('vq35de', {
    parts: { exhaustDiaIdx, mods: { ...mods, intake: true, headers: true, exhaust: true, catalyst: 'metallic' } },
    engine: { redline: 7000, ...cam },
  });
  /** Wheel power at the pull's nearest point. */
  const near = ({ points }, rpm) => points.reduce((a, p) => (Math.abs(p.rpm - rpm) < Math.abs(a.rpm - rpm) ? p : a)).hp;

  it('gains about what the real one did up top, and gives up a little below 4400 RPM', () => {
    const before = car();
    const after = car({ camDuration: 225, exhaustCamDuration: 225, intakeLiftMm: 11.58, exhaustLiftMm: 11.58, iclDeg: 123, lsaDeg: 117.5 });
    expect(after.hp / before.hp - 1).toBeGreaterThan(0.04);
    expect(after.hp / before.hp - 1).toBeLessThan(0.08);
    const at6600 = near(after, 6600) - near(before, 6600);
    expect(at6600).toBeGreaterThan(7);
    expect(at6600).toBeLessThan(18);
    for (const rpm of [2500, 3500, 4300]) {
      expect(near(after, rpm)).toBeLessThan(near(before, rpm));
      expect(near(after, rpm)).toBeGreaterThan(near(before, rpm) - 7);
    }
  });
});
