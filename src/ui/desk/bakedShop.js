/**
 * The shop's building and everything in it that never moves, modelled and lit in Blender
 * (scripts/blender/shop.py) and baked: its light is in lightmaps, so the room has the soft
 * shadows, the bounce off the floor and the dark corners that real-time lights cannot give
 * it. The room as seen from the middle of the floor (`shop_env.hdr`) lights and is reflected
 * in everything the game draws into it (the cars, the engine, the stations).
 *
 * If any of it fails to load, the shop is drawn as it was before (shopScene.js keeps the
 * code that builds it), so a missing file never leaves a black room.
 */

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { world as W } from '../tokens.js';
import { THREE } from '../world/gfx.js';
import { MIRROR, MIRROR_PARS } from './floorMirror.js';

import { fetchAsset } from './packedAsset.js';
import { shopFiles } from './shopFiles.js';
import meta from './shop/shop.json';

/**
 * How much of the room each finish mirrors, on top of its roughness. A baked surface's own
 * light is in its lightmap; this is only the reflection.
 */
const REFLECT = { floor: 0.9, gloss: 1, satin: 0.7, matte: 0.35, metal: 1, chrome: 1, glass: 1 };

/**
 * A lightmapped surface takes its diffuse light from the lightmap alone: the room's light is
 * already in it, so the environment adds only reflections, never a second share of diffuse.
 */
const NO_IBL_DIFFUSE = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');

/**
 * @typedef {object} BakedShop
 * @property {THREE.Group} shell the slab, the walls, the door, the frames' columns: always drawn
 * @property {THREE.Group} over what spans the room overhead (roof, rafters, lights): lifted off for the view from above
 * @property {THREE.Group} dress the benches, racking, tools and the rest
 * @property {{carts: THREE.Group, desk: THREE.Group, lift: THREE.Group, dyno: THREE.Group}} stations the furniture
 *   the game stands its screens and cars on, each lit with the room
 * @property {number[]|null} sun the way the late sun travels, as baked
 * @property {number[][]} windows each window's centre, turn and width @property {number} winH
 * @property {THREE.Texture|null} env the room seen from its middle, as an equirectangular HDR
 */

/**
 * Fetch and set up the baked shop. Resolves to null if anything is missing.
 * @param {(share: number) => void} [onProgress] how much of it is in, 0 to 1
 * @returns {Promise<BakedShop|null>}
 */
export async function loadBakedShop(onProgress) {
  try {
    const { glbUrl, envUrl } = shopFiles();
    const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const pano = new RGBELoader();
    const [gltf, env] = await Promise.all([
      fetchAsset(glbUrl, onProgress).then((b) => gl.parseAsync(b, '')),
      fetchAsset(envUrl).then((b) => panorama(pano.parse(b))),
    ]);
    env.mapping = THREE.EquirectangularReflectionMapping;
    /** @type {Record<string, THREE.Group>} */
    const groups = {};
    for (const name of ['shell', 'over', 'dress', 'carts', 'desk', 'lift', 'dyno', 'glow']) {
      const node = gltf.scene.getObjectByName(name);
      const g = new THREE.Group();
      g.name = `baked-${name}`;
      if (node) {
        node.updateMatrixWorld(true);
        node.traverse((o) => {
          const mesh = /** @type {THREE.Mesh} */ (o);
          if (!mesh.isMesh) return;
          setUp(mesh, name, meta.lightmaps[/** @type {keyof typeof meta.lightmaps} */ (name)]?.scale ?? 1);
        });
        g.add(node);
      }
      groups[name] = g;
    }
    // The lights' faces belong with what hangs them.
    groups.over.add(groups.glow);
    // The windows: the afternoon sky beyond, and the glass. They stay with the walls, drawn in
    // every view.
    const m = /** @type {any} */ (meta);
    if (m.windows) groups.shell.add(windows(m));
    return {
      shell: groups.shell, over: groups.over, dress: groups.dress, env,
      stations: { carts: groups.carts, desk: groups.desk, lift: groups.lift, dyno: groups.dyno },
      sun: m.sun ?? null, windows: m.windows ?? [], winH: m.winH ?? 1,
    };
  } catch (e) {
    console.error(e);
    return null;
  }
}

/**
 * The panorama as a texture, set as RGBELoader's own `load` sets one.
 * @param {any} px what its `parse` returned
 */
function panorama(px) {
  const t = new THREE.DataTexture(px.data, px.width, px.height, THREE.RGBAFormat, px.type);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

/**
 * Once a picture is on the graphics card its unpacked copy on the page is dead weight: 85 MB of
 * them on a phone, 214 MB on a computer, held for as long as the shop was open. A lost picture
 * is no reason to keep them: the shop is then loaded afresh (useStage.js).
 * @param {THREE.Texture} t
 */
function letGo(t) {
  t.onUpdate = () => { /** @type {Partial<ImageBitmap>} */ (t.image)?.close?.(); };
}

/** Materials already set up: several things share one (the crates), and its light is moved over once. */
const done = new WeakSet();

/**
 * @param {THREE.Mesh} mesh @param {string} group
 * @param {number} scale the lightmap's bright end, in Blender's units
 */
function setUp(mesh, group, scale) {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const out = mats.map((m) => {
    const src = /** @type {THREE.MeshStandardMaterial} */ (m);
    if (group === 'glow' && src.name.startsWith('glow_window')) {
      // The bake's own sky pane, there for the panorama: the game draws a real sky instead.
      mesh.visible = false;
      return src;
    }
    if (group === 'glow') {
      // A light's face: as bright as the panel it is, drawn without light falling on it.
      const c = src.emissive.clone();
      return new THREE.MeshBasicMaterial({ color: c.multiplyScalar(src.name.startsWith('glow_roof') ? 2.2 : 3), toneMapped: true });
    }
    if (done.has(src)) return src;
    done.add(src);
    // Its pictures did not load (a page that may not open them): nothing else lights this room,
    // so the shop is drawn as it was before the bake.
    if (!src.emissiveMap) throw new Error(`lightmap missing: ${src.name}`);
    // shop.py writes each lightmap as the emissive texture on the second UV set (glTF keeps
    // a second set only for a texture that uses it): it is the light map, not a glow.
    const lightMap = src.emissiveMap;
    lightMap.anisotropy = 4;
    for (const t of new Set([src.map, src.normalMap, src.roughnessMap, src.metalnessMap, src.aoMap, lightMap])) if (t) letGo(t);
    src.lightMap = lightMap;
    src.emissiveMap = null;
    src.emissive.setRGB(0, 0, 0);
    src.side = THREE.FrontSide;
    // Blender's diffuse light is radiance for a white surface: three.js wants irradiance.
    src.lightMapIntensity = Math.PI * scale;
    const tone = TONE.find(([k]) => src.name.startsWith(k));
    if (tone) src.color.multiply(new THREE.Color().setRGB(tone[1], tone[2], tone[3]));
    if (src.name.startsWith('tread_plate')) src.normalScale.multiplyScalar(0.5);
    const finish = /** @type {keyof typeof REFLECT} */ (finishOf(src.name));
    // Overhead, the reflection is of the lit floor, which paled the dark roof steel.
    src.envMapIntensity = (REFLECT[finish] ?? 0.5) * (group === 'over' ? 0.15 : 1);
    if (src.name.startsWith('floor_epoxy')) {
      // The epoxy's look is its mirror: sharper and darker underneath than Blender's export
      // makes it (its roughness map scaled down, its base a shade darker), so the battens
      // stand in it as streaks the way they do in a sealed shop floor.
      // One even roughness: the photo texture's scratches turned the windows' reflections
      // into white scuffs.
      src.roughnessMap = null;
      src.roughness = 0.34;
      src.envMapIntensity = 0.8;
    }
    const polished = src.name.startsWith('floor_epoxy');
    src.onBeforeCompile = (shader) => {
      if (polished) Object.assign(shader.uniforms, MIRROR);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBoxPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvBoxPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${BOX_PROJECT}${polished ? MIRROR_PARS : ''}`)
        .replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\t\treflectVec = boxProject( reflectVec );')
        .replace('#include <lights_fragment_maps>', polished ? `${NO_IBL_DIFFUSE}\n\tvec4 live = mirrorAt( vBoxPos );\n\tradiance = radiance * ( 1.0 - live.a ) + live.rgb * 0.7;` : NO_IBL_DIFFUSE)
        // The game's own lights are for what it draws into the room: the room's light is baked.
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct(a, b, c, d, e, f, g)');
    };
    src.customProgramCacheKey = () => (polished ? 'baked-floor' : 'baked');
    return src;
  });
  mesh.material = Array.isArray(mesh.material) ? out : out[0];
}

/**
 * Reflections that land where the room is: the panorama was taken from one point, so a
 * reflected ray is carried to the room's box first and looked up from the panorama's centre
 * (box-projected environment mapping). Without it the battens mirrored in the epoxy floor
 * slid with the camera as if they hung at infinity.
 */
// The room's box and where the panorama was taken from (shop.py: building() and the pano camera).
const ROOM = { min: [-8, 0, -7.08], max: [8, 5, 7.2], eye: [0, 1.4, 0.5] };
const fmt = (/** @type {number[]} */ v) => `vec3(${v.map((x) => x.toFixed(3)).join(', ')})`;
const BOX_PROJECT = `
varying vec3 vBoxPos;
vec3 boxProject( vec3 v ) {
  vec3 bmin = ${fmt(ROOM.min)};
  vec3 bmax = ${fmt(ROOM.max)};
  vec3 rmax = ( bmax - vBoxPos ) / v;
  vec3 rmin = ( bmin - vBoxPos ) / v;
  vec3 r = mix( rmin, rmax, step( 0.0, v ) );
  float t = min( min( r.x, r.y ), r.z );
  return normalize( vBoxPos + v * t - ${fmt(ROOM.eye)} );
}`;

/** The late afternoon: what stands outside the windows. */
function afternoonSky() {
  const cv = document.createElement('canvas');
  cv.width = 4; cv.height = 128;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    for (const [at, c] of /** @type {Array<[number, string]>} */ (W.windowSky)) grad.addColorStop(at, c);
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 128);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Each window as the room sees it: the sky beyond the opening, and a pane of glass that
 * mirrors the room.
 * @param {{windows: number[][], winH: number}} m
 */
function windows(m) {
  const g = new THREE.Group();
  g.name = 'windows';
  const sky = new THREE.MeshBasicMaterial({ map: afternoonSky(), fog: false });
  const clear = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 1, depthWrite: false,
  });
  for (const [x, y, z, ry, w] of m.windows) {
    const inward = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    const centre = new THREE.Vector3(x, y, z);
    // Half a metre out, a little larger than the opening so its edges never show.
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.2, m.winH + 0.9), sky);
    pane.position.copy(centre).addScaledVector(inward, -0.55);
    pane.rotation.y = ry;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, m.winH), clear);
    glass.position.copy(centre).addScaledVector(inward, -0.06);
    glass.rotation.y = ry;
    g.add(pane, glass);
  }
  return g;
}

/**
 * Bench colours seen across a lit shop: strong paints taken down so the cars stay the brightest
 * colour in it, and the dyno's plate, a photograph of a brown one, to a neutral dark steel.
 * Each a name's start and what its red, green and blue are multiplied by.
 * @type {Array<[string, number, number, number]>}
 */
const TONE = [['paint_red', 0.66, 0.95, 1.1], ['paint_blue', 0.95, 0.8, 0.7], ['tread_plate', 0.62, 0.68, 0.84]];

/** The finish shop.py gave a material, by its name. @param {string} name */
function finishOf(name) {
  if (/^floor/.test(name)) return 'floor';
  if (/chrome/.test(name)) return 'chrome';
  if (/glass/.test(name)) return 'glass';
  if (/steel_bright|aluminium|galvanised|cast_alloy|tread/.test(name)) return 'metal';
  if (/paint_red|paint_black|paint_blue|paint_yellow|bottle|mug/.test(name)) return 'gloss';
  if (/rubber|tyre|cardboard|wall_block|wall_brick|wall_plaster|ceiling/.test(name)) return 'matte';
  return 'satin';
}

/**
 * The room's shell as the sun meets it: the wall it comes over, with its window openings and
 * their glazing bars, the roof and the wall's run past the open front. Never seen; it is there
 * so the live sun falls on the cars and the engine through the same panes it was baked through.
 * @param {BakedShop} shop
 */
export function sunBlocker(shop) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const add = (/** @type {THREE.BufferGeometry} */ geo, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.userData.dynamic = true;
    g.add(m);
  };
  // Drawn in the wall's own plane, z along the room, then stood up at x = -8.
  const wall = new THREE.Shape([[-7.2, 0], [19, 0], [19, 5.4], [-7.2, 5.4]].map(([a, b]) => new THREE.Vector2(a, b)));
  for (const [x, y, z, , w] of shop.windows) {
    if (x > -7) continue;
    const h = shop.winH;
    wall.holes.push(new THREE.Path([[z - w / 2, y - h / 2], [z + w / 2, y - h / 2], [z + w / 2, y + h / 2], [z - w / 2, y + h / 2]].map(([a, b]) => new THREE.Vector2(a, b))));
    for (const i of [1, 2]) add(new THREE.BoxGeometry(0.05, h, 0.04), -7.97, y, z - w / 2 + (w / 3) * i);
    add(new THREE.BoxGeometry(0.05, 0.04, w), -7.97, y, z);
  }
  add(new THREE.ShapeGeometry(wall).rotateY(-Math.PI / 2), -8);
  add(new THREE.PlaneGeometry(17, 27).rotateX(-Math.PI / 2), 0, 5.05, 6);
  return g;
}
