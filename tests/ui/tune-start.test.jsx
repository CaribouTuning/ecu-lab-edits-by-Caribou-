// @vitest-environment jsdom

/**
 * TUNE's "Start the tune" card: three ways in, the safe base map loaded as one undoable
 * write, the guide's steps, and the advice choice putting it away.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import * as S from '../../src/sim/index.js';
import { TuneStart } from '../../src/ui/components/TuneStart.jsx';
import { StoreProvider, useBuild, useTune } from '../../src/ui/state/StoreProvider.jsx';
import { ACTIONS, reducer } from '../../src/ui/state/reducer.js';
import { buildSignature, clearTuneStart, readTuneStart, writeTuneStart } from '../../src/ui/state/tuneStart.js';

afterEach(() => { cleanup(); clearTuneStart(); });

/** A VQ35DE with bolt-ons: a factory engine with its parts changed. */
const builtVq = (s) => {
  const p = reducer(s, { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
  return reducer(p, { type: ACTIONS.SET_BUILD_FIELD, field: 'mods', value: { ...p.build.mods, intake: true, exhaust: true, headers: true } });
};

let seen = null;
/** @type {any} */
let bench = null;
function BuildProbe() { const [build, dispatch] = useBuild(); bench = { build, dispatch }; return null; }
function TimingProbe() { const [tune] = useTune(); seen = tune.timing; return null; }

describe('TuneStart', () => {
  it('offers three ways in, and the advice choice puts it away', () => {
    render(<StoreProvider init={builtVq}><TuneStart force onGo={() => {}} /></StoreProvider>);
    expect(screen.getByRole('heading', { name: 'Start the tune' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Load a safe base map/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Build it with the guide/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Tune it yourself/ }));
    expect(screen.queryByTestId('tune-start')).toBeNull();
    // Still there for later, on one line.
    expect(screen.getByTestId('tune-start-again')).toBeTruthy();
  });

  it('loads the safe base map and says how it ran', async () => {
    render(<StoreProvider init={builtVq}><TuneStart force onGo={() => {}} /><TimingProbe /></StoreProvider>);
    const before = seen;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Load a safe base map/ })); });
    await waitFor(() => expect(screen.getByTestId('tune-start-result')).toBeTruthy(), { timeout: 60_000 });
    expect(screen.getByText('Safe base map loaded')).toBeTruthy();
    // One line over the page; the work is behind Details.
    fireEvent.click(screen.getByRole('button', { name: /Details/ }));
    expect(screen.getByRole('list', { name: 'What was done, in order' })).toBeTruthy();
    expect(seen).not.toEqual(before);
  }, 90_000);

  it('opens the guide on its steps, each with a way to its page', async () => {
    const went = [];
    render(<StoreProvider init={builtVq}><TuneStart force onGo={(id) => went.push(id)} /></StoreProvider>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Build it with the guide/ })); });
    await waitFor(() => expect(screen.getByTestId('tune-start-guide')).toBeTruthy(), { timeout: 60_000 });
    // One line until All steps opens the rest.
    expect(screen.queryByText('Start with safe spark timing')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /All steps/ }));
    expect(screen.getByText('Start with safe spark timing')).toBeTruthy();
    // The first step opens what still needs doing: the injectors, or (they match) the MAF scaling.
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[0]);
    expect(['injectors', 'sensors']).toContain(went[0]);
  }, 90_000);

  it('is not offered for a stock engine', () => {
    const stock = (s) => reducer(s, { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
    render(<StoreProvider init={stock}><TuneStart force onGo={() => {}} /></StoreProvider>);
    expect(screen.queryByTestId('tune-start')).toBeNull();
  });

  it('closes its list when a step is opened, so the page it opens is in sight', async () => {
    render(<StoreProvider init={builtVq}><TuneStart force onGo={() => {}} /></StoreProvider>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Build it with the guide/ })); });
    await waitFor(() => expect(screen.getByTestId('tune-start-guide')).toBeTruthy(), { timeout: 60_000 });
    fireEvent.click(screen.getByRole('button', { name: /All steps/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[0]);
    expect(screen.queryByText('Start with safe spark timing')).toBeNull();
    expect(screen.getByTestId('tune-start-guide')).toBeTruthy();
  }, 90_000);
});

describe('a build changed after its start was chosen', () => {
  const turbo = (s) => reducer(builtVq(s), { type: ACTIONS.SET_BUILD_FIELD, field: 'turboOn', value: true });
  const set = (field, value) => act(() => bench.dispatch({ type: ACTIONS.SET_BUILD_FIELD, field, value }));
  const boost = (psi) => set('boostCurve', S.RPM.map((r) => (r >= 3000 ? psi : 0)));
  const open = (choice) => {
    render(<StoreProvider init={turbo}><BuildProbe /><TuneStart force onGo={() => {}} /></StoreProvider>);
    act(() => writeTuneStart(buildSignature(bench.build), choice));
  };
  const asked = () => screen.queryByTestId('tune-start');

  it('stays in the guide through the changes the guide asks for', async () => {
    open('guided');
    await waitFor(() => expect(screen.getByTestId('tune-start-guide').textContent).toContain('Boost target'), { timeout: 60_000 });
    for (const psi of [3, 4, 5]) { boost(psi); expect(asked()).toBeNull(); }
    // Working the new targets out: never the last build's, and never the three ways in again.
    expect(screen.queryByTestId('tune-start-guide')).toBeNull();
    expect(screen.getByText(/Working out the targets/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('tune-start-guide').textContent).not.toContain('Boost target'), { timeout: 60_000 });
    set('injIdx', 2); expect(asked()).toBeNull();
    set('octaneIdx', 2); expect(asked()).toBeNull();
    set('mods', { ...bench.build.mods, intercooler: true }); expect(asked()).toBeNull();
    // Another engine is another tune.
    act(() => bench.dispatch({ type: ACTIONS.SET_ENGINE_CONFIG_PATCH, patch: { compression: 9.5 } }));
    expect(asked()).toBeTruthy();
  }, 180_000);

  it.each(['base', 'advice'])('keeps the choice "%s" as one line through a new boost, and asks again for new parts', (choice) => {
    open(choice);
    for (const psi of [5, 6]) { boost(psi); expect(asked()).toBeNull(); expect(screen.getByTestId('tune-start-again')).toBeTruthy(); }
    set('injIdx', 3);
    expect(asked()).toBeTruthy();
  });

  it('asks again where what the browser kept is not a build', () => {
    open('advice');
    act(() => writeTuneStart('{', 'advice'));
    expect(asked()).toBeTruthy();
    expect(readTuneStart()).toEqual({ sig: '{', choice: 'advice' });
  });
});
