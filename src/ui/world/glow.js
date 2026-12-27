/**
 * The glow round what is brighter than the film can hold, as in any lens: the light tubes, the
 * sun on chrome. Read from four smaller copies of the picture, each made from the last by an
 * ordinary draw into an ordinary 8-bit picture, which every graphics chip can do.
 */

import { THREE } from './gfx.js';

/** The brightest light a copy holds. Kept as a square root, so 8 bits are fine enough in the dark. */
const MOST = 8;

/** GLSL for the last pass: `glow(uv)`, the light that spills over there. */
export const GLOW_READ = `
      uniform sampler2D tGlow0; uniform sampler2D tGlow1; uniform sampler2D tGlow2; uniform sampler2D tGlow3;
      vec3 bright(sampler2D t, vec2 uv, float px){
        vec2 o = texel * px * 0.75;
        vec3 a = texture2D(t, uv + o).rgb; vec3 b = texture2D(t, uv - o).rgb;
        vec3 c = texture2D(t, uv + vec2(o.x, -o.y)).rgb; vec3 d = texture2D(t, uv + vec2(-o.x, o.y)).rgb;
        vec3 s = (a * a + b * b + c * c + d * d) * ${(MOST / 4).toFixed(1)};
        return s * smoothstep(0.7, 1.8, max(s.r, max(s.g, s.b)));
      }
      vec3 glow(vec2 uv){ return min(vec3(2.0), bright(tGlow0, uv, 4.0) * 0.05 + bright(tGlow1, uv, 8.0) * 0.05 + bright(tGlow2, uv, 16.0) * 0.05 + bright(tGlow3, uv, 32.0) * 0.04); }`;

/** @param {THREE.WebGLRenderer} renderer */
export function createGlow(renderer) {
  const copies = [4, 8, 16, 32].map((by) => ({ by, target: new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }) }));
  const shrink = new THREE.ShaderMaterial({
    uniforms: { tFrom: { value: null }, px: { value: new THREE.Vector2(1, 1) }, first: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tFrom; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 at(vec2 o){
        vec3 c = texture2D(tFrom, vUv + o * px).rgb;
        if (first < 0.5) return c * c * ${MOST.toFixed(1)};
        // A pixel that is not a number at all is dropped: averaged in, each one blacked out a
        // block of the picture 32 pixels wide (Safari).
        return vec3(c.r > 0.0 ? min(c.r, ${MOST.toFixed(1)}) : 0.0, c.g > 0.0 ? min(c.g, ${MOST.toFixed(1)}) : 0.0, c.b > 0.0 ? min(c.b, ${MOST.toFixed(1)}) : 0.0);
      }
      void main(){
        // The first copy is a quarter the size: four taps, each the middle of four pixels.
        float o = first > 0.5 ? 1.0 : 0.5;
        vec3 s = (at(vec2(o, o)) + at(vec2(-o, o)) + at(vec2(o, -o)) + at(vec2(-o, -o))) * 0.25;
        gl_FragColor = vec4(sqrt(s / ${MOST.toFixed(1)}), 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shrink);
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    uniforms: Object.fromEntries(copies.map((c, i) => [`tGlow${i}`, { value: c.target.texture }])),
    /** @param {number} w @param {number} h the picture's size */
    resize(w, h) { copies.forEach((c) => c.target.setSize(Math.max(1, Math.ceil(w / c.by)), Math.max(1, Math.ceil(h / c.by)))); },
    /** @param {THREE.Texture} picture */
    draw(picture) {
      let from = picture;
      copies.forEach((c, i) => {
        const img = /** @type {{width: number, height: number}} */ (from.image);
        shrink.uniforms.tFrom.value = from;
        shrink.uniforms.px.value.set(1 / img.width, 1 / img.height);
        shrink.uniforms.first.value = i === 0 ? 1 : 0;
        renderer.setRenderTarget(c.target);
        renderer.render(scene, cam);
        from = c.target.texture;
      });
    },
    dispose() { copies.forEach((c) => c.target.dispose()); shrink.dispose(); quad.geometry.dispose(); },
  };
}
