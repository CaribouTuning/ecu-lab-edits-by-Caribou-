/**
 * Whether an engine and its tables, read from a save, can be put on a bench: every screen reads
 * them on every draw, so one missing table or a part this build does not have stops the game
 * before its first page, on every visit.
 */

import { BOOST_AXIS, COMPRESSOR_OPTS, EXHAUST_DIA_OPTS, FUEL_CHOICES, INJECTOR_OPTS, TURBINE_OPTS, deriveEngine, layoutById, upgradeEcuCalibration } from '../../sim/index.js';

import { makeInitialState } from './initialState.js';

/** Each part picked from a list, and the list. A save from a newer build can point past the end of one. */
const LISTS = { injIdx: INJECTOR_OPTS, turbineIdx: TURBINE_OPTS, compressorIdx: COMPRESSOR_OPTS, octaneIdx: FUEL_CHOICES, exhaustDiaIdx: EXHAUST_DIA_OPTS };

const numbers = (/** @type {unknown} */ row, /** @type {number|undefined} */ n = undefined) => Array.isArray(row) && (n == null || row.length === n) && row.every(Number.isFinite);

/**
 * The three tables, a number in every cell of the breakpoints they sit on.
 * @param {any} t @returns {boolean}
 */
export function tablesFit(t) {
  const axes = /** @type {any} */ (layoutById(t?.layout));
  return ['ve', 'timing', 'afr'].every((k) => {
    const { load, rpm } = axes[k] ?? {};
    return numbers(load) && numbers(rpm) && Array.isArray(t?.[k]) && t[k].length === load.length && t[k].every((/** @type {any} */ row) => numbers(row, rpm.length));
  });
}

/**
 * Whether a saved car's engine and tables are whole.
 * @param {{build: any, tune: any}|null|undefined} car
 * @returns {boolean}
 */
export function benchOpens(car) {
  try {
    const { build, tune } = /** @type {any} */ (car);
    if (!Object.entries(LISTS).every(([k, list]) => list[build[k]] != null)) return false;
    if (!build.mods || !numbers(build.boostCurve, BOOST_AXIS.length) || !tune.ecu || !tablesFit(tune)) return false;
    return ['bore', 'stroke', 'compression', 'redline'].every((k) => Number.isFinite(build.engineConfig[k]))
      && Number.isFinite(deriveEngine(build.engineConfig).displacementL);
  } catch {
    return false;
  }
}

/**
 * SANDBOX's saved engine and tables laid over this build's defaults, so a save from before a field
 * existed still opens, its calibration brought up to this build's settings.
 * @param {{build: any, tune: any}} save as storage.js `loadSandbox` read it
 * @returns {{build: any, tune: any}|null} null where the save is damaged, or needs parts this build does not have
 */
export function openSandboxSave(save) {
  try {
    // The placeholder's: its engine is always the save's own (makeInitialState).
    const fresh = makeInitialState({ blank: true });
    const tune = { ...fresh.tune, ...save.tune, selection: null };
    const toldCc = save.build?.ecuInjectorCc;
    tune.ecu = upgradeEcuCalibration(tune.ecu, toldCc);
    // A spare map that cannot run is an empty slot.
    tune.maps = fresh.tune.maps.map((none, i) => (tablesFit(tune.maps?.[i]) ? { ...tune.maps[i], ...(tune.maps[i].ecu ? { ecu: upgradeEcuCalibration(tune.maps[i].ecu, toldCc) } : {}) } : none));
    // A car saved before its air meter was modelled goes on reading air as it did.
    const { maf: _maf, ...sensorHw } = fresh.build.sensorHw;
    const car = { build: { ...fresh.build, sensorHw, engineReady: true, ...save.build }, tune };
    return benchOpens(car) ? car : null;
  } catch {
    return null;
  }
}
