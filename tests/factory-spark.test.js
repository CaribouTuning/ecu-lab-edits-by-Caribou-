/**
 * A stock engine is not a finished tune. Its maker leaves spark under the best the engine would
 * take, and mixture richer than best power, so a tuner with nothing but the tables finds a little:
 * a few percent on a naturally aspirated engine, no more. The factory map used to be written at
 * best torque or the knock limit less two degrees, and a player tuning a stock engine could only
 * make it slower.
 */
import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { FACTORY_SPARK, factorySparkAt } from '../src/sim/factorySpark.js';
import { FACTORY_SPARK_NA } from '../src/sim/factorySparkNa.js';
import { makeEngine } from './ecuHarness.js';

/**
 * What spark and mixture alone gain at the power peak, percent of the stock pull: the band real
 * cars land in on the fuel the preset runs, and what it rests on (all read December 2026). A
 * `low` under the real band is this model's shortfall, said here rather than hidden: a real tune
 * also moves the cams, which these figures do not.
 */
const PEAK_GAIN = {
  // Bone-stock Track car, ECU flash only, same Dynojet: about +7 whp at 6200 and +12 at 5200
  // (my350z.com, 'Technosquare ECU dynojet results').
  vq35de: { low: 2, high: 4 },
  // A light bolt-on 2006 car: +5.7%, 9 of its 16 whp from mixture alone and the rest from cams
  // then spark (my350z.com, '2006 350Z before and after tune').
  'vq35de-revup': { low: 1.5, high: 5 },
  // 261 whp to about 270 with drop-in filters (my350z.com, 'UpRev tune on exhaust only HR'): 3-4%.
  vq35hr: { low: 1, high: 5 },
  // Hypertech on a G37: 303 to 306 whp; MotoIQ's G37S 308 to 311; EcuTek 321 to 335 bhp with cams.
  vq37vhr: { low: 1, high: 5 },
  // A tuner's 5-10 rwhp on a stock C5; one stock C5 gained nothing (corvetteforum.com).
  ls1: { low: 0.5, high: 4 },
  // Hypertech on a 2012 Challenger SRT8: 446 to 453 hp, +13 at 5200; a Scat Pack 421 to 440 whp.
  'hemi-392': { low: 1, high: 4.5 },
  // Perrin: 165 whp, +10 past the stock peak; four degrees alone about 2 whp (hpacademy.com).
  fa20d: { low: 1, high: 6 },
  // A stock E 63 against its flash: 413.6 to 431.8 rwhp (mbworld.org).
  m156: { low: 2, high: 5 },
};

const IDS = Object.keys(PEAK_GAIN);
const fullPull = (eng, timing, afr) => S.simulateSweep({ ...eng.pullArgs(100), timing, afr }).points;
const power = (points) => Math.max(...points.map((p) => p.torque * p.rpm));
const clean = (p) => !p.knock && !(p.knockPull > 0) && !p.leanRisk;

/** The best a tuner could make of each speed with spark and full-load mixture, knock-free. */
function tuned(eng) {
  const { timing, afr } = eng.tables;
  const richer = (to) => afr.map((row) => row.map((v) => (v < 14.6 ? to : v)));
  const pulls = [[0, afr]];
  for (const mix of [afr, richer(12.8)]) for (const d of [2, 4, 6, 8]) pulls.push([d, mix]);
  const runs = pulls.map(([d, mix]) => fullPull(eng, timing.map((row) => row.map((v) => v + d)), mix));
  return runs[0].map((_, i) => runs.map((r) => r[i]).filter(clean).reduce((a, b) => (b.torque > a.torque ? b : a)));
}

describe('a stock naturally aspirated engine has a tune left in it, and only a little', () => {
  it('covers every naturally aspirated engine that does not carry GM\'s own table', () => {
    const na = S.ENGINE_PRESETS.filter((p) => !p.induction.turboOn && !S.COEFF.GM_STOCK_WOT_SPARK[p.id]).map((p) => p.id);
    expect(Object.keys(FACTORY_SPARK_NA).sort()).toEqual(na.sort());
    expect(IDS.sort()).toEqual(na.sort());
  });

  it.each(IDS)('%s: stock is clean, and a clean tune gains what a real one does', (id) => {
    const eng = makeEngine({ preset: id });
    const pull = eng.pull(100);
    expect(pull.events.filter((e) => !e.note)).toEqual([]);
    expect(pull.points.every(clean)).toBe(true);
    const gain = 100 * (power(tuned(eng)) / power(pull.points) - 1);
    expect(gain).toBeGreaterThan(PEAK_GAIN[id].low);
    expect(gain).toBeLessThan(PEAK_GAIN[id].high);
  });

  it.each(IDS)('%s: TUNE lists timing to find on the stock map, and nothing past a limit', (id) => {
    const eng = makeEngine({ preset: id });
    const cc = S.INJECTOR_OPTS[eng.build.injIdx].cc;
    const advice = S.calibrationAdvice({
      ve: eng.tables.ve, veTruth: eng.veTruth, timing: eng.tables.timing, afr: eng.tables.afr, layout: eng.tables.layout, camAt: eng.camAt,
      derived: eng.derived, fuel: eng.fuel, mods: eng.build.mods, turboOn: false, boostCurve: eng.build.boostCurve,
      compressor: eng.compressor, turbine: eng.turbine, injectorCc: cc, ecuInjectorCc: eng.build.ecuInjectorCc,
      mafScalar: eng.build.mafScalar, mafErrorBase: S.mafErrorFactor(eng.build.mods, false), pull: eng.pull(100),
      exhaustDia: S.EXHAUST_DIA_OPTS[eng.build.exhaustDiaIdx].dia,
    });
    expect(advice.underAdvanced.length).toBeGreaterThan(0);
    expect(advice.overAdvanced).toEqual([]);
    expect(advice.wrongMix).toEqual([]);
  });
});

describe('whose spark it is', () => {
  it('RESET ALL TO STOCK gives the maker\'s map back', () => {
    const eng = makeEngine({ preset: 'vq35de' });
    expect(S.stockCalibrationFor(eng.build, eng.tables.layout).timing).toEqual(eng.tables.timing);
  });

  it('a base map for a changed engine is the physics\', not the maker\'s: its full-load spark sits the start-up retard under the best', () => {
    const eng = makeEngine({ preset: 'vq35de' });
    const base = S.baseMapFor({ ...eng.build, mods: { ...eng.build.mods, headers: true } }, eng.tables.layout);
    const L = S.layoutById(eng.tables.layout).timing;
    const row = L.load.indexOf(95);
    const at5500 = L.rpm.indexOf(5500);
    // The maker's log dips to about 21 at 5500; best torque less four degrees is about 24.5.
    expect(eng.tables.timing[row][at5500]).toBeLessThan(21.5);
    expect(base.timing[row][at5500]).toBeGreaterThan(23);
  });

  it('87 in an engine mapped for premium knocks at low speed; 93 on the stock map gains nothing', () => {
    const on = (label) => makeEngine({ preset: 'vq35de', build: { octaneIdx: S.FUEL_CHOICES.findIndex((f) => f.label === label) } }).pull(100);
    const [stock, regular, best] = ['91', '87', '93'].map(on);
    expect(regular.events.some((e) => e.type === 'knock')).toBe(true);
    expect(Math.max(...regular.points.map((p) => p.knockPull ?? 0))).toBeGreaterThan(1);
    expect(best.events.filter((e) => !e.note)).toEqual([]);
    expect(Math.abs(power(best.points) / power(stock.points) - 1)).toBeLessThan(0.005);
  });

  it('a plan only ever lowers spark, and says what it rests on', () => {
    for (const [id, plan] of Object.entries(FACTORY_SPARK)) {
      for (const rpm of [1000, 3000, 5000, 7000]) for (const best of [8, 22, 34]) expect(factorySparkAt(plan, rpm, 100, best), id).toBeLessThanOrEqual(best);
      expect(plan.note.length, id).toBeGreaterThan(20);
      if (plan.confidence !== 'estimate') expect(plan.sources.length, id).toBeGreaterThan(0);
    }
  });
});
