// @vitest-environment jsdom

/** Learn's worked examples: the sentences around the live figures still read right for them. */

import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { LearnDeep } from '../../src/ui/screens/dash/LearnDeep.jsx';
import { LearnShelf } from '../../src/ui/screens/dash/learnShelf.jsx';
import { intakeFitted, intakeMafOnly, stock } from '../../src/ui/tutorial/scenarios.js';

vi.setConfig({ testTimeout: 90_000 });
beforeAll(() => { window.ResizeObserver ??= /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(cleanup);

const article = (/** @type {string} */ page, /** @type {number} */ n) => {
  const { container } = render(<LearnShelf.Provider value={page}><LearnDeep /></LearnShelf.Provider>);
  return /** @type {HTMLElement} */ (container.querySelector(`[data-article="${n}"]`));
};

describe('article 40, the whole session', () => {
  it('counts the entries in the log it shows, and says which way the power went and why', () => {
    const text = article('job', 40).textContent ?? '';
    const [s, f, m] = [stock(), intakeFitted(), intakeMafOnly()].map((d) => d.result);
    expect(f.events).toHaveLength(1);
    expect(text).toContain('the log had one entry');
    expect(text).toContain(`the engine made ${f.peakHp - s.peakHp} whp more than stock`);
    expect(text).toContain(`${m.peakHp} whp, ${Math.abs(m.peakHp - f.peakHp)} whp ${m.peakHp > f.peakHp ? 'more' : 'less'} than before`);
    expect(text).not.toMatch(/-\d+ (more|less|whp)/);
    if (m.peakHp < f.peakHp) expect(text).toMatch(/not a loss to chase/);
  });

  it('sends the player to the page the intake is on', () => {
    article('job', 40);
    expect(screen.getByRole('link', { name: /BOLT-ONS/ }).getAttribute('href')).toBe('#/build/boltons');
  });
});

describe('article 37, correcting VE', () => {
  it('works a cell where the table really is out, and a loop that takes more than one pull', () => {
    const text = article('air', 37).textContent ?? '';
    const [, wideband, table] = /read (\d+)% lean; only ([\d.]+)% of that was the table/.exec(text) ?? [];
    expect(Number(wideband)).toBeGreaterThan(10);
    expect(Number(table)).toBeGreaterThan(1);
    expect(Number(/by pull (\d+) every cell/.exec(text)?.[1])).toBeGreaterThan(1);
  });
});
