/**
 * The fine unevenness of a real surface: the pebble of a casting, the orange peel of powder
 * coat, dust and handling on plastic. A perfectly even material mirrors evenly, and that is
 * what reads as plastic. Worked out in the shader from where a point is on its part, so it
 * needs no texture and no UVs.
 */

/**
 * @typedef {object} Grain
 * @property {number} size a grain's width, metres
 * @property {number} bump how far the grain tips the surface, 0-1
 * @property {number} patch how much roughness and shade wander over a hand's breadth, 0-1
 */

/** @type {Record<string, Grain>} */
export const GRAIN = {
  cast: { size: 0.0018, bump: 0.13, patch: 0.22 },
  machined: { size: 0.003, bump: 0.05, patch: 0.2 },
  powder: { size: 0.003, bump: 0.12, patch: 0.16 },
  plastic: { size: 0.0025, bump: 0.1, patch: 0.14 },
  rubber: { size: 0.0016, bump: 0.08, patch: 0.22 },
};

const PHONE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const NOISE = `
varying vec3 vGrainAt;
float grainHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grainNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(grainHash(i), grainHash(i + vec3(1,0,0)), f.x), mix(grainHash(i + vec3(0,1,0)), grainHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(grainHash(i + vec3(0,0,1)), grainHash(i + vec3(1,0,1)), f.x), mix(grainHash(i + vec3(0,1,1)), grainHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

/**
 * @template {import('three').MeshStandardMaterial} M
 * @param {M} m @param {keyof typeof GRAIN} kind
 * @returns {M}
 */
export function grained(m, kind) {
  const g = GRAIN[kind];
  m.userData.grain = kind;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrainAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrainAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grainPatch = grainNoise(vGrainAt * 14.0) * 0.6 + grainNoise(vGrainAt * 47.0) * 0.4 - 0.5;
diffuseColor.rgb *= 1.0 + grainPatch * ${(g.patch * 0.7).toFixed(3)};`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (1.0 + grainPatch * ${(g.patch * 1.6).toFixed(3)}), 0.05, 1.0);`)
      // The pebble itself is left off a phone: six more noise lookups a pixel for what its
      // screen is too small to show. Fades out where a grain is finer than the screen can draw, or it crawls.
      .replace('#include <normal_fragment_maps>', PHONE ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
{
  vec3 q = vGrainAt / ${g.size.toFixed(5)};
  float seen = 1.0 - smoothstep(0.3, 1.0, length(fwidth(q)));
  if (seen > 0.01) {
    float n0 = grainNoise(q);
    vec3 dn = vec3(grainNoise(q + vec3(0.35, 0.0, 0.0)), grainNoise(q + vec3(0.0, 0.35, 0.0)), grainNoise(q + vec3(0.0, 0.0, 0.35))) - n0;
    normal = normalize(normal - (viewMatrix * vec4(dn, 0.0)).xyz * ${(g.bump * 2).toFixed(3)} * seen);
  }
}`);
  };
  m.customProgramCacheKey = () => `grain-${kind}`;
  return m;
}
