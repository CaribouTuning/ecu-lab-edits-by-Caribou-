/** The breakdown page's 3D view: the engine from model.js on a useStage stage, turned, zoomed, run and taken apart by what the page asks for. Fetched when the page opens. */

import { world as W } from '../../tokens.js';
import { roomReflections } from '../../desk/realize.js';
import { THREE } from '../gfx.js';
import { onSurfaces } from '../grain.js';
import { makeTeardown } from './model.js';

/** Units a metre: the stage's contact shading reaches a third of a unit, sized for a room; at this scale that is the gap between two parts. */
const SCALE = 5;
const V3 = THREE.Vector3;

/**
 * What the page asks for, read every frame.
 * @typedef {object} Wish
 * @property {import('./plan.js').Plan} plan @property {ReturnType<typeof import('./plan.js').valveMotion>} motion
 * @property {{lift: number|null, shut: boolean, throttle: number}} tune
 * @property {{burned: (phi: number) => number, spark: number}|null} fire
 * @property {number} phi @property {number} speed degrees of crank a second, 0 when paused
 * @property {number} amount @property {'solid'|'xray'|'section'} view @property {number} cyl @property {string[]} only @property {string|null} picked
 * @property {number} yaw @property {number} pitch @property {number} zoom
 * @property {(phi: number) => void} onTurn @property {(id: string|null, index?: number) => void} onPick
 * @property {(ms: number, stats: {draws: number, tris: number}) => void} [onBuilt]
 */

/** @param {any} stage @param {{current: Wish}} live */
export function breakdownScene(stage, live) {
  const small = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.matchMedia?.('(max-width: 700px)').matches);
  stage.setTime(0, true);
  stage.setDriving?.(false);
  stage.scene.fog = null;
  stage.scene.background = new THREE.Color(W.engine.backdrop);
  const mirror = roomReflections(stage.renderer);
  stage.scene.environment = mirror;
  stage.scene.environmentIntensity = 1.05;
  stage.renderer.localClippingEnabled = true;
  // White light, so aluminium is the colour of aluminium.
  stage.hemi.color.setRGB(1, 1, 1); stage.hemi.intensity = 0.3;
  stage.sun.color.setRGB(1, 0.98, 0.95); stage.sun.intensity = 3;
  const cam = stage.camera;
  cam.near = 0.4; cam.far = 90; cam.fov = 30;
  stage.resize();
  const holder = new THREE.Group();
  holder.scale.setScalar(SCALE);
  stage.scene.add(holder);

  /** @type {ReturnType<typeof makeTeardown>|null} */
  let model = null;
  /** What was last drawn, so a frame with nothing new in it is not drawn. @type {Record<string, any>} */
  let done = {};
  /** The space it needs at each stage of coming apart, metres. @type {{c: import('three').Vector3, s: import('three').Vector3}[]} */
  let room = [];
  let amount = 0; let yaw = live.current.yaw; let pitch = live.current.pitch; let zoom = live.current.zoom;
  const aim = new V3(); const seen = new V3(); let near = 0;
  let dirty = true;
  // The scanned surfaces arrive after the shapes: draw again when they do.
  const off = onSurfaces(() => { dirty = true; });

  const measure = () => {
    if (!model) return;
    const now = amount;
    room = [0, 0.25, 0.5, 0.75, 1].map((a) => {
      model?.set({ amount: a });
      const b = /** @type {ReturnType<typeof makeTeardown>} */ (model).box();
      return { c: b.getCenter(new V3()), s: b.getSize(new V3()).multiplyScalar(0.5) };
    });
    model.set({ amount: now });
  };
  const build = (/** @type {Wish} */ w) => {
    const t0 = window.performance.now();
    if (model) { holder.remove(model.group); model.dispose(); }
    model = makeTeardown(w.plan, { detail: small ? 0.6 : w.plan.count > 6 ? 0.75 : 0.9 });
    holder.add(model.group);
    amount = w.amount; model.set({ phi: w.phi, amount });
    measure();
    done = { plan: w.plan };
    w.onBuilt?.(window.performance.now() - t0, model.stats());
  };

  return {
    /** @param {number} dt @returns {boolean} */
    update(dt) {
      const w = live.current;
      if (done.plan !== w.plan) build(w);
      const m = /** @type {ReturnType<typeof makeTeardown>} */ (model);
      let fresh = dirty; dirty = false;
      if (done.motion !== w.motion || done.tune !== w.tune) { done.motion = w.motion; done.tune = w.tune; m.tune(w.motion, w.tune); fresh = true; }
      if (done.fire !== w.fire) { done.fire = w.fire; m.burn(w.fire); fresh = true; }
      if (done.only !== w.only) { done.only = w.only; m.filter(w.only.length ? new Set(w.only) : null); measure(); fresh = true; }
      if (done.picked !== w.picked) { done.picked = w.picked; m.pick(w.picked); fresh = true; }
      if (w.speed) { w.phi = (w.phi + Math.min(dt, 0.05) * w.speed) % 720; }
      // Glide to what was asked rather than jump.
      const to = (/** @type {number} */ from, /** @type {number} */ want, quick = 9) => (Math.abs(want - from) < 0.0015 ? want : from + (want - from) * Math.min(1, dt * quick));
      amount = to(amount, w.amount, 12);
      const y = to(yaw, w.yaw, 14); const p = to(pitch, w.pitch, 14); const z = to(zoom, w.zoom, 14);
      if (y !== yaw || p !== pitch || z !== zoom || done.aspect !== cam.aspect) { yaw = y; pitch = p; zoom = z; done.aspect = cam.aspect; fresh = true; }
      if (m.set({ phi: w.phi, amount })) { fresh = true; }
      if (done.phi !== w.phi) { done.phi = w.phi; w.onTurn(w.phi); }
      if (done.view !== w.view || (done.cyl !== w.cyl && w.view === 'section')) { done.view = w.view; holder.updateMatrixWorld(true); m.look(w.view, w.cyl); fresh = true; }
      done.cyl = w.cyl;
      // Framed whole at every stage of coming apart; closer in, on the part picked.
      const k = amount * (room.length - 1); const i = Math.min(room.length - 2, Math.floor(k)); const f = k - i; const a = room[i]; const b = room[i + 1];
      aim.copy(a.c).lerp(b.c, f);
      const spot = w.picked && zoom > 1.02 ? m.centre(w.picked) : null;
      if (spot) aim.lerp(spot, Math.min(1, (zoom - 1) * 1.6));
      // Its box as seen from here: half its width, height and depth.
      const half = (/** @type {'x'|'y'|'z'} */ q) => a.s[q] + (b.s[q] - a.s[q]) * f;
      const cy = Math.abs(Math.cos(yaw)); const sy = Math.abs(Math.sin(yaw)); const wide = half('x') * cy + half('z') * sy; const deep = half('x') * sy + half('z') * cy;
      const v = Math.tan((cam.fov / 2) * (Math.PI / 180)); const tall = half('y') * Math.cos(pitch) + deep * Math.abs(Math.sin(pitch));
      const dist = (Math.max(tall / v, wide / (v * cam.aspect)) * 0.96 + deep * Math.cos(pitch) * 0.35) / zoom;
      if (seen.distanceToSquared(aim) > 1e-8 || Math.abs(near - dist) > 1e-4) {
        // The first frame is where it should be; after that it follows.
        if (near === 0) { seen.copy(aim); near = dist; } else { const g = Math.min(1, dt * 10); seen.lerp(aim, g); near += (dist - near) * g; if (seen.distanceToSquared(aim) < 1e-7) seen.copy(aim); if (Math.abs(near - dist) < 3e-4) near = dist; }
        fresh = true;
      }
      if (!fresh) return false;
      cam.position.set(seen.x + Math.sin(yaw) * Math.cos(pitch) * near, seen.y + Math.sin(pitch) * near, seen.z + Math.cos(yaw) * Math.cos(pitch) * near).multiplyScalar(SCALE);
      cam.lookAt(seen.x * SCALE, seen.y * SCALE, seen.z * SCALE);
      // The lamp stays over the viewer's shoulder, so the side being looked at is the lit one.
      stage.sun.position.set(cam.position.x + Math.cos(yaw) * -6, cam.position.y + 9, cam.position.z + Math.sin(yaw) * 6);
      stage.sun.target.position.copy(seen).multiplyScalar(SCALE); stage.sun.target.updateMatrixWorld();
      return true;
    },
    /** What is at a point of the picture, 0 to 1 across and down. @param {number} x @param {number} y */
    pickAt(x, y) {
      if (!model) return;
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam);
      const hit = model.hit(ray);
      live.current.onPick(hit?.id ?? null, hit?.index);
    },
    stats: () => model?.stats() ?? null,
    dispose() { off(); model?.dispose(); model = null; mirror.dispose(); },
  };
}
