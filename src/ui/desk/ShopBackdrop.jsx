/**
 * Your shop, drawn behind the laptop (shopScene.js), and its things to use when the laptop is
 * shut: the dyno, the build bench, the engine stand and the laptop itself.
 */

import { Activity, Gauge, Laptop, Smartphone, Wrench } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { useStage } from './useStage.js';

import styles from './Desk.module.css';

/** What the shop is drawn with, fetched when it first draws (useStage.js). */
const loadShop = (/** @type {(share: number) => void} */ onProgress) => Promise.all([import('../world/gfx.js'), import('./shopScene.js').then(async (m) => { await m.shopReady; return m; }), import('./bakedShop.js').then((m) => m.loadBakedShop(onProgress)).catch(() => null)])
  .then(([gfx, scene, baked]) => ({ THREE: gfx.THREE, buildShopScene: scene.buildShopScene, baked }));

/** Waiting longer than this (ms) for the 3D, the shop's places show as a list meanwhile. */
const LONG_WAIT_MS = 4000;

/** The shop is drawn for this long (s) after the last thing in it changed, then rests. */
const SETTLE_S = 1.5;
/** A tap this near (px) a place's marker is a tap on it: a finger covers more than a cart does. */
const NEAR_PX = 72;

/** Why the 3D the player asked for is not there. @type {Record<string, string>} */
const NO_3D = {
  browser: 'This browser is not giving the game 3D graphics. Everything in the shop works from this list.',
  files: 'The 3D shop did not download. Refresh the page to try again.',
  drawing: 'This device could not draw the 3D shop. Everything in it works from this list.',
};

/** The shop's hotspots: what each is called and what it opens. */
export const HOTSPOTS = [
  { id: 'dyno', label: 'Dyno', hint: 'Make a pull on the dyno' },
  { id: 'build', label: 'Build bench', hint: 'Build the engine, a part at a time' },
  { id: 'stand', label: 'Engine stand', hint: 'Start the engine and run it on the stand' },
  { id: 'laptop', label: 'Open the laptop', hint: 'Back to the desktop' },
];

const SPOT_ICONS = { dyno: Gauge, build: Wrench, stand: Activity, laptop: Laptop };

/**
 * @param {object} props
 * @param {'desk'|'bay'|'page'|'dyno'|'stand'|'build'} props.mode the laptop open, the shop with it shut, a
 *   page over it all, or walked up to one thing in it (the camera on it, the page see-through)
 * @param {import('../world/models/engine.js').EngineSpec} props.engineSpec the engine on the stand
 * @param {number} props.rpm the stand's engine speed, 0 when it is off
 * @param {number} [props.dynoRpm] the car on the dyno's engine speed during a pull, 0 between
 * @param {import('./shopScene.js').ShopCars} [props.cars] who is on the dyno and the lift (default: the shop's own two)
 * @param {{piston: number, bearing: number, valve: number, failed: 'piston'|'bearing'|'valve'|null, where: 'stand'|'dyno'|null, key: string|null}|null} [props.damage]
 *   the engine's condition, drawn on it; `key` names a failure, which plays once where it happened
 * @param {boolean} [props.phone] the device is a phone, not the laptop
 * @param {boolean} [props.covered] an app fills the screen over it: it is not drawn
 * @param {(s: Record<string, HTMLElement>|null) => void} [props.onSurfaces] the faces the page renders into
 * @param {string|null} [props.nextSpot] the hotspot the game's next step is at: its marker is lit
 * @param {(id: string) => void} props.onPick a hotspot was chosen
 * @param {() => void} props.onLook the backdrop was clicked with the laptop open: look up at the shop
 * @param {() => void} [props.on3d] the player asks for the 3D shop back
 * @param {boolean} [props.asked] they asked for it in this visit: if it does not come, say why
 * @param {() => void} [props.onFlat] the 3D could not draw and the flat shop is showing instead
 * @returns {React.ReactElement}
 */
export function ShopBackdrop({ mode, phone = false, covered = false, engineSpec, rpm, dynoRpm = 0, cars, damage = null, nextSpot = null, onSurfaces, onPick, onLook, onFlat, on3d, asked = false }) {
  const live = useRef({ mode, rpm, dynoRpm, spec: engineSpec, specDirty: false, cars, carsDirty: false, damage, damageDirty: true, onSurfaces, onPick, covered, moving: false, next: nextSpot, nextDirty: true });
  live.current.mode = mode;
  live.current.covered = covered;
  // A finger has no pointer to show it what can be tapped, so the places are a bar as well.
  const [touch] = useState(() => phone || !!window.matchMedia?.('(pointer: coarse)').matches);
  live.current.onSurfaces = onSurfaces;
  live.current.onPick = onPick;
  if (live.current.next !== nextSpot) { live.current.next = nextSpot; live.current.nextDirty = true; }
  live.current.rpm = rpm;
  live.current.dynoRpm = dynoRpm;
  const key = JSON.stringify(engineSpec);
  useEffect(() => { live.current.spec = engineSpec; live.current.specDirty = true; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the content: the object is new every render, and re-sending it would rebuild the 3D model each frame
  const damageKey = JSON.stringify(damage);
  useEffect(() => { live.current.damage = damage; live.current.damageDirty = true; }, [damageKey]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the content, as the engine is
  const carsKey = JSON.stringify(cars ?? null);
  useEffect(() => { live.current.cars = cars; live.current.carsDirty = true; }, [carsKey]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the content, as the engine is
  /** @type {React.MutableRefObject<Record<string, HTMLButtonElement|null>>} */
  const spots = useRef({});

  const { canvasRef, failed, canvasKey, ready, loaded, why } = useStage((stage, { THREE, buildShopScene, baked }) => {
    const v = new THREE.Vector3();
    const shop = buildShopScene(stage, { engineSpec: live.current.spec, cars: live.current.cars, baked });
    live.current.carsDirty = false;
    // A shop drawn afresh (the phone took the last picture away) has yet to be told these.
    live.current.specDirty = false;
    live.current.damageDirty = true;
    live.current.nextDirty = true;
    let idle = 0;
    // Pictures drawn since the shop came to rest behind a page.
    let still = 0;
    // Seconds the open shop floor has had nothing to show that it did not show already.
    let rested = 0;

    // ---- the faces the page's controls are laid on ---- Each is an ordinary page element
    // laid FLAT over where its face is on screen: placed and sized from the face's projected
    // corners every frame, never turned in 3-D.
    const host = stage.canvas.parentElement;
    // In the shop view the stations themselves are what you click: a cart, an engine on its
    // stand, the car on the dyno. Pointed at, one lights its screen and the cursor says so.
    const ndc = (/** @type {PointerEvent} */ e) => {
      const r = stage.canvas.getBoundingClientRect();
      return /** @type {[number, number]} */ ([((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)]);
    };
    let hovered = null;
    const onMove = (/** @type {PointerEvent} */ e) => {
      if (live.current.mode !== 'bay' || e.pointerType === 'touch') return;
      const at = shop.pickAt(...ndc(e));
      const id = at;
      if (id === hovered) return;
      hovered = id;
      shop.hover(id ?? live.current.next);
      rested = 0;
      stage.canvas.style.cursor = id ? 'pointer' : '';
      for (const [k, el] of Object.entries(spots.current)) el?.toggleAttribute('data-hover', k === id);
    };
    /** The place whose marker is nearest a tap, if one is near enough. */
    const nearest = (/** @type {PointerEvent} */ e) => {
      const r = stage.canvas.getBoundingClientRect();
      let best = null; let least = NEAR_PX;
      for (const { id } of HOTSPOTS) {
        const m = spots.current[id]?.style;
        if (!m) continue;
        const d = Math.hypot(r.left + parseFloat(m.left) - e.clientX, r.top + parseFloat(m.top) - e.clientY);
        if (d < least) { least = d; best = id; }
      }
      return best;
    };
    let down = null;
    const onDown = (/** @type {PointerEvent} */ e) => { down = [e.clientX, e.clientY]; };
    const onUp = (/** @type {PointerEvent} */ e) => {
      // A tap or a click, not the end of a drag.
      // A tap counts while the camera is still settling (on a slow phone that is seconds of taps
      // doing nothing), and a finger rolls further than a mouse button does.
      const touched = e.pointerType === 'touch';
      if (live.current.mode !== 'bay' || (live.current.moving && !touched) || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > (touched ? 18 : 8)) return;
      const id = shop.pickAt(...ndc(e)) ?? (touched ? nearest(e) : null);
      if (id) live.current.onPick?.(id);
    };
    stage.canvas.addEventListener('pointermove', onMove);
    stage.canvas.addEventListener('pointerdown', onDown);
    stage.canvas.addEventListener('pointerup', onUp);
    const layer = document.createElement('div');
    layer.className = styles.surfaceLayer;
    host?.appendChild(layer);
    /** Which place each face belongs to: it shows only there. */
    const PLACE = { dynoMonitor: 'dyno', dynoConsole: 'dyno', standMonitor: 'stand', standConsole: 'stand', buildMonitor: 'build' };
    const faces = Object.entries(shop.surfaces).map(([name, sf]) => {
      const el = document.createElement('div');
      el.className = styles.surface;
      el.dataset.surface = name;
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.pointerEvents = 'auto';
      el.style.transformOrigin = '0 0';
      el.style.display = 'none';
      layer.appendChild(el);
      return { name, sf, el, pw: 0, ph: 0 };
    });
    let sizeW = 0; let sizeH = 0;
    const fit = () => {
      const w = host?.clientWidth ?? 0; const h = host?.clientHeight ?? 0;
      if (w !== sizeW || h !== sizeH) rested = 0;
      sizeW = w; sizeH = h;
    };
    fit();
    live.current.onSurfaces?.(Object.fromEntries(faces.map((f) => [f.name, f.el])));
    const corner = new THREE.Vector3();
    /** What of the view the page leaves clear at a station: below its header and the job bar. */
    const measureFrame = () => {
      const station = host?.parentElement?.querySelector('[data-station]');
      const hr = host?.getBoundingClientRect();
      if (!station || !hr) return;
      const r = station.getBoundingClientRect();
      shop.setFrame({ top: r.top - hr.top, bottom: hr.bottom - r.bottom, left: r.left - hr.left, right: hr.right - r.right, w: hr.width, h: hr.height });
    };

    return {
      sharpen: () => !live.current.covered && (live.current.mode === 'bay' || live.current.mode === 'desk'),
      dispose() {
        shop.dispose();
        live.current.onSurfaces?.(null);
        layer.remove();
        stage.canvas.removeEventListener('pointermove', onMove);
        stage.canvas.removeEventListener('pointerdown', onDown);
        stage.canvas.removeEventListener('pointerup', onUp);
      },
      update(dt) {
        const l = live.current;
        fit();
        // The next step's station shows itself: its screen a little brighter than the rest.
        if (l.nextDirty) { l.nextDirty = false; still = 0; rested = 0; shop.hover(l.next); shop.mark(l.next); }
        // Behind a page the shop is dimmed and still, and walked up to the dyno or the stand
        // nothing moves until it runs: while it comes to rest draw it a few times a second, not
        // sixty, so the page's own numbers have the machine to themselves.
        const station = l.mode === 'dyno' || l.mode === 'stand' || l.mode === 'build';
        const scene = station;
        if (scene) measureFrame();
        shop.setPose(l.mode === 'page' ? 'desk' : l.mode);
        // Wholly behind an app (a phone's app fills its screen): nothing of it shows, so it is
        // not drawn at all until it is uncovered (or the camera is still on its way).
        if (l.covered && !shop.moving()) {
          // Its picture's memory goes back too: the app over it may be drawing in 3D itself.
          if (touch) stage.park?.(true);
          return false;
        }
        stage.park?.(false);
        // Behind a page or the laptop nothing in it moves: a few pictures once the camera has stopped, and
        // then none, so the page (Physics draws engines of its own) has the graphics to itself.
        const behind = l.mode === 'page' || l.mode === 'desk';
        if (!behind || shop.moving() || l.specDirty || l.carsDirty || l.damageDirty) still = 0;
        else if (still >= 3) return false;
        // The shop floor, and a station with nothing running, is a still room: once nothing in it
        // moves it is not drawn again until something does, which leaves the battery alone and
        // the picture sharp.
        if (behind || shop.moving() || shop.busy() || l.specDirty || l.carsDirty || l.damageDirty || l.rpm > 0 || l.dynoRpm > 0) rested = 0;
        else if (rested >= SETTLE_S) return false;
        else rested += dt;
        const busy = scene && (shop.moving() || shop.busy() || l.damageDirty || l.specDirty
          || (l.mode === 'dyno' && l.dynoRpm > 0) || (l.mode === 'stand' && l.rpm > 0));
        // While it runs, thirty frames a second is plenty for a turning engine or wheels,
        // and leaves the readouts over it the rest of the machine.
        if (l.mode === 'page' || scene) {
          idle += dt;
          if (idle < (busy ? 1 / 30 : 0.25)) return false;
          dt = idle;
          idle = 0;
        }
        if (behind) still += 1;
        if (l.specDirty) { l.specDirty = false; shop.setEngine(l.spec); }
        if (l.carsDirty) { l.carsDirty = false; shop.setCars(l.cars ?? { dyno: {}, lift: {} }); }
        if (l.damageDirty) {
          l.damageDirty = false;
          const d = l.damage;
          shop.setDamage(d ? { piston: d.piston, bearing: d.bearing, valve: d.valve, failed: d.failed } : null, d?.where ?? null, d?.key ?? null);
        }
        shop.update(dt, l.rpm, l.dynoRpm);
        shop.camera.updateMatrixWorld();
        const moving = shop.moving();
        // Nothing is a button until the camera has stopped: a tap that lands as the view
        // swings is on whatever has just arrived under the finger.
        const flipped = l.moving !== moving;
        l.moving = moving;
        for (const f of faces) {
          const on = PLACE[/** @type {keyof typeof PLACE} */ (f.name)] === l.mode;
          f.el.style.display = on ? '' : 'none';
          if (flipped) f.el.style.pointerEvents = moving ? 'none' : 'auto';
          if (!on) continue;
          // The face's four corners on screen, and the box round them.
          let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
          f.sf.at.updateWorldMatrix(true, false);
          for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            corner.set((cx * f.sf.w) / 2, (cy * f.sf.h) / 2, 0).applyMatrix4(f.sf.at.matrixWorld).project(shop.camera);
            const sx = ((corner.x + 1) / 2) * sizeW; const sy = ((1 - corner.y) / 2) * sizeH;
            x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
          }
          const bw = Math.max(1, x1 - x0); const bh = Math.max(1, y1 - y0);
          // Laid out at the size it shows at, so its words are the page's own size there, once
          // the camera has stopped (not again every frame on the way).
          const minPx = f.name.endsWith('Console') ? (bh > bw ? 220 : 420) : 340;
          if (!moving || f.pw === 0) {
            const pw = Math.round(Math.max(minPx, bw));
            const ph = Math.round((pw * bh) / bw);
            if (Math.abs(pw - f.pw) > 2 || Math.abs(ph - f.ph) > 2) {
              f.pw = pw; f.ph = ph;
              f.el.style.width = `${pw}px`;
              f.el.style.height = `${ph}px`;
            }
          }
          f.el.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px) scale(${(bw / f.pw).toFixed(4)}, ${(bh / f.ph).toFixed(4)})`;
        }
        // Keep each button on its object.
        const canvas = canvasRef.current;
        if (!canvas || l.mode !== 'bay') return;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        shop.camera.updateMatrixWorld();
        for (const [id, at] of Object.entries(shop.anchors)) {
          const el = spots.current[id];
          if (!el) continue;
          v.copy(at).project(shop.camera);
          // Kept on screen, however narrow it is: a marker never goes past the edge.
          const pad = 48;
          el.style.left = `${Math.min(w - pad, Math.max(pad, ((v.x + 1) / 2) * w))}px`;
          el.style.top = `${Math.min(h - pad, Math.max(pad, ((1 - v.y) / 2) * h))}px`;
        }
      },
    };
  }, { shadows: true, real: true, load: loadShop });

  // Settings offers to turn the 3D back on once it has fallen back to the flat shop.
  useEffect(() => { if (failed) onFlat?.(); }, [failed, onFlat]);
  const waiting = !failed && !ready;
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    if (!waiting) { setLongWait(false); return undefined; }
    const t = setTimeout(() => setLongWait(true), LONG_WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  const flat = failed || (waiting && longWait);
  const bar = mode === 'bay' && touch && !flat;
  return (
    <div className={styles.backdrop} data-mode={mode}>
      {/* Until there is a picture the still stands in for it, never a black canvas. */}
      {!failed && <canvas key={canvasKey} ref={canvasRef} className={styles.backdropCanvas} />}
      {(failed || waiting) && <div className={failed ? styles.backdropFallback : `${styles.backdropFallback} ${styles.backdropWaiting}`} />}
      {waiting && mode === 'bay' && <p className={styles.backdropLoading} role="status">{loaded > 0 && loaded < 1 ? `Loading the shop ${Math.round(loaded * 100)}%` : 'Loading the shop'}</p>}
      {mode === 'desk' && (
        <button type="button" className={styles.lookUp} onClick={onLook} aria-label="Look up at the shop" />
      )}
      {mode === 'bay' && (
        <div className={flat ? styles.spotRow : styles.spotLayer} role={flat ? 'list' : undefined} aria-label={flat ? 'The shop' : undefined} aria-hidden={bar || undefined}>
          {flat && <h2 className={styles.spotRowHead}>The shop</h2>}
          {failed && on3d && <button type="button" className={styles.spot} onClick={on3d}><span className={`${styles.spotLabel} ink-frame`}>Show the 3D shop</span>{asked && why && NO_3D[why] && <span className={styles.spotHint}>{NO_3D[why]}</span>}</button>}
          {HOTSPOTS.map((h) => (
            <button
              key={h.id}
              ref={(el) => { spots.current[h.id] = el; }}
              type="button"
              className={styles.spot}
              tabIndex={bar ? -1 : undefined}
              data-spot={h.id}
              data-next={h.id === nextSpot ? 'true' : undefined}
              onClick={(e) => { if (touch || !live.current.moving || e.detail === 0) onPick(h.id); }}
              title={h.hint}
            >
              <span className={`${styles.spotLabel} ink-frame`}>{h.id === 'laptop' && phone ? 'Pick up the phone' : h.label}</span>
              {/* With no 3D room the places are a list, each saying what it is for. */}
              {flat && <span className={styles.spotHint} aria-hidden="true">{h.id === 'laptop' && phone ? 'Tune, messages and search' : h.hint}</span>}
            </button>
          ))}
        </div>
      )}
      {bar && (
        <nav className={styles.spotBar} aria-label="The shop">
          {HOTSPOTS.map((h) => {
            const Icon = h.id === 'laptop' && phone ? Smartphone : SPOT_ICONS[/** @type {keyof typeof SPOT_ICONS} */ (h.id)];
            return (
              <button key={h.id} type="button" className={styles.spotTab} data-next={h.id === nextSpot ? 'true' : undefined} onClick={() => onPick(h.id)}>
                <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
                <span>{h.id === 'laptop' ? (phone ? 'Phone' : 'Laptop') : h.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
