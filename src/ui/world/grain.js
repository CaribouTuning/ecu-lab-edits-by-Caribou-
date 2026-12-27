/**
 * Scanned surfaces for the machines, the cars and the engine: the pebble of a casting, the
 * lay of a brushed face, the peel of powder coat, moulded plastic, rubber. Each is a normal
 * and a roughness map (scripts/blender/pack_surfaces.py, from ambientCG's CC0 scans), laid on
 * from the three sides of a part, so the parts need no UVs. A perfectly even material mirrors
 * evenly, and that is what reads as plastic.
 */

import { THREE } from './gfx.js';
import cast from './surfaces/cast.webp?url';
import machined from './surfaces/machined.webp?url';
import plastic from './surfaces/plastic.webp?url';
import powder from './surfaces/powder.webp?url';
import rubber from './surfaces/rubber.webp?url';
import steel from './surfaces/steel.webp?url';

/**
 * @typedef {object} Grain
 * @property {string} url the packed scan: normal x, normal y, roughness about its mean
 * @property {number} tile how wide one copy of it is, metres
 * @property {number} bump how strongly it tips the surface
 * @property {number} rough how much of its roughness variation is kept
 * @property {number} shade how much the rough patches darken: dust, wear, oil
 */

/** @type {Record<string, Grain>} */
export const GRAIN = {
  cast: { url: cast, tile: 0.16, bump: 0.8, rough: 0.2, shade: 0.02 },
  machined: { url: machined, tile: 0.3, bump: 0.8, rough: 1.0, shade: 0.12 },
  steel: { url: steel, tile: 0.5, bump: 0.5, rough: 0.45, shade: 0.06 },
  powder: { url: powder, tile: 0.25, bump: 0.9, rough: 1.0, shade: 0.15 },
  plastic: { url: plastic, tile: 0.2, bump: 1.0, rough: 1.0, shade: 0.15 },
  rubber: { url: rubber, tile: 0.18, bump: 1.2, rough: 1.2, shade: 0.35 },
};

/** Flat and even, until the scan is in. */
const NEUTRAL = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
NEUTRAL.needsUpdate = true;

/** One texture a finish, shared. @type {Map<string, {value: THREE.Texture}>} */
const scans = new Map();
/** Asked for once a scan is in, so a still picture is drawn again. @type {Set<() => void>} */
const waiting = new Set();

/** @param {() => void} fn @returns {() => void} stop asking */
export function onSurfaces(fn) {
  waiting.add(fn);
  return () => waiting.delete(fn);
}

/** A phone holds the scan at half size, a quarter of the memory. @param {THREE.Texture} t @returns {THREE.Texture} */
function halved(t) {
  const im = /** @type {HTMLImageElement} */ (t.image);
  const c = document.createElement('canvas');
  c.width = im.width / 2; c.height = im.height / 2;
  const g = c.getContext('2d');
  if (!g) return t;
  g.drawImage(im, 0, 0, c.width, c.height);
  return new THREE.CanvasTexture(c);
}

/** @param {string} kind */
function scanOf(kind) {
  let u = scans.get(kind);
  if (u) return u;
  u = { value: NEUTRAL };
  scans.set(kind, u);
  const slot = u;
  if (typeof Image !== 'undefined') {
    new THREE.TextureLoader().load(GRAIN[kind].url, (full) => {
      const t = ONE_SIDE ? halved(full) : full;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      slot.value = t;
      for (const fn of waiting) fn();
    });
  }
  return u;
}

/** A phone reads the scan once a pixel, from the side the part mostly faces; a computer blends all three. */
const ONE_SIDE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const HEAD = `
uniform sampler2D surfaceScan;
uniform vec4 surfaceSet;
varying vec3 vSurfAt;
varying vec3 vSurfN;
uniform mat3 normalMatrix;`;

const READ = ONE_SIDE ? `
vec3 surfA = abs(surfN);
vec3 surfW = surfA.x > surfA.y && surfA.x > surfA.z ? vec3(1., 0., 0.) : surfA.y > surfA.z ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
vec3 surfDx = dFdx(surfP); vec3 surfDy = dFdy(surfP);
vec3 surfX = surfW.x > .5 ? textureGrad(surfaceScan, surfP.zy, surfDx.zy, surfDy.zy).xyz
  : surfW.y > .5 ? textureGrad(surfaceScan, surfP.xz, surfDx.xz, surfDy.xz).xyz
  : textureGrad(surfaceScan, surfP.xy, surfDx.xy, surfDy.xy).xyz;
vec3 surfY = surfX; vec3 surfZ = surfX;` : `
vec3 surfW = pow(abs(surfN), vec3(6.0));
surfW /= max(surfW.x + surfW.y + surfW.z, 1e-4);
vec3 surfX = texture2D(surfaceScan, surfP.zy).xyz;
vec3 surfY = texture2D(surfaceScan, surfP.xz).xyz;
vec3 surfZ = texture2D(surfaceScan, surfP.xy).xyz;`;

/**
 * @template {import('three').MeshStandardMaterial} M
 * @param {M} m @param {keyof typeof GRAIN} kind
 * @returns {M}
 */
export function grained(m, kind) {
  const g = GRAIN[kind];
  m.userData.grain = kind;
  m.onBeforeCompile = (s) => {
    s.uniforms.surfaceScan = scanOf(kind);
    s.uniforms.surfaceSet = { value: new THREE.Vector4(1 / g.tile, g.bump * 2, g.rough, g.shade) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurfAt;\nvarying vec3 vSurfN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfAt = position;\nvSurfN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${HEAD}`)
      // Seen from its three sides, each weighted by how squarely the part faces it.
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 surfN = vSurfN / max(length(vSurfN), 1e-4);
vec3 surfP = vSurfAt * surfaceSet.x;${READ}
float surfR = (dot(surfW, vec3(surfX.z, surfY.z, surfZ.z)) - 0.5) * 2.0;
diffuseColor.rgb *= clamp(1.0 - surfR * surfaceSet.w, 0.6, 1.3);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (1.0 + surfR * surfaceSet.z), 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 a = (surfX.xy - 0.5) * surfW.x; vec2 b = (surfY.xy - 0.5) * surfW.y; vec2 c = (surfZ.xy - 0.5) * surfW.z;
  vec3 tip = vec3(b.x + c.x, a.y + c.y, a.x + b.y) * surfaceSet.y;
  normal = normalize(normal + normalMatrix * tip * faceDirection);
}`);
  };
  // One shader for every finish: what differs is in the uniforms, so there is one to build.
  m.customProgramCacheKey = () => 'surface';
  return m;
}
