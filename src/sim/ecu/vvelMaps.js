/**
 * Nissan's own part-load tables for the VQ37VHR's variable valve lift and intake cam phase.
 *
 * Read off the stock-calibration screenshots in EcuTek's 370Z ProECU Tuning Guide ("VVEL Valve
 * Duration Main" and "VTC Advance Main"; ROM 23710-1EM9A / 1EL4B):
 * ecutek.atlassian.net/wiki/spaces/SUPPORT/pages/7143430/370Z+ProECU+Tuning+Guide. Load is
 * Nissan's Engine Load %, from the air meter. Duration is in cam degrees from the valve opening to
 * full lift, a quarter of the event in crank degrees. The full-throttle tables are a separate pair
 * the guide does not print, so full throttle runs these tables' own 100% column. The engine's own
 * breathing, solved from its valves and ports, puts its best filling within a few degrees of it.
 */

import { BARO_KPA } from '../constants.js';
import { map2, read2 } from './ecuTables.js';

const D_LOAD = [10, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82, 88, 94, 100];
const D_ROWS = {
  400: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 41.1, 43.3, 46.2, 49.8, 49.8],
  800: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.8, 38.2, 38.9, 39.0, 42.4, 44.7, 47.3, 50.7, 50.7],
  1200: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.8, 38.2, 40.2, 40.5, 43.7, 46.0, 48.5, 51.5, 51.5],
  1400: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.8, 38.2, 41.6, 42.0, 45.0, 47.4, 49.7, 52.4, 52.4],
  1600: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 38.2, 39.3, 43.0, 43.5, 46.3, 48.8, 50.8, 53.3, 53.3],
  2000: [37.5, 37.5, 37.5, 37.5, 37.5, 37.5, 38.2, 38.9, 40.3, 44.4, 45.1, 47.6, 50.2, 52.0, 54.2, 54.2],
  2400: [37.5, 37.5, 37.5, 37.5, 37.5, 38.5, 39.6, 40.3, 41.8, 46.2, 46.8, 49.0, 51.4, 53.0, 55.0, 55.0],
  2800: [38.9, 38.9, 38.9, 40.3, 40.3, 41.2, 42.2, 42.8, 43.3, 47.9, 48.5, 50.5, 52.6, 54.0, 55.8, 55.8],
  3200: [40.3, 40.3, 40.3, 43.1, 43.1, 43.9, 44.7, 45.2, 47.0, 48.8, 50.4, 52.1, 53.8, 55.0, 56.5, 56.5],
  3600: [43.6, 43.6, 43.6, 45.9, 45.9, 46.5, 47.3, 47.7, 49.3, 50.8, 52.2, 53.5, 55.0, 56.0, 57.4, 57.4],
  4000: [46.9, 46.9, 46.9, 48.7, 48.7, 49.3, 49.8, 50.2, 51.5, 52.7, 53.9, 55.0, 56.2, 57.0, 58.2, 58.2],
  4400: [50.2, 50.2, 50.2, 51.5, 51.5, 52.0, 52.4, 52.6, 53.8, 54.7, 55.5, 56.5, 57.4, 58.0, 59.0, 59.0],
  4800: [53.5, 53.5, 53.5, 54.4, 54.4, 54.6, 54.9, 55.0, 56.0, 56.7, 57.3, 57.9, 58.5, 59.1, 59.8, 59.8],
  5200: [56.7, 56.7, 56.7, 57.2, 57.2, 57.3, 57.5, 57.5, 57.5, 58.6, 58.8, 59.3, 59.8, 60.1, 60.5, 60.5],
  6400: [60.0, 60.0, 60.0, 60.0, 60.0, 60.0, 60.0, 60.0, 60.0, 60.4, 60.5, 60.7, 61.0, 61.2, 61.4, 61.4],
  7200: [62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2, 62.2],
};
const P_LOAD = [12.5, 18.8, 22, 25, 31.3, 37.5, 43.8, 50, 56.3, 62.5, 68.8, 75, 81.3, 87.5, 93.8, 100];
const rest = (a, v) => [...a, ...Array.from({ length: 16 - a.length }, () => v)];
const P_ROWS = {
  800: [35, 35, 35, 35, 38, 40, 40, 35, 30, 20, 15, 10, 5, 0, 0, 0],
  1000: [35, 35, 40, 44, 48, 51, 55, 51, 45, 36, 32, 26, 21, 14, 10, 10],
  1200: [35, 35, 45, 53, 61, 61, 60, 55, 50, 43, 35, 29, 24, 16, 10, 10],
  1600: [35, 40, 50, 57, 65, 65, 63, 61, 56, 52, 46, 38, 30, 20, 10, 10],
  2000: [35, 45, 55, 60, 65, 65, 64, 62, 58, 53, 49, 43, 37, 27, 15, 15],
  2400: [35, 45, 55, 59, 64, 65, 63, 60, 58, 53, 51, 45, 39, 34, 25, 25],
  2800: [31, 43, 50, 55, 62, 62, 60, 57, 54, 51, 48, 43, 39, 35, 34, 34],
  3200: [25, 37, 49, 52, 57, 57, 57, 54, 52, 51, 47, 42, 38, 36, 34, 34],
  3600: [15, 30, 48, 49, 49, 48, 46, 45, 44, 43, 41, 38, 34, 31, 30, 30],
  4000: [9, 20, 38, 38, 37, 36, 36, 34, 33, 32, 32, 32, 32, 30, 30, 30],
  4400: [0, 19, 27, 27, 26, 26, 26, 26, 25, 25, 25, 25, 25, 25, 25, 25],
  4800: rest([0, 19], 20),
  5600: rest([0, 5], 10),
  6000: rest([0, 3], 5),
  6800: rest([0], 2),
};
/** Rows by speed into a table with load up its other axis, on the app's load axis (100% = BARO_KPA). */
const toMap = (load, rows) => {
  const x = Object.keys(rows).map(Number).sort((a, b) => a - b);
  return { x, y: load.map((p) => (p / 100) * BARO_KPA), z: load.map((_, i) => x.map((r) => rows[r][i])) };
};
const DURATION = toMap(D_LOAD, D_ROWS);
const PHASE = toMap(P_LOAD, P_ROWS);

/**
 * The two target tables on an ECU's breakpoints.
 * @param {number[]} rpmAx @param {number[]} loadAx ascending
 */
export function vvelFactoryMaps(rpmAx, loadAx) {
  const at = (table) => map2(rpmAx, loadAx, (rpm, load) => Number(read2(table, rpm, load).toFixed(1)));
  return { target: at(DURATION), intakeTarget: at(PHASE) };
}
