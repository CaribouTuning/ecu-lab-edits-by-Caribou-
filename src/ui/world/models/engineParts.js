/**
 * The parts an engine is dressed with, each shaped the way it is made: bent tube, turned
 * pulleys, a volute, a pleated filter. engine.js puts them where they go.
 */

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { world as W } from '../../tokens.js';
import { THREE, toon } from '../gfx.js';

const E = W.engine;
/** @typedef {[number, number, number]} P3 */

/** @param {THREE.BufferGeometry} g @param {string} color */
export function part(g, color) {
  const m = new THREE.Mesh(g, toon(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * A tube bent through its points: a header primary, a runner, a hose, a plug lead.
 * @param {P3[]} points @param {number} r @param {string} color @param {number} [seg] steps along it
 */
export function pipe(points, r, color, seg = 18) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  return part(new THREE.TubeGeometry(curve, seg, r, r > 0.012 ? 24 : 8), color);
}

/**
 * A turned part lying along z: its profile as [radius, z] pairs. Each face keeps its own
 * points, so the edges stay sharp.
 * @param {[number, number][]} profile @param {string} color @param {number} [seg]
 */
export function turned(profile, color, seg = 36) {
  // Run toward +z, whichever way it was written down, or the part is drawn inside out.
  if (profile[profile.length - 1][1] < profile[0][1]) profile = [...profile].reverse();
  const rings = [];
  for (let i = 1; i < profile.length; i += 1) {
    const [a, b] = [profile[i - 1], profile[i]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) continue;
    rings.push(new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], seg));
  }
  const g = /** @type {THREE.BufferGeometry} */ (mergeGeometries(rings));
  for (const r of rings) r.dispose();
  return part(g.rotateX(Math.PI / 2), color);
}

/** @param {THREE.Object3D} o @param {number} x @param {number} y @param {number} z */
export function at(o, x, y, z) { o.position.set(x, y, z); return o; }

/**
 * A ribbed belt pulley: grooves round the rim, a dished face, a hub and its bolt, and
 * lightening holes, which are what show that it turns.
 * @param {number} r @param {number} w
 */
export function pulley(r, w) {
  /** @type {[number, number][]} */
  const p = [[0, -w / 2], [r, -w / 2]];
  const n = 5;
  for (let k = 0; k < n; k += 1) {
    const z = -w / 2 + w * 0.12 + (k * w * 0.76) / n;
    p.push([r, z], [r * 0.955, z + (w * 0.38) / n], [r, z + (w * 0.76) / n]);
  }
  p.push([r, w / 2], [r * 0.86, w / 2], [r * 0.8, w * 0.12], [r * 0.36, w * 0.12], [r * 0.32, w * 0.55], [0, w * 0.55]);
  const m = turned(p, E.pulleyBright);
  const holes = r > 0.04 ? 5 : 3;
  for (let k = 0; k < holes; k += 1) {
    const a = (k / holes) * Math.PI * 2;
    m.add(at(part(new THREE.CircleGeometry(r * 0.13, 14), W.black), Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, w * 0.12 + 0.0006));
  }
  m.add(at(part(new THREE.CylinderGeometry(r * 0.17, r * 0.17, w * 0.25, 6).rotateX(Math.PI / 2), E.bolt), 0, 0, w * 0.62));
  return m;
}

/** An alternator: two cast end frames, slotted for the fan, the copper stator between them. */
export function alternator() {
  const g = new THREE.Group();
  g.add(turned([[0.02, 0.058], [0.05, 0.055], [0.066, 0.04], [0.07, 0.034], [0.07, 0.014], [0.062, 0.014]], E.polished));
  g.add(turned([[0.062, 0.014], [0.0635, 0.014], [0.0635, -0.014], [0.062, -0.014]], E.copper));
  g.add(turned([[0.062, -0.014], [0.07, -0.014], [0.07, -0.034], [0.064, -0.046], [0, -0.05]], E.polished));
  for (let k = 0; k < 14; k += 1) {
    const a = (k / 14) * Math.PI * 2;
    const slot = part(new THREE.BoxGeometry(0.0055, 0.02, 0.004), W.black);
    slot.position.set(Math.cos(a) * 0.057, Math.sin(a) * 0.057, 0.0485);
    slot.rotation.z = a + Math.PI / 2;
    g.add(slot);
  }
  return g;
}

/**
 * A turbocharger with its shaft along x, the compressor outward: a scroll that grows round
 * the wheel to its outlet, on each side of an oil-fed bearing housing.
 * @param {number} s which way is outward
 * @returns {{group: THREE.Group, hot: THREE.Mesh[]}}
 */
export function turbo(s) {
  const group = new THREE.Group();
  const scroll = (/** @type {string} */ color, /** @type {number} */ x, /** @type {number} */ R, /** @type {number} */ size) => {
    // A volute: a tube round the wheel whose own radius grows with the angle it has turned.
    const N = 44; const M = 14;
    const pos = []; const idx = [];
    for (let i = 0; i <= N; i += 1) {
      const t = i / N;
      const a = t * Math.PI * 2 - Math.PI / 2;
      const r = size * (0.45 + 0.6 * t);
      const c = R + r * 0.75;
      for (let j = 0; j <= M; j += 1) {
        const b = (j / M) * Math.PI * 2;
        const d = c + Math.cos(b) * r;
        pos.push(Math.sin(b) * r, Math.sin(a) * d, Math.cos(a) * d);
      }
    }
    for (let i = 0; i < N; i += 1) for (let j = 0; j < M; j += 1) {
      const p = i * (M + 1) + j;
      idx.push(p, p + M + 1, p + 1, p + 1, p + M + 1, p + M + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return at(part(g, color), x, 0, 0);
  };
  const along = (/** @type {THREE.Mesh} */ m, /** @type {number} */ x) => { m.rotation.y = s * Math.PI / 2; return at(m, x, 0, 0); };
  const hotScroll = /** @type {THREE.Mesh} */ (scroll(E.pipe, 0, 0.034, 0.034));
  group.add(hotScroll);
  group.add(along(turned([[0.045, -0.03], [0.045, 0.012], [0.03, 0.016], [0.03, 0.05], [0.05, 0.054]], E.blockIron), s * 0.02));
  group.add(scroll(E.polished, s * 0.095, 0.036, 0.03));
  // The compressor's inlet, with the wheel down inside it.
  group.add(along(turned([[0.05, 0], [0.05, 0.02], [0.042, 0.024], [0.042, 0.062], [0.046, 0.066], [0.036, 0.066], [0.032, 0.02]], E.polished), s * 0.095));
  group.add(along(turned([[0.032, 0.021], [0.01, 0.03], [0, 0.046]], E.pulley, 12), s * 0.095));
  // The wastegate's canister and its rod.
  group.add(at(along(turned([[0, -0.012], [0.024, -0.012], [0.026, 0], [0.024, 0.014], [0, 0.018]], E.brass), s * 0.07), s * 0.07, -0.075, 0.075));
  group.add(pipe([[s * 0.06, -0.075, 0.075], [s * 0.01, -0.07, 0.06]], 0.003, E.bolt, 4));
  return { group, hot: [hotScroll] };
}

/** A cotton cone filter: its pleats, the rubber neck, the polished cap. Along z, neck first. */
export function coneFilter(h = 0.15, neck = 0.052, r0 = 0.078, r1 = 0.055) {
  const g = new THREE.Group();
  const n = 46;
  const shape = (/** @type {number} */ r) => Array.from({ length: n * 2 }, (_, k) => {
    const a = (k / (n * 2)) * Math.PI * 2;
    const q = r * (k % 2 ? 0.93 : 1);
    return [Math.cos(a) * q, Math.sin(a) * q];
  });
  const lo = shape(r0); const hi = shape(r1);
  const pos = [];
  for (let k = 0; k < lo.length; k += 1) {
    const j = (k + 1) % lo.length;
    pos.push(...lo[k], 0.02, ...lo[j], 0.02, ...hi[j], h, ...lo[k], 0.02, ...hi[j], h, ...hi[k], h);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.computeVertexNormals();
  g.add(part(geo, E.filterMedia));
  g.add(turned([[neck, -0.02], [neck, 0.0], [r0 + 0.003, 0.004], [r0 + 0.003, 0.022], [r0 * 0.9, 0.024]], E.hose));
  g.add(turned([[r1 + 0.004, h - 0.006], [r1 + 0.004, h + 0.008], [r1 - 0.004, h + 0.014], [r1 * 0.5, h + 0.016], [r1 * 0.45, h + 0.01], [0, h + 0.01]], E.polished));
  return g;
}

/** A throttle body along z: flange, bore, and the motor that turns its plate. */
export function throttleBody(r = 0.044) {
  const g = new THREE.Group();
  g.add(turned([[r * 0.8, -0.035], [r * 1.3, -0.035], [r * 1.3, -0.022], [r * 1.08, -0.02], [r * 1.08, 0.026], [r * 1.16, 0.028], [r * 1.16, 0.036], [r * 0.9, 0.036]], E.polished));
  const motor = part(new THREE.CylinderGeometry(0.017, 0.017, 0.05, 16), E.plug);
  g.add(at(motor, r * 1.35, 0.004, 0));
  g.add(at(part(new THREE.BoxGeometry(0.02, 0.06, 0.05), E.plug), -r * 1.25, 0, 0));
  return g;
}

/**
 * The belt: one ribbon round the outside of its pulleys, wrapped where it touches them.
 * @param {[number, number, number][]} wheels x, y, radius, in order anticlockwise
 * @param {number} z @param {number} w
 */
export function belt(wheels, z, w) {
  /** @type {THREE.Vector2[]} */
  const path = [];
  const n = wheels.length;
  // The outer tangent from each wheel to the next: the angle at which it leaves both.
  const leave = wheels.map(([x0, y0, r0], i) => {
    const [x1, y1, r1] = wheels[(i + 1) % n];
    const d = Math.hypot(x1 - x0, y1 - y0);
    return Math.atan2(y1 - y0, x1 - x0) - Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / d)));
  });
  for (let i = 0; i < n; i += 1) {
    const [x, y, r] = wheels[i];
    const from = leave[(i + n - 1) % n];
    let to = leave[i];
    while (to < from) to += Math.PI * 2;
    if (to - from > Math.PI * 1.9) to = from;
    const steps = Math.max(1, Math.ceil((to - from) / 0.16));
    for (let k = 0; k <= steps; k += 1) {
      const a = from + ((to - from) * k) / steps;
      path.push(new THREE.Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r));
    }
  }
  const T = 0.0045;
  const pos = []; const m = path.length;
  const out = path.map((p, i) => {
    const d = path[(i + 1) % m].clone().sub(path[(i + m - 1) % m]).normalize();
    return new THREE.Vector2(p.x + d.y * T, p.y - d.x * T);
  });
  const quad = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c, /** @type {number[]} */ d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < m; i += 1) {
    const j = (i + 1) % m;
    const [a, b, A, B] = [path[i], path[j], out[i], out[j]];
    const [f, k] = [z + w / 2, z - w / 2];
    quad([A.x, A.y, k], [B.x, B.y, k], [B.x, B.y, f], [A.x, A.y, f]);
    quad([b.x, b.y, k], [a.x, a.y, k], [a.x, a.y, f], [b.x, b.y, f]);
    quad([A.x, A.y, f], [B.x, B.y, f], [b.x, b.y, f], [a.x, a.y, f]);
    quad([B.x, B.y, k], [A.x, A.y, k], [a.x, a.y, k], [b.x, b.y, k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return part(g, E.belt);
}

/**
 * A flat casting cut to an outline and rounded at its corners and edges, its back at z 0.
 * @param {[number, number][]} pts @param {number} d thickness @param {string} color @param {number} round corner radius
 */
export function plate(pts, d, color, round) {
  const sh = new THREE.Shape();
  const n = pts.length;
  const v = pts.map((p) => new THREE.Vector2(...p));
  for (let i = 0; i < n; i += 1) {
    const [a, b, c] = [v[(i + n - 1) % n], v[i], v[(i + 1) % n]];
    const q = Math.min(round, a.distanceTo(b) / 2, b.distanceTo(c) / 2);
    const from = b.clone().add(a.clone().sub(b).setLength(q));
    const to = b.clone().add(c.clone().sub(b).setLength(q));
    if (i) sh.lineTo(from.x, from.y); else sh.moveTo(from.x, from.y);
    sh.quadraticCurveTo(b.x, b.y, to.x, to.y);
  }
  sh.closePath();
  const e = 0.004;
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * e, bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelOffset: -e, bevelSegments: 2, curveSegments: 6 });
  return part(g.translate(0, 0, e), color);
}

/**
 * A cam cover as it is cast: the section across the head, run along it. Two cams make two
 * humps with the plugs in the valley between; one cam, or a row of rockers, makes one.
 * Centred on its own height, like the box it stands in for.
 * @param {number} w @param {number} h @param {number} len @param {boolean} twin @param {string} color
 */
export function camCover(w, h, len, twin, color) {
  const k = w / 2;
  /** @type {[number, number][]} */
  const right = twin
    ? [[k, 0], [k, 0.1], [k * 0.94, 0.16], [k * 0.91, 0.55], [k * 0.8, 0.88], [k * 0.56, 1], [k * 0.34, 0.9], [k * 0.25, 0.66], [k * 0.16, 0.6], [0, 0.6]]
    : [[k, 0], [k, 0.14], [k * 0.93, 0.2], [k * 0.88, 0.66], [k * 0.7, 0.94], [k * 0.36, 1], [0, 1]];
  const v = [...right, ...right.slice(0, -1).reverse().map(([x, y]) => /** @type {[number, number]} */ ([-x, y]))].map(([x, y]) => new THREE.Vector2(x, (y - 0.5) * h));
  const sh = new THREE.Shape();
  sh.moveTo(v[0].x, v[0].y);
  // The gasket edge is square; everything above it is as round as a casting comes out of sand.
  for (let i = 1; i < v.length - 1; i += 1) {
    const m = v[i].clone().add(v[i + 1]).multiplyScalar(0.5);
    sh.quadraticCurveTo(v[i].x, v[i].y, m.x, m.y);
  }
  sh.lineTo(v[v.length - 1].x, v[v.length - 1].y);
  sh.closePath();
  const e = Math.min(0.01, h * 0.16);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len - 2 * e, bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelOffset: -e, bevelSegments: 4, curveSegments: 6 });
  return part(softened(g.translate(0, 0, -len / 2 + e)), color);
}

/**
 * Shaded round wherever two faces meet at less than about 40 degrees, sharp where they do not.
 * @param {THREE.BufferGeometry} g
 */
function softened(g) {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  /** @type {Map<string, number[]>} */
  const meet = new Map();
  const key = (/** @type {number} */ i) => `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
  for (let i = 0; i < p.count; i += 1) { const q = key(i); const l = meet.get(q); if (l) l.push(i); else meet.set(q, [i]); }
  const out = new Float32Array(p.count * 3);
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); const t = new THREE.Vector3();
  for (const l of meet.values()) for (const i of l) {
    a.fromBufferAttribute(n, i); t.set(0, 0, 0);
    for (const j of l) if (b.fromBufferAttribute(n, j).dot(a) > 0.76) t.add(b);
    t.normalize().toArray(out, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}
