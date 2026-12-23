/** Decides what a 3D stage that cannot hold its frame rate gives up, and in what order. */

/**
 * How the shop is drawn on each rung, best first: drawn pixels per screen pixel, and what is
 * drawn besides the room itself. What costs most and is missed least goes first: the live
 * reflections and the contact shading, then the glow round the lights, then the moving
 * shadows. The room's own light and shadow are baked, so the last rung is still lit.
 * @typedef {{dpr: number, mirror: boolean, ao: boolean, glow: boolean, shadows: boolean}} Look
 * @type {ReadonlyArray<Look>}
 */
export const LOOKS = [
  { dpr: 2, mirror: true, ao: true, glow: true, shadows: true },
  { dpr: 1.5, mirror: true, ao: false, glow: true, shadows: true },
  { dpr: 1.25, mirror: false, ao: false, glow: true, shadows: true },
  { dpr: 1, mirror: false, ao: false, glow: false, shadows: true },
  { dpr: 1, mirror: false, ao: false, glow: false, shadows: false },
  { dpr: 0.75, mirror: false, ao: false, glow: false, shadows: false },
];
/** Drawn pixels per screen pixel, best first. */
export const DPR_LADDER = LOOKS.map((l) => l.dpr);
/** A drawn frame slower than this (ms) is slow: under about 40 frames a second. */
export const SLOW_FRAME_MS = 25;
/** Slow frames, net, before a step down. A fast frame pays back two. */
export const SLOW_RUN = 40;
/** A frame this slow (ms) counts three times: under 15 a second nobody should wait to be helped. */
export const CRAWL_FRAME_MS = 66;
/** A gap longer than this (ms) is a hidden tab or a stall, not a slow frame. */
export const STALL_MS = 500;
/**
 * Drawn frames not judged at the start. A scene's first seconds compile shaders and upload
 * textures, which is slow on every device; judged, a fast phone would step down on load and
 * stay down, since it never steps back up.
 */
export const WARMUP_FRAMES = 60;

/**
 * @param {number} [start] the rung a previous visit settled on
 * @returns {{rung: number, dpr: number, look: Look, frame: (ms: number, drew: boolean) => boolean}}
 *   `frame` takes the gap since the last frame and whether this one was drawn, and returns
 *   true when the stage should step down to `dpr` now
 */
export function createGovernor(start = 0) {
  let rung = Math.min(Math.max(0, Math.floor(start)), DPR_LADDER.length - 1);
  let slow = 0;
  let lastDrew = false;
  let drawn = 0;
  return {
    get rung() { return rung; },
    get dpr() { return DPR_LADDER[rung]; },
    get look() { return LOOKS[rung]; },
    frame(ms, drew) {
      // Judged across frames drawn back to back: an idle picture draws nothing, and the gaps
      // between its redraws say nothing about how fast it can draw.
      const judged = drew && lastDrew && ms > 0 && ms < STALL_MS;
      lastDrew = drew;
      if (!drew) { slow = 0; return false; }
      drawn += 1;
      if (!judged || drawn <= WARMUP_FRAMES) return false;
      slow = ms > SLOW_FRAME_MS ? slow + (ms > CRAWL_FRAME_MS ? 3 : 1) : Math.max(0, slow - 2);
      if (slow >= SLOW_RUN && rung < DPR_LADDER.length - 1) {
        rung += 1;
        slow = 0;
        return true;
      }
      return false;
    },
  };
}
