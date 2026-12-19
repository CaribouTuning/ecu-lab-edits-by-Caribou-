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

import glbUrl from './shop/shop.glb?url';
import envUrl from './shop/shop_env.hdr?url';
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
    const [gltf, env] = await Promise.all([gl.loadAsync(glbUrl), new RGBELoader().loadAsync(envUrl)]);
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
    if (group === 'glow') {
      // A light's face: as bright as the panel it is, drawn without light falling on it.
      const c = src.emissive.clone();
      return new THREE.MeshBasicMaterial({ color: c.multiplyScalar(1.6), toneMapped: true });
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
    src.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_fragment_maps>', NO_IBL_DIFFUSE)
        // The game's own lights are for what it draws into the room: the room's light is baked.
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct(a, b, c, d, e, f, g)');
    };
    src.customProgramCacheKey = () => 'baked';
    return src;
  });
  mesh.material = Array.isArray(mesh.material) ? out : out[0];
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
