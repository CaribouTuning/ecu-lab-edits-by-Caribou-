/**
 * The checks every job shares, and a helper the job definitions use. Their own module so
 * the hand-written customers (jobs.js) and the generated ones (generate.js) can both use
 * them without importing each other.
 */

import { getCal, setCal } from '../../sim/index.js';

/** @typedef {import('./jobs.js').Criterion} Criterion */

/** How far over the factory knock threshold that shop set it: clear of the noise of every cam these jobs fit. */
const CAM_THRESHOLD_GAIN = 1.6;

/** What keeps an engine alive: no knock, never lean under load, and a survivable exhaust. */
export const SAFE = /** @type {Criterion[]} */ ([
  { type: 'events', kind: 'safety', types: ['knock', 'unheardknock', 'nitrousknock'], label: 'No knock' },
  { type: 'events', kind: 'safety', types: ['lean', 'nitrouslean', 'fuel'], label: 'Never lean or out of fuel under load' },
  { type: 'maxEgt', kind: 'safety', max: 950, label: 'Exhaust temperature in a safe range' },
]);

/** Whatever else the job is about, the car still has to idle. */
export const IDLES = /** @type {Criterion} */ ({ type: 'idle', kind: 'request', swing: 120, offset: 150, label: 'Still idles smoothly' });

/**
 * A tune patch: the knock sensor set up for a louder valvetrain, as a shop that fits a big cam
 * does. Left at the factory threshold, the ECU hears the cam as knock and pulls timing all pull.
 * @param {{ecu: any}} t
 */
export const knockSetForCam = (t) => {
  const c = getCal(t.ecu, 'ignition.knockThreshold');
  return { ecu: setCal(t.ecu, 'ignition.knockThreshold', { ...c, z: c.z.map((/** @type {number} */ v) => Math.round(v * CAM_THRESHOLD_GAIN * 100) / 100) }) };
};

/** A build patch that fits parts on top of whatever the car already has. @param {object} patch */
export const withMods = (patch) => (b) => ({ mods: { ...b.mods, ...patch } });
