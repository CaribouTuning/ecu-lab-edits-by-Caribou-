// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyPreset, presetById } from '../../src/sim/index.js';
import { LiveEcuPanel } from '../../src/ui/screens/dash/LiveEcuPanel.jsx';
import { EcuControlScreen } from '../../src/ui/screens/tune/EcuControlScreen.jsx';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useBuild } from '../../src/ui/state/StoreProvider.jsx';

afterEach(cleanup);

function Fit({ id }) {
  const [, dispatch] = useBuild();
  return <button type="button" onClick={() => dispatch({ type: ACTIONS.APPLY_PRESET, preset: applyPreset(presetById(id)) })}>fit</button>;
}

/** Both pages with this engine on the bench. */
function show(id) {
  render(<StoreProvider><Fit id={id} /><EcuControlScreen section="vvt" title="Variable cam timing" icon={null} liveVars={{}} /><LiveEcuPanel /></StoreProvider>);
  fireEvent.click(screen.getByText('fit'));
}

describe('VVEL on screen', () => {
  it('gives the VQ37VHR its table, its log channels and its fault', () => {
    show('vq37vhr');
    expect(screen.getAllByText(/VVEL valve duration/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Intake valve lift' })).toBeTruthy();
    expect(screen.getByLabelText('VVEL fault')).toBeTruthy();
  });
  it('shows none of it on an engine without VVEL', () => {
    show('vq35hr');
    expect(screen.queryAllByText(/VVEL/)).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Intake valve lift' })).toBeNull();
    expect(screen.queryByLabelText('VVEL fault')).toBeNull();
  });
});
