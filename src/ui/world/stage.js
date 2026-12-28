/** The stage: the WebGL renderer, the sky and light, and the camera. */

import { world as W } from '../tokens.js';

import { SPRITE_LIGHT, THREE } from './gfx.js';
import { createGlow, GLOW_READ } from './glow.js';
import { makeSky } from './sky.js';

/** Internal rows of pixels each quality aims for. */
const PIXEL_ROWS = { chunky: 200, normal: 280, fine: 420 };

const SKY = W.sky;
/** How far you see, metres: haze start and end, and where the outlines fade out. Driving looks down the road. */
const VIEW = { walk: { fog: [40, 130], ink: [60, 105] }, drive: { fog: [70, 250], ink: [90, 190] } };
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

/** The most pixels the lit shop draws, whatever the screen: about 2200 x 1450. */
const REAL_PIXELS = 3.2e6;
/** The same on a phone, where each costs 28 bytes: 1.6 a screen point on the largest, 2 on most. */
const LIGHT_PIXELS = 1.0e6;
/** And on one that can only draw the wide kind of float, which costs 48. */
const LIGHT_PIXELS_WIDE = 0.8e6;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{quality?: keyof typeof PIXEL_ROWS, shadows?: boolean, preserve?: boolean, sketch?: boolean, hatch?: boolean, maxDpr?: number, real?: boolean, light?: boolean, hardwareOnly?: boolean}} [opts]
 *   `maxDpr` caps how many drawn pixels a sketch spends per screen pixel (default 2).
 *   `light` (with `real`): a phone's copy, which holds under half the graphics memory: edges
 *   smoothed from two samples, not four, no second smoothing of the canvas itself, no glow.
 *   `hatch: false` (a sketch only) leaves out the hatching and grain: clean, crisp ink
 *   outlines on the model's own colours, for a close-up such as the Build engine.
 *   `sketch` draws the scene as if doodled by hand instead of pixel art: full resolution,
 *   its own colours and light, ink outlines, pencil hatching in the shade and paper
 *   grain, all held still. The shop is drawn this way, and the town too unless its quality
 *   is set to CHUNKY.
 */
export function createStage(canvas, opts = {}) {
  // `real`: a room lit as one (the shop): smoothed edges, soft shadows, film-like tone
  // response, and no drawn outline over it.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !!opts.real && !opts.light, powerPreference: opts.real ? 'default' : 'high-performance', failIfMajorPerformanceCaveat: !!opts.hardwareOnly, alpha: false, preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = opts.shadows !== false;
  renderer.shadowMap.type = opts.real ? THREE.PCFShadowMap : THREE.BasicShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = opts.real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = opts.real ? 0.85 : 1;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY.day.horizon, VIEW.walk.fog[0], VIEW.walk.fog[1]);
  const sky = makeSky();
  scene.add(sky.group);
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.3, 400);
  camera.position.set(0, 12, 14);

  const hemi = new THREE.HemisphereLight(SKY.day.ambient, SKY.day.ground, SKY.day.ambientPower);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(SKY.day.sun, SKY.day.sunPower);
  sun.castShadow = opts.shadows !== false;
  sun.shadow.mapSize.set(opts.real ? 1024 : 2048, opts.real ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.near = 1;
  sc.far = 90;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(-0.5, 1, 0.65).normalize();

  // The picture is drawn into a small target first, then a full-screen pass puts a one-pixel
  // dark line wherever the depth jumps or folds: the outline every model of a pixel-art game
  // has, on everything at once, without a line mesh per box.
  const halfFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  // No mipmaps on it: some graphics chips will not build them for a float picture and say
  // nothing, and every pixel then reads black (Safari on a phone and a laptop). The glow makes
  // its own smaller copies (glow.js).
  // A phone's copy keeps its light in 4 bytes a pixel, not 8: it has no use for an alpha.
  const packed = !!opts.light && renderer.extensions.has('EXT_color_buffer_float');
  /** @param {boolean} plain every feature a driver might not have left out */
  const makeTarget = (plain) => {
    const t = new THREE.WebGLRenderTarget(8, 8, opts.real
      ? { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, type: halfFloat && !plain ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: plain ? 0 : Math.min(opts.light ? 2 : 4, renderer.capabilities.maxSamples) }
      : { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    if (packed && !plain) { t.texture.format = THREE.RGBFormat; t.texture.internalFormat = 'R11F_G11F_B10F'; }
    // Nothing reads the depth afterwards in a phone's copy: no outline, no contact shading.
    if (!opts.light) {
      t.depthTexture = new THREE.DepthTexture(8, 8);
      t.depthTexture.minFilter = THREE.NearestFilter;
      t.depthTexture.magFilter = THREE.NearestFilter;
    }
    t.texture.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  let target = makeTarget(false);
  const glow = opts.real && !opts.light ? createGlow(renderer) : null;
  /** How the picture is made: 'full', 'plain' (no smoothing or float), or 'direct' (straight to the screen). */
  let path = /** @type {'full'|'plain'|'direct'} */ ('full');
  const post = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: target.texture }, tDepth: { value: target.depthTexture },
      texel: { value: new THREE.Vector2(1, 1) }, near: { value: camera.near }, far: { value: camera.far },
      strength: { value: opts.real ? 0 : 0.62 }, thresh: { value: 0.035 }, inkNear: { value: VIEW.walk.ink[0] }, inkFar: { value: VIEW.walk.ink[1] },
      sketch: { value: opts.sketch && !opts.real ? 1 : 0 }, hatch: { value: opts.hatch === false ? 0 : 1 }, lw: { value: 1 },
      inkCol: { value: new THREE.Color(W.sketch.ink) },
      projScale: { value: 1 },
      ...(glow ? glow.uniforms : {}),
    },
    // The shop on a desktop: contact shading where things meet (see `ao` in the shader).
    // A phone or tablet goes without; its frame rate matters more.
    defines: { ...(glow ? { GLOW: 1 } : {}), ...(opts.real && !(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) ? { AO: 1 } : {}) },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 texel; uniform float near; uniform float far; uniform float strength; uniform float thresh; uniform float inkNear; uniform float inkFar;
      uniform float sketch; uniform float hatch; uniform vec3 inkCol; uniform float lw;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      float vnoise(vec2 p){
        vec2 i = floor(p); vec2 q = fract(p); q = q * q * (3.0 - 2.0 * q);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), q.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), q.x), q.y);
      }
      // Inverse view depth is linear across a flat surface at any angle, so its second difference is
      // zero on a floor or a wall and spikes only on a silhouette or a fold.
      float invZ(vec2 uv){ float d = texture2D(tDepth, uv).x; return (far - d * (far - near)) / (near * far); }
      #ifdef AO
      uniform float projScale;
      // Ambient occlusion from the depth alone: light that cannot reach into a corner, under a
      // car, where a stand's foot meets the floor.
      float ao(vec2 uv, float w){
        float z0 = 1.0 / w;
        const float R = 0.32;
        float rp = clamp(R * projScale / z0, 2.0, 90.0);
        float occ = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.3927;
          for (int k = 1; k <= 2; k++) {
            vec2 o = vec2(cos(a), sin(a)) * rp * (float(k) * 0.5) * texel;
            float wa = invZ(uv + o); float wb = invZ(uv - o);
            float pa = 2.0 * w - wb; float pb = 2.0 * w - wa;
            float ha = pa > 1e-5 ? 1.0 / pa - 1.0 / wa : 0.0;
            float hb = pb > 1e-5 ? 1.0 / pb - 1.0 / wb : 0.0;
            occ += smoothstep(0.0, R * 0.35, ha) * (1.0 - smoothstep(R, R * 3.0, ha));
            occ += smoothstep(0.0, R * 0.35, hb) * (1.0 - smoothstep(R, R * 3.0, hb));
          }
        }
        return occ / 32.0;
      }
      #endif
      #ifdef GLOW
      ${GLOW_READ}
      #endif
      void main(){
        // The world holds still: edges are found where they are, so walls and floors stay
        // straight. (A shaking pen here made the whole room look drunk.)
        vec2 uv = vUv;
        vec4 c = texture2D(tColor, vUv);
        vec2 tx = texel;
        float w = invZ(uv);
        float l = invZ(uv - vec2(tx.x, 0.0)); float r = invZ(uv + vec2(tx.x, 0.0));
        float u = invZ(uv - vec2(0.0, tx.y)); float d = invZ(uv + vec2(0.0, tx.y));
        float lap = max((l + r) - 2.0 * w, (u + d) - 2.0 * w);
        // A sketch's line is a pen's, a couple of pixels wide: look again a step further out
        // and keep whichever finds the edge, so the line is drawn on both sides of it.
        if (sketch > 0.5) {
          vec2 t2 = tx * lw;
          float l2 = invZ(uv - vec2(t2.x, 0.0)); float r2 = invZ(uv + vec2(t2.x, 0.0));
          float u2 = invZ(uv - vec2(0.0, t2.y)); float d2 = invZ(uv + vec2(0.0, t2.y));
          lap = max(lap, max(abs((l2 + r2) - 2.0 * w), abs((u2 + d2) - 2.0 * w)) * 0.5);
        }
        // Positive when the neighbours are nearer: this pixel is the far side of the edge, so the
        // line sits on the farther surface and a model keeps its full silhouette.
        float edge = smoothstep(thresh, thresh * 2.0, lap / max(w, 1e-5));
        // Far scenery sits in the haze: no ink on it, or the hills turn to wire.
        edge *= 1.0 - smoothstep(inkNear, inkFar, 1.0 / max(w, 1e-5));
        if (sketch < 0.5) {
          #ifdef AO
            c.rgb *= 1.0 - 0.75 * ao(uv, w);
          #endif
          c.rgb *= 1.0 - edge * strength;
          #ifdef GLOW
            c.rgb += glow(uv);
          #endif
          #ifdef TONE_MAPPING
            c.rgb = toneMapping(c.rgb);
          #endif
          #ifdef GLOW
            // A lens darkens a little toward its corners.
            vec2 q = vUv - 0.5;
            c.rgb *= 1.0 - 0.32 * smoothstep(0.12, 0.6, dot(q, q));
          #endif
          gl_FragColor = linearToOutputTexel(vec4(c.rgb, 1.0));
          return;
        }
        // Ink also goes where the colour changes sharply: panel lines, a stripe, a window.
        vec2 tc = tx * max(1.0, lw * 0.6);
        float cl = lum(texture2D(tColor, uv - vec2(tc.x, 0.0)).rgb); float cr = lum(texture2D(tColor, uv + vec2(tc.x, 0.0)).rgb);
        float cu = lum(texture2D(tColor, uv - vec2(0.0, tc.y)).rgb); float cd = lum(texture2D(tColor, uv + vec2(0.0, tc.y)).rgb);
        edge = max(edge, smoothstep(0.08, 0.18, abs(cl - cr) + abs(cu - cd)) * 0.85);
        // The room keeps its own colours and light, dark walls and all: a real space,
        // doodled over rather than washed out. What makes it drawn is the hand on top.
        float L = pow(max(lum(c.rgb), 0.0), 1.0 / 2.2); // as the eye sees it, not linear light
        vec3 wash = c.rgb;
        // Flat washes, not a render's smooth falloff: the light lies in a few bands, the way
        // a colourist fills a drawing in with marker.
        float Lb = (floor(L * 5.0 + 0.5)) / 5.0;
        wash *= mix(1.0, pow(max(Lb, 0.02), 2.2) / max(pow(max(L, 0.02), 2.2), 1e-3), 0.55 * hatch);
        // A light, uneven wash: the colour lies a little patchily, nothing that moves or waves.
        vec2 fc = gl_FragCoord.xy;
        wash *= 0.93 + 0.14 * vnoise(fc / 70.0);
        // Pencil hatching in the shade, and cross-hatching where it is darkest: strokes of
        // pencil, a little uneven in weight, held still on the page.
        vec2 f = gl_FragCoord.xy / max(1.0, lw * 0.5);
        float wob = vnoise(f / 23.0) * 2.0;
        float h1 = smoothstep(0.62, 0.8, fract((f.x + f.y + wob) / 6.0));
        float h2 = smoothstep(0.62, 0.8, fract((f.x - f.y - wob) / 6.0));
        float pres = 0.75 + 0.5 * vnoise(f / 9.0);
        float shade = smoothstep(0.5, 0.26, L);
        float deep = smoothstep(0.26, 0.1, L);
        wash *= 1.0 - hatch * pres * (h1 * shade * 0.42 + h2 * deep * 0.42);
        // Paper grain: fine tooth and a coarser mottle, both fixed to the page.
        float tooth = hash(floor(gl_FragCoord.xy / max(1.0, lw * 0.5)));
        wash *= 1.0 - hatch * (0.07 * tooth + 0.05 * vnoise(fc / 6.0) - 0.05);
        // The ink line on top, near black, its weight varying a little along the stroke.
        float ink = clamp(edge, 0.0, 1.0) * (0.85 + 0.15 * vnoise(fc / 13.0));
        wash = mix(wash, inkCol * 0.3, ink);
        gl_FragColor = linearToOutputTexel(vec4(wash, 1.0));
      }`,
    depthTest: false, depthWrite: false,
  });
  const postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let maxDpr = opts.maxDpr ?? 2;
  /** Given back its picture's memory; see `park`. */
  let parked = false;
  /** Draw `before` (the floor's live reflections) at all. */
  let mirrored = true;
  let quality = opts.quality ?? 'normal';
  let cssW = 0;
  let cssH = 0;
  let factor = 3;

  const stage = {
    renderer, scene, camera, sun, hemi, canvas,
    get factor() { return factor; },
    get quality() { return quality; },
    /** Its picture's memory is given back for now; see `park`. */
    get parked() { return parked; },
    /** Whole-pixel size of the picture: width, height of the drawn (small) canvas. */
    get size() { return { w: Math.max(1, Math.floor(cssW / factor)), h: Math.max(1, Math.floor(cssH / factor)) }; },

    /** Re-measure and re-size. @param {number} [w] @param {number} [h] */
    resize(w, h) {
      // The layout size, not the box on screen: a world turned sideways on a phone held
      // upright still draws its picture the long way round.
      const box = canvas.parentElement;
      if (parked) return;
      cssW = w ?? Math.max(2, Math.floor(box?.clientWidth || canvas.clientWidth || 800));
      cssH = h ?? Math.max(2, Math.floor(box?.clientHeight || canvas.clientHeight || 450));
      // A sketch is drawn at full resolution: pen lines, not pixels.
      // A sketch is drawn at the screen's own resolution, retina included (to 2x): pen
      // lines, not pixels, and sharp on a phone.
      // The lit shop also stops at a pixel budget: past it a big screen on a laptop's own
      // graphics pays for pixels its smoothed edges already hide.
      const budget = !opts.light ? REAL_PIXELS : packed ? LIGHT_PIXELS : LIGHT_PIXELS_WIDE;
      const most = opts.real ? Math.max(1, Math.sqrt(budget / (cssW * cssH))) : Infinity;
      factor = opts.sketch ? 1 / Math.min(maxDpr, most, (typeof window !== 'undefined' && window.devicePixelRatio) || 1) : Math.max(1, Math.round(cssH / PIXEL_ROWS[quality]));
      const { w: iw, h: ih } = stage.size;
      renderer.setSize(iw, ih, false);
      target.setSize(iw, ih);
      glow?.resize(iw, ih);
      post.uniforms.texel.value.set(1 / iw, 1 / ih);
      // The pen's width in drawn pixels: about two of the screen's own, whatever its density.
      post.uniforms.lw.value = opts.sketch ? 2 / factor : 1;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      camera.aspect = iw / ih;
      camera.updateProjectionMatrix();
      post.uniforms.near.value = camera.near;
      post.uniforms.far.value = camera.far;
    },

    /**
     * Not seen for now: the picture's memory is given back (a third of what the shop holds on a
     * phone) and the scene is kept, so it is drawn again in the frame that asks for it.
     * @param {boolean} on
     */
    park(on) {
      if (on === parked) return;
      parked = on;
      if (!on) { stage.resize(); return; }
      renderer.setSize(1, 1, false);
      target.setSize(1, 1);
      glow?.resize(1, 1);
    },

    /** @param {keyof typeof PIXEL_ROWS} q */
    setQuality(q) { quality = q; stage.resize(cssW, cssH); },

    /**
     * Cap the drawn pixels per screen pixel (a sketch only) and redraw at that size: how a
     * stage that cannot hold its frame rate gives up resolution instead of smoothness
     * (useStage.js).
     * @param {number} n
     */
    setMaxDpr(n) { maxDpr = n; stage.resize(cssW, cssH); },

    /**
     * How much is drawn besides the room (stageGovernor.js, LOOKS).
     * @param {{dpr: number, mirror: boolean, ao: boolean, glow: boolean, shadows: boolean}} look
     */
    setLook(look) {
      mirrored = look.mirror && path === 'full';
      if (!look.mirror) stage.unmirror?.();
      for (const [name, on] of /** @type {Array<[string, boolean]>} */ ([['AO', look.ao], ['GLOW', look.glow]])) {
        if (!on && name in post.defines) { delete post.defines[name]; post.needsUpdate = true; }
      }
      if (!look.shadows) {
        scene.traverse((o) => {
          const light = /** @type {THREE.Light} */ (o);
          if (!light.isLight) return;
          light.castShadow = false;
          if (light.userData.onlyShadowed) light.intensity = 0;
        });
      }
      stage.setMaxDpr(look.dpr);
    },

    /**
     * Light and sky for a time of day. `t` runs 0 (noon) to 3 (the dead of night) and
     * blends day, dusk and night.
     * @param {number} t
     * @param {boolean} [indoor] a room: brighter fill, fainter shadows
     */
    setTime(t, indoor = false) {
      const k = Math.max(0, Math.min(3, t));
      const [a, b, f] = k < 1 ? [SKY.day, SKY.dusk, k] : k < 2 ? [SKY.dusk, SKY.night, k - 1] : [SKY.night, SKY.night, 0];
      const horizon = mix(a.horizon, b.horizon, f);
      scene.background = horizon;
      if (scene.fog) { /** @type {THREE.Fog} */ (scene.fog).color.copy(horizon); }
      hemi.color.copy(mix(a.ambient, b.ambient, f));
      hemi.groundColor.copy(mix(a.ground, b.ground, f));
      hemi.intensity = (a.ambientPower + (b.ambientPower - a.ambientPower) * f) * (indoor ? 1.45 : 1);
      sun.color.copy(mix(a.sun, b.sun, f));
      // Indoors the sun only gets in through the open roof the camera looks through: soft
      // light from everywhere, faint shadows, the way a handheld game lights a room.
      sun.intensity = (a.sunPower + (b.sunPower - a.sunPower) * f) * (indoor ? 0.5 : 1);
      // The sun swings low at dusk and the long shadows go with it.
      const low = Math.min(1, k / 2);
      sunDir.set(-0.5 - low * 0.8, 1 - low * 0.55, 0.65);
      sunDir.normalize();
      stage.night = k >= 1.5;
      sky.setTime(a, b, f, stage.night);
      // Sprites are unlit: give them the scene's light as one tint, scaled so midday is white.
      const lit = (c, i) => new THREE.Color(c).multiplyScalar(i);
      const sunP = a.sunPower + (b.sunPower - a.sunPower) * f;
      const ambP = a.ambientPower + (b.ambientPower - a.ambientPower) * f;
      const now = lit(sun.color, sunP * 0.5).add(lit(hemi.color, ambP * 0.6));
      const noon = lit(SKY.day.sun, SKY.day.sunPower * 0.5).add(lit(SKY.day.ambient, SKY.day.ambientPower * 0.6));
      SPRITE_LIGHT.setRGB(Math.min(1.1, now.r / noon.r), Math.min(1.1, now.g / noon.g), Math.min(1.1, now.b / noon.b));
    },
    night: false,

    /**
     * Behind the wheel the view opens up: the haze moves back, the outlines reach further, and
     * the sky dome and the hills show. On foot the stage is as it always was.
     * @param {boolean} on
     */
    setDriving(on) {
      const v = on ? VIEW.drive : VIEW.walk;
      const fog = /** @type {THREE.Fog} */ (scene.fog);
      fog.near = v.fog[0];
      fog.far = v.fog[1];
      post.uniforms.inkNear.value = v.ink[0];
      post.uniforms.inkFar.value = v.ink[1];
      sky.group.visible = on;
    },

    /** Keep the shadow box around the action, snapped to its own texels so it does not shimmer. @param {THREE.Vector3} at */
    followLight(at) {
      const texel = 52 / 2048;
      const x = Math.round(at.x / texel) * texel;
      const z = Math.round(at.z / texel) * texel;
      sun.target.position.set(x, 0, z);
      sun.position.set(x + sunDir.x * 40, sunDir.y * 40, z + sunDir.z * 40);
      sun.target.updateMatrixWorld();
    },

    /** Drawn before the picture itself: a mirror's view of the scene. @type {null|(() => void)} */
    before: null,
    /** What to do when the mirror is no longer drawn. @type {null|(() => void)} */
    unmirror: null,
    render() { drawOutlined(); },
    /**
     * Have the graphics driver build every shader in the scene off the page's thread, where it
     * can. Built by the first frame instead, they froze the page for seconds.
     * @returns {Promise<void>}
     */
    async warm() {
      renderer.setRenderTarget(target);
      const done = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await done;
    },
    /** Which way the picture is made; see `simplify`. */
    get path() { return path; },

    /**
     * How far apart the darkest and brightest values on screen are, 0 to 255, or null if the
     * context is gone: a picture that did not draw is one flat colour. Called straight
     * after `render`, before the browser takes the picture. A driver that cannot do a step
     * draws black without an error: this is the only way to know.
     * @returns {number|null}
     */
    contrast() {
      const gl = renderer.getContext();
      if (gl.isContextLost()) return null;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const row = new Uint8Array(w * 4);
      let most = 0;
      let least = 255;
      for (let i = 1; i < 8; i++) {
        gl.readPixels(0, Math.floor((h * i) / 8), w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        for (let k = 0; k < row.length; k++) {
          if (k % 4 !== 1) continue;
          if (row[k] > most) most = row[k];
          if (row[k] < least) least = row[k];
        }
      }
      return most - least;
    },

    /**
     * The picture came out black: make it with less that can go wrong. @returns {boolean} false
     * when there is nothing simpler left.
     */
    simplify() {
      if (path === 'direct') return false;
      path = path === 'full' ? 'plain' : 'direct';
      mirrored = false;
      stage.unmirror?.();
      for (const name of ['AO', 'GLOW']) delete post.defines[name];
      post.needsUpdate = true;
      target.dispose();
      target = makeTarget(true);
      post.uniforms.tColor.value = target.texture;
      post.uniforms.tDepth.value = target.depthTexture;
      stage.resize(cssW, cssH);
      return true;
    },

    /** A PNG of what is on screen, scaled up to the display size, for photo mode. @returns {Promise<Blob|null>} */
    snapshot() {
      drawOutlined();
      const out = document.createElement('canvas');
      out.width = cssW;
      out.height = cssH;
      const g = out.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(canvas, 0, 0, cssW, cssH);
      return new Promise((res) => out.toBlob(res, 'image/png'));
    },

    dispose() {
      // Everything the scene holds on the GPU: its geometry, its materials and the textures
      // they draw (the shop's screens and the sky are canvas textures). Left to the garbage
      // collector, each visit to a 3D view kept the last one's textures in video memory.
      // A material or texture shared with a later stage is simply uploaded again there.
      const materials = new Set();
      scene.traverse((o) => {
        const m = /** @type {THREE.Mesh} */ (o);
        if (m.geometry) m.geometry.dispose();
        for (const mat of [m.material].flat()) if (mat) materials.add(mat);
      });
      const textures = new Set([scene.background, scene.environment].filter((t) => t instanceof THREE.Texture));
      for (const mat of materials) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
        mat.dispose();
      }
      for (const t of textures) t.dispose();
      target.dispose();
      glow?.dispose();
      post.dispose();
      renderer.dispose();
      // Then all the rest at once (the reflections, the shadows, the canvas's own picture). None of
      // it goes with the lines above: it waited for the browser to throw the canvas away, while the
      // next 3D view asked for its own.
      renderer.forceContextLoss();
    },
  };
  function drawOutlined() {
    if (sky.group.visible) sky.follow(camera.position);
    // Drawn pixels a metre covers at a metre away: how wide the contact shading reaches.
    post.uniforms.projScale.value = target.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (path === 'direct') { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    if (mirrored) stage.before?.();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if ('GLOW' in post.defines) glow?.draw(target.texture);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }
  stage.setTime(0);
  stage.resize();
  return stage;
}

