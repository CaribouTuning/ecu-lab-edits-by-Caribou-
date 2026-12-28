/**
 * The shop lit as a real room: every flat toon material in it swapped, once, for a physically
 * based one with the roughness and metalness of what it is made of.
 */

import { world as W } from '../tokens.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { THREE } from '../world/gfx.js';
import { isTouch } from './render3d.js';
import { grained } from '../world/grain.js';

const E = W.engine;
/**
 * `env` is how strongly the surface mirrors the room. Kept low on purpose: in a working shop
 * castings, powder coat and rubber are dull, and only glass, paint and a machined face shine.
 * `grain` is the surface's own unevenness (world/grain.js). `deep` darkens a palette colour
 * drawn for a flat screen to what the material is in a lit room.
 * @typedef {{metalness: number, roughness: number, env: number, clearcoat?: number, vivid?: boolean, deep?: number, grain?: keyof typeof import('../world/grain.js').GRAIN}} Finish
 * @type {Array<[string[], Finish]>}
 */
const FINISHES = [
  // As cast: blocks, heads, plenums, housings. A pebbled grey with a soft sheen.
  [[E.block, E.head, E.plenum, E.turboCold, W.metal], { metalness: 0.55, roughness: 0.6, env: 0.8, deep: 0.46, grain: 'cast' }],
  // Machined and painted alloy: a rim, a disc, trim.
  [[W.metalLight, W.rim, W.brake, E.pulleyBright], { metalness: 0.8, roughness: 0.42, env: 0.85, deep: 0.55, grain: 'machined' }],
  [[E.polished, E.bolt], { metalness: 0.85, roughness: 0.4, env: 0.85, deep: 0.48, grain: 'machined' }],
  [[E.copper, E.brass], { metalness: 0.9, roughness: 0.45, env: 0.8, grain: 'machined' }],
  // Stainless tube, a brushed finish.
  [[E.steel], { metalness: 0.9, roughness: 0.42, env: 0.85, deep: 0.65, grain: 'machined' }],
  // Crinkle powder coat, the way valve covers are finished.
  [[E.coverRed, E.coverBlue, E.coverBlack], { metalness: 0, roughness: 0.52, env: 0.6, deep: 0.6, vivid: true, grain: 'cast' }],
  [[E.filterMedia, E.lead], { metalness: 0, roughness: 0.75, env: 0.4, grain: 'rubber' }],
  // Dull steel, cast iron, pulleys, a flywheel, a radiator core: metal, but dirty and rough.
  [[W.metalDark, W.steel, W.rimDark, W.corrugated, E.blockDark, E.blockIron, E.blockIronDark, E.headIron, E.pulley, E.flywheel, E.cooler, E.turbo], { metalness: 0.5, roughness: 0.62, env: 0.7, grain: 'steel' }],
  // Exhaust: heat-coloured mild steel.
  [[E.pipe, E.pipeHot], { metalness: 0.4, roughness: 0.74, env: 0.5, deep: 0.6, grain: 'cast' }],
  // Rubber: tyres, belts, hoses, casters, the black of things.
  [[W.tyre, W.tyreWall, W.rubber, W.black, E.belt, E.hose], { metalness: 0, roughness: 0.94, env: 0.25, grain: 'rubber' }],
  // Moulded plastic: a sheen rubber does not have.
  [[W.plastic, E.plug], { metalness: 0, roughness: 0.66, env: 0.45, grain: 'plastic' }],
  // Powder-coated equipment: the stands, the tool chests, the dyno's frame.
  [[E.stand, E.standDark, W.toolRed, W.toolBlue, W.toolYellow, W.hazard, W.floorStripe, E.cover, E.coverDark, E.coverOhv, E.filter, W.cone], { metalness: 0, roughness: 0.62, env: 0.5, grain: 'powder' }],
  // A sealed epoxy floor: a dull sheen, not a mirror.
  [[W.floorEpoxy, W.floorEpoxyAlt, W.floorGrout, W.floorShop], { metalness: 0, roughness: 0.72, env: 0.45 }],
  // Glass.
  [[W.glass, W.glassDark, W.doorGlass, W.screenOff], { metalness: 0, roughness: 0.14, env: 1 }],
];
const PAINT = new Set(Object.values(W.paint).map((c) => new THREE.Color(c).getHex()));
const finishOf = new Map();
for (const [colors, f] of FINISHES) for (const c of colors) finishOf.set(new THREE.Color(c).getHex(), f);

const INK = new THREE.Color(W.black).getHex();

/** Swapped once each, and shared like the toon ones were. */
const swapped = new WeakMap();

/**
 * Real colours are less loud than a palette's: pull the saturation down a little, as a
 * shop's dust and its light do.
 * @param {THREE.Color} c
 */
function settle(c) {
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s * 0.78, hsl.l);
  return c;
}

/** @param {THREE.Material} m */
function realMaterial(m) {
  let r = swapped.get(m);
  if (r) return r;
  const t = /** @type {THREE.MeshToonMaterial} */ (m);
  const hex = t.color.getHex();
  const paint = PAINT.has(hex);
  // Car paint: a base coat with a little flake under a clear coat gone slightly soft with
  // washing. Its colour carries it, not the room's reflection.
  /** @type {Finish} */
  const f = paint ? { metalness: 0.25, roughness: 0.5, clearcoat: 0.8, env: 0.8, deep: 0.62 } : finishOf.get(hex) ?? { metalness: 0, roughness: 0.85, env: 0.4, grain: 'powder' };
  const o = {
    color: paint || f.vivid ? t.color.clone() : settle(t.color.clone()), map: t.map, roughness: f.roughness, metalness: f.metalness, envMapIntensity: f.env,
    // The drawn look gives everything a breath of the ink colour, so nothing goes fully black. In
    // a lit room that is a grey film over every shadow: only what truly glows keeps its light.
    emissive: t.emissive.getHex() === INK ? 0x000000 : t.emissive, emissiveIntensity: t.emissiveIntensity,
    transparent: t.transparent, opacity: t.opacity, side: t.side, depthWrite: t.depthWrite,
    // No outline is drawn over it here, so it need not be pushed back from one.
    polygonOffset: false,
  };
  if (f.deep) o.color.multiplyScalar(f.deep);
  r = f.clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: f.clearcoat, clearcoatRoughness: 0.09 }) : new THREE.MeshStandardMaterial(o);
  if (f.grain) grained(r, f.grain);
  swapped.set(m, r);
  return r;
}

/** Turned once per size, and shared. @type {Map<string, THREE.BufferGeometry>} */
const turned = new Map();
/**
 * A cylinder as a lathe leaves it: round, its ends' edges broken so they catch the light.
 * @param {THREE.CylinderGeometry} g
 */
function turnedCylinder(g) {
  const { radiusTop: a, radiusBottom: b, height: h, radialSegments: n } = g.parameters;
  const axis = g.userData.axis;
  const big = Math.max(a, b);
  const c = Math.min(0.006, big * 0.14, h * 0.2);
  const seg = n <= 8 ? n : Math.min(40, Math.max(n, Math.round(16 + big * 160)));
  const key = [a, b, h, seg, axis].map((x) => (typeof x === 'number' ? x.toFixed(4) : x)).join();
  let t = turned.get(key);
  if (!t) {
    // Each face its own ring of points, so the flats stay flat and the bevels sharp.
    const p = (x, y) => new THREE.Vector2(Math.max(0, x), y);
    const y = h / 2;
    const rings = [[p(0, -y), p(b - c, -y)], [p(b - c, -y), p(b, -y + c)], [p(b, -y + c), p(a, y - c)], [p(a, y - c), p(a - c, y)], [p(a - c, y), p(0, y)]];
    t = /** @type {THREE.BufferGeometry} */ (mergeGeometries(rings.map((r) => new THREE.LatheGeometry(r, seg))));
    if (axis === 'x') t.rotateZ(Math.PI / 2);
    if (axis === 'z') t.rotateX(Math.PI / 2);
    turned.set(key, t);
  }
  const out = t.clone();
  // Kept for code that asks a part how big it is.
  Object.assign(out, { parameters: g.parameters });
  return out;
}

/**
 * Swap every toon material under `root` for its real one. Cheap to call again after parts
 * of the scene are rebuilt: what is already real is passed over.
 * @param {THREE.Object3D} root
 */
export function realize(root) {
  root.traverse((o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    if (!mesh.isMesh) return;
    const cy = /** @type {THREE.CylinderGeometry} */ (mesh.geometry);
    if (cy.type === 'CylinderGeometry' && cy.userData.axis && !cy.parameters.openEnded && cy.parameters.radiusTop > 0.012) {
      mesh.geometry = turnedCylinder(cy);
      cy.dispose();
    }
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => (m.type === 'MeshToonMaterial' ? realMaterial(m) : m));
    else if (mesh.material?.type === 'MeshToonMaterial') mesh.material = realMaterial(mesh.material);
  });
}

/**
 * A sealed concrete floor: grey, mottled where it was trowelled and where it has worn, with
 * saw-cut control joints on a grid. Drawn once into a canvas.
 * @param {number} w @param {number} d metres the floor covers
 * @returns {THREE.MeshStandardMaterial}
 */
export function concreteFloor(w, d) {
  const px = 64; // canvas pixels a metre
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * px / 2);
  cv.height = Math.round(d * px / 2);
  const g = cv.getContext('2d');
  const base = new THREE.Color(W.floorShop);
  if (g) {
    g.fillStyle = `#${base.getHexString()}`;
    g.fillRect(0, 0, cv.width, cv.height);
    // Mottling: soft blotches a little lighter and darker than the slab, seeded so it never changes.
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 900; i += 1) {
      const c = base.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
      g.globalAlpha = 0.18;
      g.fillStyle = `#${c.getHexString()}`;
      g.beginPath();
      g.arc(rnd() * cv.width, rnd() * cv.height, 4 + rnd() * 26, 0, Math.PI * 2);
      g.fill();
    }
    // Control joints every 3 m each way, as a slab this size is cut.
    g.globalAlpha = 0.9;
    g.strokeStyle = W.floorShopJoint;
    g.lineWidth = 1;
    const step = (3 * px) / 2;
    for (let x = step; x < cv.width; x += step) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, cv.height); g.stroke(); }
    for (let y = step; y < cv.height; y += step) { g.beginPath(); g.moveTo(0, y); g.lineTo(cv.width, y); g.stroke(); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0 });
}

/**
 * The room's light: what its walls and ceiling bounce back, for metal to reflect, from
 * three.js's own neutral room. Made once per renderer.
 * @param {THREE.WebGLRenderer} renderer
 */
export function roomReflections(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return tex;
}

/**
 * What the cars mirror: a dark room with a few long narrow lamps in it, as a car is lit to be
 * looked at. The shop's own panorama is an even grey from where a car stands, and a clear coat
 * over an even grey is satin plastic: it is the strips running along a panel that show its shape.
 * @param {THREE.WebGLRenderer} renderer
 */
export function carReflections(renderer) {
  const s = new THREE.Scene();
  const flat = (/** @type {number} */ v, warm = 0) => new THREE.MeshBasicMaterial({ color: new THREE.Color(v * (1 + warm), v, v * (1 - warm)), side: THREE.DoubleSide });
  const add = (/** @type {THREE.BufferGeometry} */ g, /** @type {THREE.Material} */ m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); s.add(o); return o; };
  add(new THREE.BoxGeometry(16, 6, 15), flat(0.055), 0, 2);
  // The slab throws a little back up: the sills and the tail are never quite black.
  add(new THREE.PlaneGeometry(16, 15).rotateX(-Math.PI / 2), flat(0.13, 0.04), 0, -0.9);
  // One broad soft light over the car, fading out on every side. Rows of tubes read as strip
  // lights on a flat panel, but on a nose or a rear screen that curves both ways each one
  // closes into a hook, and a hook looks drawn on.
  for (let i = -6; i <= 6; i += 1) {
    for (let k = -9; k <= 9; k += 1) {
      const fade = (Math.cos((i / 7) * Math.PI / 2) * Math.cos((k / 10) * Math.PI / 2)) ** 1.4;
      add(new THREE.BoxGeometry(0.41, 0.05, 0.61), flat(0.04 + 1.9 * fade, 0.03), i * 0.4, 3.5, k * 0.6);
    }
  }
  // Each wall washed from above, brightest at the top: a horizon for the flanks.
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, 0.5, 11), flat(0.55, 0.06), sx * 7.6, 2.5);
    add(new THREE.BoxGeometry(0.05, 1.2, 12), flat(0.13, 0.1), sx * 7.7, 1.3);
  }
  for (const sz of [-1, 1]) {
    add(new THREE.BoxGeometry(12, 1.2, 0.05), flat(0.16, 0.12), 0, 1.0, sz * 7.2);
  }
  // The windows either side, the sky in them: the bright band a car's shoulder line catches.
  for (const sx of [-1, 1]) for (const z of [-1.7, 1.8]) add(new THREE.BoxGeometry(0.05, 1.5, 2.8), flat(1.5, -0.08), sx * 7.4, 2.6, z);
  const pm = new THREE.PMREMGenerator(renderer);
  // Drawn at twice the size fromScene() has, or a tube's edge is a smear. Not on a phone: the
  // two pictures made of it are 25 MB each there, a third of all the shop holds.
  const cube = new THREE.WebGLCubeRenderTarget(isTouch() ? 256 : 512, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, s);
  const tex = pm.fromCubemap(cube.texture).texture;
  cube.dispose();
  pm.dispose();
  s.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh) { m.geometry.dispose(); /** @type {THREE.Material} */ (m.material).dispose(); } });
  return tex;
}

/** One soft round-cornered dab, drawn once, for every contact shadow. @type {THREE.Texture|null} */
let dab = null;
/**
 * The dark where a thing meets the floor, that neither the lamps' shadows nor the bake has:
 * densest at its foot, gone a hand's width out.
 * @param {number} w @param {number} d what stands there, metres @param {number} [reach] how far past it the dark runs
 */
export function contactShadow(w, d, reach = 0.16, strength = 0.85) {
  if (!dab) {
    const n = 64;
    const px = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
      const u = Math.max(0, Math.abs((x + 0.5) / n * 2 - 1) - 0.45) / 0.55;
      const v = Math.max(0, Math.abs((y + 0.5) / n * 2 - 1) - 0.45) / 0.55;
      const t = Math.max(0, 1 - Math.hypot(u, v));
      px[(y * n + x) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
    dab = new THREE.DataTexture(px, n, n);
    dab.magFilter = THREE.LinearFilter;
    dab.minFilter = THREE.LinearFilter;
    dab.needsUpdate = true;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w + reach * 2, d + reach * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: dab, transparent: true, opacity: strength, depthWrite: false, toneMapped: false }));
  m.position.y = 0.014;
  m.renderOrder = 1;
  m.userData.dynamic = true;
  return m;
}

/**
 * The film the shop is shot on: Blender's AgX, which holds the light tubes and the sun without
 * clipping them, with its "punchy" look laid over it. Plain AgX turns a red cover pink and lifts
 * the blacks to grey.
 * @param {THREE.WebGLRenderer} renderer
 */
export function shopFilm(renderer) {
  const plain = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(plain, `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = pow( max( AgXToneMapping( color ), vec3( 0.0 ) ), vec3( 1.0 / 2.2 ) );
  c = pow( c, vec3( 1.14 ) ) * 1.03;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = clamp( mix( vec3( l ), c, 1.16 ), 0.0, 1.0 );
  return pow( c, vec3( 2.2 ) );
}`);
  renderer.toneMapping = THREE.CustomToneMapping;
}
