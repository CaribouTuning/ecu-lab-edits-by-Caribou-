/**
 * The first week (tutorial/firstWeek.js) is held to the app: every link opens a real page,
 * the jobs it names exist, and the engine numbers the guide quotes for spark are the model's.
 */

import { describe, expect, it } from 'vitest';

import { setCal, simulateSweep } from '../src/sim/index.js';
import { customerCar } from '../src/ui/career/cars.js';
import { JOBS } from '../src/ui/career/jobs.js';
import { formatRoute, parseRoute } from '../src/ui/routing.js';
import { pullInputs } from '../src/ui/state/pullInputs.js';
import { FIRST_WEEK, dayDone, reviveWeek } from '../src/ui/tutorial/firstWeek.js';

describe('the first week', () => {
  it('is seven days, each with something to read, to do and to answer', () => {
    expect(FIRST_WEEK).toHaveLength(7);
    for (const d of FIRST_WEEK) {
      expect(d.read.length && d.tasks.length && d.quiz.length, d.id).toBeTruthy();
      for (const q of d.quiz) expect(q.options[q.answer], q.ask).toBeTruthy();
    }
  });

  it('links only to pages that exist', () => {
    for (const d of FIRST_WEEK) {
      for (const href of [...d.tasks.map((t) => t.href), ...d.read.map((r) => `#/learn/${r.page}`)]) {
        expect(formatRoute(parseRoute(href)), href).toBe(href);
      }
    }
  });

  it('names customers who are in the shop', () => {
    const names = JOBS.map((j) => j.customer.name);
    const said = FIRST_WEEK.flatMap((d) => d.tasks).flatMap((t) => t.text.match(/\b(Dana|Marcus|Tony|Lou)\b/g) ?? []);
    expect(new Set(said)).toEqual(new Set(['Dana', 'Marcus', 'Tony', 'Lou']));
    for (const n of new Set(said)) expect(names).toContain(n);
  });

  it('does not count a day until every task is ticked and every answer is right', () => {
    const d = FIRST_WEEK[0];
    const all = d.tasks.map((_, i) => i);
    const right = Object.fromEntries(d.quiz.map((q, i) => [i, q.answer]));
    expect(dayDone(d, { [d.id]: { done: all, picks: right } })).toBe(true);
    expect(dayDone(d, { [d.id]: { done: all.slice(1), picks: right } })).toBe(false);
    expect(dayDone(d, { [d.id]: { done: all, picks: { ...right, 0: (d.quiz[0].answer + 1) % 3 } } })).toBe(false);
  });

  it('survives damaged storage', () => {
    for (const bad of [null, 'x', 4, [], { baseline: 3 }, { baseline: { done: 'a', picks: { 9: 9 } } }]) {
      expect(reviveWeek(bad).baseline).toEqual({ done: [], picks: {} });
    }
  });
});

describe('the spark figures the guide quotes for the lesson engine', () => {
  const pts = simulateSweep(pullInputs(customerCar({ preset: 'vq35de-revup' })).args).points;
  const short = (rpm) => {
    const p = pts.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));
    return p.mbtIdeal - p.threshold;
  };
  it('article 5: knock-limited low down, best torque first by about 4000', () => {
    expect(Math.abs(short(1500) - 9)).toBeLessThan(2.5);
    expect(Math.abs(short(2500) - 3)).toBeLessThan(2);
    expect(short(4000)).toBeLessThan(0.5);
  });

  it('article 13: what 5 psi costs in spark at 3500 RPM, and what an intercooler gives back', () => {
    const at = (psi, intercooler) => {
      const car = customerCar({ preset: 'vq35de-revup' });
      // The boost protections off: an untuned map trips them, and the question is what 5 psi does.
      const build = { ...car.build, turboOn: psi > 0, boostCurve: car.build.boostCurve.map(() => psi), mods: { ...car.build.mods, intercooler } };
      return simulateSweep(pullInputs({ ...car, build, tune: { ...car.tune, ecu: setCal(setCal(car.tune.ecu, 'protect.leanEnabled', false), 'protect.knockEnabled', false) } }).args).points.find((p) => p.rpm >= 3500);
    };
    const boosted = at(5, false);
    expect(Math.abs(boosted.map - 133)).toBeLessThan(5);
    expect(Math.abs(at(0, false).threshold - 26)).toBeLessThan(2);
    expect(Math.abs(boosted.threshold - 17)).toBeLessThan(2);
    expect(Math.abs(at(5, true).threshold - 19)).toBeLessThan(2);
  });
});
