// @vitest-environment jsdom
// What a 3D view holds on the graphics card is given back when the view gives up, and what the
// shop was showing is shown again when a lost picture is redrawn.
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stages = [];
const shops = [];
const slow = { hopeless: false };

vi.mock('../../src/ui/desk/render3d.js', () => ({ hasHardwareGl: () => true, read3d: () => 'on', write3d: vi.fn() }));
vi.mock('../../src/ui/desk/stageGovernor.js', () => ({
  createGovernor: () => ({ rung: 0, look: {}, frame: () => false, get hopeless() { return slow.hopeless; } }),
}));
vi.mock('../../src/ui/world/stage.js', () => ({
  createStage: (canvas) => {
    const s = { canvas, renderer: { debug: {} }, setLook: vi.fn(), resize: vi.fn(), render: vi.fn(), dispose: vi.fn() };
    stages.push(s);
    return s;
  },
}));
vi.mock('../../src/ui/desk/bakedShop.js', () => ({ loadBakedShop: async () => null }));
vi.mock('../../src/ui/desk/shopScene.js', () => ({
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

/** @type {FrameRequestCallback[]} */
let frames = [];
/** Runs the frames asked for so far; says how many there were. */
const tick = async () => { const f = frames; frames = []; await act(async () => { f.forEach((fn) => fn(Date.now())); }); return f.length; };
const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });

beforeEach(() => {
  stages.length = 0; shops.length = 0; frames = []; slow.hopeless = false;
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
