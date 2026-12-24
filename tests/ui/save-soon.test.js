// @vitest-environment jsdom
/** The debounced save: once, after its wait or as the page is put away, and never after it is dropped. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { saveSoon } from '../../src/ui/state/saveSoon.js';

describe('saveSoon', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('saves once the wait is over', () => {
    const save = vi.fn();
    saveSoon(save, 400);
    vi.advanceTimersByTime(399);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    window.dispatchEvent(new window.Event('pagehide'));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('saves at once when the page is closed during the wait, and not again', () => {
    const save = vi.fn();
    saveSoon(save, 400);
    window.dispatchEvent(new window.Event('pagehide'));
    expect(save).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does nothing once a newer save has replaced it', () => {
    const save = vi.fn();
    saveSoon(save, 400)();
    window.dispatchEvent(new window.Event('pagehide'));
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
  });
});
