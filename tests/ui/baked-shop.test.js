// The shop as baked, both copies of it, read by the game's own loader: every surface keeps the
// light that was baked for it, and a page that cannot open the pictures gets the older shop.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dir = new URL('../../src/ui/desk/shop/', import.meta.url);
/** Whether the page may open the pictures packed in a model, which come as `blob:` addresses. */
let pictures = true;

beforeEach(() => {
  pictures = true;
  const canvas = { getContext: () => null, style: {} };
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('Image', class { set src(/** @type {string} */ _) { this.height = 1; setTimeout(() => /** @type {any} */ (this).onload?.(), 0); } });
  vi.stubGlobal('ImageBitmap', class {});
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 4, close() {} }));
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:shop/1');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  vi.stubGlobal('fetch', async (/** @type {any} */ asked) => {
    const url = String(asked?.url ?? asked);
    if (url.startsWith('blob:')) {
      if (!pictures) throw new TypeError('Refused to connect');
      return { ok: true, blob: async () => new Blob([new Uint8Array(4)]) };
    }
    const b = readFileSync(new URL(/** @type {RegExpExecArray} */ (/shop[a-z_]*\.(glb|hdr)/.exec(url))[0], dir));
    return { ok: true, headers: { get: () => null }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** @param {boolean} touch a phone, which gets the lighter copy */
const load = async (touch) => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: touch }), navigator: {}, localStorage: { getItem: () => null } });
  return (await import('../../src/ui/desk/bakedShop.js')).loadBakedShop();
};

describe.each([['a computer', false], ['a phone', true]])('the baked shop on %s', (_, touch) => {
  it('lights everything but the lamps themselves and the windows from its lightmaps', async () => {
    const shop = await load(touch);
    if (!shop) throw new Error('no shop');
    /** @type {Map<string, any>} */
    const mats = new Map();
    for (const g of [shop.shell, shop.over, shop.dress, ...Object.values(shop.stations)]) {
      g.traverse((/** @type {any} */ o) => { for (const m of o.isMesh && o.visible ? [o.material].flat() : []) if (m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) mats.set(m.uuid, m); });
    }
    const all = [...mats.values()];
    expect(all.length).toBeGreaterThan(30);
    expect(all.filter((m) => !m.lightMap).map((m) => m.name)).toEqual([]);
    // Two things share each of these; the second of them once took the light away from both.
    for (const name of ['pm_plastic_crate_01', 'pm_cardboard_box_01', 'pm_desk_lamp_arm_01']) expect(all.some((m) => m.name.startsWith(name))).toBe(true);
  });

  it('is left for the older shop, not shown unlit, where its pictures cannot be opened', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    pictures = false;
    expect(!!(await load(touch))).toBe(false);
    expect(said.mock.calls.flat().map(String).join()).toContain('lightmap missing');
  });
});
