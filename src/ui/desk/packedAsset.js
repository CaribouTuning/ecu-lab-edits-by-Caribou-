/**
 * The baked shop's files, packed for the download and unpacked here, byte for byte the same.
 *
 * Web hosts squeeze scripts on the way out but send a model or a panorama as it is. The build
 * packs those itself (scripts/pack-assets.js): a model by a sixth to a quarter, a panorama by
 * half. A file that was never packed (the dev server's) is told by its first bytes and passed on.
 */

/** @param {Uint8Array} b @param {string} s */
const startsWith = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));

/** @param {Uint8Array} b @returns {boolean} a glTF model or a Radiance panorama as it was made */
export const isPlain = (b) => startsWith(b, 'glTF') || startsWith(b, '#?');

/** Where a Radiance file's pixels start, and its size. @param {Uint8Array} b */
export function hdrHead(b) {
  let at = 0;
  const line = () => { let s = ''; while (at < b.length && b[at] !== 10) s += String.fromCharCode(b[at++]); at += 1; return s; };
  let m = null;
  while (!m && at < b.length) m = /^-Y (\d+) \+X (\d+)$/.exec(line());
  if (!m) throw new Error('not a Radiance file');
  return { at, h: Number(m[1]), w: Number(m[2]) };
}

/**
 * A panorama's pixels (red, green, blue, shared exponent) as what deflate squeezes best: one
 * plane each, red and blue as their difference from green, every value from the one to its left.
 * @param {Uint8Array} px @param {number} w @returns {Uint8Array}
 */
export function splitPlanes(px, w) {
  const n = px.length / 4;
  const out = new Uint8Array(px.length);
  for (let c = 0; c < 4; c += 1) {
    for (let i = 0; i < n; i += 1) {
      const v = (/** @type {number} */ k) => (c === 0 || c === 2 ? px[k * 4 + c] - px[k * 4 + 1] : px[k * 4 + c]);
      out[c * n + i] = v(i) - (i % w ? v(i - 1) : 0);
    }
  }
  return out;
}

/** `splitPlanes` undone. @param {Uint8Array} planes @param {number} w @returns {Uint8Array} */
export function joinPlanes(planes, w) {
  const n = planes.length / 4;
  const out = new Uint8Array(planes.length);
  // Green first: red and blue are told from it.
  for (const c of [1, 0, 2, 3]) {
    let left = 0;
    for (let i = 0; i < n; i += 1) {
      left = ((i % w ? left : 0) + planes[c * n + i]) & 255;
      out[i * 4 + c] = c === 0 || c === 2 ? left + out[i * 4 + 1] : left;
    }
  }
  return out;
}

/** @param {Uint8Array<ArrayBuffer>} b @returns {Promise<Uint8Array>} */
async function inflate(b) {
  if (globalThis.DecompressionStream) {
    const s = new Blob([b]).stream().pipeThrough(new globalThis.DecompressionStream('deflate'));
    return new Uint8Array(await new globalThis.Response(s).arrayBuffer());
  }
  // iOS before 16.4: on the page's own thread, by the copy three.js carries.
  // @ts-ignore -- three.js ships no types for it
  const { unzlibSync } = await import('three/addons/libs/fflate.module.js');
  return unzlibSync(b);
}

/**
 * @param {Uint8Array<ArrayBuffer>} b a file as it was served
 * @returns {Promise<Uint8Array>} the file as it was made (a panorama's pixels no longer run-length coded)
 */
export async function unpack(b) {
  if (isPlain(b)) return b;
  const raw = await inflate(b);
  if (!startsWith(raw, '#?')) return raw;
  const { at, w } = hdrHead(raw);
  raw.set(joinPlanes(raw.subarray(at), w), at);
  return raw;
}

/**
 * @param {string} url @param {(share: number) => void} [onProgress] how much of it is in, 0 to 1
 * @returns {Promise<ArrayBuffer>}
 */
export async function fetchAsset(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const total = Number(r.headers.get('Content-Length')) || 0;
  let whole;
  if (onProgress && total && r.body) {
    const parts = [];
    let got = 0;
    const reader = r.body.getReader();
    for (let p = await reader.read(); !p.done; p = await reader.read()) {
      parts.push(p.value);
      got += p.value.length;
      onProgress(Math.min(1, got / total));
    }
    whole = await new Blob(parts).arrayBuffer();
  } else whole = await r.arrayBuffer();
  const out = await unpack(new Uint8Array(whole));
  return /** @type {ArrayBuffer} */ (out.byteLength === out.buffer.byteLength ? out.buffer : out.slice().buffer);
}
