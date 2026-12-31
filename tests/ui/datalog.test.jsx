// @vitest-environment jsdom

/**
 * The datalog viewer: one cursor through every channel, by pointer, keyboard and event; the
 * markers' figures; presets; a file from a real car; and the engine stand's recording in it.
 * jsdom draws nothing, so these read the table under the lanes, which holds the same numbers.
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { liveDatalog } from '../../src/sim/index.js';
import { makeLiveState } from '../../src/sim/live.js';
import { DatalogPanel } from '../../src/ui/components/datalog/DatalogPanel.jsx';
import { DatalogViewer } from '../../src/ui/components/datalog/DatalogViewer.jsx';
import { keepReference } from '../../src/ui/components/datalog/referenceLog.js';
import { LiveDatalog } from '../../src/ui/screens/dash/LiveDatalog.jsx';
import { ACTIONS } from '../../src/ui/state/reducer.js';
import { StoreProvider, useSession } from '../../src/ui/state/StoreProvider.jsx';

afterEach(() => { cleanup(); act(() => keepReference(null)); });

/** Ten seconds at 20 Hz: rpm climbs 10 a row, and the knock control steps in at 5 s. */
const rowsOf = (n = 201, from = 0) => Array.from({ length: n }, (_, k) => {
  const i = k + from;
  return {
    t: i * 0.05, running: true, rpm: 2000 + i * 10, sMap: 90, sLambda: 0.9, lambdaTarget: 0.9, stft: 0, ltft: 1, duty: 40, pw: 5,
    timing: 20, knockRetard: i >= 100 && i <= 104 ? 3 : 0, knockV: 0.4, cut: 0, misfire: 0, protect: [],
  };
});
const slider = () => screen.getByRole('slider', { name: /log, cursor/ });
/** A channel's row: the cursor's value, min, average, max. */
const read = (name) => within(screen.getByRole('rowheader', { name }).closest('tr')).getAllByRole('cell').map((c) => c.textContent);

describe('the cursor', () => {
  it('reads every channel shown at one moment, stepped with the arrow keys', () => {
    render(<DatalogViewer log={liveDatalog(rowsOf())} />);
    expect(read(/^RPM/)[0]).toBe('2000');
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(read(/^RPM/)[0]).toBe('2010');
    fireEvent.keyDown(slider(), { key: 'ArrowRight', shiftKey: true });
    expect(read(/^RPM/)[0]).toBe('2110');
    fireEvent.keyDown(slider(), { key: 'End' });
    expect(read(/^RPM/)[0]).toBe('4000');
    // A screen reader hears the moment and every channel's value, not a bare number.
    expect(slider().getAttribute('aria-valuetext')).toMatch(/^10\.00 s: RPM 4000 rpm, .*Lambda \(wideband\) 0\.900/);
  });

  it('jumps to the knock from the keyboard, the buttons and the list, and says what it is', () => {
    render(<DatalogViewer log={liveDatalog(rowsOf())} />);
    fireEvent.keyDown(slider(), { key: 'n' });
    expect(read(/^RPM/)[0]).toBe('3000');
    expect(screen.getByText('Knock control pulled 3.0°')).toBeTruthy();
    fireEvent.keyDown(slider(), { key: 'Home' });
    expect(screen.queryByText('Knock control pulled 3.0°')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next event' }));
    expect(read(/^RPM/)[0]).toBe('3000');
    fireEvent.keyDown(slider(), { key: 'Home' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Go to an event' }), { target: { value: '0' } });
    expect(read(/^RPM/)[0]).toBe('3000');
  });

  it('is shared with the screen that asks for it', () => {
    const onCursor = vi.fn();
    const { rerender } = render(<DatalogViewer log={liveDatalog(rowsOf())} cursor={5} onCursor={onCursor} />);
    expect(read(/^RPM/)[0]).toBe('3000');
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(onCursor.mock.calls[0][0]).toBeCloseTo(4.95, 9);
    rerender(<DatalogViewer log={liveDatalog(rowsOf())} cursor={1} onCursor={onCursor} />);
    expect(read(/^RPM/)[0]).toBe('2200');
  });
});

describe('min, average and max', () => {
  it('are over the whole log, then between the two markers', () => {
    render(<DatalogViewer log={liveDatalog(rowsOf())} />);
    expect(read(/^RPM/).slice(1)).toEqual(['2000', '3000', '4000']);
    for (let k = 0; k < 10; k += 1) fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.keyDown(slider(), { key: 'a' });
    for (let k = 0; k < 10; k += 1) fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Set marker B at the cursor' }));
    expect(read(/^RPM/).slice(1)).toEqual(['2100', '2150', '2200']);
    expect(screen.getByText(/from A to B: 0\.50 s to 1\.00 s/)).toBeTruthy();
    fireEvent.keyDown(slider(), { key: 'Escape' });
    expect(read(/^RPM/).slice(1)).toEqual(['2000', '3000', '4000']);
  });
});

describe('channels', () => {
  it('a preset swaps the set; a channel added past the limit drops the oldest', () => {
    render(<DatalogViewer log={liveDatalog(rowsOf())} />);
    expect(screen.queryByRole('rowheader', { name: /^Knock retard/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Knock' }));
    expect(read(/^Knock retard/)).toEqual(['0.0', '0.0', expect.any(String), '3.0']);
    const first = screen.getAllByRole('rowheader')[0].textContent;
    for (const name of ['STFT', 'LTFT', 'Injector duty', 'Pulse width']) fireEvent.click(screen.getByRole('button', { name, hidden: true }));
    expect(screen.getAllByRole('rowheader').length).toBeLessThanOrEqual(8);
    expect(screen.getAllByRole('rowheader')[0].textContent).not.toBe(first);
  });

  it('a log of one row, or none, says so rather than drawing nothing', () => {
    render(<DatalogViewer log={liveDatalog([])} empty="Start the engine." />);
    expect(screen.getByText('Start the engine.')).toBeTruthy();
    cleanup();
    render(<DatalogViewer log={liveDatalog(rowsOf(1))} empty="Start the engine." />);
    expect(screen.getByText('Start the engine.')).toBeTruthy();
  });
});

describe('a log file', () => {
  const file = (text) => ({ name: 'pull.csv', size: text.length, text: async () => text });
  const pick = (text) => fireEvent.change(screen.getByLabelText('Log file'), { target: { files: [file(text)] } });

  it('opens in the viewer, lets a column be corrected, offers no correction, and closes again', async () => {
    render(<StoreProvider><DatalogPanel log={liveDatalog(rowsOf())} /></StoreProvider>);
    pick('Time (s),RPM,MAP (kPa),AFR,Mystery\n0,2500,60,14.7,1\n0.1,2500,60,14.7,2\n0.2,2500,60,14.7,3\n');
    await waitFor(() => expect(screen.getByText(/pull\.csv: 3 rows/)).toBeTruthy());
    expect(screen.getByText(/not from the engine on the bench/)).toBeTruthy();
    expect(read(/^Lambda \(wideband\)/)[0]).toBe('1.000');
    // Its hits land on the VE table's cells, to read only.
    const hist = within(screen.getByRole('region', { name: 'Imported log histogram' }));
    expect(hist.queryByRole('button', { name: /^Apply/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Columns' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Mystery is' }), { target: { value: 'duty' } });
    expect(screen.getByRole('button', { name: 'Injector duty', hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close file' }));
    expect(screen.queryByText(/pull\.csv/)).toBeNull();
    expect(read(/^RPM/)[0]).toBe('2000');
  });

  it('that is not a log says why, and leaves what was open', async () => {
    render(<StoreProvider><DatalogPanel log={liveDatalog(rowsOf())} /></StoreProvider>);
    pick('hello\nthere\nworld\n');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/No columns found/));
    expect(read(/^RPM/)[0]).toBe('2000');
  });

  it('with no column the program knows as time asks for one', async () => {
    render(<StoreProvider><DatalogPanel log={liveDatalog(rowsOf())} /></StoreProvider>);
    pick('A,B\n0,1000\n1,2000\n2,3000\n');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/which column is the time/));
    fireEvent.change(screen.getByRole('combobox', { name: 'A is' }), { target: { value: 't' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'B is' }), { target: { value: 'rpm' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(read(/^RPM/)[0]).toBe('1000');
  });
});

describe('the engine stand\'s recording', () => {
  /** @type {Function} */
  let dispatch;
  const Capture = () => { [, dispatch] = useSession(); return null; };
  const log = (rows) => act(() => dispatch({ type: ACTIONS.SET_SESSION_FIELD, field: 'live', value: { ...makeLiveState(), running: true, ecu: { log: rows, protect: [] } } }));

  it('follows the newest row until paused, and goes back to it on Latest', () => {
    render(<StoreProvider><Capture /><LiveDatalog /></StoreProvider>);
    log(rowsOf(100));
    expect(read(/^RPM/)[0]).toBe('2990');
    log(rowsOf(100, 1));
    expect(read(/^RPM/)[0]).toBe('3000');
    // Held on one row while the log runs on.
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(read(/^RPM/)[0]).toBe('2990');
    log(rowsOf(100, 3));
    expect(read(/^RPM/)[0]).toBe('2990');
    fireEvent.click(screen.getByRole('button', { name: 'Latest' }));
    expect(read(/^RPM/)[0]).toBe('3020');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.keyDown(slider(), { key: 'End' });
    log(rowsOf(100, 50));
    expect(read(/^RPM/)[0]).toBe('3020');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    fireEvent.click(screen.getByRole('button', { name: 'Latest' }));
    expect(read(/^RPM/)[0]).toBe('3490');
  });

  it('while it follows, the slider holds still for a screen reader', () => {
    render(<StoreProvider><Capture /><LiveDatalog /></StoreProvider>);
    log(rowsOf(100));
    const before = slider().getAttribute('aria-valuetext');
    log(rowsOf(100, 5));
    expect(slider().getAttribute('aria-valuetext')).toBe(before);
  });
});
