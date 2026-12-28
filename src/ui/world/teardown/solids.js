/**
 * Solid shapes for the engine's parts, made in millimetres: turned, extruded and swept. All
 * closed and facing outwards, so a cut through one shows its inside as solid metal (skin.js),
 * and all with the same attributes, so the pieces of a part merge into one.
 */

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../gfx.js';

/** @typedef {import('three').BufferGeometry} Geo */
/** @typedef {[number, number]} P2 */

const V3 = THREE.Vector3;

/** How finely round things are drawn and whether small edges are broken: 1 on a big screen, less on a phone. */
let detail = 1;
/** Set before a model is built. @param {number} k */
export const setDetail = (k) => { detail = k; };
/** @param {number} n */
const fine = (n) => (n <= 8 ? n : Math.max(8, Math.round((n * detail) / 2) * 2));

/** @param {number[]} pos @param {number[]} nor @param {number[]} idx @returns {Geo} */
function raw(pos, nor, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Bring a shape to the common form: position, normal, index. @param {Geo} g */
function plain(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  g.clearGroups();
  return g;
}

/** Shade a piece within its part's finish: 1 is the finish's own colour. @param {Geo} g @param {number|[number, number, number]} k */
export function tint(g, k) {
  const [r, gr, b] = typeof k === 'number' ? [k, k, k] : k;
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** One part from its pieces. @param {(Geo|Geo[]|null|undefined|false)[]} list @returns {Geo} */
export function join(...list) {
  const all = /** @type {Geo[]} */ (list.flat(2).filter(Boolean));
  for (const g of all) { plain(g); if (!g.attributes.color) tint(g, 1); }
  const out = all.length === 1 ? all[0] : /** @type {Geo} */ (mergeGeometries(all));
  if (all.length > 1) for (const g of all) g.dispose();
  return out;
}

/** Cylinder-axis swaps: a shape turned about y laid along x or z. @param {Geo} g @param {'x'|'y'|'z'} axis */
const lay = (g, axis) => (axis === 'x' ? g.rotateZ(-Math.PI / 2) : axis === 'z' ? g.rotateX(Math.PI / 2) : g);

/**
 * Turned on a lathe. `pts` is the profile [radius, height] listed from the bottom up the outside
 * (and back down a bore, if it has one); a corner sharper than 35 degrees stays an edge.
 * @param {P2[]} pts @param {number} [segments] @param {'x'|'y'|'z'} [axis] the axis it lies along, its top towards +
 */
export function turn(pts, segments = 24, axis = 'y') {
  const seg = fine(segments);
  const pos = []; const nor = []; const idx = [];
  const segN = pts.slice(1).map((p, i) => { const dr = p[0] - pts[i][0]; const dy = p[1] - pts[i][1]; const l = Math.hypot(dr, dy) || 1; return /** @type {P2} */ ([dy / l, -dr / l]); });
  for (let i = 0; i < segN.length; i += 1) {
    if (Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) < 1e-6) continue;
    const blend = (/** @type {number} */ j) => {
      const a = segN[i]; const b = segN[j];
      if (!b || a[0] * b[0] + a[1] * b[1] < 0.82) return a;
      const n = [a[0] + b[0], a[1] + b[1]]; const l = Math.hypot(n[0], n[1]); return [n[0] / l, n[1] / l];
    };
    const n0 = blend(i - 1); const n1 = blend(i + 1);
    const at = pos.length / 3;
    for (let k = 0; k <= seg; k += 1) {
      const t = (k / seg) * Math.PI * 2; const c = Math.cos(t); const s = Math.sin(t);
      pos.push(pts[i][0] * c, pts[i][1], -pts[i][0] * s, pts[i + 1][0] * c, pts[i + 1][1], -pts[i + 1][0] * s);
      nor.push(n0[0] * c, n0[1], -n0[0] * s, n1[0] * c, n1[1], -n1[0] * s);
    }
    for (let k = 0; k < seg; k += 1) {
      const a = at + k * 2;
      if (pts[i][0] > 1e-6) idx.push(a, a + 2, a + 1);
      if (pts[i + 1][0] > 1e-6) idx.push(a + 1, a + 2, a + 3);
    }
  }
  return lay(raw(pos, nor, idx), axis);
}

/**
 * A round bar or ring with its edges broken, centred on the origin.
 * @param {number} r @param {number} len @param {{bore?: number, seg?: number, axis?: 'x'|'y'|'z', edge?: number}} [o]
 */
export function rod(r, len, { bore = 0, seg = 20, axis = 'y', edge = Math.min(1, r * 0.12, len * 0.2) } = {}) {
  const h = len / 2;
  /** @type {P2[]} */
  const p = [[bore, -h], [r - edge, -h], [r, -h + edge], [r, h - edge], [r - edge, h], [bore, h]];
  if (bore > 0) p.push([bore, -h]);
  return turn(p, seg, axis);
}

/** A closed outline from points, its corners rounded. @param {P2[]} list @param {number} [round] its radius */
export function outline(list, round = 0) {
  const r = detail < 1 && round <= 3 ? 0 : round;
  const s = new THREE.Shape();
  // Arcs that meet a corner repeat its point: one is enough, and two would leave no edge between them.
  const pts = list.filter((p, i) => { const q = list[(i + 1) % list.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
  const n = pts.length;
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n]; const b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]); const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(r, la * 0.45, lb * 0.45);
    const p0 = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k];
    const p1 = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    if (i === 0) s.moveTo(p0[0], p0[1]); else s.lineTo(p0[0], p0[1]);
    if (k > 0) for (const t of k > 4 ? [0.25, 0.5, 0.75, 1] : [0.5, 1]) { const q = 1 - t; s.lineTo(q * q * p0[0] + 2 * q * t * p[0] + t * t * p1[0], q * q * p0[1] + 2 * q * t * p[1] + t * t * p1[1]); }
  });
  s.closePath();
  return s;
}

/** A rectangle's outline about a point. @param {number} w @param {number} h @param {number} [r] @param {number} [x] @param {number} [y] */
export const rect = (w, h, r = 0, x = 0, y = 0) => outline([[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], r);

/** Cut a round hole. @param {import('three').Shape} s @param {number} x @param {number} y @param {number} r */
export function hole(s, x, y, r) {
  // As many sides as its size needs: a bore is round, a water passage only has to look it.
  const n = Math.round(Math.min(40 * detail, Math.max(8, r * 0.9)));
  const h = new THREE.Path(Array.from({ length: n }, (_, i) => new THREE.Vector2(x + Math.cos((i / n) * Math.PI * 2) * r, y - Math.sin((i / n) * Math.PI * 2) * r)));
  s.holes.push(h);
  return s;
}
/** Cut a hole of any outline. @param {import('three').Shape} s @param {P2[]} pts @param {number} [r] */
export function cut(s, pts, r = 0) { s.holes.push(new THREE.Path(outline(pts, r).getPoints(4))); return s; }

/**
 * An outline given thickness, its edges broken.
 * - along 'x': drawn in (z, y), - along 'y': drawn in (x, z), - along 'z': drawn in (x, y);
 * it fills from `from` to `to` on that axis.
 * @param {import('three').Shape} shape @param {'x'|'y'|'z'} along @param {number} from @param {number} to
 * @param {{edge?: number, curve?: number}} [o]
 */
export function slab(shape, along, from, to, { edge = 0.8, curve = 8 } = {}) {
  const depth = to - from;
  const e = detail < 1 && edge <= 0.8 ? 0 : Math.min(edge, depth * 0.3);
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * e, bevelEnabled: e > 0, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 1, curveSegments: curve, steps: 1 });
  g.translate(0, 0, e); // fills 0..depth
  const m = new THREE.Matrix4();
  if (along === 'x') m.set(0, 0, -1, to, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
  else if (along === 'y') m.set(1, 0, 0, 0, 0, 0, -1, to, 0, 1, 0, 0, 0, 0, 0, 1);
  else m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, from, 0, 0, 0, 1);
  g.applyMatrix4(m);
  return plain(g);
}

/** A block with broken edges, by its centre and size. @param {number} w @param {number} h @param {number} d @param {number} [r] corner radius seen from above */
export const block = (w, h, d, r = 2) => slab(rect(w, d, r), 'y', -h / 2, h / 2, { edge: Math.min(1.4, r), curve: 3 });

/**
 * A round section swept along a path: runners, pipes, volutes.
 * @param {import('three').Vector3[]} path @param {number|((t: number) => number)} radius @param {{seg?: number, wall?: number, round?: number, closed?: boolean, flat?: number}} [o]
 *   `round`: how many points the path is resampled to; `wall`: hollow, this thick; `flat`: squash the section across its second axis
 */
export function sweep(path, radius, { seg: around = 12, wall = 0, round: along = 16, closed = false, flat = 1 } = {}) {
  const seg = fine(around); const round = along > 40 ? along : fine(along);
  const curve = new THREE.CatmullRomCurve3(path, closed, 'centripetal');
  const n = path.length === 2 ? 1 : round;
  const at = Array.from({ length: n + 1 }, (_, i) => curve.getPointAt(i / n));
  const fr = curve.computeFrenetFrames(n, closed);
  const rad = typeof radius === 'number' ? () => radius : radius;
  const pos = []; const nor = []; const idx = [];
  const tubeAt = (/** @type {number} */ inset, /** @type {1|-1} */ out) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i += 1) {
      const r = rad(i / n) - inset;
      for (let k = 0; k <= seg; k += 1) {
        const a = (k / seg) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a) * flat;
        const d = new V3().addScaledVector(fr.normals[i], c).addScaledVector(fr.binormals[i], s);
        pos.push(at[i].x + d.x * r, at[i].y + d.y * r, at[i].z + d.z * r);
        d.normalize();
        nor.push(d.x * out, d.y * out, d.z * out);
      }
    }
    for (let i = 0; i < n; i += 1) for (let k = 0; k < seg; k += 1) {
      const a = base + i * (seg + 1) + k; const b = a + seg + 1;
      if (out > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  };
  tubeAt(0, 1);
  if (wall) tubeAt(wall, -1);
  if (!closed) for (const end of [0, n]) {
    const t = fr.tangents[end].clone().multiplyScalar(end ? 1 : -1);
    const r = rad(end / n); const base = pos.length / 3; const inner = wall ? Math.max(0, r - wall) : 0;
    for (let k = 0; k <= seg; k += 1) {
      const a = (k / seg) * Math.PI * 2;
      for (const q of [r, inner]) {
        const p = at[end].clone().addScaledVector(fr.normals[end], Math.cos(a) * q).addScaledVector(fr.binormals[end], Math.sin(a) * q * flat);
        pos.push(p.x, p.y, p.z); nor.push(t.x, t.y, t.z);
      }
    }
    for (let k = 0; k < seg; k += 1) {
      const a = base + k * 2;
      if (end) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return raw(pos, nor, idx);
}

/** A coil spring standing on y = 0, its ends ground flat. @param {number} r coil radius @param {number} h @param {number} wire its radius @param {number} turns */
export function coil(r, h, wire, turns) {
  const n = Math.round(turns * (detail < 1 ? 9 : 11));
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n; const a = t * turns * Math.PI * 2;
    // The first and last turn lie closed on their neighbour.
    const e = 1 / turns; const lead = t < e ? 0.25 * t : t > 1 - e ? 1 - 0.25 * (1 - t) : 0.25 * e + ((t - e) / (1 - 2 * e)) * (1 - 0.5 * e);
    return new V3(Math.cos(a) * r, wire + lead * (h - 2 * wire), Math.sin(a) * r);
  });
  return sweep(pts, wire, { seg: detail < 1 ? 4 : 5, round: n });
}

/** A hexagon-headed bolt, its head's underside at the origin and its shank down -y. @param {number} d thread, mm @param {number} len */
export function bolt(d, len) {
  return join(
    turn([[0, 0], [d * 0.98, 0], [d * 0.98, d * 0.12], [d * 0.84, d * 0.12], [d * 0.84, d * 0.72], [d * 0.7, d * 0.85], [0, d * 0.85]], 6),
    tint(turn([[0, -len], [d * 0.4, -len], [d * 0.5, -len + d * 0.1], [d * 0.5, 0.2]], 8), 0.86),
  );
}

/** Move a shape and hand it back. @param {Geo} g @param {number} x @param {number} y @param {number} z */
export const at = (g, x, y, z) => g.translate(x, y, z);

/** Two circles' belt line, and so on round a loop: the path a chain or belt takes. `wrap` -1 runs it on the back of a wheel.
 * @param {{x: number, y: number, r: number, wrap?: 1|-1}[]} wheels in the order the loop meets them, turning anticlockwise
 * @param {number} [step] mm between points
 * @returns {{pts: P2[], runs: {from: number[], to: number[]}[]}} the loop's points, and its straight runs, the first leaving the first wheel */
export function loopRound(wheels, step = 4) {
  const n = wheels.length;
  const lines = wheels.map((a, i) => {
    const b = wheels[(i + 1) % n];
    const ra = a.r * (a.wrap ?? 1); const rb = b.r * (b.wrap ?? 1);
    const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy);
    // The unit normal the straight run leaves both wheels on: outside for an anticlockwise loop.
    const k = (ra - rb) / d; const q = Math.sqrt(Math.max(0, 1 - k * k));
    const ux = dx / d; const uy = dy / d;
    const nx = ux * k + uy * q; const ny = uy * k - ux * q;
    return { from: [a.x + nx * ra, a.y + ny * ra], to: [b.x + nx * rb, b.y + ny * rb] };
  });
  /** @type {P2[]} */
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const { from, to } = lines[i];
    const w = wheels[(i + 1) % n]; const next = lines[(i + 1) % n].from;
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (let s = 0; s < len; s += step) out.push([from[0] + ((to[0] - from[0]) * s) / len, from[1] + ((to[1] - from[1]) * s) / len]);
    const a0 = Math.atan2(to[1] - w.y, to[0] - w.x);
    let da = Math.atan2(next[1] - w.y, next[0] - w.x) - a0;
    if ((w.wrap ?? 1) > 0) { while (da < 0) da += Math.PI * 2; } else { while (da > 0) da -= Math.PI * 2; }
    for (let s = 0; s < Math.abs(da) * w.r; s += step) { const a = a0 + (Math.sign(da) * s) / w.r; out.push([w.x + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r]); }
  }
  return { pts: out, runs: lines };
}
