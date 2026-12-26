// @vitest-environment jsdom
/** Learn's first week: a day is ticked, answered and remembered. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnApp } from '../../src/ui/desk/LearnApp.jsx';
import { FIRST_WEEK } from '../../src/ui/tutorial/firstWeek.js';

const show = () => render(<LearnApp shelf="week" onShelf={() => {}} />);
const [day] = FIRST_WEEK;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('the first week', () => {
  it('opens on day 1, with nothing done', () => {
    show();
    expect(screen.getByText('0 of 7 days done')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Day 1/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('a wrong answer says so without giving the right one away', () => {
    show();
    const [q] = day.quiz;
    fireEvent.click(screen.getByRole('button', { name: q.options[(q.answer + 1) % 3] }));
    expect(screen.getByText('Not that one.')).toBeTruthy();
    expect(document.body.textContent).not.toContain(q.why);
  });

  it('finishes a day, remembers it, and opens on the next', () => {
    const { unmount } = show();
    for (const t of day.tasks) fireEvent.click(screen.getByRole('checkbox', { name: t.text }));
    for (const q of day.quiz) fireEvent.click(screen.getByRole('button', { name: q.options[q.answer] }));
    expect(screen.getByText('1 of 7 days done')).toBeTruthy();
    unmount();
    show();
    expect(screen.getByText('1 of 7 days done')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Day 2/ }).getAttribute('aria-expanded')).toBe('true');
  });
});

it('puts SANDBOX\'s engine back on the bench for its own work, and leaves CAREER\'s link alone', () => {
  const onSandbox = vi.fn();
  const { container } = render(<LearnApp shelf="week" onShelf={() => {}} onSandbox={onSandbox} />);
  fireEvent.click(screen.getByRole('button', { name: /^Day 2\./ }));
  fireEvent.click(container.querySelector('a[href="#/shop"]'));
  expect(onSandbox).not.toHaveBeenCalled();
  fireEvent.click(container.querySelector('a[href^="#/build"]'));
  expect(onSandbox).toHaveBeenCalledTimes(1);
});
