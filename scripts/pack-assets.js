/**
 * Packs the baked shop's files as the build writes them (src/ui/desk/packedAsset.js unpacks
 * them): the copies in the repository stay the plain ones Blender's tools read and write.
 */

import { Buffer } from 'node:buffer';
import { deflateSync } from 'node:zlib';

import { hdrHead, splitPlanes } from '../src/ui/desk/packedAsset.js';

/**
 * A Radiance file's pixels with their run-length coding undone, its header kept.
 * @param {Uint8Array} b @returns {{head: Uint8Array, px: Uint8Array, w: number}}
 */
export function readHdr(b) {
  const { at, w, h } = hdrHead(b);
  const px = new Uint8Array(w * h * 4);
  let p = at;
  for (let y = 0; y < h; y += 1) {
    if (b[p] !== 2 || b[p + 1] !== 2 || (b[p + 2] << 8 | b[p + 3]) !== w) throw new Error('not run-length coded');
    p += 4;
    for (let c = 0; c < 4; c += 1) {
      for (let x = 0; x < w;) {
        const n = b[p++];
        if (n > 128) { for (let i = 0; i < n - 128; i += 1) px[(y * w + x++) * 4 + c] = b[p]; p += 1; }
        else for (let i = 0; i < n; i += 1) px[(y * w + x++) * 4 + c] = b[p++];
      }
    }
  }
  return { head: b.subarray(0, at), px, w };
}

/** @param {string} name @param {Uint8Array} b @returns {Uint8Array} */
export function pack(name, b) {
  let plain = b;
  if (name.endsWith('.hdr')) {
    const { head, px, w } = readHdr(b);
    // Pixels that start like a run-length code would be read as one (three's RGBELoader).
    if (px[0] === 2 && px[1] === 2) return b;
    plain = Buffer.concat([head, splitPlanes(px, w)]);
  }
  const out = deflateSync(plain, { level: 9, memLevel: 9 });
  return out.length < b.length ? out : b;
}

/** The build step. @returns {import('vite').Plugin} */
export function packAssets() {
  return {
    name: 'pack-assets',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const [name, f] of Object.entries(bundle)) {
        if (f.type === 'asset' && /\.(glb|hdr)$/.test(name)) f.source = pack(name, Buffer.from(f.source));
      }
    },
  };
}
