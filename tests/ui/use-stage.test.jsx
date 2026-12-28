// @vitest-environment jsdom
// What a 3D view holds on the graphics card is given back when the view gives up, and what the
// shop was showing is shown again when a lost picture is redrawn.
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stages = [];
const shops = [];
const slow = { hopeless: false };
/** How much there is in the picture on each way of drawing it. */
const phone = { is: false, up: false, well: 0, choice: 'on' };
const seen = { full: 200, plain: 200, direct: 200 };

vi.mock('../../src/ui/desk/render3d.js', () => ({ hasHardwareGl: () => true, read3d: () => phone.choice, write3d: (v) => { phone.choice = v; }, insist3d: () => { phone.choice = 'force'; }, drew3d: vi.fn(), rule3dOut: vi.fn(), careful3d: () => false, isTouch: () => phone.is, mark3d: (up) => { phone.up = up; }, healthy3d: () => { phone.well += 1; } }));
vi.mock('../../src/ui/desk/stageGovernor.js', () => ({
  createGovernor: (start) => ({ rung: 0, look: { start }, frame: () => false, get hopeless() { return slow.hopeless; } }),
}));
vi.mock('../../src/ui/world/stage.js', () => ({
  createStage: (canvas) => {
    const s = { canvas, renderer: { debug: {} }, setLook: vi.fn(), resize: vi.fn(), render: vi.fn(), dispose: vi.fn(), setMaxDpr: vi.fn(), path: 'full',
      // Parked, its picture is one pixel, as stage.js makes it: nothing in it to tell from nothing.
      parked: false, park: (on) => { s.parked = on; },
      contrast: () => (s.parked ? 0 : seen[s.path]),
      simplify: () => { if (s.path === 'direct') return false; s.path = s.path === 'full' ? 'plain' : 'direct'; return true; } };
    stages.push(s);
    return s;
  },
}));
const load = { never: false, wait: /** @type {Promise<null>|null} */ (null) };
vi.mock('../../src/ui/desk/bakedShop.js', () => ({ loadBakedShop: (onProgress) => { onProgress(0.42); return load.never ? new Promise(() => {}) : load.wait ?? Promise.resolve(null); } }));
vi.mock('../../src/ui/desk/shopScene.js', () => ({
  shopReady: Promise.resolve(),
  buildShopScene: () => {
    const shop = {
      surfaces: {}, anchors: {}, camera: { updateMatrixWorld() {} },
      dispose: vi.fn(), hover: vi.fn(), mark: vi.fn(), setDamage: vi.fn(), setPose: vi.fn(), setFrame: vi.fn(), update: vi.fn(),
      setEngine: vi.fn(), setCars: vi.fn(), moving: () => false, busy: () => false, pickAt: () => null,
    };
    shops.push(shop);
    return shop;
  },
}));

const { useStage } = await import('../../src/ui/desk/useStage.js');
const { ShopBackdrop } = await import('../../src/ui/desk/ShopBackdrop.jsx');
const { Desk } = await import('../../src/ui/desk/Desk.jsx');

/** @type {FrameRequestCallback[]} */
let frames = [];
/** Runs the frames asked for so far; says how many there were. */
const tick = async () => { const f = frames; frames = []; await act(async () => { f.forEach((fn) => fn(Date.now())); }); return f.length; };
const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });

beforeEach(() => {
  phone.is = false; phone.up = false; phone.well = 0; phone.choice = 'on';
  stages.length = 0; shops.length = 0; frames = []; slow.hopeless = false; load.never = false; load.wait = null; Object.assign(seen, { full: 200, plain: 200, direct: 200 });
  vi.stubGlobal('WebGLRenderingContext', class {});
  vi.stubGlobal('requestAnimationFrame', (fn) => { frames.push(fn); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function View({ setup = () => ({}) }) {
  const { canvasRef, failed, canvasKey } = useStage(setup, { real: true });
  return failed ? <p>flat</p> : <canvas key={canvasKey} ref={canvasRef} />;
}

describe('a 3D view that gives up', () => {
  it('too slow: gives the stage back', async () => {
    const dispose = vi.fn();
    const { findByText } = render(<View setup={() => ({ dispose })} />);
    await settle();
    slow.hopeless = true;
    await tick();
    await findByText('flat');
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('a shader that will not build: gives the stage back and stops drawing', async () => {
    const { findByText } = render(<View />);
    await settle();
    await act(async () => stages[0].renderer.debug.onShaderError());
    await findByText('flat');
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
    expect(await tick()).toBe(0);
  });

  it('a scene that throws while it is built: gives the stage back', async () => {
    const { findByText } = render(<View setup={() => { throw new Error('no scene'); }} />);
    await settle();
    await findByText('flat');
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('gives it back once, not again as the view closes', async () => {
    const { unmount } = render(<View />);
    await settle();
    slow.hopeless = true;
    await tick();
    unmount();
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
  });
});

describe('on a phone', () => {
  it('a picture taken away while it is being looked at is drawn once more with less, then the flat shop shows', async () => {
    phone.is = true;
    const { container, findByText } = render(<View />);
    await settle();
    const lose = () => act(async () => { container.querySelector('canvas').dispatchEvent(new window.Event('webglcontextlost')); });
    await lose();
    await waitFor(() => expect(stages).toHaveLength(2));
    await settle();
    expect(stages[0].setLook.mock.calls[0][0].start).toBe(0);
    expect(stages[1].setLook.mock.calls[0][0].start).toBe(3);
    await lose();
    await findByText('flat');
    expect(stages).toHaveLength(2);
  });

  it('notes that the 3D is up, and takes the note back as the page or the shop goes', async () => {
    const { unmount } = render(<View />);
    await settle();
    expect(phone.up).toBe(true);
    window.dispatchEvent(new window.Event('pagehide'));
    expect(phone.up).toBe(false);
    phone.up = true;
    unmount();
    expect(phone.up).toBe(false);
  });
});

describe('on a phone, under a full-screen app', () => {
  const at = (/** @type {'desk'|'bay'} */ mode, covered = false) => <ShopBackdrop mode={mode} phone covered={covered} engineSpec={{}} rpm={0} onPick={() => {}} onLook={() => {}} />;
  const picture = (/** @type {HTMLElement} */ el) => el.querySelector('canvas');
  const flat = (/** @type {HTMLElement} */ el) => el.querySelector('[role="list"]');
  const draw = async (n = 6) => { for (let i = 0; i < n; i += 1) await tick(); };
  beforeEach(() => { phone.is = true; });

  it('a game opened, or loaded again, inside TUNE has the 3D shop when it is left', async () => {
    const { container, rerender } = render(at('desk', true));
    await waitFor(() => expect(shops).toHaveLength(1));
    await draw();
    expect(stages[0].parked).toBe(true);
    expect(stages[0].render).not.toHaveBeenCalled();
    rerender(at('bay'));
    await draw(2);
    expect(stages[0].path).toBe('full');
    expect(picture(container)).toBeTruthy();
    expect(flat(container)).toBeNull();
    expect(container.querySelector('[class*=backdropWaiting]')).toBeNull();
  });

  it('a picture taken away while the player is in another iPhone app and TUNE is open comes back in 3D', async () => {
    const { container, rerender } = render(at('bay'));
    await waitFor(() => expect(shops).toHaveLength(1));
    await draw();
    rerender(at('desk', true));
    await draw();
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { picture(container)?.dispatchEvent(new window.Event('webglcontextlost')); });
    vis.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); });
    vis.mockRestore();
    await waitFor(() => expect(shops).toHaveLength(2));
    await draw();
    expect(stages[1].render).not.toHaveBeenCalled();
    rerender(at('bay'));
    await draw(2);
    expect(stages).toHaveLength(2);
    expect(picture(container)).toBeTruthy();
    expect(flat(container)).toBeNull();
  });

  it('the app closed on the home screen, the shop round it is drawn again and not left black', async () => {
    const { rerender } = render(at('desk'));
    await waitFor(() => expect(shops).toHaveLength(1));
    await draw();
    rerender(at('desk', true));
    await draw();
    const drawn = stages[0].render.mock.calls.length;
    rerender(at('desk'));
    await tick();
    expect(stages[0].parked).toBe(false);
    expect(stages[0].render).toHaveBeenCalledTimes(drawn + 1);
  });

  it.each(['dyno', 'live', 'build'])('is not drawn, nor its picture held, under the %s page, which draws in 3D itself', async (page) => {
    vi.stubGlobal('matchMedia', (/** @type {string} */ q) => ({ matches: /560px|coarse/.test(q), addEventListener() {}, removeEventListener() {} }));
    const desk = (/** @type {'page'|'bay'} */ mode) => <Desk mode={mode} app={mode === 'page' ? page : null} onOpen={() => {}} onDesktop={() => {}} onBay={() => {}} engineSpec={{}} />;
    const { container, rerender } = render(desk('bay'));
    await waitFor(() => expect(shops).toHaveLength(1));
    await draw();
    expect(stages[0].parked).toBe(false);
    rerender(desk('page'));
    await draw();
    expect(stages[0].parked).toBe(true);
    const drawn = stages[0].render.mock.calls.length;
    await draw();
    expect(stages[0].render).toHaveBeenCalledTimes(drawn);
    rerender(desk('bay'));
    await draw(2);
    expect(stages[0].parked).toBe(false);
    expect(stages[0].render.mock.calls.length).toBeGreaterThan(drawn);
    expect(picture(container)).toBeTruthy();
  });

  it('a turned phone keeps the 3D: the parked picture is drawn at its new shape once it is back', async () => {
    /** @type {(() => void)[]} */
    const turned = [];
    vi.stubGlobal('ResizeObserver', class { constructor(/** @type {() => void} */ fn) { turned.push(fn); } observe() {} disconnect() {} });
    const { container, rerender } = render(at('desk', true));
    await waitFor(() => expect(shops).toHaveLength(1));
    await draw(2);
    turned.forEach((fn) => fn());
    await draw(3);
    expect(stages[0].render).not.toHaveBeenCalled();
    rerender(at('bay'));
    await draw(2);
    turned.forEach((fn) => fn());
    const drawn = stages[0].render.mock.calls.length;
    await tick();
    expect(stages[0].render.mock.calls.length).toBeGreaterThan(drawn);
    expect(picture(container)).toBeTruthy();
  });
});

describe('a phone that takes the picture away as you switch apps', () => {
  /** @param {'hidden'|'back'} told when the page hears of it @param {number} apart seconds between switches */
  const switches = async (told, apart, n = 5) => {
    phone.is = true;
    let now = 1e6;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const page = async (/** @type {'hidden'|'visible'} */ state) => { vis.mockReturnValue(state); await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); }); };
    const { container } = render(<View />);
    await settle(); await tick(); await tick();
    let kept = 0;
    for (let i = 0; i < n; i += 1) {
      const canvas = container.querySelector('canvas');
      if (!canvas) break;
      const lose = () => act(async () => { canvas.dispatchEvent(new window.Event('webglcontextlost')); });
      now += apart * 1000;
      await page('hidden');
      if (told === 'hidden') await lose();
      await page('visible');
      now += 200;
      if (told === 'back') await lose();
      await settle(); await tick(); await tick();
      if (container.querySelector('canvas')) kept += 1;
    }
    clock.mockRestore(); vis.mockRestore();
    return kept;
  };
  it('keeps the 3D through any number of them, whenever the page hears of it', async () => {
    expect(await switches('hidden', 300)).toBe(5);
    cleanup();
    expect(await switches('back', 300)).toBe(5);
  });
  it('gives it up when the picture will not stay: a fourth loss in two minutes', async () => {
    expect(await switches('hidden', 10)).toBe(3);
  });
});

describe('a phone that had trouble', () => {
  const run = async (/** @type {number} */ s, at = { now: 1000 }) => { for (let i = 0; i < s * 20; i += 1) { at.now += 50; const f = frames; frames = []; await act(async () => { f.forEach((fn) => fn(at.now)); }); } };
  it('is well again after a minute with the picture up, not with it parked', async () => {
    phone.is = true;
    const at = (covered = false) => <ShopBackdrop mode={covered ? 'desk' : 'bay'} phone covered={covered} engineSpec={{}} rpm={0} onPick={() => {}} onLook={() => {}} />;
    const { rerender } = render(at());
    await waitFor(() => expect(shops).toHaveLength(1));
    await run(5);
    rerender(at(true));
    await run(70, { now: 7000 });
    expect(phone.well).toBe(0);
    rerender(at());
    await run(50, { now: 80000 });
    expect(phone.well).toBe(0);
    await run(10, { now: 131000 });
    expect(phone.well).toBe(1);
  });

  it('keeps the note that the shop is up when a second 3D view over it closes', async () => {
    phone.is = true;
    const both = (two = true) => <><View key="shop" />{two && <View key="breakdown" />}</>;
    const { rerender } = render(both(false));
    await settle();
    rerender(both());
    await settle();
    expect(stages).toHaveLength(2);
    rerender(both(false));
    expect(phone.up).toBe(true);
    rerender(<p />);
    expect(phone.up).toBe(false);
  });
});

describe('the player\'s own switch', () => {
  const desk = () => render(<Desk mode="bay" app={null} onOpen={() => {}} onDesktop={() => {}} onBay={() => {}} engineSpec={{}} />);

  it('off, it is the list and nothing is fetched; on again, it is drawn', async () => {
    phone.choice = 'off';
    const { container, findByRole, queryByRole } = desk();
    const show = await findByRole('button', { name: 'Show the 3D shop' });
    await settle();
    expect(stages).toHaveLength(0);
    await act(async () => show.click());
    await waitFor(() => expect(shops).toHaveLength(1));
    await tick();
    expect(container.querySelector('canvas')).toBeTruthy();
    expect(queryByRole('list', { name: 'The shop' })).toBeNull();
  });

  it('asked for and not there, it says why', async () => {
    vi.stubGlobal('WebGLRenderingContext', undefined);
    const { findByRole, queryByText } = desk();
    const show = await findByRole('button', { name: 'Show the 3D shop' });
    expect(queryByText(/3D graphics/)).toBeNull();
    await act(async () => show.click());
    await findByRole('button', { name: /^Show the 3D shop.*This browser is not giving the game 3D graphics/ });
  });
});

describe('never a black shop', () => {
  it('on a slow connection the places are a list after four seconds, and the 3D takes over when it comes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      /** @type {(v: null) => void} */
      let arrive = () => {};
      load.wait = new Promise((r) => { arrive = r; });
      const { queryByRole } = render(<ShopBackdrop mode="bay" engineSpec={{}} rpm={0} onPick={() => {}} onLook={() => {}} />);
      expect(queryByRole('list', { name: 'The shop' })).toBeNull();
      await act(async () => { vi.advanceTimersByTime(4100); });
      expect(queryByRole('list', { name: 'The shop' })).toBeTruthy();
      vi.useRealTimers();
      await act(async () => arrive(null));
      await waitFor(() => expect(shops).toHaveLength(1));
      await tick();
      expect(queryByRole('list', { name: 'The shop' })).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  const shop = () => render(<ShopBackdrop mode="bay" engineSpec={{}} rpm={0} onPick={() => {}} onLook={() => {}} />);

  it('shows the still and how far the download is until there is a picture', async () => {
    load.never = true;
    const { container, findByText } = shop();
    await settle();
    await findByText('Loading the shop 40%');
    expect(container.querySelector('[class*=backdropWaiting]')).toBeTruthy();
  });

  it('takes the still away once the picture is there', async () => {
    const { container } = shop();
    await waitFor(() => expect(shops).toHaveLength(1));
    expect(container.querySelector('[class*=backdropWaiting]')).toBeTruthy();
    await tick();
    expect(container.querySelector('[class*=backdropWaiting]')).toBeNull();
    expect(stages[0].path).toBe('full');
  });

  it('draws it a simpler way when the picture comes out black', async () => {
    seen.full = 0; seen.plain = 0;
    const { container } = shop();
    await waitFor(() => expect(shops).toHaveLength(1));
    await tick(); await tick();
    expect(container.querySelector('[class*=backdropWaiting]')).toBeTruthy();
    await tick();
    expect(stages[0].path).toBe('direct');
    expect(container.querySelector('[class*=backdropWaiting]')).toBeNull();
    expect(container.querySelector('canvas')).toBeTruthy();
  });

  it('shows the flat shop when every way is black', async () => {
    Object.assign(seen, { full: 0, plain: 0, direct: 0 });
    const { findByRole } = shop();
    await waitFor(() => expect(shops).toHaveLength(1));
    await tick(); await tick(); await tick();
    await findByRole('list', { name: 'The shop' });
  });

  it('shows the flat shop when a frame throws', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { findByRole } = shop();
    await waitFor(() => expect(shops).toHaveLength(1));
    shops[0].update.mockImplementation(() => { throw new Error('bad save'); });
    await tick();
    await findByRole('list', { name: 'The shop' });
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});

describe('a shop at rest', () => {
  it.each(/** @type {const} */ (['bay', 'dyno', 'stand', 'build']))('%s is not drawn again until something happens', async (mode) => {
    const at = (/** @type {number} */ rpm) => <ShopBackdrop mode={mode} engineSpec={{}} rpm={rpm} onPick={() => {}} onLook={() => {}} />;
    let now = 1000;
    const run = async (/** @type {number} */ s) => { for (let i = 0; i < s * 20; i += 1) { now += 50; const f = frames; frames = []; await act(async () => { f.forEach((fn) => fn(now)); }); } };
    const { rerender } = render(at(0));
    await waitFor(() => expect(shops).toHaveLength(1));
    await run(3);
    const drawn = stages[0].render.mock.calls.length;
    expect(drawn).toBeGreaterThan(1);
    await run(5);
    expect(stages[0].render).toHaveBeenCalledTimes(drawn);
    rerender(at(900));
    await run(1);
    expect(stages[0].render.mock.calls.length).toBeGreaterThan(drawn);
  });
});

describe('a picture the phone took away', () => {
  it('comes back with the engine\'s damage and the next step still marked', async () => {
    const damage = { piston: 0.5, bearing: 0, valve: 0, failed: /** @type {const} */ ('piston'), where: /** @type {const} */ ('stand'), key: 'k' };
    const { container } = render(<ShopBackdrop mode="bay" engineSpec={{}} rpm={0} damage={damage} nextSpot="dyno" onPick={() => {}} onLook={() => {}} />);
    await waitFor(() => expect(shops).toHaveLength(1));
    await tick();
    expect(shops[0].setDamage).toHaveBeenCalled();
    expect(shops[0].mark).toHaveBeenCalledWith('dyno');
    await act(async () => container.querySelector('canvas').dispatchEvent(new window.Event('webglcontextlost')));
    await waitFor(() => expect(shops).toHaveLength(2));
    await tick();
    expect(stages[0].dispose).toHaveBeenCalledTimes(1);
    expect(shops[1].mark).toHaveBeenCalledWith('dyno');
    expect(shops[1].setDamage).toHaveBeenCalled();
  });
});
