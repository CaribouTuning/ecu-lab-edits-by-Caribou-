/**
 * Every constant in the ECU that can disagree with the part fitted makes the engine miss its
 * mixture, and the pull log has to name that constant, never the VE table: a tuner who bends VE
 * around a wrong dead time or MAF scalar has two faults instead of one.
 *
 * Each case sets one thing wrong on a stock engine, checks the log names it, does what the log
 * says, and checks the next pull is clean.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';
import { at, makeEngine } from './ecuHarness.js';

const types = (r) => r.events.map((e) => e.type);
const event = (r, type) => r.events.find((e) => e.type === type);
const text = (r) => r.events.map((e) => `${e.msg} ${e.cause} ${e.fix}`).join('\n');
const shifted = (map, ms) => ({ ...map, z: map.z.map((row) => row.map((v) => Math.max(0, v + ms))) });

describe.each(['vq35de-revup', 'ls1', 'b58-m0'])('one wrong constant on a stock %s', (preset) => {
  const stock = makeEngine({ preset });
  const clean = stock.pull(100);

  it('is clean and untrimmed before anything is wrong', () => {
    expect(clean.events.filter((e) => !e.note && e.type !== 'torquelimit' && e.type !== 'backpressure')).toEqual([]);
    for (const p of clean.points) expect(p.fuelErr, `${p.rpm} RPM`).toBeUndefined();
  });

  it.each([1.1, 0.9])('a MAF scalar out by a factor of %s is named, and one correction cures it', (k) => {
    const wrong = stock.build.mafScalar * k;
    const r = makeEngine({ preset, build: { mafScalar: wrong } }).pull(100);
    const e = event(r, 'maf');
    expect(e).toBeTruthy();
    expect(text(r)).not.toMatch(/(raise|lower) the VE cells/);
    const told = Number(/to about ([0-9.]+), which cancels/.exec(e.fix)[1]);
    expect(told).toBeCloseTo(stock.build.mafScalar, 1);
    // Nothing on BUILD was changed, so no part is blamed for it.
    expect(e.cause).not.toMatch(/bigger intake|turbo plumbing/);
    expect(types(makeEngine({ preset, build: { mafScalar: told } }).pull(100))).not.toContain('maf');
  });

  it.each([0.4, -0.4])('a dead time out by %s ms is named with the numbers to type', (ms) => {
    const curve = stock.cal.injector.deadTime;
    const r = makeEngine({ preset, cal: { 'injector.deadTime': shifted(curve, ms) } }).pull(100);
    const e = event(r, 'deadtime');
    expect(e).toBeTruthy();
    expect(e.msg).toMatch(ms > 0 ? /too long/ : /too short/);
    expect(text(r)).not.toMatch(/(raise|lower) the VE cells/);
    // The numbers it gives are the injector's own, which the stock table holds.
    expect([...e.fix.matchAll(/([0-9.]+) ms at (\d+) V/g)].length).toBe(3);
    for (const [, val, v] of e.fix.matchAll(/([0-9.]+) ms at (\d+) V/g)) {
      expect(Math.abs(Number(val) - S.deadTimeOf(curve, Number(v), S.SHEET_DP_KPA))).toBeLessThan(0.05);
    }
  });
});

describe('the other setup mistakes', () => {
  it('names the assumed rail pressure, and where to set it', () => {
    const r = makeEngine({ cal: { 'injector.refPressureKpa': 400 } }).pull(100);
    expect(event(r, 'fuelpress')?.fix).toMatch(/Assumed rail pressure to the 300 kPa/);
    expect(text(r)).not.toMatch(/(raise|lower) the VE cells/);
  });

  it('tells a bigger intake from a scalar that is simply wrong', () => {
    const r = makeEngine({ build: { mods: { ...makeEngine().build.mods, intake: true } } }).pull(100);
    expect(event(r, 'maf').cause).toMatch(/bigger intake/);
  });

  it('does not sell larger injectors to an engine already flooded with fuel', () => {
    const stock = makeEngine({ preset: 'vq35de-revup' });
    const r = makeEngine({ preset: 'vq35de-revup', build: { mafScalar: stock.build.mafScalar * 1.1 } }).pull(100);
    const e = event(r, 'fuel');
    if (e) expect(e.fix).toMatch(/larger injectors are not the fix/);
  });
});

describe('closed loop on the dyno', () => {
  const stock = makeEngine({ preset: 'vq35de-revup' });
  const cl = (r) => r.points.filter((p) => p.stft != null);

  it('needs no trim on a right tune, and shows none in open loop', () => {
    const r = stock.pull(30);
    expect(cl(r).length).toBeGreaterThan(5);
    for (const p of cl(r)) expect(Math.abs(p.stft + p.ltft)).toBeLessThan(2);
    expect(cl(stock.pull(100))).toEqual([]);
  });

  it('holds the target while the trims carry the error, whatever caused it', () => {
    for (const eng of [
      makeEngine({ preset: 'vq35de-revup', build: { mafScalar: stock.build.mafScalar * 0.88 } }),
      makeEngine({ preset: 'vq35de-revup', cal: { 'injector.deadTime': shifted(stock.cal.injector.deadTime, -0.3) } }),
    ]) {
      for (const p of cl(eng.pull(30))) {
        expect(p.afr / p.afrCommanded).toBeCloseTo(1, 1);
        expect(p.stft + p.ltft, `${p.rpm} RPM`).toBeGreaterThan(3);
      }
    }
  });

  it('runs out of trim on an error past both limits, and the mixture shows the rest', () => {
    const f = stock.cal.fuel;
    const eng = makeEngine({ preset: 'vq35de-revup', build: { mafScalar: stock.build.mafScalar * 0.55 } });
    const p = cl(eng.pull(30))[0];
    expect(p.ltft).toBeCloseTo(f.ltftLimit, 5);
    expect(p.stft).toBeCloseTo(f.stftLimit, 5);
    expect(p.afr).toBeGreaterThan(p.afrCommanded * 1.05);
  });

  it('turns large trims into a VE correction when the VE table is the cause', () => {
    const eng = makeEngine({ preset: 'vq35de-revup', cal: { 'config.airModel': 'sd' } });
    for (const row of eng.tables.ve) row.forEach((v, i) => { row[i] = v * 0.84; });
    const r = eng.pull(30);
    expect(event(r, 'trims')?.fix).toMatch(/Correct VE from logs/);
    for (const s of S.veSamplesFromPull(cl(r))) expect(s.ratio).toBeCloseTo(1 / 0.84, 1);
  });

  it('stands down when the wideband fails: the tables run the engine alone', () => {
    const eng = makeEngine({ preset: 'vq35de-revup', faults: { wideband: 'open' } });
    expect(cl(eng.pull(30))).toEqual([]);
    expect(at(eng.pull(30), 3000).openLoop).toBe(true);
  });
});
