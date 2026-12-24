/**
 * Assembling the ECU's world from the app's state: which parts are fitted, what the day
 * is like, what condition the engine is in.
 *
 * Kept apart from the physics so the dyno, the live engine and the tests
 * all build the same picture the same way.
 */

import { hardwareVeAt, liftVeAt } from '../airflow.js';
import { deriveEngine } from '../engine.js';
import { liftRangeOf } from '../lift.js';
import { throttleBoreM, throttledMapKpa } from '../throttle.js';
import { airStateAtLoad, allowedAdvance, hasLiftControl } from './airPath.js';
import { AMBIENT_C, AMBIENT_K, BARO_KPA, KELVIN_OFFSET, R_AIR } from '../constants.js';
import { FUEL_CHOICES, INJECTOR_OPTS } from '../hardware.js';
import { DYNO_GEAR } from './calibration.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { baroAtAltitude } from './ecuHardware.js';
import { blendFuel } from './fuelBlend.js';
import { clamp } from '../math.js';
import { read2 } from './ecuTables.js';
import { VVT_OPTS, phaseSamplesOf, phaserRangeOf, valveLossAtPhase, veAtPhase } from './vvt.js';

/**
 * The ECU-side hardware a build starts with. Chosen so that no existing build is
 * short of anything: a pump with room for the biggest injectors the app offers, sensors
 * whose scaling the ECU already knows, an electronic wastegate that can hold any target.
 */
export const DEFAULT_ECU_HW = Object.freeze({
  fuelSystem: Object.freeze({ regulator: 'return', basePressureKpa: 300, pumpIdx: 0 }),
  sensorHw: Object.freeze({ map: '3bar', wideband: 'lambda-0.5-1.5', iat: 'bosch', ect: 'bosch', flex: false }),
  gate: Object.freeze({ type: 'electronic', springPsi: 7 }),
  coil: 'stock',
  plugGapMm: 1.0,
});

/** The dyno cell's air unless the player changes it: sea level, 25 °C. */
export const DEFAULT_ENV = Object.freeze({ ambientC: AMBIENT_C, altitudeM: 0 });

/**
 * @param {{ambientC?: number, altitudeM?: number}} [env]
 * @returns {{ambientK: number, baroKpa: number}}
 */
export function envFrom(env) {
  const c = env?.ambientC ?? AMBIENT_C;
  return {
    // Exactly the model's own ambient when unchanged, so a default day is bit-for-bit
    // the day the rest of the physics was fitted on.
    ambientK: c === AMBIENT_C ? AMBIENT_K : c + KELVIN_OFFSET,
    baroKpa: baroAtAltitude(env?.altitudeM ?? 0),
  };
}

/**
 * The fuel actually in the tank for a build: one of the pump fuels, or a flex tank's blend.
 * @param {{octaneIdx: number, ethanolPct?: number|null}} build
 */
export function tankFuel(build) {
  const opt = FUEL_CHOICES[build.octaneIdx] ?? FUEL_CHOICES[0];
  if (opt.flex) return blendFuel(build.ethanolPct ?? 0);
  return opt;
}

/**
 * A port injection kit as the ECU's hardware sees it. Only a direct-injected engine can
 * carry one: on a port engine the injectors already are port injectors, and upgrading
 * them is BUILD → FUEL SYSTEM's injector choice.
 *
 * @param {{engineConfig?: {injection?: string}, portKit?: {injIdx: number, ecuInjectorCc: number}|null}} build
 * @returns {{injectorCc: number, ecuInjectorCc: number}|null}
 */
export function portKitOf(build) {
  const kit = build.portKit;
  if (!kit || build.engineConfig?.injection !== 'direct') return null;
  // An older or hand-edited kit may lack a field: the smallest injector, as for `injIdx`.
  return { injectorCc: (INJECTOR_OPTS[kit.injIdx] ?? INJECTOR_OPTS[0]).cc, ecuInjectorCc: kit.ecuInjectorCc ?? INJECTOR_OPTS[0].cc };
}

/**
 * The ECU-side hardware of a build, with defaults for anything an older state lacks.
 * @param {object} build
 * @returns {object}
 */
export function ecuHardwareOf(build) {
  const opt = FUEL_CHOICES[build.octaneIdx] ?? FUEL_CHOICES[0];
  return {
    fuel: tankFuel(build),
    /** A flex tank holds whatever blend the last fills left; only a sensor can tell. */
    flexTank: !!opt.flex,
    ethanolPct: opt.flex ? (build.ethanolPct ?? 0) : opt.stoich < 12 ? 85 : 0,
    fuelSystem: { ...DEFAULT_ECU_HW.fuelSystem, ...(build.fuelSystem ?? {}) },
    sensorHw: { ...DEFAULT_ECU_HW.sensorHw, ...(build.sensorHw ?? {}) },
    gate: { ...DEFAULT_ECU_HW.gate, ...(build.wastegate ?? {}) },
    vvt: build.engineConfig?.vvt ?? 'none',
    coil: build.coil ?? DEFAULT_ECU_HW.coil,
    plugGapMm: build.plugGapMm ?? DEFAULT_ECU_HW.plugGapMm,
    cfg: build.engineConfig,
    portKit: portKitOf(build),
  };
}

/**
 * A warm engine on the dyno.
 * @param {{ambientC?: number, altitudeM?: number}} [env]
 * @param {Record<string, string>} [faults]
 * @param {{armed?: boolean, heater?: boolean, bottleK?: number}|null} [nitrous] a nitrous
 *   kit's arming switch and bottle, when one is fitted
 * @returns {import('./strategy.js').EcuConditions}
 */
export function dynoConditions(env, faults = {}, nitrous = null) {
  const e = envFrom(env);
  return {
    env: e, ectC: 90, oilC: 100, volts: 13.5, gear: DYNO_GEAR,
    faults, pumpHealth: faults.pump === 'weak' ? E.WEAK_PUMP_HEALTH : 1, oilHealth: faults.oil === 'low' ? E.LOW_OIL_HEALTH : 1,
    // A nitrous kit's bottle at the start of the pull: at the heater's set point when one
    // is on, otherwise at the temperature of the day.
    ...(nitrous ? {
      nitrous: {
        armed: nitrous.armed !== false,
        setK: E.N2O_HEATER_SET_K,
        bottleK: nitrous.bottleK ?? (nitrous.heater ? E.N2O_HEATER_SET_K : e.ambientK),
      },
    } : {}),
  };
}

/** The setting the engine's own cam figures describe: the factory's largest.
 * @param {any} cfg */
const nominalLiftOf = (cfg) => cfg.lift.nominal ?? liftRangeOf(cfg.lift).max;

/** The throttle body and the engine behind it, as airPath.js takes them.
 * @param {any} cfg @param {any} mods @param {any} [hw] */
export function airBodyOf(cfg, mods, hw = {}) {
  const derived = deriveEngine(cfg);
  return { boreM: throttleBoreM(derived), displacementL: derived.displacementL, coldAirIntake: !!mods?.intake, boosted: !!(hw?.turboOn || hw?.supercharged) };
}

/**
 * The hardware breathing curve at each intake-cam phase the VVT model samples. A fixed-
 * cam engine needs only the parked one.
 *
 * @param {object} cfg engine config
 * @param {object} mods
 * @param {object} hwForVe the `computeHardwareVE` hardware argument
 * @returns {((rpm: number, kpa: number) => number)[]} the engine's breathing at each phase,
 *   at any speed and pressure
 */
export function veTruthByPhaseFor(cfg, mods, hwForVe) {
  const vvt = VVT_OPTS.find((o) => o.id === (cfg?.vvt ?? 'none')) ?? VVT_OPTS[0];
  if (cfg?.lift) {
    // Phase and lift together, in one reader; called as a plain curve it is the full lobe, parked.
    const reader = liftVeAt(cfg, mods, hwForVe);
    const nominalLift = nominalLiftOf(cfg);
    const at = (rpm, kpa) => reader.veAt(rpm, kpa, 0, nominalLift);
    at.liftReader = reader;
    at.nominalLift = nominalLift;
    at.valveLossKpa = (rpm, kpa) => reader.lossAt(rpm, kpa, 0, nominalLift);
    return [at];
  }
  if (!vvt.intake) return [hardwareVeAt(cfg, mods, hwForVe)];
  return phaseSamplesOf(cfg).map((deg) => hardwareVeAt(cfg, mods, { ...hwForVe, intakeCamAdvanceDeg: deg }));
}

/**
 * The engine's TRUE breathing with its intake cam where the calibration puts it: the
 * phase-sampled curves (`veTruthByPhaseFor`) read at the intake-advance target for each
 * speed and pressure, exactly as the running ECU positions the phaser. A fixed-cam engine,
 * or no VVT calibration, is its parked curve. Everything that grades or generates tables
 * must use this, not the parked curve: the cylinder fills at the phase the cam is at.
 *
 * @param {object} cfg engine config
 * @param {object} mods
 * @param {object} hwForVe the `computeHardwareVE` hardware argument
 * @param {{intakeTarget: import('./ecuTables.js').Map2D}|null|undefined} vvtCal the ECU's VVT calibration
 * @returns {(rpm: number, kpa: number) => number} VE, percent
 */
export function scheduledVeAt(cfg, mods, hwForVe, vvtCal) {
  const phases = veTruthByPhaseFor(cfg, mods, hwForVe);
  if (hasLiftControl(cfg, vvtCal)) {
    // Read by calculated load, not manifold pressure (airPath.js): `stateAt` gives the manifold
    // pressure, cam and lift the engine runs that load at.
    const engine = { cfg, breathing: phases, vvtCal, body: airBodyOf(cfg, mods, hwForVe) };
    const memo = new Map();
    const stateAt = (rpm, load) => {
      const key = `${rpm}|${load}`;
      let s = memo.get(key);
      if (!s) { s = airStateAtLoad(engine, rpm, load); if (memo.size > 20000) memo.clear(); memo.set(key, s); }
      return s;
    };
    /** @type {any} */
    const at = (rpm, load) => stateAt(rpm, load).ve;
    at.stateAt = stateAt;
    at.valveLossKpa = (rpm, load) => stateAt(rpm, load).valveLossKpa;
    return at;
  }
  const camAt = intakeCamAt(cfg, vvtCal);
  if (phases.length === 1 || !camAt) return phases[0];
  /** @type {import('../airflow.js').VeReader} */
  const at = (rpm, kpa) => veAtPhase(phases, rpm, kpa, camAt(rpm, kpa));
  at.valveLossKpa = (rpm, kpa) => valveLossAtPhase(phases, rpm, kpa, camAt(rpm, kpa));
  return at;
}

/**
 * Where the calibration puts the intake cam at a speed and pressure, crank degrees of
 * advance, as the ECU positions the phaser in steady state; null for an engine without an
 * intake phaser (whatever its VVT map says, nothing moves).
 *
 * @param {object} cfg engine config
 * @param {{intakeTarget: import('./ecuTables.js').Map2D}|null|undefined} vvtCal
 * @returns {((rpm: number, kpa: number) => number)|null}
 */
export function intakeCamAt(cfg, vvtCal) {
  const vvt = VVT_OPTS.find((o) => o.id === (cfg?.vvt ?? 'none')) ?? VVT_OPTS[0];
  if (!vvt.intake || !vvtCal?.intakeTarget) return null;
  const range = phaserRangeOf(cfg).intake;
  return (rpm, kpa) => clamp(read2(vvtCal.intakeTarget, rpm, kpa), 0, range);
}

/** Lift steps a full-load schedule is searched in, in the setting's own unit. */
const FULL_LOAD_LIFT_STEP = 1;

/**
 * The full-load lift and phase that fill the cylinder best at each speed, and the filling they
 * make: an engine with continuously variable lift has its full-throttle tables written so. The
 * filling is what its ECU calls 100% load at that speed.
 * @param {any} cfg @param {any} mods @param {any} hwForVe @param {number[]} rpmAx
 * @param {{min: number, max: number}} limits the ECU's lift limits
 * @returns {{lift: number[], advDeg: number[], refAir: number[]}}
 */
export function fullLoadLiftSchedule(cfg, mods, hwForVe, rpmAx, limits) {
  const breathing = veTruthByPhaseFor(cfg, mods, { ...hwForVe, turboOn: false, turbine: null });
  const body = airBodyOf(cfg, mods);
  const out = { lift: [], advDeg: [], refAir: [] };
  const redline = cfg.redline ?? 7000;
  for (const r of rpmAx) {
    const rpm = Math.min(r, redline);
    const wideAt = (adv, x) => {
      const flowAt = (m) => (veAtPhase(breathing, rpm, m, adv, x) / 100) * (body.displacementL / 1000) * ((m * 1000) / (R_AIR * AMBIENT_K)) * (rpm / 120);
      const m = throttledMapKpa({ throttleFrac: 1, boreM: body.boreM, coldAirIntake: body.coldAirIntake, engineFlowAt: flowAt });
      return (veAtPhase(breathing, rpm, m, adv, x) * m) / 100;
    };
    const tryAll = (xs, advs, start) => {
      let best = start;
      for (const x of xs) for (const a of advs) {
        const adv = allowedAdvance(cfg, x, a);
        const v = veAtPhase(breathing, rpm, BARO_KPA, adv, x);
        if (v > best.v + 1e-9) best = { v, x, adv };
      }
      return best;
    };
    const span = (from, to, by) => { const o = []; for (let v = from; v <= to + 1e-9; v += by) o.push(v); return o; };
    let best = tryAll(span(limits.min, limits.max, 5), span(0, phaserRangeOf(cfg).intake, 10), { v: -Infinity, x: limits.max, adv: 0 });
    best = tryAll(span(Math.max(limits.min, best.x - 4), Math.min(limits.max, best.x + 4), FULL_LOAD_LIFT_STEP), span(Math.max(0, best.adv - 7.5), best.adv + 7.5, FACTORY_PHASE_STEP_DEG), best);
    out.lift.push(Number(best.x.toFixed(1))); out.advDeg.push(best.adv); out.refAir.push(Number(wideAt(best.adv, best.x).toFixed(2)));
  }
  return out;
}

/** Steps a factory phaser schedule is searched in, crank degrees. */
const FACTORY_PHASE_STEP_DEG = 2.5;

/**
 * A factory intake-cam schedule: at every breakpoint, the advance that fills the cylinder
 * best. That is what a production calibration does at full load (best torque); at part load
 * real calibrations also trade some filling for internal EGR and economy, which this model
 * does not reward, so it schedules for filling there too. Null for a fixed-cam engine.
 *
 * @param {object} cfg engine config
 * @param {object} mods
 * @param {object} hwForVe the `computeHardwareVE` hardware argument
 * @param {number[]} rpmAx ascending rpm breakpoints of the ECU's VVT map
 * @param {number[]} mapAx ascending kPa breakpoints of the ECU's VVT map
 * @returns {number[][]|null} advance, crank degrees, indexed [map][rpm]
 */
export function factoryIntakeSchedule(cfg, mods, hwForVe, rpmAx, mapAx) {
  const phases = veTruthByPhaseFor(cfg, mods, hwForVe);
  if (phases.length === 1) return null;
  const steps = [];
  const range = phaserRangeOf(cfg).intake;
  for (let d = 0; d <= range + 1e-9; d += FACTORY_PHASE_STEP_DEG) steps.push(d);
  return mapAx.map((kpa) => rpmAx.map((rpm) => {
    let best = 0; let bestVe = -Infinity;
    for (const d of steps) {
      const v = veAtPhase(phases, rpm, kpa, d);
      // Ties go to the least advance: the parked cam is the failsafe position.
      if (v > bestVe + 1e-9) { bestVe = v; best = d; }
    }
    return best;
  }));
}
