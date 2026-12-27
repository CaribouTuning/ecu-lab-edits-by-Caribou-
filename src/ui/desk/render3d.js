/** Whether the 3D shop is drawn at all. */

const KEY = 'ecu-lab:3d';
/** Set while the lit shop is up and in view: still set on the next visit, the page died drawing it. */
const TRYING = 'ecu-lab:3d-up';

/** A phone or tablet: less memory for a page, and a browser that closes it without a word. */
export const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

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

/** Once a page load, before the 3D starts: the last visit died in it, so this one is flat until the player turns it on. */
let looked = false;
function diedLastTime() {
  if (looked) return;
  looked = true;
  if (!window.localStorage.getItem(TRYING)) return;
  window.localStorage.removeItem(TRYING);
  window.localStorage.setItem(KEY, 'off');
}

/** @returns {'on'|'off'|'force'} what the player or a failed start chose; 'force' skips the software-renderer check */
export function read3d() {
  try {
    diedLastTime();
    const v = window.localStorage.getItem(KEY);
    return v === 'off' || v === 'force' ? v : 'on';
  } catch { return 'on'; }
}

/** @param {'on'|'off'|'force'} v */
export function write3d(v) {
  try {
    if (v === 'on') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, v);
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
