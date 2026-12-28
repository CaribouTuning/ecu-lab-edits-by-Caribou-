/**
 * The figures the lessons, tips and challenges quote are the model's.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEFAULT_MODS, EXHAUST_DIA_OPTS, FUEL_CHOICES, mafErrorFactor } from '../src/sim/index.js';
import { customerCar } from '../src/ui/career/cars.js';
import { tipFor } from '../src/ui/career/tips.js';
import { challengeById } from '../src/ui/challenges/challenges.js';
import { boltOnsFitted, intakeFitted, intakeMafOnly, veHalfPasses } from '../src/ui/tutorial/scenarios.js';
import { pull } from './careerFixes.js';

const wot = (/** @type {any} */ st) => pull(st).points;
/** How lean of its target the car runs at full throttle, %, over a band of speeds. */
const lean = (/** @type {any[]} */ pts, lo, hi) => Math.max(...pts.filter((p) => p.rpm >= lo && p.rpm <= hi).map((p) => (p.afr / p.afrCommanded - 1) * 100));

describe('the figures the lessons quote', () => {
  it('E85 needs about 40% more fuel by volume than gasoline', () => {
    const [gas, e85] = [FUEL_CHOICES[0], FUEL_CHOICES.find((f) => f.label === 'E85')];
    const byVolume = (gas.stoich * gas.density) / (e85.stoich * e85.density);
    expect(byVolume).toBeGreaterThan(1.35);
    expect(byVolume).toBeLessThan(1.5);
    expect(challengeById('e85-gti').teaches).toMatch(/about 40% more fuel by volume/);
  });

  it('an oversized pipe costs no low-speed torque, as Pops says', () => {
    const tip = Array.from({ length: 60 }, (_, i) => tipFor(i)).find((t) => t.topic === 'Backpressure').text;
    expect(tip).not.toMatch(/low revs/);
    const at2000 = (/** @type {number} */ dia) => wot(customerCar({ preset: 'vq35de-revup', build: () => ({ exhaustDiaIdx: EXHAUST_DIA_OPTS.findIndex((o) => o.dia === dia) }) })).find((p) => p.rpm >= 2000).torque;
    expect(at2000(5)).toBeGreaterThanOrEqual(at2000(3) - 0.5);
    expect(at2000(2)).toBeLessThan(at2000(3));
  });

  it('article 13: a turbo\'s pipework makes the MAF read about 8% low', () => {
    expect(Math.round((1 - mafErrorFactor(DEFAULT_MODS, true)) * 100)).toBe(8);
    expect(readFileSync(new URL('../src/ui/screens/dash/LearnScreen.jsx', import.meta.url), 'utf8')).toMatch(/reads about 8% low/);
  });

  it('article 37 and Day 3: the bolt-ons leave a VE error worth correcting once the MAF is right, and the intake alone does not', () => {
    const passes = veHalfPasses(4);
    expect(passes[0].worstPct).toBeGreaterThan(2);
    expect(Math.abs(passes[3].worstPct)).toBeLessThan(1);
    expect(passes.findIndex((p) => Math.abs(p.worstPct) < 2)).toBeGreaterThan(0);
    // One log, both errors: what the article takes apart.
    expect(boltOnsFitted().result.events.map((e) => e.type)).toContain('maf');
    expect(lean(intakeMafOnly().result.points, 1500, 7500)).toBeLessThan(2);
    expect(intakeFitted().result.events).toHaveLength(1);
  });
});
