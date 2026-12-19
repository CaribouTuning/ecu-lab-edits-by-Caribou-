/**
 * A car on a body modelled in Blender (carMesh.js): the shell and its bonnet, with the same
 * rig the procedural cars have (wheels that steer and roll, a bonnet that opens on the engine
 * bay, brake lamps), so the shop drives either kind the same way.
 */

import { world as W } from '../../tokens.js';
import { THREE, box, cyl, glow, mergeStatic, sign, toon, tyreGeometry } from '../gfx.js';
import { CAR_MESHES, carGeometry } from './carMesh.js';

const paintOf = (k) => W.paint[k] ?? W.paint.silver;

/**
 * A multi-spoke alloy wheel facing +x: a barrel, a lip, tapered spokes and a centre cap, its
 * face set in from the tyre's wall as a real wheel's offset puts it.
 * @param {number} r tyre radius, m
 * @param {number} w tyre width, m
 * @param {number} spokes
 * @param {boolean} split spokes in pairs (a split five-spoke)
 * @param {string} color
 */
function alloy(r, w, spokes, split, color) {
  const g = new THREE.Group();
  const rimR = r * 0.69;
  const metal = toon(color);
  const dark = toon(W.rimDark);
  // The barrel, seen through the spokes, and the dark well behind them.
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, w * 0.92, 40, 1, true).rotateZ(Math.PI / 2), dark);
  g.add(barrel);
  const back = new THREE.Mesh(new THREE.CircleGeometry(rimR, 40).rotateY(Math.PI / 2), toon(W.black));
  back.position.x = -w * 0.2;
  g.add(back);
  // The lip: a polished ring at the face.
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.006, 0.011, 8, 48).rotateY(Math.PI / 2), metal);
  lip.position.x = w * 0.42;
  g.add(lip);
  const face = w * 0.36;
  const pairs = split ? 2 : 1;
  for (let i = 0; i < spokes; i += 1) {
    for (let k = 0; k < pairs; k += 1) {
      const a = (i / spokes) * Math.PI * 2 + (split ? (k - 0.5) * 0.16 : 0);
      // Tapered: wider at the hub than at the rim, and dished back toward the hub.
      const len = rimR - r * 0.13;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.022, len, split ? 0.028 : 0.042), metal);
      const pos = sp.geometry.attributes.position;
      for (let v = 0; v < pos.count; v += 1) {
        const y = pos.getY(v);
        const t = (y + len / 2) / len; // 0 at the hub, 1 at the rim
        pos.setZ(v, pos.getZ(v) * (1.35 - 0.55 * t));
        pos.setX(v, pos.getX(v) - (1 - t) * 0.03);
      }
      sp.geometry.computeVertexNormals();
      sp.position.y = r * 0.13 + len / 2;
      const pivot = new THREE.Group();
      pivot.rotation.x = a;
      pivot.position.x = face;
      pivot.add(sp);
      g.add(pivot);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.19, 0.05, 24).rotateZ(Math.PI / 2), metal);
  hub.position.x = face - 0.02;
  g.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.08, 0.012, 20).rotateZ(Math.PI / 2), toon(W.black));
  cap.position.x = face + 0.008;
  g.add(cap);
  return g;
}

/** Where a ray from `from` along `dir` first meets the shell, or null. */
function surface(meshes, from, dir) {
  const ray = new THREE.Raycaster(from, dir.normalize(), 0, 5);
  const hits = ray.intersectObjects(meshes, false);
  return hits.length ? hits[0].point : null;
}

/**
 * @param {import('./car.js').CarSpec} spec
 * @param {(e: object, width: number, len: number) => THREE.Group} makeEngineBay
 */
export function makeMeshCar(spec, makeEngineBay) {
  const M = CAR_MESHES[spec.body ?? ''];
  const geo = carGeometry(spec.body ?? '');
  const paint = paintOf(spec.color ?? 'silver');
  const paintMat = toon(paint);
  // Lamps as glass over a reflector; the tail lamps are this car's own, so braking lights them.
  const headMat = new THREE.MeshStandardMaterial({ color: W.headlight, metalness: 0.85, roughness: 0.08, emissive: W.headlight, emissiveIntensity: 0.05 });
  const tailMat = new THREE.MeshStandardMaterial({ color: W.taillight, metalness: 0.25, roughness: 0.12, emissive: W.taillight, emissiveIntensity: 0.18 });
  /** @type {Record<string, THREE.Material>} */
  const mats = {
    paint: paintMat,
    glass: toon(W.glassDark, { opacity: 0.93 }),
    trim: toon(W.plastic),
    headlamp: headMat,
    taillamp: tailMat,
    grille: toon(W.black),
    chrome: toon(W.metalLight),
  };
  const drop = (spec.lowered ?? 0) * 0.07;
  const wr = M.wheelR;
  const rig = {
    group: new THREE.Group(), spec,
    dims: { len: M.len, wid: M.wid, height: M.height - drop, wheelbase: M.wheelbase, wheelR: wr[1] },
  };
  const car = rig.group;
  car.userData.kind = 'car';
  car.userData.dynamic = true;

  // ---- the shell ----
  const body = new THREE.Group();
  body.position.y = -drop;
  car.add(body);
  const shell = [];
  for (const [name, g] of Object.entries(geo?.body ?? {})) {
    const m = new THREE.Mesh(g, mats[name] ?? paintMat);
    m.castShadow = true;
    m.receiveShadow = name !== 'glass';
    body.add(m);
    if (name === 'paint') shell.push(m);
  }
  body.updateMatrixWorld(true);

  // ---- the bonnet, hinged at the cowl ----
  const hoodHinge = new THREE.Group();
  const hb = new THREE.Box3();
  for (const g of Object.values(geo?.hood ?? {})) { g.computeBoundingBox(); hb.union(/** @type {THREE.Box3} */ (g.boundingBox)); }
  hoodHinge.position.set(0, hb.max.y - drop, hb.min.z);
  for (const [name, g] of Object.entries(geo?.hood ?? {})) {
    const m = new THREE.Mesh(g, mats[name] ?? paintMat);
    m.position.set(0, -hb.max.y, -hb.min.z);
    m.castShadow = true;
    hoodHinge.add(m);
  }
  car.add(hoodHinge);
  // The engine bay under it, on a dark floor.
  const hoodLen = M.hoodFront - M.cowl;
  const bayGroup = new THREE.Group();
  const bayY = hb.min.y - 0.34 - drop;
  bayGroup.position.set(0, bayY, (M.hoodFront + M.cowl) / 2);
  bayGroup.add(box(M.wid - 0.42, 0.02, hoodLen, W.black, { y: -0.01, edge: false }));
  const bay = makeEngineBay(spec.engine ?? {}, M.wid - 0.5, hoodLen - 0.25);
  bay.scale.y = 0.55;
  bayGroup.add(bay);
  car.add(bayGroup);

  // ---- the cabin, seen through the glass ----
  const belt = 0.86 - drop;
  const seatZ = M.cowl - 0.95;
  for (const s of [-1, 1]) {
    body.add(box(0.46, 0.55, 0.12, W.wallBlack, { x: s * 0.38, y: belt - 0.05, z: seatZ - 0.12, edge: false }));
    body.add(box(0.46, 0.12, 0.5, W.wallBlack, { x: s * 0.38, y: belt - 0.3, z: seatZ + 0.12, edge: false }));
  }
  body.add(box(M.wid * 0.78, 0.16, 0.3, W.wallBlack, { y: belt - 0.04, z: M.cowl - 0.25, edge: false }));
  const steering = cyl(0.17, 0.17, 0.03, W.black, { axis: 'z', x: 0.38, y: belt + 0.02, z: M.cowl - 0.5, edge: false, seg: 18 });
  steering.rotation.x = -0.9;
  body.add(steering);

  // ---- plates and exhaust, placed on the shell where it actually is ----
  const front = surface(shell, new THREE.Vector3(0, M.plateFront[1] - drop, M.nose + 1), new THREE.Vector3(0, 0, -1));
  const platef = sign(spec.plate ?? 'ECU LAB', { w: 0.52, h: 0.11, bg: W.plate, fg: W.black });
  platef.position.set(0, M.plateFront[1] - drop, (front?.z ?? M.nose) + 0.012);
  car.add(platef);
  const rear = surface(shell, new THREE.Vector3(0, M.plateRear[1] - drop, M.tail - 1), new THREE.Vector3(0, 0, 1));
  const plate = sign(spec.plate ?? 'ECU LAB', { w: 0.52, h: 0.11, bg: W.plate, fg: W.black });
  plate.position.set(0, M.plateRear[1] - drop, (rear?.z ?? M.tail) - 0.012);
  plate.rotation.y = Math.PI;
  car.add(plate);
  const ex = spec.exhaust ?? 'dual';
  const tipR = ex === 'big' ? 0.055 : 0.042;
  const tips = ex === 'single' ? [0.55] : [-0.55, 0.55];
  for (const x of tips) {
    const at = surface(shell, new THREE.Vector3(x * M.wid / 2 * 0.95, 0.3 - drop, M.tail - 1), new THREE.Vector3(0, 0, 1));
    const z = (at?.z ?? M.tail) - 0.02;
    car.add(cyl(tipR, tipR, 0.12, W.metalLight, { axis: 'z', x: x * M.wid / 2 * 0.95, y: 0.3 - drop, z, edge: false }));
    car.add(cyl(tipR * 0.8, tipR * 0.8, 0.13, W.black, { axis: 'z', x: x * M.wid / 2 * 0.95, y: 0.3 - drop, z: z - 0.002, edge: false }));
  }

  // ---- a rear wing, standing on the deck ----
  const sp = spec.spoiler ?? 'none';
  if (sp !== 'none') {
    const deckZ = M.tail + 0.22;
    const deck = surface(shell, new THREE.Vector3(0, 3, deckZ), new THREE.Vector3(0, -1, 0));
    const deckY = deck?.y ?? 1.0;
    if (sp === 'lip') car.add(box(M.wid * 0.7, 0.03, 0.1, paint, { y: deckY + 0.015, z: deckZ - 0.08, mat: paintMat, edge: false }));
    else {
      const h = sp === 'gt' ? 0.3 : 0.18;
      for (const s of [-1, 1]) car.add(box(0.04, h, 0.1, W.black, { x: s * M.wid * 0.3, y: deckY + h / 2, z: deckZ, edge: false }));
      car.add(box(M.wid * (sp === 'gt' ? 0.96 : 0.8), 0.035, 0.3, sp === 'gt' ? W.black : paint, { y: deckY + h + 0.02, z: deckZ, mat: sp === 'gt' ? undefined : paintMat, edge: false }));
    }
  }

  // ---- wheels: track and tyres per axle, as the car's own ----
  const wheels = [];
  const rimCol = spec.wheelColor === 'black' ? W.black : spec.wheelColor && W.paint[spec.wheelColor] ? W.paint[spec.wheelColor] : W.rim;
  const spokes = spec.body === 'gtcoupe' ? 5 : 6;
  const split = spec.body === 'gtcoupe';
  /** @type {[number, number, boolean][]} */
  const corners = [[1, 1, true], [-1, 1, true], [1, -1, false], [-1, -1, false]];
  for (const [sx, sz, isFront] of corners) {
    const k = isFront ? 0 : 1;
    const r = wr[k];
    const tw = M.tyreW[k];
    const hub = new THREE.Group();
    hub.position.set(sx * (M.track[k] / 2), r, sz * M.wheelbase / 2);
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(tyreGeometry(r, tw, 40).rotateZ(Math.PI / 2), toon(W.tyre));
    tyre.castShadow = true;
    spin.add(tyre);
    const wheel = alloy(r, tw, spokes, split, rimCol);
    if (sx < 0) wheel.rotation.y = Math.PI;
    spin.add(wheel);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.026, 28).rotateZ(Math.PI / 2), toon(W.brake));
    disc.position.x = sx * 0.02;
    spin.add(disc);
    steer.add(spin);
    // The caliper does not turn with the wheel.
    steer.add(box(0.05, r * 0.36, r * 0.5, W.toolRed, { x: sx * 0.055, y: r * 0.3, z: -sz * 0.02, edge: false }));
    hub.add(steer);
    car.add(hub);
    wheels.push({ hub, steer, spin, front: isFront });
  }
  rig.wheels = wheels;

  if (spec.underglow) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(M.wid * 1.2, M.len * 0.9), glow(W[spec.underglow] ?? W.neonCyan, 0.4));
    g.rotation.x = -Math.PI / 2;
    g.position.y = 0.03;
    car.add(g);
    rig.underglow = g;
  }

  // ---- animation and state, as the procedural cars have ----
  let hoodOpen = 0;
  let hoodTarget = 0;
  rig.setHood = (open) => { hoodTarget = open ? 1 : 0; };
  rig.hoodOpen = () => hoodTarget === 1;
  let brake = false;
  rig.setBrake = (on) => {
    if (on === brake) return;
    brake = on;
    tailMat.emissiveIntensity = on ? 1.4 : 0.18;
  };
  /** @param {number} angle front-wheel steering angle, radians */
  rig.steer = (angle) => { for (const w of wheels) if (w.front) w.steer.rotation.y = angle; };
  /** On the dyno's rollers only the driven (rear) wheels turn. @param {number} distance metres */
  rig.roll = (distance) => { for (const w of wheels) if (!w.front) w.spin.rotation.x += distance / wr[1]; };
  rig.update = (dt) => {
    hoodOpen += (hoodTarget - hoodOpen) * Math.min(1, dt * 5);
    // A bonnet on struts stands at about 55 degrees.
    hoodHinge.rotation.x = -hoodOpen * 0.95;
  };
  rig.hoodHinge = hoodHinge;

  car.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh) m.castShadow = true; });
  for (const w of wheels) mergeStatic(w.spin);
  for (const w of wheels) w.hub.userData.dynamic = true;
  hoodHinge.userData.dynamic = true;
  if (rig.underglow) rig.underglow.userData.dynamic = true;
  mergeStatic(car);
  return rig;
}
