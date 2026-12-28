// @vitest-environment jsdom

/**
 * Work the simulator finishes after the player has moved on. A factory engine, a safe base map, a
 * pull and a customer's car each wait on it; the answer goes on the bench it was asked for on, or
 * nowhere.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What is waiting on the simulator, answered by the test when it likes. @type {{task: string, answer: (v: any) => void}[]} */
const waiting = [];
vi.mock('../../src/ui/sim/warm.js', () => ({
  warm: (task) => { let answer; const p = new Promise((r) => { answer = r; }); waiting.push({ task, answer }); return p; },
  warmList: () => {},
}));

import * as S from '../../src/sim/index.js';
import { TRAINING } from '../../src/ui/career/catalog.js';
import { CareerOffice } from '../../src/ui/career/ShopScreen.jsx';
import { accept, newCareer } from '../../src/ui/career/shop.js';
import { TuneStart } from '../../src/ui/components/TuneStart.jsx';
import { EcuLabApp } from '../../src/ui/EcuLab.jsx';
import { EngineStart } from '../../src/ui/screens/build/EngineStart.jsx';
import { StoreProvider, useBuild, useCareer, useSandboxStash, useSession, useTune } from '../../src/ui/state/StoreProvider.jsx';
import { ACTIONS, reducer } from '../../src/ui/state/reducer.js';
import { clearTuneStart, readTuneStart } from '../../src/ui/state/tuneStart.js';
import { goTo } from './nav.js';

// An engine's breathing is solved here the first time it is used.
vi.setConfig({ testTimeout: 90_000 });

const hadResizeObserver = 'ResizeObserver' in window;
if (!hadResizeObserver) window.ResizeObserver = /** @type {any} */ (class { observe() {} unobserve() {} disconnect() {} });
afterAll(() => { if (!hadResizeObserver) delete (/** @type {any} */ (window)).ResizeObserver; });
beforeEach(() => { window.location.hash = ''; localStorage.clear(); });
afterEach(() => { cleanup(); waiting.length = 0; clearTuneStart(); });

/** @type {any} the store, as the last render saw it */
let now;
function Probe() {
  const [build, dispatch] = useBuild();
  const [tune] = useTune();
  const [session] = useSession();
  const [career] = useCareer();
  now = { build, tune, session, career, dispatch, stash: useSandboxStash() };
  return null;
}
const answer = (/** @type {typeof waiting} */ list) => act(async () => { for (const w of list) w.answer(null); await new Promise((r) => { setTimeout(r, 0); }); });
/** What a press sends to the simulator. @param {() => void} press */
const asks = (press) => { const n = waiting.length; press(); return waiting.slice(n); };
const customersCar = () => act(() => now.dispatch({ type: ACTIONS.ENTER_CAREER, career: accept(newCareer(1), 'intake-maf') }));

describe('a factory engine that is ready late', () => {
  const open = () => {
    const ui = (/** @type {boolean} */ on) => <StoreProvider blank><Probe />{on && <EngineStart />}</StoreProvider>;
    const { rerender } = render(ui(true));
    fireEvent.click(screen.getByText('Start with a factory engine'));
    return () => rerender(ui(false));
  };
  const pick = (/** @type {string} */ name) => {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
    return asks(() => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Use ${name}`) })));
  };

  it('never goes into a customer\'s car', async () => {
    const leave = open();
    const ls1 = pick('GM LS1');
    customersCar();
    leave();
    const bore = now.build.engineConfig.bore;
    await answer(ls1);
    expect(now.session.mode).toBe('career');
    expect(now.build.engineConfig.bore).toBe(bore);
    expect(now.build.originPresetId).not.toBe('ls1');
  });

  it('is the last one asked for, whichever is ready first', async () => {
    for (const firstReady of [0, 1]) {
      open();
      const both = [pick('Nissan VQ35HR'), pick('GM LS1')];
      await answer(both[firstReady]);
      await answer(both[1 - firstReady]);
      expect(now.build.originPresetId).toBe('ls1');
      cleanup();
    }
  });
});

describe('a safe base map that is ready late', () => {
  const built = (/** @type {any} */ s) => {
    const p = reducer(s, { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
    return reducer(p, { type: ACTIONS.SET_BUILD_FIELD, field: 'mods', value: { ...p.build.mods, intake: true, headers: true } });
  };
  const ask = () => {
    const ui = (/** @type {boolean} */ on) => <StoreProvider init={built}><Probe />{on && <TuneStart force onGo={() => {}} />}</StoreProvider>;
    const { rerender } = render(ui(true));
    return { map: asks(() => fireEvent.click(screen.getByRole('button', { name: /Load a safe base map/ }))), leave: () => rerender(ui(false)) };
  };

  it('never goes over a customer\'s tables', async () => {
    const { map, leave } = ask();
    customersCar();
    leave();
    const tables = now.tune.timing;
    await answer(map);
    expect(now.tune.timing).toBe(tables);
    // And SANDBOX is not told that it was loaded.
    expect(readTuneStart()).toBeNull();
  });

  it('is not loaded over parts changed while it was worked out', async () => {
    const { map } = ask();
    act(() => now.dispatch({ type: ACTIONS.SET_BUILD_FIELD, field: 'octaneIdx', value: 3 }));
    const tables = now.tune.timing;
    await answer(map);
    expect(now.tune.timing).toBe(tables);
    expect(readTuneStart()).toBeNull();
    // It can be asked for again.
    expect(screen.getByRole('button', { name: /Load a safe base map/ }).hasAttribute('disabled')).toBe(false);
  });
});

describe('a pull that is ready late', () => {
  it('is not banked as the customer\'s car\'s, and RUN works again after it', async () => {
    const stock = (/** @type {any} */ s) => reducer(s, { type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('vq35de-revup')) });
    window.location.hash = '#/dyno/result';
    render(<StoreProvider init={stock}><Probe /><EcuLabApp /></StoreProvider>);
    await answer([]);
    const pull = asks(() => fireEvent.click(screen.getByRole('button', { name: /Run a pull/ })));
    expect(now.session.running).toBe(true);
    customersCar();
    await answer(pull);
    expect(now.session.result).toBeNull();
    expect(now.session.pullCount).toBe(0);
    expect(now.session.running).toBe(false);

    // Back in SANDBOX with a pull still out on the customer's car: SANDBOX's own RUN is free.
    goTo('DYNO');
    const theirs = asks(() => fireEvent.click(screen.getByRole('button', { name: /Run a pull/ })));
    act(() => now.dispatch({ type: ACTIONS.ENTER_SANDBOX }));
    expect(now.session.running).toBe(false);
    await answer(theirs);
    expect(now.session.pullCount).toBe(0);
    const own = asks(() => fireEvent.click(screen.getByRole('button', { name: /Run a pull/ })));
    await answer(own);
    expect(now.session.pullCount).toBe(1);
  });
});

describe('a customer\'s car that arrives late', () => {
  const shop = () => ({ ...newCareer(1), money: 5000, rep: 100, owned: ['laptop', 'wideband', 'dyno', 'lift2'], trained: TRAINING.map((t) => t.id) });
  const open = () => {
    render(<StoreProvider blank><Probe /><CareerOffice onWork={() => {}} /></StoreProvider>);
    act(() => now.dispatch({ type: ACTIONS.ENTER_CAREER, career: shop() }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Customers/ })[0]);
  };
  const cars = () => screen.getAllByRole('button', { name: /^Take / }).filter((b) => !b.hasAttribute('disabled'));

  it('does not undo what was bought while it was on its way', async () => {
    open();
    const car = asks(() => fireEvent.click(cars()[0]));
    fireEvent.click(screen.getAllByRole('button', { name: /^Upgrades/ })[0]);
    const buy = screen.getAllByRole('button').find((b) => /buy/i.test(`${b.textContent}${b.getAttribute('aria-label') ?? ''}`) && !b.hasAttribute('disabled'));
    fireEvent.click(/** @type {HTMLElement} */ (buy));
    const { money, owned } = now.career;
    expect(money).toBeLessThan(5000);
    await answer(car);
    expect(now.career.lifts).toHaveLength(1);
    expect(now.career.money).toBe(money);
    expect(now.career.owned).toEqual(owned);
  });

  it('does not replace another car that arrived first, and is never taken in twice', async () => {
    open();
    const first = asks(() => fireEvent.click(cars()[0]));
    const second = asks(() => fireEvent.click(cars()[0]));
    const again = asks(() => fireEvent.click(cars()[0]));
    await answer([...first, ...second, ...again]);
    expect(new Set(now.career.lifts.map((/** @type {any} */ l) => l.jobId)).size).toBe(2);
    expect(now.career.lifts).toHaveLength(2);
  });
});
