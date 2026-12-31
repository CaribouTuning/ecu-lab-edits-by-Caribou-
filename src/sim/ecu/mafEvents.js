/**
 * What the pull log says about the air meter itself (mafSensor.js): it has run out of range, the
 * ECU reads it with the wrong curve, or it counts air twice. A reading that is off by one share
 * everywhere is the scalar's, and keeps the entry sweep.js has always had.
 */

import { MIXTURE_TOLERANCE_PCT } from '../constants.js';
import { groupRuns } from '../math.js';
import { ecuMeterCurve, sameCurve, signalText } from './mafSensor.js';

/**
 * Which air-meter mistake a point's reading error is, or null where the reading is close enough.
 * @param {{trimPct?: number, mafSat?: boolean, mafDirty?: boolean, mafCurvePct?: number, mafRevPct?: number}} p
 * @returns {'mafdirty'|'maf'|'mafsat'|'mafcurve'|'mafrev'|null}
 */
export function mafCauseOf(p) {
  const err = p.trimPct ?? 0;
  if (Math.abs(err) <= MIXTURE_TOLERANCE_PCT) return null;
  if (p.mafSat && err < 0) return 'mafsat';
  if (p.mafDirty && err < 0) return 'mafdirty';
  const share = (/** @type {number|undefined} */ x) => Math.sign(x ?? 0) === Math.sign(err) && Math.abs(x ?? 0) >= Math.abs(err) / 2;
  if (share(p.mafCurvePct)) return 'mafcurve';
  if (share(p.mafRevPct)) return 'mafrev';
  return 'maf';
}

/**
 * The known meter whose curve the ECU holds when it is not the fitted one's, or null: a curve the
 * player has shaped is theirs, and belongs to no meter.
 * @param {any} cal @param {any} maf
 */
export function foreignCurve(cal, maf) {
  const curve = ecuMeterCurve(cal, maf);
  if (sameCurve(curve, maf.fitted.table)) return null;
  return maf.known.find((/** @type {any} */ m) => sameCurve(curve, m.table)) ?? null;
}

const spanOf = (/** @type {any[]} */ run) => (run.length > 1 ? `${run[0].rpm}–${run[run.length - 1].rpm} RPM` : `${run[0].rpm} RPM`);
const lower = (/** @type {string} */ s) => s.replace(/^Factory/, 'factory').replace(/^The /, 'the ');

/**
 * @param {any[]} points
 * @param {{cal: any, hw: any}} ctx
 * @returns {object[]}
 */
export function mafEvents(points, { cal, hw }) {
  const maf = hw.airMeter;
  if (!maf) return [];
  const events = [];
  const { fitted } = maf;
  const unit = fitted.unit;
  const at = (/** @type {number} */ s) => signalText(s, unit);
  const runsOf = (/** @type {string} */ id) => groupRuns(points, (p) => mafCauseOf(p) === id);

  // At its ceiling on the logged point, or before a protection took the boost out from under it.
  const all = points.filter((p) => mafCauseOf(p) === 'mafsat' || (p.mafTrip && p.mafTrip.pct < -MIXTURE_TOLERANCE_PCT));
  if (all.length) {
    const drew = Math.max(...all.map((p) => p.mafTrip?.gps ?? p.maf));
    const bigger = maf.known.find((/** @type {any} */ m) => m.full > drew * 1.1 && m.full > fitted.full);
    const low = Math.round(Math.max(...all.map((p) => -(p.mafTrip?.pct ?? p.trimPct))));
    events.push({
      type: 'mafsat', severity: 3, impact: Math.min(34, 12 + low),
      rpmStart: all[0].rpm, rpmEnd: all[all.length - 1].rpm,
      msg: `The air meter is out of range from ${all[0].rpm} RPM: it sits at ${at(fitted.table.x[fitted.table.x.length - 1])}, its ceiling, while the engine draws up to ${Math.round(drew)} g/s, and the ECU fuels for up to ${low}% less`,
      cause: `This meter can report about ${Math.round(fitted.full)} g/s and no more. Past that its signal stays flat however much air goes by, so the ECU sees the same airflow at every speed and the mixture goes leaner the harder the engine breathes.${all.some((p) => p.mafTrip) ? ' Here a protection then took the boost out, so part of this log was made with less air than the engine was asked for.' : ''}`,
      fix: `Rescaling cannot fix this: every airflow past the ceiling gives the same signal, so no number in the curve is right for more than one of them. ${bigger
        ? `On BUILD → INDUCTION, fit a bigger air meter (${lower(bigger.label)} reads to about ${Math.round(bigger.full)} g/s), then load its curve on TUNE → SENSORS.`
        : 'No meter for this computer reads that much air.'} ${bigger ? 'Or' : 'So'} set Air-mass strategy to Speed-density on TUNE → AIRFLOW, which works from manifold pressure and the VE table and does not use the meter.`,
    });
  }

  const foreign = foreignCurve(cal, maf);
  const off = runsOf('mafcurve');
  if (off.length && foreign) {
    const wrong = off.flat();
    const worst = wrong.reduce((a, b) => (Math.abs(b.trimPct) > Math.abs(a.trimPct) ? b : a));
    events.push({
      type: 'mafcurve', severity: 3, impact: Math.min(34, Math.round(12 + Math.abs(worst.trimPct))),
      rpmStart: wrong[0].rpm, rpmEnd: wrong[wrong.length - 1].rpm,
      msg: `The ECU reads the ${lower(fitted.label)} with another meter's curve: airflow comes out ${Math.abs(worst.trimPct).toFixed(0)}% ${worst.trimPct < 0 ? 'low' : 'high'} at ${worst.rpm} RPM`,
      cause: `A meter's signal only means something with its own curve. At ${at(worst.mafSig)} this meter is passing ${Math.round(worst.maf)} g/s, and the curve of the ${lower(foreign.label)}, which the ECU still holds, says about ${Math.round(worst.mafRead)}.`,
      fix: `On TUNE → SENSORS, press Load this meter's curve. If the MAF scalar was set for the old meter's pipework, set it back to 1.00. Then pull again before touching the VE table.`,
    });
  } else {
    for (const run of off) {
      const sigs = run.map((p) => p.mafSig);
      const avg = run.reduce((s, p) => s + p.trimPct, 0) / run.length;
      const by = Math.round(Math.abs(100 / (1 + avg / 100) - 100));
      events.push({
        type: 'mafcurve', severity: 2, impact: Math.min(28, Math.round(8 + Math.abs(avg))),
        rpmStart: run[0].rpm, rpmEnd: run[run.length - 1].rpm,
        msg: `The air meter's curve is off from ${at(Math.min(...sigs))} to ${at(Math.max(...sigs))}: airflow reads about ${Math.abs(avg).toFixed(0)}% ${avg < 0 ? 'low' : 'high'} across ${spanOf(run)}`,
        cause: `The ECU turns the meter's signal into airflow with the curve on TUNE → SENSORS, and between those two signals it holds ${avg < 0 ? 'less' : 'more'} air than this meter really passes there. An error that sits in one part of the signal range is the curve's; one that is the same everywhere is the scalar's.`,
        fix: `On TUNE → SENSORS, ${avg < 0 ? 'raise' : 'lower'} the MAF curve from ${at(Math.min(...sigs))} to ${at(Math.max(...sigs))} by about ${by}%, or press Correct the curve from logs, which works each point out from the last pull. Leave the MAF scalar alone: it would move the parts that are right.`,
      });
    }
  }

  const dirty = runsOf('mafdirty').flat();
  if (dirty.length) {
    const worst = dirty.reduce((a, b) => (b.trimPct < a.trimPct ? b : a));
    events.push({
      type: 'mafdirty', severity: 2, impact: Math.round(10 - worst.trimPct),
      rpmStart: dirty[0].rpm, rpmEnd: dirty[dirty.length - 1].rpm,
      msg: `The air meter's wire is dirty: it reads up to ${Math.abs(worst.trimPct).toFixed(0)}% low at ${worst.rpm} RPM`,
      cause: 'Dust and filter oil bake onto the hot wire and insulate it, so the same air cools it less and it reports less air than goes by. The more air, the more it misses. It sets no code of its own: the signal is wrong but believable.',
      fix: 'Clean the wire, do not tune around it: on the ECU page of the engine stand, set MAF back to Healthy under Conditions & fault injection. Move the MAF scalar or curve to suit a dirty wire and the engine runs rich the day it is cleaned.',
    });
  }

  for (const run of runsOf('mafrev')) {
    const worst = run.reduce((a, b) => (b.mafRevPct > a.mafRevPct ? b : a));
    events.push({
      type: 'mafrev', severity: 2, impact: Math.min(22, Math.round(8 + worst.mafRevPct)),
      rpmStart: run[0].rpm, rpmEnd: run[run.length - 1].rpm,
      msg: `Air passes the meter twice across ${spanOf(run)}: it reads up to ${worst.mafRevPct.toFixed(0)}% high at ${worst.rpm} RPM`,
      cause: 'This cam holds the intake valve open late, and at low speed on an open throttle some of the charge is pushed back up the intake. The hot wire feels air going out just as it feels air coming in, so it counts that charge on the way out and again on the way back.',
      fix: 'The same signal at higher speed is read right, so the MAF curve cannot fix this without spoiling it there. On TUNE → AIRFLOW, set Air-mass strategy to Speed-density, which does not use the meter, then use Correct VE from logs. A milder cam on BUILD → HEADS AND CAM takes the cause away.',
    });
  }
  return events;
}
