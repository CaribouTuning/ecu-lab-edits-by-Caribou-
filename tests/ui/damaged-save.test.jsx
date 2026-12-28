// @vitest-environment jsdom

/**
 * A damaged save, or one from a build with parts this one does not have, must not lock the player
 * out of the game: it is put aside, and the start screen, SANDBOX and CAREER still open.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as S from '../../src/sim/index.js';
import EcuLab from '../../src/ui/EcuLab.jsx';
import { ErrorBoundary } from '../../src/ui/ErrorBoundary.jsx';
import { accept, newCareer, reviveCareer } from '../../src/ui/career/shop.js';
import { makeInitialState } from '../../src/ui/state/initialState.js';
import { ACTIONS, reducer } from '../../src/ui/state/reducer.js';
import { enterSandbox } from './nav.js';

vi.setConfig({ testTimeout: 90_000 });

const hadResizeObserver = 'ResizeObserver' in window;
if (!hadResizeObserver) window.ResizeObserver = /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} });
afterAll(() => { if (!hadResizeObserver) delete (/** @type {any} */ (window)).ResizeObserver; });
beforeEach(() => { window.location.hash = ''; localStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** @type {any} */
const good = (() => {
  const s = reducer(makeInitialState({ blank: true }), { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('ls1')) });
  return JSON.parse(JSON.stringify({ v: 1, build: s.build, tune: s.tune }));
})();
const boot = async (/** @type {any} */ save) => {
  window.location.hash = '';
  localStorage.setItem('sandbox', JSON.stringify(save));
  render(<ErrorBoundary><EcuLab blankStart /></ErrorBoundary>);
  await act(async () => { await new Promise((r) => { setTimeout(r, 50); }); });
};
const withBuild = (/** @type {object} */ b) => ({ ...good, build: { ...good.build, ...b } });
const withTune = (/** @type {object} */ t) => ({ ...good, tune: { ...good.tune, ...t } });

describe('a SANDBOX save', () => {
  it('opens as it was left when it is whole', async () => {
    await boot(good);
    enterSandbox();
    expect(screen.queryByTestId('engine-start')).toBeNull();
    expect(localStorage.getItem('sandbox-backup')).toBeNull();
  });

  it.each([
    ['a table that is not one', withTune({ ve: 'x' })],
    ['no table', withTune({ ve: null })],
    ['a table with cells missing', withTune({ timing: [[1]] })],
    ['a hole in a table', withTune({ afr: good.tune.afr.map((/** @type {any} */ r, /** @type {number} */ i) => (i ? r : r.map(() => null))) })],
    ['no engine', withBuild({ engineConfig: null })],
    ['an empty engine', withBuild({ engineConfig: {} })],
    ['no bore', withBuild({ engineConfig: { ...good.build.engineConfig, bore: null } })],
    ['injectors this build does not have', withBuild({ injIdx: 99 })],
    ['a compressor this build does not have', withBuild({ turboOn: true, compressorIdx: 99 })],
  ])('with %s is put aside, and the bench is empty', async (_, save) => {
    await boot(save);
    expect(screen.queryByText('Something broke.')).toBeNull();
    enterSandbox();
    expect(screen.getByTestId('engine-start')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('sandbox-backup') ?? 'null')).toEqual(save);
  });

  it('whose spare maps are damaged opens with those slots empty', async () => {
    for (const maps of [null, [{ ve: 'x' }, null, null, null]]) {
      await boot(withTune({ maps }));
      enterSandbox();
      expect(screen.queryByText('Something broke.')).toBeNull();
      expect(screen.queryByTestId('engine-start')).toBeNull();
      cleanup();
    }
  });
});

describe('the error screen', () => {
  it('has a way out that keeps a copy of the bench and leaves the career alone', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    localStorage.setItem('sandbox', JSON.stringify(good));
    localStorage.setItem('shop', 'the career');
    const Broken = () => { throw new Error('no such part'); };
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start with an empty bench' })); });
    expect(localStorage.getItem('sandbox')).toBeNull();
    expect(JSON.parse(localStorage.getItem('sandbox-backup') ?? 'null')).toEqual(good);
    expect(localStorage.getItem('shop')).toBe('the career');
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('a CAREER save', () => {
  it('with a damaged car keeps the shop, and its customer can be taken again', () => {
    const shop = JSON.parse(JSON.stringify(accept({ ...newCareer(1), money: 4321 }, 'intake-maf')));
    expect(reviveCareer(shop).lifts).toHaveLength(1);
    for (const car of [{ build: {}, tune: {} }, { ...shop.lifts[0].car, tune: { ...shop.lifts[0].car.tune, ve: null } }]) {
      const c = reviveCareer({ ...shop, lifts: [{ ...shop.lifts[0], car }] });
      expect(c.lifts).toEqual([]);
      expect(c.working).toBeNull();
      expect(c.money).toBe(4321);
      expect(accept(c, 'intake-maf').lifts).toHaveLength(1);
    }
  });
});
