/**
 * The GM truck engines against engine-dyno tests of the same engines, stock inside: long-tube
 * dyno headers, an electric water pump, no accessories, tuned for best power. A maker's rating
 * is certified with the truck's manifolds, exhaust and accessories; these are the cleaner check.
 */
import { describe, expect, it } from 'vitest';
import * as S from '../src/sim/index.js';

const LAST_INJECTOR = S.INJECTOR_OPTS.length - 1;

/** A pull of a preset as the dyno cell ran it, its calibration written for the parts. */
function dynoCell(id, { psi = 0 } = {}) {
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
  };
  const cal = S.factoryCalibration({
    id: 'dyno', name: '', factory: {}, engine: build.engineConfig,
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
  // motoiq.com, 'Project 350Z: Testing Jim Wolf Technology C2 Camshafts': 261 degrees advertised
  // and 0.456 in (11.6 mm) lift, in place of the earlier DE's cam (about 208 at 0.050 in).
  // Measured: +13.3 whp up top, up to 6 whp lost below 4400 RPM.
  const { engineConfig } = S.applyPreset(S.presetById('vq35de-revup'));
  const stock = { camDuration: 208, exhaustCamDuration: 208 };
  const early = { ...engineConfig, ...stock, manifoldCam: stock, intakeLiftMm: 9.5, exhaustLiftMm: 9.3 };
  const pull = (over) => S.buildRig({ preset: 'vq35de-revup', build: { engineConfig: { ...early, ...over } } }).pull(100).points;
  const near = (points, rpm) => points.reduce((a, p) => (Math.abs(p.rpm - rpm) < Math.abs(a.rpm - rpm) ? p : a)).hp;

  it('gives up a little below 4400 RPM and gains up top', () => {
    const before = pull({});
    const after = pull({ camDuration: 226, exhaustCamDuration: 226, intakeLiftMm: 11.6, exhaustLiftMm: 11.6 });
    const low = near(after, 3500) - near(before, 3500);
    expect(low).toBeLessThan(0);
    expect(low).toBeGreaterThan(-12);
    expect(near(after, 6900) - near(before, 6900)).toBeGreaterThan(4);
  });
});
