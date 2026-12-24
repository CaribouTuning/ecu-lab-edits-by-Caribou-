/**
 * A small pixel-art 3D stage inside a component: the Build app's engine and the shop behind
 * the laptop both use one.
 *
 * three.js and the scenes drawn with it are most of the app's weight, and nothing needs them
 * before a 3D view first draws: the stage and whatever the view asks for (`opts.load`) are
 * fetched then, so the start screen, the laptop and every table come up without them.
 */

import { hasHardwareGl, read3d, write3d } from './render3d.js';
import { useEffect, useRef, useState } from 'react';

import { createGovernor } from './stageGovernor.js';
import { stageReport } from './stageReport.js';

/** A picture with less than this (of 255) between its darkest and brightest did not draw: the shop has lit lamps and dark corners in every view. */
const BLANK = 24;
/** The longest wait (ms) for the shaders to be built before drawing regardless. */
const WARM_MS = 6000;
/** Times a lost picture is drawn afresh in one visit before the flat shop shows instead. */
const MAX_REVIVES = 3;
// Versioned: a phone that stepped down while the shop was still drawn, unseen, behind its apps
// (every frame, under a full-screen app) kept the lowest resolution for two weeks, and the
// shop came back blurry.
const RUNG_KEY = 'ecu-lab-stage-rung-3';
/** A remembered rung is trusted for this long (ms): a phone changes, an update changes the scene. */
const RUNG_TTL_MS = 14 * 24 * 3600 * 1000;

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
 * @param {(stage: ReturnType<typeof import('../world/stage.js').createStage>, mods: M) => {update?: (dt: number) => (boolean|void), dispose?: () => void}} setup
 * @param {{shadows?: boolean, hatch?: boolean, real?: boolean, load?: (onProgress: (share: number) => void) => Promise<M>}} [opts] `load`: the
 *   modules `setup` draws with, fetched with the stage and handed to it
 * @returns {{canvasRef: React.MutableRefObject<HTMLCanvasElement|null>, failed: boolean, stageRef: React.MutableRefObject<any>, canvasKey: number, ready: boolean, loaded: number}}
 *   `ready`: a picture has been drawn, and the lit shop's has been looked at and is not black
 *   `loaded`: how much of what it draws with is in, 0 to 1
 *   `canvasKey`: the canvas's React key; a lost one is replaced, since its context cannot be had again
 */
export function useStage(setup, opts = {}) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const stageRef = useRef(/** @type {any} */ (null));
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  /** Gives back what the stage holds: on the graphics card, on the page and in the frame loop. */
  const teardown = useRef(() => {});
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (typeof WebGLRenderingContext === 'undefined') { setFailed(true); return undefined; }
    // The lit shop only: a player who turned the 3D off, or a start that failed last time.
    const choice = read3d();
    if (opts.real && choice === 'off') { setFailed(true); return undefined; }
    // No hardware drawing on this machine: every 3D view stays flat, not just the shop,
    // unless the player has forced the 3D on.
    if (choice !== 'force' && !hasHardwareGl()) { setFailed(true); return undefined; }
    // Fetched now, once a view is to be drawn; the mount may be gone by the time they arrive.
    let gone = false;
    const report = stageReport(!!opts.real);
    // In twentieths: a page that redraws on every packet is no help to the download.
    const onProgress = (share) => { if (!gone) setLoaded(Math.floor(share * 20) / 20); };
    Promise.all([import('../world/stage.js'), opts.load ? opts.load(onProgress) : null]).then(([{ createStage }, mods]) => {
      if (gone) return;
      let stage;
      try {
        // Hatching only where a scene asks for it: over the shop it read as diagonal stripes.
        // A software renderer (hardware acceleration off) would draw the shop at a crawl or
        // black: ask for no context at all rather than a bad one, and the flat shop shows.
        stage = createStage(canvas, { shadows: opts.shadows ?? false, sketch: true, hatch: opts.hatch ?? false, real: !!opts.real, hardwareOnly: !!opts.real && choice !== 'force' });
      } catch (e) {
        report.error('start', e);
        setFailed(true);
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
        if (canvasKey >= MAX_REVIVES) { setFailed(true); return; }
        document.addEventListener('visibilitychange', revive);
        revive();
      };
      const shaderFailed = () => { report.say('shader', 'would not build'); write3d('off'); setFailed(true); };
      canvas.addEventListener('webglcontextlost', giveUp);
      if (opts.real) stage.renderer.debug.onShaderError = shaderFailed;
      stageRef.current = stage;
      let raf = 0;
      let ro = /** @type {ResizeObserver|null} */ (null);
      let scene = /** @type {{update?: (dt: number) => (boolean|void), dispose?: () => void}} */ ({});
      // Set before the scene is built: a scene that throws half way still gives the stage back.
      teardown.current = () => {
        teardown.current = () => {};
        cancelAnimationFrame(raf);
        canvas.removeEventListener('webglcontextlost', giveUp);
        document.removeEventListener('visibilitychange', revive);
        ro?.disconnect();
        report.dispose();
        scene.dispose?.();
        stage.dispose();
        stageRef.current = null;
      };
      // Only the lit shop (`real`) is heavy enough to need it; the small engine views are not.
      const governor = createGovernor(opts.real ? savedRung() : 0);
      if (opts.real) stage.setLook(governor.look);
      scene = setupRef.current(stage, /** @type {any} */ (mods)) ?? {};
      // A resize clears the canvas, so the next frame is drawn whatever update says.
      let dirty = true;
      ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { stage.resize(); dirty = true; }) : null;
      if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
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
        if (!shown) { shown = true; setReady(true); }
        return true;
      };
      const step = (now) => {
        const ms = last ? now - last : 0;
        const dt = last ? Math.min(0.1, ms / 1000) : 0;
        last = now;
        const draw = scene.update?.(dt) !== false || dirty;
        if (draw) {
          stage.render();
          dirty = false;
          if (!opts.real) { if (!shown) { shown = true; setReady(true); } }
          else if (toCheck > 0 && !check()) { setFailed(true); return; }
        }
        if (opts.real && governor.frame(ms, draw)) {
          stage.setLook(governor.look); dirty = true; toCheck = 1;
          report.say('rung', governor.rung);
          saveRung(governor.rung);
        }
        // Forced on by the player, it stays on however slow.
        if (opts.real && governor.hopeless && choice !== 'force') { setFailed(true); return; }
        raf = requestAnimationFrame(frame);
      };
      // An error in a frame would stop the drawing for good and leave a black canvas.
      const frame = (now) => {
        try { step(now); } catch (e) { console.error(e); report.error('frame', e); setFailed(true); }
      };
      // The shaders first; a driver that is slow to say it has them does not hold the shop up.
      const begin = () => { if (!gone && stageRef.current === stage) raf = requestAnimationFrame(frame); };
      if (!opts.real || !stage.warm) { begin(); return; }
      let begun = false;
      const once = () => { if (!begun) { begun = true; report.say('shaders', 'built'); begin(); } };
      stage.warm().then(once, once);
      setTimeout(once, WARM_MS);
    }).catch((e) => { report.error('load', e); if (!gone) setFailed(true); });
    return () => { gone = true; teardown.current(); };
    // The stage is made once per canvas; what changes is fed through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasKey]);
  // The flat shop is showing: nothing of the 3D one is kept behind it.
  useEffect(() => { if (failed) teardown.current(); }, [failed]);
  return { canvasRef, failed, stageRef, canvasKey, ready, loaded };
}
