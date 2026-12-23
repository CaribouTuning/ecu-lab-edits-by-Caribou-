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

import { THREE } from '../world/gfx.js';
import { MIRROR, MIRROR_PARS } from './floorMirror.js';

import glbUrl from './shop/shop.glb?url';
import envUrl from './shop/shop_env.hdr?url';
import skyUrl from './shop/window_sky.jpg?url';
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
 * @property {THREE.Texture} env the room seen from its middle, as an equirectangular HDR
 */

/**
 * Fetch and set up the baked shop. Resolves to null if anything is missing.
 * @returns {Promise<BakedShop|null>}
 */
export async function loadBakedShop() {
  try {
    const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf, env, sky] = await Promise.all([gl.loadAsync(glbUrl), new RGBELoader().loadAsync(envUrl), new THREE.TextureLoader().loadAsync(skyUrl)]);
    env.mapping = THREE.EquirectangularReflectionMapping;
    /** @type {Record<string, THREE.Group>} */
    const groups = {};
    for (const name of ['shell', 'over', 'dress', 'glow']) {
      const node = gltf.scene.getObjectByName(name);
      const g = new THREE.Group();
      g.name = `baked-${name}`;
      if (node) {
        node.updateMatrixWorld(true);
        node.traverse((o) => {
          const mesh = /** @type {THREE.Mesh} */ (o);
          if (!mesh.isMesh) return;
          setUp(mesh, name, meta.lightmaps[name]?.scale ?? 1);
        });
        g.add(node);
      }
      groups[name] = g;
    }
    // The lights' faces belong with what hangs them.
    groups.over.add(groups.glow);
    // The windows: the sky beyond, the glass, and the sun's shafts through them. They stay
    // with the walls, drawn in every view.
    const m = /** @type {any} */ (meta);
    if (m.windows) groups.shell.add(windows(m, sky));
    return { shell: groups.shell, over: groups.over, dress: groups.dress, env };
  } catch {
    return null;
  }
}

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
      return new THREE.MeshBasicMaterial({ color: c.multiplyScalar(src.name.startsWith('glow_accent') ? 3.2 : 5), toneMapped: true });
    }
    // shop.py writes each lightmap as the emissive texture on the second UV set (glTF keeps
    // a second set only for a texture that uses it): it is the light map, not a glow.
    const lightMap = src.emissiveMap;
    if (lightMap) lightMap.anisotropy = 4;
    src.lightMap = lightMap;
    src.emissiveMap = null;
    src.emissive.setRGB(0, 0, 0);
    src.side = THREE.FrontSide;
    // Blender's diffuse light is radiance for a white surface: three.js wants irradiance.
    src.lightMapIntensity = Math.PI * scale;
    const finish = /** @type {keyof typeof REFLECT} */ (finishOf(src.name));
    src.envMapIntensity = REFLECT[finish] ?? 0.5;
    if (src.name.startsWith('floor_epoxy')) {
      // The epoxy's look is its mirror: sharper and darker underneath than Blender's export
      // makes it (its roughness map scaled down, its base a shade darker), so the battens
      // stand in it as streaks the way they do in a sealed shop floor.
      // One even roughness: the photo texture's scratches turned the windows' reflections
      // into white scuffs.
      src.roughnessMap = null;
      src.roughness = 0.14;
      src.envMapIntensity = 1.5;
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
        .replace('#include <lights_fragment_maps>', polished ? `${NO_IBL_DIFFUSE}\n\tvec4 live = mirrorAt( vBoxPos );\n\tradiance = radiance * ( 1.0 - live.a ) + live.rgb * 1.5;` : NO_IBL_DIFFUSE)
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

/**
 * Each window as the room sees it: a sky beyond the opening (a photographed sky, Poly Haven's
 * CC0 "Kloofendal 48d partly cloudy"), a pane of glass that mirrors the room, and where the sun
 * comes in, a shaft of light from the opening to where it lands (the patch itself is baked).
 * @param {{windows: number[][], winH: number, sun: number[], skylights?: number[][]}} m
 * @param {THREE.Texture} sky
 */
function windows(m, sky) {
  const g = new THREE.Group();
  g.name = 'windows';
  sky.colorSpace = THREE.SRGBColorSpace;
  const sun = new THREE.Vector3(...m.sun).normalize();
  const shaft = shaftMaterial();
  m.windows.forEach(([x, y, z, ry, w], i) => {
    const h = m.winH;
    const inward = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    const right = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    const centre = new THREE.Vector3(x, y, z);
    // The sky, half a metre out, a little larger than the opening so its edges never show.
    const t = sky.clone();
    t.offset.x = (i * 0.31) % 1;
    t.repeat.x = 0.55;
    t.wrapS = THREE.RepeatWrapping;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.2, h + 0.9), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.9, 1.9, 1.9), fog: false }));
    pane.position.copy(centre).addScaledVector(inward, -0.55);
    pane.rotation.y = ry;
    g.add(pane);
    // The glass: nearly clear, catching the room's light.
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 1, depthWrite: false,
    }));
    glass.position.copy(centre).addScaledVector(inward, -0.06);
    glass.rotation.y = ry;
    g.add(glass);
    if (sun.dot(inward) > 0.05) g.add(sunShaft(centre, right, w, h, sun, shaft));
  });
  // The skylights: the same sun, coming down through the roof.
  const [across, back] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)];
  for (const [x, y, z, w, d] of m.skylights ?? []) {
    g.add(sunShaft(new THREE.Vector3(x, y, z), across, w, d, sun, shaft, back));
  }
  return g;
}

/** Where a ray from p along d leaves the room (the floor, the side walls, the open front). */
function exitT(/** @type {THREE.Vector3} */ p, /** @type {THREE.Vector3} */ d) {
  let t = d.y < 0 ? p.y / -d.y : Infinity;
  if (d.x > 0) t = Math.min(t, (ROOM.max[0] - p.x) / d.x);
  if (d.x < 0) t = Math.min(t, (ROOM.min[0] - p.x) / d.x);
  if (d.z > 0) t = Math.min(t, (ROOM.max[2] - p.z) / d.z);
  return t;
}

/**
 * The column of sunlit air from a window to where the light lands: four faces from the
 * opening's edges along the sun, faint, fading with distance and where seen edge-on, so it
 * reads as light in dusty air rather than as a solid.
 * @param {THREE.Vector3} centre @param {THREE.Vector3} right @param {number} w @param {number} h
 * @param {THREE.Vector3} sun @param {THREE.Material} material
 * @param {THREE.Vector3} [up] the opening's other edge: level for a skylight
 */
function sunShaft(centre, right, w, h, sun, material, up = new THREE.Vector3(0, 1, 0)) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    centre.clone().addScaledVector(right, (a * w) / 2).addScaledVector(up, (b * h) / 2));
  const ends = corners.map((c) => c.clone().addScaledVector(sun, exitT(c, sun)));
  const pos = [];
  const along = [];
  for (let k = 0; k < 4; k += 1) {
    const a = corners[k];
    const b = corners[(k + 1) % 4];
    const a2 = ends[k];
    const b2 = ends[(k + 1) % 4];
    pos.push(...a.toArray(), ...b.toArray(), ...b2.toArray(), ...a.toArray(), ...b2.toArray(), ...a2.toArray());
    along.push(0, 0, 1, 0, 1, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 2;
  return mesh;
}

/** Additive, soft at its ends and at its silhouettes. */
function shaftMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(1.0, 0.82, 0.6) }, strength: { value: 0.07 } },
    vertexShader: `
      attribute float along;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vAlong = along;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float strength;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float face = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.0);
        float ends = smoothstep(0.0, 0.08, vAlong) * (1.0 - smoothstep(0.7, 1.0, vAlong));
        float fade = 1.0 - 0.6 * vAlong;
        gl_FragColor = vec4(color * strength * face * ends * fade, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** The finish shop.py gave a material, by its name. @param {string} name */
function finishOf(name) {
  if (/^floor/.test(name)) return 'floor';
  if (/chrome/.test(name)) return 'chrome';
  if (/glass/.test(name)) return 'glass';
  if (/steel_bright|aluminium|galvanised|cast_alloy|tread/.test(name)) return 'metal';
  if (/paint_red|paint_black|paint_blue|bottle/.test(name)) return 'gloss';
  if (/rubber|tyre|cardboard|wall_block|ceiling/.test(name)) return 'matte';
  return 'satin';
}
