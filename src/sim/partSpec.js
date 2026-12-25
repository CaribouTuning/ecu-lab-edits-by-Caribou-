/**
 * The engine's spec sheet: the parts whose figures every engine used to share.
 *
 * Each figure is an optional field on the engine. Where an engine states one, the physics runs
 * on it; where it does not, the physics runs on the shared figure exactly as before, and the
 * sheet says so. A figure is listed here only if something in the simulation reads it, the right
 * way round: the crevice volume (COEFF.CREVICE_VOLUME_FRAC) is not, because the cycle takes it out
 * of the working volume without taking its gas out of the burn, so a bigger one makes more power.
 *
 * Every stated figure carries where it came from (`partSources`):
 *   published  the maker's, or a parts maker's, own figure
 *   measured   taken off the part by someone else and published
 *   estimated  worked out from the engine's other dimensions, or fitted
 */

import { COEFF } from './coefficients.js';
import { ECU_COEFF } from './ecu/ecuCoefficients.js';

/** @typedef {'published'|'measured'|'estimated'|'shared'} PartSource */

/**
 * @typedef {object} PartSpec
 * @property {string} key the engine field
 * @property {string} label
 * @property {string} unit
 * @property {(e: {stroke: number, displacementL: number}) => number} shared what an engine that
 *   does not state it runs on. The throttle's is sized to the engine (`throttleBoreM`), so it has none
 * @property {(v: number, e: {stroke: number}) => Record<string, number>} derived what the
 *   physics reads, from the stated figure
 */

/** @type {PartSpec[]} */
export const PART_SPECS = [
  {
    key: 'rodLengthMm', label: 'Connecting rod, centre to centre', unit: 'mm',
    shared: (e) => (COEFF.ROD_RATIO * e.stroke) / 2,
    derived: (v, e) => ({ rodRatio: v / (e.stroke / 2) }),
  },
  {
    key: 'crankInertiaKgm2', label: 'Crank, flywheel and damper inertia', unit: 'kg·m²',
    shared: (e) => ECU_COEFF.INERTIA_BASE + ECU_COEFF.INERTIA_PER_L * e.displacementL,
    derived: (v) => ({ crankInertiaKgm2: v }),
  },
  {
    key: 'chamberWallK', label: 'Cylinder wall temperature, hot', unit: 'K',
    shared: () => COEFF.WALL_TEMP_K,
    derived: (v) => ({ chamberWallK: v }),
  },
  {
    key: 'blowbyPerBarS', label: 'Ring blowby, share of the charge per bar per second', unit: '',
    shared: () => COEFF.BLOWBY_PER_BAR_S,
    derived: (v) => ({ blowbyPerBarS: v }),
  },
  {
    key: 'burnBaseDeg', label: 'Burn duration at the reference speed and bore', unit: '°',
    shared: () => COEFF.BURN_DURATION_BASE_DEG,
    derived: (v) => ({ burnBaseDeg: v }),
  },
  {
    key: 'flameDevDeg', label: 'Spark to a self-sustaining flame', unit: '°',
    shared: () => COEFF.FLAME_DEVELOPMENT_DEG,
    derived: (v) => ({ flameDevDeg: v }),
  },
  {
    key: 'plenumL', label: 'Intake plenum volume', unit: 'L',
    shared: (e) => COEFF.BREATH_PLENUM_VOLUME_SHARE * e.displacementL,
    derived: (v) => ({ plenumL: v }),
  },
  {
    key: 'manifoldPrimaryMm', label: 'Factory exhaust manifold, primary length', unit: 'mm',
    shared: () => COEFF.EXH_PRIMARY_MANIFOLD_M * 1000,
    derived: (v) => ({ manifoldPrimaryMm: v }),
  },
  {
    key: 'throttleBoreMm', label: 'Throttle bore', unit: 'mm',
    shared: () => NaN,
    derived: (v) => ({ throttleBoreMm: v }),
  },
];

/** Whether an engine states a figure. @param {any} v @returns {v is number} */
const stated = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * What the physics reads for the figures this engine states, and nothing for those it does not:
 * an engine with none derives exactly what it did before the sheet existed.
 * @param {any} cfg
 * @returns {Record<string, number>}
 */
export function partFiguresOf(cfg) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const p of PART_SPECS) if (stated(cfg[p.key])) Object.assign(out, p.derived(cfg[p.key], cfg));
  return out;
}

/**
 * The sheet itself: every figure this engine runs on, and where it came from. A stated figure
 * with no source given reads as estimated, never as published.
 * @param {any} cfg
 * @param {{displacementL: number, throttleBoreM: number}} at
 * @returns {Array<{key: string, label: string, unit: string, value: number, source: PartSource}>}
 */
export function partSheet(cfg, at) {
  return PART_SPECS.map((p) => {
    const own = stated(cfg[p.key]);
    const shared = p.key === 'throttleBoreMm' ? at.throttleBoreM * 1000
      : p.shared({ stroke: cfg.stroke, displacementL: at.displacementL });
    return {
      key: p.key, label: p.label, unit: p.unit,
      value: own ? cfg[p.key] : shared,
      source: own ? (cfg.partSources?.[p.key] ?? 'estimated') : 'shared',
    };
  });
}
