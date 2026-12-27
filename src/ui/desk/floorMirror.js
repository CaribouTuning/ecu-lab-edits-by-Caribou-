/**
 * The polished floor's live reflections. The room's own is in the baked panorama; this adds
 * what the game draws into it (the cars, the engines, the stations): those alone, drawn once
 * more from under the floor into a small picture the floor's material looks up, softened with
 * distance the way a sealed epoxy softens them.
 *
 * A phone or tablet goes without; its frame rate matters more.
 */

import { THREE } from '../world/gfx.js';

/** The mirror's size against the picture's: small, since the floor blurs it. */
const SCALE = 0.25;

/** What the floor's shader reads (bakedShop.js). `uOn` is 0 until there is a picture. */
export const MIRROR = {
  tMirror: { value: /** @type {THREE.Texture|null} */ (null) },
  uMirror: { value: new THREE.Matrix4() },
  uOn: { value: 0 },
};

/** The floor's reflection: the panorama's where nothing stands, the live one where something does. */
export const MIRROR_PARS = `
uniform sampler2D tMirror;
uniform mat4 uMirror;
uniform float uOn;
vec4 mirrorAt( vec3 at ) {
  if ( uOn < 0.5 ) return vec4( 0.0 );
  vec4 p = uMirror * vec4( at, 1.0 );
  vec2 uv = p.xy / p.w;
  vec2 px = 1.0 / vec2( textureSize( tMirror, 0 ) );
  vec4 c = vec4( 0.0 );
  for ( int i = 0; i < 8; i ++ ) {
    float a = float( i ) * 2.39996;
    float r = sqrt( ( float( i ) + 0.5 ) / 8.0 ) * 2.5;
    vec4 s = textureLod( tMirror, uv + vec2( cos( a ), sin( a ) ) * r * px, 0.0 );
    // A tap that is not a number is left out: one of them blacked out the floor round it (Safari).
    if ( s.r >= 0.0 && s.g >= 0.0 && s.b >= 0.0 && s.a >= 0.0 && s.r < 1e4 && s.g < 1e4 && s.b < 1e4 ) c += s;
  }
  return c / 8.0;
}`;

/**
 * @param {any} stage from createStage
 * @param {THREE.Object3D[]} hidden the baked room, already in the panorama
 */
export function createFloorMirror(stage, hidden) {
  const { renderer, scene, camera } = stage;
  const target = new THREE.WebGLRenderTarget(8, 8, {
    // No mipmaps: see the picture's own target (stage.js).
    type: THREE.HalfFloatType, samples: Math.min(4, renderer.capabilities.maxSamples), minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = false;
  // y → -y in the world, and x → -x in the picture so faces keep their winding.
  const flip = new THREE.Matrix4().makeScale(1, -1, 1);
  const unwind = new THREE.Matrix4().makeScale(1, -1, 1);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const size = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.012);
  const clear = new THREE.Color();
  MIRROR.tMirror.value = target.texture;
  // A lit screen's reflection is a coloured smear with nothing to say what made it: it reads as
  // a stain on the floor. The screens are left out, and found again now and then as the
  // engines and cars are swapped.
  /** @type {THREE.Object3D[]} */
  let lit = [];
  let sinceLook = 0;
  const findLit = () => {
    if (sinceLook > 0) { sinceLook -= 1; return; }
    sinceLook = 90;
    lit = [];
    scene.traverse((o) => { if (/** @type {any} */ (o).material?.type === 'MeshBasicMaterial') lit.push(o); });
  };
  return {
    draw() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(2, Math.floor(size.x * SCALE));
      const h = Math.max(2, Math.floor(size.y * SCALE));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      camera.updateMatrixWorld();
      cam.projectionMatrix.copy(camera.projectionMatrix);
      cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      cam.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(unwind);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      cam.matrixWorldAutoUpdate = false;
      MIRROR.uMirror.value.multiplyMatrices(bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      const was = hidden.map((o) => o.visible);
      hidden.forEach((o) => { o.visible = false; });
      findLit();
      const shown = lit.filter((o) => o.visible);
      shown.forEach((o) => { o.visible = false; });
      const back = scene.background;
      const planes = renderer.clippingPlanes;
      const auto = renderer.shadowMap.autoUpdate;
      // A shadow update that is due is for the picture: taken here it would be drawn without the
      // things that are hidden, and nothing in the shop would cast a shadow.
      const due = renderer.shadowMap.needsUpdate;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      scene.background = null;
      renderer.clippingPlanes = [floor];
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.setClearColor(0x000000, 0);
      MIRROR.uOn.value = 0;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.autoUpdate = auto;
      renderer.shadowMap.needsUpdate = due;
      renderer.clippingPlanes = planes;
      scene.background = back;
      hidden.forEach((o, i) => { o.visible = was[i]; });
      shown.forEach((o) => { o.visible = true; });
      MIRROR.uOn.value = 1;
    },
    /** Nothing in it: the floor shows the room's own reflection alone. */
    off() { MIRROR.uOn.value = 0; },
    dispose() { MIRROR.uOn.value = 0; MIRROR.tMirror.value = null; target.dispose(); },
  };
}
