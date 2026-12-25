/**
 * Car bodies modelled in Blender (scripts/blender/cars.py), unpacked into three.js geometry.
 *
 * Each body comes as parts (the shell, and the bonnet that opens on the engine bay), its cabin, the
 * lamp units and trim, and a wheel for each axle), each part as one triangle list per material:
 * positions quantised to 16 bits over the part's bounds, normals as 16-bit octahedra. The
 * normals are the uncut surface's own, so a panel gap never shows in the reflections.
 * Blender's axes (X right, Y forward, Z up) become the world's (x, y up, z forward) as
 * x = -X, y = Z, z = Y, a rotation, so the triangles keep their winding.
 * The lists are meshopt-packed (scripts/blender/pack_cars.mjs): wait for `carMeshReady` first.
 */

import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { THREE } from '../gfx.js';
import zcoupe from './meshes/zcoupe.js';
import gtcoupe from './meshes/gtcoupe.js';

/** @typedef {{n: number, t: number, p: string, q: string, a?: string, i: string, c: number}} PackedMaterial `n` vertices, `t` indices */
/** @typedef {{lo: number[], hi: number[], mats: Record<string, PackedMaterial>}} PackedPart */
/**
 * @typedef {object} CarMeshData
 * @property {string} id
 * @property {string} label
 * @property {number} len
 * @property {number} wid
 * @property {number} height
 * @property {number} wheelbase
 * @property {number} front front overhang, m
 * @property {number} rear rear overhang, m
 * @property {number[]} track front and rear, m
 * @property {number[]} wheelR front and rear tyre radius, m
 * @property {number[]} tyreW front and rear tyre width, m
 * @property {number} cowl where the bonnet meets the windscreen, z from the axles' midpoint
 * @property {number} hoodFront the bonnet's leading edge
 * @property {number} nose
 * @property {number} tail
 * @property {number[]} plateRear [x, height]
 * @property {Record<string, PackedPart>} parts
 */

/** @type {Record<string, CarMeshData>} */
export const CAR_MESHES = { zcoupe, gtcoupe };

/** @param {string} b64 @returns {Uint8Array} */
function bytes(b64) {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** The unpacker is a small WebAssembly module: resolved once it can be used. */
export const carMeshReady = MeshoptDecoder.ready;

/** @param {string} b64 @param {number} count @param {number} size bytes a vertex @returns {ArrayBuffer} */
function vertices(b64, count, size) {
  const out = new Uint8Array(count * size);
  MeshoptDecoder.decodeVertexBuffer(out, count, size, bytes(b64));
  return out.buffer;
}

/** Decoded once per body and shared by every car that wears it. */
const cache = new Map();

/**
 * The geometry of one body, per part and material.
 * @param {string} id a CAR_MESHES key
 * @returns {Record<string, Record<string, THREE.BufferGeometry>>|null}
 */
export function carGeometry(id) {
  if (cache.has(id)) return cache.get(id);
  const data = CAR_MESHES[id];
  if (!data) return null;
  /** @type {Record<string, Record<string, THREE.BufferGeometry>>} */
  const parts = {};
  for (const [name, part] of Object.entries(data.parts)) {
    parts[name] = {};
    const { lo, hi } = part;
    const span = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 65535);
    for (const [mat, m] of Object.entries(part.mats)) {
      const q = new Uint16Array(vertices(m.p, m.n, 8));
      const pos = new Float32Array(m.n * 3);
      for (let v = 0; v < m.n; v += 1) {
        const X = lo[0] + q[v * 4] * span[0];
        const Y = lo[1] + q[v * 4 + 1] * span[1];
        const Z = lo[2] + q[v * 4 + 2] * span[2];
        pos[v * 3] = -X;
        pos[v * 3 + 1] = Z;
        pos[v * 3 + 2] = Y;
      }
      const oct = new Int16Array(vertices(m.q, m.n, 4));
      const nor = new Float32Array(m.n * 3);
      for (let v = 0; v < m.n; v += 1) {
        let x = oct[v * 2] / 32767;
        let y = oct[v * 2 + 1] / 32767;
        const z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
        const k = Math.hypot(x, y, z) || 1;
        nor[v * 3] = -x / k;
        nor[v * 3 + 1] = z / k;
        nor[v * 3 + 2] = y / k;
      }
      const index = m.n > 65535 ? new Uint32Array(m.t) : new Uint16Array(m.t);
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), m.t, index.BYTES_PER_ELEMENT, bytes(m.i));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (m.a) {
        const wide = new Uint8Array(vertices(m.a, m.n, 4));
        g.setAttribute('shut', new THREE.BufferAttribute(Uint8Array.from({ length: m.n }, (_, v) => wide[v * 4]), 1, true));
      }
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.computeBoundingSphere();
      parts[name][mat] = g;
    }
  }
  cache.set(id, parts);
  return parts;
}

/**
 * The same geometry seen in a mirror across the car's middle: the wheels of its other side.
 * @param {THREE.BufferGeometry} g
 * @returns {THREE.BufferGeometry}
 */
export function mirroredX(g) {
  const m = g.clone();
  for (const k of ['position', 'normal']) {
    const a = m.attributes[k];
    for (let v = 0; v < a.count; v += 1) a.setX(v, -a.getX(v));
  }
  const i = /** @type {THREE.BufferAttribute} */ (m.index);
  for (let t = 0; t < i.count; t += 3) {
    const b = i.getX(t + 1);
    i.setX(t + 1, i.getX(t + 2));
    i.setX(t + 2, b);
  }
  return m;
}
