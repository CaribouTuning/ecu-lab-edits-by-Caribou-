// @vitest-environment jsdom

/** The shop's paperwork on its own: what a press costs is said before it is taken. */

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HOW_TO_SEE } from '../../src/ui/career/evaluate.js';
import { ShopPanel } from '../../src/ui/career/ShopPanels.jsx';
import { newCareer } from '../../src/ui/career/shop.js';

afterEach(cleanup);

const noop = () => {};
const car = { build: {}, tune: {} };
const show = (career, tab = 'today', update = noop) => render(
  <ShopPanel tab={tab} career={career} update={update} onWork={noop} setTab={noop} takeJob={noop} setLesson={noop} confirmReset={false} setConfirmReset={noop} unseen={false} />,
);
const onBay = { ...newCareer(7), rep: 10, working: 'intake-maf', lifts: [{ jobId: 'intake-maf', car, day: 1 }] };

describe('the shop’s paperwork', () => {
  it('says what sending a car back unfinished costs, and asks, before it does it', () => {
    const update = vi.fn();
    show(onBay, 'today', update);
    fireEvent.click(screen.getByRole('button', { name: 'Send it back unfinished' }));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByText(/No pay, 2 reputation lost, and the day ends \(\$40 to open tomorrow\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep working' }));
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send it back unfinished' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send it back' }));
    const next = update.mock.calls[0][0];
    expect(next).toMatchObject({ rep: 8, day: 2, lifts: [], working: null });
    cleanup();
    show(next);
    expect(within(screen.getByRole('region', { name: 'Completed' })).getByText(/Marcus, sent back unfinished/)).toBeTruthy();
  });

  it('does not list a car still on its lift as completed', () => {
    const failed = { day: 1, jobId: 'intake-maf', verdict: /** @type {const} */ ('fail'), paid: 0, repChange: 0, boosted: false, peakHp: 200 };
    show({ ...onBay, history: [failed] });
    expect(screen.queryByRole('region', { name: 'Completed' })).toBeNull();
  });

  it('does not tell a player a table was changed before they have touched it: the ticket prints this too', () => {
    expect(HOW_TO_SEE.untouched).not.toMatch(/was changed/);
  });
});
