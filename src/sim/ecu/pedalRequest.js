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
 * @param {number} loadKpa the pull's throttle setting (the app's % throttle, held as sea-level kPa)
 * @returns {{loadKpa: number, pedal: number, asked: number, target: number}}
 */
export function pedalLoad(cal, rpm, loadKpa) {
  // The app's throttle setting is the pedal in percent: "100%" is 100 kPa, the pedal on the floor.
  const at = clamp(loadKpa, 0, 100);
  const { asked, target } = throttleTarget(cal, rpm, at);
  if (Math.abs(target - at) < SAME_PCT) return { loadKpa, pedal: at, asked, target: at };
  return { loadKpa: (loadKpa * target) / Math.max(at, 1e-6), pedal: at, asked, target };
}

/** Cells of `axis` either side of a value, or the one it sits on. */
const around = (/** @type {number[]} */ axis, /** @type {number} */ v) => {
  const hi = axis.findIndex((x) => x >= v - 1e-6);
  if (hi < 0) return [axis.length - 1];
  return hi === 0 || Math.abs(axis[hi] - v) < 1e-6 ? [hi] : [hi - 1, hi];
};

const rpmText = (/** @type {number} */ v) => Math.round(v).toLocaleString('en-US');

/**
 * The pull log's entries for a pedal table that holds the throttle shut under the driver's foot:
 * the pedal request table (by engine speed), and a pedal curve that never reaches full throttle.
 * A cap no tighter than the one the engine left the factory with is a note, not a fault. Limp mode
 * holds the blade itself and has its own entry, so its points are not counted here.
 * @param {any[]} points @param {any} cal @param {string|null|undefined} factoryId
 * @param {{groupRuns: Function, span: Function, imp: Function, label: Function}} t the log's own helpers
 * @returns {object[]}
 */
export function pedalCapEvents(points, cal, factoryId, { groupRuns, span, imp, label }) {
  const events = [];
  const driven = points.filter((p) => p.pedal != null && !(p.protect ?? []).includes('limp'));
  const cause = 'On an electronic throttle the pedal is a request, and the ECU decides how far the blade goes.';

  const curveY = read1(cal.airflow.pedalMap, 100);
  const floored = driven.filter((p) => p.pedal >= 99.5);
  if (floored.length && 100 - curveY >= PEDAL_CAP_REPORT_PCT) {
    events.push({
      type: 'pedalcap', severity: 2, impact: imp(24, floored), ...span(floored),
      msg: `The pedal table is closing the throttle: 100% pedal asks for ${Math.round(curveY)}% throttle across ${label(floored)}`,
      cause: `${cause} The Pedal to throttle curve ends at ${Math.round(curveY)}%, so the engine never gets full throttle. Nothing in the fuel, spark or VE tables can give that air back.`,
      fix: 'On TUNE → AIRFLOW, set Pedal to throttle to 100% in the 100% pedal cell.',
    });
  }

  const table = cal.torque?.pedalRequest;
  if (!table) return events;
  const factory = factoryPedalRequest(factoryId, table.x);
  const gapAt = (p) => p.pedalAsk - throttleTarget(cal, p.rpm, p.pedal).target;
  groupRuns(driven, (p) => gapAt(p) >= PEDAL_CAP_REPORT_PCT).forEach((run) => {
    const worst = run.reduce((a, b) => (gapAt(b) > gapAt(a) ? b : a));
    const held = throttleTarget(cal, worst.rpm, worst.pedal).target;
    const rows = around(table.y, worst.pedalAsk);
    // Every column the held part of the pull read, in the rows it read, where the cell is under its row.
    const cols = [...new Set(run.flatMap((p) => around(table.x, clamp(p.rpm, table.x[0], table.x[table.x.length - 1]))))]
      .filter((ci) => rows.some((ri) => table.z[ri][ci] < table.y[ri] - 0.5)).sort((a, b) => a - b).map((ci) => table.x[ci]);
    const where = cols.length > 1 ? `from ${rpmText(cols[0])} to ${rpmText(cols[cols.length - 1])} RPM` : `at ${rpmText(cols[0] ?? worst.rpm)} RPM`;
    const rowText = rows.map((ri) => `${table.y[ri]}%`).join(' and ');
    const stock = run.every((p) => throttleTarget(cal, p.rpm, p.pedal).target >= Math.min(p.pedalAsk, read2(factory, p.rpm, p.pedalAsk)) - 1);
    events.push({
      type: 'pedalcap', severity: stock ? 1 : 2, impact: imp(stock ? 6 : 24, run), ...span(run),
      msg: `The pedal table is closing the throttle: ${Math.round(worst.pedal)}% pedal, ${Math.round(held)}% throttle at ${rpmText(worst.rpm)} RPM (${label(run)})`,
      cause: `${cause} The Pedal request table holds it below what the pedal asks for here, so the engine gets less air. Nothing in the fuel, spark or VE tables can give that air back.`,
      fix: `${stock ? 'This is the cap the engine left the factory with, there on purpose to soften the car at low speed, and peak power is made above it. For full throttle there' : 'For full throttle'}, open TUNE → TORQUE and raise Pedal request in the ${rowText} pedal row${rows.length > 1 ? 's' : ''} ${where} to ${rows.length > 1 ? 'each row\'s own number' : `${table.y[rows[0]]}`}.`,
      ...(stock ? { note: true } : {}),
    });
  });
  return events;
}
