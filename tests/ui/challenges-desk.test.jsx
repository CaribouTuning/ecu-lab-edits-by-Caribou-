// @vitest-environment jsdom

/**
 * The laptop's Challenges app on its own, in a store: every challenge listed, START asking
 * before it replaces an engine, the running card's last grade, and the ticks. (The whole
 * app's flow, START to GRADE to LEAVE, is tests/ui/challenges-app.test.jsx.)
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { CHALLENGES } from '../../src/ui/challenges/challenges.js';
import { ChallengesApp } from '../../src/ui/desk/ChallengesApp.jsx';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useSession } from '../../src/ui/state/StoreProvider.jsx';

afterEach(cleanup);

/** Mounts the app in a store and hands the test the store's dispatch. */
function mount() {
  /** @type {Function} */
  let dispatch;
  const Capture = () => {
    const [, d] = useSession();
    dispatch = d;
    return null;
  };
  const utils = render(<StoreProvider><Capture /><ChallengesApp /></StoreProvider>);
  return { ...utils, dispatch: (a) => act(() => dispatch(a)) };
}

describe('the Challenges app', () => {
  it('lists every challenge, with its car and goal', () => {
    mount();
    for (const c of CHALLENGES) {
      expect(screen.getByText(c.title)).toBeTruthy();
      expect(screen.getByText(c.goal)).toBeTruthy();
      expect(screen.getByRole('button', { name: `Start ${c.title}` })).toBeTruthy();
    }
    expect(screen.getByText(`0 of ${CHALLENGES.length} passed`)).toBeTruthy();
  });

  it('asks before replacing an engine on the bench, and CANCEL changes nothing', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Start A mile high' }));
    expect(screen.getByText('This replaces the engine on your bench.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('This replaces the engine on your bench.')).toBeNull();
    expect(screen.queryByText('Active')).toBeNull();
  });

  it('starts once confirmed, and shows the last grade on the running card', () => {
    const { dispatch } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Start A mile high' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace my engine' }));
    expect(screen.getByText('Active')).toBeTruthy();
    const c = CHALLENGES.find((x) => x.id === 'mile-high');
    dispatch({
      type: ACTIONS.CHALLENGE_GRADED, id: 'mile-high', verdict: 'fail',
      results: c.checks.map((check) => ({ check, pass: check.kind !== 'complaint', measured: check.kind === 'complaint' ? '211 whp; 240 needed' : 'fine' })),
    });
    expect(screen.getByText('Not yet')).toBeTruthy();
    expect(screen.getByText('211 whp; 240 needed')).toBeTruthy();
  });

  it('ticks a passed challenge', () => {
    const { dispatch } = mount();
    dispatch({ type: ACTIONS.RESTORE_CHALLENGES, challenges: { passed: ['breathe'] } });
    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByText(CHALLENGES.find((x) => x.id === 'breathe').teaches)).toBeTruthy();
  });
});
