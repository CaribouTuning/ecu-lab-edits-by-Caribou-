/**
 * The build packs the baked shop's files for the download (scripts/pack-assets.js). What the
 * game unpacks has to be what Blender wrote, to the byte, and small.
 */

import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';

import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { describe, expect, it, vi } from 'vitest';

import { pack } from '../scripts/pack-assets.js';
import { unpack } from '../src/ui/desk/packedAsset.js';

const file = (/** @type {string} */ name) => new Uint8Array(readFileSync(new URL(`../src/ui/desk/shop/${name}`, import.meta.url)));
const same = (/** @type {ArrayBufferView} */ a, /** @type {ArrayBufferView} */ b) => Buffer.compare(
  Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

/** What the download may weigh, bytes: about a twentieth over what it does now. */
const BUDGET = { 'shop.glb': 6.35e6, 'shop_lite.glb': 2.9e6, 'shop_env.hdr': 0.83e6, 'shop_env_lite.hdr': 0.23e6 };

describe('the packed shop', () => {
  it.each(['shop.glb', 'shop_lite.glb'])('%s comes back as it was, within its budget', async (name) => {
    const was = file(name);
    const packed = pack(name, was);
    expect(packed.length).toBeLessThan(BUDGET[/** @type {keyof typeof BUDGET} */ (name)]);
    expect(same(await unpack(new Uint8Array(packed)), was)).toBe(true);
  });

  it.each(['shop_env.hdr', 'shop_env_lite.hdr'])('%s gives the same light, within its budget', async (name) => {
    const was = file(name);
    const packed = pack(name, was);
    expect(packed.length).toBeLessThan(BUDGET[/** @type {keyof typeof BUDGET} */ (name)]);
    const loader = new RGBELoader();
    const a = loader.parse(/** @type {any} */ (was.buffer.slice(was.byteOffset, was.byteOffset + was.byteLength)));
    const b = loader.parse(/** @type {any} */ ((await unpack(new Uint8Array(packed))).slice().buffer));
    expect([b.width, b.height, b.type]).toEqual([a.width, a.height, a.type]);
    expect(same(/** @type {any} */ (b.data), /** @type {any} */ (a.data))).toBe(true);
  });

  it('passes on a file that was never packed, and unpacks without DecompressionStream (iOS before 16.4)', async () => {
    const was = file('shop_env_lite.hdr');
    expect(await unpack(was)).toBe(was);
    const packed = new Uint8Array(pack('shop_env_lite.hdr', was));
    const native = await unpack(packed);
    vi.stubGlobal('DecompressionStream', undefined);
    try { expect(same(await unpack(packed), native)).toBe(true); } finally { vi.unstubAllGlobals(); }
  });
});
