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
/**
 * Where the browser itself hands out fewer frames, a frame is slow only past this many of its
 * own: an iPhone in Low Power Mode gives every page 30 a second, however little it draws, and
 * judged against 60 the shop fell to its lowest resolution on a phone that was keeping up.
 */
export const SLOW_TICKS = 1.5;
/** The slowest a browser's own pace is taken to be (ms): slower is a busy page, not a pace. */
const SLOWEST_TICK_MS = 34;
/** Undrawn frames that tell the pace, and how many of the latest are kept. */
const TICKS_MIN = 8;
const TICKS_KEPT = 21;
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
/** The same in time (ms): on a machine that crawls, sixty frames is ten seconds of crawling. */
export const WARMUP_MS = 3000;
/** Slower than this (ms) with nothing left to give up, under about 8 a second, is no picture at all. */
export const HOPELESS_FRAME_MS = 120;
/** Such frames in a row before the 3D is given up for the flat shop. */
export const HOPELESS_RUN = 25;

/**
 * @param {number} [start] the rung a previous visit settled on
 * @returns {{rung: number, dpr: number, look: Look, hopeless: boolean, frame: (ms: number, drew: boolean) => boolean}}
 *   `frame` takes the gap since the last frame and whether this one was drawn, and returns
 *   true when the stage should step down to `dpr` now
 */
export function createGovernor(start = 0) {
  let rung = Math.min(Math.max(0, Math.floor(start)), DPR_LADDER.length - 1);
  let slow = 0;
  let lastDrew = false;
  let drawn = 0;
  let warm = 0;
  let hopelessRun = 0;
  /** @type {number[]} gaps between frames in which nothing was drawn: the browser's own pace */
  const ticks = [];
  let slowMs = SLOW_FRAME_MS;
  const pace = (/** @type {number} */ ms) => {
    ticks.push(ms);
    if (ticks.length > TICKS_KEPT) ticks.shift();
    if (ticks.length < TICKS_MIN) return;
    const tick = [...ticks].sort((a, b) => a - b)[ticks.length >> 1];
    slowMs = Math.max(SLOW_FRAME_MS, Math.min(tick, SLOWEST_TICK_MS) * SLOW_TICKS);
  };
  return {
    get rung() { return rung; },
    get dpr() { return DPR_LADDER[rung]; },
    get look() { return LOOKS[rung]; },
    /** The last rung, and still too slow to use: show the flat shop. */
    get hopeless() { return hopelessRun >= HOPELESS_RUN; },
    frame(ms, drew) {
      // Judged across frames drawn back to back: an idle picture draws nothing, and the gaps
      // between its redraws say nothing about how fast it can draw.
      const judged = drew && lastDrew && ms > 0 && ms < STALL_MS;
      if (!drew && !lastDrew && ms > 0 && ms < STALL_MS) pace(ms);
      lastDrew = drew;
      if (!drew) { slow = 0; return false; }
      drawn += 1;
      if (!judged) return false;
      if (drawn <= WARMUP_FRAMES && warm < WARMUP_MS) { warm += ms; return false; }
      const last = DPR_LADDER.length - 1;
      hopelessRun = rung === last && ms > HOPELESS_FRAME_MS ? hopelessRun + 1 : 0;
      slow = ms > slowMs ? slow + (ms > CRAWL_FRAME_MS ? 3 : 1) : Math.max(0, slow - 2);
      if (slow >= SLOW_RUN && rung < last) {
        // At a crawl one rung is not enough, and each wait for the next is seconds long.
        rung = Math.min(last, rung + (ms > CRAWL_FRAME_MS ? 2 : 1));
        slow = 0;
        return true;
      }
      return false;
    },
  };
}
