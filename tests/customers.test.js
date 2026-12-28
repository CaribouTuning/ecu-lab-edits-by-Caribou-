/**
 * A customer describes the fault their car has, and a job done right leaves nothing behind.
 */

import { describe, expect, it } from 'vitest';

import { customerCar } from '../src/ui/career/cars.js';
import { evaluateJob } from '../src/ui/career/evaluate.js';
import { jobById } from '../src/ui/career/jobs.js';
import { STORY_FIXES, TEMPLATE_FIXES, pull } from './careerFixes.js';

const wot = (/** @type {any} */ st) => pull(st).points;
/** How lean of its target the car runs at full throttle, %, over a band of speeds. */
const lean = (/** @type {any[]} */ pts, lo, hi) => Math.max(...pts.filter((p) => p.rpm >= lo && p.rpm <= hi).map((p) => (p.afr / p.afrCommanded - 1) * 100));

describe('customers describe the car they bring', () => {
  it('Marcus: the gauge reads lean at full throttle, and the car is not down on power', () => {
    const job = jobById('intake-maf');
    expect(job.says).toMatch(/reads lean whenever I floor it/);
    expect(job.says).not.toMatch(/flat/);
    const car = customerCar(job.car);
    expect(lean(wot(car), 1500, 7000)).toBeGreaterThan(8);
    expect(pull(car).peakHp).toBeGreaterThanOrEqual(pull(customerCar({ preset: job.car.preset })).peakHp);
  });

  it('Tony, and every headers job: lean is worst in the middle of the revs, not at the limiter', () => {
    const jobs = [jobById('headers-lean'), jobById('g:headers:11:0'), jobById('g:headers:12:0'), jobById('g:headers:13:0')];
    for (const job of jobs) {
      expect(`${job.says} ${job.hint}`, job.id).not.toMatch(/top/);
      const pts = wot(customerCar(job.car));
      expect(lean(pts, 1500, 4000), job.id).toBeGreaterThan(lean(pts, 5000, 9000));
    }
  });

  it('a cam job done right has no false knock left in its log, and the power it was hiding', () => {
    /** @type {[string, (s: any, j: any) => any][]} */
    const jobs = [['cam-swap', STORY_FIXES['cam-swap']], ['g:cam:1:1', TEMPLATE_FIXES.cam], ['g:cam:2:1', TEMPLATE_FIXES.cam], ['g:cam:3:1', TEMPLATE_FIXES.cam]];
    for (const [id, fix] of jobs) {
      const job = jobById(id);
      const arrives = customerCar(job.car);
      expect(evaluateJob(job, arrives).verdict, id).not.toBe('pass');
      const done = fix(arrives, job);
      expect(evaluateJob(job, done).verdict, id).toBe('pass');
      const p = pull(done);
      expect(p.events.map((e) => e.type), id).not.toContain('falseknock');
      if (id === 'cam-swap') expect(p.peakHp).toBeGreaterThan(230);
    }
  }, 300_000);
});
