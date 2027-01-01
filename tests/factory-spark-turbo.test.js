/**
 * The factory full-load spark of the turbo engines (factorySparkTurbo.js), and what a Stage 1 tune
 * makes over it. An owner tried to tune a stock engine for more power and could not: every
 * factory table was written at the physics' own best. On a turbo engine three things hold a stock
 * car down, as on the real ones: the maker's spark, the boost target and the torque limit.
 */
import { describe, expect, it } from 'vitest';

import { FACTORY_SPARK_TURBO } from '../src/sim/factorySparkTurbo.js';
import * as S from '../src/sim/index.js';
import { buildRig } from '../src/sim/rig.js';
import { sparkReport } from '../src/ui/components/advisorReports.js';

const IDS = ['n54', 'b58-m0', 'b58-m1', 'ea888-gti', 'ea888-r', 'fa20dit', 'ej257', '9a2-carrera', 'audi-25-tfsi', 'audi-40-tfsi', 'm177', 'rb26dett', '2jz-gte'];
const top = (pull, k) => Math.max(...pull.points.map((p) => p[k]));
const near = (pull, rpm) => pull.points.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));

/** Stock pulls, one an engine: every block below reads the same ones. */
const memo = new Map();
const stockPull = (id) => {
  if (!memo.has(id)) memo.set(id, buildRig({ preset: id }).pull(100));
  return memo.get(id);
};

/**
 * What a careful tuner writes: the physics' own table for the boost asked, 2 degrees under the knock limit
 * and at best torque where nothing knocks, on the fuel in the tank.
 * @param {string} id @param {{boost?: any, limitNm?: number, octaneIdx?: number}} set
 */
const tuned = (id, { boost, limitNm, octaneIdx }) => {
  const preset = S.presetById(id);
  const stock = S.applyPreset(preset);
  const oi = octaneIdx ?? stock.octaneIdx;
  const cal = S.factoryCalibration(/** @type {any} */ ({
    ...preset, id: 'tuned', stockOfId: null, fuelPlanId: id, factory: {},
    induction: { ...preset.induction, boost: boost ?? stock.boostCurve }, parts: { ...preset.parts, octaneIdx: oi },
  }));
  const limit = stock.ecu.torque.limitByRpm;
  const rig = buildRig({
    preset: id, build: { octaneIdx: oi, boostCurve: cal.boost },
    cal: limitNm ? { 'torque.limitByRpm': { ...limit, z: limit.z.map(() => limitNm) } } : {},
  });
  return S.simulateSweep({ ...rig.pullArgs(100), ve: cal.ve, timing: cal.timing, afr: cal.afr, layout: cal.layout });
};

it('every turbo engine in the catalogue has a plan', () => {
  expect(Object.keys(FACTORY_SPARK_TURBO).sort()).toEqual([...IDS].sort());
  expect(S.ENGINE_PRESETS.filter((p) => p.induction.turboOn).map((p) => p.id).sort()).toEqual([...IDS].sort());
});

describe.each(IDS)('%s: the stock car', (id) => {
  it('pulls clean, at its rating, with timing left under the knock limit and best torque', () => {
    const { factory } = S.presetById(id);
    const pull = stockPull(id);
    expect(pull.events.filter((e) => !e.note).map((e) => e.type)).toEqual([]);
    expect(Math.abs(top(pull, 'hp') / S.DRIVETRAIN_EFF / factory.crankHp - 1)).toBeLessThan(0.05);
    expect(Math.abs(top(pull, 'torque') / S.DRIVETRAIN_EFF / factory.crankTq - 1)).toBeLessThan(0.1);
    // Written at the physics' best, the room past the usual 2 degrees was under 1 on every one of them.
    // The STI's is small above 5000 RPM on purpose.
    expect(S.sparkLeftDeg({ ...pull, loadKpa: 100 })).toBeGreaterThan(1.5);
  });
});

describe('where a stock car was logged, the stock pull runs the logged timing', () => {
  it.each([
    ['n54', 3129, 12], ['n54', 5597, 10.875], // Banks Power's 335i, no knock retard
    ['b58-m0', 6500, 17.5], // Bimmerpost's B58 log thread, OEM stock
    ['m177', 6500, 13.5], // the M157, its predecessor, at the top of the rev range
  ])('%s at %i RPM: %f degrees', (id, rpm, deg) => {
    expect(Math.abs(near(stockPull(id), rpm).timing - deg)).toBeLessThan(2.5);
  });
});

describe('the torque limit is what holds a stock turbo car, and the game says so', () => {
  it('best-power timing alone makes an N54 nothing; raising the limit gives the power', () => {
    const stock = top(stockPull('n54'), 'hp');
    expect(top(tuned('n54', {}), 'hp') / stock).toBeLessThan(1.02);
    expect(top(tuned('n54', { limitNm: 2000 }), 'hp') / stock).toBeGreaterThan(1.1);
  });

  it('the log\'s note names the limit, timing as well as boost, and where to raise it', () => {
    const note = stockPull('n54').events.find((e) => e.type === 'torquelimit');
    expect(note?.fix).toMatch(/more boost or more timing changes nothing/);
    expect(note?.fix).toMatch(/TUNE → TORQUE/);
    expect(/** @type {any} */ (S.ECU_META.find((m) => m.path === 'torque.limitByRpm')).pro).toBeFalsy();
  });

  it('TUNE\'s timing advice carries the limit where it held the pull, and nothing where it did not', () => {
    const held = S.torqueHeldOn(stockPull('n54').points);
    expect(held?.limitNm).toBeGreaterThan(390);
    expect(S.torqueHeldOn(stockPull('2jz-gte').points)).toBeNull();
    const cell = { ri: 0, ci: 0, rpm: 3000, map: 150, current: 12, mbt: 22, knockCeiling: 18, suggested: 18, delta: 6 };
    const advice = { spark: [cell], overAdvanced: [], underAdvanced: [cell, cell, cell, cell, cell], pastMbt: [], torqueHeld: held };
    expect(sparkReport(advice, null).detail.torqueHeld).toEqual(held);
    expect(sparkReport(advice, { type: 'cell', row: 0, col: 0 }).detail.torqueHeld).toEqual(held);
    expect(sparkReport({ ...advice, torqueHeld: null }, null).detail.torqueHeld).toBeNull();
  });
});

describe('a Stage 1 tune on stock hardware makes about what the real one does', () => {
  /** Boost a Stage 1 asks for, and wheel power over stock, percent: [low, high]. */
  const STAGE_1 = /** @type {[string, number, number[], [number, number]][]} */ ([
    // N54: COBB's own 2009 335i, 93 octane: 240 to 313 whp, +30% (cobbtuning.com). On the factory
    // intercooler Banks measured (presets.js); with a 70% one here it was +42%.
    ['n54', 1, [0, 13, 14.5, 14.5, 13.5, 12.5, 11, 10], [22, 38]],
    // B58 M0: 370-380 whp on MHD Stage 1, 93 octane (bmwtuning.co). BMW underrates the engine and the
    // game holds the rating (272 whp), so the same car reads +36 to +40% here.
    ['b58-m0', 1, [0, 15, 17, 17, 17, 17, 16.5, 16], [32, 43]],
    // GTI: COBB Stage 1, 98 RON, 2017 GTI: +30% power, +39% torque.
    ['ea888-gti', 1, [0, 18, 23, 23, 21, 18, 15, 13], [24, 38]],
    // Golf R: COBB Stage 1: +13% on 95 RON, +19% on 98.
    ['ea888-r', 1, [0, 17, 22, 22, 21, 20, 17, 15], [8, 21]],
    // WRX: PRE Racing, 92 octane: 198 to 223 whp on COBB's map, 231 on its own: +13 and +17%. DSPORT saw +3%.
    ['fa20dit', 0, [0, 11, 18.5, 19, 18.5, 17, 14, 12], [6, 18]],
    // STI: 234 to 262 whp (DSPORT), 233 to 240 (Speed Academy), 260 to 285 (PERRIN): +3 to +12%.
    ['ej257', 0, [0, 9, 14, 17.5, 17, 16.5, 15, 14], [3, 13]],
    // 991.2 Carrera: COBB, 367 to 431 on 91 octane, +17%; a Mustang dyno day read 337 against 404, +20%.
    ['9a2-carrera', 0, [0, 15, 18, 18, 18, 17, 16, 15], [14, 26]],
    // RS 3: APR measured 420 stock, 459 on 91: +9%.
    // Real ones gain 10-15%; here the small hot side its early torque needs holds the top back (docs/accuracy.md 24).
    ['audi-25-tfsi', 0, [0, 13, 20, 23.5, 23.5, 23, 22, 21], [4, 15]],
    // S6: APR measured 480 stock, 553 on 91, +15%; an owner's Mustang dyno 369 to 396, +7%.
    ['audi-40-tfsi', 0, [0, 14, 17, 17, 17, 16, 14, 13], [7, 20]],
    // C 63 S: 470 to 538 whp on 93, tune only (mbworld.org): +14%.
    ['m177', 1, [0, 18, 21, 21, 21, 20, 18, 16], [9, 21]],
    // Supra: about 30 whp from 11-12 psi to 15 on the stock downpipe (a Supra owners' FAQ), on 275 stock:
    // +11%. The same 3.5 psi here.
    ['2jz-gte', 0, [0, 5, 12.3, 12.3, 12.3, 12.3, 12.3, 12.3], [8, 19]],
  ]);
  it.each(STAGE_1)('%s', (id, octaneIdx, boost, [lo, hi]) => {
    const pull = tuned(id, { boost, limitNm: 2000, octaneIdx });
    expect(pull.points.filter((p) => p.knockPull > 0)).toEqual([]);
    const gain = 100 * (top(pull, 'hp') / top(stockPull(id), 'hp') - 1);
    expect(gain).toBeGreaterThanOrEqual(lo);
    expect(gain).toBeLessThanOrEqual(hi);
  });
});

describe('the reserve is the stock car\'s alone', () => {
  it('RESET ALL TO STOCK gives the maker\'s spark; a base map for more boost is written to the physics', () => {
    const p = S.applyPreset(S.presetById('n54'));
    expect(S.stockCalibrationFor({ ...p }).timing).toEqual(p.timing);
    const base = S.baseMapFor(/** @type {any} */ ({ ...p }), p.layout);
    const L = S.layoutById(p.layout).timing;
    const row = L.load.findIndex((v, i) => v <= 175 && L.load[i] >= 140);
    const col = L.rpm.reduce((a, r, i) => (Math.abs(r - 5500) < Math.abs(L.rpm[a] - 5500) ? i : a), 0);
    // The base map starts 4 degrees short of the physics' own (START_UP_RETARD_DEG), still over BMW's.
    expect(base.timing[row][col]).toBeGreaterThan(p.timing[row][col]);
  });
});
