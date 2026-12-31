/**
 * Nissan's load axis: base fuel schedule (BFS), a pulse width in milliseconds.
 *
 * A Nissan ECU has no manifold pressure sensor to read its tables by. It multiplies the air meter's
 * flow by a constant, K, over engine speed, and gets the injector pulse that air would need at
 * lambda 1 on the injectors K was written for: the base fuel schedule. That number is the start of
 * the fuel sum AND the load every table is looked up by. So K does two jobs, and changing it for
 * injectors or fuel moves every load-indexed table to another cell. Bigger injectors, smaller K,
 * smaller BFS: full throttle now reads rows written for part throttle, with their timing and their
 * mixture. That is what this module is for.
 *
 * SOURCES (opened):
 * - Pytrex/NissanDefinitions, RomRaider definitions its README says derive from "an official
 *   Nissan/Renault a2l file", 2003-2008 350Z ROMs included (CF48D is a 2006 car):
 *   `mKCONST` "K-Value", ms/kg, "Air volume pulse width conversion constant. Represents a fuel
 *   injector factor"; `mTP100`, "BFS at which maximum airflow occurs ... if BFS = BFS Scaler,
 *   Cylinder Filling Up Efficiency = 100%". The ignition maps (16 × 16) and target AFR maps (8 × 8
 *   and 16 × 16) are read by that filling efficiency, BFS over one constant, and engine speed; the
 *   knock limit, misfire and fuel trim maps by BFS in ms. The BFS axes are stored in steps of 0.125 ms.
 * - EcuTek ProECU Nissan 370Z tuning guide V1.43, section 3.9: "BFS Multiplier (K-Factor): this
 *   multiplies Mass Airflow into Engine Load ... default value of 26806", and of the constant that
 *   turns BFS into 100% load, "increasing this map will advance ignition timing".
 * - NIStune, Nissan ECU Tuning Basics V1.6: new K = old K × old cc ÷ new cc; K moves the load
 *   (TP), and the load scales are then rescaled to put it back.
 *
 * So the real spark and mixture axes are a percentage, BFS over a constant. This one is written in
 * the milliseconds that percentage is worked out from: the same cells, and the rescale below is the
 * same act as changing that constant.
 *
 * NOT NISSAN'S: the breakpoint values. They sit in each car's flash and were not found published;
 * `nissanAxes` generates sixteen even rows. The size and the 0.125 ms step are Nissan's.
 */

import { GASOLINE_STOICH } from '../constants.js';

/** The factory engines whose computer reads its tables this way: the 350Z, G35 and 370Z's VQs. */
export const NISSAN_BFS_PRESETS = Object.freeze(['vq35de-revup', 'vq35de', 'vq35hr', 'vq37vhr']);

/** Id of the layout whose spark and mixture tables are read by base fuel schedule. */
export const NISSAN_LAYOUT_ID = 'nissan-bfs';

/**
 * The stock K the tools show for the VQ35HR and VQ37VHR: 26,806 (EcuTek's 370Z guide; an HP Academy
 * thread on a 2008 G35 says the same). None was found for the VQ35DE.
 */
export const STOCK_K = Object.freeze({ vq35hr: 26806, vq37vhr: 26806 });

/** The step Nissan stores a BFS breakpoint in, ms. */
const BFS_STEP_MS = 0.125;
/** Rows and columns of Nissan's main spark maps. */
export const NISSAN_ROWS = 16;

/** How far the load axis may sit from what its breakpoints were written for before it matters, share. */
export const LOAD_AXIS_SLACK = 0.03;

/** The K fuel multiplier in a calibration, % of the factory's for the injector size set. @param {any} cal */
export const kFuelPctOf = (cal) => cal?.injector?.kFuelPct ?? 100;

/**
 * The injector flow the ECU works its pulses out for: the size it is set for, over K. K up by a
 * tenth and every pulse is a tenth longer, as if the injectors were that much smaller.
 * @param {number} ecuInjectorCc @param {number} [kFuelPct]
 */
export const kFuelledCc = (ecuInjectorCc, kFuelPct = 100) => (kFuelPct === 100 ? ecuInjectorCc : (ecuInjectorCc * 100) / kFuelPct);

/**
 * K as the tuning tools show it, on an engine whose stock constant was found: the stock number,
 * scaled by the injector flow and the K set here. Null for the others.
 * @param {string|null|undefined} presetId @param {{stockCc: number, ecuInjectorCc: number, kFuelPct: number}} set
 */
export function shownK(presetId, { stockCc, ecuInjectorCc, kFuelPct }) {
  const stock = STOCK_K[/** @type {'vq35hr'} */ (presetId ?? '')];
  return stock ? Math.round((stock * stockCc) / kFuelledCc(ecuInjectorCc, kFuelPct)) : null;
}

/**
 * Base fuel schedule per gram of air in a cylinder, ms/g: K's own arithmetic, with no rail pressure
 * correction, target, trim or dead time in it.
 * @param {number} ecuCc injector flow the ECU works with (`kFuelledCc`)
 * @param {{stoich?: number, density: number}} ecuFuel the fuel it was calibrated for
 */
export const bfsMsPerG = (ecuCc, ecuFuel) => 60000 / ((ecuFuel.stoich ?? GASOLINE_STOICH) * ecuFuel.density * ecuCc);

/**
 * Sixteen even rows of BFS up to just past `topMs`, on the 0.125 ms step, highest first.
 * @param {number[]} rpm @param {number} topMs the most the engine reaches
 * @param {number} msPerG what the rows are written for
 * @returns {import('../layouts.js').TableAxes}
 */
export function nissanAxes(rpm, topMs, msPerG) {
  const step = Math.max(BFS_STEP_MS, Math.ceil(topMs / NISSAN_ROWS / BFS_STEP_MS - 1e-6) * BFS_STEP_MS);
  return { rpm: [...rpm], load: Array.from({ length: NISSAN_ROWS }, (_, i) => step * (NISSAN_ROWS - i)), loadUnit: 'ms', msPerG };
}

/**
 * The Nissan layout for an engine: spark and mixture by BFS. VE stays on the engine's own
 * manifold pressure axes, because a Nissan has no VE table to give it an axis.
 * @param {import('../layouts.js').TableAxes} engine the engine's own axes
 * @param {number} topMs @param {number} msPerG
 * @returns {import('../layouts.js').Layout}
 */
export function nissanLayout(engine, topMs, msPerG) {
  const axes = nissanAxes(engine.rpm, topMs, msPerG);
  return {
    id: NISSAN_LAYOUT_ID,
    label: `Nissan BFS (spark and mixture ${axes.rpm.length} × ${axes.load.length}, ms)`,
    ecu: 'Nissan ECU (350Z, G35, 370Z)',
    note: 'Spark and mixture are read by base fuel schedule: the injector pulse, in ms, that the air the ECU measures needs at lambda 1. K and the injector scaling move it, so they move every cell the ECU reads. The table size is Nissan\'s; the breakpoint values are made for this engine, because the car\'s own sit in its flash and are not published. The VE table stays on manifold pressure: a real Nissan has none.',
    ve: engine,
    timing: axes,
    afr: axes,
  };
}

const TABLES = /** @type {const} */ (['ve', 'timing', 'afr']);
/** @param {any} layout @returns {any} its BFS axis, or null */
export const bfsAxisOf = (layout) => (layout && typeof layout === 'object' ? TABLES.map((k) => layout[k]).find((a) => a?.loadUnit === 'ms') ?? null : null);

/**
 * A layout with its BFS axes told how many ms a gram of air is worth NOW, so an air charge can be
 * placed on them. The breakpoints and what they were written for stay as they are; any other layout
 * comes back untouched.
 * @template L
 * @param {L} layout @param {number} msNow
 * @returns {L}
 */
export function bindLoadAxis(layout, msNow) {
  if (!bfsAxisOf(layout)) return layout;
  const out = /** @type {any} */ ({ ...layout });
  for (const k of TABLES) if (out[k].loadUnit === 'ms') out[k] = { ...out[k], msNow };
  return out;
}

/**
 * How far the ECU's load has moved off what the tables were written for: 1 where K, the injector
 * scaling and the fuel are as they were. Under 1, every load reads a lower row than it did.
 * @param {any} layout @param {number} msNow ms per gram now, without the air meter's error
 */
export function loadShift(layout, msNow) {
  const axis = bfsAxisOf(layout);
  return axis?.msPerG ? msNow / axis.msPerG : 1;
}

/**
 * The tuner's answer to a moved load axis: every BFS breakpoint multiplied by as much as the load
 * moved, so each operating point reads the cells it read before. No cell value changes. (On the car
 * this is the 100% load constant, or the load scales.)
 * @template L
 * @param {L} layout @param {number} msNow
 * @returns {L}
 */
export function rescaleLoadAxis(layout, msNow) {
  const shift = loadShift(layout, msNow);
  if (shift === 1) return layout;
  const out = /** @type {any} */ ({ ...layout });
  for (const k of TABLES) {
    if (out[k].loadUnit === 'ms') out[k] = { ...out[k], load: out[k].load.map((/** @type {number} */ v) => Number((v * shift).toFixed(4))), msPerG: msNow };
  }
  return out;
}

/** What the injector scaling entry says and asks for, K included. */
export function injectorScaleText(/** @type {{injectorCc: number, setCc: number, kFuelPct: number}} */ { injectorCc, setCc, kFuelPct }) {
  const ratio = injectorCc / kFuelledCc(setCc, kFuelPct);
  const wantK = Math.round((setCc / injectorCc) * 1000) / 10;
  return {
    msg: `Injector scaling mismatch: K fuel multiplier at ${kFuelPct}% makes the ECU meter for ${Math.round(kFuelledCc(setCc, kFuelPct))}cc injectors and ${injectorCc}cc are fitted`,
    cause: `The ECU's pulse is K × airflow ÷ engine speed. With the injector size set to ${setCc}cc and K at ${kFuelPct}%, every pulse delivers about ${(ratio * 100).toFixed(0)}% of the intended fuel, so the whole tune runs ${ratio > 1 ? 'rich' : 'lean'} no matter what your AFR table asks for. The same number is the load the ECU reads its tables by.`,
    fix: setCc === injectorCc
      ? 'On TUNE → INJECTORS, set K fuel multiplier back to 100%: the injector flow set there already matches what is fitted.'
      : `On TUNE → INJECTORS, set K fuel multiplier to ${wantK}%, or set the injector flow rate (scaling) to ${injectorCc} cc/min with K at 100%.`,
  };
}

/**
 * The pull log's entry for a load axis that no longer means what the tables were written for. It
 * is a problem where the pull ran into trouble it explains (knock from part-throttle timing, a lean
 * target from a part-throttle row), and a note where nothing went wrong.
 * @param {any} layout the tables' layout as it stands
 * @param {number} msNow ms per gram now, without the air meter's error
 * @param {{points: any[], trouble: boolean, kFix?: string|null}} pull `kFix`: what puts K right, where it is K that is off
 * @returns {object[]}
 */
export function loadAxisEvents(layout, msNow, { points, trouble, kFix = null }) {
  const shift = loadShift(layout, msNow);
  if (Math.abs(shift - 1) <= LOAD_AXIS_SLACK || !points.length) return [];
  const top = points.reduce((a, b) => ((b.bfs ?? 0) > (a.bfs ?? 0) ? b : a));
  const pct = Math.round(Math.abs(shift - 1) * 100);
  const down = shift < 1;
  return [{
    type: 'loadaxis', severity: trouble ? 3 : 1, impact: trouble ? Math.round(Math.min(30, 10 + pct / 2)) : 4,
    rpmStart: points[0].rpm, rpmEnd: points[points.length - 1].rpm,
    msg: `The load axis has moved: base fuel schedule reads ${pct}% ${down ? 'lower' : 'higher'} than the spark and mixture tables were written for`,
    cause: `Base fuel schedule is K × airflow ÷ engine speed, and the ECU reads both tables by it. The injector scaling, K or the fuel has changed since their rows were set, so the same air now makes ${top.bfs.toFixed(1)} ms at ${top.rpm.toLocaleString('en-US')} RPM where it made ${(top.bfs / shift).toFixed(1)} ms. ${down ? 'Full throttle is reading rows written for part throttle, with more timing and a leaner target than full throttle takes.' : 'Every load is reading rows written for more load, with less timing and more fuel than it needs, and full throttle can run off the top row.'}`,
    fix: kFix ?? 'On TUNE → SPARK, press Rescale the load axis: it multiplies the BFS rows of the spark and mixture tables by the same amount, so each load reads the cells it read before. No cell changes. Do it before you touch any timing or mixture.',
    ...(trouble ? {} : { note: true }),
  }];
}
