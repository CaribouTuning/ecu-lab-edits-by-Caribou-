// @vitest-environment jsdom

/** The low-octane table's switch, its learned value and the reset, on TUNE → SPARK. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it } from 'vitest';

import * as S from '../../src/sim/index.js';
import { EcuSection } from '../../src/ui/components/ecu/EcuSection.jsx';
import { KnockLearnNote } from '../../src/ui/components/ecu/KnockLearnNote.jsx';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useSession } from '../../src/ui/state/StoreProvider.jsx';

afterEach(cleanup);

function Bench() {
  const [, dispatch] = useSession();
  return (
    <>
      <button type="button" onClick={() => dispatch({ type: ACTIONS.APPLY_PRESET, preset: S.applyPreset(S.presetById('ls1')) })}>load-ls1</button>
      <button type="button" onClick={() => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'knockLearn', value: 0.42 })}>learn</button>
      <EcuSection embedded section="spark" title="Spark" />
      <KnockLearnNote />
    </>
  );
}

it('is offered on a GM engine only, shows what was learned, and resets it', () => {
  render(<StoreProvider><Bench /></StoreProvider>);
  expect(screen.queryByRole('switch', { name: 'Low-octane table' })).toBeNull();
  fireEvent.click(screen.getByText('load-ls1'));
  expect(screen.queryByText(/Knock learn:/)).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: 'Low-octane table' }));
  const reset = () => /** @type {HTMLButtonElement} */ (screen.getByRole('button', { name: 'Reset knock learn' }));
  expect(reset().disabled).toBe(true);
  fireEvent.click(screen.getByText('learn'));
  expect(screen.getByText('42%')).toBeTruthy();
  fireEvent.click(reset());
  expect(screen.getByText('0%')).toBeTruthy();
});
