/**
 * Layout rules a small screen depends on. jsdom lays nothing out, so these hold the rules
 * themselves; each was found by driving the game at 390 × 664 and 750 × 342.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = (file) => readFileSync(`src/ui/${file}`, 'utf8');
/** The body of the first `max-height: 500px` block (a phone on its side) that mentions `needle`. */
const onItsSide = (text, needle) => text.split('@media (max-height: 500px)').slice(1).map((b) => b.split('\n}')[0]).find((b) => b.includes(needle)) ?? '';

describe('a phone’s layout', () => {
  it('stands the first-run card beside the shop’s places, and moves them clear of it', () => {
    expect(onItsSide(css('desk/FirstRun.module.css'), '.card')).toMatch(/left: auto; right:/);
    const desk = css('desk/Desk.module.css');
    expect(onItsSide(desk, '[data-first-run]')).toMatch(/\.spotRow \{[^}]*right: 294px/);
    expect(desk).toMatch(/\[data-first-run\]\) \.spotRow \{ justify-content: flex-start/);
    expect(readFileSync('src/ui/desk/FirstRun.jsx', 'utf8')).toContain('data-first-run');
  });

  it('scrolls a long job ticket inside itself, with Hand back always in sight', () => {
    const bar = css('career/CareerBar.module.css');
    expect(bar).toMatch(/\.body \{ max-height: [^;]+; overflow-y: auto/);
    expect(bar).toMatch(/\.actions \{ position: sticky; bottom: 0/);
  });

  it('puts the cell, its slider and Done on one line on its side, so the table stays in sight', () => {
    expect(onItsSide(css('components/SelectionDock.module.css'), '.dock')).toMatch(/grid-template-columns: auto 1fr auto/);
  });
});
