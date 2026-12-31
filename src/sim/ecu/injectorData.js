/**
 * What an injector does between the driver switching on and fuel leaving it, by injector:
 * the data sheet a tuner gets with a set and types into the ECU.
 *
 * Two numbers describe a pulse long enough to be simple. The flow rating is the slope, and the
 * DEAD TIME is where that straight line meets zero fuel: pulse = fuel / flow + dead time. Dead
 * time belongs to the injector, its supply voltage and the pressure across it.
 *
 * Short pulses leave the straight line. The needle spends a real share of them opening and
 * closing, so the fuel delivered is not flow × (pulse − dead time). A data sheet gives the
 * difference as a SHORT PULSE ADDER: milliseconds to add at each effective opening, zero once
 * the pulse is long enough. It is positive where the injector under-delivers and negative where
 * it over-delivers; both kinds are sold. Ford writes the same thing as two slopes and a
 * breakpoint.
 *
 * These are physical parts. The ECU's copies are `injector.deadTime` and `injector.shortPulse`
 * in the calibration, and they are only right for the injector they were written for.
 *
 * SOURCES. The app's sizes are generic, so each borrows the published characterisation of a
 * real port injector of about the same flow at 3 bar:
 *   Ford Performance calibration summaries, performanceparts.ford.com/parts/ics/m-9593-*.pdf:
 *   440 cc from M39 (about 443 cc/min), 550 from LU47 (518), 650 from MU52 (632), 850 from LU80
 *   (832). Their low and high slope, breakpoint, offset by voltage and pressure multiplier were
 *   turned into a linear dead time and an adder: adder at zero = breakpoint × (1/high − 1/low),
 *   falling to nothing at breakpoint / high slope; linear dead time = Ford's offset − that adder.
 *   The flow conversion takes the test fluid at 0.72 g/cc.
 *   1300 cc: Injector Dynamics' ID1300-XDS sheet for Link ECUs, at 300 kPa.
 *   1050 cc: Injector Dynamics' ID1050x flow data (offset by voltage and pressure).
 * ESTIMATES, because no published figure was found:
 *   315 cc dead time. Nissan does not publish the VQ35DE's. It keeps this model's long-standing
 *   1.0 ms at 13.5 V; its adder is Ford's MU32 (373 cc/min), the nearest size with one.
 *   1050 cc adder and minimum. Tuners report ID1050x adders are negative throughout; the values
 *   here are the ID1300-XDS's.
 *   16 V on the Ford parts, whose tables stop at 15 V, continued along their own curve.
 */

import { interp1 } from '../math.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { curve, map2, read1, read2 } from './ecuTables.js';

/** Pressure a sheet's dead times are stated at here, kPa across the injector (3 bar). */
export const SHEET_DP_KPA = 300;

/** Battery voltage breakpoints of the ECU's dead time table. */
export const DEADTIME_VOLT_AXIS = [8, 9, 10, 11, 12, 13, 13.5, 14, 15, 16];
/** Pressure across the injector, kPa: the dead time table's other axis. */
export const DEADTIME_DP_AXIS = [100, 200, 300, 400, 500, 600];
/** Effective opening (pulse less dead time), ms: the short pulse adder's axis. */
export const SHORT_PULSE_AXIS = [0, 0.25, 0.375, 0.5, 0.625, 0.75, 1, 1.25, 1.5, 2];

/**
 * @typedef {object} InjectorSheet
 * @property {number} cc the size it describes, cc/min at 300 kPa
 * @property {number[]|null} dead linear dead time at 300 kPa on `SHEET_VOLTS`, ms; null for the
 *   reference injector, which follows `DEADTIME_VOLT_EXP`
 * @property {number} perKpa growth of the needle's opening delay per kPa above 300
 * @property {number[]} adder short pulse adder on `SHORT_PULSE_AXIS`, ms
 * @property {number} minRepeatMs shortest effective opening it repeats from shot to shot, ms
 * @property {number|null} ballisticMs effective opening below which even the adder no longer
 *   describes it, ms, where its maker gives one; null takes `BALLISTIC_OPEN_MS`' rule
 */

/** Voltages the dead times below are listed at. */
const SHEET_VOLTS = [8, 10, 12, 13, 14, 15, 16];

/** Ford's two slopes as an adder: `a0` ms at no opening, gone at `knee` ms. */
const twoSlope = (/** @type {number} */ a0, /** @type {number} */ knee) => SHORT_PULSE_AXIS.map((t) => Math.round(Math.max(0, a0 * (1 - t / knee)) * 1000) / 1000);

/** Injector Dynamics' ID1300-XDS at 300 kPa, on SHORT_PULSE_AXIS. */
const ID1300_ADDER = [0, -0.03, -0.045, -0.084, -0.113, -0.09, -0.047, -0.032, -0.025, 0];

/** @type {InjectorSheet[]} */
export const INJECTOR_SHEETS = [
  { cc: 315, dead: null, perKpa: E.DEADTIME_PER_KPA, adder: twoSlope(0.142, 1.016), minRepeatMs: 0.631, ballisticMs: null },
  { cc: 440, dead: [2.127, 1.381, 0.968, 0.824, 0.687, 0.601, 0.53], perKpa: 0.00098, adder: twoSlope(0.244, 1.371), minRepeatMs: 0.696, ballisticMs: null },
  { cc: 550, dead: [2.272, 1.449, 1.025, 0.879, 0.752, 0.655, 0.58], perKpa: 0.00133, adder: twoSlope(0.093, 1.005), minRepeatMs: 0.687, ballisticMs: null },
  { cc: 650, dead: [3.118, 1.787, 1.233, 1.052, 0.907, 0.787, 0.69], perKpa: 0.00153, adder: twoSlope(0.108, 1.026), minRepeatMs: 0.73, ballisticMs: null },
  { cc: 850, dead: [1.574, 1.058, 0.772, 0.652, 0.544, 0.46, 0.39], perKpa: 0.00184, adder: twoSlope(0.301, 1.16), minRepeatMs: 0.599, ballisticMs: null },
  { cc: 1050, dead: [1.955, 1.425, 1.125, 1.025, 0.925, 0.86, 0.795], perKpa: 0.00042, adder: ID1300_ADDER, minRepeatMs: 0.32, ballisticMs: 0.32 },
  { cc: 1300, dead: [2.21, 1.557, 1.203, 1.074, 0.97, 0.882, 0.813], perKpa: 0.0006, adder: ID1300_ADDER, minRepeatMs: 0.32, ballisticMs: 0.32 },
];

/**
 * The data sheet of an injector by its flow rating: its own, or the nearest size's.
 * @param {number} [cc] cc/min; the reference size when absent
 * @returns {InjectorSheet}
 */
export function injectorSheet(cc = E.BALLISTIC_REF_CC) {
  return INJECTOR_SHEETS.reduce((a, b) => (Math.abs(b.cc - cc) < Math.abs(a.cc - cc) ? b : a));
}

/**
 * Injector dead time: the delay between the driver switching on and fuel flowing at its rate,
 * while the coil's current builds enough force to lift the needle against the fuel pressure
 * behind it. Lower voltage builds current slower; more pressure takes more force.
 *
 * @param {number} volts battery voltage at the injector
 * @param {number} [dpKpa] pressure across the injector
 * @param {number} [cc] which injector, by its flow rating; the 315 cc reference when absent
 * @returns {number} dead time, ms
 */
export function injectorDeadTimeMs(volts, dpKpa = SHEET_DP_KPA, cc = E.BALLISTIC_REF_CC) {
  const v = Math.max(E.INJECTOR_MIN_V, volts);
  const s = injectorSheet(cc);
  const over = s.perKpa * (dpKpa - SHEET_DP_KPA);
  if (!s.dead) return Math.pow(13.5 / v, E.DEADTIME_VOLT_EXP) * (1 + over);
  // Below the sheet's lowest voltage the coil's current is what limits it, as above.
  const at300 = v < SHEET_VOLTS[0] ? s.dead[0] * Math.pow(SHEET_VOLTS[0] / v, E.DEADTIME_VOLT_EXP) : interp1(SHEET_VOLTS, s.dead, v);
  // Pressure acts on the delay before any fuel at all, which is the dead time plus the adder
  // at no opening.
  return at300 + (at300 + s.adder[0]) * over;
}

/** @type {Map<number, import('./ecuTables.js').Curve>} */
const adders = new Map(INJECTOR_SHEETS.map((s) => [s.cc, { x: SHORT_PULSE_AXIS, z: s.adder }]));

/**
 * An injector's own short pulse adder.
 * @param {number} [cc]
 * @returns {import('./ecuTables.js').Curve}
 */
export const injectorShortPulse = (cc) => /** @type {any} */ (adders.get(injectorSheet(cc).cc));

/**
 * What an ECU told everything about this injector holds: the two tables its data sheet fills.
 * @param {number} [cc]
 * @returns {{deadTime: import('./ecuTables.js').Map2D, shortPulse: import('./ecuTables.js').Curve}}
 */
export function injectorDataFor(cc) {
  return {
    deadTime: map2(DEADTIME_VOLT_AXIS, DEADTIME_DP_AXIS, (v, dp) => injectorDeadTimeMs(v, dp, cc)),
    shortPulse: curve(SHORT_PULSE_AXIS, (t) => read1(injectorShortPulse(cc), t)),
  };
}

/**
 * A calibration with this injector's data sheet typed in. The flow rating is the build's
 * (`ecuInjectorCc`), so the caller sets that beside it.
 * @template {{injector: object}} C
 * @param {C} cal
 * @param {number} cc
 * @returns {C}
 */
export const tellInjector = (cal, cc) => ({ ...cal, injector: { ...cal.injector, ...injectorDataFor(cc) } });

/**
 * The dead time the ECU's table gives. A calibration from before the table had a pressure axis
 * holds a curve by voltage alone, and means the same at every pressure.
 * @param {any} t `cal.injector.deadTime`
 * @param {number} volts @param {number} dpKpa
 * @returns {number} ms
 */
export const deadTimeOf = (t, volts, dpKpa) => (t.y ? read2(t, volts, dpKpa) : read1(t, volts));

/**
 * The adder a table gives at an effective opening; nothing where there is no table.
 * @param {import('./ecuTables.js').Curve|null|undefined} t
 * @param {number} openMs
 * @returns {number} ms
 */
export const adderAt = (t, openMs) => (t ? read1(t, Math.max(0, openMs)) : 0);

/**
 * The effective opening a pulse makes, once the dead time is off it: the opening `t` whose own
 * adder uses up the rest, t + adder(t) = `leftMs`. The inverse of what the ECU does when it
 * works a pulse out, so with the injector's own table on both sides fuel in is fuel out.
 *
 * @param {import('./ecuTables.js').Curve|null|undefined} table
 * @param {number} leftMs the pulse less the dead time, ms
 * @returns {number} equivalent opening at full flow, ms; 0 or less where no fuel gets out
 */
export function openingOf(table, leftMs) {
  if (!table) return leftMs;
  const { x, z } = table;
  const n = x.length - 1;
  if (leftMs >= x[n] + z[n]) return leftMs - z[n];
  if (leftMs <= x[0] + z[0]) return Math.min(0, leftMs - z[0]);
  for (let i = 0; i < n; i += 1) {
    const from = x[i] + z[i]; const to = x[i + 1] + z[i + 1];
    if (leftMs <= to && to > from) return x[i] + ((x[i + 1] - x[i]) * (leftMs - from)) / (to - from);
  }
  return leftMs - z[n];
}

/**
 * How much an injector's fuel varies from one shot to the next, as a standard deviation (share
 * of the shot): nothing while the pulse is one it repeats, and more the further below that it
 * is opened for. It has no mean, so a settled dyno point does not see it.
 * @param {number} openMs effective opening, ms
 * @param {number} [cc]
 * @returns {number}
 */
export function shotScatter(openMs, cc) {
  if (!(openMs > 0)) return 0;
  const { minRepeatMs } = injectorSheet(cc);
  return Math.min(E.SHOT_SCATTER_MAX, Math.max(0, 1 - openMs / minRepeatMs) * E.SHOT_SCATTER_GAIN);
}

/**
 * What the ECU's injector data gets wrong at one opening, against the injector fitted: each
 * table's error in milliseconds, and what it does to the fuel in percent. The pull log, TUNE
 * and LIVE all read it here.
 *
 * @param {object} a
 * @param {{deadTime: any, shortPulse?: any}} a.injector the calibration's injector section
 * @param {number|undefined} a.cc the injector fitted
 * @param {number} a.volts
 * @param {number} a.dpKpa the true pressure across it: an ECU that assumes the wrong pressure
 *   has a pressure mistake, not a dead time one
 * @param {number} a.openMs the effective opening the ECU wanted
 * @returns {{dead: {set: number, right: number, pct: number}, short: {set: number, right: number, pct: number}, pct: number}}
 */
export function injectorDataError({ injector, cc, volts, dpKpa, openMs }) {
  const own = injectorShortPulse(cc);
  const w = Math.max(1e-3, openMs);
  const dead = { set: deadTimeOf(injector.deadTime, volts, dpKpa), right: injectorDeadTimeMs(volts, dpKpa, cc) };
  const short = { set: adderAt(injector.shortPulse, w), right: adderAt(own, w) };
  const pctOf = (/** @type {number} */ extraMs) => (Math.max(0, openingOf(own, w + short.right + extraMs)) / w - 1) * 100;
  const deadMs = dead.set - dead.right; const shortMs = short.set - short.right;
  return {
    dead: { ...dead, pct: pctOf(deadMs) }, short: { ...short, pct: pctOf(shortMs) }, pct: pctOf(deadMs + shortMs),
  };
}

/**
 * Whether the ECU's two tables are this injector's: within its data's own precision over the
 * voltages an engine runs at.
 * @param {{deadTime: any, shortPulse?: any}} injector
 * @param {number|undefined} cc
 * @param {number} [dpKpa]
 * @returns {{dead: boolean, short: boolean}}
 */
export function injectorDataMatches(injector, cc, dpKpa = SHEET_DP_KPA) {
  const own = injectorShortPulse(cc);
  return {
    dead: [11, 12, 13, 14, 15].every((v) => Math.abs(deadTimeOf(injector.deadTime, v, dpKpa) - injectorDeadTimeMs(v, dpKpa, cc)) <= E.DEADTIME_TOLERANCE_MS),
    short: SHORT_PULSE_AXIS.slice(1).every((t) => Math.abs(adderAt(injector.shortPulse, t) - adderAt(own, t)) <= E.SHORT_PULSE_TOLERANCE_MS),
  };
}

/**
 * What the ECU's injector data is doing to the fuel right now, in words, with the numbers to
 * set; null where it is this injector's, or the pulse is long enough not to show it.
 * @param {any} row a row of the live ECU's log
 * @param {number|undefined} cc the injectors fitted @param {any} cal the calibration running
 * @returns {string|null}
 */
export function injectorDataNote(row, cc, cal) {
  if (!cc || !cal || !(row?.injOpenCmd > 0) || !(row.railDp > 0)) return null;
  const open = row.injOpenCmd;
  const d = injectorDataError({ injector: cal.injector, cc, volts: row.volts, dpKpa: row.railDp, openMs: open });
  if (Math.abs(d.pct) < E.INJECTOR_DATA_NOTE_PCT) return null;
  const at = [];
  if (Math.abs(d.dead.pct) >= 2) at.push(`Dead time at ${row.volts.toFixed(1)} V and ${Math.round(row.railDp)} kPa from ${d.dead.set.toFixed(2)} to ${d.dead.right.toFixed(2)} ms`);
  if (Math.abs(d.short.pct) >= 2) at.push(`Short pulse adder at ${open.toFixed(2)} ms open from ${d.short.set.toFixed(3)} to ${d.short.right.toFixed(3)} ms`);
  return `The ECU's injector data is not that of the ${cc} cc injectors fitted: at this ${open.toFixed(2)} ms opening it gives ${Math.abs(Math.round(d.pct))}% too ${d.pct > 0 ? 'much' : 'little'} fuel, and the trims have to ${d.pct > 0 ? 'take it out' : 'make it up'}. On TUNE → INJECTORS, move ${at.join(', and ')}, or enter the whole data sheet there. It is worst on short pulses like this one and nearly gone at full load.`;
}
