/**
 * The capstone (career/jobs.js 'first-file'): no table of the file can be skipped. The car as
 * it comes and the finished file are in career.test.js; here is everything in between, each
 * a way a newcomer could think they were done.
 */

import { describe, expect, it } from 'vitest';

import { layoutById } from '../src/sim/index.js';
import { customerCar } from '../src/ui/career/cars.js';
import { evaluateJob } from '../src/ui/career/evaluate.js';
import { jobById } from '../src/ui/career/jobs.js';

import { STORY_FIXES } from './careerFixes.js';

const job = jobById('first-file');
const raw = customerCar(job.car);
const done = STORY_FIXES['first-file'](raw);
const failed = (st) => evaluateJob(job, st).results.filter((x) => !x.pass).map((x) => x.check.type);
const sparkBy = (d) => {
  const { load } = layoutById(done.tune.layout).timing;
  return { ...done, tune: { ...done.tune, timing: done.tune.timing.map((r, i) => r.map((v) => (load[i] >= 85 ? v + d : v))) } };
};

describe('the first tune file', () => {
  it('arrives safe to run, and wrong everywhere', () => {
    const v = evaluateJob(job, raw);
    expect(v.verdict).toBe('fail');
    expect(failed(raw)).toEqual(expect.arrayContaining(['events', 'mixture', 'fullLambda', 'cruise', 'minHp']));
  });

  it.each([
    ['the airflow sensor', () => ({ ...done, build: { ...done.build, mafScalar: raw.build.mafScalar } }), 'mixture'],
    ['the VE table', () => ({ ...done, tune: { ...done.tune, ve: raw.tune.ve } }), 'mixture'],
    ['the FUEL table', () => ({ ...done, tune: { ...done.tune, afr: raw.tune.afr } }), 'cruise'],
    ['the spark table', () => ({ ...done, tune: { ...done.tune, timing: raw.tune.timing } }), 'minHp'],
  ])('is not finished with %s left as it came', (_what, st, check) => {
    expect(failed(st())).toContain(check);
  });

  it('wants margin: spark that is clean today and knocks on a hot day fails', () => {
    expect(failed(sparkBy(2))).toEqual(['hotDay']);
  });

  it('leaves room for a careful tuner: 4° short of the finished spark still passes', () => {
    expect(failed(sparkBy(-4))).toEqual([]);
  });

  it('does not pass on the factory tune for the bare engine', () => {
    expect(evaluateJob(job, { ...raw, tune: customerCar({ preset: 'vq35de-revup' }).tune }).verdict).not.toBe('pass');
  });
});
