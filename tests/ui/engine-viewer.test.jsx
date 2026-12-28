// @vitest-environment jsdom
// The build bench's engine is made again at every change to it. The one before is given back to
// the graphics card, what the engines share is not, and a slider's drag does not make one a frame.
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { THREE } from '../../src/ui/world/gfx.js';

const stages = [];
vi.mock('../../src/ui/desk/render3d.js', () => ({ hasHardwareGl: () => true, read3d: () => 'on', rule3dOut: vi.fn(), careful3d: () => false, isTouch: () => true, mark3d: vi.fn(), healthy3d: vi.fn() }));
vi.mock('../../src/ui/world/stage.js', () => ({
  createStage: () => {
    const s = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: { debug: {} }, setTime() {}, followLight() {}, resize() {}, render: vi.fn(), dispose: vi.fn() };
    stages.push(s);
    return s;
  },
}));
const { EngineViewer } = await import('../../src/ui/desk/EngineViewer.jsx');

/** @type {FrameRequestCallback[]} */
let frames = [];
let now = 1000;
const frame = async (ms = 17) => { now += ms; const f = frames; frames = []; await act(async () => { f.forEach((fn) => fn(now)); }); };
beforeEach(() => {
  stages.length = 0; frames = []; now = 1000;
  vi.stubGlobal('WebGLRenderingContext', class {});
  vi.stubGlobal('requestAnimationFrame', (/** @type {FrameRequestCallback} */ fn) => { frames.push(fn); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const at = (/** @type {number} */ boreMm) => <EngineViewer spec={/** @type {any} */ ({ layout: 'V6', boreMm, strokeMm: 86, valvetrain: 'dohc', turbo: true, blockMaterial: 'aluminum', headMaterial: 'aluminum', vvt: true, sparkPlugs: 1 })} />;

/** Every shape and finish seen in the scene, and those given back since. */
function watch() {
  const shapes = new Set(); const finishes = new Set(); const back = new Set();
  const look = () => {
    const live = { shapes: new Set(), finishes: new Set() };
    stages[0].scene.traverse((/** @type {any} */ o) => {
      if (o.geometry) live.shapes.add(o.geometry);
      for (const m of [o.material].flat()) if (m) live.finishes.add(m);
    });
    for (const [seen, here] of [[shapes, live.shapes], [finishes, live.finishes]]) for (const x of here) if (!seen.has(x)) { seen.add(x); x.addEventListener('dispose', () => back.add(x)); }
    return live;
  };
  return { shapes, finishes, back, look };
}

it('gives back every shape of the engine before, over twenty changes, and none of the finishes', async () => {
  const { rerender } = render(at(90));
  await waitFor(() => expect(stages).toHaveLength(1));
  await waitFor(() => expect(frames).toHaveLength(1));
  await frame();
  const seen = watch();
  const each = seen.look().shapes.size;
  expect(each).toBeGreaterThan(150);
  let live = seen.look();
  for (let i = 1; i <= 20; i += 1) {
    rerender(at(90 + i / 2));
    await frame(200); await frame(200);
    live = seen.look();
  }
  expect(seen.shapes.size).toBeGreaterThan(each * 15);
  // What is not in the picture now has been given back, and nothing that is in it.
  expect([...seen.shapes].filter((g) => !live.shapes.has(g) && !seen.back.has(g))).toHaveLength(0);
  expect([...live.shapes].filter((g) => seen.back.has(g))).toHaveLength(0);
  // The finishes are shared by every engine, on every stage.
  expect([...seen.finishes].filter((m) => seen.back.has(m))).toHaveLength(0);
}, 20000);

it('makes a dragged engine ten times a second at most, and always the last one', async () => {
  const { rerender } = render(at(90));
  await waitFor(() => expect(stages).toHaveLength(1));
  await waitFor(() => expect(frames).toHaveLength(1));
  await frame();
  const turntable = stages[0].scene.children.find((/** @type {any} */ o) => o.isGroup);
  const made = new Set([turntable.children[0]]);
  for (let i = 1; i <= 60; i += 1) { rerender(at(90 + i / 10)); await frame(); made.add(turntable.children[0]); }
  expect(made.size).toBeGreaterThan(5);
  expect(made.size).toBeLessThan(12);
  for (let i = 0; i < 10; i += 1) await frame();
  const last = turntable.children[0];
  const { makeEngine } = await import('../../src/ui/world/models/engine.js');
  const want = new THREE.Box3().setFromObject(makeEngine(/** @type {any} */ (at(96).props.spec)).group).getSize(new THREE.Vector3());
  turntable.rotation.y = 0;
  expect(new THREE.Box3().setFromObject(last).getSize(new THREE.Vector3()).distanceTo(want)).toBeLessThan(1e-6);
  expect(turntable.children).toHaveLength(1);
}, 20000);
