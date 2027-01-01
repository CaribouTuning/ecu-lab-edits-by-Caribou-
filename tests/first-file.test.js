/**
 * The capstone (career/jobs.js 'first-file'): no table of the file can be skipped. The car as
 * it comes and the finished file are in career.test.js; here is everything in between, each
 * a way a newcomer could think they were done.
 */

import { describe, expect, it } from 'vitest';

import { calibrationAdvice, intakeCamAt, layoutById, simulateSweep } from '../src/sim/index.js';
import { customerCar, idleTest } from '../src/ui/career/cars.js';
import { evaluateJob, ticketShort } from '../src/ui/career/evaluate.js';
import { jobById } from '../src/ui/career/jobs.js';
import { nextStep } from '../src/ui/flow.js';
import { pullInputs } from '../src/ui/state/pullInputs.js';

import { STORY_FIXES } from './careerFixes.js';

const job = jobById('first-file');
const raw = customerCar(job.car);
const done = STORY_FIXES['first-file'](raw);
const failed = (st) => evaluateJob(job, st).results.filter((x) => !x.pass).map((x) => x.check.type);
const sparkBy = (d) => {
  const { load } = layoutById(done.tune.layout).timing;
  return { ...done, tune: { ...done.tune, timing: done.tune.timing.map((r, i) => r.map((v) => (load[i] >= 85 ? v + d : v))) } };
};

/** Cells TUNE's advisor calls past the knock limit, on the car as it stands. */
const pastKnock = (st) => {
  const { args: a, derived, veTruth, mafErrorBase } = pullInputs(st);
  return calibrationAdvice(/** @type {any} */ ({
    ...a, veTruth, derived, mafErrorBase, pull: simulateSweep(a), camAt: intakeCamAt(st.build.engineConfig, st.tune.ecu?.vvt),
  })).overAdvanced.length;
};

describe('the first tune file', () => {
  it('starts with no spark cell past the knock limit, at any load, before or after the air and mixture are right', () => {
    expect(pastKnock(raw)).toBe(0);
    expect(pastKnock({ ...done, tune: { ...done.tune, timing: raw.tune.timing } })).toBe(0);
  });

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

  it('compares and reverts to the file it came with, never to the finished one', () => {
    for (const t of ['ve', 'timing', 'afr']) expect(raw.tune.baseline[t]).toEqual(raw.tune[t]);
  });

  it('says what a clean pull still misses, and nothing once it is met', () => {
    const pull = (st) => simulateSweep(pullInputs(st).args);
    const early = { ...done, tune: { ...done.tune, timing: raw.tune.timing } };
    expect(ticketShort(job, pull(early))?.check.type).toBe('minHp');
    expect(ticketShort(job, pull(done))).toBeNull();
    const step = (short) => nextStep(/** @type {any} */ ({ mode: 'career', working: true, pulled: true, fresh: true, attention: [], short }));
    expect(step({ label: 'The power', measured: '248 whp; 266 needed' })).toMatchObject({ id: 'ticket-short', go: 'ticket' });
    expect(step(null).id).toBe('hand-back');
    // Clean at part throttle is not done: the customer judges it at full throttle.
    expect(nextStep(/** @type {any} */ ({ mode: 'career', working: true, pulled: true, fresh: true, attention: [], throttle: 40 }))).toMatchObject({ id: 'full-pull', go: 'dyno' });
  });

  it('does not pass on the factory tune for the bare engine', () => {
    expect(evaluateJob(job, { ...raw, tune: customerCar({ preset: 'vq35de-revup' }).tune }).verdict).not.toBe('pass');
  });
});

describe('Coastline’s fresh build', () => {
  it('hunts at idle as it comes in, and the customer says so', () => {
    const job = jobById('full-session');
    // Twice the fuel it asks for: it stays running on the trims and wanders. The tuned one holds within 20 RPM.
    expect(idleTest(customerCar(job.car)).swingRpm).toBeGreaterThan(120);
    expect(idleTest(STORY_FIXES['full-session'](customerCar(job.car))).swingRpm).toBeLessThan(60);
    expect(job.says).toMatch(/the idle hunts up and down/);
  });
});
