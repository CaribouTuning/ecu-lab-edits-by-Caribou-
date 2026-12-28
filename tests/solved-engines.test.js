import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { applyPreset, breathingSnapshot, presetById } from '../src/sim/index.js';
import { solveEngine } from '../src/ui/sim/solveEngine.js';

describe('an engine solved at build time', () => {
  const file = solveEngine('vq35hr');

  it('is the calibration the bench works out itself, and survives being written to a file', () => {
    expect(JSON.parse(JSON.stringify(file.patch))).toEqual(JSON.parse(JSON.stringify(applyPreset(presetById('vq35hr')))));
  });

  it('carries every breathing node it solved, each to the last digit', () => {
    const read = JSON.parse(JSON.stringify(file.snap));
    expect(read).toEqual(file.snap);
    expect(read.grids.length).toBeGreaterThan(0);
    const held = new Map(breathingSnapshot().grids);
    for (const [key, nodes] of read.grids) expect(nodes).toEqual(held.get(key));
  });

  it('has nothing in its calibration a file would lose', () => {
    // JSON drops `undefined` and turns NaN and Infinity into null: a patch with either would
    // land on the bench different from the one worked out there.
    const walk = (v, at) => {
      if (typeof v === 'number') expect(Number.isFinite(v), at).toBe(true);
      else if (v && typeof v === 'object') {
        expect(Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype, at).toBe(true);
        for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
      } else expect(['string', 'boolean', 'undefined', 'object'], at).toContain(typeof v);
    };
    walk(file.patch, 'patch');
  });

  it('is in the desktop app too: it is packaged from the same build as the website', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(scripts.build).toContain('solve-engines.js');
    for (const k of ['desktop:dev', 'desktop:dist']) expect(scripts[k], k).toMatch(/^npm run build && /);
  });
});
