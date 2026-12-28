/**
 * A small pixel-art 3D stage inside a component: the Build app's engine and the shop behind
 * the laptop both use one.
 *
 * three.js and the scenes drawn with it are most of the app's weight, and nothing needs them
 * before a 3D view first draws: the stage and whatever the view asks for (`opts.load`) are
 * fetched then, so the start screen, the laptop and every table come up without them.
 */

import { careful3d, drew3d, hasHardwareGl, healthy3d, isTouch, mark3d, read3d, rule3dOut } from './render3d.js';
import { useEffect, useRef, useState } from 'react';

import { createGovernor } from './stageGovernor.js';
import { stageReport } from './stageReport.js';

/** A picture with less than this (of 255) between its darkest and brightest did not draw: the shop has lit lamps and dark corners in every view. */
const BLANK = 24;
/** The longest wait (ms) for the shaders to be built before drawing regardless. */
const WARM_MS = 6000;
/** Times a lost picture is drawn afresh within `LOST_WINDOW_MS` before the flat shop shows instead. */
const MAX_REVIVES = 3;
/** Losses further apart than this (ms) are app switches, one at a time, not a phone that cannot hold it. */
const LOST_WINDOW_MS = 120000;
/** A loss told of this soon (ms) after the page came back happened while it was away. */
const BACK_MS = 3000;
/** The picture up and in view for this long (ms) and the page still alive: it holds it well. */
const HEALTHY_MS = 60000;
/** Where a phone that has just run out of room for the shop starts: no live reflections, one drawn pixel a point. */
const CAREFUL_RUNG = 3;
// Versioned: a phone that stepped down while the shop was still drawn, unseen, behind its apps
// (every frame, under a full-screen app) kept the lowest resolution for two weeks, and the
// shop came back blurry. Then a phone in Low Power Mode, which draws 30 frames a second
// whatever is asked of it, was taken for a slow one.
const RUNG_KEY = 'ecu-lab-stage-rung-5';
/** A remembered rung is trusted for this long (ms): a phone cools, charges and gets updated. */
const RUNG_TTL_MS = 24 * 3600 * 1000;
/** A picture that has not moved for this long (ms) is drawn once more at full sharpness. */
const REST_MS = 400;
/** Drawn pixels per screen pixel for that one: a still costs a frame, however slow the device. */
const REST_DPR = 2;
/** The same on a phone that has just run out of room. */
const CAREFUL_REST_DPR = 1.5;

/** Lit 3D views up at once: on a phone the shop is kept, parked, under the engine breakdown. */
let up = 0;

/** The rung a previous visit settled on, so a slow device does not relearn it every time. */
function savedRung() {
  try {
    const [n, at] = String(window.localStorage.getItem(RUNG_KEY)).split('@').map(Number);
    return Number.isInteger(n) && n >= 0 && Date.now() - at < RUNG_TTL_MS ? n : 0;
  } catch {
    return 0;
  }
}
function saveRung(n) {
  try { window.localStorage.setItem(RUNG_KEY, `${n}@${Date.now()}`); } catch { /* private window: it just relearns */ }
}

/**
 * @template [M=null]
 * @param {(stage: ReturnType<typeof import('../world/stage.js').createStage>, mods: M) => {update?: (dt: number) => (boolean|void), sharpen?: () => boolean, dispose?: () => void}} setup
 * @param {{shadows?: boolean, hatch?: boolean, real?: boolean, load?: (onProgress: (share: number) => void) => Promise<M>}} [opts] `load`: the
 *   modules `setup` draws with, fetched with the stage and handed to it
 * @returns {{canvasRef: React.MutableRefObject<HTMLCanvasElement|null>, failed: boolean, stageRef: React.MutableRefObject<any>, canvasKey: number, ready: boolean, loaded: number, why: null|'off'|'browser'|'files'|'drawing'}}
 *   `ready`: a picture has been drawn, and the lit shop's has been looked at and is not black
 *   `loaded`: how much of what it draws with is in, 0 to 1
 *   `why`: what stopped it, once failed: switched off, a browser that gives no 3D graphics, files that did not arrive, or the drawing
 *   `canvasKey`: the canvas's React key; a lost one is replaced, since its context cannot be had again
 */
export function useStage(setup, opts = {}) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const stageRef = useRef(/** @type {any} */ (null));
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const [why, setWhy] = useState(/** @type {null|'off'|'browser'|'files'|'drawing'} */ (null));
  const failed = why !== null;
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  /** Gives back what the stage holds: on the graphics card, on the page and in the frame loop. */
  const teardown = useRef(() => {});
  /** The picture has been taken away once while the player looked at it: draw less. */
  const short = useRef(false);
  /** When the page last came back into view: never yet, as it opens. */
  const backAt = useRef(-Infinity);
  /** When the picture was lost, of late. */
  const lost = useRef(/** @type {number[]} */ ([]));
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') backAt.current = Date.now(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (typeof WebGLRenderingContext === 'undefined') { setWhy('browser'); return undefined; }
    // The lit shop only: a player who turned the 3D off, or a start that failed last time.
    const choice = read3d();
    if (opts.real && choice === 'off') { setWhy('off'); return undefined; }
    // No hardware drawing on this machine: every 3D view stays flat, not just the shop,
    // unless the player has forced the 3D on.
    if (choice !== 'force' && !hasHardwareGl()) { setWhy('browser'); return undefined; }
    // Fetched now, once a view is to be drawn; the mount may be gone by the time they arrive.
    let gone = false;
    let arrived = false;
    const report = stageReport(!!opts.real);
    // In twentieths: a page that redraws on every packet is no help to the download.
    const onProgress = (share) => { if (!gone) setLoaded(Math.floor(share * 20) / 20); };
    Promise.all([import('../world/stage.js'), opts.load ? opts.load(onProgress) : null]).then(([{ createStage }, mods]) => {
      if (gone) return;
      arrived = true;
      let stage;
      try {
        // Hatching only where a scene asks for it: over the shop it read as diagonal stripes.
        // A software renderer (hardware acceleration off) would draw the shop at a crawl or
        // black: ask for no context at all rather than a bad one, and the flat shop shows.
        stage = createStage(canvas, { shadows: opts.shadows ?? false, sketch: true, hatch: opts.hatch ?? false, real: !!opts.real, light: !!opts.real && isTouch(), hardwareOnly: !!opts.real && choice !== 'force' });
      } catch (e) {
        report.error('start', e);
        setWhy('browser');
        return;
      }
      report.stage(stage);
      // Whatever stops it drawing from here is the same answer for this visit: the flat shop.
      // But a phone takes the picture away when it needs the memory (Safari does as you switch
      // apps), and gives it back when asked: ask again once the page is in view.
      const revive = () => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', revive);
        setReady(false);
        setCanvasKey((k) => k + 1);
      };
      const giveUp = () => {
        report.say('lost', canvasKey + 1);
        // A phone that takes it away while the player is looking at it has no room for it:
        // it is drawn once more with less in it, then the flat shop shows. One that took it
        // while another app was up may only say so as the page comes back.
        const now = Date.now();
        const inHand = opts.real && isTouch() && document.visibilityState === 'visible' && now - backAt.current > BACK_MS;
        lost.current = [...lost.current.filter((at) => now - at < LOST_WINDOW_MS), now];
        if (lost.current.length > MAX_REVIVES || (inHand && short.current)) { setWhy('drawing'); return; }
        if (inHand) short.current = true;
        document.addEventListener('visibilitychange', revive);
        revive();
      };
      const shaderFailed = () => { report.say('shader', 'would not build'); rule3dOut(); setWhy('drawing'); };
      canvas.addEventListener('webglcontextlost', giveUp);
      if (opts.real) stage.renderer.debug.onShaderError = shaderFailed;
      stageRef.current = stage;
      const inView = () => mark3d(document.visibilityState === 'visible');
      const leaving = () => mark3d(false);
      if (opts.real) {
        up += 1;
        inView();
        document.addEventListener('visibilitychange', inView);
        window.addEventListener('pagehide', leaving);
      }
      let raf = 0;
      let repaint = () => {};
      let ro = /** @type {ResizeObserver|null} */ (null);
      let scene = /** @type {{update?: (dt: number) => (boolean|void), sharpen?: () => boolean, dispose?: () => void}} */ ({});
      // Set before the scene is built: a scene that throws half way still gives the stage back.
      teardown.current = () => {
        teardown.current = () => {};
        cancelAnimationFrame(raf);
        canvas.removeEventListener('webglcontextlost', giveUp);
        document.removeEventListener('visibilitychange', revive);
        document.removeEventListener('visibilitychange', repaint);
        if (opts.real) {
          document.removeEventListener('visibilitychange', inView);
          window.removeEventListener('pagehide', leaving);
          up -= 1;
          mark3d(up > 0 && document.visibilityState === 'visible');
        }
        ro?.disconnect();
        report.dispose();
        scene.dispose?.();
        stage.dispose();
        stageRef.current = null;
      };
      // Only the lit shop (`real`) is heavy enough to need it; the small engine views are not.
      const careful = !!opts.real && (short.current || careful3d());
      const restDpr = careful ? CAREFUL_REST_DPR : REST_DPR;
      const governor = createGovernor(!opts.real ? 0 : careful ? Math.max(CAREFUL_RUNG, savedRung()) : savedRung());
      if (opts.real) stage.setLook(governor.look);
      scene = setupRef.current(stage, /** @type {any} */ (mods)) ?? {};
      // A resize clears the canvas, so the next frame is drawn whatever update says.
      let dirty = true;
      repaint = () => { dirty = true; };
      ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { stage.resize(); dirty = true; }) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
      // Back from another tab or app: a still picture is drawn afresh, in case it was dropped.
      document.addEventListener('visibilitychange', repaint);
      let last = 0;
      // The lit shop's picture is looked at when it is new and after each change to how it is
      // drawn: a graphics chip that cannot do a step draws black and reports nothing.
      let toCheck = 2;
      let shown = false;
      /** @returns {boolean} false: nothing simpler is left to try */
      const check = () => {
        const range = stage.contrast?.() ?? null;
        report.say('picture', `${stage.path} contrast ${range}`);
        if (range === null) return true;
        if (range < BLANK) {
          dirty = true;
          toCheck = 2;
          return stage.simplify();
        }
        toCheck -= 1;
        if (!shown) { shown = true; drew3d(); setReady(true); }
        return true;
      };
      // At rest the picture is a still, so it is drawn at full sharpness however few frames a
      // second the device manages; moving again, it goes back to what keeps up.
      let quiet = 0;
      let sharp = false;
      let well = 0;
      const step = (now) => {
        const ms = last ? now - last : 0;
        const dt = last ? Math.min(0.1, ms / 1000) : 0;
        last = now;
        const wanted = scene.update?.(dt) !== false;
        // Parked under an app (stage.js) its picture is one pixel: there is nothing to draw or to
        // judge, and it has to be drawn afresh, whatever update says then, once it is back.
        if (stage.parked) dirty = true;
        const draw = !stage.parked && (wanted || dirty);
        if (opts.real && shown && !stage.parked && well < HEALTHY_MS) {
          well += Math.min(ms, 100);
          if (well >= HEALTHY_MS) healthy3d();
        }
        quiet = draw ? 0 : quiet + ms;
        if (draw && sharp) { sharp = false; stage.setMaxDpr(governor.dpr); }
        else if (!draw && !sharp && quiet > REST_MS && governor.dpr < restDpr && scene.sharpen?.()) {
          sharp = true;
          stage.setMaxDpr(restDpr);
          stage.render();
        }
        if (draw) {
          stage.render();
          dirty = false;
          if (!opts.real) { if (!shown) { shown = true; setReady(true); } }
          else if (toCheck > 0 && !check()) { setWhy('drawing'); return; }
        }
        if (opts.real && governor.frame(ms, draw)) {
          stage.setLook(governor.look); dirty = true; toCheck = 1;
          report.say('rung', governor.rung);
          saveRung(governor.rung);
        }
        // Forced on by the player, it stays on however slow.
        if (opts.real && governor.hopeless && choice !== 'force') { setWhy('drawing'); return; }
        raf = requestAnimationFrame(frame);
      };
      // An error in a frame would stop the drawing for good and leave a black canvas.
      const frame = (now) => {
        try { step(now); } catch (e) { console.error(e); report.error('frame', e); setWhy('drawing'); }
      };
      // The shaders first; a driver that is slow to say it has them does not hold the shop up.
      const begin = () => { if (!gone && stageRef.current === stage) raf = requestAnimationFrame(frame); };
      if (!opts.real || !stage.warm) { begin(); return; }
      let begun = false;
      // Nothing is drawn while the shaders build: the frames then tell the browser's own pace.
      const listen = (/** @type {number} */ now) => {
        if (begun || gone || stageRef.current !== stage) return;
        governor.frame(last ? now - last : 0, false);
        last = now;
        raf = requestAnimationFrame(listen);
      };
      raf = requestAnimationFrame(listen);
      const once = () => { if (!begun) { begun = true; report.say('shaders', 'built'); begin(); } };
      stage.warm().then(once, once);
      setTimeout(once, WARM_MS);
    }).catch((e) => { report.error('load', e); if (!gone) setWhy(arrived ? 'drawing' : 'files'); });
    return () => { gone = true; teardown.current(); };
    // The stage is made once per canvas; what changes is fed through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasKey]);
  // The flat shop is showing: nothing of the 3D one is kept behind it.
  useEffect(() => { if (failed) teardown.current(); }, [failed]);
  return { canvasRef, failed, stageRef, canvasKey, ready, loaded, why };
}
