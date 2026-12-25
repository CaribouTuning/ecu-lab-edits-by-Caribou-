/**
 * The engine on the bench in 3D, every part of it, running and coming apart. One crank angle
 * places everything that moves; one slider takes it to pieces in the order you would.
 *
 * Built in millimetres from the plan, kept in metres. Repeated parts are instanced and every
 * finish is one shared material, so the whole engine is a few dozen draws.
 */

import { world as W } from '../../tokens.js';
import { THREE } from '../gfx.js';
import { arc, crankcase, halfCase, head, headBoltsAt, headGasket, holesAt, jug, mainCap, oilPan, portsAt, rail, ribsAt, shell, sump, valveCover } from './castings.js';
import { bucket, camCap, camCore, connectingRod, crankshaft, finger, lashAdjuster, lobe, lobeOutline, piston, retainer, ringPack, rocker, rodCap, spring, springOf, turboWheel, valve, wheel, wristPin } from './movers.js';
import { alongLoop, bankFrame, camsOf, ends, exhaust, guides, intake, link, mouths, throttleBody, throttlePlate, timing, timingCover, turbo } from './piping.js';
import { RAD, cycleOf, sliderCrank, valveMotion } from './plan.js';
import { partsOf } from './parts.js';
import { makeSkins } from './skin.js';
import { at, block, bolt, join, outline, rod, setDetail, slab, sweep, tint, turn } from './solids.js';

const V3 = THREE.Vector3;
const M4 = THREE.Matrix4;
/** Metres in a millimetre. */
const MM = 0.001;

/** @typedef {import('./plan.js').Plan} Plan */
/** @typedef {[number, number]} P2 */
/** @typedef {import('three').Matrix4} Mat */
/**
 * @typedef {object} Node one mesh, or one instanced set
 * @property {string} id the part it belongs to
 * @property {import('three').InstancedMesh} mesh
 * @property {(i: number) => Mat} home where each sits, assembled and still
 * @property {((i: number, m: Mat) => void)|null} move its motion now: changes `m` from its home
 * @property {(i: number) => import('three').Vector3} out how far it comes away, engine frame, mm
 * @property {[number, number]} when the stretch of the slider it comes away over
 * @property {boolean} shellPart a casting or cover: cut and seen through
 * @property {boolean|'side'} cut whether the section view cuts it: a casting, or something bolted to the side of one
 * @property {boolean} inner hidden inside the engine while it is whole
 * @property {string} finish @property {string} system
 */

const ease = (/** @type {number} */ t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const rx = (/** @type {number} */ a) => new M4().makeRotationX(a);
const tr = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => new M4().makeTranslation(x, y, z);

/**
 * @param {Plan} p
 * @param {{detail?: number}} [o] how finely it is drawn: under 1 for a phone
 */
export function makeTeardown(p, { detail = 1 } = {}) {
  setDetail(detail);
  const { S } = p; const g = /** @type {any} */ (p.gear);
  const group = new THREE.Group();
  const skins = makeSkins();
  /** @type {Node[]} */
  const nodes = [];
  const systems = new Map(partsOf(p).map((q) => [q.id, q.system]));
  const frames = p.banks.map((_, b) => bankFrame(p, b));
  const spin = frames.map((m) => new M4().extractRotation(m));
  const H = p.kind === 'H'; const ohv = g.type === 'pushrod';
  const e = ends(p);

  // ---- the state every motion reads ----
  let phi = 0; let motion = p.motion; let gate = 0; let chainRun = 0; let shaftTurn = 0; let vvelAngle = 0;
  /** @type {boolean[]} */
  let shut = p.cyls.map(() => false);
  /** A valve's lift now. */
  const liftOf = (/** @type {import('./plan.js').Cyl} */ c, /** @type {'in'|'ex'} */ side) => (shut[c.n - 1] ? 0 : (side === 'in' ? motion.intake : motion.exhaust)(cycleOf(c, phi)));

  /** A place in a bank's frame as an offset in the engine's. */
  const outBank = (/** @type {number} */ b, /** @type {number} */ x, /** @type {number} */ u, /** @type {number} */ w) => new V3(x * p.banks[b].flip, u * S, w * S).applyMatrix4(spin[b]);
  const out = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => new V3(x * S, y * S, z * S);

  /**
   * @param {string} id @param {string} finish @param {import('three').BufferGeometry} geo
   * @param {{homes?: Mat[], move?: Node['move'], out?: import('three').Vector3|((i: number) => import('three').Vector3), when: [number, number], shell?: boolean, side?: boolean, inner?: boolean}} o
   */
  const add = (id, finish, geo, { homes = [new M4()], move = null, out: away = new V3(), when, shell: shellPart = false, side = false, inner = false }) => {
    if (!systems.has(id)) throw new Error(`${id} is drawn but not in the part list`);
    if (!geo.attributes.color) tint(geo, 1);
    geo.scale(MM, MM, MM);
    const mesh = new THREE.InstancedMesh(geo, skins.get(finish, side ? 'side' : shellPart), homes.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.userData.part = id;
    group.add(mesh);
    nodes.push({ id, mesh, home: (i) => homes[i], move, out: typeof away === 'function' ? away : () => away, when, shellPart, cut: side ? 'side' : shellPart, inner, finish, system: systems.get(id) ?? 'block' });
    return mesh;
  };

  // ---- how far each layer comes away, mm on a 90 mm bore ----
  const s1 = 1 / S;
  const PIST = H ? 78 : (p.deck + p.crank + p.journal.rod / 2) * s1 + 14; // clear of the bores
  const BLOCK = H ? (p.crank + p.rod * 0.62) * s1 + 66 : 0;
  const GASK = H ? BLOCK + 38 : PIST + 34;
  const HEAD = GASK + (ohv ? 158 : 132); const VALV = GASK + 26;
  const above = HEAD;
  const perBankHomes = frames.map((m) => m.clone());
  const bankOut = (/** @type {number} */ u) => (/** @type {number} */ i) => outBank(i, 0, u, 0);

  // ---- block ----
  add('block', p.iron ? 'iron' : 'cast', H ? join(jug(p), halfCase(p, -p.banks[0].flip * p.banks[0].x)) : jug(p), { homes: perBankHomes, out: bankOut(BLOCK), when: [0.5, 0.86], shell: true });
  if (!H) add('block', p.iron ? 'iron' : 'cast', crankcase(p), { when: [0, 1], shell: true });
  /** A cylinder's own frame: its bank's, moved along to its bore. */
  const bores = p.cyls.map((c) => frames[c.bank].clone().multiply(tr(p.banks[c.bank].flip * (c.x - p.banks[c.bank].x), 0, 0)));
  const cylOut = (/** @type {number} */ u, x = 0) => (/** @type {number} */ i) => outBank(p.cyls[i].bank, x, u, 0);
  if (p.liners) {
    const h = p.deck - p.jugFoot - 3 * S;
    add('liners', 'forged', at(rod(p.bore / 2 + 3 * S, h, { bore: p.bore / 2 + 0.05, seg: 36, edge: 0.5 }), 0, p.deck - 0.4 - h / 2, 0), { homes: bores, out: cylOut(BLOCK), when: [0.5, 0.86], shell: true, inner: true });
  }
  const mainsAt = p.mainAt.map((x) => tr(x, 0, 0));
  if (!H) add('mainCaps', 'iron', mainCap(p), { homes: mainsAt, out: out(0, -296, 0), when: [0.66, 0.86], inner: true });

  // ---- the rotating assembly ----
  const CRANK = H ? 0 : -168;
  const turnBy = (/** @type {number} */ k) => (/** @type {number} */ _i, /** @type {Mat} */ m) => { m.multiply(rx(phi * RAD * k)); };
  add('crank', 'forged', crankshaft(p), { move: turnBy(1), out: out(0, CRANK, 0), when: [0.7, 0.92], inner: true });
  const half = shell(p.journal.main / 2, p.mainW * 0.86);
  add('mainShells', 'bearing', half, { homes: [...mainsAt.map((m) => (H ? m.clone().multiply(rx(p.banks[0].lean * RAD)) : m.clone())), ...mainsAt.map((m) => m.clone().multiply(rx(H ? p.banks[1].lean * RAD : Math.PI)))],
    out: (i) => (H ? outBank(i < p.mains ? 0 : 1, 0, 62, 0) : out(0, i < p.mains ? -34 : -262, 0)), when: [0.72, 0.94], inner: true });
  /** The rod's frame now: its big end on its crankpin, leaning. */
  const rodMove = (/** @type {number} */ i, /** @type {Mat} */ m, u = 0) => {
    const c = p.cyls[i % p.count]; const k = p.banks[c.bank].flip; const q = sliderCrank(p.crank, p.rod, phi - c.fires);
    m.multiply(tr(0, q.u, q.w * k)).multiply(rx(q.tilt * k)); if (u) m.multiply(tr(0, u * S, 0));
  };
  const apart = () => ease((amount - 0.84) / 0.16);
  let amount = 0;
  const pistonsWhen = /** @type {[number, number]} */ ([0.56, 0.84]);
  add('rods', 'forged', connectingRod(p), { homes: bores, move: rodMove, out: cylOut(PIST), when: pistonsWhen, inner: true });
  add('rodCaps', 'forged', rodCap(p), { homes: bores, move: (i, m) => rodMove(i, m, -(H ? 24 : 38) * apart()), out: cylOut(PIST), when: pistonsWhen, inner: true });
  add('rodShells', 'bearing', shell(p.journal.rod / 2, p.rodW * 0.74), { homes: [...bores, ...bores], move: (i, m) => { const low = i >= p.count; rodMove(i, m, (low ? (H ? -14 : -25) : (H ? -6 : -11)) * apart()); if (low) m.multiply(rx(Math.PI)); }, out: (i) => cylOut(PIST)(i % p.count), when: pistonsWhen, inner: true });
  const pistonMove = (/** @type {number} */ i, /** @type {Mat} */ m, u = 0, x = 0) => { m.multiply(tr(x * S, sliderCrank(p.crank, p.rod, phi - p.cyls[i].fires).pin + u * S, 0)); };
  const OPEN = H ? 0.45 : 1;
  add('pistons', 'alloy', piston(p), { homes: bores, move: (i, m) => pistonMove(i, m, 24 * OPEN * apart()), out: cylOut(PIST), when: pistonsWhen, inner: true });
  add('rings', 'dark', ringPack(p), { homes: bores, move: (i, m) => pistonMove(i, m, 52 * OPEN * apart()), out: cylOut(PIST), when: pistonsWhen, inner: true });
  add('pins', 'machined', wristPin(p), { homes: bores, move: (i, m) => pistonMove(i, m, 12 * OPEN * apart(), 0), out: cylOut(PIST), when: pistonsWhen, inner: true });
  if (p.balance) {
    const L = p.span + p.bore * 0.6;
    const shaft = join(rod(9 * S, L, { axis: 'x' }), [-1, 1].map((k) => slab(outline([...arc(21 * S, Math.PI, Math.PI * 2, 14), [9 * S, 4 * S], [-9 * S, 4 * S]]), 'x', k * L * 0.26 - L * 0.17, k * L * 0.26 + L * 0.17)));
    add('balance', 'dark', shaft, { homes: [-1, 1].map((k) => tr(0, 34 * S, k * (p.crank + 44 * S))), move: (i, m) => { m.multiply(rx((i ? 1 : -1) * 2 * phi * RAD)); }, out: (i) => out(0, 0, (i ? 1 : -1) * 150), when: [0.5, 0.72], inner: true });
  }
  const back = e.back + (p.driveEnd === 'rear' ? 46 : 14) * S; const fr = 132 * Math.sqrt(S);
  add('flywheel', 'dark', join(turn([[0, 0], [22 * S, 0], [26 * S, 5 * S], [fr * 0.62, 5 * S], [fr * 0.66, 0], [fr - 8 * S, 0], [fr - 8 * S, 20 * S], [fr * 0.6, 20 * S], [fr * 0.56, 14 * S], [40 * S, 14 * S], [36 * S, 10 * S], [0, 10 * S]], 48, 'x'),
    tint(at(wheel(fr - 3 * S, 90, 10 * S, { bore: fr - 9 * S, tooth: 4 * S }), 11 * S, 0, 0), 1.3), Array.from({ length: 8 }, (_, i) => tint(at(bolt(9 * S, 8 * S).rotateZ(-Math.PI / 2), 10 * S, Math.cos(i * Math.PI / 4) * 30 * S, Math.sin(i * Math.PI / 4) * 30 * S), 1.6))),
  { homes: [tr(back, 0, 0)], move: turnBy(1), out: out(p.driveEnd === 'rear' ? 400 : 230, 0, 0), when: [0.3, 0.6] });

  // ---- lubrication ----
  add('pan', 'cast', oilPan(p), { out: out(0, H ? -190 : -450, 0), when: [0.5, 0.72], shell: true });
  const sp = sump(p); const front = e.front;
  add('pickup', 'dark', join(turn([[0, 0], [21 * S, 0], [23 * S, 3 * S], [20 * S, 13 * S], [8 * S, 19 * S], [0, 19 * S]], 26).translate(sp.x, sp.y + 7 * S, 0),
    sweep([new V3(sp.x, sp.y + 22 * S, 0), new V3(sp.x - 14 * S, sp.tray + 5 * S, 0), new V3(sp.x - 90 * S, sp.tray + 12 * S, 0), new V3(front + 40 * S, sp.tray + 12 * S, 0), new V3(front + 14 * S, sp.tray + 30 * S, 0)], 8 * S, { seg: 12, round: 26, wall: 1.6 * S })),
  { out: out(0, H ? -110 : -352, 0), when: [0.55, 0.76], inner: true });
  const t = timing(p); const frontDrive = p.driveEnd !== 'rear';
  const pumpX = front - (frontDrive ? t.depth * 0.8 : 9 * S);
  add('oilPump', 'cast', join(rod(45 * S, 9 * S, { axis: 'x', bore: 17.5 * S, seg: 30 }), at(wheel(31 * S, 9, 5 * S, { bore: 22 * S, tooth: 7 * S }), -6 * S, 0, 0), tint(at(wheel(22 * S, 8, 6 * S, { bore: 17 * S, tooth: 6 * S }), -6 * S, 2 * S, 0), 0.6), at(block(8 * S, 30 * S, 20 * S, 4), 0, -45 * S, 0)),
    { homes: [tr(pumpX, 0, 0)], out: out(frontDrive ? -250 : -150, H ? 0 : -60, 0), when: [0.4, 0.62], inner: true });
  const rl = rail(p); const fz = H ? rl.half * 0.4 : rl.half + 10 * S; const fy = H ? rl.y - 8 * S : rl.y + 26 * S;
  add('filter', 'cover', turn([[0, 0], [30 * S, 0], [35 * S, 3 * S], [37 * S, 8 * S], [37 * S, 62 * S], [33 * S, 72 * S], [18 * S, 75 * S], [0, 75 * S]], 24), { homes: [H ? tr(front + 34 * S, fy, fz).multiply(rx(Math.PI)) : tr(front + 58 * S, fy, fz).multiply(rx(Math.PI * 0.6))], out: H ? out(0, -120, 40) : out(0, -90, 150), side: true, when: [0.05, 0.3] });

  // ---- the top end ----
  add('gasket', 'machined', headGasket(p), { homes: perBankHomes, out: bankOut(GASK), side: true, when: [0.46, 0.74] });
  add('head', p.ironHead ? 'iron' : 'cast', head(p), { homes: perBankHomes, out: bankOut(HEAD), when: [0.42, 0.7], shell: true });
  const boltLen = 128 * S; const boltU = p.deck + 46 * S;
  add('headBolts', 'dark', join(bolt(11 * S, boltLen), rod(11 * S, 2 * S, { bore: 5 * S, seg: 14 })), { homes: frames.flatMap((f) => headBoltsAt(p).map(([x, w]) => f.clone().multiply(tr(x * 0.985, boltU, Math.sign(w) * (p.jugHalf - 6.5 * S))))), out: (i) => outBank(Math.floor(i / ((p.perBank + 1) * 2)), 0, above + 58, 0), side: true, when: [0.34, 0.6], inner: true });
  const coverU = above + (ohv ? 232 : g.type === 'rocker' ? 190 : 226);
  add('covers', 'cover', valveCover(p), { homes: perBankHomes, out: bankOut(coverU), when: [0.1, 0.44], shell: true });

  // ---- valves ----
  /** Every valve of one side: its cylinder and its place across the bore. */
  const valvesOf = (/** @type {'in'|'ex'} */ side) => p.cyls.flatMap((c, i) => p.valves[side].xs.map((x) => ({ c, i, x, side })));
  const allValves = [...valvesOf('in'), ...valvesOf('ex')];
  /** The frame of a valve, its face at the origin and its stem up +y. */
  const stemHome = (/** @type {(typeof allValves)[0]} */ v) => { const q = p.valves[v.side]; return bores[v.i].clone().multiply(tr(v.x, q.u, q.w)).multiply(rx(q.lean * RAD)); };
  const outV = (/** @type {typeof allValves} */ list, /** @type {number} */ u) => (/** @type {number} */ i) => outBank(list[i].c.bank, 0, u, 0);
  for (const side of /** @type {('in'|'ex')[]} */ (['in', 'ex'])) {
    const q = p.valves[side]; const list = valvesOf(side);
    add(side === 'in' ? 'intakeValves' : 'exhaustValves', side === 'in' ? 'machined' : 'dark', valve(q.dia, q.stem, p.vLen, side === 'ex'), { homes: list.map(stemHome), move: (i, m) => { m.multiply(tr(0, -liftOf(list[i].c, side), 0)); }, out: outV(list, VALV), when: [0.5, 0.78], inner: true });
  }
  const spr = springOf(p); const vHomes = allValves.map(stemHome);
  const SPR = above + (ohv ? 40 : 34);
  add('springs', 'forged', spring(p), { homes: vHomes.map((m) => m.clone().multiply(tr(0, spr.seat, 0))), move: (i, m) => { m.scale(new V3(1, 1 - liftOf(allValves[i].c, allValves[i].side) / spr.free, 1)); }, out: outV(allValves, SPR), when: [0.38, 0.66], inner: true });
  add('retainers', 'machined', retainer(p), { homes: vHomes.map((m) => m.clone().multiply(tr(0, spr.top, 0))), move: (i, m) => { m.multiply(tr(0, -liftOf(allValves[i].c, allValves[i].side), 0)); }, out: outV(allValves, SPR + 24), when: [0.37, 0.64], inner: true });

  // ---- followers ----
  const FOL = SPR + 46;
  /** Where a rocker or finger sits: its pivot in the bank's frame. */
  const atPoint = (/** @type {(typeof allValves)[0]} */ v, /** @type {number[]} */ q) => bores[v.i].clone().multiply(tr(v.x, q[0], q[1]));
  if (g.type === 'bucket') {
    const top = p.vLen + 4 * S;
    add('followers', 'machined', bucket(g.bucketR, S, p.bucketSwitch), { homes: vHomes.map((m) => m.clone().multiply(tr(0, top, 0))), move: (i, m) => { m.multiply(tr(0, -liftOf(allValves[i].c, allValves[i].side), 0)); }, out: outV(allValves, FOL), when: [0.32, 0.6], inner: true });
  } else if (g.type === 'finger') {
    // Built with the valve's end out along +z: turned round for the exhaust side, whose pivots are on the other side of the valves.
    const homes = allValves.map((v, i) => { const s = v.side === 'in' ? 1 : -1; return vHomes[i].clone().multiply(tr(0, p.vLen - 3 * S, s * g.pivot)).multiply(new M4().makeRotationY(s > 0 ? Math.PI : 0)); });
    add('followers', 'machined', finger(p), { homes, move: (i, m) => { m.multiply(rx(liftOf(allValves[i].c, allValves[i].side) / g.pivot)); }, out: outV(allValves, FOL), when: [0.32, 0.6], inner: true });
    add('lash', 'dark', lashAdjuster(S), { homes: homes.map((m) => m.clone()), out: outV(allValves, FOL - 14), when: [0.34, 0.62], inner: true });
  } else if (ohv) {
    const lifterU = g.camU + g.base + g.roll; const rollerDown = g.roll;
    // The lifters stand in line with the bores, over the cam.
    const camSide = g.camW;
    const homes = allValves.map((v) => bores[v.i].clone().multiply(tr(v.x, lifterU, camSide)));
    const up = (/** @type {number} */ i) => liftOf(allValves[i].c, allValves[i].side) / g.ratio;
    const roller = p.follower === 'roller';
    add('lifters', 'machined', join(turn([[0, (roller ? 7 : -rollerDown) * S / (roller ? 1 : S)], [10.4 * S, (roller ? 7 : -rollerDown) * S / (roller ? 1 : S)], [10.7 * S, 12 * S], [10.7 * S, g.lifterLen - 1], [9.6 * S, g.lifterLen], [5 * S, g.lifterLen], [4 * S, g.lifterLen - 3 * S], [0, g.lifterLen - 3 * S]], 20),
      roller ? [tint(rod(g.roll, 10 * S, { axis: 'x', seg: 22 }), 1.4), [-1, 1].map((k) => at(block(3 * S, 20 * S, 11 * S, 1), k * 7 * S, 3 * S, 0))] : null),
    { homes, move: (i, m) => { m.multiply(tr(0, up(i), 0)); }, out: outV(allValves, above - 60), when: [0.36, 0.66], inner: true });
    const cupOf = (/** @type {(typeof allValves)[0]} */ v) => g[v.side].cup;
    const from = [lifterU + g.lifterLen - 3 * S, camSide];
    // Intake and exhaust rods may differ in length: one tube, stretched to each.
    add('pushrods', 'forged', join(rod(4 * S, 1, { seg: 12, edge: 0.004 })), { homes: allValves.map((v) => { const c = cupOf(v); const d = [c[0] - from[0], c[1] - from[1]]; return bores[v.i].clone().multiply(tr(v.x, (c[0] + from[0]) / 2, (c[1] + from[1]) / 2)).multiply(rx(Math.atan2(d[1], d[0]))).scale(new V3(1, Math.hypot(d[0], d[1]), 1)); }), move: (i, m) => { const c = cupOf(allValves[i]); m.multiply(tr(0, up(i) / Math.hypot(c[0] - from[0], c[1] - from[1]), 0)); }, out: outV(allValves, above + 122), when: [0.3, 0.58], inner: true });
    const k = g.side;
    add('rockers', 'alloy', rocker(S, [k * g.arm, -S], [-k * g.arm * g.ratio, -7 * S], 11 * S, false), { homes: allValves.map((v) => atPoint(v, g[v.side].fulcrum)), move: (i, m) => { m.multiply(rx((k * -liftOf(allValves[i].c, allValves[i].side)) / (g.arm * g.ratio))); }, out: outV(allValves, above + 158), when: [0.24, 0.52], inner: true });
  } else {
    // One cam, a rocker to each side: a geometry a side, since they face opposite ways.
    const w = 9 * S;
    for (const side of /** @type {('in'|'ex')[]} */ (['in', 'ex'])) {
      const q = g[side]; const list = valvesOf(side); const arm = Math.abs(q.tip[1] - q.fulcrum[1]);
      add('rockers', 'alloy', rocker(S, [q.roller[1] - q.fulcrum[1], q.roller[0] - q.fulcrum[0]], [q.tip[1] - q.fulcrum[1], q.tip[0] - q.fulcrum[0]], w, true), { homes: list.map((v) => atPoint(v, q.fulcrum)), move: (i, m) => { m.multiply(rx((Math.sign(q.tip[1]) * liftOf(list[i].c, side)) / arm)); }, out: outV(list, above + 108), when: [0.22, 0.5], inner: true });
    }
  }

  // ---- camshafts ----
  const cams = camsOf(p); const journals = ribsAt(p);
  const camOut = SPR + (ohv ? 0 : 84);
  const lobeOf = (/** @type {'in'|'ex'} */ side, /** @type {number} */ ratio, /** @type {number} */ roll, mo = p.motion) => lobeOutline({ max: side === 'in' ? mo.inMax : mo.exMax, seatDeg: side === 'in' ? mo.inSeatDeg : mo.exSeatDeg, ramp: side === 'in' ? mo.inRamp : mo.exRamp, base: g.base, roll, ratio });
  /** The lobe a step cam also carries, at its own small setting. */
  const small = p.steps ? valveMotion(p.cfg, { lift: 0 }) : null;
  const camGap = 10.5 * S; // between a sleeve's two profiles
  /** How far a cam has turned: half the crank's angle, and whatever its phaser has moved it. */
  const camTurn = (/** @type {'in'|'ex'|'both'} */ side, k = 1) => k * (phi / 2 + (side === 'in' ? p.motion.inCentre - motion.inCentre : side === 'ex' ? p.motion.exCentre - motion.exCentre : 0) / 2) * RAD;
  const driveX = (/** @type {number} */ i) => t.loops[Math.min(i, t.loops.length - 1)].x;
  if (ohv) {
    const L0 = p.mainAt[0] - p.mainW / 2; const L1 = -L0; const pieces = [camCore(p, p.mainAt, Math.min(L0, driveX(0)), Math.max(L1, driveX(0)), 14 * S)];
    for (const v of allValves) {
      const pts = lobeOf(v.side, g.ratio, p.follower === 'roller' ? g.roll : 0); const centre = v.side === 'in' ? p.motion.inCentre : p.motion.exCentre;
      const x = new V3().setFromMatrixPosition(bores[v.i].clone().multiply(tr(v.x, 0, 0))).x;
      pieces.push(lobe(pts, x, 11 * S, p.banks[v.c.bank].lean - (v.c.fires + centre) / 2));
    }
    add('cams', 'forged', join(pieces), { homes: [tr(0, g.camY, g.camZ)], move: (_i, m) => { m.multiply(rx(camTurn('in'))); }, out: out(t.dir * (p.len * s1 + 120), 0, 0), when: [0.5, 0.82], inner: true });
  } else {
    cams.forEach((c) => {
      const f = p.banks[c.b].flip; const place = frames[c.b].clone().multiply(tr(0, c.u, c.w));
      const dx = f * (driveX(p.banks.length > 1 ? c.b : 0) - p.banks[c.b].x); const L = p.len / 2 - 8 * S;
      const mine = p.cyls.filter((q) => q.bank === c.b);
      const vvel = p.vvel && c.side === 'in';
      const slides = p.sleeves === c.side;
      const pieces = [camCore(p, journals, Math.min(-L, dx), Math.max(L, dx))]; const sleeve = [];
      for (const q of mine) {
        const x0 = f * (q.x - p.banks[c.b].x);
        for (const side of /** @type {('in'|'ex')[]} */ (c.side === 'both' ? ['in', 'ex'] : [c.side])) {
          const centre = side === 'in' ? p.motion.inCentre : p.motion.exCentre;
          // From the cam to what it pushes: straight down the stem, or up at a rocker's roller.
          const towards = g.type === 'rocker' ? Math.atan2(g[side].roller[1] - c.w, g[side].roller[0] - c.u) / RAD : 180 + p.valves[side].lean;
          const nose = (/** @type {number} */ mid) => towards - (f * (q.fires + mid)) / 2;
          if (vvel) { pieces.push(tint(at(rod(17 * S, 12 * S, { axis: 'x', seg: 28 }), 0, 6 * S, 0).rotateX(nose(centre) * RAD).translate(x0, 0, 0), 1.4)); continue; }
          const pts = lobeOf(side, g.ratio ?? 1, g.type === 'finger' || g.type === 'rocker' ? g.roll : 0);
          for (const vx of p.valves[side].xs) {
            const x = x0 + vx;
            if (slides && small) {
              const low = lobeOf(side, g.ratio ?? 1, g.type === 'finger' ? g.roll : 0, small);
              sleeve.push(lobe(pts, x, 8.5 * S, nose(centre)), lobe(low, x + camGap, 8.5 * S, nose(small.exCentre)));
            } else if (p.deac && q.shuts) sleeve.push(lobe(pts, x, 8.5 * S, nose(centre)), tint(at(rod(g.base, 8.5 * S, { axis: 'x', seg: 28 }), x + camGap, 0, 0), 1.3));
            else if (p.bucketSwitch && side === 'in' && small) {
              const low = lobeOf('in', 1, 0, small);
              pieces.push(lobe(pts, x - 7.6 * S, 5.4 * S, nose(centre)), lobe(pts, x + 7.6 * S, 5.4 * S, nose(centre)), lobe(low, x, 7 * S, nose(small.inCentre)));
            } else pieces.push(lobe(pts, x, (g.type === 'bucket' ? 13 : 8.5) * S, nose(centre)));
          }
        }
      }
      const id = vvel ? 'vvelDrive' : c.side === 'both' ? 'cams' : c.side === 'in' ? 'camsIn' : 'camsEx';
      const o = /** @type {const} */ ({ homes: [place], out: outBank(c.b, 0, camOut, 0), when: [0.26, 0.54], inner: true });
      add(id, 'forged', join(pieces), { ...o, homes: [place.clone()], when: [0.26, 0.54], move: (_i, m) => { m.multiply(rx(camTurn(c.side, f))); } });
      if (sleeve.length) {
        add(p.deac ? 'deac' : id, 'forged', join(sleeve), { ...o, homes: [place.clone()], when: [0.26, 0.54], move: (_i, m) => { m.multiply(tr(-camGap * slide, 0, 0)).multiply(rx(camTurn(c.side, f))); } });
      }
    });
    const lowest = camOut + 44;
    if (systems.has('camCaps')) add('camCaps', 'alloy', camCap(p), { homes: cams.flatMap((c) => journals.map((x) => frames[c.b].clone().multiply(tr(x, c.u, c.w)))), out: (i) => outBank(cams[Math.floor(i / journals.length)].b, 0, lowest, 0), when: [0.24, 0.5], inner: true });
  }
  let slide = 0;
  if (p.vvel) {
    // Nissan's VVEL: the drive shaft's eccentric rocks a link, the link an arm on the control
    // shaft, and the arm the output cams, which swing over the buckets.
    const list = valvesOf('in'); const [cu, cw] = g.in.cam; const lean = p.valves.in.lean * RAD;
    // The output cam's nose is the lobe's own flank, swung on by as much as the lift needs.
    const nose = lobeOutline({ max: 12.5, seatDeg: 300, ramp: {}, base: g.base });
    const swing = () => Math.PI * 0.5;
    const tall = (/** @type {number} */ want) => { let lo = 0; let hi = Math.PI * 0.5; for (let i = 0; i < 18; i += 1) { const a = (lo + hi) / 2; const share = Math.max(0, Math.sin((Math.PI * (0.5 - (2 * a) / RAD / 300)))) ** 1.4 * 12.5; if (share > want) lo = a; else hi = a; } return (lo + hi) / 2; };
    add('vvelCams', 'forged', lobe(nose, 0, 12 * S, 0), { homes: list.map((v) => bores[v.i].clone().multiply(tr(v.x, cu, cw))), move: (i, m) => { const l = liftOf(list[i].c, 'in'); m.multiply(rx(Math.PI + lean + (l > 0.02 ? tall(l) : swing()))); }, out: outV(list, camOut + 26), when: [0.25, 0.52], inner: true });
    const cs = [cu + 37 * S, cw - 15 * S];
    const arm = join(rod(12.5 * S, 11 * S, { axis: 'x', seg: 24 }), slab(outline([[-11 * S, 3 * S], [-29 * S, -8 * S], [-29 * S, -16 * S], [-20 * S, -17 * S], [0, -11 * S], [24 * S, -20 * S], [31 * S, -15 * S], [28 * S, -6 * S], [9 * S, 7 * S]], 3 * S), 'x', -5 * S, 5 * S));
    const L = p.len / 2 - 8 * S;
    const shaft = join(rod(7.5 * S, L * 2, { axis: 'x', seg: 18 }), holesAt(p).map((x) => tint(at(rod(11 * S, 9 * S, { axis: 'x', seg: 22 }), x + 12 * S, 3 * S, 0), 1.3)), holesAt(p).map((x) => at(arm.clone(), x, 0, 0)), tint(at(rod(21 * S, 46 * S, { axis: 'x', seg: 24 }), L + 24 * S, 0, 0), 0.5));
    arm.dispose();
    add('vvelControl', 'dark', shaft, { homes: frames.map((f) => f.clone().multiply(tr(0, cs[0], cs[1]))), move: (_i, m) => { m.multiply(rx(vvelAngle)); }, out: bankOut(camOut + 88), when: [0.2, 0.47], inner: true });
  }

  // ---- the timing drive ----
  const far = t.dir;
  const wheelsAt = t.cams.map((c) => ({ c, x: driveX(p.banks.length > 1 && c.b > 0 ? c.b : 0) }));
  const teeth = Math.max(28, Math.round((2 * Math.PI * t.camR) / (9.5 * S) / 2) * 2);
  add('camWheels', 'dark', join(wheel(t.camR, teeth, 7 * S, { bore: 6 * S, tooth: 4.6 * S, holes: p.vvtIn || p.vvtEx ? 0 : 5 }), tint(at(bolt(10 * S, 6 * S).rotateZ(far > 0 ? -Math.PI / 2 : Math.PI / 2), far * 5 * S, 0, 0), 1.6)), { homes: wheelsAt.map((w) => tr(w.x, w.c.y, w.c.z)), move: turnBy(0.5), out: out(far * 150, 0, 0), when: [0.2, 0.46], inner: true });
  const fitted = wheelsAt.filter((w) => (w.c.side === 'both' ? p.vvtIn : w.c.side === 'in' ? p.vvtIn : p.vvtEx));
  if (systems.has('phasers')) {
    const r = t.camR * 0.84;
    const vane = join(at(rod(r, 9 * S, { axis: 'x', bore: r * 0.86, seg: 36 }), 0, 0, 0), rod(r * 0.42, 9.6 * S, { axis: 'x', bore: 4 * S, seg: 24 }), Array.from({ length: 4 }, (_, i) => slab(outline([[-r * 0.09, r * 0.3], [r * 0.09, r * 0.3], [r * 0.12, r * 0.84], [-r * 0.12, r * 0.84]]), 'x', -4.6 * S, 4.6 * S).rotateX((i * Math.PI) / 2)), Array.from({ length: 4 }, (_, i) => tint(slab(outline([[-r * 0.2, r * 0.6], [r * 0.2, r * 0.6], [r * 0.26, r * 0.9], [-r * 0.26, r * 0.9]]), 'x', -4 * S, 4 * S), 0.6).rotateX((i * Math.PI) / 2 + 0.75)), at(rod(r * 0.96, 2 * S, { axis: 'x', bore: r * 0.38, seg: 32 }), -far * 4.4 * S, 0, 0));
    add('phasers', 'machined', vane, { homes: fitted.map((w) => tr(w.x + far * 9 * S, w.c.y, w.c.z)), move: (i, m) => { m.multiply(rx(camTurn(fitted[i].c.side === 'ex' ? 'ex' : 'in'))); }, out: out(far * 196, 0, 0), when: [0.18, 0.44], inner: true });
  }
  const runs = t.loops.map((l) => ({ ...alongLoop(l.pts), x: l.x })); const pitch = (p.drive === 'belt' ? 9.5 : 9.2) * S;
  /** @type {{l: number, s: number}[]} */
  const links = runs.flatMap((r, l) => { const n = Math.round(r.total / pitch); return Array.from({ length: n }, (_, i) => ({ l, s: (i * r.total) / n })); });
  const turnedBy = new M4();
  add('chain', p.drive === 'belt' ? 'rubber' : 'machined', link(p, pitch), { homes: links.map((k) => tr(runs[k.l].x, 0, 0)), move: (i, m) => { const [z, y, a] = runs[links[i].l].at(links[i].s - chainRun); m.multiply(turnedBy.makeTranslation(0, y, z)).multiply(rx(-a)); }, out: out(far * 212, 0, 0), when: [0.16, 0.44], inner: true });
  // The crank's own wheel turns with the crank but comes off with the chain.
  add('camWheels', 'dark', join(t.loops.map((l) => at(wheel(t.crankR, teeth / 2, 7 * S, { bore: 16.6 * S < t.crankR * 0.8 ? 16.6 * S : t.crankR * 0.7, tooth: 4.6 * S, hub: t.crankR * 0.9 }), l.x, 0, 0))), { move: turnBy(1), out: out(far * 150, 0, 0), when: [0.2, 0.46], inner: true });
  add('guides', 'plastic', guides(p, t), { out: out(far * 262, 0, 0), when: [0.14, 0.4], inner: true });
  add('timingCover', p.drive === 'belt' ? 'plastic' : 'cast', timingCover(p, t), { out: out(far * 322, 0, 0), when: [0.08, 0.36], shell: true });
  const nose = Math.min(front - (frontDrive ? t.depth + 6 * S : 16 * S), p.mainAt[0] - p.mainW / 2 - 50 * S); const dr = 74 * Math.sqrt(S);
  const grooves = (/** @type {number} */ r, /** @type {number} */ x) => /** @type {P2[]} */ (Array.from({ length: 6 }, (_, i) => /** @type {P2[]} */ ([[r, x + i * 3.6 * S], [r - 2.6 * S, x + (i + 0.5) * 3.6 * S]])).flat());
  add('damper', 'dark', join(turn([[17 * S, 0], [dr * 0.72, 0], [dr * 0.72, 5 * S], [dr * 0.8, 5 * S], [dr * 0.8, S], [dr - 1, S], ...grooves(dr, 3 * S), [dr, 25 * S], [dr * 0.8, 26 * S], [dr * 0.8, 9 * S], [dr * 0.72, 9 * S], [dr * 0.68, 14 * S], [30 * S, 16 * S], [30 * S, 34 * S], [17 * S, 34 * S], [17 * S, 0]], 44, 'x'),
    tint(at(rod(dr * 0.8, 20 * S, { axis: 'x', bore: dr * 0.75, seg: 40 }), 13 * S, 0, 0), 0.12), tint(at(bolt(20 * S, 10 * S).rotateZ(Math.PI / 2), S, 0, 0), 1.6)),
  { homes: [tr(nose - 34 * S, 0, 0)], move: turnBy(1), out: out(frontDrive ? -430 : -190, 0, 0), when: [0.02, 0.3] });
  const wpY = H ? 62 * S : ohv ? 0.7 * g.camY + 40 * S : p.deck * 0.52; const wpZ = H ? 96 * S : p.kind === 'V' ? 0 : -58 * S;
  const wpY1 = p.kind === 'V' ? Math.max(wpY, 128 * S) : wpY;
  add('waterPump', 'cast', join(turn([[0, 0], [38 * S, 0], [38 * S, 6 * S], [30 * S, 12 * S], [18 * S, 18 * S], [15 * S, 34 * S], [0, 34 * S]], 26, 'x').rotateY(Math.PI), at(sweep([new V3(-8 * S, 0, 20 * S), new V3(-10 * S, 10 * S, 48 * S), new V3(-22 * S, 16 * S, 66 * S)], 13 * S, { seg: 14, wall: 2.4 * S }), 0, 0, 0),
    tint(at(turn([[8 * S, 0], [40 * S, 0], ...grooves(42 * S, S), [42 * S, 23 * S], [39 * S, 23 * S], [37 * S, 6 * S], [8 * S, 5 * S], [8 * S, 0]], 32, 'x'), -44 * S, 0, 0), 0.42), Array.from({ length: 4 }, (_, i) => tint(at(bolt(6 * S, 4 * S).rotateZ(Math.PI / 2), -40 * S, Math.cos(i * Math.PI / 2) * 14 * S, Math.sin(i * Math.PI / 2) * 14 * S), 1.3))),
  { homes: [tr(front - (frontDrive ? t.depth + 4 * S : 1), wpY1, wpZ)], out: out(frontDrive ? -400 : -170, 0, p.kind === 'V' ? 0 : H ? 40 : -60), when: [0.03, 0.3] });

  // ---- fuel and spark ----
  const roofU = (/** @type {number} */ w) => p.deck + p.gasket + (p.inLine ? 9 * S : (p.bore / 2 - Math.abs(w)) * p.roof);
  /** Each plug: across the bore, along the crank, and its lean. */
  const plugSpots = ohv ? (p.plugs === 2 ? [-1, 1].map((k) => ({ x: k * p.bore * 0.2, w: 0, lean: -4 })) : [{ x: p.valves.ex.xs[0] * 0.1, w: -p.bore * 0.3, lean: -58 }]) : p.plugs === 2 ? [-1, 1].map((k) => ({ x: k * p.bore * 0.16, w: 0, lean: 0 })) : [{ x: 0, w: 0, lean: 0 }];
  const plugs = p.cyls.flatMap((c, i) => plugSpots.map((s) => ({ c, i, s })));
  const plugHome = (/** @type {(typeof plugs)[0]} */ q) => bores[q.i].clone().multiply(tr(q.s.x, roofU(q.s.w), q.s.w)).multiply(rx(q.s.lean * RAD));
  // Its electrodes at the origin, inside the chamber; its terminal up +y.
  const plug = join(turn([[0, -2.4 * S], [1.3 * S, -2.4 * S], [1.3 * S, S], [2.6 * S, 2 * S], [4.8 * S, 2 * S], [5 * S, 2.4 * S], [5 * S, 19 * S], [7 * S, 20 * S], [7 * S, 24 * S]], 16), turn([[7 * S, 24 * S], [8.8 * S, 24 * S], [8.8 * S, 33 * S], [7 * S, 34 * S], [6 * S, 35 * S]], 6),
    tint(turn([[6 * S, 35 * S], [5.4 * S, 38 * S], [5.2 * S, 58 * S], [3 * S, 60 * S]], 16), [2.6, 2.55, 2.4]), turn([[3 * S, 60 * S], [3 * S, 66 * S], [2 * S, 68 * S], [0, 68 * S]], 12), at(block(2.4 * S, 1.2 * S, 7 * S, 0.3), 0, -4.4 * S, -2 * S), at(block(2.4 * S, 6 * S, 1.2 * S, 0.3), 0, -1.6 * S, -5 * S));
  const plugOut = (/** @type {number} */ u) => (/** @type {number} */ i) => (ohv && p.plugs === 1 ? outBank(plugs[i].c.bank, 0, 0, -(u - coverU) * 1.2 - 40) : outBank(plugs[i].c.bank, 0, u, 0));
  add('plugs', 'machined', plug, { homes: plugs.map(plugHome), out: plugOut(coverU + 62), when: [0.06, 0.36], inner: true });
  if (ohv && p.plugs === 1) {
    // The plugs are out at the side under the manifold: a coil each on the rocker cover, and a lead down to it.
    const top = Math.max(g.in.fulcrum[0], g.ex.fulcrum[0]) + 26 * S; const w0 = (p.headIn - p.headEx) / 2 - 22 * S;
    const tip = (/** @type {number} */ v) => { const q = plugSpots[0]; const a = q.lean * RAD; return new V3(q.x, roofU(q.w) + Math.cos(a) * v * S, q.w + Math.sin(a) * v * S); };
    const coil = join(at(block(30 * S, 26 * S, 40 * S, 5), 0, top + 16 * S, w0), at(block(36 * S, 4 * S, 52 * S, 3), 0, top + 3 * S, w0), tint(at(block(20 * S, 14 * S, 12 * S, 2), 0, top + 16 * S, w0 + 25 * S), 0.6),
      sweep([tip(50), tip(74), tip(92).add(new V3(4 * S, 12 * S, 0)), new V3(8 * S, top - 24 * S, -p.headEx - 14 * S), new V3(4 * S, top + 14 * S, w0 - 34 * S), new V3(0, top + 16 * S, w0 - 18 * S)], (t) => (t < 0.22 ? 8 : 4) * S, { seg: 10, round: 26 }));
    add('coils', 'plastic', coil, { homes: bores.map((m) => m.clone()), out: cylOut(coverU + 70), when: [0, 0.3] });
  } else {
    const reach = ohv ? Math.max(g.in.fulcrum[0], g.ex.fulcrum[0]) + 30 * S - p.deck - p.gasket : p.headTopU - p.deck + 46 * S; // plug seat to the coil's flange, over the cover
    add('coils', 'plastic', join(turn([[0, 52 * S], [8.6 * S, 52 * S], [9.4 * S, 58 * S], [9.4 * S, reach - 4 * S], [0, reach - 4 * S]], 16), at(block(30 * S, 15 * S, 40 * S, 6), 0, reach + 4 * S, 3 * S), at(block(16 * S, 9 * S, 18 * S, 3), 0, reach + 6 * S, 28 * S), tint(at(bolt(5 * S, 8 * S), 0, reach + 12 * S, 14 * S), 9)),
      { homes: plugs.map(plugHome), out: plugOut(coverU + 132), when: [0, 0.3] });
  }
  const inPorts = mouths(p, 'in'); const pu = portsAt(p).in;
  /** Each injector's tip and the way it points back from it, in its bore's frame. */
  const aim = p.direct ? { u: roofU(p.bore * 0.4) + 1, w: p.bore * 0.41, lean: 62 } : { u: pu + 14 * S, w: p.headIn + 24 * S, lean: -16 };
  const injLen = 62 * S; const lineX = p.inLine ? p.valves.in.xs[0] * 0.8 : 0;
  const inj = join(turn([[0, 0], [2.4 * S, 0], [2.8 * S, S], [3 * S, 16 * S], [6.4 * S, 18 * S], [6.4 * S, 26 * S]], 14), tint(turn([[6.4 * S, 26 * S], [9 * S, 27 * S], [9 * S, 45 * S], [6 * S, 47 * S]], 16), 0.3), turn([[6 * S, 47 * S], [6 * S, injLen - 4 * S], [5 * S, injLen], [0, injLen]], 14), tint(at(block(9 * S, 12 * S, 15 * S, 2), 0, 38 * S, 11 * S), 0.28));
  const injHome = bores.map((m) => m.clone().multiply(tr(lineX, aim.u, aim.w)).multiply(rx(aim.lean * RAD)));
  const fuelOut = (/** @type {number} */ b, /** @type {number} */ k) => { const v = p.hotV || p.kind === 'I' ? outBank(b, 0, 60 * k, 130 * k) : H ? outBank(b, 0, 0, 170 * k) : outBank(b, 0, 60 * k, 0).add(out(0, 90 * k, 0)); return v; };
  add('injectors', 'alloy', inj, { homes: injHome, out: (i) => fuelOut(p.cyls[i].bank, 1.1), side: true, when: [0.08, 0.36], inner: p.direct });
  const tipU = aim.u + Math.cos(aim.lean * RAD) * injLen; const tipW = aim.w + Math.sin(aim.lean * RAD) * injLen; const railR = 9 * S; const railL = p.span / 2 + 24 * S;
  const railAt = [tipU + Math.cos(aim.lean * RAD) * railR * 0.7, tipW + Math.sin(aim.lean * RAD) * railR * 0.7];
  add('rail', p.direct ? 'stainless' : 'alloy', join(at(rod(railR, railL * 2, { axis: 'x', seg: 18 }), lineX, 0, 0), holesAt(p).map((x) => at(rod(8.6 * S, 12 * S, { seg: 14 }), 0, -5 * S, 0).rotateX(aim.lean * RAD).translate(x + lineX, 0, 0)), tint(at(rod(5 * S, 18 * S, { axis: 'x', seg: 12 }), lineX - railL - 8 * S, 0, 0), 1.3), holesAt(p).slice(1).map((x) => at(block(12 * S, 8 * S, 24 * S, 3), x - p.pitch / 2 + lineX, 0, 0))),
    { homes: frames.map((f) => f.clone().multiply(tr(0, railAt[0], railAt[1]))), out: (i) => fuelOut(i, 1.55), side: true, when: [0.04, 0.32] });
  if (p.direct) {
    const x = p.len / 2 - 20 * S; const camW = g.type === 'pushrod' || g.type === 'rocker' ? 0 : g.in.cam[1];
    add('hpfp', 'machined', join(turn([[0, 0], [11 * S, 0], [11 * S, 22 * S], [24 * S, 22 * S], [24 * S, 28 * S], [20 * S, 29 * S], [20 * S, 52 * S], [17 * S, 56 * S], [0, 56 * S]], 26), tint(at(block(20 * S, 14 * S, 22 * S, 3), 0, 42 * S, 26 * S), 0.35), tint(at(rod(4.6 * S, 20 * S, { axis: 'x', seg: 12 }), -26 * S, 42 * S, 0), 1.2)), { homes: [frames[0].clone().multiply(tr(p.banks[0].flip * x, p.headTopU + (g.base ?? 16) + 14 * S, camW))], out: outBank(0, 0, coverU + 78, 0), side: true, when: [0.04, 0.32] });
  }

  // ---- air and exhaust ----
  const air = intake(p); const gone = exhaust(p);
  const airOut = (/** @type {number} */ k) => (p.kind === 'I' ? outBank(0, 0, 40 * k, 270 * k) : p.hotV ? out(-60 * k, 300 * k, 0) : out(0, (H ? 330 : 440) * k, 0));
  add('intake', p.turbo || ohv ? 'cast' : 'alloy', air.geo, { out: p.hotV ? out(0, 0, 0) : airOut(1), when: [0.06, 0.34], shell: true });
  const toThrottle = air.plates.map((q) => new M4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, -1, 0), q.dir)).setPosition(q.pos));
  const plateR = air.plates[0].r; const throttleOut = p.individual ? airOut(0.55) : airOut(1).add(out(-90, 0, 0));
  if (p.hotV) throttleOut.set(-120 * S, 0, 0);
  add('throttles', 'machined', throttleBody(plateR, S), { homes: toThrottle, out: throttleOut, when: [0.04, 0.32], shell: true });
  add('throttles', 'bearing', throttlePlate(plateR, S), { homes: toThrottle.map((m) => m.clone()), move: (_i, m) => { m.multiply(rx((8 + gate * 80) * RAD)); }, out: throttleOut, side: true, when: [0.04, 0.32], inner: true });
  if (p.supercharger) {
    const top = new V3(0, Math.max(...inPorts.map((q) => q.pos.y)) + (p.kind === 'V' ? 178 : 190) * S, p.kind === 'I' ? p.headIn + 142 * S : 0); const L = p.span * 0.42 + 30 * S;
    const lobes = join([-1, 1].map((k) => { const R = 34 * S; return at(slab(outline(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; const r = R * (0.74 + 0.26 * Math.cos(3 * a + (k > 0 ? 0 : Math.PI))); return /** @type {P2} */ ([Math.cos(a) * r, Math.sin(a) * r]); })), 'x', -L * 0.94, L * 0.94), 0, 0, k * 26 * S); }));
    const body = outline([...arc(41 * S, Math.PI / 2, Math.PI * 1.5, 14, -26 * S, 0), ...arc(41 * S, -Math.PI / 2, Math.PI / 2, 14, 26 * S, 0)]); body.holes.push(new THREE.Path([...arc(36.5 * S, Math.PI / 2, Math.PI * 1.5, 14, -26 * S, 0), ...arc(36.5 * S, -Math.PI / 2, Math.PI / 2, 14, 26 * S, 0)].map(([x, y]) => new THREE.Vector2(x, y))));
    const lift = airOut(1).add(out(0, 170, 0));
    add('blower', 'cast', join(slab(body, 'x', -L, L), Array.from({ length: 7 }, (_, i) => at(block(5 * S, 8 * S, 96 * S, 2), -L * 0.84 + (i * L * 1.68) / 6, 42 * S, 0)), at(rod(36 * S, 22 * S, { axis: 'x', seg: 30 }), -L - 44 * S, 0, -26 * S), at(rod(20 * S, 40 * S, { axis: 'x', seg: 20 }), -L - 14 * S, 0, -26 * S)), { homes: [tr(top.x, top.y, top.z)], out: lift, when: [0.02, 0.28], shell: true });
    add('blower', 'machined', lobes, { homes: [tr(top.x, top.y, top.z)], out: lift, when: [0.02, 0.28], inner: true });
  }
  const gasOut = (/** @type {number} */ b, /** @type {number} */ k) => (p.hotV ? out(0, 240 * k, 0) : outBank(b, 0, H ? 60 * k : 0, -150 * k));
  gone.geos.forEach((geo, b) => add('exhaustManifold', p.headers ? 'stainless' : 'hot', geo, { out: gasOut(b, 1), when: [0.08, 0.36], shell: true }));
  if (p.turbo) {
    const u = turbo(p); const homes = gone.turbos.map((q) => tr(q.x, q.y, q.z));
    const away = (/** @type {number} */ dx) => (/** @type {number} */ i) => { const b = p.turbos > 1 && p.banks.length > 1 ? i % p.banks.length : 0; const v = p.kind !== 'I' && p.turbos === 1 && !p.hotV ? out(0, -240, 0) : p.hotV ? out(0, 330, 0) : gasOut(b, 1.9); return v.clone().add(out(dx, 0, 0)); };
    const when = /** @type {[number, number]} */ ([0.02, 0.3]); const spread = p.turbos > 1 && p.kind === 'I' ? 0.72 : 1;
    const set = (/** @type {number} */ dx) => ({ homes: homes.map((m) => m.clone()), out: away(dx * spread), when });
    add('turbine', 'hot', u.turbine, { ...set(66), shell: true });
    add('compressor', 'alloy', u.compressor, { ...set(-66), shell: true });
    add('chra', 'iron', u.centre, { ...set(0), shell: true });
    add('wastegate', 'stainless', u.gate, set(-20));
    const wheels = /** @type {Node['move']} */ ((_i, m) => { m.multiply(rx(shaftTurn)); });
    add('turboShaft', 'forged', join(at(turboWheel(u.Rt, 10, S).rotateY(Math.PI), u.c, 0, 0), at(rod(4.4 * S, u.c * 2 + 8 * S, { axis: 'x', seg: 14 }), 0, 0, 0)), { ...set(30), move: wheels, inner: true });
    add('compWheel', 'machined', at(turboWheel(u.R, 6, S), -u.c, 0, 0), { ...set(-32), move: wheels, inner: true });
  }

  // ---- fire: a glow in the chamber as the charge burns, and the spark ----
  const flame = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: W.engine.flash, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), p.count);
  const spark = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: W.engine.polished, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), plugs.length);
  for (const m of [flame, spark]) { m.frustumCulled = false; m.raycast = () => {}; m.renderOrder = 3; group.add(m); }
  const shade = new THREE.Color();

  // ---- drawing it ----
  const m = new M4(); const lastWhen = { amount: -1 };
  /** Put a node's pieces where they are now. @param {Node} n */
  const placeNode = (n) => {
    const k = ease((amount - n.when[0]) / (n.when[1] - n.when[0]));
    for (let i = 0; i < n.mesh.count; i += 1) {
      m.copy(n.home(i));
      n.move?.(i, m);
      const q = m.elements; const o = k ? n.out(i) : null;
      q[12] = (q[12] + (o ? o.x * k : 0)) * MM; q[13] = (q[13] + (o ? o.y * k : 0)) * MM; q[14] = (q[14] + (o ? o.z * k : 0)) * MM;
      n.mesh.setMatrixAt(i, m);
    }
    n.mesh.instanceMatrix.needsUpdate = true;
  };
  /** @type {{burned: (phi: number) => number, spark: number}|null} */
  let fire = null;
  const placeFire = () => {
    const k = ease((amount - pistonsWhen[0]) / (pistonsWhen[1] - pistonsWhen[0]));
    let any = false; let lit = false;
    p.cyls.forEach((c, i) => {
      const a = cycleOf(c, phi); const b = fire && !shut[i] && a > fire.spark && a < 500 ? fire.burned(a) : 0;
      const heat = b > 0.003 ? Math.min(1, b * 6) * Math.exp(-Math.max(0, a - 372) / 34) : 0;
      if (heat > 0.02) any = true;
      const pin = sliderCrank(p.crank, p.rod, phi - c.fires).pin + p.compH; const room = Math.max(3 * S, p.deck + 5 * S - pin); const r = p.bore * 0.47 * Math.min(1, b + 0.02) ** (1 / 3);
      m.copy(bores[i]).multiply(tr(0, pin + room * 0.5, 0)).scale(new V3(r, Math.min(room * 0.75, r), r).multiplyScalar(heat > 0.02 ? 1 : 0));
      const o = cylOut(PIST)(i); const q = m.elements; for (let j = 0; j < 12; j += 1) if (j % 4 !== 3) q[j] *= MM;
      q[12] = (q[12] + o.x * k) * MM; q[13] = (q[13] + o.y * k) * MM; q[14] = (q[14] + o.z * k) * MM;
      flame.setMatrixAt(i, m); flame.setColorAt(i, shade.setRGB(1, 0.35 + 0.65 * heat, 0.1 + 0.6 * heat).multiplyScalar(heat));
    });
    plugs.forEach((q, i) => {
      const a = cycleOf(q.c, phi); const on = !!fire && !shut[q.i] && a > fire.spark - 1 && a < fire.spark + 13; if (on) lit = true;
      m.copy(plugHome(q)).multiply(tr(0, -3.4 * S, 0)).scale(new V3(1, 1, 1).multiplyScalar(on ? 4.4 * S * MM : 0));
      const o = plugOut(coverU + 62)(i); const w = ease((amount - 0.06) / 0.3); const z = m.elements;
      z[12] = (z[12] + o.x * w) * MM; z[13] = (z[13] + o.y * w) * MM; z[14] = (z[14] + o.z * w) * MM;
      spark.setMatrixAt(i, m);
    });
    // Once the pistons are out there is no chamber left to burn in.
    flame.visible = any && fireShown && k === 0; spark.visible = lit && fireShown;
    flame.instanceMatrix.needsUpdate = true; spark.instanceMatrix.needsUpdate = true; if (flame.instanceColor) flame.instanceColor.needsUpdate = true;
  };
  let fireShown = true;
  /** @type {Set<string>|null} */
  let only = null;
  let view = /** @type {'solid'|'xray'|'section'} */ ('solid'); let picked = /** @type {string|null} */ (null);
  const cutter = new THREE.Plane();
  const dress = () => {
    // Whole and shut, nothing inside can be seen, so nothing inside is drawn.
    const closed = amount < 0.001 && view === 'solid' && !only;
    for (const n of nodes) {
      n.mesh.visible = (!only || only.has(n.system)) && !(closed && n.inner);
      n.mesh.material = skins.get(n.finish, n.cut, n.id === picked);
    }
    skins.ghost(view === 'xray');
    for (const n of nodes) n.mesh.renderOrder = view === 'xray' && n.shellPart ? 2 : 0;
    fireShown = !closed && (!only || only.has('rotating') || only.has('fuel'));
  };

  const api = {
    group, nodes, plan: p,
    /** What of the engine has to move this frame. @param {{phi?: number, amount?: number}} s @returns {boolean} whether anything did */
    set(s) {
      const spun = s.phi != null && s.phi !== phi; const slid = s.amount != null && s.amount !== lastWhen.amount;
      if (!spun && !slid) return false;
      if (spun) { let d = /** @type {number} */ (s.phi) - phi; if (d < -360) d += 720; if (d > 360) d -= 720; chainRun += d * RAD * t.crankR; shaftTurn += d * RAD * 7; phi = /** @type {number} */ (s.phi); }
      const was = amount;
      if (slid) { amount = lastWhen.amount = /** @type {number} */ (s.amount); if ((was < 0.001) !== (amount < 0.001)) dress(); }
      for (const n of nodes) if (n.mesh.visible && (slid || n.move)) placeNode(n);
      placeFire();
      return true;
    },
    /** Place every part afresh: after a filter or a view brings hidden ones back. */
    refresh() { for (const n of nodes) placeNode(n); placeFire(); },
    /** The cams' position and lift now, and the cylinders shut down. @param {ReturnType<typeof valveMotion>} now @param {{lift?: number|null, shut?: boolean, throttle?: number}} [o] */
    tune(now, { lift = null, shut: off = false, throttle = 1 } = {}) {
      motion = now; gate = throttle; shut = p.cyls.map((c) => off && c.shuts);
      slide = p.sleeves ? (lift === 0 ? 1 : 0) : off ? 1 : 0;
      if (p.vvel && p.liftRange) vvelAngle = (((lift ?? p.liftRange.max) - p.liftRange.min) / (p.liftRange.max - p.liftRange.min)) * 0.9;
      api.refresh();
    },
    /** @param {{burned: (phi: number) => number, spark: number}|null} f */
    burn(f) { fire = f; placeFire(); },
    /** @param {'solid'|'xray'|'section'} v @param {number} cyl the cylinder a V or a boxer is cut through */
    look(v, cyl) {
      view = v;
      if (v === 'section') {
        // An inline is cut the length of its bores; a V or a boxer across them, at the chosen cylinder.
        if (p.kind === 'I') cutter.set(new V3(0, 0, -1), 0); else cutter.set(new V3(1, 0, 0), -(p.cyls[cyl - 1].x) * MM);
        skins.cut(cutter.clone().applyMatrix4(group.matrixWorld));
      } else skins.cut(null);
      dress(); api.refresh();
    },
    /** @param {Set<string>|null} systemsShown */
    filter(systemsShown) { only = systemsShown; dress(); api.refresh(); },
    /** @param {string|null} id */
    pick(id) { picked = id; dress(); },
    /** The part under a ray. @param {import('three').Raycaster} ray @returns {{id: string, index: number}|null} */
    hit(ray) {
      for (const n of nodes) { n.mesh.boundingSphere = null; }
      const seen = ray.intersectObjects(nodes.filter((n) => n.mesh.visible && !(view === 'xray' && n.shellPart)).map((n) => n.mesh), false);
      const first = seen.find((h) => !(view === 'section' && h.object.userData.part && nodes.find((n) => n.mesh === h.object)?.cut && skins.planes[0]?.distanceToPoint(h.point) < 0));
      if (first) return { id: first.object.userData.part, index: first.instanceId ?? 0 };
      if (view !== 'xray') return null;
      const shellHit = ray.intersectObjects(nodes.filter((n) => n.mesh.visible && n.shellPart).map((n) => n.mesh), false)[0];
      return shellHit ? { id: shellHit.object.userData.part, index: shellHit.instanceId ?? 0 } : null;
    },
    /** Its box now, metres, in its own frame: what the camera has to hold. @returns {import('three').Box3} */
    box() {
      const b = new THREE.Box3(); const one = new THREE.Box3();
      for (const n of nodes) {
        if (!n.mesh.visible) continue;
        const geo = n.mesh.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
        for (let i = 0; i < n.mesh.count; i += 1) { n.mesh.getMatrixAt(i, m); b.union(one.copy(/** @type {import('three').Box3} */ (geo.boundingBox)).applyMatrix4(m)); }
      }
      return b;
    },
    /** The middle of a part now, metres. @param {string} id */
    centre(id) {
      const b = new THREE.Box3(); const one = new THREE.Box3();
      for (const n of nodes) if (n.id === id) { const geo = n.mesh.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); for (let i = 0; i < n.mesh.count; i += 1) { n.mesh.getMatrixAt(i, m); b.union(one.copy(/** @type {import('three').Box3} */ (geo.boundingBox)).applyMatrix4(m)); } }
      return b.isEmpty() ? null : b.getCenter(new V3());
    },
    stats() {
      let draws = 0; let tris = 0;
      for (const n of nodes) if (n.mesh.visible) { draws += 1; tris += ((n.mesh.geometry.index?.count ?? 0) / 3) * n.mesh.count; }
      return { draws, tris: Math.round(tris), meshes: nodes.length };
    },
    dispose() {
      for (const n of nodes) { n.mesh.geometry.dispose(); n.mesh.dispose(); }
      for (const q of [flame, spark]) { q.geometry.dispose(); /** @type {import('three').Material} */ (q.material).dispose(); q.dispose(); }
      skins.dispose();
    },
  };
  dress(); lastWhen.amount = 0; api.refresh();
  return api;
}
