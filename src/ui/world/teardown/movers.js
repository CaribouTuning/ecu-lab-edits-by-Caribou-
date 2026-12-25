/** The engine's moving metal: crank, rods, pistons, valves, cams, followers. Millimetres; each part about the point it moves about. */

import { liftShare } from '../../../sim/breathing.js';
import { THREE } from '../gfx.js';
import { arc } from './castings.js';
import { at, block, bolt, coil, hole, join, outline, rod, slab, tint, turn } from './solids.js';
import { RAD } from './plan.js';

/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {[number, number]} P2 */

/** Turn a point about the crank. @param {number} deg @param {number} r @returns {P2} [z, y] */
const spot = (deg, r) => [r * Math.sin(deg * RAD), r * Math.cos(deg * RAD)];

/** Every throw's place on the crank: its x and angle. @param {Plan} p */
export function throws(p) {
  return p.cyls.map((c) => ({ x: c.x, deg: c.pinDeg, n: c.n })).sort((a, b) => a.x - b.x);
}

/** The crankshaft, cylinder 1's pin straight up its bore, about its own centre line along x. @param {Plan} p */
export function crankshaft(p) {
  const { S, crank, rodW } = p; const rm = p.journal.main / 2; const rp = p.journal.rod / 2;
  const big = crank + 24 * S; // the counterweights' reach
  const pieces = p.mainAt.map((x) => tint(at(rod(rm, p.mainW + 1, { axis: 'x', seg: 32, edge: 0.5 }), x, 0, 0), 1.45));
  const list = throws(p);
  /** One web: round the pin at one end and the main at the other, with its counterweight. */
  const web = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ deg, weight = true) => {
    const ro = rp + 7 * S; const ri = rm + 5 * S;
    const s = outline([...arc(ro, Math.PI, 0, 12, 0, crank), [ri, 6 * S], [ri * 0.98, -8 * S], [-ri * 0.98, -8 * S], [-ri, 6 * S]]);
    const g = [slab(s, 'x', x0, x1, { edge: 1.6 * S })];
    if (weight) g.push(slab(outline([...arc(big, -Math.PI / 2 - 1.02, -Math.PI / 2 + 1.02, 18), [ri * 0.9, 4 * S], [-ri * 0.9, 4 * S]]), 'x', x0, x1, { edge: 1.8 * S }));
    return g.map((q) => q.rotateX(deg * RAD));
  };
  for (let i = 0; i < p.mains - 1; i += 1) {
    const a = p.mainAt[i] + p.mainW / 2; const b = p.mainAt[i + 1] - p.mainW / 2;
    const here = list.filter((t) => t.x > a - 1 && t.x < b + 1);
    if (!here.length) continue;
    const first = here[0]; const last = here[here.length - 1];
    const pa = first.x - rodW / 2; const pb = last.x + rodW / 2;
    pieces.push(...web(a - 0.5, pa, first.deg), ...web(pb, b + 0.5, last.deg));
    const apart = Math.abs(((first.deg - last.deg + 540) % 360) - 180) > 1;
    for (const t of apart ? here : [first]) {
      const [z, y] = spot(t.deg, crank);
      const x0 = apart ? t.x - rodW / 2 : pa; const x1 = apart ? t.x + rodW / 2 : pb;
      pieces.push(tint(at(rod(rp, x1 - x0 + 1, { axis: 'x', seg: 28, edge: 0.4 }), (x0 + x1) / 2, y, z), 1.45));
    }
    if (apart) {
      // Two pins side by side a little way round from each other: a thin web joins them.
      const m = (first.x + last.x) / 2;
      const half = ((last.deg - first.deg + 540) % 360) - 180;
      pieces.push(...web(m - 1.6 * S, m + 1.6 * S, first.deg, false), ...web(m - 1.6 * S, m + 1.6 * S, first.deg + half, false));
    }
  }
  const front = p.mainAt[0] - p.mainW / 2; const back = p.mainAt[p.mains - 1] + p.mainW / 2;
  // The snout the gears and the damper go on, and the flange the flywheel bolts to.
  pieces.push(at(turn([[0, 0], [15 * S, 0], [16.5 * S, 1.5 * S], [16.5 * S, 62 * S], [20 * S, 62 * S], [20 * S, 84 * S], [0, 84 * S]], 24, 'x'), front - 83 * S, 0, 0));
  pieces.push(tint(at(rod(4 * S, 40 * S, { axis: 'x', seg: 8 }), front - 45 * S, 14.5 * S, 0), 0.7));
  pieces.push(tint(at(turn([[0, 0], [rm * 0.9, 0], [rm * 0.9, 9 * S], [39 * S, 9 * S], [40 * S, 10 * S], [40 * S, 20 * S], [39 * S, 21 * S], [0, 21 * S]], 28, 'x'), back - 0.5 + (p.driveEnd === 'rear' ? 26 * S : 0), 0, 0), 1.2));
  if (p.driveEnd === 'rear') pieces.push(at(rod(20 * S, 34 * S, { axis: 'x', seg: 24 }), back + 14 * S, 0, 0));
  return join(pieces);
}

/** Half the width across a rod's big end. @param {Plan} p */
const bigEnd = (p) => p.journal.rod / 2 + 12 * p.S;

/** A connecting rod without its cap, its big end at the origin and its small end up +y. @param {Plan} p */
export function connectingRod(p) {
  const { S, rod: l } = p; const jr = p.journal.rod / 2 + 2; const b = bigEnd(p); const T = p.rodW * 0.86; const pr = pinR(p);
  const sm = pr + 5.5 * S; const n0 = 12.5 * S; const n1 = 8.6 * S; const y0 = jr + 17 * S; const y1 = l - sm * 0.86;
  const foot = outline([[jr, 0], [b, 0], [b, 11 * S], [b - 4 * S, 17 * S], [n0 + 1 * S, y0 + 4 * S], [-n0 - 1 * S, y0 + 4 * S], [-b + 4 * S, 17 * S], [-b, 11 * S], [-b, 0], [-jr, 0], .../** @type {P2[]} */ (arc(jr, Math.PI, 0, 18))]);
  const edge = (/** @type {number} */ s) => outline([[s * n0, y0], [s * n1, y1], [s * (n1 - 3.6 * S), y1], [s * (n0 - 4 * S), y0]]);
  return join(
    slab(foot, 'x', -T / 2, T / 2, { edge: 1.2 }),
    slab(outline([[-n0 + 1, y0 - 2], [n0 - 1, y0 - 2], [n1 - 1, y1 + 2], [-n1 + 1, y1 + 2]]), 'x', -T * 0.16, T * 0.16), // the beam's thin middle
    [-1, 1].map((s) => slab(edge(s), 'x', -T * 0.38, T * 0.38, { edge: 1 })),
    at(rod(sm, T * 0.92, { axis: 'x', bore: pr + 1.4, seg: 28 }), 0, l, 0),
    tint(at(rod(pr + 1.6, T * 0.9, { axis: 'x', bore: pr + 0.1, seg: 24, edge: 0.2 }), 0, l, 0), [1.9, 1.35, 0.62]), // the bronze bush
  );
}

/** The rod's cap and its two bolts, its split face at the origin. @param {Plan} p */
export function rodCap(p) {
  const { S } = p; const jr = p.journal.rod / 2 + 2; const b = bigEnd(p); const T = p.rodW * 0.86; const low = -(jr + 7.5 * S); const bz = jr + 5.6 * S;
  const s = outline([[-b, 0], [-b, -10 * S], [-b * 0.72, low * 0.78], [-b * 0.36, low], [b * 0.36, low], [b * 0.72, low * 0.78], [b, -10 * S], [b, 0], [jr, 0], .../** @type {P2[]} */ (arc(jr, 0, -Math.PI, 18))]);
  return join(slab(s, 'x', -T / 2, T / 2, { edge: 1.2 }),
    [-1, 1].map((k) => tint(at(bolt(7.4 * S, 27 * S).rotateX(Math.PI), 0, -10.5 * S, k * bz), 0.6)));
}

/** Piston pin radius. @param {Plan} p */
export const pinR = (p) => p.bore * 0.118;
export const wristPin = (/** @type {Plan} */ p) => rod(pinR(p), p.bore * 0.66, { axis: 'x', bore: pinR(p) * 0.6, seg: 24, edge: 0.8 });

/** How deep each ring's groove is below the crown, and how tall, mm. @param {Plan} p @returns {[number, number][]} */
const grooves = (p) => [[p.bore * 0.062, 1.5 * p.S], [p.bore * 0.122, 1.6 * p.S], [p.bore * 0.18, 2.7 * p.S]];

/** A piston, its pin at the origin and its crown up +y, dished or domed by what the compression ratio leaves. @param {Plan} p */
export function piston(p) {
  const { S, compH: hc, bore } = p; const R = bore / 2 - 0.35; const belt = hc - bore * 0.235; const wall = 7.5 * S; const thick = 8 * S;
  const dr = bore * 0.39; const vol = p.dishCc * 1000;
  const dish = vol > 0 ? Math.min(vol / (Math.PI * dr * dr * 0.92), thick * 0.95) : 0;
  const dome = vol < 0 ? Math.min((-vol * 2.1) / (Math.PI * dr * dr), 9 * S) : 0;
  /** @type {P2[]} */
  const prof = [[0, hc - thick - dish], [R - wall, hc - thick - dish], [R - wall, belt], [R - 0.8, belt], [R, belt + 0.8]];
  for (const [d, h] of [...grooves(p)].reverse()) prof.push([R, hc - d - h], [R - 3.6 * S, hc - d - h], [R - 3.6 * S, hc - d], [R, hc - d]);
  prof.push([R, hc - 0.7], [R - 0.7, hc], [dr + 1, hc]);
  if (dish) prof.push([dr - dish * 0.9, hc - dish * 0.95], [0, hc - dish]);
  else if (dome) prof.push([dr * 0.72, hc + dome * 0.8], [dr * 0.4, hc + dome], [0, hc + dome]);
  else prof.push([0, hc]);
  const low = -bore * 0.2; const pr = pinR(p); const bx = bore * 0.245;
  const skirt = (/** @type {number} */ s) => slab(outline([...arc(R - 0.15, (90 * s - 47) * RAD, (90 * s + 47) * RAD, 16), ...arc(R - 3.8 * S, (90 * s + 47) * RAD, (90 * s - 47) * RAD, 16)]), 'y', low, belt + 1, { edge: 0.8 });
  // The dark patch is the low-friction coating a modern skirt is printed with.
  const coat = (/** @type {number} */ s) => tint(slab(outline([...arc(R - 0.02, (90 * s - 34) * RAD, (90 * s + 34) * RAD, 12), ...arc(R - 1.4, (90 * s + 34) * RAD, (90 * s - 34) * RAD, 12)]), 'y', low + 4 * S, belt - 3 * S, { edge: 0.1 }), 0.28);
  const boss = (/** @type {number} */ s) => join(
    at(rod(pr + 5 * S, bore * 0.2, { axis: 'x', bore: pr + 0.1, seg: 22 }), s * bx, 0, 0),
    at(slab(outline([[-pr - 3 * S, pr * 0.6], [pr + 3 * S, pr * 0.6], [pr + 9 * S, hc - thick - dish + 1], [-pr - 9 * S, hc - thick - dish + 1]]), 'x', -bore * 0.05, bore * 0.05), s * bx, 0, 0),
    // The webs that carry the skirt off the bosses.
    [-1, 1].map((k) => at(block(4 * S, belt - low - 8 * S, R * 0.5, 1), s * bx * 1.02, (belt + low) / 2, k * R * 0.46)),
  );
  return join(turn(prof, 40), skirt(1), skirt(-1), coat(1), coat(-1), boss(1), boss(-1));
}

/** The three rings, as they sit in their grooves. @param {Plan} p */
export function ringPack(p) {
  const R = p.bore / 2 - 0.02;
  return join(grooves(p).map(([d, h], i) => tint(at(turn([[R - 3.3 * p.S, -h / 2 + 0.1], [R - 0.25, -h / 2 + 0.1], [R, -h / 4], [R, h / 4], [R - 0.25, h / 2 - 0.1], [R - 3.3 * p.S, h / 2 - 0.1], [R - 3.3 * p.S, -h / 2 + 0.1]], 44), 0, p.compH - d - h / 2, 0), [0.62, 0.42, 1][i])));
}

/** A poppet valve, its face at the origin and its stem up +y. @param {number} dia @param {number} stem @param {number} len @param {boolean} hot */
export function valve(dia, stem, len, hot) {
  const R = dia / 2; const s = stem / 2; const m = dia * 0.035;
  return join(tint(turn([[0, 0.6], [R * 0.55, 0.4], [R - 0.4, 0], [R, 0.4], [R, m], [R - dia * 0.055, m + dia * 0.055], [R * 0.66, dia * 0.125], [R * 0.4, dia * 0.2], [s * 1.6, dia * 0.33], [s, dia * 0.5]], 28), hot ? [0.72, 0.62, 0.56] : 1),
    turn([[s, dia * 0.5], [s, len - stem * 1.05], [s * 0.78, len - stem], [s * 0.78, len - stem * 0.72], [s, len - stem * 0.66], [s, len - 0.5], [s - 0.5, len], [0, len]], 12));
}

/** Where a valve spring stands: its seat and its retainer, up the stem from the valve's face, and its size. @param {Plan} p */
export function springOf(p) {
  const wide = p.valvetrain === 'ohv';
  const seat = p.vLen * 0.42; const top = p.vLen - 8.5 * p.S;
  const r = (wide ? 12.4 : 9.6) * p.S;
  return { seat, top, r, wire: (wide ? 2.1 : 1.65) * p.S, free: top - seat };
}
/** @param {Plan} p */
export const spring = (p) => { const s = springOf(p); return coil(s.r, s.free, s.wire, 6.2); };
/** The retainer and its two locks, at the spring's top. @param {Plan} p */
export function retainer(p) {
  const s = springOf(p); const st = p.valves.in.stem / 2;
  return join(turn([[st + 0.1, -4 * p.S], [s.r - s.wire - 0.4, -4 * p.S], [s.r - s.wire - 0.4, 0], [s.r + s.wire, 0], [s.r + s.wire, 1.8 * p.S], [s.r * 0.72, 3 * p.S], [st + 2.6 * p.S, 5 * p.S], [st + 0.1, 5 * p.S]], 20),
    tint(turn([[st + 0.1, 5 * p.S], [st + 2 * p.S, 5 * p.S], [st + 1.8 * p.S, 5.8 * p.S], [st + 0.1, 5.8 * p.S]], 12), 1.5));
}

/**
 * A cam lobe that opens the valve exactly as the gas exchange has it: the outline a flat
 * follower, or a roller of radius `roll`, traces out. Nose up +y, drawn in (z, y).
 * @param {{max: number, seatDeg: number, ramp: any, base: number, roll?: number, ratio?: number}} o
 * @returns {P2[]}
 */
export function lobeOutline({ max, seatDeg, ramp, base, roll = 0, ratio = 1 }) {
  const n = 72;
  /** Follower lift at a cam angle from the nose, radians. */
  const h = (/** @type {number} */ a) => (max / ratio) * liftShare(0.5 + (2 * a) / RAD / seatDeg, ramp);
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI + (i / n) * Math.PI * 2; const e = 0.012;
    const L = h(a); const d = (h(a + e) - h(a - e)) / (2 * e);
    const s = Math.sin(a); const c = Math.cos(a);
    if (!roll) return /** @type {P2} */ ([(base + L) * s + d * c, (base + L) * c - d * s]);
    const R = base + roll + L; const nx = R * s - d * c; const ny = R * c + d * s; const l = Math.hypot(nx, ny);
    return /** @type {P2} */ ([R * s - (roll * nx) / l, R * c - (roll * ny) / l]);
  });
}

/** One lobe, `w` wide about `x`, its nose at `deg` from up. @param {P2[]} pts @param {number} x @param {number} w @param {number} deg */
export const lobe = (pts, x, w, deg) => tint(slab(outline(pts), 'x', x - w / 2, x + w / 2, { edge: 0.5 }).rotateX(deg * RAD), 1.5);

/** A camshaft's core: the shaft and its bearings. @param {Plan} p @param {number[]} journals @param {number} x0 @param {number} x1 @param {number} [r] */
export function camCore(p, journals, x0, x1, r = 9.5 * p.S) {
  return join(at(rod(r, x1 - x0, { axis: 'x', seg: 20 }), (x0 + x1) / 2, 0, 0), journals.map((x) => tint(at(rod(12.4 * p.S * (r / (9.5 * p.S)), 13 * p.S, { axis: 'x', seg: 28, edge: 0.6 }), x, 0, 0), 1.5)));
}

/** One cam bearing cap with its two bolts, about the cam's centre. @param {Plan} p */
export function camCap(p) {
  const { S } = p; const jr = 12.6 * S; const w = jr + 9 * S;
  return join(slab(outline([[jr, 0], [w, 0], [w, 7 * S], [jr * 0.75, 18.5 * S], [-jr * 0.75, 18.5 * S], [-w, 7 * S], [-w, 0], [-jr, 0], .../** @type {P2[]} */ (arc(jr, Math.PI, 0, 14))]), 'x', -6 * S, 6 * S),
    [-1, 1].map((k) => tint(at(bolt(5.4 * S, 20 * S), 0, 7.4 * S, k * (jr + 5 * S)), 0.7)));
}

/** A bucket tappet, its top at the origin; `split` shows the inner and outer halves of a switching one. @param {number} r @param {number} S @param {boolean} split */
export function bucket(r, S, split) {
  const h = 22 * S; const t = 1.8 * S;
  /** @type {P2[]} */
  const cup = [[0, -3 * S], [r - t, -3 * S], [r - t, -h], [r - 0.4, -h], [r, -h + 0.4], [r, -0.6], [r - 0.6, 0]];
  return split ? join(turn([...cup, [r * 0.56, 0], [r * 0.56, -0.9], [r * 0.5, -0.9], [r * 0.5, 0.25], [0, 0.25]], 28)) : turn([...cup, [0, 0]], 28);
}

/** A roller finger follower, its pivot at the origin, the valve's end out along +z. @param {Plan} p */
export function finger(p) {
  const g = /** @type {any} */ (p.gear); const { S } = p; const { pivot: L, out, roll } = g; const rz = L - out; const lift = 4 * S; // the roller's centre above the pivot
  const cheek = (/** @type {number} */ x) => slab(outline([[-6 * S, -4 * S], [2 * S, -6 * S], [L - 6 * S, 0], [L + 5 * S, 3 * S], [L + 5 * S, 8 * S], [rz + 7 * S, lift + 5 * S], [rz - 6 * S, lift + 5 * S], [-6 * S, 5 * S]], 2.5 * S), 'x', x - 1.4 * S, x + 1.4 * S);
  return join(cheek(-5.6 * S), cheek(5.6 * S), at(block(12 * S, 4 * S, 10 * S, 1.5), 0, 0.5 * S, -1 * S), at(block(12 * S, 4 * S, 9 * S, 1.5), 0, 5 * S, L),
    tint(at(rod(roll, 7.4 * S, { axis: 'x', seg: 24 }), 0, lift, rz), 1.6), tint(at(rod(3 * S, 13.4 * S, { axis: 'x', seg: 10 }), 0, lift, rz), 0.7));
}
/** The hydraulic lash adjuster under a finger's pivot. @param {number} S */
export const lashAdjuster = (S) => turn([[0, -34 * S], [5.6 * S, -34 * S], [6 * S, -33.5 * S], [6 * S, -10 * S], [4.6 * S, -9 * S], [4.6 * S, -5 * S], [3.6 * S, -2 * S], [0, 0]], 16);

/** A rocker arm about its fulcrum, from [z, y] of the end it is pushed at to the end it presses the valve with. @param {number} S @param {P2} push @param {P2} press @param {number} w @param {boolean} roller */
export function rocker(S, push, press, w, roller) {
  const s = Math.sign(press[0]) || 1;
  const body = outline([[push[0] - s * 5 * S, push[1] + 1 * S], [push[0] - s * 4 * S, push[1] + 8 * S], [0, 12 * S], [press[0] + s * 3 * S, press[1] + 11 * S], [press[0] + s * 5 * S, press[1] + 4 * S], [press[0] - s * 7 * S, press[1] + 3 * S], [s * 8 * S, -5 * S], [-s * 7 * S, -5 * S], [push[0] + s * 4 * S, push[1] - 1 * S]], 3 * S);
  return join(slab(body, 'x', -w / 2, w / 2, { edge: 1.2 }), tint(at(rod(8 * S, w + 5 * S, { axis: 'x', seg: 20 }), 0, 1.5 * S, 0), 1.3),
    tint(at(rod(5 * S, w * 0.7, { axis: 'x', seg: 18 }), 0, press[1] + 5 * S, press[0]), 1.5),
    roller ? tint(at(rod(8.5 * S, w * 0.8, { axis: 'x', seg: 20 }), 0, push[1], push[0]), 1.6) : at(rod(5.5 * S, 6 * S, { seg: 14 }), 0, push[1] + 1 * S, push[0]));
}

/** A toothed wheel lying along x: chain sprockets, belt pulleys, the ring gear. @param {number} r pitch radius @param {number} teeth @param {number} w @param {{bore?: number, tooth?: number, holes?: number, hub?: number}} [o] */
export function wheel(r, teeth, w, { bore = 0, tooth = 4, holes = 0, hub = 0 } = {}) {
  const pts = Array.from({ length: teeth * 4 }, (_, i) => {
    const a = (i / (teeth * 4)) * Math.PI * 2; const k = i % 4 === 1 || i % 4 === 2 ? tooth * 0.45 : -tooth * 0.55;
    return /** @type {P2} */ ([Math.cos(a) * (r + k), Math.sin(a) * (r + k)]);
  });
  const s = outline(pts);
  if (bore) hole(s, 0, 0, bore);
  for (let i = 0; i < holes; i += 1) { const a = (i / holes) * Math.PI * 2; hole(s, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.17); }
  return join(slab(s, 'x', -w / 2, w / 2, { edge: 0.5, curve: 10 }), hub ? at(rod(hub, w * 1.7, { axis: 'x', bore, seg: 20 }), 0, 0, 0) : null);
}

/** Turbo wheels: a hub with bent blades, its inlet towards -x. @param {number} r the big end's radius @param {number} blades @param {number} S */
export function turboWheel(r, blades, S) {
  const L = r * 0.92;
  const hub = turn([[0, -L * 0.62], [r * 0.16, -L * 0.6], [r * 0.19, -L * 0.3], [r * 0.26, 0], [r * 0.45, L * 0.2], [r * 0.96, L * 0.3], [r * 0.96, L * 0.36], [r * 0.3, L * 0.42], [0, L * 0.42]], 26, 'x');
  const blade = (/** @type {number} */ a0, /** @type {number} */ from) => {
    const pos = []; const idx = []; const n = 7;
    for (const side of [0, 1]) for (let i = 0; i <= n; i += 1) {
      const t = from + ((1 - from) * i) / n; const a = a0 + (1 - t) ** 2 * 0.75 + side * (0.9 * S) / r;
      const hx = -L * 0.55 + L * 0.83 * t; const hr = r * (0.18 + 0.78 * t ** 2.6);
      const tr = r * (0.7 + 0.3 * t ** 3); const tx = Math.min(hx, -L * 0.55 + L * 0.66 * t);
      pos.push(hx, Math.cos(a) * hr, Math.sin(a) * hr, tx, Math.cos(a) * tr, Math.sin(a) * tr);
    }
    const m = (n + 1) * 2;
    for (let i = 0; i < n; i += 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, m + a, m + a + 2, m + a + 1, m + a + 1, m + a + 2, m + a + 3); idx.push(a + 1, m + a + 1, a + 3, m + a + 1, m + a + 3, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  return join(hub, Array.from({ length: blades }, (_, i) => [blade((i / blades) * Math.PI * 2, 0), blade(((i + 0.5) / blades) * Math.PI * 2, 0.35)]));
}

