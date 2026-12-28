// @vitest-environment jsdom
// A phone's browser closes a page that holds too much and loads it again. The visit after one
// that died in the 3D opens on the flat shop, which works, not on what killed it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The module as a fresh page load has it. */
const load = async (touch = true) => {
  vi.resetModules();
  window.matchMedia = /** @type {any} */ ((q) => ({ matches: touch && q.includes('coarse') }));
  return import('../../src/ui/desk/render3d.js');
};

describe('the visit after a crash in the 3D', () => {
  beforeEach(() => window.localStorage.clear());

  it('draws less after one death', async () => {
    (await load()).mark3d(true);
    const next = await load();
    expect(next.read3d()).toBe('on');
    expect(next.careful3d()).toBe(true);
  });

  it('is never held to the old name, which a failed build also wrote', async () => {
    window.localStorage.setItem('ecu-lab:3d', 'off');
    expect((await load()).read3d()).toBe('on');
  });

  it('is not held to another build\'s trouble, nor to yesterday\'s', async () => {
    window.localStorage.setItem('ecu-lab:3d-trouble', `2|${Date.now()}|https://x/other-build.js`);
    expect((await load()).read3d()).toBe('on');
    (await load()).rule3dOut();
    expect((await load()).read3d()).toBe('off');
    const [n, at, build] = String(window.localStorage.getItem('ecu-lab:3d-trouble')).split('|');
    window.localStorage.setItem('ecu-lab:3d-trouble', `${n}|${Number(at) - 25 * 3600 * 1000}|${build}`);
    expect((await load()).read3d()).toBe('on');
  });

  it('is flat after two, and stays so until the player turns the 3D on', async () => {
    (await load()).mark3d(true);
    const second = await load();
    second.read3d();
    second.mark3d(true);
    expect((await load()).read3d()).toBe('off');
    const next = await load();
    expect(next.read3d()).toBe('off');
    next.write3d('on');
    expect((await load()).read3d()).toBe('on');
  });

  it('still draws less, but starts the count again, once the 3D has been up and well', async () => {
    (await load()).mark3d(true);
    const second = await load();
    expect(second.careful3d()).toBe(true);
    second.mark3d(true);
    second.healthy3d();
    second.mark3d(false);
    const third = await load();
    expect(third.careful3d()).toBe(true);
    third.mark3d(true);
    // Two deaths, a healthy visit between them: the 3D again, drawing less.
    const fourth = await load();
    expect(fourth.read3d()).toBe('on');
    expect(fourth.careful3d()).toBe(true);
    fourth.mark3d(true);
    // Two with none between: flat.
    expect((await load()).read3d()).toBe('off');
  });

  it('notes nothing on a phone that never had trouble', async () => {
    (await load()).healthy3d();
    expect(window.localStorage.getItem('ecu-lab:3d-trouble')).toBeNull();
  });

  it('is in 3D when the last one ended in the ordinary way', async () => {
    const last = await load();
    last.mark3d(true);
    last.mark3d(false);
    expect((await load()).read3d()).toBe('on');
  });

  it('is in 3D on a computer, which can have two windows open at once', async () => {
    (await load(false)).mark3d(true);
    expect((await load(false)).read3d()).toBe('on');
  });

  it('does not take this visit\'s own note for the last one\'s', async () => {
    const m = await load();
    expect(m.read3d()).toBe('on');
    m.mark3d(true);
    expect(m.read3d()).toBe('on');
  });
});

describe('the player asking for the 3D shop', () => {
  /** A computer whose browser says it draws in hardware, or does not. @param {boolean} hardware */
  const machine = (hardware) => {
    const gl = { getExtension: () => null };
    vi.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockImplementation(/** @type {any} */ (() => (hardware ? gl : null)));
  };
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('is taken at their word for the visit, and not for ever if nothing comes of it', async () => {
    const m = await load(false);
    m.write3d('off');
    m.insist3d();
    expect(m.read3d()).toBe('force');
    expect((await load(false)).read3d()).toBe('on');
  });

  it('is remembered where the browser says it cannot and it did', async () => {
    machine(false);
    const m = await load(false);
    m.insist3d();
    m.drew3d();
    expect((await load(false)).read3d()).toBe('force');
  });

  it('is an ordinary "on" again where it can, also for a player an older build marked for good', async () => {
    machine(true);
    const m = await load(false);
    m.insist3d();
    m.drew3d();
    expect((await load(false)).read3d()).toBe('on');
    window.localStorage.setItem('ecu-lab:3d-choice', 'force');
    const old = await load(false);
    expect(old.read3d()).toBe('force');
    old.drew3d();
    expect((await load(false)).read3d()).toBe('on');
  });

  it('is not remembered by a picture nobody asked for', async () => {
    machine(false);
    (await load(false)).drew3d();
    expect(window.localStorage.getItem('ecu-lab:3d-choice')).toBeNull();
  });

  it('turns it off again when they say so', async () => {
    const m = await load(false);
    m.insist3d();
    m.write3d('off');
    expect(m.read3d()).toBe('off');
  });
});
