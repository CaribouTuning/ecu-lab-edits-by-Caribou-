/**
 * An engine out of its car, in the game's pixel-art 3D: the model the Build app turns on
 * screen, and the one running on the stand in the shop.
 */

import { world as W } from '../../tokens.js';
import { THREE, box, cyl, rbox, toon } from '../gfx.js';
import { alternator, at, belt as beltRound, camCover, coneFilter, pipe, plate, pulley, throttleBody, turbo as makeTurbo, turned } from './engineParts.js';
import { makeDebris, makeFlash, makeSmoke } from './damageFx.js';

const E = W.engine;

/**
 * @typedef {object} EngineSpec
 * @property {'I4'|'I5'|'I6'|'V6'|'V8'|'H4'|'H6'} [layout]
 * @property {number} [boreMm] @property {number} [strokeMm]
 * @property {'dohc'|'sohc'|'ohv'} [valvetrain]
 * @property {boolean} [turbo] @property {boolean} [supercharger] @property {boolean} [intercooler]
 * @property {boolean} [intake] an aftermarket intake (a cone filter)
 * @property {boolean} [headers] long-tube headers
 * @property {boolean} [nitrous]
 * @property {string} [blockMaterial] @property {string} [headMaterial] 'Cast Iron' or 'Aluminum'
 * @property {boolean} [vvt] cam phasers fitted
 * @property {boolean} [direct] direct injection
 * @property {boolean} [twinTurbo]
 * @property {number} [sparkPlugs] per cylinder
 */

/**
 * A round tube from one point to another: runners, header primaries, the belt's runs.
 * @param {[number, number, number]} a @param {[number, number, number]} b @param {number} r @param {string} color
 */
function tube(a, b, r, color, seg = 10) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const d = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), toon(color));
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * @typedef {{piston: number, bearing: number, valve: number, failed?: 'piston'|'bearing'|'valve'|null}} EngineDamage
 *   each part's life left, percent, and the part that has failed, if one has
 */

const PER_BANK = { I4: 4, I5: 5, I6: 6, V6: 3, V8: 4, H4: 2, H6: 3 };
/** What each layout's covers are painted. */
const COVER = { I4: E.coverRed, I5: E.coverRed, I6: E.coverBlack, V6: E.coverRed, V8: E.coverBlue, H4: E.coverRed, H6: E.coverBlack };
/** Half the V angle, radians: a 60-degree V6, a 90-degree V8, and a boxer's banks lying flat at 180. */
const HALF_V = { V6: Math.PI / 6, V8: Math.PI / 4, H4: Math.PI / 2, H6: Math.PI / 2 };

/**
 * Engine damage as drawn (`setDamage`): the same three parts the simulator wears
 * (src/sim/damage.js).
 * @param {EngineSpec} spec
 * @returns {{group: THREE.Group, size: {len: number, wid: number, hgt: number}, update: (dt: number, rpm: number) => void,
 * setDamage: (d: EngineDamage|null, floorY?: number) => void, blowUp: () => void, busy: () => boolean}}
 */
export function makeEngine(spec = {}) {
  const layout = spec.layout && PER_BANK[spec.layout] ? spec.layout : 'V6';
  // A boxer is drawn as a V opened out to 180 degrees: two banks lying flat either side of
  // the crankcase, at crank height, the intake on top and the exhaust underneath.
  const flat = layout === 'H4' || layout === 'H6';
  const vee = layout === 'V6' || layout === 'V8' || flat;
  const per = PER_BANK[layout];
  const bore = (spec.boreMm ?? 90) / 1000;
  const stroke = (spec.strokeMm ?? 86) / 1000;
  const vt = spec.valvetrain ?? (vee && layout === 'V8' ? 'ohv' : 'dohc');
  const pitch = bore * 1.22;
  const len = per * pitch + 0.1;
  const blockH = stroke * 2.4 + 0.12;
  const root = new THREE.Group();
  root.name = 'engine-root';
  const add = (/** @type {THREE.Object3D[]} */ ...o) => { root.add(...o); };

  // ---- the bottom end: sump, block, bellhousing ----
  // A pressed-steel pan: its flange, and the deeper sump at the back where the pickup sits.
  const sumpW = vee ? 0.3 : 0.22;
  add(rbox(sumpW + 0.03, 0.02, len * 0.92, E.blockDark, { y: 0.1, r: 0.006 }));
  add(rbox(sumpW, 0.07, len * 0.88, E.blockDark, { y: 0.06, r: 0.02 }));
  add(rbox(sumpW * 0.8, 0.09, len * 0.4, E.blockDark, { y: 0.045, z: -len * 0.22, r: 0.025 }));
  const deckY = 0.1 + blockH;
  const iron = spec.blockMaterial === 'Cast Iron';
  const blockC = iron ? E.blockIron : E.block;
  const ribC = iron ? E.blockIronDark : E.blockDark;
  // A V block is a V: a crankcase at the bottom and a bank of cylinders rising from it to
  // each deck (the banks are added with the heads, below). An inline is one upright casting.
  const caseW = vee ? 0.28 : 0.22;
  const caseH = flat ? blockH * 0.62 : vee ? blockH * 0.48 : blockH;
  // Where each flat bank's head starts, out from the crank, and the crank's height.
  const crankY = 0.1 + caseH * 0.5;
  const flatX = caseW / 2 + blockH * 0.45;
  const crankAt = flat ? crankY : 0.1 + blockH * 0.4;
  add(rbox(caseW, caseH, len, blockC, { y: 0.1 + caseH / 2, r: 0.018 }));
  // Main-bearing webs cast into the crankcase sides, one between each pair of cylinders.
  for (let k = 0; k <= per; k += 1) for (const s of [-1, 1]) add(box(0.012, caseH * 0.8, 0.018, ribC, { x: s * (caseW / 2 + 0.005), y: 0.1 + caseH * 0.45, z: -len / 2 + 0.05 + pitch * k }));
  // The bellhousing flange the gearbox (or the stand's head) bolts to, and the flywheel.
  // Round over the flywheel, as the housing it meets is.
  const bellR = vee ? 0.225 : 0.2;
  add(at(plate([[-bellR, crankAt], [-bellR * 0.99, crankAt + bellR * 0.35], [-bellR * 0.72, crankAt + bellR * 0.8], [0, crankAt + bellR * 1.08], [bellR * 0.72, crankAt + bellR * 0.8], [bellR * 0.99, crankAt + bellR * 0.35], [bellR, crankAt], [bellR * 0.86, 0.085], [-bellR * 0.86, 0.085]], 0.03, blockC, 0.035), 0, 0, -len / 2 - 0.005));
  add(cyl(0.165, 0.165, 0.035, E.flywheel, { axis: 'z', y: crankAt, z: -len / 2 - 0.02, seg: 32 }));
  add(cyl(0.172, 0.172, 0.012, E.pulley, { axis: 'z', y: crankAt, z: -len / 2 - 0.042, seg: 32 }));
  // The oil filter on its boss, low on the side, and the dipstick tube.
  add(cyl(0.04, 0.04, 0.1, E.blockDark, { axis: 'x', x: -(caseW / 2 + 0.06), y: 0.1 + caseH * 0.4, z: len * 0.15, seg: 16 }));
  add(cyl(0.03, 0.03, 0.02, E.blockDark, { axis: 'x', x: -(caseW / 2 + 0.005), y: 0.1 + caseH * 0.4, z: len * 0.15, seg: 12 }));
  add(tube([-(caseW / 2 + 0.012), 0.12, -len * 0.1], [-(caseW / 2 + 0.03), deckY - 0.02, -len * 0.16], 0.006, E.turboCold, 6));
  const dipLoop = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 4, 10), toon(W.toolYellow));
  dipLoop.position.set(-(caseW / 2 + 0.03), deckY + 0.002, -len * 0.16);
  add(dipLoop);
  // The bolts that hold it together: round the bellhousing flange, along the sump rail.
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    add(cyl(0.007, 0.007, 0.012, E.pulley, { axis: 'z', x: Math.cos(a) * bellR * 0.92, y: crankAt + Math.sin(a) * bellR * (Math.sin(a) < 0 ? 0.62 : 0.94), z: -len / 2 + 0.03, seg: 6, edge: false }));
  }
  for (let k = 0; k < per + 2; k += 1) for (const sx of [-1, 1]) add(cyl(0.005, 0.005, 0.008, E.pulley, { x: sx * (sumpW / 2 + 0.008), y: 0.112, z: -len * 0.44 + (k * len * 0.88) / (per + 1), seg: 6, edge: false }));
  // Engine mounts: a cast bracket on each side of the block and the rubber it sits on.
  for (const sx of [-1, 1]) {
    add(box(0.03, 0.07, 0.07, ribC, { x: sx * (caseW / 2 + 0.03), y: 0.1 + caseH * 0.62, z: len * 0.22 }));
    add(cyl(0.025, 0.025, 0.03, E.hose, { x: sx * (caseW / 2 + 0.06), y: 0.1 + caseH * 0.62, z: len * 0.22, seg: 10, edge: false }));
  }

  // ---- the banks: a head and its cover on each, the plugs or coils on top ----
  /** @type {{mesh: THREE.Mesh, bank: THREE.Group, out: number}[]} */
  const covers = [];
  /** @type {THREE.Mesh|null} */
  let filler = null;
  /** @type {{x: number, y: number, ang: number, out: number}[]} */
  const banks = flat ? [-1, 1].map((s) => ({ x: s * flatX, y: crankY, ang: s * HALF_V[layout], out: s }))
    : vee ? [-1, 1].map((s) => ({ x: s * 0.13, y: deckY - 0.02, ang: s * HALF_V[/** @type {'V6'|'V8'} */ (layout)], out: s })) : [{ x: 0, y: deckY, ang: 0, out: 1 }];
  const headH = vt === 'ohv' ? 0.08 : 0.11;
  for (const b of banks) {
    const bank = new THREE.Group();
    bank.position.set(b.x, b.y, 0);
    bank.rotation.z = -b.ang;
    const hw = vt === 'dohc' ? 0.2 : vt === 'sohc' ? 0.16 : 0.15;
    // On a V, the bank of cylinders under the head, down to the crankcase.
    if (vee) bank.add(rbox(0.17, blockH * 0.6, len, blockC, { y: -blockH * 0.3, r: 0.015 }));
    bank.add(rbox(hw, headH, len - 0.02, spec.headMaterial === 'Cast Iron' ? E.headIron : E.head, { y: headH / 2, r: 0.012 }));
    const coverH = vt === 'ohv' ? 0.05 : 0.07;
    const cover = COVER[layout];
    // The cam cover: a crinkle-finished casting on a gasket, held down by a row of bolts each side.
    const coverMesh = camCover(hw - 0.014, coverH, len - 0.05, vt === 'dohc', cover);
    coverMesh.position.y = headH + coverH / 2;
    // Two ribs cast along each hump, in its own colour.
    for (const fx of vt === 'dohc' ? [-0.058, -0.046, 0.046, 0.058] : [-0.02, 0, 0.02]) coverMesh.add(rbox(0.004, 0.005, len - 0.15, cover, { x: fx, y: coverH / 2 - (vt === 'dohc' ? 0.0015 : 0), r: 0.002 }));
    coverMesh.userData.dynamic = true;
    bank.add(coverMesh);
    bank.add(rbox(hw - 0.004, 0.009, len - 0.045, E.head, { y: headH + 0.003, r: 0.003 }));
    bank.add(rbox(hw + 0.004, 0.005, len - 0.012, E.blockIronDark, { y: 0.001, r: 0.002 }));
    covers.push({ mesh: coverMesh, bank, out: b.out });
    // The oil filler on the first bank's cover, toward the front: where blow-by comes out.
    if (b === banks[0]) {
      const cap = cyl(0.022, 0.022, 0.018, E.plug, { x: vt === 'ohv' ? -b.out * 0.03 : -0.045 * b.out, y: headH + coverH + 0.009, z: len * 0.28, seg: 14 });
      bank.add(cap);
      cap.userData.dynamic = true;
      filler = cap;
    }
    // Port injection: a rail along the intake side of the head, an injector into each port.
    if (!spec.direct) {
      const ix = -b.out * (hw / 2 + 0.014);
      bank.add(box(0.014, 0.014, len - 0.1, E.polished, { x: ix, y: headH * 0.75 }));
      for (let k = 0; k < per; k += 1) bank.add(cyl(0.007, 0.007, 0.034, E.hose, { x: ix, y: headH * 0.45, z: -len / 2 + 0.05 + pitch * (k + 0.5), seg: 8, edge: false }));
    }
    for (let k = 0; k <= per; k += 1) for (const bx of [-1, 1]) bank.add(cyl(0.007, 0.007, 0.014, E.bolt, { x: bx * (hw / 2 - 0.018), y: headH + coverH * 0.35, z: -len / 2 + 0.05 + pitch * k, seg: 6 }));
    // A coil (or a plug lead) for every cylinder on the bank: two a cylinder on a twin-plug head.
    const coils = spec.sparkPlugs === 2 ? [-0.035, 0.035] : [0];
    for (let k = 0; k < per; k += 1) for (const dz of coils) bank.add(rbox(0.032, 0.045, 0.032, E.plug, { r: 0.008, x: vt === 'ohv' ? b.out * 0.06 : 0, y: headH + (vt === 'dohc' ? coverH * 0.6 + 0.016 : coverH + (vt === 'ohv' ? 0.03 : 0.012)), z: -len / 2 + 0.05 + pitch * (k + 0.5) + dz * pitch * 2.4 }));
    // A pushrod engine's leads: from each coil over the cover's edge and down to its plug.
    if (vt === 'ohv') {
      for (let k = 0; k < per; k += 1) {
        const z = -len / 2 + 0.05 + pitch * (k + 0.5);
        const o = b.out;
        bank.add(pipe([[o * 0.06, headH + coverH + 0.03, z], [o * 0.095, headH + coverH + 0.022, z + 0.006], [o * 0.108, headH + 0.01, z + 0.014], [o * 0.082, headH * 0.35, z + 0.018]], 0.0042, E.lead, 14));
        const boot = cyl(0.009, 0.008, 0.032, E.plug, { x: o * 0.086, y: headH * 0.36, z: z + 0.018, seg: 10, edge: false });
        boot.rotation.z = -o * 1.1;
        bank.add(boot);
      }
    }
    // The coils' loom: one harness along the bank, a lead down to each coil's plug.
    if (vt !== 'ohv') {
      bank.add(rbox(0.011, 0.011, len - 0.12, E.belt, { x: b.out * 0.014, y: headH + (vt === 'dohc' ? coverH * 0.6 : coverH) + 0.042, r: 0.004 }));
      for (let k = 0; k < per; k += 1) bank.add(box(0.016, 0.01, 0.008, E.belt, { x: b.out * 0.01, y: headH + (vt === 'dohc' ? coverH * 0.6 : coverH) + 0.04, z: -len / 2 + 0.05 + pitch * (k + 0.5) }));
    }
    // Cam phasers: a disc on the nose of each cam, at the belt end.
    if (spec.vvt && vt !== 'ohv') for (const cx of vt === 'dohc' ? [-0.045, 0.045] : [0]) bank.add(cyl(0.05, 0.05, 0.03, E.pulley, { axis: 'z', x: cx, y: headH * 0.6, z: len / 2 + 0.01, seg: 24 }));
    // Direct injection: the cam-driven high-pressure pump on the cover, and its rail along the head.
    if (spec.direct) {
      bank.add(cyl(0.03, 0.03, 0.06, E.turboCold, { x: b.out * 0.04, y: headH + coverH + 0.05, z: -len / 2 + 0.08, seg: 10 }));
      bank.add(box(0.02, 0.02, len - 0.12, E.turboCold, { x: b.out * (hw / 2 + 0.01), y: headH * 0.4 }));
    }
    add(bank);
  }
  const topY = flat ? 0.1 + caseH + 0.05 : deckY + headH + 0.09;
  // A pushrod engine's one cam is in the block: its phaser is on the block's nose.
  if (spec.vvt && vt === 'ohv') add(cyl(0.06, 0.06, 0.03, E.pulley, { axis: 'z', y: deckY - 0.06, z: len / 2 + 0.015, seg: 12 }));

  // ---- the intake: a plenum and its runners, the throttle at the front ----
  const plenumY = vee ? topY + 0.03 : deckY + 0.06;
  const plenumX = vee ? 0 : -0.2;
  const plenumW = vee ? 0.16 : 0.1;
  add(rbox(plenumW, 0.085, len * 0.8, E.plenum, { x: plenumX, y: plenumY, r: 0.036, seg: 5 }));
  // Ribs cast across the lid, and a badge plate between them.
  for (let k = 0; k < 7; k += 1) add(rbox(plenumW * 0.7, 0.006, 0.007, E.polished, { x: plenumX, y: plenumY + 0.043, z: -len * 0.3 + (k * len * 0.6) / 6, r: 0.002 }));
  // A runner from the plenum to each intake port: across the valley on a V, down the side on an inline.
  for (let k = 0; k < per; k += 1) {
    const z = -len / 2 + 0.05 + pitch * (k + 0.5);
    /** @type {[number, number, number][][]} */
    let runs;
    if (flat) runs = [-1, 1].map((q) => [[q * 0.05, plenumY - 0.01, z + q * pitch * 0.18], [q * 0.13, plenumY + 0.012, z + q * pitch * 0.18], [q * flatX, plenumY - 0.03, z + q * pitch * 0.18], [q * (flatX + 0.03), crankY + 0.09, z + q * pitch * 0.18]]);
    else if (vee) runs = [-1, 1].map((q) => [[q * 0.05, plenumY + 0.005, z + q * pitch * 0.18], [q * 0.098, plenumY - 0.004, z + q * pitch * 0.18], [q * 0.108, plenumY - 0.05, z + q * pitch * 0.18], [q * 0.088, deckY + 0.03, z + q * pitch * 0.18]]);
    else runs = [[[plenumX + 0.02, plenumY - 0.01, z], [plenumX + 0.02, plenumY - 0.075, z], [plenumX + 0.06, plenumY - 0.085, z], [-0.08, deckY + 0.05, z]]];
    for (const p of runs) {
      add(pipe(p, 0.0185, E.plenum));
      // The runner's flange, on its port.
      const [end, prev] = [p[p.length - 1], p[p.length - 2]];
      const f = cyl(0.029, 0.029, 0.009, E.polished, { x: end[0], y: end[1], z: end[2], seg: 18 });
      f.geometry.userData.axis = undefined;
      f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(end[0] - prev[0], end[1] - prev[1], end[2] - prev[2]).normalize());
      add(f);
    }
  }
  const tbZ = len * 0.4 + 0.035;
  add(at(throttleBody(), plenumX, plenumY, tbZ));
  // The inlet: a cone filter, or the pipe back to the airbox.
  if (spec.turbo) { /* the charge pipe comes to it, below */ } else if (spec.intake) add(at(coneFilter(), plenumX, plenumY, tbZ + 0.055));
  else {
    add(at(turned([[0.046, 0], [0.049, 0.004], [0.049, 0.02], [0.044, 0.024], [0.049, 0.03], [0.044, 0.037], [0.049, 0.044], [0.044, 0.051], [0.047, 0.058], [0.047, 0.15], [0.042, 0.15], [0.042, 0.1]], E.hose), plenumX, plenumY, tbZ + 0.03));
    add(at(turned([[0.0495, 0], [0.051, 0.001], [0.051, 0.009], [0.0495, 0.01]], E.polished), plenumX, plenumY, tbZ + 0.035));
  }

  // ---- the supercharger, on top of the plenum, its pulley at the front ----
  if (spec.supercharger) {
    const by = plenumY + 0.095;
    add(rbox(0.18, 0.105, len * 0.62, E.polished, { x: plenumX, y: by, r: 0.03, seg: 5 }));
    for (let k = 0; k < 9; k += 1) add(rbox(0.186, 0.108, 0.006, E.polished, { x: plenumX, y: by + 0.002, z: -len * 0.26 + (k * len * 0.52) / 8, r: 0.003 }));
    add(rbox(0.19, 0.012, len * 0.66, E.turbo, { x: plenumX, y: by - 0.05, r: 0.004 }));
    add(at(turned([[0.03, -0.03], [0.06, -0.03], [0.055, 0], [0.03, 0.01]], E.polished), plenumX, by, len * 0.31 + 0.03));
    add(at(pulley(0.05, 0.032), plenumX, by, len * 0.31 + 0.06));
  }

  // ---- the exhaust: logs or headers, on each bank's outer side ----
  // Everything from here to nitrous carries exhaust heat: what a burnt valve blues.
  const exFrom = root.children.length;
  const exSides = vee ? [-1, 1] : [1];
  for (const s of exSides) {
    const ex = s * (flat ? flatX + 0.04 : vee ? 0.27 : 0.14);
    const exY = flat ? crankY - 0.13 : vee ? deckY - 0.02 : deckY + 0.04;
    if (spec.headers) {
      // Long tubes: a flange on the head, a primary from each port sweeping out, down and back,
      // and all of them into one collector.
      const [cxx, cyy, czz] = [ex + s * 0.05, exY - 0.24, -len / 2 + 0.03];
      for (let k = 0; k < per; k += 1) {
        const z = -len / 2 + 0.05 + pitch * (k + 0.5);
        add(rbox(0.012, 0.055, pitch * 0.7, E.turbo, { x: ex - s * 0.045, y: exY, z, r: 0.004 }));
        const o = ((k % 2) - 0.5) * 0.034;
        const v2 = (Math.floor(k / 2) - 0.5) * 0.034;
        const reach = 0.035 + 0.012 * (per - k);
        add(pipe([[ex - s * 0.045, exY, z], [ex + s * (reach - 0.012), exY - 0.006, z - 0.004], [ex + s * reach, exY - 0.06, z - 0.02], [ex + s * (0.05 + (reach - 0.05) * 0.5) + o * 0.4, exY - 0.17, z + (czz - z) * 0.45], [cxx + o, cyy + v2, czz + 0.05], [cxx + o * 0.8, cyy + v2 * 0.8, czz]], 0.0165, E.steel, 34));
      }
      add(at(turned([[0.038, 0.012], [0.044, 0.01], [0.044, -0.02], [0.034, -0.1], [0.034, -0.15], [0.05, -0.152], [0.05, -0.162], [0.03, -0.162]], E.steel), cxx, cyy, czz));
    } else {
      // A cast manifold: a runner from each port sweeping down and back into a log that grows
      // toward its outlet, a flange with its two studs at every port, and the outlet's own.
      const lx = ex + s * 0.008;
      const ly = exY - 0.05;
      add(at(turned([[0, len * 0.37], [0.018, len * 0.365], [0.023, len * 0.34], [0.034, -len * 0.4], [0.034, -len * 0.46], [0, -len * 0.46]], E.pipe), lx, ly, 0));
      add(rbox(0.09, 0.09, 0.012, E.pipe, { x: lx, y: ly, z: -len * 0.46, r: 0.005 }));
      // Bolted to it, the downpipe turns under the engine and away.
      add(rbox(0.09, 0.09, 0.012, E.pipe, { x: lx, y: ly, z: -len * 0.46 - 0.013, r: 0.005 }));
      add(pipe([[lx, ly, -len * 0.46 - 0.015], [lx, ly - 0.01, -len * 0.46 - 0.05], [lx, ly - 0.07, -len * 0.46 - 0.085], [lx * 0.95, ly - 0.2, -len * 0.46 - 0.09]], 0.031, E.pipe, 24));
      // Cut for the car's own exhaust: a clamp round its end, and dark inside.
      add(cyl(0.037, 0.037, 0.02, E.bolt, { x: lx * 0.95, y: ly - 0.19, z: -len * 0.46 - 0.09, edge: false }));
      add(cyl(0.028, 0.028, 0.004, W.black, { x: lx * 0.95, y: ly - 0.202, z: -len * 0.46 - 0.09, edge: false }));
      for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(cyl(0.007, 0.007, 0.016, E.bolt, { axis: 'z', x: lx + qx * 0.034, y: ly + qy * 0.034, z: -len * 0.46 + 0.01, seg: 6, edge: false }));
      for (let k = 0; k < per; k += 1) {
        const z = -len / 2 + 0.05 + pitch * (k + 0.5);
        add(pipe([[ex - s * 0.056, exY + 0.014, z], [ex - s * 0.016, exY + 0.014, z], [ex + s * 0.008, exY - 0.004, z - pitch * 0.1], [lx, ly, z - pitch * 0.42]], 0.0205, E.pipe, 18));
        add(rbox(0.016, 0.062, pitch * 0.78, E.pipe, { x: ex - s * 0.034, y: exY + 0.012, z, r: 0.004 }));
        for (const q of [-1, 1]) add(cyl(0.007, 0.007, 0.014, E.bolt, { axis: 'x', x: ex - s * 0.021, y: exY + 0.012, z: z + q * pitch * 0.29, seg: 6, edge: false }));
      }
    }
  }

  // ---- the turbo, off the exhaust at the back, its cold side piped to the throttle ----
  // Twins: one on each bank of a V, or two along an inline's manifold.
  /** @type {THREE.Mesh[]} */
  const hotParts = [];
  if (spec.turbo) {
    // On a boxer it sits up behind the plenum, fed from below; elsewhere it hangs off the manifold.
    const ty = flat ? 0.1 + caseH + 0.13 : deckY - 0.04;
    const places = spec.twinTurbo
      ? (vee ? [{ s: 1, z: -len / 2 + 0.05 }, { s: -1, z: -len / 2 + 0.05 }] : [{ s: 1, z: -len / 2 + 0.06 }, { s: 1, z: 0.06 }])
      : [{ s: 1, z: -len / 2 + (flat ? 0.02 : 0.05) }];
    // Where the boost goes: through the cooler if there is one, and into the throttle.
    const core = len / 2 + 0.24;
    const throat = tbZ + 0.06;
    places.forEach(({ s, z: tz }, i) => {
      const tx = s * (flat ? 0.17 : vee ? 0.375 : 0.27);
      const t2 = makeTurbo(s);
      t2.group.position.set(tx, ty, tz);
      add(t2.group);
      hotParts.push(...t2.hot);
      // From the manifold into the turbine, and the downpipe away from it.
      const exX = s * (flat ? flatX + 0.04 : vee ? 0.27 : 0.14);
      const exY = flat ? crankY - 0.13 : vee ? deckY - 0.02 : deckY + 0.04;
      add(pipe([[exX, exY, tz + 0.06], [(exX + tx) / 2, (exY + ty) / 2 - (flat ? 0 : 0.03), tz + 0.045], [tx, ty - 0.04, tz + 0.02]], 0.022, E.pipe, 14));
      add(pipe([[tx - s * 0.02, ty, tz], [tx - s * 0.055, ty - 0.03, tz - 0.04], [tx - s * 0.05, ty - 0.17, tz - 0.075], [tx - s * 0.05, 0.12, tz - 0.08]], 0.027, E.steel, 24));
      if (spec.intake) { const f = coneFilter(0.12, 0.044, 0.064, 0.046); f.rotation.y = s * Math.PI / 2; add(at(f, tx + s * 0.165, ty, tz)); }
      const px = tx + s * 0.1;
      const side = vee && !flat ? s : 1;
      const up = ty + 0.085 + i * 0.012;
      /** @type {[number, number, number][]} */
      const run = spec.intercooler
        ? [[px, ty + 0.055, tz + 0.03], [px + s * 0.01, up, tz + 0.09], [px, up, len * 0.2], [px, up - 0.02, len / 2 + 0.03], [side * 0.3, 0.42, core - 0.05], [side * 0.3, 0.36, core], [side * 0.26, 0.34, core]]
        : [[px, ty + 0.055, tz + 0.03], [px + s * 0.01, up, tz + 0.09], [px, up + 0.01, len * 0.2], [px - s * 0.05, plenumY, len / 2 + 0.12], [(px + plenumX) / 2, plenumY, throat + 0.12], [plenumX + s * 0.04, plenumY, throat + 0.09], [plenumX, plenumY, throat]];
      add(pipe(run, 0.027, E.polished, 60));
    });
    if (spec.intercooler) {
      // A bar-and-plate cooler: the finned core between two cast tanks.
      add(box(0.44, 0.19, 0.055, E.cooler, { y: 0.32, z: core }));
      for (let k = 0; k < 11; k += 1) add(box(0.442, 0.005, 0.061, E.polished, { y: 0.233 + k * 0.0174, z: core }));
      for (const q of [-1, 1]) add(rbox(0.06, 0.2, 0.066, E.polished, { x: q * 0.245, y: 0.32, z: core, r: 0.018, seg: 4 }));
      add(pipe([[-0.26, 0.34, core], [-0.31, 0.37, core], [-0.31, 0.45, core - 0.01], [-0.29, plenumY - 0.03, core - 0.03], [plenumX - 0.06, plenumY, throat + 0.1], [plenumX, plenumY, throat + 0.03], [plenumX, plenumY, throat - 0.02]], 0.03, E.polished, 50));
    }
  }

  const hot = new Set([E.pipe, E.pipeHot, E.steel].map((c) => new THREE.Color(c).getHex()));
  const exhaustParts = /** @type {THREE.Mesh[]} */ ([...root.children.slice(exFrom), ...hotParts]
    .filter((o) => /** @type {THREE.Mesh} */ (o).isMesh && hot.has(/** @type {any} */ (o).material?.color?.getHex?.())));
  // They change colour on their own when a valve burns, so they are never merged away.
  for (const m of exhaustParts) m.userData.dynamic = true;

  // ---- nitrous: the solenoid and its blue line into the intake ----
  if (spec.nitrous) {
    add(cyl(0.025, 0.025, 0.07, E.bottle, { x: plenumX + 0.12, y: plenumY + 0.05, z: len * 0.3 }));
    add(box(0.12, 0.012, 0.012, E.bottle, { x: plenumX + 0.06, y: plenumY + 0.02, z: len * 0.3 }));
  }

  // ---- the front: the crank pulley, the alternator, the water pump, and the belt round them ----
  const front = len / 2 + 0.03;
  // A boxer's crank sits low between its banks; a V's or an inline's at the block's foot.
  const pulleyY = crankAt;
  // The timing cover over the front of the block, the pulleys on the outside of it.
const coverTop = flat ? 0.1 + caseH : deckY - (vee ? 0.03 : 0);
  const [foot, neck] = [vee ? 0.135 : 0.105, vee ? 0.1 : 0.095];
  add(at(plate([[-foot, 0.1], [-foot * 1.02, crankAt], [-neck, crankAt + 0.1], [-neck, coverTop - 0.02], [-neck * 0.7, coverTop], [neck * 0.7, coverTop], [neck, coverTop - 0.02], [neck, crankAt + 0.1], [foot * 1.02, crankAt], [foot, 0.1]], 0.026, E.head, 0.02), 0, 0, len / 2 - 0.012));
  for (const [bx, by] of [[-foot * 0.9, 0.125], [foot * 0.9, 0.125], [-foot * 0.92, crankAt], [foot * 0.92, crankAt], [-neck * 0.88, coverTop - 0.05], [neck * 0.88, coverTop - 0.05]]) add(cyl(0.006, 0.006, 0.012, E.bolt, { axis: 'z', x: bx, y: by, z: len / 2 + 0.018, seg: 6, edge: false }));
  const crank = pulley(0.08, 0.04);
  const alt = pulley(0.034, 0.034);
  const pump = pulley(0.05, 0.036);
  at(crank, 0, pulleyY, front + 0.004);
  // The alternator hangs where there is room: beside the block, or on top of a boxer.
  const [altX, altY] = flat ? [-0.15, pulleyY + 0.17] : [-0.215, pulleyY + 0.075];
  at(alt, altX, altY, front + 0.004);
  at(pump, 0, pulleyY + 0.16, front + 0.004);
  add(at(alternator(), altX, altY, front - 0.08));
  const arm = rbox(Math.hypot(altX + 0.08, altY - pulleyY - 0.02), 0.026, 0.024, E.turbo, { x: (altX - 0.08) / 2, y: (altY + pulleyY + 0.02) / 2, z: front - 0.052, r: 0.006 });
  arm.rotation.z = Math.atan2(altY - pulleyY - 0.02, altX + 0.08);
  add(arm);
  // The harmonic damper behind the crank pulley: iron, on its rubber ring.
  add(at(turned([[0.02, -0.016], [0.088, -0.016], [0.088, 0], [0.076, 0.002], [0.074, 0], [0.02, 0]], E.blockIron), 0, pulleyY, front - 0.02));
  add(at(turned([[0.02, -0.02], [0.062, -0.02], [0.056, 0], [0.02, 0.004]], E.turbo), 0, pulleyY + 0.16, front - 0.022));
  for (const p of [crank, alt, pump]) p.userData.dynamic = true;
  add(crank, alt, pump);
  // The belt tensioner: a sprung arm and its pulley, pressing on the slack side.
  const [tenX, tenY] = [altX * 0.46, pulleyY + (flat ? 0.21 : 0.165)];
  add(at(pulley(0.026, 0.032), tenX, tenY, front + 0.004), rbox(0.075, 0.02, 0.012, E.turbo, { x: tenX + 0.03, y: tenY - 0.012, z: front - 0.02, r: 0.005 }));
  // The thermostat housing on the front of the head, its outlet for the radiator hose.
  add(cyl(0.03, 0.03, 0.04, E.blockDark, { x: vee ? 0 : 0.06, y: deckY + 0.03, z: len / 2 - 0.01, seg: 12 }));
  add(cyl(0.02, 0.02, 0.05, E.blockDark, { axis: 'z', x: vee ? 0 : 0.06, y: deckY + 0.04, z: len / 2 + 0.03, seg: 10 }));
  // The radiator's top hose off it, a coolant bypass, and the main loom down the back of the block.
  const hx = vee ? 0 : 0.06;
  if (!spec.supercharger) add(pipe([[hx, deckY + 0.04, len / 2 + 0.05], [hx + 0.01, deckY + 0.042, len / 2 + 0.1], [hx + 0.05, deckY + 0.02, len / 2 + 0.15], [hx + 0.12, deckY - 0.05, len / 2 + 0.17]], 0.021, E.hose, 26));
  const lm = caseW / 2 + 0.018;
  if (!flat) add(pipe([[-lm, deckY - 0.03, len * 0.36], [-lm - 0.006, deckY - 0.06, len * 0.1], [-lm, deckY - 0.045, -len * 0.2], [-lm + 0.02, deckY - 0.01, -len / 2 - 0.01], [-0.03, deckY + 0.05, -len / 2 - 0.03]], 0.0085, E.belt, 40));
  // The belt round them. The tensioner presses on it from outside its line, so it is left out.
  add(beltRound([[0, pulleyY, 0.08], [0, pulleyY + 0.16, 0.05], [altX, altY, 0.034]], front + 0.004, 0.026));
  // Core plugs along the block's sides, pressed in where the casting sand came out.
  if (!flat) for (const sx of [-1, 1]) for (let k = 0; k < per; k += 1) add(cyl(0.019, 0.019, 0.006, E.bolt, { axis: 'x', x: sx * (caseW / 2 + 0.002), y: 0.1 + caseH * 0.72, z: -len / 2 + 0.05 + pitch * (k + 0.5), seg: 18 }));

  // ---- damage: what wear and a failure do to it, drawn (see the header above) ----
  const dmg = new THREE.Group();
  root.add(dmg);
  const smoke = makeSmoke(48);
  const debris = makeDebris();
  const flash = makeFlash();
  // Debris and the flash stay where they land, not riding the engine's shake.
  const loose = new THREE.Group();
  // Not part of the engine's shape: a camera framing the engine leaves it out.
  loose.userData.fx = true;
  loose.add(smoke.group, debris.group, flash.group);
  const oilMat = new THREE.MeshStandardMaterial({ color: E.oil, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  /** @type {EngineDamage|null} */
  let damage = null;
  let floor = -0.05;
  let wreckAge = 0;
  let puffT = 0;
  /** @type {THREE.Mesh|null} the oil on the floor under it */
  let pool = null;
  const v = new THREE.Vector3();
  /** Where a point of a bank is, in the engine's own frame. */
  const inRoot = (/** @type {THREE.Object3D} */ o, x = 0, y = 0, z = 0) => {
    root.updateMatrixWorld(true);
    return root.worldToLocal(o.localToWorld(v.set(x, y, z)).clone());
  };
  const lifted = new Map(covers.map((c) => [c.mesh, c.mesh.position.clone()]));
  /** Where the failure comes out: the side of the block a rod leaves by, or the top end. */
  const breach = () => (damage?.failed === 'bearing'
    ? new THREE.Vector3(-(caseW / 2 + 0.01), 0.1 + caseH * 0.45, -len * 0.15)
    : new THREE.Vector3(0, topY, len * 0.1));

  /** @param {EngineDamage|null} d @param {number} [floorY] the floor, in the engine's frame */
  const setDamage = (d, floorY) => {
    if (floorY != null) floor = floorY;
    const was = damage?.failed ?? null;
    damage = d;
    // What the last condition drew is thrown away, geometry and all: wear moves a percent
    // at a time while the engine runs, and each step redraws it.
    dmg.traverse((o) => {
      const m = /** @type {THREE.Mesh} */ (o);
      if (!m.isMesh) return;
      m.geometry.dispose();
      // Materials made for one drawing of the damage are its own; the shared ones are not.
      const mat = /** @type {THREE.Material} */ (m.material);
      if (mat.userData.own) mat.dispose();
    });
    dmg.clear();
    if (pool) { loose.remove(pool); pool.geometry.dispose(); pool = null; }
    for (const c of covers) { c.mesh.position.copy(/** @type {THREE.Vector3} */ (lifted.get(c.mesh))); c.mesh.rotation.set(0, 0, 0); }
    if (!d) { smoke.clear(); debris.clear(); wreckAge = 0; return; }
    if (!d.failed && was) { smoke.clear(); debris.clear(); wreckAge = 0; }
    const lost = (k) => Math.max(0, Math.min(1, 1 - d[k] / 100));
    // Burnt valves: the exhaust side blues with heat, from straw to purple.
    const burnt = Math.max(0, (lost('valve') - 0.3) / 0.7);
    for (const m of exhaustParts) {
      const base = /** @type {any} */ (m).userData.baseMat ?? (/** @type {any} */ (m).userData.baseMat = m.material);
      // Only the blued material made here is this mesh's own; the others are shared.
      if (/** @type {THREE.Material} */ (m.material).userData.burnt) /** @type {THREE.Material} */ (m.material).dispose();
      if (burnt <= 0) { m.material = base; continue; }
      const c = new THREE.Color(base.color).lerp(new THREE.Color(E.pipeBurnt), burnt * 0.85);
      m.material = new THREE.MeshStandardMaterial({ color: c, metalness: 0.55, roughness: 0.5 - burnt * 0.2 });
      m.material.userData.burnt = true;
    }
    // Oil where it should not be: down the block from the head gasket, and on the floor.
    const leak = Math.max(lost('piston'), lost('bearing'), d.failed ? 1 : 0);
    if (leak > 0.3) {
      const n = Math.round(2 + leak * 6);
      for (let i = 0; i < n; i += 1) {
        const sx = i % 2 ? 1 : -1;
        const z = -len * 0.4 + ((i * 0.37) % 1) * len * 0.8;
        const h = (0.06 + ((i * 0.53) % 1) * 0.14) * (0.6 + leak);
        dmg.add(new THREE.Mesh(new THREE.PlaneGeometry(0.03 + (i % 3) * 0.012, h), oilMat).translateX(sx * (caseW / 2 + 0.013)).translateY(deckY - 0.02 - h / 2).translateZ(z).rotateY(sx * Math.PI / 2));
      }
      pool = new THREE.Mesh(new THREE.CircleGeometry(0.1 + leak * 0.35, 20), oilMat);
      pool.rotation.x = -Math.PI / 2;
      pool.scale.set(1, 0.65, 1);
      pool.position.set(-0.05, floor + 0.012, -len * 0.05);
      loose.add(pool);
    }
    // The wreck, by what failed.
    if (d.failed === 'bearing') {
      // A hole punched in the crankcase, and the broken rod sticking out of it.
      const hole = new THREE.Shape();
      for (let k = 0; k < 12; k += 1) {
        const a = (k / 12) * Math.PI * 2;
        const r = 0.06 * (k % 2 ? 0.55 : 1) * (1 + ((k * 7) % 5) * 0.08);
        if (k) hole.lineTo(Math.cos(a) * r, Math.sin(a) * r); else hole.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const holeM = new THREE.Mesh(new THREE.ShapeGeometry(hole), new THREE.MeshBasicMaterial({ color: W.black }));
      /** @type {THREE.Material} */ (holeM.material).userData.own = true;
      holeM.position.set(-(caseW / 2 + 0.012), 0.1 + caseH * 0.45, -len * 0.15);
      holeM.rotation.y = -Math.PI / 2;
      dmg.add(holeM);
      const rod = box(0.026, 0.2, 0.036, E.turbo, { x: -(caseW / 2 + 0.07), y: 0.1 + caseH * 0.52, z: -len * 0.15 + 0.01 });
      rod.rotation.z = 0.9;
      rod.rotation.x = 0.3;
      dmg.add(rod);
    } else if (d.failed === 'valve') {
      // A burnt-through exhaust valve (MAHLE, valve damage §5.7): from outside, the port it
      // let combustion straight into is sooted black where the manifold meets the head.
      const port = exhaustParts[0];
      if (port) {
        const soot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color: E.smokeDark, transparent: true, opacity: 0.85, depthWrite: false }));
        soot.position.copy(inRoot(port, 0, 0.02, 0));
        soot.lookAt(soot.position.clone().add(new THREE.Vector3(Math.sign(soot.position.x) || 1, 0.4, 0)));
        /** @type {THREE.Material} */ (soot.material).userData.own = true;
        dmg.add(soot);
      }
    } else if (d.failed === 'piston') {
      // Crankcase pressure blew the oil out of the filler and over the top of the engine.
      for (const c of covers) {
        const sheen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, len * 0.7), oilMat);
        sheen.position.copy(inRoot(c.mesh, 0, 0.04, 0));
        sheen.rotation.x = -Math.PI / 2;
        dmg.add(sheen);
      }
    }
  };

  /** Plays the failure once: a flash, the pieces thrown out, the smoke. */
  const blowUp = () => {
    if (!damage?.failed) return;
    const at = breach();
    flash.fire(at);
    const out = damage.failed === 'bearing' ? new THREE.Vector3(-1, 0.2, 0) : new THREE.Vector3(0, 1, 0);
    const mats = [toon(E.block), toon(E.turbo), toon(E.blockDark), oilMat];
    debris.burst(at, out, 18, mats, floor);
    for (let i = 0; i < 24; i += 1) smoke.emit(at, { color: i % 3 ? E.smokeDark : E.smoke, size: 0.1, rise: 0.5 + Math.random() * 0.5, life: 4 + Math.random() * 3, opacity: 0.75, spread: 0.2 });
    wreckAge = 0;
  };
  const group = new THREE.Group();
  group.add(root, loose);
  let ang = 0;
  let t = 0;
  return {
    group,
    size: { len: len + 0.2, wid: flat ? 2 * flatX + 0.5 : vee ? 0.8 : 0.6, hgt: topY + 0.15 },
    setDamage,
    blowUp,
    /** Whether something is still moving: smoke in the air, pieces landing, the flash. */
    busy: () => smoke.busy() || debris.busy() || flash.busy(),
    /** @param {number} dt seconds @param {number} rpm 0 when it is not running */
    update(dt, rpm) {
      // The crank turns at the engine's speed, slowed down for the eye (a real 800 rpm blurs).
      ang += (rpm / 60) * Math.PI * 2 * dt * 0.05;
      crank.rotation.z = ang;
      alt.rotation.z = ang * 2.6;
      pump.rotation.z = ang * 1.5;
      // A running engine rocks a little on its mounts; more at idle than at speed.
      t += dt;
      // Worn bearings knock: the rotating parts hammer their clearances, and it shows.
      const knock = rpm > 0 && damage ? Math.max(0, 0.5 - damage.bearing / 100) * 0.012 : 0;
      const shake = rpm > 0 ? 0.004 * (1 - Math.min(1, rpm / 6000)) + 0.001 + knock : 0;
      root.rotation.z = Math.sin(t * (rpm / 60) * 0.5) * shake;
      root.position.y = knock ? Math.abs(Math.sin(t * (rpm / 60) * Math.PI)) * knock * 0.4 : 0;
      // Blow-by: worn rings pressurise the crankcase, and it leaves by the oil filler as
      // blue-grey smoke, more of it the harder the engine works.
      const ring = damage && !damage.failed ? Math.max(0, 0.45 - damage.piston / 100) : 0;
      if (rpm > 0 && ring > 0 && filler) {
        puffT += dt * ring * (6 + rpm / 400);
        while (puffT > 1) { puffT -= 1; smoke.emit(inRoot(filler, 0, 0.01, 0), { color: E.smoke, size: 0.03, rise: 0.3, life: 1.8, opacity: 0.35 }); }
      }
      // A wreck smoulders: thick at first, thinning to a wisp that stays.
      if (damage?.failed) {
        wreckAge += dt;
        puffT += dt * (10 * Math.exp(-wreckAge / 3) + 1.6);
        while (puffT > 1) { puffT -= 1; smoke.emit(breach(), { color: E.smokeDark, size: 0.07, rise: 0.35, life: 3, opacity: 0.55, spread: 0.08 }); }
      }
      smoke.update(dt);
      debris.update(dt);
      flash.update(dt);
    },
  };
}

export { engineSpecOf } from './engineSpec.js';
