/**
 * The generic start-up file the capstone car arrives on (jobs.js 'first-file'): what an
 * aftermarket ECU's maker ships so an engine will start and run, written for no engine in
 * particular. Rich, retarded and flat, so it is safe and slow, and no table in it is right:
 * the air is a guess, cruise is rich, full throttle is richer than power wants, and the
 * spark is far short of what the engine takes.
 */

import { layoutById } from '../../sim/index.js';

/** Where a start-up file treats the engine as under load, kPa. */
const LOADED_KPA = 60;
/** From here up it is full throttle, kPa. */
const FULL_KPA = 85;
/** Below this the spark is the idle's, and the factory's own is kept: the car has to idle. */
const IDLE_RPM = 1000;

/** @param {number} rpm @param {number} lo @param {number} hi degrees at 1500 and at 7000 RPM */
const ramp = (rpm, lo, hi) => Math.round(lo + (hi - lo) * Math.min(1, Math.max(0, (rpm - 1500) / 5500)));

/**
 * @param {any} t the tune the car would have had
 * @returns {{ve: number[][], afr: number[][], timing: number[][]}}
 */
export function startUpFile(t) {
  const axes = layoutById(t.layout);
  return {
    ve: axes.ve.load.map((kpa) => axes.ve.rpm.map(() => Math.round(kpa >= FULL_KPA ? 105 : 75 + (30 * (kpa - 25)) / (FULL_KPA - 25)))),
    afr: axes.afr.load.map((kpa) => axes.afr.rpm.map(() => (kpa >= LOADED_KPA ? 11.8 : 13.5))),
    timing: t.timing.map((row, ri) => row.map((v, ci) => {
      const rpm = axes.timing.rpm[ci];
      if (rpm <= IDLE_RPM) return v;
      return axes.timing.load[ri] >= FULL_KPA ? ramp(rpm, 4, 17) : ramp(rpm, 15, 25);
    })),
  };
}
