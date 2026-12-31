/**
 * A log sorted onto a table's cells: the same share of a sample to a cell as the ECU blends,
 * the same rows as Correct VE from logs uses, and the wideband read against the moment whose
 * exhaust it was in.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

import { makeEngine, runLive } from './ecuHarness.js';
import { seedRandomPerTest } from './seededRandom.js';

seedRandomPerTest();

const axes = { rpm: [1000, 2000, 3000, 4000], load: [100, 80, 60, 40], loadUnit: /** @type {'kPa'} */ ('kPa') };
const flat = (v) => axes.load.map(() => axes.rpm.map(() => v));

describe('binning', () => {
  it('shares a sample between the four cells round it, as the table is read', () => {
    const cells = S.binSamples(Array.from({ length: 4 }, () => ({ rpm: 2250, load: 90, value: 8 })), axes);
    expect(cells[0][1]?.hits).toBeCloseTo(1.5, 9);
    expect(cells[1][1]?.hits).toBeCloseTo(1.5, 9);
    // An eighth of each sample: less than a cell needs to count at all.
    expect(cells[0][2]).toBeNull();
    expect(cells[2][1]).toBeNull();
    expect(cells[0][1]?.mean).toBeCloseTo(8, 9);
  });

  it('means by weight, keeps the largest, and reads past an end as the end', () => {
    const cells = S.binSamples([{ rpm: 3000, load: 80, value: 0 }, { rpm: 3000, load: 80, value: 0 }, { rpm: 3500, load: 80, value: 6 }, { rpm: 9000, load: 80, value: 2 }], axes);
    expect(cells[1][2]?.mean).toBeCloseTo(3 / 2.5, 9);
    expect(cells[1][2]?.max).toBe(6);
    expect(cells[1][3]?.hits).toBeCloseTo(1.5, 9);
  });

  it('leaves out cells with less data than asked for', () => {
    const samples = [...Array.from({ length: 3 }, () => ({ rpm: 2000, load: 60, value: 1 })), { rpm: 3000, load: 60, value: 1 }];
    const count = (n) => S.binSamples(samples, axes, n).flat().filter(Boolean).length;
    expect([count(0), count(3), count(4)]).toEqual([2, 1, 0]);
  });
});

describe('the histogram and Correct VE from logs are one reading', () => {
  // A table 10% low, pulled at full throttle.
  const eng = makeEngine();
  eng.tables.ve = eng.tables.ve.map((r) => r.map((v) => v * 0.9));
  const { points } = eng.pull(100);
  const ve = S.layoutById('game').ve;

  it('has data in the same cells, as much of it, and the same error where the correction is the plain mean', () => {
    const { samples } = S.readPull(points);
    expect(samples).toEqual(S.veSamplesFromPull(points));
    const cells = S.binSamples(S.mixtureFrom(samples), ve);
    const corr = S.veCorrections(samples, ve);
    let n = 0;
    ve.load.forEach((_, ri) => ve.rpm.forEach((__, ci) => {
      const c = corr.cell[ri][ci];
      expect(cells[ri][ci]?.hits ?? null).toEqual(c ? c.weight : null);
      if (!c) return;
      n += 1;
      // The mixture's own error holds the MAF's share, which the correction takes out.
      expect(1 + cells[ri][ci].mean / 100).toBeCloseTo(c.lambdaRatio * c.trim, 2);
    }));
    expect(n).toBeGreaterThan(4);
  });

  it('every point is either used or counted under a reason', () => {
    const { samples, left } = S.readPull(points);
    expect(samples.length + Object.values(left).reduce((a, b) => a + b, 0)).toBe(points.length);
    const cut = S.readPull([{ ...points[5], cutPct: 40 }, { ...points[5], nitrousLbMin: 2 }, { ...points[5], openLoop: false, stft: null }]);
    expect(cut).toEqual({ samples: [], left: { cut: 1, nitrous: 1, closed: 1 } });
  });

  it('raising the least hits drops the thinly logged cells from the correction as well', () => {
    const { samples } = S.readPull(points);
    const all = S.veCorrections(samples, ve);
    const some = S.veCorrections(samples, ve, 6);
    expect(some.cells).toBeGreaterThan(0);
    expect(some.cells).toBeLessThan(all.cells);
    some.cell.flat().forEach((c) => { if (c) expect(c.weight).toBeGreaterThanOrEqual(6); });
  });

  it('knock is counted on every firing point, on the load the ECU read', () => {
    const p = { rpm: 3000, map: 95, sensedMap: 98, knockPull: 3 };
    expect(S.knockFromPull([p, { ...p, cutPct: 100 }])).toEqual([{ rpm: 3000, load: 98, value: 3 }]);
    expect(S.knockFromPull([{ ...p, ecuLoad: 60 }])[0].load).toBe(60);
    expect(S.knockFromPull([{ ...p, airCharge: 0.62 }], 'mg/cyl')[0].load).toBeCloseTo(620, 9);
    expect(S.knockFromPull([p], 'g/cyl')).toEqual([]);
    const row = { running: true, rpm: 3000, sMap: 70, knockRetard: 2, ae: 40 };
    expect(S.knockFromLive([row, { ...row, running: false }, { ...row, ecuLoad: 50 }]).map((s) => s.load)).toEqual([70, 50]);
    expect(S.knockFromLive([row], 'g/cyl')).toEqual([]);
  });
});

describe('the wideband is late', () => {
  // The table reads 20% too little air at 80 kPa and is right at 40, and the engine climbs
  // slowly from one to the other: 2 kPa a row, inside what counts as steady.
  const DELAY = 0.3; const LAG = 0.1;
  const errorAt = (kpa) => 1 + 0.2 * Math.min(1, Math.max(0, (kpa - 40) / 40));
  const mapAt = (t) => 40 + 40 * Math.min(1, Math.max(0, t - 6));
  const log = (withFields) => Array.from({ length: 200 }, (_, i) => {
    const t = i * 0.05;
    return {
      t, running: true, rpm: 3000, ect: 90, sMap: mapAt(t), veTable: 70, lambdaTarget: 1, stft: 0, ltft: 0, ae: 0, cut: 0,
      sLambda: errorAt(mapAt(t - DELAY - LAG)), ...(withFields ? { o2DelayS: DELAY, o2LagS: LAG } : {}),
    };
  });
  const worst = (rows) => Math.max(...S.readLive(rows, flat(70), axes).samples.map((s) => Math.abs(s.lambdaRatio - errorAt(s.mapKpa))));

  it('pairs each reading with the row that made it, so a climb through the cells smears nothing', () => {
    expect(worst(log(true))).toBeLessThan(0.002);
    // The same log without the delay on its rows puts the error up to 8% wrong.
    expect(worst(log(false))).toBeGreaterThan(0.05);
  });

  it('a delay of nothing, or no field at all, reads each row as it stands', () => {
    const rows = log(false);
    expect(S.operatingRowOf(rows, 150)).toBe(150);
    expect(S.operatingRowOf(rows.map((r) => ({ ...r, o2DelayS: 0 })), 150)).toBe(150);
    expect(S.operatingRowOf(log(true), 150)).toBe(142);
    // The log does not reach back that far.
    expect(S.operatingRowOf(log(true), 3)).toBe(-1);
  });

  it('a throttle stab is left out where its exhaust is read, not where the pedal moved', () => {
    const rows = log(true).map((r, i) => (i === 100 ? { ...r, ae: 30 } : r));
    const { left } = S.readLive(rows, flat(70), axes);
    expect(left.enrich).toBe(1);
    // The rows whose exhaust left before the log began, give or take the two rows it will pair across.
    expect(left.unpaired).toBeGreaterThanOrEqual(6);
    expect(left.unpaired).toBeLessThanOrEqual(8);
  });
});

describe('the engine stand\'s own log', () => {
  it('a cruise fills the cells it ran in, and the corrected table reads as less error', () => {
    const eng = makeEngine();
    eng.tables.ve = eng.tables.ve.map((r) => r.map((v) => v * 0.92));
    const ve = S.layoutById('game').ve;
    const { rows } = runLive(eng, { seconds: 12, pedal: (t) => (t > 3 ? 15 : 0), coolantC: 90, holdRpm: 3000 });
    const { samples, left } = S.readLive(rows, eng.tables.ve, ve);
    expect(samples.length + Object.values(left).reduce((a, b) => a + b, 0)).toBe(rows.length);
    const corr = S.veCorrections(samples, ve);
    const next = S.applyVeCorrections(eng.tables.ve, corr.ratio, 1);
    const e = S.predictedError(samples, eng.tables.ve, next, ve);
    expect(e.before).toBeGreaterThan(4);
    expect(e.after).toBeLessThan(e.before / 3);
  });

  it('correcting a block of cells writes those cells\' own figures and no others', () => {
    const ratio = axes.load.map((_, r) => axes.rpm.map((__, c) => 1 + (r * 4 + c) / 100));
    const part = S.correctionsWithin(ratio, { r1: 1, r2: 2, c1: 0, c2: 1 });
    expect(part.flat().filter((v) => v != null)).toEqual([ratio[1][0], ratio[1][1], ratio[2][0], ratio[2][1]]);
    const next = S.applyVeCorrections(flat(80), part, 0.5);
    expect(next[0]).toEqual([80, 80, 80, 80]);
    expect(next[2][1]).toBeCloseTo(80 * (1 + 0.09 / 2), 1);
  });
});
