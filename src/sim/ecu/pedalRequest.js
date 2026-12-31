/**
 * The driver's pedal on its way to the throttle blade.
 *
 * On an electronic throttle the pedal is a request. A Nissan ECU turns it into a logical pedal
 * position (its accelerator curves), that into an air flow request it calls QH0, that into a
 * torque request by a QH0 × RPM map, and the torque it allows into a blade angle (EcuTek ProECU
 * 370Z tuning guide §3.4 and §3.6; Nissan's own symbols as published in Pytrex/NissanDefinitions,
 * "QH0/Torque Conversion Map ... directly influences throttle opening"). So a pedal on the floor
 * does not mean an open throttle.
 *
 * Here the chain is two tables: the pedal curve (`airflow.pedalMap`), then the pedal request
 * table (`torque.pedalRequest`, engine speed × pedal), whose values are the throttle opening
 * allowed. The real middle step is in Nm; this one is written in the opening it ends in, which
 * is what a log shows, and is a simplification.
 */

import { BARO_KPA } from '../constants.js';
import { clamp } from '../math.js';

import { curve, map2, read1, read2 } from './ecuTables.js';

/** Pedal rows of the request table, %. */
const PEDAL_AXIS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

/** Openings closer than this are the same opening, %: table arithmetic, not a request. */
const SAME_PCT = 0.05;

/** How far under the pedal curve the table must hold the blade for the log to say so, %. */
export const PEDAL_CAP_REPORT_PCT = 3;

/**
 * The neutral table: the blade goes where the pedal curve asks at every speed.
 * @param {number[]} rpmAxis
 */
export const neutralPedalRequest = (rpmAxis) => map2(rpmAxis, PEDAL_AXIS, (_, pedal) => pedal);

/**
 * The most throttle a stock 370Z gives with the pedal on the floor, by engine speed, %.
 *
 * SOURCE: EcuTek ProECU Nissan 370Z tuning guide V1.43 §5.3, the log of factory ROM
 * 23710-1EM9A with the pedal pinned: throttle sensor 1.865 V at 1,300 RPM, falling to about
 * 1.6 V by 2,075, fully open (4.14 V) by about 2,150-2,170; the guide says the throttle "does not
 * fully open below 2400rpm", on some cars not until 3,200.
 * ESTIMATE: the voltages as openings. The guide prints no closed-throttle voltage; 0.62 V (this
 * game's own closed throttle) is assumed, giving 35% and 28%.
 */
const VQ37VHR_FULL_PEDAL = curve([1300, 2075, 2200], (rpm) => ({ 1300: 35, 2075: 28, 2200: 100 })[rpm]);

/** Below this pedal the factory log shows nothing, so the table is left neutral there, %. */
const CAP_FROM_PEDAL_PCT = 30;

/**
 * The pedal request table an engine leaves the factory with. Only the VQ37VHR has a cap that was
 * read from a log; every other engine's is neutral because no figure was found, which is not a
 * claim that its real ECU has none.
 * @param {string|null|undefined} presetId
 * @param {number[]} rpmAxis
 */
export function factoryPedalRequest(presetId, rpmAxis) {
  if (presetId !== 'vq37vhr') return neutralPedalRequest(rpmAxis);
  // The step at 2,200 needs its own columns: between a table's usual ones it would smear up to
  // speeds where the real blade is wide open.
  const rpm = [...new Set([...rpmAxis.filter((r) => r < 1300 || r > 2200), 1300, 2075, 2200])].sort((a, b) => a - b);
  return map2(rpm, PEDAL_AXIS, (r, pedal) => (pedal <= CAP_FROM_PEDAL_PCT ? Math.min(pedal, read1(VQ37VHR_FULL_PEDAL, r))
    : Math.min(pedal, Math.round(read1(VQ37VHR_FULL_PEDAL, r)))));
}

/**
 * The blade opening the ECU targets for a pedal position.
 * @param {any} cal @param {number} rpm @param {number} pedal %
 * @returns {{asked: number, target: number}} what the pedal curve asks, and what the request table allows, %
 */
export function throttleTarget(cal, rpm, pedal) {
  const asked = read1(cal.airflow.pedalMap, pedal);
  const table = cal.torque?.pedalRequest;
  if (!table) return { asked, target: asked };
  const target = clamp(read2(table, rpm, asked), 0, 100);
  return { asked, target: Math.abs(target - asked) < SAME_PCT ? asked : target };
}

/**
 * A dyno pull's load with the pedal tables applied. The pull's throttle setting is the driver's
 * pedal; where the tables pass it straight through, the load comes back exactly as given.
 * @param {any} cal @param {number} rpm
 * @param {number} loadKpa the pull's throttle, as sea-level kPa
 * @returns {{loadKpa: number, pedal: number, asked: number, target: number}}
 */
export function pedalLoad(cal, rpm, loadKpa) {
  const pedal = clamp(loadKpa / BARO_KPA, 0, 1) * 100;
  // A pull "at 100%" is 100 kPa of 101.3: the pedal is on the floor, and reads the top row.
  const at = loadKpa >= 100 ? 100 : pedal;
  const { asked, target } = throttleTarget(cal, rpm, at);
  if (Math.abs(target - at) < SAME_PCT) return { loadKpa, pedal: at, asked, target: at };
  return { loadKpa: (loadKpa * target) / Math.max(at, 1e-6), pedal: at, asked, target };
}

/**
 * The pull log's entry for a request table that holds the throttle shut under the driver's foot.
 * A cap no tighter than the one the engine left the factory with is a note, not a fault.
 * @param {any[]} points @param {any} cal @param {string|null|undefined} factoryId
 * @param {{groupRuns: Function, span: Function, imp: Function, label: Function}} t the log's own helpers
 * @returns {object[]}
 */
export function pedalCapEvents(points, cal, factoryId, { groupRuns, span, imp, label }) {
  const table = cal.torque?.pedalRequest;
  if (!table) return [];
  const factory = factoryPedalRequest(factoryId, table.x);
  return groupRuns(points, (p) => p.pedalAsk != null && p.pedalAsk - p.throttle >= PEDAL_CAP_REPORT_PCT).map((run) => {
    const worst = run.reduce((a, b) => (b.pedalAsk - b.throttle > a.pedalAsk - a.throttle ? b : a));
    const near = (axis, v) => { const hi = axis.findIndex((x) => x >= v); return hi < 0 ? [axis[axis.length - 1]] : hi === 0 || axis[hi] === v ? [axis[hi]] : [axis[hi - 1], axis[hi]]; };
    const rows = near(table.y, worst.pedalAsk);
    const cols = table.x.filter((x, i) => (table.x[i + 1] ?? Infinity) > run[0].rpm && (table.x[i - 1] ?? -Infinity) < run[run.length - 1].rpm
      && rows.some((r) => table.z[table.y.indexOf(r)][i] < r - 0.5));
    const rpmText = cols.length > 1 ? `${cols[0].toLocaleString('en-US')} to ${cols[cols.length - 1].toLocaleString('en-US')} RPM` : `${(cols[0] ?? worst.rpm).toLocaleString('en-US')} RPM`;
    const stock = run.every((p) => p.throttle >= Math.min(p.pedalAsk, read2(factory, p.rpm, p.pedalAsk)) - 1);
    return {
      type: 'pedalcap', severity: stock ? 1 : 2, impact: imp(stock ? 6 : 24, run), ...span(run),
      msg: `The pedal table is closing the throttle: ${Math.round(worst.pedal)}% pedal, ${Math.round(worst.throttle)}% throttle at ${worst.rpm.toLocaleString('en-US')} RPM (${label(run)})`,
      cause: 'On an electronic throttle the pedal is a request. The Pedal request table caps the blade below what the pedal asks for here, so the engine gets less air. Nothing in the fuel, spark or VE tables can give that air back.',
      fix: `If you want the full throttle, open TUNE → TORQUE and raise Pedal request in the ${rows.join('% and ')}% pedal row${rows.length > 1 ? 's' : ''} from ${rpmText} up to the row's own pedal value.${stock ? ' This is the cap the engine left the factory with, there on purpose: it softens the car off the line. Peak power is made above it.' : ''}`,
      ...(stock ? { note: true } : {}),
    };
  });
}
