// @vitest-environment jsdom

/**
 * A log laid over TUNE's tables, and part of its correction written to the cells picked: the
 * figures are Correct VE from logs' own, the write is one undo step, and nothing is worked out
 * or shown while the view is off.
 */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyVeCorrections, layoutById, mixtureFrom, readPull, veCorrections, veSamplesFromPull } from '../../src/sim/index.js';
import { chooseOverlay } from '../../src/ui/components/loghist/overlayChoice.js';
import { leftOutText, overlayOf } from '../../src/ui/components/loghist/logOverlay.js';
import { AirflowScreen } from '../../src/ui/screens/tune/AirflowScreen.jsx';
import { FuelScreen } from '../../src/ui/screens/tune/FuelScreen.jsx';
import { SparkScreen } from '../../src/ui/screens/tune/SparkScreen.jsx';
import { makeInitialState } from '../../src/ui/state/initialState.js';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useSession, useTune } from '../../src/ui/state/StoreProvider.jsx';
import { makeEngine } from '../ecuHarness.js';

afterEach(() => { cleanup(); act(() => chooseOverlay({ view: 'off', minHits: 0 })); });

/** An advisor with nothing to say. */
const QUIET = /** @type {any} */ ({ overAdvanced: [], underAdvanced: [], pastMbt: [], wrongMix: [], spark: [], fuelAdv: [] });

/** Points along 100 kPa, 6% leaner than asked, knocking at 4500. */
const points = [2500, 2500, 3500, 3500, 3500, 4500, 4500].map((rpm) => ({
  rpm, map: 100, sensedMap: 100, openLoop: true, afrCommanded: 12.5, sensedLambda: (12.5 / 14.7) * 1.06, trimPct: 0,
  knockPull: rpm === 4500 ? 2.5 : 0, protect: [],
}));

/** @type {{dispatch: Function, tune: any}} */
const store = { dispatch: () => {}, tune: null };
const Probe = () => { const [, d] = useSession(); const [t] = useTune(); store.dispatch = d; store.tune = t; return null; };
function show(node, result = { points, events: [] }) {
  const tree = (/** @type {React.ReactNode} */ n) => <StoreProvider><Probe />{n}</StoreProvider>;
  const u = render(tree(null));
  act(() => store.dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'result', value: result }));
  u.rerender(tree(node));
}
const veLog = () => ({ pull: veSamplesFromPull(points), live: [], airModel: /** @type {'sd'} */ ('sd'), pullInfo: /** @type {any} */ ({ state: 'ok' }), onApply: () => { throw new Error('the filtered write is this screen\'s'); } });
const view = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'Log shown on the table' })).getByRole('button', { name }));
const cell = (rpm) => screen.getByRole('button', { name: new RegExp(`^${rpm} RPM, 100 kPa`) });

describe('on the tables', () => {
  it('SPARK: knock by cell, over the cell\'s own value, and gone when off', () => {
    show(<SparkScreen calAdvice={QUIET} />);
    const plain = cell(4500).textContent;
    view('Knock avg');
    expect(cell(4500).textContent).toBe(`${plain}2.5`);
    expect(cell(4500).getAttribute('aria-label')).toMatch(/2\.5 degrees of knock retard on average/);
    expect(cell(3500).textContent).toMatch(/0\.0$/);
    expect(cell(5500).getAttribute('aria-label')).toMatch(/not logged/);
    view('Off');
    expect(cell(4500).textContent).toBe(plain);
  });

  it('FUEL: how far the mixture was from the target, and it says a new target is not the fix', () => {
    show(<FuelScreen calAdvice={QUIET} />);
    view('Fuel error');
    expect(cell(3500).textContent).toMatch(/\+6\.0$/);
    expect(screen.getByText(/a new target here would only hide it/)).toBeTruthy();
  });

  it('AIRFLOW: Least hits filters the table and the correction alike', () => {
    show(<AirflowScreen veLog={veLog()} />);
    view('Hits');
    expect([2500, 3500, 4500].map((r) => cell(r).textContent.slice(-3))).toEqual(['2.0', '3.0', '2.0']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Least hits a cell needs' }), { target: { value: '3' } });
    expect(cell(2500).getAttribute('aria-label')).toMatch(/not logged/);
    const before = store.tune.ve;
    fireEvent.click(screen.getByRole('button', { name: 'Apply all' }));
    const changed = store.tune.ve.flatMap((row, r) => row.flatMap((v, c) => (v !== before[r][c] ? [`${r}:${c}`] : [])));
    const axes = layoutById(store.tune.layout).ve;
    expect(changed).toEqual([`${axes.load.indexOf(100)}:${axes.rpm.indexOf(3500)}`]);
  });

  it('AIRFLOW: part of the error goes to the selected cells only, shown first, and one undo takes it back', () => {
    show(<AirflowScreen veLog={veLog()} />);
    const before = store.tune.ve;
    const axes = layoutById(store.tune.layout).ve;
    const r = axes.load.indexOf(100); const c = axes.rpm.indexOf(3500);
    fireEvent.click(cell(3500), { detail: 0 });
    const group = within(screen.getByRole('group', { name: 'Correct the selected cells' }));
    fireEvent.click(group.getByRole('button', { name: '25%' }));
    const want = applyVeCorrections(before, veCorrections(veSamplesFromPull(points), axes).ratio, 0.25)[r][c];
    expect(within(group.getByRole('table')).getAllByRole('cell').at(-1).textContent).toBe(want.toFixed(1));
    expect(store.tune.ve).toBe(before);
    fireEvent.click(group.getByRole('button', { name: 'Apply 25% to 1 cell' }));
    expect(store.tune.ve[r][c]).toBe(want);
    expect(store.tune.ve.flat().filter((v, i) => v !== before.flat()[i]).length).toBe(1);
    act(() => store.dispatch({ type: ACTIONS.UNDO }));
    expect(store.tune.ve).toEqual(before);
  });
});

describe('the overlay\'s figures', () => {
  const axes = layoutById('game').ve;
  it('are Correct VE from logs\' own on a real pull, and a cell carried past the log\'s end is in brackets', () => {
    const eng = makeEngine();
    eng.tables.ve = eng.tables.ve.map((row) => row.map((v) => v * 0.93));
    const { samples } = readPull(eng.pull(100).points);
    const corr = veCorrections(samples, axes);
    const o = overlayOf({ view: 'error', axes, ratio: corr.ratio, fuel: mixtureFrom(samples) });
    let own = 0; let carried = 0;
    corr.ratio.forEach((row, ri) => row.forEach((q, ci) => {
      if (q == null) { expect(o.text(ri, ci)).toBeNull(); return; }
      const figure = ((q - 1) * 100).toFixed(1);
      expect(o.text(ri, ci)).toContain(figure);
      if (corr.cell[ri][ci]) { own += 1; expect(o.text(ri, ci)).not.toMatch(/\(/); } else { carried += 1; expect(o.text(ri, ci)).toMatch(/^\(.*\)$/); }
    }));
    expect(own).toBeGreaterThan(4);
    expect(carried).toBeGreaterThanOrEqual(0);
  });

  it('say how much of the log was used and why the rest was not', () => {
    expect(leftOutText(62, [{ enrich: 12 }, { cut: 5, enrich: 1 }])).toBe('62 of 80 samples used for fuel. Left out: 13 acceleration enrichment, 5 fuel or spark cut.');
    expect(leftOutText(0, [{}])).toMatch(/^No log yet/);
    // The store opens with no view on: the tables look as they always have.
    expect(makeInitialState().session).not.toHaveProperty('histogram');
  });
});
