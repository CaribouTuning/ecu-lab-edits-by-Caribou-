// @vitest-environment jsdom

/**
 * The Physics app's engine breakdown where there is no 3D: the parts and their numbers are all
 * still there, by keyboard and screen reader.
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildRig } from '../../src/sim/rig.js';
import { Breakdown } from '../../src/ui/desk/Breakdown.jsx';
import { engineSpecOf } from '../../src/ui/world/models/engineSpec.js';

afterEach(cleanup);

const show = (/** @type {string} */ id, more = {}) => {
  const rig = buildRig({ preset: id });
  const point = { rpm: 5000, map: 98, timing: 24, peakPressure: 72, egt: 820, pw: 9, duty: 60, fuelMass: 38 };
  return render(<Breakdown engineConfig={rig.build.engineConfig} derived={rig.derived} spec={engineSpecOf(rig.build, rig.derived)} engineId={id} point={point} gx={null} {...more} />);
};
const list = () => within(screen.getByRole('group', { name: 'Every part' }));
const panel = () => screen.getByRole('region', { name: 'The chosen part' });

describe('the engine breakdown page', () => {
  it('falls back to the list when there is no 3D, and tells what a part is and does', async () => {
    const onWear = vi.fn();
    show('ls1', { health: { piston: 91, bearing: 62, valve: 99 }, onWear });
    await waitFor(() => expect(screen.getByText(/not showing 3D/)).toBeTruthy());
    expect(screen.queryByLabelText('Take it apart')).toBeNull();
    // A pushrod V8 has pushrods and lifters, and no fuel pump on its cam.
    expect(list().getByRole('button', { name: /^Pushrods/ })).toBeTruthy();
    expect(list().queryByRole('button', { name: /High-pressure/ })).toBeNull();
    const rods = list().getByRole('button', { name: /^Rod bearing shells/ });
    fireEvent.click(rods);
    expect(rods.getAttribute('aria-pressed')).toBe('true');
    expect(panel().textContent).toMatch(/Rod bearing shells × 16/);
    expect(panel().textContent).toMatch(/If the tune is wrong/);
    expect(panel().textContent).toMatch(/Life left62 %/);
    expect(panel().textContent).not.toMatch(/NaN|undefined/);
    fireEvent.click(within(panel()).getByRole('button', { name: /Bearings in Engine wear/ }));
    expect(onWear).toHaveBeenCalledOnce();
  });

  it('narrows the list to a system, and offers a cylinder for every one the engine has', () => {
    show('n54');
    fireEvent.click(screen.getByRole('button', { name: 'Lubrication' }));
    expect(list().getByRole('button', { name: /^Oil pump/ })).toBeTruthy();
    expect(list().queryByRole('button', { name: /^Crankshaft/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Everything' }));
    expect(list().getByRole('button', { name: /^Crankshaft/ })).toBeTruthy();
    const cyls = within(screen.getByRole('group', { name: 'Cylinder' }));
    expect(cyls.getAllByRole('button')).toHaveLength(6);
    fireEvent.click(cyls.getByRole('button', { name: 'Cylinder 4' }));
    expect(cyls.getByRole('button', { name: 'Cylinder 4' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('fires 1-5-3-6-2-4')).toBeTruthy();
  });

  it('moves the lift only on an engine whose lift moves', () => {
    show('vq37vhr');
    const s = screen.getByLabelText('Intake valve lift');
    fireEvent.change(s, { target: { value: s.getAttribute('min') } });
    const low = s.getAttribute('aria-valuetext');
    fireEvent.change(s, { target: { value: s.getAttribute('max') } });
    expect(s.getAttribute('aria-valuetext')).not.toBe(low);
    cleanup();
    show('n54');
    expect(screen.queryByLabelText('Intake valve lift')).toBeNull();
  });
});
