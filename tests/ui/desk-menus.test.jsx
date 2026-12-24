// @vitest-environment jsdom

/**
 * The laptop's Settings and notifications menus: they open over the desktop, and they shut the
 * ways a menu shuts.
 */

import { readFileSync } from 'node:fs';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import EcuLab from '../../src/ui/EcuLab.jsx';

import { enterSandbox } from './nav.js';

afterEach(cleanup);

const menu = () => screen.queryByRole('menu', { name: 'Settings' });

describe('the menu bar’s menus', () => {
  it('shut on Escape, on a press outside and on their own button, and not on a press inside', () => {
    render(<EcuLab />);
    enterSandbox();
    fireEvent.click(screen.getAllByRole('button', { name: 'Open the laptop' })[0]);
    const settings = screen.getByRole('button', { name: 'Settings' });
    fireEvent.click(settings);
    expect(menu()).toBeTruthy();
    fireEvent.pointerDown(/** @type {HTMLElement} */ (menu()));
    expect(menu()).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menu()).toBeNull();
    fireEvent.click(settings);
    fireEvent.pointerDown(document.body);
    expect(menu()).toBeNull();
    fireEvent.click(settings);
    fireEvent.pointerDown(settings);
    fireEvent.click(settings);
    expect(menu()).toBeNull();
  });

  it('stand over the desktop: the bar that holds them is painted first, so it must be raised', () => {
    // jsdom lays nothing out: the rule itself. Without it no item in either menu could be clicked.
    const css = readFileSync('src/ui/desk/Desk.module.css', 'utf8');
    const bar = css.slice(css.indexOf('.taskbar {'), css.indexOf('}', css.indexOf('.taskbar {')));
    expect(bar).toMatch(/order: -1/);
    expect(bar).toMatch(/z-index: [1-9]/);
  });
});
