// @vitest-environment jsdom

/**
 * Sandbox challenges in the whole app: START from the laptop's Challenges app puts the car
 * on the bench and the challenge bar on the window, GRADE runs the real grader and brings
 * the result back to the app, LEAVE takes the bar away, and the ticks come back from the save.
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { saveChallenges } from '../../src/storage.js';
import EcuLab from '../../src/ui/EcuLab.jsx';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
const hadResizeObserver = 'ResizeObserver' in window;
if (!hadResizeObserver) window.ResizeObserver = ResizeObserverStub;
afterAll(() => {
  if (!hadResizeObserver) delete window.ResizeObserver;
});

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '#/challenges';
});

const bar = () => screen.queryByRole('region', { name: 'Challenge' });

describe('sandbox challenges in the app', () => {
  it('starts straight away on an empty bench, shows the bar, and LEAVE takes it away', async () => {
    render(<EcuLab blankStart />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start A mile high' }));
    expect(screen.queryByText('This replaces the engine on your bench.')).toBeNull();
    expect(within(bar()).getByText('A mile high')).toBeTruthy();
    fireEvent.click(within(bar()).getByRole('button', { name: 'LEAVE' }));
    expect(bar()).toBeNull();
  });

  it('asks first once the bench has an engine, and CANCEL keeps the running challenge', async () => {
    render(<EcuLab blankStart />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start A mile high' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Pump-gas V8' }));
    expect(screen.getByText('This replaces the engine on your bench.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'CANCEL' }));
    expect(within(bar()).getByText('A mile high')).toBeTruthy();
  });

  it('GRADE runs the grader and shows every check in the Challenges app', async () => {
    render(<EcuLab blankStart />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start Pump-gas V8' }));
    window.location.hash = '#/tune/spark';
    // hashchange is asynchronous: wait for the app to leave Challenges before grading from elsewhere.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Start A mile high' })).toBeNull());
    fireEvent.click(within(bar()).getByRole('button', { name: 'GRADE' }));
    await waitFor(() => expect(window.location.hash).toBe('#/challenges'));
    const grade = await screen.findByRole('list', { name: 'Last grade of Pump-gas V8' });
    // The car's own figure is the grader's (tests/challenges.test.js prices it); here, that
    // the check reaches the app with its target.
    expect(within(grade).getByText(/^\d+ whp; 350 needed$/)).toBeTruthy();
    expect(within(grade).getAllByText('NOT YET').length).toBeGreaterThan(0);
  }, 30_000);

  it('goes on after a reload: the challenge still running, a mile up; and LEAVE is remembered too', async () => {
    const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    render(<EcuLab blankStart />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start A mile high' }));
    await wait();
    cleanup();

    render(<EcuLab blankStart />);
    await waitFor(() => expect(bar()).toBeTruthy(), { timeout: 10_000 });
    expect(within(bar()).getByText('A mile high')).toBeTruthy();
    fireEvent.click(within(bar()).getByRole('button', { name: 'GRADE' }));
    const grade = await screen.findByRole('list', { name: 'Last grade of A mile high' }, { timeout: 10_000 });
    // At sea level this car makes 257: the altitude came back with it.
    const whp = Number(/(\d+) whp; \d+ needed/.exec(grade.textContent ?? '')?.[1]);
    expect(whp).toBeGreaterThan(200);
    expect(whp).toBeLessThan(250);

    fireEvent.click(within(bar()).getByRole('button', { name: 'LEAVE' }));
    await wait();
    cleanup();
    render(<EcuLab blankStart />);
    await wait();
    expect(bar()).toBeNull();
  }, 30_000);

  it('brings back the ticks from the save', async () => {
    await saveChallenges({ passed: ['breathe'] });
    render(<EcuLab blankStart />);
    expect(await screen.findByText('PASSED')).toBeTruthy();
  });
});
