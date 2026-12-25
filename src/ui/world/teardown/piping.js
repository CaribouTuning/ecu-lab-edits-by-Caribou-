/** Air, exhaust, fuel and the timing drive: the parts whose shape follows from where the heads are. In the engine's frame, millimetres. */

import { THREE } from '../gfx.js';
import { arc, portsAt, rail } from './castings.js';
import { at, block, bolt, join, loopRound, outline, rod, slab, sweep, tint, turn } from './solids.js';
import { RAD } from './plan.js';

const V3 = THREE.Vector3;
/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {[number, number]} P2 */

/** A bank's frame: from its own x, u, w to the engine's x, y, z. @param {Plan} p @param {number} b */
export function bankFrame(p, b) {
  const k = p.banks[b];
  const m = new THREE.Matrix4().makeRotationX(k.lean * RAD);
  if (k.flip < 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  return m.setPosition(k.x, 0, 0);
}

/** The engine's two ends along the crank: the faces the timing cover and the bell housing sit against. @param {Plan} p */
export function ends(p) {
  const e = Math.max(p.len / 2 + Math.abs(p.banks[0].x), p.mainAt[p.mains - 1] + p.mainW / 2);
  return { front: -e, back: e };
}

/** Every camshaft: which bank and side, where it runs in the engine and in its bank. @param {Plan} p */
export function camsOf(p) {
  const g = /** @type {any} */ (p.gear);
  if (g.type === 'pushrod') return [{ b: -1, side: /** @type {'in'|'ex'|'both'} */ ('both'), z: g.camZ, y: g.camY, u: 0, w: 0 }];
  return p.banks.flatMap((_, b) => (g.type === 'rocker' ? [['both', g.camU, 0]] : [['in', ...g.in.cam], ['ex', ...g.ex.cam]]).map(([side, u, w]) => {
    const at3 = new V3(0, /** @type {number} */ (u), /** @type {number} */ (w)).applyMatrix4(bankFrame(p, b));
    return { b, side: /** @type {'in'|'ex'|'both'} */ (side), z: at3.z, y: at3.y, u: /** @type {number} */ (u), w: /** @type {number} */ (w) };
  }));
}

/**
 * The timing drive: the loops it runs in and the wheels they turn.
 * @param {Plan} p
 */
export function timing(p) {
  const { S } = p; const e = ends(p); const rear = p.driveEnd === 'rear';
  const dir = rear ? 1 : -1; const face = rear ? e.back : e.front;
  const cams = camsOf(p);
  const g = /** @type {any} */ (p.gear);
  const apart = g.type === 'pushrod' ? 80 * S : g.type === 'rocker' ? 80 * S : Math.hypot(g.in.cam[0] - g.ex.cam[0], g.in.cam[1] - g.ex.cam[1]);
  const camR = Math.min(39 * S, apart * 0.47, g.type === 'pushrod' ? Math.hypot(g.camY, g.camZ) * 0.6 : 99); const crankR = camR / 2;
  const single = p.drive === 'belt' && p.kind === 'H';
  const groups = single || p.banks.length === 1 || g.type === 'pushrod' ? [cams] : p.banks.map((_, b) => cams.filter((c) => c.b === b));
  const loops = groups.map((list, i) => {
    const x = face + dir * (13 + i * 11) * S;
    const wheels = [{ x: 0, y: 0, r: crankR, wrap: /** @type {1|-1} */ (1) }, ...list.map((c) => ({ x: c.z, y: c.y, r: camR, wrap: /** @type {1|-1} */ (1) }))];
    let idlers = /** @type {{x: number, y: number, r: number, wrap: 1|-1}[]} */ ([]);
    if (single) {
      // One belt round all four cams of a boxer: idlers on its back press it down over the crank's pulley.
      const right = wheels.slice(1).filter((w) => w.x > 0).sort((a, b) => a.y - b.y); const left = wheels.slice(1).filter((w) => w.x < 0).sort((a, b) => b.y - a.y);
      idlers = [1, -1].map((s) => ({ x: s * (crankR + 26 * S), y: crankR * 0.4 + 20 * S, r: 15 * S, wrap: -1 }));
      const loop = loopRound([wheels[0], idlers[1], left[0], left[1], right[0], right[1], idlers[0]], 3 * S);
      return { x, ...loop, wheels: wheels.slice(1), idlers };
    }
    // Anticlockwise round their middle, starting at the crank.
    const mx = wheels.reduce((t, w) => t + w.x, 0) / wheels.length; const my = wheels.reduce((t, w) => t + w.y, 0) / wheels.length;
    const ang = (/** @type {{x: number, y: number}} */ w) => Math.atan2(w.y - my, w.x - mx); const a0 = ang(wheels[0]);
    const order = [wheels[0], ...wheels.slice(1).sort((a, b) => ((ang(a) - a0 + 4 * Math.PI) % (2 * Math.PI)) - ((ang(b) - a0 + 4 * Math.PI) % (2 * Math.PI)))];
    return { x, ...loopRound(order, 3 * S), wheels: wheels.slice(1), idlers };
  });
  return { loops, camR, crankR, face, dir, cams, depth: (loops.length > 1 ? 34 : 24) * S };
}

/** Read a loop evenly by length. @param {P2[]} pts */
export function alongLoop(pts) {
  const acc = [0];
  for (let i = 1; i <= pts.length; i += 1) acc.push(acc[i - 1] + Math.hypot(pts[i % pts.length][0] - pts[i - 1][0], pts[i % pts.length][1] - pts[i - 1][1]));
  const total = acc[pts.length];
  return {
    total,
    /** @param {number} s @returns {[number, number, number]} z, y and heading */
    at(s) {
      const q = ((s % total) + total) % total;
      let lo = 0; let hi = pts.length;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] <= q) lo = m; else hi = m; }
      const a = pts[lo]; const b = pts[(lo + 1) % pts.length]; const k = (q - acc[lo]) / (acc[lo + 1] - acc[lo] || 1);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0])];
    },
  };
}

/** The outside of a set of points, anticlockwise. @param {P2[]} pts @returns {P2[]} */
export function hull(pts) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (/** @type {P2[]} */ list) => {
    /** @type {P2[]} */
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}

/** The cover over the timing drive, and the rails and tensioner the chain runs against (or the belt's idlers). @param {Plan} p @param {ReturnType<typeof timing>} t */
export function timingCover(p, t) {
  const { S } = p; const ring = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => /** @type {P2[]} */ (arc(r, 0, Math.PI * 2, 14, x, y));
  const round = (/** @type {number} */ m) => {
    const all = t.loops.flatMap((l) => [...l.wheels.flatMap((w) => ring(w.x, w.y, t.camR + m)), ...ring(0, 0, t.crankR + 22 * S + m)]);
    if (p.valvetrain === 'ohv') all.push(...ring(0, 0, 52 * S + m));
    // A V's cover follows the banks down to the crank; a boxer's is one wide plate.
    if (p.kind !== 'V' || t.loops.length < 2) return [hull(all)];
    return t.loops.map((l) => hull([...l.wheels.flatMap((w) => ring(w.x, w.y, t.camR + m)), ...ring(0, 0, t.crankR + 24 * S + m)]));
  };
  const x0 = t.face + t.dir; const x1 = t.face + t.dir * t.depth; const lo = Math.min(x0, x1); const hi = Math.max(x0, x1);
  const outX = t.dir > 0 ? [hi, hi + 4 * S] : [lo - 4 * S, lo];
  const pieces = [];
  for (const h of round(13 * S)) {
    const face = outline(h);
    const inner = h.map((q, i) => { const a = h[(i + h.length - 1) % h.length]; const b = h[(i + 1) % h.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return /** @type {P2} */ ([q[0] - ((b[1] - a[1]) / l) * 5 * S, q[1] + ((b[0] - a[0]) / l) * 5 * S]); });
    const rim = outline(h); rim.holes.push(new THREE.Path(outline(inner).getPoints(2)));
    pieces.push(slab(rim, 'x', lo, hi, { curve: 2 }), slab(face, 'x', outX[0], outX[1], { curve: 2, edge: 1.4 }));
    // A raised panel and a rib down its middle, as a cast cover is stiffened.
    const inset = (/** @type {number} */ d) => h.map((q, i) => { const a = h[(i + h.length - 1) % h.length]; const b = h[(i + 1) % h.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return /** @type {P2} */ ([q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d]); });
    const step = (/** @type {number} */ d, /** @type {number} */ up) => { const x = t.dir > 0 ? outX[1] : outX[0]; return slab(outline(inset(d)), 'x', t.dir > 0 ? x - 1 : x - up, t.dir > 0 ? x + up : x + 1, { curve: 2, edge: 1.6 * S }); };
    pieces.push(tint(step(12 * S, 3.4 * S), 0.93));
    const per = alongLoop(h); const n = Math.round(per.total / (62 * S));
    for (let i = 0; i < n; i += 1) {
      const [z, y] = per.at((i * per.total) / n);
      pieces.push(tint(at(bolt(6 * S, 6 * S).rotateZ(t.dir > 0 ? -Math.PI / 2 : Math.PI / 2), t.dir > 0 ? outX[1] : outX[0], y * 0.985, z * 0.985), 0.8));
    }
  }
  // The seal boss the crank comes out through, and a raised rim over each cam wheel.
  const crankX = (t.dir > 0 ? outX[1] : outX[0]) + t.dir * 3 * S;
  pieces.push(at(rod(31 * S, 8 * S, { axis: 'x', bore: 21 * S, seg: 26 }), crankX, 0, 0));
  for (const l of t.loops) for (const w of l.wheels) pieces.push(at(rod(t.camR * 0.72, 5 * S, { axis: 'x', bore: t.camR * 0.62, seg: 26 }), crankX, w.y, w.x));
  return join(pieces);
}

/** @param {Plan} p @param {ReturnType<typeof timing>} t */
export function guides(p, t) {
  const { S } = p; const out = [];
  for (const l of t.loops) {
    if (l.idlers.length) { for (const i of l.idlers) out.push(tint(at(rod(i.r - 1, 20 * S, { axis: 'x', bore: 5 * S, seg: 24 }), l.x, i.y, i.x), 4)); continue; }
    for (const [k, r] of [[0, l.runs[0]], [1, l.runs[l.runs.length - 1]]]) {
      const run = /** @type {{from: number[], to: number[]}} */ (r);
      const d = [run.to[0] - run.from[0], run.to[1] - run.from[1]]; const len = Math.hypot(d[0], d[1]); const u = [d[0] / len, d[1] / len]; const n = [u[1], -u[0]];
      if (len < 40 * S) continue;
      const on = (/** @type {number} */ s, /** @type {number} */ o) => /** @type {P2} */ ([run.from[0] + u[0] * s + n[0] * o, run.from[1] + u[1] * s + n[1] * o]);
      const bow = (k ? 2 : 0.5) * S; const g = 5.2 * S;
      const shape = outline([on(len * 0.08, g + 4 * S), on(len * 0.12, g), on(len * 0.5, g - bow * 0.6), on(len * 0.88, g), on(len * 0.92, g + 4 * S), on(len * 0.86, g + 8 * S), on(len * 0.5, g + (k ? 13 : 9) * S), on(len * 0.14, g + 8 * S)], 3 * S);
      out.push(slab(shape, 'x', l.x - 5 * S, l.x + 5 * S));
      // The tensioner pushes on the slack side's rail.
      const c = on(len * 0.5, g + 21 * S);
      if (k) out.push(tint(at(block(15 * S, 34 * S, 17 * S, 3).rotateX(Math.atan2(-u[0], -u[1]) + Math.PI), l.x, c[1], c[0]), 6), tint(rod(4 * S, 8 * S, { axis: 'z', seg: 12 }).rotateX(Math.atan2(u[0], u[1])).translate(l.x, on(len * 0.5, g + 12 * S)[1], on(len * 0.5, g + 12 * S)[0]), 14));
    }
  }
  return join(out);
}

/** One link of the chain, or one tooth's length of the belt, at the origin heading along +z. @param {Plan} p @param {number} pitch */
export function link(p, pitch) {
  const { S } = p;
  // A couple of hundred of these are drawn, so each is as few faces as still read as a link.
  const bar = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, x = 0, y = 0) => at(new THREE.BoxGeometry(w, h, d), x, y, 0);
  if (p.drive === 'belt') return join(bar(24 * S, 2.6 * S, pitch * 1.06, 0, 0.4 * S), bar(24 * S, 2.8 * S, pitch * 0.45, 0, -1.8 * S));
  return join([-3.4, 3.4].map((x) => bar(1.5 * S, 5.6 * S, pitch * 1.12, x * S)), tint(new THREE.CylinderGeometry(2.6 * S, 2.6 * S, 6 * S, 6, 1).rotateZ(Math.PI / 2), 1.4));
}

/** The intake port of every cylinder, where it leaves its head and which way it faces. @param {Plan} p @param {'in'|'ex'} side */
export function mouths(p, side) {
  const v = p.valves[side]; const u = portsAt(p)[side]; const w = side === 'in' ? p.headIn + 5 * p.S : -(p.headEx + 5 * p.S);
  return p.cyls.map((c) => {
    const f = bankFrame(p, c.bank); const k = p.banks[c.bank];
    const x = k.flip * (c.x - k.x) + (p.inLine ? v.xs[0] * 0.8 : 0);
    const pos = new V3(x, u, w).applyMatrix4(f);
    return { c, pos, dir: new V3(0, 0, Math.sign(w)).transformDirection(f) };
  });
}

/** The intake: flanges, runners and plenum, and where its throttles are. @param {Plan} p */
export function intake(p) {
  const { S } = p; const ports = mouths(p, 'in'); const e = ends(p);
  const area = Math.PI * (p.valves.in.dia * 0.42) ** 2 * p.valves.in.xs.length; const r = Math.min(Math.sqrt(area / Math.PI), p.bore * 0.27);
  const L = p.span / 2 + p.bore * 0.36 + Math.abs(p.banks[0].x);
  const pr = (p.kind === 'V' && !p.hotV ? 48 : p.kind === 'H' ? 44 : 38) * S; const flat = p.kind === 'V' && !p.hotV ? [0.8, 1.15] : p.kind === 'H' ? [0.85, 1.1] : [1.22, 0.86];
  /** @type {import('three').Vector3[]} */
  let plena;
  if (p.kind === 'I' || p.hotV) plena = p.banks.map((_, b) => new V3(0, portsAt(p).in + 62 * S, p.headIn + 142 * S).applyMatrix4(bankFrame(p, b)).setX(0));
  else plena = [new V3(0, Math.max(...ports.map((q) => q.pos.y)) + (p.kind === 'V' ? 86 : 118) * S, 0)];
  const pieces = []; const plates = [];
  for (const { c, pos, dir } of ports) {
    const centre = plena[plena.length > 1 ? c.bank : 0];
    const to = new V3(pos.x, centre.y, centre.z);
    const side = new V3(0, pos.y - to.y, pos.z - to.z).normalize();
    const end = to.clone().addScaledVector(side, pr * 0.75);
    const start = p.individual ? 44 * S : 2 * S;
    const a = pos.clone().addScaledVector(dir, start); const b = pos.clone().addScaledVector(dir, start + 40 * S);
    const mid = b.clone().lerp(end, 0.55).add(new V3(0, (p.kind === 'V' ? 0 : 1) * -12 * S, 0));
    pieces.push(sweep([a, b, mid, end], (t) => r * (1 + 0.16 * t), { seg: 16, wall: 3 * S, round: 14 }));
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir);
    const flange = rod(r + 11 * S, 8 * S, { bore: r - 2 * S, seg: 24 }).applyQuaternion(q);
    pieces.push(tint(flange.translate(pos.x + dir.x * 4 * S, pos.y + dir.y * 4 * S, pos.z + dir.z * 4 * S), 1.3));
    for (const s of [-1, 1]) pieces.push(tint(bolt(7 * S, 6 * S).applyQuaternion(q).translate(pos.x + s * (r + 7 * S) + dir.x * 8 * S, pos.y + dir.y * 8 * S, pos.z + dir.z * 8 * S), 1.2));
    if (p.individual) plates.push({ pos: pos.clone().addScaledVector(dir, 26 * S), dir, r: r * 0.98 });
  }
  const tank = turn([[0, -L], [pr * 0.62, -L], [pr * 0.9, -L + pr * 0.14], [pr, -L + pr * 0.42], [pr, L - pr * 0.42], [pr * 0.9, L - pr * 0.14], [pr * 0.62, L], [0, L], [0, L - 3.4 * S], [pr * 0.6, L - 3.4 * S], [pr - 3.4 * S, L - pr * 0.42], [pr - 3.4 * S, -L + pr * 0.42], [pr * 0.6, -L + 3.4 * S], [0, -L + 3.4 * S]], 28, 'x');
  tank.scale(1, flat[0], flat[1]);
  plena.forEach((c) => {
    pieces.push(tank.clone().translate(c.x, c.y, c.z));
    for (let k = -3; k <= 3; k += 1) pieces.push(at(rod(pr * 1.02, 4 * S, { axis: 'x', bore: pr * 0.95, seg: 28, edge: 1 }), (k * L) / 3.8, 0, 0).scale(1, flat[0], flat[1]).translate(0, c.y, c.z));
  });
  tank.dispose();
  const bodyR = (p.throttles > 1 ? 31 : 36) * S; const axis = new V3(-1, 0, 0);
  if (!p.individual) {
    const spots = p.throttles > 1 ? (plena.length > 1 ? plena : [new V3(0, plena[0].y, 34 * S), new V3(0, plena[0].y, -34 * S)]) : null;
    if (spots) for (const c of spots) plates.push({ pos: new V3(-L - 26 * S, c.y, c.z), dir: axis, r: bodyR });
    else if (plena.length > 1) {
      // One throttle feeding both banks' plenums through a pipe across the front.
      const x = Math.min(-L - 55 * S, e.front - 20 * S); const y = Math.max(plena[0].y, plena[1].y) + 96 * S;
      pieces.push(sweep([new V3(-L + 2, plena[0].y, plena[0].z), new V3(x + 8 * S, plena[0].y, plena[0].z * 0.98), new V3(x, y, 0), new V3(x + 8 * S, plena[1].y, plena[1].z * 0.98), new V3(-L + 2, plena[1].y, plena[1].z)], 27 * S, { seg: 16, wall: 3 * S, round: 30 }));
      plates.push({ pos: new V3(x - 48 * S, y, 0), dir: axis, r: bodyR });
    } else plates.push({ pos: new V3(-L - 26 * S, plena[0].y, plena[0].z), dir: axis, r: bodyR });
  }
  // The real plate where the engine gives its size.
  if (p.cfg.throttleMm) for (const q of plates) q.r = p.cfg.throttleMm / 2;
  return { geo: join(pieces), plates, r };
}

/** A throttle's body about its shaft, the air coming in along -y. @param {number} r @param {number} S */
export const throttleBody = (r, S) => join(rod(r + 6 * S, 40 * S, { bore: r, seg: 32 }), at(rod(r + 11 * S, 7 * S, { bore: r + 1, seg: 28 }), 0, -18 * S, 0),
  at(rod(7 * S, 14 * S, { axis: 'x', seg: 16 }), -(r + 11 * S), 0, 0), tint(at(block(22 * S, 30 * S, 34 * S, 5), r + 16 * S, 0, 6 * S), 0.35));
/** Its plate and shaft. @param {number} r @param {number} S */
export const throttlePlate = (r, S) => join(rod(r - 0.6, 2 * S, { seg: 32, edge: 0.4 }), tint(rod(4 * S, r * 2 + 16 * S, { axis: 'x', seg: 12 }), 0.8), [-1, 1].map((k) => at(rod(2 * S, 5 * S, { seg: 8 }), k * r * 0.4, 0, 0)));

/** How big the wheels are for the air each turbo has to move: a representative size. @param {Plan} p */
export const wheelR = (p) => 17 + 6.5 * (p.derived.displacementL / Math.max(1, p.turbos));

/** Exhaust manifolds or headers, and where the turbos sit. @param {Plan} p */
export function exhaust(p) {
  const { S } = p; const ports = mouths(p, 'ex'); const Rw = wheelR(p); const e = ends(p);
  const r = p.valves.ex.dia * 0.44 * (p.valves.ex.xs.length > 1 ? 1.12 : 1) * (p.headers ? 0.94 : 1);
  /** Each bank's pipework, since each comes away to its own side; the hot side between a V's banks is one piece. @type {import('three').BufferGeometry[][]} */
  const sets = p.kind === 'I' || p.hotV ? [[]] : p.banks.map(() => []);
  let pieces = sets[0];
  /** @type {import('three').Vector3[]} */
  const turbos = [];
  // The cylinders that share a collector: half of a six for each of two turbos, or a bank.
  /** @type {(typeof ports)[]} */
  let groups;
  if (p.kind === 'I') { const two = p.turbos > 1 || (p.count === 6 && !p.turbo); const h = p.count / 2; groups = two ? [ports.filter((q) => q.c.n <= h), ports.filter((q) => q.c.n > h)] : [ports]; } else groups = p.banks.map((_, b) => ports.filter((q) => q.c.bank === b));
  const inBank = (/** @type {number} */ b, /** @type {number} */ u, /** @type {number} */ w) => new V3(0, u, w).applyMatrix4(bankFrame(p, b));
  const pu = portsAt(p).ex;
  if (p.turbo) {
    if (p.hotV) { const y = Math.max(...ports.map((q) => q.pos.y)) + Rw * 2.6 + 22 * S; for (let i = 0; i < p.turbos; i += 1) turbos.push(new V3(p.turbos > 1 ? (i ? 1 : -1) * p.span * 0.36 : 0, y, 0)); }
    else if (p.kind === 'I') for (let i = 0; i < p.turbos; i += 1) { const c = inBank(0, pu - 46 * S, -(p.headEx + Rw * 2 + 48 * S)); c.x = p.turbos > 1 ? (i ? 1 : -1) * p.span * 0.29 : 0; turbos.push(c); }
    else if (p.turbos > 1) p.banks.forEach((_, b) => { const c = inBank(b, pu - 64 * S, -(p.headEx + Rw * 2 + 40 * S)); turbos.push(c.setX(0)); });
    else turbos.push(new V3(e.front * 0.62, (p.kind === 'H' ? rail(p).y : -(p.crank + 42 * S)) - Rw * 2.4 - 74 * S, 0));
  }
  const flangeOf = (/** @type {(typeof ports)[0]} */ q, bore = r) => {
    const turnTo = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), q.dir);
    pieces.push(tint(rod(bore + 10 * S, 8 * S, { bore: bore - 2.4 * S, seg: 22 }).applyQuaternion(turnTo).translate(q.pos.x + q.dir.x * 4 * S, q.pos.y + q.dir.y * 4 * S, q.pos.z + q.dir.z * 4 * S), 1.25));
    for (const s of [-1, 1]) pieces.push(tint(bolt(7.4 * S, 6 * S).applyQuaternion(turnTo).translate(q.pos.x + s * (bore + 7 * S) + q.dir.x * 8 * S, q.pos.y + q.dir.y * 8 * S, q.pos.z + q.dir.z * 8 * S), 1.7));
  };
  /** Where a turbine takes its gas in: the flange on its scroll. */
  const inlet = (/** @type {import('three').Vector3} */ t) => new V3(t.x + 34 * S, t.y + (p.hotV ? -1 : 1) * Rw * 2.05, t.z + (p.hotV ? -1 : 1) * Rw * 1.9);
  groups.forEach((g, i) => {
    pieces = sets[Math.min(i, sets.length - 1)];
    const mid = g.reduce((v, q) => v.add(q.pos), new V3()).multiplyScalar(1 / g.length); const dir = g[0].dir;
    const t = turbos[Math.min(i, turbos.length - 1)];
    if (p.turbo && (p.kind === 'I' || p.turbos > 1)) {
      const goal = inlet(t);
      if (p.integrated) {
        // The runners are cast inside the head: the turbo bolts straight to one flange on it.
        const face = mid.clone().setX(goal.x);
        pieces.push(at(block(74 * S, 58 * S, 10 * S, 8 * S), face.x, face.y, face.z + dir.z * 5 * S), sweep([face, face.clone().addScaledVector(dir, 26 * S), goal.clone().add(new V3(0, 14 * S, 0)), goal], r * 1.25, { seg: 18, wall: 4 * S }));
        return;
      }
      // A log manifold: short runners into a pipe along the head, down into the turbine.
      const logAt = mid.clone().addScaledVector(dir, 50 * S); const x0 = Math.min(...g.map((q) => q.pos.x)); const x1 = Math.max(...g.map((q) => q.pos.x));
      for (const q of g) { flangeOf(q); const onLog = new V3(q.pos.x + (goal.x - q.pos.x) * 0.16, logAt.y, logAt.z); pieces.push(sweep([q.pos, q.pos.clone().addScaledVector(q.dir, 24 * S), onLog], r, { seg: 14, wall: 3.6 * S, round: 8 })); }
      const a = new V3(x0 + (goal.x - x0) * 0.16, logAt.y, logAt.z); const b = new V3(x1 + (goal.x - x1) * 0.16, logAt.y, logAt.z);
      for (const q of [a, b]) pieces.push(at(rod(r * 1.17, 7 * S, { axis: 'x', seg: 18 }), q.x, q.y, q.z));
      pieces.push(sweep([a, b], r * 1.16, { seg: 16, wall: 4 * S }), sweep([new V3(goal.x, logAt.y, logAt.z), goal.clone().lerp(logAt.clone().setX(goal.x), 0.5).add(new V3(0, 6 * S, 0)), goal], r * 1.16, { seg: 16, wall: 4 * S, round: 10 }));
      return;
    }
    const drop = (p.headers ? 210 : 92) * S; const out = (p.headers ? 78 : 58) * S;
    const down = p.kind === 'H' ? new V3(0, -0.35, -Math.sign(mid.z)) : new V3(0, -1, p.hotV ? 0 : -Math.sign(dir.z || 1) * -0.1);
    const col = mid.clone().addScaledVector(dir, out).addScaledVector(down, drop * (p.kind === 'H' ? 0.75 : 1)).add(new V3(g.length > 1 ? p.pitch * (p.headers ? 0.9 : 0.35) : 0, 0, 0));
    for (const q of g) {
      flangeOf(q);
      pieces.push(sweep([q.pos, q.pos.clone().addScaledVector(q.dir, 30 * S), q.pos.clone().addScaledVector(q.dir, out).lerp(col, 0.42), col.clone().addScaledVector(down, -16 * S)], r, { seg: 14, wall: p.headers ? 2 * S : 3.6 * S, round: 14 }));
    }
    const tail = col.clone().addScaledVector(down, 46 * S).add(new V3(30 * S, 0, 0));
    const qd = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), tail.clone().sub(col).normalize());
    pieces.push(turn([[0, -30 * S], [r * 1.9, -30 * S], [r * 1.95, -6 * S], [r * 1.4, 34 * S], [r * 1.4 - 3 * S, 34 * S], [r * 1.6, -6 * S], [0, -20 * S]], 22).applyQuaternion(qd).translate(col.x, col.y, col.z));
    if (p.turbo) { const goal = inlet(turbos[0]); pieces.push(sweep([tail, tail.clone().lerp(goal, 0.5).add(new V3(0, -14 * S, 0)), goal.clone().add(new V3(0, 16 * S, 0)), goal], r * 1.3, { seg: 16, wall: 3 * S, round: 18 })); } else {
      pieces.push(sweep([col.clone().lerp(tail, 0.6), tail, tail.clone().add(new V3(70 * S, -8 * S, 0))], r * 1.38, { seg: 18, wall: 2.6 * S, round: 8 }));
      const f = tail.clone().add(new V3(70 * S, -8 * S, 0)); pieces.push(tint(at(rod(r * 1.38 + 12 * S, 9 * S, { axis: 'x', bore: r * 1.3, seg: 22 }), f.x, f.y, f.z), 1.2));
    }
  });
  return { geos: sets.map((q) => join(q)), turbos, r };
}

/** A snail shell round a wheel in the plane across x, its mouth on the +z side facing up. @param {number} R @param {number} S @param {number} fat */
function scroll(R, S, fat) {
  const pts = []; const from = -Math.PI * 1.8; const n = 22;
  const size = (/** @type {number} */ t) => R * fat * (0.3 + 0.7 * t);
  for (let i = 0; i <= n; i += 1) { const t = i / n; const a = from + (0 - from) * t; const rho = R * 1.12 + size(t); pts.push(new V3(0, Math.sin(a) * rho, Math.cos(a) * rho)); }
  const last = pts[pts.length - 1];
  pts.push(new V3(0, last.y + R * 0.9, last.z), new V3(0, last.y + R * 1.75, last.z));
  const all = n + 2;
  return join(sweep(pts, (t) => size(Math.min(1, (t * all) / n * 0.86)), { seg: 16, round: 44, wall: 3 * S }),
    at(rod(R * fat + 9 * S, 7 * S, { bore: R * fat - 3 * S, seg: 22 }), 0, last.y + R * 1.75, last.z));
}

/** The turbo's pieces about its middle, the compressor towards the front. @param {Plan} p */
export function turbo(p) {
  const { S } = p; const R = wheelR(p); const c = 34 * S; const Rt = R * 0.93;
  const turbine = join(at(scroll(Rt, S, 0.62), c, 0, 0),
    at(turn([[Rt * 0.98, -9 * S], [Rt * 1.5, -9 * S], [Rt * 1.5, 8 * S], [Rt * 1.12, 14 * S], [Rt * 1.12, 30 * S], [Rt * 1.42, 30 * S], [Rt * 1.42, 38 * S], [Rt * 0.86, 38 * S], [Rt * 0.86, 12 * S], [Rt * 1.03, -2 * S], [Rt * 0.98, -9 * S]], 30, 'x'), c, 0, 0));
  if (p.hotV) turbine.rotateX(Math.PI);
  const compressor = join(at(scroll(R, S, 0.52), -c, 0, 0),
    at(turn([[R * 1.05, -9 * S], [R * 1.5, -9 * S], [R * 1.5, 7 * S], [R * 1.08, 12 * S], [R * 0.92, 20 * S], [R * 0.92, 42 * S], [R * 1.02, 44 * S], [R * 1.02, 48 * S], [R * 0.8, 48 * S], [R * 0.76, 12 * S], [R * 1.05, -2 * S], [R * 1.05, -9 * S]], 30, 'x').rotateY(Math.PI), -c, 0, 0));
  const centre = join(turn([[R * 0.24, -c + 9 * S], [R * 1.2, -c + 9 * S], [R * 1.2, -c + 14 * S], [R * 0.6, -c + 18 * S], [R * 0.62, c - 18 * S], [R * 1.1, c - 13 * S], [R * 1.1, c - 9 * S], [R * 0.24, c - 9 * S], [R * 0.24, -c + 9 * S]], 26, 'x'),
    [-1, 1].map((k) => at(block(24 * S, 12 * S, 18 * S, 3), 0, k * R * 0.66, 0)), tint(at(rod(6 * S, 26 * S, { seg: 12, bore: 3 * S }), 0, R * 0.66 + 14 * S, 0), 1.5));
  const can = new V3(-c * 0.5, -R * 2.1, R * 1.2); const arm = new V3(c + 14 * S, -R * 1.15, R * 1.5);
  const gate = join(turn([[0, -16 * S], [15 * S, -16 * S], [18 * S, -13 * S], [18 * S, 10 * S], [15 * S, 14 * S], [0, 14 * S]], 24, 'x').translate(can.x, can.y, can.z), tint(sweep([can, arm], 2.2 * S, { seg: 8 }), 1.5),
    sweep([arm, new V3(arm.x, -R * 0.8, R * 1.2)], 4 * S, { seg: 8 }), at(rod(9 * S, 5 * S, { axis: 'x', seg: 16 }), arm.x + 4 * S, -R * 0.75, R * 1.12), at(block(34 * S, 3 * S, 14 * S, 2), can.x + 14 * S, can.y + 19 * S, can.z - 2 * S));
  return { turbine, compressor, centre, gate, R, Rt, c };
}
