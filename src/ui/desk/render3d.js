/** Whether the 3D shop is drawn at all. */

/**
 * The player's own choice, and nothing else. The name before this one (`ecu-lab:3d`) was also
 * written when a build failed, so one bad build left a phone on the flat shop in every build after.
 */
const KEY = 'ecu-lab:3d-choice';
/** Set while the lit shop is up and in view: still set on the next visit, the page died drawing it. */
const TRYING = 'ecu-lab:3d-up';
/** Visits that died in the 3D with no healthy one between, when, in which build, and whether one has been healthy since. */
const TROUBLE = 'ecu-lab:3d-trouble';
/** Trouble is believed for this long (ms), and never past the build it was in. */
const TROUBLE_TTL_MS = 24 * 3600 * 1000;
/** Deaths before the shop is flat. The visit after the first draws less instead. */
const TOO_MANY = 2;
/** This file's address: the build puts a hash in it, so another build is another address. */
const BUILD = import.meta.url.split('?')[0];

/** A phone or tablet: less memory for a page, and a browser that closes it without a word. */
export const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** @returns {{n: number, at: string, healthy: boolean}} */
function trouble() {
  const [n, at, build, healthy] = String(window.localStorage.getItem(TROUBLE)).split('|');
  return { n: build === BUILD && Date.now() - Number(at) < TROUBLE_TTL_MS ? Number(n) || 0 : 0, at, healthy: healthy === 'healthy' };
}
const troubleSoFar = () => trouble().n;
const setTrouble = (/** @type {number} */ n) => window.localStorage.setItem(TROUBLE, `${n}|${Date.now()}|${BUILD}`);

/**
 * Safari on a phone kills a page that holds too much and loads it again, straight back into what
 * killed it. So a phone notes that the 3D is up, and takes the note back whenever the page goes
 * away in the ordinary way.
 * @param {boolean} up
 */
export function mark3d(up) {
  try {
    if (up && isTouch()) window.localStorage.setItem(TRYING, '1');
    else window.localStorage.removeItem(TRYING);
  } catch { /* private window: nothing to go by */ }
}

/** Once a page load, before the 3D starts: count the last visit if it died in it. */
let looked = false;
function lookBack() {
  if (looked) return;
  looked = true;
  if (!window.localStorage.getItem(TRYING)) return;
  window.localStorage.removeItem(TRYING);
  const { n, healthy } = trouble();
  setTrouble(healthy ? 1 : n + 1);
}

/**
 * The 3D has been up and well for a good while on a phone that had trouble with it. What it
 * learned stands (it goes on drawing less, which may be why it is well), but the next death
 * starts the count again: two deaths with an hour's play between them are not a phone that cannot draw it.
 */
export function healthy3d() {
  try {
    const { n, at } = trouble();
    if (n > 0) window.localStorage.setItem(TROUBLE, `${n}|${at}|${BUILD}|healthy`);
  } catch { /* private window: nothing was noted */ }
}

/** The 3D cannot be drawn here by this build: the next visits to it are flat, for a day. */
export function rule3dOut() {
  try { setTrouble(TOO_MANY); } catch { /* private window: it is just for this visit */ }
}

/** Whether the last visit died in the 3D, so this one should draw less. @returns {boolean} */
export function careful3d() {
  try { lookBack(); return troubleSoFar() > 0; } catch { return false; }
}

/** The player asked for the 3D in this visit: it is tried whatever this machine says it can do. */
let insisted = false;

/** @returns {'on'|'off'|'force'} what the player chose, or 'off' where it keeps failing; 'force' skips the software-renderer check */
export function read3d() {
  try {
    lookBack();
    const v = window.localStorage.getItem(KEY);
    if (v === 'off') return v;
    if (troubleSoFar() >= TOO_MANY) return 'off';
    return insisted || v === 'force' ? 'force' : 'on';
  } catch { return insisted ? 'force' : 'on'; }
}

/** The player's choice, which also forgets the trouble so far. @param {'on'|'off'|'force'} v */
export function write3d(v) {
  insisted = false;
  try {
    window.localStorage.removeItem(TROUBLE);
    if (v === 'on') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, v);
  } catch { /* private window: it is just for this visit */ }
}

/** The player asks for the 3D shop back. Only for this visit, until it has drawn (`drew3d`). */
export function insist3d() {
  write3d('on');
  insisted = true;
}

/**
 * The 3D has drawn a picture. Asked for on a machine that says it cannot, it did, so it is not
 * asked again; on any other the player's asking need not outlive the visit, or a machine it is
 * too slow for would never be given the flat shop again.
 */
export function drew3d() {
  try {
    if (!insisted && window.localStorage.getItem(KEY) !== 'force') return;
    if (hasHardwareGl()) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, 'force');
  } catch { /* private window: it is just for this visit */ }
}

let hardwareGl = /** @type {boolean|null} */ (null);

/** Renderer names of the GPU-less WebGL implementations. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

/**
 * Whether this machine draws WebGL in hardware: asked once, of a scratch canvas, with
 * `failIfMajorPerformanceCaveat`, which a software renderer (hardware acceleration off, a
 * blocklisted GPU) should refuse, and by the renderer's own name where the browser gives it.
 * @returns {boolean}
 */
export function hasHardwareGl() {
  if (hardwareGl != null) return hardwareGl;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      ?? c.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    // Chromium now hands out its SwiftShader software renderer even with the caveat flag, so
    // the renderer's own name is asked as well: SwiftShader (Chromium), llvmpipe and softpipe
    // (Mesa), Microsoft Basic Render Driver (Windows WARP) and Apple's software renderer all
    // draw on the CPU, where one frame of the shop took about a second and froze the page.
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    hardwareGl = !!gl && !SOFTWARE_RENDERER.test(renderer);
    /** @type {any} */ (gl)?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    hardwareGl = false;
  }
  return hardwareGl;
}
