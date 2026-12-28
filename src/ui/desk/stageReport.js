/**
 * What the 3D shop's drawing did, on screen, for a device we cannot hold: open the game with
 * `?debug3d` on the address and photograph the corner. Off, it does nothing.
 */

import { world as W } from '../tokens.js';

const QUIET = { say() {}, error() {}, stage() {}, dispose() {} };

/**
 * @param {boolean} wanted only the lit shop reports
 * @returns {{say: (what: string, value: any) => void, error: (where: string, e: any) => void, stage: (stage: any) => void, dispose: () => void}}
 */
export function stageReport(wanted) {
  if (!wanted || !new window.URLSearchParams(window.location.search).has('debug3d')) return QUIET;
  const t0 = window.performance.now();
  /** @type {Record<string, string>} */
  const facts = {};
  const box = document.createElement('pre');
  box.dataset.debug3d = '';
  box.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:99999;max-width:92vw;margin:0;padding:6px;font:11px/1.35 monospace;white-space:pre-wrap;pointer-events:none';
  box.style.color = W.white;
  box.style.background = W.black;
  document.body.appendChild(box);
  const say = (what, value) => {
    facts[what] = `${value} (${((window.performance.now() - t0) / 1000).toFixed(1)}s)`;
    box.textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join('\n');
  };
  say('3D', 'loading');
  return {
    say,
    error: (where, e) => say(`error in ${where}`, String(e?.stack ?? e).slice(0, 400)),
    stage(stage) {
      const gl = stage.renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      say('graphics', info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      say('version', gl.getParameter(gl.VERSION));
      say('can', ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear'].filter((x) => gl.getExtension(x)).join(' ') || 'no float pictures');
      say('limits', `samples ${stage.renderer.capabilities.maxSamples} textures ${stage.renderer.capabilities.maxTextures} size ${stage.renderer.capabilities.maxTextureSize}`);
      say('3D', 'files in');
    },
    // Left up: what went wrong is what it is for. The next one replaces it.
    dispose() { box.style.bottom = 'auto'; box.style.top = '4px'; },
  };
}
