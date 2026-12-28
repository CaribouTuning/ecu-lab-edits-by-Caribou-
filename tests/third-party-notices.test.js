/** The notices name everything the app ships, not only the packages package.json asks for. */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { notices, runtimePackages } from '../scripts/third-party-notices.js';

const read = (/** @type {string} */ f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

describe('THIRD-PARTY-NOTICES.md', () => {
  it('lists every runtime package at the version installed, those the charts bring included', () => {
    const file = read('THIRD-PARTY-NOTICES.md');
    const lock = JSON.parse(read('package-lock.json')).packages;
    for (const at of runtimePackages()) {
      const name = at.split('node_modules/').pop();
      expect(file, at).toContain(`| ${name} | ${lock[at].version} |`);
    }
    for (const name of [...Object.keys(JSON.parse(read('package.json')).dependencies), 'd3-shape', 'lodash', 'decimal.js-light', 'victory-vendor']) expect(file).toContain(`| ${name} |`);
  });

  it('is what the script writes', () => {
    expect(read('THIRD-PARTY-NOTICES.md')).toBe(notices());
  });
});
