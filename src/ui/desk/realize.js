/**
 * The shop lit as a real room: every flat toon material in it swapped, once, for a physically
 * based one with the roughness and metalness of what it is made of.
 */

import { world as W } from '../tokens.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { THREE } from '../world/gfx.js';

const E = W.engine;
/**
 * `env` is how strongly the surface mirrors the room: a matte rubber barely, cast metal
 * dimly, glass and a clear-coated panel clearly. It is what makes a material read as what
 * it is when the colour alone cannot (black rubber against black plastic).
 * @type {Array<[string[], {metalness: number, roughness: number, env: number, clearcoat?: number, vivid?: boolean}]>}
 */
const FINISHES = [
  // Machined and cast aluminium, bright steel, chrome-ish trim.
  [[W.metal, W.metalLight, W.rim, W.brake, E.block, E.head, E.plenum, E.turbo, E.turboCold], { metalness: 0.9, roughness: 0.34, env: 1.2 }],
  // Polished and plated: the covers' bolts, the alternator, a billet pulley.
  [[E.polished, E.pulleyBright, E.bolt], { metalness: 1, roughness: 0.17, env: 1.35 }],
  [[E.copper, E.brass], { metalness: 1, roughness: 0.3, env: 1.2 }],
  // Stainless tube, mandrel bent and a little straw-coloured from its first heat.
  [[E.steel], { metalness: 1, roughness: 0.2, env: 1.3 }],
  // Candy over a metallic base, under a clear coat.
  [[E.coverRed, E.coverBlue, E.coverBlack], { metalness: 0.45, roughness: 0.3, env: 1.2, clearcoat: 1, vivid: true }],
  [[E.filterMedia, E.lead], { metalness: 0, roughness: 0.5, env: 0.6, vivid: true }],
  // Dull steel, cast iron, pulleys, a flywheel, a radiator core: metal, but dirty and rough.
  [[W.metalDark, W.steel, W.rimDark, W.corrugated, E.blockDark, E.blockIron, E.blockIronDark, E.headIron, E.pulley, E.flywheel, E.cooler], { metalness: 0.75, roughness: 0.48, env: 0.95 }],
  // Exhaust: heat-coloured mild steel.
  [[E.pipe, E.pipeHot], { metalness: 0.5, roughness: 0.7, env: 0.6 }],
  // Rubber: tyres, belts, hoses, casters, the black of things.
  [[W.tyre, W.tyreWall, W.rubber, W.black, E.belt, E.hose], { metalness: 0, roughness: 0.92, env: 0.25 }],
  // Moulded plastic: a sheen rubber does not have.
  [[W.plastic, E.plug], { metalness: 0, roughness: 0.42, env: 0.7 }],
  // Powder-coated equipment: the stands, the tool chests, the dyno's frame.
  [[E.stand, E.standDark, W.toolRed, W.toolBlue, W.toolYellow, W.hazard, W.floorStripe, E.cover, E.coverDark, E.coverOhv, E.filter, W.cone], { metalness: 0.05, roughness: 0.36, env: 0.9, clearcoat: 0.35 }],
  // A sealed epoxy floor: a dull sheen, not a mirror.
  [[W.floorEpoxy, W.floorEpoxyAlt, W.floorGrout, W.floorShop], { metalness: 0, roughness: 0.6, env: 0.6 }],
  // Glass.
  [[W.glass, W.glassDark, W.doorGlass, W.screenOff], { metalness: 0, roughness: 0.06, env: 1.8 }],
];
const PAINT = new Set(Object.values(W.paint).map((c) => new THREE.Color(c).getHex()));
const finishOf = new Map();
for (const [colors, f] of FINISHES) for (const c of colors) finishOf.set(new THREE.Color(c).getHex(), f);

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
  // Car paint: a metallic base coat under a hard clear coat, which is what mirrors the room.
  // A metallic base coat is smoother and deeper than a satin one: at roughness 0.4 the cars read
  // as pastel plastic. Its colour is kept as painted: the shop's dust is for its own surfaces.
  /** @type {{metalness: number, roughness: number, env: number, clearcoat?: number, vivid?: boolean}} */
  const f = paint ? { metalness: 0.55, roughness: 0.3, clearcoat: 1, env: 1.2 } : finishOf.get(hex) ?? { metalness: 0, roughness: 0.82, env: 0.5 };
  const o = {
    color: paint || f.vivid ? t.color.clone() : settle(t.color.clone()), map: t.map, roughness: f.roughness, metalness: f.metalness, envMapIntensity: f.env,
    emissive: t.emissive, emissiveIntensity: t.emissiveIntensity,
    transparent: t.transparent, opacity: t.opacity, side: t.side, depthWrite: t.depthWrite,
    // No outline is drawn over it here, so it need not be pushed back from one.
    polygonOffset: false,
  };
  r = f.clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: f.clearcoat, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial(o);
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
  c = pow( c, vec3( 1.28 ) ) * 1.04;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = clamp( mix( vec3( l ), c, 1.38 ), 0.0, 1.0 );
  return pow( c, vec3( 2.2 ) );
}`);
  renderer.toneMapping = THREE.CustomToneMapping;
}
