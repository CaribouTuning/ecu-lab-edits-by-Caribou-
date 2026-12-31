/**
 * The fuel film on the port walls (src/sim/ecu/fuelFilm.js): what the port does, what the ECU's
 * own tables say it does, and the gap a tuner opens with E85 or bigger injectors.
 */

import { describe, expect, it } from 'vitest';

import * as S from '../src/sim/index.js';

import { makeEngine, runLive } from './ecuHarness.js';

const E85 = S.FUEL_CHOICES.findIndex((f) => /E85/.test(f.label));
const BIG = S.INJECTOR_OPTS.findIndex((o) => o.cc === 650);
const E85_BIG = { octaneIdx: E85, injIdx: BIG, ecuInjectorCc: 650 };

/** The film tables multiplied through, as a player scales a whole table on TUNE. */
const scaled = (cal, x, tau) => {
  const by = (t, f, max) => ({ ...t, z: t.z.map((r) => r.map((v) => Math.min(max, v * f))) });
  return { 'fuel.filmX': by(cal.fuel.filmX, x, 90), 'fuel.filmTau': by(cal.fuel.filmTau, tau, 4) };
};

/** Warm and settled at a light cruise. */
const cruise = (eng) => runLive(eng, { seconds: 14, pedal: (t) => (t < 4 ? 0 : 12), holdRpm: 2200 }).state;
const errPct = (r) => 100 * (r.lambda / r.lambdaTarget - 1);

/** From a cruise, the throttle opened at 0.5 s: the rows from the step it moves on. */
const tipIn = (eng, from) => runLive(eng, { seconds: 2, from, pedal: (t) => (t < 0.5 ? 12 : 60), holdRpm: 2600 });
/** And a part lift that keeps the injectors on. */
const lift = (eng, from) => runLive(eng, { seconds: 1.2, from, pedal: (t) => (t < 0.5 ? 14 : 7) });
const moved = (run) => run.rows.slice(10).filter((r) => r.running && !r.cut);

describe('the film itself', () => {
  const f = { X: 0.3, tau: 0.8 };

  it('puts in exactly what is injected once it has settled, whatever its share and time', () => {
    let film = 0; let into = 0;
    for (let i = 0; i < 400; i += 1) ({ film, into } = S.stepFilm(film, 10, f, 0.05));
    expect(into).toBeCloseTo(10, 6);
    expect(film).toBeCloseTo(10 * f.X * f.tau, 6);
  });

  it('does not depend on the step: 20 Hz and 100 Hz hold the same film and pass the same fuel', () => {
    const run = (dt) => {
      let film = 0; let passed = 0;
      for (let t = 0; t < 1.999; t += dt) {
        const s = S.stepFilm(film, t < 0.9999 ? 10 : 2, f, dt);
        film = s.film; passed += s.into * dt;
      }
      return { film, passed };
    };
    const slow = run(0.05); const fast = run(0.01);
    expect(slow.film).toBeCloseTo(fast.film, 6);
    expect(slow.passed).toBeCloseTo(fast.passed, 6);
  });

  it('the ECU can put the wanted fuel in the cylinder when its film is the real one', () => {
    let film = 0;
    for (const want of [5, 5, 20, 20, 20, 18]) {
      const s = S.stepFilm(film, S.rateFor(film, want, f, 0.05), f, 0.05);
      film = s.film;
      expect(s.into).toBeCloseTo(want, 6);
    }
  });

  it('holds more fuel cold, at more manifold pressure, on E85 and behind bigger injectors', () => {
    const at = { coolantC: 90, mapKpa: 60, rpm: 2000, injection: 'port' };
    const held = (o) => { const p = S.portFilm({ ...at, ...o }); return p.X * p.tau; };
    expect(held({ coolantC: 0 })).toBeGreaterThan(held({}) * 2);
    expect(held({ mapKpa: 30 })).toBeLessThan(held({}) * 0.7);
    expect(held({ rpm: 6000 })).toBeLessThan(held({}));
    expect(held({ ethanol: 0.85 })).toBeGreaterThan(held({}) * 1.5);
    expect(held({ injectorRatio: 2 })).toBeGreaterThan(held({}) * 1.1);
    expect(held({ injection: 'direct' })).toBeLessThan(held({}) * 0.4);
  });
});

describe('the factory tables', () => {
  it('are right for engines as they left the factory, hot and cold', () => {
    for (const p of [{ id: 'vq35de-revup' }, { id: 'ls1' }, { id: 'ej257' }, { id: 'ea888-gti' }]) {
      const { cal, hw } = makeEngine({ preset: p.id });
      for (const coolantC of [-10, 20, 90]) {
        for (const rpm of [800, 3000, 6000]) {
          const k = S.filmScale(cal.fuel, { coolantC, rpm, mapKpa: 50, injectorRatio: hw.fittedInjectorCc / hw.stockInjectorCc, ethanol: hw.ethanolPct / 100 });
          expect(Math.abs(k.x - 1), `${p.id} X at ${coolantC}`).toBeLessThan(0.02);
          // Between two speed breakpoints the curve is a chord.
          expect(Math.abs(k.tau - 1), `${p.id} tau at ${coolantC}, ${rpm}`).toBeLessThan(0.08);
        }
      }
      expect(S.setupMismatches(hw, cal).filter((m) => m.path === 'fuel.filmX')).toEqual([]);
    }
  });

  it('come in on a save made before them, and leave a player\'s own transient settings alone', () => {
    const old = S.defaultEcuCalibration({});
    delete old.fuel.filmX; delete old.fuel.filmTau; delete old.fuel.filmTauRpm; delete old.fuel.stftP;
    old.fuel.accelDecayS = 0.9; old.fuel.decelEnlean = 0.4;
    const up = S.upgradeEcuCalibration(old);
    expect(up.fuel.filmX).toEqual(S.defaultEcuCalibration({}).fuel.filmX);
    expect(up.fuel.filmTau.z.length).toBeGreaterThan(1);
    expect(up.fuel.accelDecayS).toBe(0.9);
    expect(up.fuel.decelEnlean).toBe(0.4);
  });
});

describe('on the live engine', () => {
  const stock = makeEngine({ preset: 'vq35de-revup' });
  const warm = cruise(stock);

  it('a stock engine keeps its mixture through a tip-in and a lift, and is told nothing', () => {
    const open = tipIn(stock, warm); const shut = lift(stock, warm);
    for (const r of [...moved(open), ...moved(shut)]) expect(Math.abs(r.filmMiss)).toBeLessThan(2);
    expect(Math.max(...moved(open).map((r) => Math.abs(errPct(r))))).toBeLessThan(4);
    expect(S.transientAdvice(open.state.ecu.log, stock.cal.fuel)).toBeNull();
    expect(S.transientAdvice(shut.state.ecu.log, stock.cal.fuel)).toBeNull();
  });

  it('E85 on bigger injectors goes lean opening and rich closing though it cruises on target; the advice\'s numbers cure it', () => {
    const eng = makeEngine({ preset: 'vq35de-revup', build: E85_BIG });
    const from = cruise(eng);
    expect(Math.abs(errPct(from.ecu.log.at(-1)))).toBeLessThan(1.5);
    const open = tipIn(eng, from); const shut = lift(eng, from);
    expect(Math.max(...moved(open).map(errPct))).toBeGreaterThan(10);
    expect(Math.min(...moved(shut).map(errPct))).toBeLessThan(-12);

    const lean = S.transientAdvice(open.state.ecu.log, eng.cal.fuel);
    const rich = S.transientAdvice(shut.state.ecu.log, eng.cal.fuel);
    expect(lean).toMatchObject({ path: 'fuel.filmX', side: 'lean', opening: true });
    expect(rich).toMatchObject({ path: 'fuel.filmX', side: 'rich', opening: false });
    expect(S.setupMismatches(eng.hw, eng.cal).some((m) => m.path === 'fuel.filmX')).toBe(true);

    const fixed = makeEngine({ preset: 'vq35de-revup', build: E85_BIG, cal: scaled(eng.cal, Number(lean.x.toFixed(2)), Number(lean.tau.toFixed(2))) });
    const again = cruise(fixed);
    for (const run of [tipIn(fixed, again), lift(fixed, again)]) {
      for (const r of moved(run)) expect(Math.abs(r.filmMiss)).toBeLessThan(3);
      expect(S.transientAdvice(run.state.ecu.log, fixed.cal.fuel)).toBeNull();
    }
    expect(S.setupMismatches(fixed.hw, fixed.cal).some((m) => m.path === 'fuel.filmX')).toBe(false);
  });

  it('too much acceleration enrichment is blamed on that table, and a weak decel enleanment on that', () => {
    const flat = S.curve([0, 50, 100, 300, 1000], () => 50);
    const ae = makeEngine({ preset: 'vq35de-revup', cal: { 'fuel.accel': flat } });
    expect(S.transientAdvice(tipIn(ae, warm).state.ecu.log, ae.cal.fuel)).toMatchObject({ path: 'fuel.accel', side: 'rich' });
    const dec = makeEngine({ preset: 'vq35de-revup', cal: { 'fuel.decelEnlean': 0.2 } });
    expect(S.transientAdvice(lift(dec, warm).state.ecu.log, dec.cal.fuel)).toMatchObject({ path: 'fuel.decelEnlean', side: 'rich' });
  });

  it('a direct-injected engine on the same E85 barely notices: it has no port to wet', () => {
    const di = makeEngine({ preset: 'ea888-gti', build: { octaneIdx: E85 } });
    const port = makeEngine({ preset: 'vq35de-revup', build: { octaneIdx: E85 } });
    const worst = (eng) => Math.max(...moved(lift(eng, cruise(eng))).map((r) => Math.abs(r.filmMiss)));
    expect(worst(di)).toBeLessThan(worst(port) / 2);
  });

  it('the same stab at 20 Hz and 100 Hz goes lean by the same amount', () => {
    const eng = makeEngine({ preset: 'vq35de-revup', build: E85_BIG });
    const from = cruise(eng);
    const worst = (dt) => {
      const cfg = eng.liveCfg({}); let s = from; let film = 0; let lean = 0;
      for (let i = 0; i < Math.round(1 / dt); i += 1) {
        s = S.liveStep(s, dt, { throttle: 40, load: 160 }, cfg);
        lean = Math.min(lean, s.ecu.log.at(-1).filmMiss); film = s.ecu.film;
      }
      return { lean, film };
    };
    const slow = worst(0.05); const fast = worst(0.01);
    expect(slow.lean).toBeLessThan(-5);
    expect(Math.abs(slow.lean - fast.lean)).toBeLessThan(Math.abs(fast.lean) * 0.25);
    expect(Math.abs(slow.film / fast.film - 1)).toBeLessThan(0.05);
  });

  it('the wall goes on feeding the cylinder with the injectors all but shut: a cold E85 engine with its film tables right does not misfire lean', () => {
    const base = makeEngine({ preset: 'ls1', build: E85_BIG });
    const k = S.filmScale(base.cal.fuel, { coolantC: 0, ethanol: 0.85, injectorRatio: 650 / base.hw.stockInjectorCc });
    const eng = makeEngine({ preset: 'ls1', build: E85_BIG, cal: scaled(base.cal, k.x, k.tau) });
    const { rows } = runLive(eng, { seconds: 7, coolantC: 20 });
    const up = rows.filter((r) => r.running);
    expect(rows.at(-1).running).toBe(true);
    expect(Math.min(...up.map((r) => r.ae))).toBeLessThan(-80);
    expect(up.filter((r) => r.lambda > 1.3 && !r.cut)).toEqual([]);
  });
});
