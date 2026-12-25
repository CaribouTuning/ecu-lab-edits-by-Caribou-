/** The engine's fixed metal: block, crankcase, head, covers, pan. Shapes in the bank's own frame unless a name says otherwise (plan.js). */

import { THREE } from '../gfx.js';
import { at, block, bolt, cut, hole, join, outline, rect, rod, slab, sweep, tint, turn } from './solids.js';
import { RAD } from './plan.js';

const V3 = THREE.Vector3;
/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {[number, number]} P2 */

/** Cylinder places along a bank, in its own frame. @param {Plan} p */
export const holesAt = (p) => Array.from({ length: p.perBank }, (_, i) => (i - (p.perBank - 1) / 2) * p.pitch);
/** The bulkheads and cam journals: between the cylinders and at both ends. @param {Plan} p */
export const ribsAt = (p) => Array.from({ length: p.perBank + 1 }, (_, i) => (i === 0 ? -1 : i === p.perBank ? 1 : 0) * (p.len / 2 - 6 * p.S) || (i - p.perBank / 2) * p.pitch);

/** An open line given thickness on its left. @param {P2[]} pts @param {number} t @param {number} [r] */
export function strip(pts, t, r = 0) {
  const n = pts.length;
  const off = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(n - 1, i + 1)];
    const norm = (/** @type {P2} */ u, /** @type {P2} */ v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; };
    const n1 = i === 0 ? norm(p, b) : norm(a, p); const n2 = i === n - 1 ? norm(a, p) : norm(p, b);
    const k = t / Math.max(0.5, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return /** @type {P2} */ ([p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]);
  });
  return outline([...pts, ...off.reverse()], r);
}

/** An arc's points, angles from +a towards +b. @param {number} r @param {number} a0 @param {number} a1 @param {number} [n] @param {number} [x] @param {number} [y] @returns {P2[]} */
export const arc = (r, a0, a1, n = 14, x = 0, y = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });

/** Where the head bolts go: four round every bore. @param {Plan} p @returns {P2[]} */
export function headBoltsAt(p) {
  const xs = ribsAt(p); const w = p.bore / 2 + 6 * p.S;
  return xs.flatMap((x) => /** @type {P2[]} */ ([[x, -w], [x, w]]));
}

/** One bank's cylinders: deck, bores, water jacket and outer walls. @param {Plan} p */
export function jug(p) {
  const { S, deck, jugFoot, jugHalf, len, bore } = p;
  const xs = holesAt(p); const boreR = bore / 2 + (p.liners ? 3 * S : 0);
  const plate = 11 * S; const wall = 7 * S;
  const deckShape = rect(len, jugHalf * 2, 12 * S);
  for (const x of xs) {
    hole(deckShape, x, 0, boreR);
    // The water passages up into the head, round the outside of each bore.
    for (const a of [38, 68, 112, 142, 218, 248, 292, 322]) hole(deckShape, x + Math.cos(a * RAD) * (boreR + 7.4 * S), Math.sin(a * RAD) * (boreR + 7.4 * S), 2.5 * S);
  }
  for (const [x, w] of headBoltsAt(p)) hole(deckShape, x * 0.985, Math.sign(w) * (jugHalf - 6.5 * S), 4.4 * S);
  const foot = rect(len, jugHalf * 2, 12 * S);
  for (const x of xs) hole(foot, x, 0, boreR);
  const skin = cut(rect(len, jugHalf * 2, 12 * S), [[-len / 2 + wall, -jugHalf + wall], [len / 2 - wall, -jugHalf + wall], [len / 2 - wall, jugHalf - wall], [-len / 2 + wall, jugHalf - wall]], 8 * S);
  const h = deck - jugFoot;
  const ribs = [];
  for (const side of [-1, 1]) {
    // The bosses the head bolts thread into show down the outside of the casting, with the core plugs between them.
    for (const x of ribsAt(p)) ribs.push(at(rod(6.5 * S, h - 8 * S, { seg: 10 }), x * 0.985, jugFoot + h / 2, side * (jugHalf - 2.5 * S)));
    for (const x of xs) ribs.push(tint(at(rod(15 * S, 3 * S, { seg: 24, axis: 'z', edge: 1.2 * S }), x, jugFoot + h * 0.5, side * (jugHalf + 0.6 * S)), [1.25, 1.2, 1.05]));
    ribs.push(slab(rect(len - 26 * S, 5 * S, 2 * S, 0, jugFoot + h * 0.2), 'z', side > 0 ? jugHalf - 1 : -jugHalf - 3.4 * S, side > 0 ? jugHalf + 3.4 * S : -jugHalf + 1));
  }
  return join(
    tint(slab(deckShape, 'y', deck - plate, deck, { curve: 12 }), 1.35),
    slab(skin, 'y', jugFoot, deck - plate + 0.5, { curve: 4 }),
    slab(foot, 'y', jugFoot, jugFoot + 9 * S, { curve: 12 }),
    xs.map((x) => at(rod(boreR + 5.5 * S, h - 6 * S, { bore: boreR, seg: 32, edge: 0.4 }), x, jugFoot + h / 2, 0)),
    ribs,
  );
}

/** Half a boxer's crankcase, the other side of the split down the crank's centre line. @param {Plan} p @param {number} mid where the engine's middle is, in the bank's frame */
export function halfCase(p, mid) {
  const { S, jugFoot, jugHalf } = p;
  const H = p.crank + 50 * S; const jr = p.journal.main / 2 + 2.2;
  const x0 = p.mainAt[0] - p.mainW / 2; const x1 = -x0;
  const web = () => outline([[-H, 0], [-jr, 0], .../** @type {P2[]} */ (arc(jr, Math.PI, 0, 16)), [H, 0], [H, jugFoot * 0.5], [jugHalf, jugFoot + 1], [-jugHalf, jugFoot + 1], [-H, jugFoot * 0.5]]);
  const side = /** @type {P2[]} */ ([[H, 0], [H, jugFoot * 0.5], [jugHalf, jugFoot + 1]]);
  return at(join(
    p.mainAt.map((x) => slab(web(), 'x', x - p.mainW * 0.45, x + p.mainW * 0.45)),
    slab(strip(side, 7 * S), 'x', x0, x1), slab(strip(side.map(([a, b]) => [-a, b]), -7 * S), 'x', x0, x1),
    [-1, 1].map((s) => tint(at(block(x1 - x0, 9 * S, 15 * S, 2), 0, 4.5 * S, s * (H + 6 * S)), 1.25)),
    [-1, 1].flatMap((s) => p.mainAt.map((x) => at(bolt(7 * S, 14 * S), x, 9 * S, s * (H + 7 * S)))),
  ), mid, 0, 0);
}

/** How wide the crankcase is at the pan, and how low. @param {Plan} p */
export function rail(p) {
  if (p.kind === 'H') return { half: p.jugFoot * 0.72, y: -(p.crank + 50 * p.S) };
  const outer = p.kind === 'V' ? p.jugFoot * Math.sin(p.banks[0].lean * RAD * Math.sign(p.banks[0].lean)) + p.jugHalf * Math.cos(p.banks[0].lean * RAD) : p.jugHalf;
  return { half: Math.max(p.crank + 40 * p.S, outer * 0.86), y: -36 * p.S };
}

/** The crankcase under the bores of an inline or a V: skirts, main bearing webs and the valley. In the engine's frame. @param {Plan} p */
export function crankcase(p) {
  const { S, jugFoot, jugHalf, kind } = p;
  const { half, y: yr } = rail(p);
  const a = p.journal.main / 2 + 21 * S; const jr = p.journal.main / 2 + 2.2;
  const b = Math.abs(p.banks[0].lean) * RAD;
  const spot = (/** @type {number} */ lean, /** @type {number} */ w) => /** @type {P2} */ ([(jugFoot + 1) * Math.sin(lean) + w * Math.cos(lean), (jugFoot + 1) * Math.cos(lean) - w * Math.sin(lean)]);
  const top = kind === 'V' ? [spot(b, jugHalf), spot(b, -jugHalf), spot(-b, jugHalf), spot(-b, -jugHalf)] : [spot(0, jugHalf), spot(0, -jugHalf)];
  const shoulder = Math.min(16 * S, top[0][1] - 12 * S);
  const web = () => outline([...top, [-half, shoulder], [-half, yr], [-a, yr], [-a, 0], [-jr, 0], .../** @type {P2[]} */ (arc(jr, Math.PI, 0, 16)), [a, 0], [a, yr], [half, yr], [half, shoulder]]);
  const ends = Math.max(p.len / 2 + Math.abs(p.banks[0].x), p.mainAt[p.mains - 1] + p.mainW / 2);
  const side = /** @type {P2[]} */ ([[half, yr], [half, shoulder], top[0]]);
  const valley = kind === 'V' && top[1][0] - top[2][0] > 2 ? /** @type {P2[]} */ ([top[1], top[2]]) : null;
  return join(
    p.mainAt.map((x) => slab(web(), 'x', x - p.mainW * 0.45, x + p.mainW * 0.45)),
    [-1, 1].map((s) => slab(strip(side.map(([z, y]) => [z * s, y]), 7 * S * s), 'x', -ends, ends)),
    valley ? slab(strip(valley, 8 * S), 'x', -ends, ends) : null,
    // The machined rail the pan bolts to, and the bell housing face at the back.
    [-1, 1].map((s) => tint(at(block(ends * 2, 9 * S, 15 * S, 2), 0, yr + 4.5 * S, s * (half + 5 * S)), 1.25)),
    slab(cut(outline([...arc(half + 13 * S, -0.35, Math.PI + 0.35, 20)], 4 * S), arc(half - 10 * S, -0.2, Math.PI + 0.2, 20)), 'x', ends - 1, ends + 9 * S),
    [-1, 1].flatMap((s) => p.mainAt.map((x) => at(slab(rect(7 * S, Math.max(4, shoulder - yr - 6 * S), 2), 'z', -2 * S, 3 * S), x, (shoulder + yr) / 2, s * (half + S)))),
  );
}

/** One main bearing cap with its bolts, its split face on the crank's centre line. @param {Plan} p */
export function mainCap(p) {
  const { S } = p; const jr = p.journal.main / 2 + 2.2; const a = p.journal.main / 2 + 20 * S; const low = -(p.journal.main / 2 + 19 * S);
  const s = outline([[-a, 0], [-a, low * 0.62], [-a * 0.62, low], [a * 0.62, low], [a, low * 0.62], [a, 0], [jr, 0], .../** @type {P2[]} */ (arc(jr, 0, -Math.PI, 16)), [-jr, 0]]);
  const bz = p.journal.main / 2 + 10.5 * S;
  return join(tint(slab(s, 'x', -p.mainW * 0.44, p.mainW * 0.44), 0.85),
    [-1, 1].map((k) => at(bolt(10 * S, -low + 26 * S).rotateX(Math.PI), 0, low * 0.8, k * bz)));
}

/** Half a bearing shell, the upper one, its split face at the origin. @param {number} r journal radius @param {number} w */
export function shell(r, w) {
  return join(slab(outline([...arc(r + 2.1, 0, Math.PI, 18), ...arc(r + 0.15, Math.PI, 0, 18)]), 'x', -w / 2, w / 2, { edge: 0.3 }),
    tint(at(block(w * 0.3, 0.8, 1.2, 0.2), 0, 0.6, r + 2.3), 0.8));
}

/** The oil pan: a shallow tray under the crank and a deep sump at the back. In the engine's frame. @param {Plan} p */
export function oilPan(p) {
  const { S } = p; const { half, y } = rail(p); const L = Math.max(p.len / 2 + Math.abs(p.banks[0].x), -p.mainAt[0] + p.mainW / 2);
  const hw = half + 8 * S; const t = 3.2 * S;
  const trayY = p.kind === 'H' ? y - 24 * S : -(p.crank + 42 * S); const sumpY = trayY - 62 * S;
  const s0 = -L * 0.02; const s1 = L - 12 * S; const sw = hw - 20 * S;
  const ring = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ w, /** @type {number} */ r) => cut(rect(x1 - x0, w * 2, r, (x0 + x1) / 2, 0), [[x0 + t, -w + t], [x1 - t, -w + t], [x1 - t, w - t], [x0 + t, w - t]], r - t);
  const flange = cut(rect(L * 2, hw * 2 + 8 * S, 9 * S), [[-L + 11 * S, -hw + 9 * S], [L - 11 * S, -hw + 9 * S], [L - 11 * S, hw - 9 * S], [-L + 11 * S, hw - 9 * S]], 8 * S);
  const floor = cut(rect(L * 2 - 8 * S, hw * 2 - 6 * S, 14 * S), [[s0 + t, -sw + t], [s1 - t, -sw + t], [s1 - t, sw - t], [s0 + t, sw - t]], 9 * S);
  const n = Math.max(4, Math.round(L / (38 * S)));
  const fins = Array.from({ length: 6 }, (_, i) => s0 + ((i + 0.7) * (s1 - s0)) / 6.4);
  return join(
    tint(slab(flange, 'y', y - 5 * S, y, { curve: 4 }), 1.2),
    slab(ring(-L + 4 * S, L - 4 * S, hw - 3 * S, 14 * S), 'y', trayY, y - 4.5 * S, { curve: 5 }),
    slab(floor, 'y', trayY, trayY + t, { curve: 5 }),
    slab(ring(s0, s1, sw, 12 * S), 'y', sumpY, trayY + 1, { curve: 5 }),
    slab(rect(s1 - s0, sw * 2, 12 * S, (s0 + s1) / 2, 0), 'y', sumpY - t, sumpY + 0.6, { curve: 5, edge: 1.2 }),
    fins.map((x) => at(slab(rect(2.6 * S, 50 * S, 1), 'z', -sw - 2.6 * S, sw + 2.6 * S), x, (sumpY + trayY) / 2 + 2 * S, 0)),
    tint(at(bolt(14 * S, 6 * S).rotateX(Math.PI), (s0 + s1) / 2, sumpY - t, 0), 1.3),
    [-1, 1].flatMap((k) => Array.from({ length: n }, (_, i) => tint(at(bolt(5.5 * S, 7 * S).rotateX(Math.PI), -L + 10 * S + (i * (2 * L - 20 * S)) / (n - 1), y - 5 * S, k * (hw - S)), 1.2))),
  );
}
/** Where the bottom of the sump is and its middle. @param {Plan} p */
export function sump(p) {
  const { y } = rail(p); const L = Math.max(p.len / 2 + Math.abs(p.banks[0].x), -p.mainAt[0] + p.mainW / 2);
  const tray = p.kind === 'H' ? y - 24 * p.S : -(p.crank + 42 * p.S);
  return { y: tray - 62 * p.S, x: L * 0.45, tray };
}

/** The head gasket, one bank: thin steel sheets, drawn 1.4 mm thick so it can be seen. @param {Plan} p */
export function headGasket(p) {
  const s = rect(p.len - 2, p.jugHalf * 2 - 2, 11 * p.S);
  const beads = [];
  for (const x of holesAt(p)) {
    hole(s, x, 0, p.bore / 2 + 0.8);
    beads.push(tint(at(rod(p.bore / 2 + 4 * p.S, 1.9, { bore: p.bore / 2 + 0.9, seg: 32, edge: 0.3 }), x, p.deck + 0.7, 0), 1.5));
    for (const a of [38, 68, 112, 142, 218, 248, 292, 322]) hole(s, x + Math.cos(a * RAD) * (p.bore / 2 + 10 * p.S), Math.sin(a * RAD) * (p.bore / 2 + 10 * p.S), 2.2 * p.S);
  }
  for (const [x, w] of headBoltsAt(p)) hole(s, x * 0.985, Math.sign(w) * (p.jugHalf - 6.5 * p.S), 5 * p.S);
  return join(slab(s, 'y', p.deck, p.deck + 1.4, { edge: 0.2, curve: 10 }), beads);
}

/** The roof of one combustion chamber, as a closed skin. @param {Plan} p @param {number} x */
function chamberRoof(p, x) {
  const R = p.bore / 2 * 0.985; const u0 = p.deck + p.gasket; const rings = 7; const seg = 32; const th = 6 * p.S;
  const h = (/** @type {number} */ w, /** @type {number} */ r) => (p.inLine ? Math.min(9 * p.S, (R - r) * 0.9) : Math.max(0, R - Math.abs(w)) * p.roof * Math.min(1, (R - r) / (3 * p.S) + 0.25));
  const pos = []; const idx = [];
  for (const top of [0, 1]) for (let i = 0; i <= rings; i += 1) for (let k = 0; k <= seg; k += 1) {
    const r = (R + (top ? 1 : 0)) * (i / rings); const a = (k / seg) * Math.PI * 2;
    pos.push(x + Math.cos(a) * r, u0 + h(Math.sin(a) * r, r) + (top ? th : 0), Math.sin(a) * r);
  }
  const n = (rings + 1) * (seg + 1);
  for (let i = 0; i < rings; i += 1) for (let k = 0; k < seg; k += 1) {
    const a = i * (seg + 1) + k; const b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1); // looks down into the cylinder
    idx.push(n + a, n + a + 1, n + b, n + a + 1, n + b + 1, n + b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tint(g, 1.3);
}

/** Where the ports meet the outside of the head. @param {Plan} p */
export const portsAt = (p) => ({ in: p.deck + (p.valvetrain === 'ohv' ? 44 : 47) * p.S, ex: p.deck + 40 * p.S });

/** One bank's cylinder head. @param {Plan} p */
export function head(p) {
  const { S, deck, gasket, len, valves, vLen, headIn: hi, headEx: he } = p;
  const u0 = deck + gasket; const top = p.headTopU; const xs = holesAt(p); const ribs = ribsAt(p);
  const F = Math.max(15 * S, p.inLine ? 13 * S : p.roof * (p.bore / 2) + 3 * S); const wall = 7.5 * S;
  const wide = hi + he; const midW = (hi - he) / 2;
  const floor = rect(len, wide, 12 * S, 0, midW);
  for (const x of xs) hole(floor, x, 0, p.bore / 2 * 0.985);
  const ports = portsAt(p);
  const side = (/** @type {boolean} */ intake) => {
    const v = intake ? valves.in : valves.ex; const u = intake ? ports.in : ports.ex;
    const w = intake ? hi : -he; const s = Math.sign(w);
    const pw = p.inLine || v.xs.length === 1 ? v.dia * 0.4 : (v.xs[v.xs.length - 1] - v.xs[0]) / 2 + v.dia * 0.26; const ph = v.dia * (p.inLine ? 0.5 : 0.4);
    const face = rect(len, top - u0, 5 * S, 0, (top + u0) / 2);
    const pipes = [];
    // Where the exhaust runners are cast into the head, they meet inside it and leave by one opening.
    const one = !intake && p.integrated ? 34 * S : null;
    const pad = one != null ? rect(92 * S, 66 * S, 9 * S, one, u) : rect(len - 16 * S, ph * 2 + 26 * S, 9 * S, 0, u);
    if (one != null) { const m = /** @type {P2[]} */ ([[one - 27 * S, u - 20 * S], [one + 27 * S, u - 20 * S], [one + 27 * S, u + 20 * S], [one - 27 * S, u + 20 * S]]); cut(face, m, 8 * S); cut(pad, m, 8 * S); }
    for (const x of xs) {
      const cx = x + (p.inLine ? v.xs[0] * 0.8 : 0);
      /** @type {P2[]} */
      const mouth = [[cx - pw, u - ph], [cx + pw, u - ph], [cx + pw, u + ph], [cx - pw, u + ph]];
      if (one == null) { cut(face, mouth, ph * 0.8); cut(pad, mouth, ph * 0.8); }
      for (const vx of v.xs) {
        const seat = p.onStem(v, 5 * S); const mid = p.onStem(v, 24 * S);
        pipes.push(sweep([
          one == null ? new V3(cx + (vx + x - cx) * 0.55, u, w - s * 2 * S) : new V3(one + Math.sign(x - one) * 12 * S, u + (Math.abs(x) > p.pitch ? 6 : -4) * S, w - s * 3 * S),
          ...(one == null ? [] : [new V3(one + (x - one) * 0.62, u, w - s * 15 * S)]),
          new V3(cx + (vx + x - cx) * 0.75, u + (p.valvetrain === 'ohv' ? 3 : 0) * S, w * 0.66 + mid[1] * 0.34),
          new V3(x + vx, mid[0] + 4 * S, mid[1] + s * 5 * S), new V3(x + vx, seat[0], seat[1]),
        ], (t) => v.dia * (0.36 + 0.06 * t), { seg: 14, wall: 2.6 * S, round: 9 }));
      }
    }
    const lo = Math.min(w - s * wall, w); 
    return [slab(face, 'z', lo, lo + wall, { curve: 5 }), tint(slab(pad, 'z', Math.min(w, w + s * 5 * S), Math.max(w, w + s * 5 * S), { curve: 5 }), 1.25), pipes];
  };
  const cams = p.gear.type === 'pushrod' ? [] : p.gear.type === 'rocker' ? [[p.gear.camU, 0]] : [p.gear.in.cam, p.gear.ex.cam];
  const jr = 12.6 * S;
  /** A wall across the head, its top edge scooped where the camshafts run. */
  const across = (/** @type {number} */ x, /** @type {number} */ t, /** @type {number} */ foot) => {
    const pts = /** @type {P2[]} */ ([[-he + 1, foot], [hi - 1, foot], [hi - 1, top]]);
    for (const [cu, cw] of [...cams].sort((a, b) => b[1] - a[1])) {
      // Its cap closes the bearing above the cam's centre line.
      pts.push([cw + jr + 9 * S, Math.max(top, cu)], [cw + jr, cu], .../** @type {P2[]} */ (arc(jr, 0, -Math.PI, 12, cw, cu)), [cw - jr - 9 * S, Math.max(top, cu)]);
    }
    pts.push([-he + 1, top]);
    return slab(outline(pts), 'x', x - t / 2, x + t / 2);
  };
  const springAt = vLen * 0.42;
  const seatU = Math.min(p.onStem(valves.in, springAt)[0], p.onStem(valves.ex, springAt)[0]) - 3 * S;
  const deckPlate = rect(len - 4, wide - 6, 9 * S, 0, midW);
  for (const x of xs) hole(deckPlate, x, 0, p.valvetrain === 'dohc' ? 11.5 * S : 3 * S);
  return join(
    tint(slab(floor, 'y', u0, u0 + F, { curve: 12 }), 1.15),
    xs.map((x) => chamberRoof(p, x)),
    side(true), side(false),
    ribs.map((x, i) => across(x, i === 0 || i === ribs.length - 1 ? 9 * S : 12 * S, i === 0 || i === ribs.length - 1 ? u0 + 2 : seatU)),
    slab(deckPlate, 'y', seatU - 6 * S, seatU),
    p.valvetrain === 'dohc' ? xs.map((x) => at(rod(14 * S, top - u0 - 6 * S, { bore: 11.5 * S, seg: 20 }), x, (top + u0) / 2 + 6 * S, 0)) : null,
    // Valve guides, in bronze, and the seats' steel rings.
    xs.flatMap((x) => [valves.in, valves.ex].flatMap((v) => v.xs.flatMap((vx) => {
      const g = p.onStem(v, vLen * 0.32); const r = p.onStem(v, 2.4 * S);
      return [
        tint(rod(v.stem / 2 + 2.8 * S, vLen * 0.32, { bore: v.stem / 2 + 0.3, seg: 12 }), [1.7, 1.25, 0.62]).rotateX(v.lean * RAD).translate(x + vx, g[0], g[1]),
        tint(rod(v.dia / 2 + 1.6, 4.5 * S, { bore: v.dia / 2 - 3 * S, seg: 24 }), 0.8).rotateX(v.lean * RAD).translate(x + vx, r[0] + 1.5 * S, r[1]),
      ];
    }))),
  );
}

/** One bank's valve cover. @param {Plan} p */
export function valveCover(p) {
  const { S, len, headIn: hi, headEx: he } = p; const u = p.headTopU; const L = len / 2 - 1;
  const t = 3.4 * S;
  let pts;
  if (p.valvetrain === 'dohc') {
    const g = /** @type {any} */ (p.gear);
    const lobe = p.motion.inMax / (g.ratio ?? 1) + g.base + 9 * S;
    const hump = (/** @type {P2} */ c) => c[0] + lobe;
    const a = hump(g.ex.cam); const b = hump(g.in.cam); const mid = Math.min(a, b) - 13 * S;
    pts = /** @type {P2[]} */ ([[-he + 2, u], [-he + 4 * S, u + 14 * S], [g.ex.cam[1] - 15 * S, a], [g.ex.cam[1] + 13 * S, a], [-13 * S, mid], [13 * S, mid], [g.in.cam[1] - 13 * S, b], [g.in.cam[1] + 15 * S, b], [hi - 4 * S, u + 14 * S], [hi - 2, u]]);
  } else {
    const g = /** @type {any} */ (p.gear); const h = p.valvetrain === 'ohv' ? Math.max(g.in.fulcrum[0], g.ex.fulcrum[0]) + 26 * S : g.camU + g.base + 44 * S;
    pts = /** @type {P2[]} */ ([[-he + 6 * S, u], [-he + 9 * S, h - 20 * S], [-he + 26 * S, h], [hi - 26 * S, h], [hi - 9 * S, h - 20 * S], [hi - 6 * S, u]]);
  }
  const closed = () => outline(pts, 7 * S);
  const peak = Math.max(...pts.map((q) => q[1]));
  const lip = cut(rect(L * 2, hi + he, 9 * S, 0, (hi - he) / 2), [[-L + 7 * S, -he + 9 * S], [L - 7 * S, -he + 9 * S], [L - 7 * S, hi - 9 * S], [-L + 7 * S, hi - 9 * S]], 6 * S);
  const n = p.perBank + 1;
  const capW = p.valvetrain === 'dohc' ? /** @type {any} */ (p.gear).in.cam[1] : 0;
  return join(
    slab(strip(pts, -t, 6 * S), 'x', -L + t, L - t, { edge: 0.6, curve: 5 }),
    slab(closed(), 'x', -L, -L + t, { curve: 5, edge: 1.2 }), slab(closed(), 'x', L - t, L, { curve: 5, edge: 1.2 }),
    slab(lip, 'y', u, u + 5 * S, { curve: 4 }),
    // Cast ribs along the top, the filler cap and the bolts round the edge.
    p.valvetrain === 'dohc' ? [-9, 0, 9].map((k) => at(block(len * 0.62, 2.4 * S, 3 * S, 1), -len * 0.08, peak + 0.8 * S, capW + k * S)) : [-18, 0, 18].map((k) => at(block(len * 0.8, 3 * S, 4 * S, 1), 0, peak + S, (hi - he) / 2 + k * S)),
    tint(at(turn([[0, 0], [17 * S, 0], [17 * S, 9 * S], [15 * S, 12 * S], [0, 12 * S]], 12), len * 0.36, peak - 1, p.valvetrain === 'dohc' ? /** @type {any} */ (p.gear).ex.cam[1] : 0), 0.7),
    [-1, 1].flatMap((s) => Array.from({ length: n }, (_, i) => tint(at(bolt(5 * S, 4 * S), -L + 9 * S + (i * (2 * L - 18 * S)) / (n - 1), u + 5 * S, s > 0 ? hi - 4 * S : -he + 4 * S), 5))),
  );
}
