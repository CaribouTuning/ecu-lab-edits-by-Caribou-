// A 3D view that closes gives the graphics card back everything, whoever made it. three.js itself,
// on a graphics context that only counts what is asked of it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** What the context holds: made and not yet given back. */
const held = { textures: 0, buffers: 0, lost: 0 };

/** @returns {any} a WebGL 2 context that draws nothing */
function context() {
  const some = () => ({});
  const gl = {
    getContextAttributes: () => ({}),
    getExtension: (/** @type {string} */ name) => (name === 'WEBGL_lose_context' ? { loseContext: () => { held.lost += 1; } } : /MULTISAMPLED|EXT_multisampled/i.test(name) ? null : {}),
    getParameter: (/** @type {any} */ p) => (p === 'VERSION' ? 'WebGL 2.0' : p === 'SHADING_LANGUAGE_VERSION' ? 'WebGL GLSL ES 3.00' : /VIEWPORT|SCISSOR/.test(p) ? [0, 0, 8, 8] : 4096),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    isContextLost: () => held.lost > 0,
    getProgramParameter: (/** @type {any} */ _, /** @type {string} */ what) => (/ACTIVE/.test(what) ? 0 : true),
    getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '', getError: () => 0,
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    createTexture: () => { held.textures += 1; return {}; }, deleteTexture: () => { held.textures -= 1; },
    createBuffer: () => { held.buffers += 1; return {}; }, deleteBuffer: () => { held.buffers -= 1; },
    drawingBufferWidth: 8, drawingBufferHeight: 8,
  };
  return new Proxy(gl, { get: (o, k) => (k in o ? /** @type {any} */ (o)[k] : /^[A-Z0-9_]+$/.test(String(k)) ? k : /^create/.test(String(k)) ? some : () => {}) });
}
/** A canvas's drawing pen, which draws nothing. */
const pixels = (/** @type {number} */ w, /** @type {number} */ h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
const pen = new Proxy({ createImageData: pixels, getImageData: (/** @type {number[]} */ ...[, , w, h]) => pixels(w, h) }, {
  get: (o, k) => (k in o ? /** @type {any} */ (o)[k] : () => ({ addColorStop() {}, width: 8 })), set: () => true,
});
const canvas = () => { const gl = context(); return { width: 8, height: 8, style: {}, clientWidth: 64, clientHeight: 48, parentElement: null, addEventListener() {}, removeEventListener() {}, getContext: (/** @type {string} */ kind) => (kind === 'webgl2' ? gl : pen) }; };

beforeEach(() => {
  Object.assign(held, { textures: 0, buffers: 0, lost: 0 });
  vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
  vi.stubGlobal('self', { requestAnimationFrame() {}, cancelAnimationFrame() {} });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const phoneStage = async () => {
  const { createStage } = await import('../src/ui/world/stage.js');
  return createStage(/** @type {any} */ (canvas()), { sketch: true, real: true, light: true });
};

it('gives back what three.js keeps no hold of: the reflections made for the scene', async () => {
  const { roomReflections } = await import('../src/ui/desk/realize.js');
  const stage = await phoneStage();
  stage.scene.environment = roomReflections(stage.renderer);
  stage.render();
  stage.dispose();
  // three.js alone would leave these until the browser threw the canvas away.
  expect(held.textures).toBeGreaterThan(0);
  expect(held.lost).toBe(1);
});

it('says that its picture is given back, and sizes it again when it is wanted', async () => {
  const stage = await phoneStage();
  expect(stage.parked).toBe(false);
  stage.park(true);
  expect(stage.parked).toBe(true);
  // A resize or a step down in detail meanwhile does not bring it back.
  stage.resize(); stage.setMaxDpr(1);
  expect([stage.canvas.width, stage.canvas.height]).toEqual([1, 1]);
  stage.park(false);
  expect(stage.parked).toBe(false);
  expect(stage.canvas.width).toBeGreaterThan(1);
});

it('keeps no shape of the shop that is no longer in it, however often it is changed', async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }), devicePixelRatio: 2 });
  const { buildShopScene, shopReady } = await import('../src/ui/desk/shopScene.js');
  await shopReady;
  const stage = await phoneStage();
  const spec = (/** @type {number} */ boreMm) => /** @type {any} */ ({ layout: 'V6', boreMm, strokeMm: 86, valvetrain: 'dohc', turbo: true, blockMaterial: 'aluminum', headMaterial: 'aluminum', vvt: true, sparkPlugs: 1 });
  const shop = buildShopScene(stage, { engineSpec: spec(90), cars: { dyno: {}, lift: {} } });
  const seen = new Set(); const back = new Set();
  const look = () => {
    const live = new Set();
    stage.scene.traverse((/** @type {any} */ o) => { if (o.geometry) live.add(o.geometry); });
    for (const g of live) if (!seen.has(g)) { seen.add(g); g.addEventListener('dispose', () => back.add(g)); }
    return live;
  };
  shop.mark('dyno');
  look();
  for (let i = 1; i <= 4; i += 1) {
    shop.setEngine(spec(90 + i)); look();
    shop.setCars({ dyno: { color: i % 2 ? 'white' : 'candy' }, lift: i % 2 ? null : {}, rollers: i % 2 > 0 }); look();
    // A turned phone: the carts are built again for the new shape.
    stage.camera.aspect = i % 2 ? 0.5 : 2; shop.setPose('bay'); look();
  }
  const live = look();
  expect([...seen].filter((g) => !live.has(g) && !back.has(g))).toHaveLength(0);
  expect(seen.size).toBeGreaterThan(live.size);
}, 30000);
