/**
 * What the ECU has been TOLD that is not so, and what each mistake does to the fuel.
 *
 * A mixture that misses its target has two kinds of cause. Either the air estimate is wrong
 * (the VE table), which a log corrects cell by cell, or a constant in the calibration does not
 * describe the part fitted: the MAF's scaling, the dead time, the fuel pressure, the fuel, a
 * sensor's curve. The second kind has to be fixed first. Bend the VE table around a wrong dead
 * time and it is right at the one pulse width it was logged at and wrong at every other: that is
 * the most common way a first tune goes bad.
 *
 * `fuelErrorsAt` works out each constant's share of the fuelling error at one point from the
 * same numbers the ECU and the injectors ran on, so the pull log, TUNE's advisor and the cause
 * they name can never disagree with the physics. `setupCause` picks the one to fix first.
 */

import { ECU_COEFF as E } from './ecuCoefficients.js';
import { injectorFlowScale } from './ecuHardware.js';
import { SHORT_PULSE_AXIS, injectorDataError, injectorDeadTimeMs, injectorShortPulse, adderAt } from './injectorData.js';
import { read1 } from './ecuTables.js';
import { mafCauseOf } from './mafEvents.js';

/**
 * Each setup mistake: the pull log entry that names it, the page that fixes it, and how the
 * other entries refer to it.
 * @type {Record<string, {type: string, page: string, name: string}>}
 */
export const SETUP_CAUSES = {
  maf: { type: 'maf', page: 'TUNE → SENSORS', name: 'the MAF scalar' },
  mafsat: { type: 'mafsat', page: 'BUILD → INDUCTION', name: 'the air meter' },
  mafcurve: { type: 'mafcurve', page: 'TUNE → SENSORS', name: 'the MAF curve' },
  mafdirty: { type: 'mafdirty', page: 'the engine stand', name: 'the air meter' },
  mafrev: { type: 'mafrev', page: 'TUNE → AIRFLOW', name: 'the air meter\'s reading' },
  map: { type: 'mapsensor', page: 'TUNE → SENSORS', name: 'the MAP sensor scaling' },
  iat: { type: 'tempsensor', page: 'TUNE → SENSORS', name: 'the intake air sensor curve' },
  ect: { type: 'tempsensor', page: 'TUNE → SENSORS', name: 'the coolant sensor curve' },
  stoich: { type: 'fueltype', page: 'TUNE → FUEL', name: 'the fuel the ECU assumes' },
  portscale: { type: 'portscale', page: 'TUNE → INJECTORS', name: 'the port kit\'s injector scaling' },
  press: { type: 'fuelpress', page: 'TUNE → INJECTORS', name: 'the fuel pressure the ECU assumes' },
  dead: { type: 'deadtime', page: 'TUNE → INJECTORS', name: 'the injector dead time' },
  short: { type: 'shortpulse', page: 'TUNE → INJECTORS', name: 'the injector short pulse adder' },
};

/**
 * The fuelling error each setup mistake makes at one operating point, percent: positive is more
 * fuel than the ECU meant to give. Only the ones big enough to matter are listed.
 *
 * @param {object} a
 * @param {object} a.cal
 * @param {object} a.hw the ECU's hardware (`EcuHardware`)
 * @param {object} a.pt the solved point (`evaluatePoint`)
 * @param {object} a.input what it was solved from (`resolveEcuPoint().input`)
 * @param {number} [a.volts] battery voltage at the injectors
 * @param {number} a.ectC the true coolant temperature
 * @param {number} a.sEctC the ECU's reading of it
 * @param {number} a.chargeK the true charge temperature
 * @param {boolean} [a.starved] the pump cannot hold the rail up
 * @returns {Record<string, number>|null}
 */
export function fuelErrorsAt({ cal, hw, pt, volts = 13.5, input, ectC, sEctC, chargeK, starved = false }) {
  const e = input.ecu;
  /** @type {Record<string, number>} */
  const out = {};
  const put = (id, factor) => {
    const pct = (factor - 1) * 100;
    if (Number.isFinite(pct) && Math.abs(pct) >= E.SETUP_ERROR_MIN_PCT) out[id] = Number(pct.toFixed(1));
  };
  put(mafCauseOf(pt) ?? 'maf', 1 + (pt.trimPct ?? 0) / 100);
  // Speed-density works its air out from pressure and temperature; the MAF from neither, and
  // alpha-N takes its load from the throttle.
  if (e.airModel !== 'maf') {
    if (e.airSumKpa == null) put('map', e.sensedMapKpa / input.mapKpa);
    put('iat', chargeK / e.sensedIatK);
  }
  put('ect', (1 + read1(cal.fuel.warmup, sEctC) / 100) / (1 + read1(cal.fuel.warmup, ectC) / 100));
  const told = e.ecuFuel;
  if (told && hw.fuel) put('stoich', (hw.fuel.stoich / told.stoich) * (hw.fuel.density / told.density));
  if (pt.portShare > 0 && hw.portKit) put('portscale', 1 + pt.portShare * (hw.portKit.injectorCc / hw.portKit.ecuInjectorCc - 1));
  // A starved rail has its own entry: the pump's, not the ECU's.
  const inj = e.inj;
  if (!starved && inj.railDeltaKpa > 0) put('press', injectorFlowScale(inj.railDeltaKpa) / inj.ecuFlowScale);
  // Told too long a dead time, every pulse is longer than the fuel needs by the difference, so
  // the shorter the pulse the bigger the share: worst at idle, least at full load.
  // Judged at the pressure really across the injector: an ECU told the wrong pressure reads its
  // dead time table in the wrong row, and that is the pressure's mistake.
  if (pt.injOpenCmd > 0) {
    const d = injectorDataError({ injector: cal.injector, cc: hw.injectorCc, volts, dpKpa: inj.railDeltaKpa, openMs: pt.injOpenCmd });
    if (Math.abs(d.dead.set - d.dead.right) > E.DEADTIME_TOLERANCE_MS) put('dead', 1 + d.dead.pct / 100);
    if (Math.abs(d.short.set - d.short.right) > E.SHORT_PULSE_TOLERANCE_MS) put('short', 1 + d.short.pct / 100);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The setup mistake behind a missed mixture, or null when no constant explains it and the air
 * estimate (the VE table) is what to correct. A mistake counts when it pushes the mixture the
 * way it went and makes up a real share of the miss; the biggest is named.
 *
 * @param {object[]} points the pull points where it missed
 * @returns {keyof typeof SETUP_CAUSES|null}
 */
export function setupCause(points) {
  /** @type {Map<string, number>} */
  const sum = new Map();
  let missPct = 0;
  for (const p of points) {
    // Positive when richer than asked: more fuel, as `fuelErr` counts it.
    // In closed loop the trims hide the base error, so what they were adding is taken back out.
    const trim = (1 + (p.stft ?? 0) / 100) * (1 + (p.ltft ?? 0) / 100);
    missPct += (p.afrCommanded / p.afr / trim - 1) * 100;
    for (const [id, pct] of Object.entries(p.fuelErr ?? {})) sum.set(id, (sum.get(id) ?? 0) + pct);
  }
  const n = Math.max(1, points.length);
  let best = null; let most = 0;
  for (const [id, total] of sum) {
    const pct = total / n;
    if (Math.sign(pct) !== Math.sign(missPct) || Math.abs(pct) < E.SETUP_CAUSE_MIN_PCT
      || Math.abs(pct) < E.SETUP_CAUSE_SHARE * Math.abs(missPct / n)) continue;
    if (Math.abs(pct) > most) { most = Math.abs(pct); best = id; }
  }
  return /** @type {any} */ (best);
}

/** How a lean or rich entry sends the player to the constant that caused it. */
export function setupFixText(id) {
  const c = SETUP_CAUSES[id];
  // The scaling or the sensor itself: its entry says which.
  if (id === 'map') return 'The MAP sensor reads the wrong pressure, so the ECU fuels for air that is not there or misses air that is. Fix that first (its own entry in this log), then pull again before touching the VE or AFR tables.';
  if (id === 'mafsat') return 'The air meter is at its ceiling, so the ECU cannot see the air past it and no table is right there. Fix that first (its own entry in this log): a bigger air meter on BUILD → INDUCTION, or Speed-density on TUNE → AIRFLOW.';
  if (id === 'mafdirty') return 'The air meter\'s wire is dirty and reads low, so the ECU fuels for less air than there is. Clean it first (its own entry in this log), then pull again before touching any table.';
  if (id === 'mafrev') return 'The air meter counts air the cam pushes back out twice, so it reads high here. Its own entry in this log says what to do.';
  return `${c.name.charAt(0).toUpperCase()}${c.name.slice(1)} does not match the parts fitted, so every pulse is wrong by it, whatever the tables say. Fix that first on ${c.page} (its own entry in this log), then pull again before touching the VE or AFR tables.`;
}

/**
 * The pull log's entries for the setup mistakes that had none: dead time, fuel pressure, the
 * port kit's scaling and the temperature sensors' curves. The MAF, the MAP sensor and the fuel
 * type have entries of their own.
 *
 * @param {object[]} points
 * @param {{cal: object, hw: object, volts: number}} ctx `volts` the battery voltage the pull ran at
 * @returns {object[]}
 */
export function setupEvents(points, { cal, hw, volts }) {
  const events = [];
  /** @param {string} id */
  const worstOf = (id) => {
    const run = points.filter((p) => Math.abs(p.fuelErr?.[id] ?? 0) >= E.SETUP_CAUSE_MIN_PCT);
    return run.length ? run.reduce((a, b) => (Math.abs(b.fuelErr[id]) > Math.abs(a.fuelErr[id]) ? b : a)) : null;
  };
  const way = (pct) => (pct > 0 ? 'rich' : 'lean');
  const size = (pct) => Math.abs(pct).toFixed(0);
  const impact = (pct) => Math.round(Math.min(24, 8 + Math.abs(pct)));

  const dead = worstOf('dead');
  if (dead) {
    const pct = dead.fuelErr.dead;
    const least = points.reduce((a, b) => (Math.abs(b.fuelErr?.dead ?? 0) < Math.abs(a.fuelErr?.dead ?? 0) ? b : a));
    // This injector's row of the table at this rail's pressure, the way its data sheet lists it.
    const right = injectorDeadTimeMs(volts, dead.railDp, hw.injectorCc);
    const set = dead.deadTime;
    events.push({
      type: 'deadtime', severity: 2, impact: impact(pct),
      msg: `Injector dead time is set ${set > right ? 'too long' : 'too short'}: the ECU allows ${set.toFixed(2)} ms at ${volts.toFixed(1)} V and these injectors take ${right.toFixed(2)} ms to open`,
      cause: `An injector passes no fuel until its needle lifts, so the ECU adds that delay to every pulse. Every pulse here is ${Math.abs(set - right).toFixed(2)} ms ${pct > 0 ? 'longer' : 'shorter'} than the fuel needs. That is a fixed time, not a share: it is ${size(pct)}% of the fuel at ${dead.rpm} RPM, where the pulse is short, ${Math.abs(least.fuelErr?.dead ?? 0) < Math.abs(pct) - 1 ? `about ${size(least.fuelErr?.dead ?? 0)}% at ${least.rpm} RPM, ` : ''}and far more at idle. An error that shrinks as the pulses get longer is how a tuner tells dead time from flow rate, which is off by the same share everywhere.`,
      fix: `On TUNE → INJECTORS, set Dead time from the data sheet of the ${hw.injectorCc ?? 315} cc injectors fitted: ${[12, 13, 14].map((v) => `${injectorDeadTimeMs(v, dead.railDp, hw.injectorCc).toFixed(2)} ms at ${v} V`).join(', ')}, with ${dead.railDp} kPa across them. The sheet is on that page, with a button that enters all of it. Then pull again before touching the VE table: a VE table bent around a wrong dead time is right at one load and wrong at every other.`,
    });
  }

  const short = worstOf('short');
  if (short) {
    const pct = short.fuelErr.short;
    const open = short.injOpenCmd;
    const own = injectorShortPulse(hw.injectorCc);
    const has = adderAt(cal.injector.shortPulse, open); const right = adderAt(own, open);
    const signed = (ms) => `${ms > 0 ? '+' : ''}${ms.toFixed(3)}`;
    const clearMs = SHORT_PULSE_AXIS.find((t, i) => SHORT_PULSE_AXIS.slice(i).every((u) => Math.abs(adderAt(own, u) - adderAt(cal.injector.shortPulse, u)) <= E.SHORT_PULSE_TOLERANCE_MS));
    events.push({
      type: 'shortpulse', severity: 2, impact: impact(pct),
      msg: `Short pulse adder does not match the injectors: at ${open.toFixed(2)} ms open the ECU adds ${signed(has)} ms and these need ${signed(right)} ms`,
      cause: `On a short pulse the needle spends much of the time opening and closing, so the fuel is not flow times time. The adder is the injector's own correction for that, and this one is off by ${Math.abs(has - right).toFixed(3)} ms at ${short.rpm} RPM, where the pulse is short: ${size(pct)}% ${way(pct)}.${clearMs ? ` It stops mattering once the injectors are open longer than about ${clearMs} ms, so full load looks right while idle and cruise do not.` : ''}`,
      fix: `On TUNE → INJECTORS, set Short pulse adder from the data sheet of the ${hw.injectorCc ?? 315} cc injectors fitted: ${[0.25, 0.5, 0.75, 1].map((t) => `${signed(adderAt(own, t))} ms at ${t} ms open`).join(', ')}. The sheet is on that page, with a button that enters all of it. Then pull again before touching the VE table: bent around this, it is wrong as soon as the pulse length changes.`,
    });
  }

  const press = worstOf('press');
  if (press) {
    const pct = press.fuelErr.press;
    const returnless = hw.fuelSystem?.regulator === 'returnless';
    const comp = cal.injector.pressureComp;
    const base = hw.fuelSystem?.basePressureKpa;
    events.push({
      type: 'fuelpress', severity: 2, impact: impact(pct),
      msg: `The ECU assumes the wrong fuel pressure: ${press.railDp} kPa is across the injectors at ${press.rpm} RPM, and the fuelling runs ${size(pct)}% ${way(pct)} for it`,
      cause: `An injector is an orifice: its flow follows the square root of the pressure across it. The ECU sizes every pulse for the pressure it was told, so when the real one is ${pct > 0 ? 'higher' : 'lower'} each pulse passes ${pct > 0 ? 'more' : 'less'} fuel than it meant.${returnless && comp === 'none' ? ' This rail is returnless: it is held at a fixed pressure above the outside air, so boost takes pressure away from the injectors and vacuum adds it.' : ''}`,
      fix: returnless && comp === 'none'
        ? `On TUNE → INJECTORS, set Pressure compensation to "Fixed rail, MAP-referenced", with the assumed rail pressure at ${base} kPa.`
        : !returnless && comp === 'manifold'
          ? 'On TUNE → INJECTORS, set Pressure compensation to "None": a return-style regulator already follows the manifold, so the ECU is correcting for a change that is not there.'
          : `On TUNE → INJECTORS, set Assumed rail pressure to the ${base} kPa set on BUILD → FUEL SYSTEM.`,
    });
  }

  const port = worstOf('portscale');
  if (port) {
    const pct = port.fuelErr.portscale;
    const k = hw.portKit;
    events.push({
      type: 'portscale', severity: 2, impact: impact(pct),
      msg: `Port kit scaling mismatch: the ECU is set for ${k.ecuInjectorCc} cc port injectors and ${k.injectorCc} cc are fitted`,
      cause: `Where the port share table brings the kit in, it carries ${Math.round(port.portShare * 100)}% of the fuel at ${port.rpm} RPM and delivers ${(k.injectorCc / k.ecuInjectorCc).toFixed(2)} times what the ECU calculated, so the engine runs ${size(pct)}% ${way(pct)} there and is on target where the kit is off.`,
      fix: `On TUNE → INJECTORS, set the ECU port injector scaling to ${k.injectorCc} cc.`,
    });
  }

  for (const [id, key, label, what] of [
    ['iat', 'iat', 'Intake air', 'Speed-density works out the air in the cylinder from its temperature'],
    ['ect', 'ect', 'Coolant', 'Warm-up enrichment is added by coolant temperature'],
  ]) {
    const p = worstOf(id);
    if (!p || cal.sensors[key] === (hw.sensorHw?.[key] ?? 'bosch')) continue;
    const pct = p.fuelErr[id];
    const [reads, truth] = id === 'iat' ? [p.sensedIat, p.iat] : [p.sensedEct, p.ect];
    events.push({
      type: 'tempsensor', severity: 2, impact: impact(pct),
      msg: `${label} temperature is misread: the ECU sees ${Math.round(reads)} °C where it is ${Math.round(truth)} °C`,
      cause: `${what}, and the ECU turns this sensor's voltage into degrees with another sensor's curve. The fuelling runs ${size(pct)}% ${way(pct)} for it.`,
      fix: `On TUNE → SENSORS, set ${id === 'iat' ? 'IAT thermistor' : 'Coolant thermistor'} to the one fitted on BUILD.`,
    });
  }
  return events;
}
