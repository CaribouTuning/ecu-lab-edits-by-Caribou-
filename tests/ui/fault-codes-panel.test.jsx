/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FaultCodes } from '../../src/ui/components/ecu/FaultCodes.jsx';

const freeze = { rpm: 2500, sMap: 45, throttle: 12, ect: 90, stft: 21, ltft: 14, lambda: 1.02 };

afterEach(cleanup);

describe('the scan tool on LIVE', () => {
  it('draws nothing while no code is stored', () => {
    const { container } = render(<FaultCodes dtc={{ drives: 1, timers: {}, codes: {} }} onClear={() => {}} />);
    expect(container.textContent).toBe('');
  });

  it('tells a pending code from one that lights the lamp, and clears both', () => {
    const onClear = vi.fn();
    const dtc = (confirmed) => ({ drives: 1, timers: {}, codes: { P0171: { confirmed, drive: 1, freeze } } });
    const { rerender } = render(<FaultCodes dtc={dtc(false)} onClear={onClear} />);
    expect(screen.getByText('Pending fault codes')).toBeTruthy();
    rerender(<FaultCodes dtc={dtc(true)} onClear={onClear} />);
    expect(screen.getByText('Check engine lamp on')).toBeTruthy();
    expect(screen.getByText(/long-term 14%/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear codes' }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});
