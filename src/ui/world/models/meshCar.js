/**
 * A car on a body modelled in Blender (carMesh.js): the shell and its bonnet, with the same
 * rig the procedural cars have (wheels that steer and roll, a bonnet that opens on the engine
 * bay, brake lamps), so the shop drives either kind the same way.
 */

import { world as W } from '../../tokens.js';
import { THREE, box, glow, mergeStatic, sign } from '../gfx.js';
import { CAR_MESHES, carGeometry, mirroredX } from './carMesh.js';

const paintOf = (k) => W.paint[k] ?? W.paint.silver;

/**
 * What a car is made of, as physically based materials: metallic paint under a clear coat, tinted
 * glass over a real cabin, lamp units behind clear covers, alloy, rubber.
 * @param {string} paint @param {string} rim
 */
function carMaterials(paint, rim) {
  const std = (color, roughness, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const clear = (color, opacity, o = {}) => new THREE.MeshPhysicalMaterial({
    color, roughness: 0.03, metalness: 0, transparent: true, opacity, depthWrite: false, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.02, ...o,
  });
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.5, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.025, envMapIntensity: 1.25 }),
    // Tinted glass: near black, so what shows in it is the room.
    glass: clear(W.black, 0.72),
    amber: std(W.paint.sunset, 0.12, 0, { envMapIntensity: 1.1, emissive: W.paint.sunset, emissiveIntensity: 0.12 }),
    lens: clear(W.headlight, 0.14),
    tail: clear(W.taillight, 0.72),
    trim: std(W.plastic, 0.5, 0, { envMapIntensity: 0.7 }),
    gloss: std(W.black, 0.08, 0, { envMapIntensity: 1.3 }),
    gap: std(W.black, 1, 0, { envMapIntensity: 0 }),
    grille: std(W.black, 0.6, 0, { envMapIntensity: 0.4 }),
    under: std(W.black, 0.95, 0, { envMapIntensity: 0.15 }),
    reflector: std(W.metalLight, 0.16, 0.95, { envMapIntensity: 1.3 }),
    chrome: std(W.metalLight, 0.1, 1, { envMapIntensity: 1.4 }),
    mirror: std(W.metalDark, 0.03, 1, { envMapIntensity: 0.9 }),
    led: std(W.headlight, 0.4, 0, { emissive: W.headlight, emissiveIntensity: 0.9 }),
    tailled: std(W.taillight, 0.4, 0, { emissive: W.taillight, emissiveIntensity: 0.9 }),
    cabin: std(W.black, 0.75, 0, { envMapIntensity: 0.5 }),
    seat: std(W.plastic, 0.7, 0, { envMapIntensity: 0.6 }),
    tyre: std(W.tyre, 0.88, 0, { envMapIntensity: 0.35 }),
    rim: std(rim, 0.3, 0.9, { envMapIntensity: 1.25 }),
    disc: std(W.brake, 0.38, 0.9, { envMapIntensity: 1 }),
    caliper: std(W.toolRed, 0.35, 0.1, { envMapIntensity: 1 }),
  };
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
  const rimCol = spec.wheelColor === 'black' ? W.black : spec.wheelColor && W.paint[spec.wheelColor] ? W.paint[spec.wheelColor] : W.rim;
  /** @type {Record<string, THREE.Material>} */
  const mats = carMaterials(paint, rimCol);
  const paintMat = mats.paint;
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
  for (const part of ['body', 'extra', 'cabin']) {
    for (const [name, g] of Object.entries(geo?.[part] ?? {})) {
      const m = new THREE.Mesh(g, mats[name] ?? paintMat);
      const see = name === 'glass' || name === 'lens' || name === 'tail';
      m.castShadow = !see;
      m.receiveShadow = !see;
      // Clear covers draw after what stands behind them.
      if (see) m.renderOrder = 2;
      body.add(m);
      if (part === 'body' && (name === 'paint' || name === 'trim')) shell.push(m);
    }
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

  // ---- plates, placed on the shell where it actually is ----
  const front = surface(shell, new THREE.Vector3(0, M.plateFront[1] - drop, M.nose + 1), new THREE.Vector3(0, 0, -1));
  const platef = sign(spec.plate ?? 'ECU LAB', { w: 0.52, h: 0.11, bg: W.plate, fg: W.black });
  platef.position.set(0, M.plateFront[1] - drop, (front?.z ?? M.nose) + 0.02);
  car.add(platef);
  const rear = surface(shell, new THREE.Vector3(0, M.plateRear[1] - drop, M.tail - 1), new THREE.Vector3(0, 0, 1));
  const plate = sign(spec.plate ?? 'ECU LAB', { w: 0.52, h: 0.11, bg: W.plate, fg: W.black });
  plate.position.set(0, M.plateRear[1] - drop, (rear?.z ?? M.tail) - 0.012);
  plate.rotation.y = Math.PI;
  car.add(plate);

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
  /** @type {[number, number, boolean][]} */
  const corners = [[1, 1, true], [-1, 1, true], [1, -1, false], [-1, -1, false]];
  for (const [sx, sz, isFront] of corners) {
    const k = isFront ? 0 : 1;
    const r = wr[k];
    const hub = new THREE.Group();
    hub.position.set(sx * (M.track[k] / 2), r, sz * M.wheelbase / 2);
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    // Modelled for the right side (the world's -x); the left's are its mirror image.
    const side = (g) => (sx < 0 ? g : mirroredX(g));
    for (const [name, g] of Object.entries(geo?.[`wheel${k}`] ?? {})) spin.add(new THREE.Mesh(side(g), mats[name]));
    steer.add(spin);
    // The caliper does not turn with the wheel.
    for (const [name, g] of Object.entries(geo?.[`caliper${k}`] ?? {})) steer.add(new THREE.Mesh(side(g), mats[name]));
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
  const brakeMat = /** @type {THREE.MeshStandardMaterial} */ (mats.tailled);
  let brake = false;
  rig.setBrake = (on) => {
    if (on === brake) return;
    brake = on;
    brakeMat.emissiveIntensity = on ? 3 : 0.9;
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

  car.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh && !/** @type {THREE.Material} */ (m.material).transparent) m.castShadow = true; });
  for (const w of wheels) mergeStatic(w.spin);
  for (const w of wheels) w.hub.userData.dynamic = true;
  hoodHinge.userData.dynamic = true;
  if (rig.underglow) rig.underglow.userData.dynamic = true;
  mergeStatic(car);
  return rig;
}
