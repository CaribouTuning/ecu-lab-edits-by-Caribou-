/**
 * What the parts are made of: one material per finish, shared, on the scanned surfaces the shop's
 * machines use (grain.js). The castings and covers have their own set, so they can be seen
 * through or cut; the cut face is the back of the metal seen through the cut, painted flat,
 * the way a cutaway engine at a show is.
 */

import { world as W } from '../../tokens.js';
import { THREE } from '../gfx.js';
import { grained } from '../grain.js';

const E = W.engine;

/** `deep` darkens a palette colour drawn for a flat screen to the metal in a lit room, as realize.js does.
 * @type {Record<string, {color: string, deep: number, metalness: number, roughness: number, env: number, grain: keyof typeof import('../grain.js').GRAIN}>} */
const FINISH = {
  cast: { color: E.polished, deep: 0.25, metalness: 0.7, roughness: 0.58, env: 0.95, grain: 'cast' },
  iron: { color: E.blockIron, deep: 1, metalness: 0.5, roughness: 0.62, env: 0.8, grain: 'cast' },
  machined: { color: E.polished, deep: 0.62, metalness: 0.9, roughness: 0.34, env: 1, grain: 'machined' },
  alloy: { color: E.polished, deep: 0.4, metalness: 0.75, roughness: 0.42, env: 0.95, grain: 'machined' },
  forged: { color: E.pulleyBright, deep: 0.42, metalness: 0.8, roughness: 0.46, env: 0.95, grain: 'steel' },
  dark: { color: E.flywheel, deep: 0.75, metalness: 0.7, roughness: 0.5, env: 0.8, grain: 'steel' },
  bearing: { color: E.brass, deep: 0.5, metalness: 0.75, roughness: 0.42, env: 0.95, grain: 'machined' },
  hot: { color: E.pipe, deep: 0.9, metalness: 0.55, roughness: 0.68, env: 0.6, grain: 'cast' },
  stainless: { color: E.pulleyBright, deep: 0.62, metalness: 0.9, roughness: 0.38, env: 0.9, grain: 'machined' },
  cover: { color: E.cover, deep: 1.2, metalness: 0, roughness: 0.56, env: 0.6, grain: 'powder' },
  plastic: { color: E.plug, deep: 1.3, metalness: 0, roughness: 0.6, env: 0.5, grain: 'plastic' },
  rubber: { color: E.belt, deep: 1, metalness: 0, roughness: 0.9, env: 0.3, grain: 'rubber' },
};

/** @param {string} name @param {boolean} cutPaint metal seen from its back is a cut face @param {import('three').Plane[]} planes */
function make(name, cutPaint, planes) {
  const f = FINISH[name];
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(f.color).multiplyScalar(f.deep), metalness: f.metalness, roughness: f.roughness, envMapIntensity: f.env, vertexColors: true,
    ...(cutPaint ? { clippingPlanes: planes } : {}),
  });
  grained(m, f.grain);
  if (cutPaint) {
    const surface = m.onBeforeCompile;
    const paint = new THREE.Color(E.lead).multiplyScalar(0.62);
    m.onBeforeCompile = (s, r) => {
      surface.call(m, s, r);
      s.uniforms.cutPaint = { value: paint };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 cutPaint;')
        .replace('#include <opaque_fragment>', 'if (!gl_FrontFacing) outgoingLight = cutPaint;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'surface-cut';
  }
  return m;
}

/** The finishes one model draws with, made as they are asked for and given back together. */
export function makeSkins() {
  /** @type {Map<string, import('three').MeshStandardMaterial>} */
  const kept = new Map();
  /** What the castings are cut by: none until the section view asks. @type {import('three').Plane[]} */
  const planes = [];
  let ghosted = false;
  /** A casting as the view has it now: whole, seen through, or cut with its inside showing.
   * @param {import('three').MeshStandardMaterial} m @param {boolean} [side] cut, but never seen through */
  const dress = (m, side = false) => {
    m.side = planes.length && !ghosted ? THREE.DoubleSide : THREE.FrontSide;
    m.needsUpdate = true;
    if (side) return;
    m.transparent = ghosted; m.opacity = ghosted ? 0.13 : 1; m.depthWrite = !ghosted;
  };
  const again = () => { for (const [k, m] of kept) { if (k.includes('|shell')) dress(m); else if (k.includes('|side')) dress(m, true); } };
  return {
    planes,
    /** @param {string} name @param {boolean|'side'} [shell] a casting: cut and seen through; 'side': cut only @param {boolean} [lit] picked */
    get(name, shell = false, lit = false) {
      const key = `${name}${shell === 'side' ? '|side' : shell ? '|shell' : ''}${lit ? '|lit' : ''}`;
      let m = kept.get(key);
      if (!m) {
        m = make(name, !!shell, planes);
        if (lit) { m.emissive = new THREE.Color(E.bottle); m.emissiveIntensity = 0.55; }
        if (shell) dress(m, shell === 'side');
        kept.set(key, m);
      }
      return m;
    },
    /** See through the castings, or not. @param {boolean} on */
    ghost(on) { if (on !== ghosted) { ghosted = on; again(); } },
    /** @param {import('three').Plane|null} p */
    cut(p) {
      const had = planes.length;
      planes.length = 0;
      if (p) planes.push(p);
      if (had !== planes.length) again();
    },
    dispose() { for (const m of kept.values()) m.dispose(); kept.clear(); },
  };
}
