/**
 * The live engine with its engine management running in time.
 *
 * The dyno sweep asks what a settled ECU does at each point. This asks what it does
 * while things are CHANGING — and most of what separates a good calibration from a bad
 * one only shows up here: a boost controller that overshoots when the turbo arrives, an
 * idle that sags when the A/C clutch engages, a tip-in that stumbles because the port
 * walls soaked up the fuel, a knock controller that pulls timing and takes seconds to
 * give it back, a cold start that will not catch.
 *
 * Every controller is a real discrete-time loop running at the step rate, with the
 * states a production ECU keeps. The plant is the same physics as everywhere else:
 * `solveInduction` for the manifold and turbo, `evaluatePoint` for the cycle.
 *
 * Kept apart from `liveStep` so an engine with no ECU context runs the model it always
 * ran, unchanged.
 */

import { RAIL_TRIP_SHARE } from './highPressurePump.js';
import { STOCK_EXHAUST_DIA_IN, turbosOnline } from '../hardware.js';
import { BARO_KPA, DRIVETRAIN_EFF, KELVIN_OFFSET, PSI_TO_KPA, R_AIR } from '../constants.js';
import { COEFF } from '../coefficients.js';
import { liveRandom, readSpeedAndAirflow, STALL_RPM } from '../liveCore.js';
import { workScatter } from './combustionStability.js';
import { shotScatter } from './injectorData.js';
import { equivalentOpening, scaledOpening, throttleBoreM, throttledMapKpa } from '../throttle.js';
import { trappedAirGrams } from '../cycle.js';
import { needsAirmass, readEcuTable, truthReader } from '../layouts.js';
import { kFuelledCc, kFuelPctOf } from './loadAxis.js';
import { throttleTarget } from './pedalRequest.js';
import { clamp } from '../math.js';
import { bottlePressurePsi, stepBottle } from '../nitrous.js';
import { busiestBank, evaluatePoint } from '../point.js';
import { FAILURE_MODES, applyWear, failedPart, liveWear, wearEffects } from '../damage.js';
import { SWEEP_START_RPM, SWEEP_STEP_RPM } from '../sweep.js';
import { CURVE_RPM, RPM } from '../tables.js';
import { chargeTempK, INDUCTION_REF_EXHAUST_K } from '../thermo.js';
import { solveInduction } from '../turbo.js';
import { camStateOf, liftStateAt } from '../lift.js';
import { hasLobes, lobeTarget, onLobe } from './lobes.js';
import { deacRetardDeg, deacWindow, hasDeac, modelTorqueNm, stepDeac } from './deac.js';
import { deacCylinders, firingEngine } from '../deactivation.js';
import { airLoadOf, allowedAdvance, hasLiftControl, liftTargets, liftUnderFault, refAirKpa, requestLoadKpa, solveAirState } from './airPath.js';
import { boostTarget, gateHoldPsi } from './boost.js';
import { DYNO_GEAR } from './calibration.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import { oilPressureKpa } from './ecuHardware.js';
import { read1, read2 } from './ecuTables.js';
import { ecuFilm, portFilm, rateFor, stepFilm } from './fuelFilm.js';
import { stepKnockLearn } from './knockLearn.js';
import { knockThresholdAt } from './knockSensor.js';
import { stepLiveKnock } from './liveKnock.js';
import { o2Delay, o2PipeVolumeL, stepPipe, stepShortTrim } from './o2Delay.js';
import { nitrousFraction } from './nitrousControl.js';
import { circuitCode, failingTests, makeDtcState, stepFaultCodes } from './faultCodes.js';
import { readSensor, readTps } from './sensors.js';
import { ambientNormalized, cylinderDistribution, meterChannels, resolveEcuPoint } from './strategy.js';
import { VVT_OPTS, phaserRangeOf, veOnTheDay } from './vvt.js';

/**
 * A fresh ECU state for the live engine.
 * @returns {object}
 */
export function makeEcuLiveState() {
  return {
    knockRetard: 0, knockQuiet: 99, boostDuty: 0, boostI: 0, boostTargetRamped: 0,
    overboostT: 0, boostCutPsi: 0, fuelCutProt: false, limp: null,
    camIn: 0, camEx: 0, camInVel: 0, film: 0, filmEst: 0, filmCompPct: 0, transPrev: 1, knockCyl: null, knockApplied: 0, stftI: 0, o2Pipe: null, o2Gas: 1, o2Target: 1, targetNow: 1, aePct: 0, prevTps: 0, sinceStart: 0,
    afterStartPct: 0, volts: 12.6, throttle: 0, extraFuelPct: 0, torqueRetard: 0, torqueBoostCut: 0,
    leanT: 0, oilT: 0, sMap: BARO_KPA, sIat: 25, sLambda: 1, sTps: 0, sEct: 20,
    protect: [], faultsSeen: [], railKpa: 300, oilKpa: 0, log: [],
    dtc: makeDtcState(), afrTargetF: null, highDet: false, launchCut: false, egtK: INDUCTION_REF_EXHAUST_K,
  };
}

/**
 * A seeded draw near enough a bell: two uniform ones added, standard deviation 1.
 * @param {any} s
 */
const bell = (s) => (liveRandom(s) + liveRandom(s) - 1) * Math.sqrt(6);

/**
 * How far this step's shots fell from their mean, as a factor on the fuel: a little on any
 * running engine, averaged over the cylinders fired in the step, and more once the injectors are
 * open too briefly to repeat. Seeded.
 * @param {{injOpen?: number}} e @param {number} cc @param {any} s the live state with the seed
 * @param {number} cyl @param {number} dt
 */
function shotFactor(e, cc, s, cyl, dt) {
  const each = s.running && !s.cranking ? E.MIXTURE_SCATTER / Math.sqrt(Math.max(1, cyl * (s.rpm / 120) * dt)) : 0;
  const sd = Math.hypot(shotScatter(e.injOpen ?? 0, cc), each);
  return sd > 0 ? 1 + bell(s) * sd : 1;
}

/**
 * The torque an unstable mixture's uneven burning adds or takes this step, N·m at the crank:
 * nothing on a healthy one, and the more cylinders fired in the step the more it averages out.
 * @param {any} pt the solved point @param {any} derived @param {any} s the live state with the seed @param {number} dt
 */
function unevenTorqueNm(pt, derived, s, dt) {
  const cov = s.running && !s.cranking ? workScatter(pt.lambda, pt.residualFrac) : 0;
  if (!(cov > 0)) return 0;
  const fired = Math.max(1, derived.cyl * (s.rpm / 120) * dt);
  const indicatedNm = (pt.imep * 1e5 * (derived.displacementL / 1000)) / (4 * Math.PI);
  // Past the stable limit the variation is partial burns, which only ever lose work: the average
  // drops with the spread, and the engine needs more air to hold its speed.
  const lost = Math.max(0, cov - E.STABLE_LIMIT_COV);
  return Math.max(0, indicatedNm) * ((cov * bell(s)) / Math.sqrt(fired) - lost);
}

/**
 * The share of a cold engine's fuel that turns to vapour in time to burn.
 * @param {number} coolantC
 * @param {boolean} cranking
 */
export function coldFuelBurnable(coolantC, cranking) {
  const below = Math.max(0, E.COLD_FUEL_WARM_C - coolantC) / 100;
  return 1 / ((1 + below * E.COLD_FUEL_RUN_PCT_PER_C) * (cranking ? 1 + below * E.COLD_FUEL_CRANK_PCT_PER_C : 1));
}

/**
 * What the car hangs on its running engine besides the alternator and the A/C, N·m: the steering
 * pump, where it has one, and the gearbox turning in neutral.
 * @param {{powerSteering?: string, gearbox?: string}} derived
 */
export function carDragNm(derived) {
  return (derived.powerSteering === 'hydraulic' ? E.STEERING_PUMP_NM : 0)
    + (derived.gearbox === 'automatic' ? E.GEARBOX_AUTO_NM : E.GEARBOX_MANUAL_NM);
}

/**
 * How much less air a cylinder draws because the charge warmed on its way in: the density of
 * air at the intake temperature against that of the same air part-way to the coolant's.
 * @param {number} intakeC
 * @param {number} coolantC
 * @param {number} gpsPerL airflow per litre of displacement, g/s
 */
export function chargeHeatScale(intakeC, coolantC, gpsPerL) {
  const share = E.CHARGE_HEAT_SHARE * Math.exp(-Math.max(0, gpsPerL) / E.CHARGE_HEAT_FLOW_GPS_L);
  return (intakeC + KELVIN_OFFSET) / (intakeC + KELVIN_OFFSET + share * (coolantC - intakeC));
}

/** Log channels, in order, recorded every step. Units in `LOG_CHANNELS` below. */
/** @type {{id: string, label: string, unit: string, cyl?: number, [flag: string]: any}[]} */
export const LOG_CHANNELS = [
  { id: 't', label: 'Time', unit: 's' },
  { id: 'rpm', label: 'RPM', unit: 'rpm' },
  { id: 'pedal', label: 'Pedal', unit: '%' },
  { id: 'throttle', label: 'Throttle', unit: '%' },
  { id: 'tps', label: 'TPS (read)', unit: '%' },
  { id: 'map', label: 'MAP', unit: 'kPa' },
  { id: 'sMap', label: 'MAP (read)', unit: 'kPa' },
  { id: 'boost', label: 'Boost', unit: 'psi' },
  { id: 'boostTarget', label: 'Boost target', unit: 'psi' },
  { id: 'wgDuty', label: 'Wastegate duty', unit: '%' },
  { id: 'lambda', label: 'Lambda', unit: 'λ' },
  { id: 'sLambda', label: 'Lambda (wideband)', unit: 'λ' },
  { id: 'lambdaTarget', label: 'Lambda target', unit: 'λ' },
  { id: 'o2DelayS', label: 'O2 delay', unit: 's' },
  { id: 'stft', label: 'STFT', unit: '%' },
  { id: 'ltft', label: 'LTFT', unit: '%' },
  { id: 'ae', label: 'Accel enrich', unit: '%' },
  { id: 'filmFactor', label: 'Fuel reaching cylinder', unit: '%' },
  { id: 'filmMiss', label: 'Wall film fuel error', unit: '%' },
  { id: 'pw', label: 'Pulse width', unit: 'ms' },
  { id: 'injOpen', label: 'Injector open time', unit: 'ms' },
  { id: 'duty', label: 'Injector duty', unit: '%' },
  { id: 'portPw', label: 'Port kit pulse width', unit: 'ms' },
  { id: 'portDuty', label: 'Port kit duty', unit: '%' },
  { id: 'deadTime', label: 'Dead time', unit: 'ms' },
  { id: 'railDp', label: 'Fuel ΔP', unit: 'kPa' },
  // Only a direct-injected engine has the high-pressure pump and its rail.
  { id: 'hpRail', label: 'High-pressure rail', unit: 'bar', direct: true },
  { id: 'hpTarget', label: 'High-pressure rail target', unit: 'bar', direct: true },
  { id: 'hpfpPct', label: 'High-pressure pump load', unit: '%', direct: true },
  { id: 'timing', label: 'Spark (used)', unit: '°' },
  { id: 'knockRetard', label: 'Knock retard', unit: '°' },
  { id: 'knockLearn', label: 'Knock learn (to low octane)', unit: '%' },
  { id: 'knockV', label: 'Knock signal', unit: 'V' },
  // One of each per cylinder; the logger offers as many as the engine has.
  ...Array.from({ length: 8 }, (_, i) => ({ id: `kr${i + 1}`, label: `Knock retard, cyl ${i + 1}`, unit: '°', cyl: i + 1 })),
  ...Array.from({ length: 8 }, (_, i) => ({ id: `kv${i + 1}`, label: `Knock signal, cyl ${i + 1}`, unit: 'V', cyl: i + 1 })),
  { id: 'camIn', label: 'Intake cam', unit: '°' },
  { id: 'camInTarget', label: 'Intake cam target', unit: '°' },
  // Only an engine with variable valve lift logs these (its `lift`).
  { id: 'vvel', label: 'VVEL duration', unit: '°cam', lift: true },
  { id: 'cylinders', label: 'Cylinders firing', unit: '', deac: true },
  { id: 'turbos', label: 'Turbos making boost', unit: '', sequential: true },
  { id: 'lobe', label: 'Cam lobes (1 small, 2 full)', unit: '', lobes: true },
  { id: 'vvelTarget', label: 'VVEL target', unit: '°cam', lift: true },
  { id: 'vvelLift', label: 'Intake valve lift', unit: 'mm', lift: true },
  { id: 'airLoad', label: 'Calculated load', unit: 'kPa', lift: true },
  { id: 'blade', label: 'Throttle blade', unit: '%', lift: true },
  { id: 'camEx', label: 'Exhaust cam', unit: '°' },
  { id: 'idleTarget', label: 'Idle target', unit: 'rpm' },
  { id: 'idleAir', label: 'Idle air', unit: '%' },
  { id: 'torque', label: 'Torque (crank)', unit: 'Nm' },
  { id: 'egt', label: 'EGT', unit: '°C' },
  { id: 'pops', label: 'Pops (lit in the exhaust)', unit: '%' },
  { id: 'iat', label: 'IAT (read)', unit: '°C' },
  { id: 'ect', label: 'Coolant', unit: '°C' },
  { id: 'oil', label: 'Oil pressure', unit: 'kPa' },
  { id: 'volts', label: 'Battery', unit: 'V' },
  { id: 'misfire', label: 'Misfire', unit: '%' },
  { id: 'bfs', label: 'Base fuel schedule', unit: 'ms' },
  { id: 'knockCount', label: 'Knock strength', unit: '' },
  { id: 'highDet', label: 'High-det flag', unit: '' },
  { id: 'launch', label: 'Launch control', unit: '' },
  { id: 'cut', label: 'Cut', unit: '%' },
  { id: 'nitrous', label: 'Nitrous', unit: 'lb/min' },
  { id: 'bottle', label: 'Bottle pressure', unit: 'psi' },
  { id: 'blowerRpm', label: 'Blower speed', unit: 'rpm' },
  { id: 'veTable', label: 'VE (table)', unit: '%' },
  // Only a build with its air meter modelled logs these.
  { id: 'mafSig', label: 'MAF signal (volts, or Hz on a GM meter)', unit: '', airMeter: true },
  { id: 'mafRead', label: 'MAF (read)', unit: 'g/s', airMeter: true },
];

/** The per-cylinder knock channels of a log row. */
const cylinderChannels = (k) => (k ? Object.fromEntries(k.retard.flatMap((v, i) => [[`kr${i + 1}`, Number(v.toFixed(1))], [`kv${i + 1}`, Number(k.volts[i].toFixed(3))]])) : {});

/** How much log the live engine keeps, steps (60 s at 20 Hz). */
export const LOG_LENGTH = 1200;

/**
 * One step of the live engine and its ECU.
 *
 * @param {object} st previous state (the ECU-less fields plus `ecu`)
 * @param {number} dt seconds
 * @param {{throttle: number, load: number}} input pedal %, external load Nm
 * @param {object} cfg the live config, with `ecu: {cal, hw, cond, aux}`
 * @returns {object}
 */
export function liveStepEcu(st, dt, input, cfg) {
  const s = { ...st };
  const e = { ...(st.ecu ?? makeEcuLiveState()) };
  s.ecu = e;
  const { cal, cond } = cfg.ecu;
  const aux = cfg.ecu.aux ?? {};
  const faults = cond.faults ?? {};
  const env = cond.env;
  const baro = env.baroKpa;
  // The pressure over the day's outside air, which the VE, fuel and cam tables are read by
  // (strategy.js); at sea level, the pressure itself.
  const dayKpa = (kpa) => ambientNormalized(kpa, baro).mapKpa;
  const { derived, mods, turboOn, boostCurve, turbine, compressor } = cfg;
  // The engine's condition (damage.js): what its worn parts do, and whether one has failed.
  const health = cfg.health ?? null;
  const wearFx = wearEffects(health, derived.cyl);
  const tables = { ve: cfg.ve, timing: cfg.timing, afr: cfg.afr, layout: cfg.layout ?? null };
  const hw = {
    ...cfg.ecu.hw, derived, mods, turboOn, boostCurve, turbine, compressor,
    blower: cfg.blower ?? null, blowerRatio: cfg.blowerRatio ?? 1, nitrous: cfg.nitrous ?? null,
    injectorCc: cfg.injectorCc, ecuInjectorCc: kFuelledCc(cfg.ecuInjectorCc, kFuelPctOf(cfg.ecu.cal)), mafScalar: cfg.mafScalar,
    mafErrorBase: cfg.mafErrorBase, fuel: cfg.fuel, exhaustDia: cfg.exhaustDia ?? null,
    veTruthByPhase: cfg.ecu.hw.veTruthByPhase ?? [truthReader(cfg.veTruth, tables.layout?.ve ?? null) ?? ((r, m) => readEcuTable(tables, 've', r, { mapKpa: m }))],
    ...(wearFx ? { wear: wearFx } : {}),
  };
  const redline = derived.redline ?? 7500;
  // Fuel trims reset from the tuning software — done after a VE correction takes the
  // error the long-term trim had learned into the table.
  const trimResets = aux.trimResets ?? 0;
  const dtcClears = aux.dtcClears ?? 0;
  if ((s.dtcClears ?? 0) !== dtcClears) { e.dtc = makeDtcState(); s.dtcClears = dtcClears; }
  if ((s.trimResets ?? 0) !== trimResets) { s.stft = 0; s.ltft = 0; e.stftI = 0; s.trimResets = trimResets; }
  // A nitrous bottle, carried between steps. A full one — at the heater's set point or the
  // day's temperature — the first time the engine sees the kit, whenever the driver swaps
  // in a fresh bottle, and when BUILD fits a different size. Take the kit off and the
  // bottle goes with it.
  const bottleLb = hw.nitrous?.bottleLb ?? 10;
  const fills = aux.bottleFills ?? 0;
  if (!hw.nitrous) delete s.bottle;
  else if (!s.bottle || s.bottle.fills !== fills || s.bottle.sizeLb !== bottleLb) {
    s.bottle = {
      massKg: bottleLb * 0.45359237, tempK: hw.nitrous.heater ? E.N2O_HEATER_SET_K : env.ambientK,
      fills, sizeLb: bottleLb,
    };
  }
  // GM's learned blend (knockLearn.js): the ECU's own memory, from whoever keeps it between runs.
  const learns = !!hw.gmKnockLearn && !!cal.ignition.knockLearnEnabled;
  if (learns) e.knockLearn = cfg.ecu.knockLearn ?? e.knockLearn ?? 0;
  s.prevRpm = st.rpm;
  s.elapsed = (s.elapsed ?? 0) + dt;
  e.rpmPrev = st.ecu?.rpmSeen ?? st.rpm;
  e.rpmSeen = st.rpm;

  // ---- a failed engine: it does not turn over until it is rebuilt.
  s.wear = null;
  const broken = failedPart(health);
  if (broken) {
    s.cranking = false;
    s.running = false;
    s.failure = s.failure ?? { part: broken, rpm: Math.round(s.rpm), t: s.elapsed, ...FAILURE_MODES[broken] };
  } else s.failure = null;

  // ---- starter and stall
  const wasRunning = s.running;
  if (s.cranking && s.rpm > E.RUNNING_RPM) { s.cranking = false; s.running = true; }
  if (s.running && s.rpm < STALL_RPM) { s.running = false; s.fuelCut = false; }
  if (s.running && !wasRunning) {
    e.sinceStart = 0;
    e.afterStartPct = read1(cal.fuel.afterStart, e.sEct);
    s.idleTrim = read1(cal.idle.baseAir, e.sEct);
  }
  if (s.running) e.sinceStart += dt;
  e.afterStartPct *= Math.exp(-dt / Math.max(0.2, cal.fuel.afterStartDecayS));

  // ---- SENSORS: what the ECU reads this step, filtered as calibrated.
  const lastPt = s.live;
  const f = (tau) => (tau > 0 ? clamp(dt / tau, 0, 1) : 1);
  const tps = readTps(e.throttle, { closedV: cal.sensors.tpsClosedV, openV: cal.sensors.tpsOpenV }, faults.tps);
  e.sTps += (tps.value - e.sTps) * f(cal.sensors.tpsFilterS);
  const mapPart = hw.sensorHw?.map ?? '3bar';
  const mapScale = cal.sensors.map === 'auto' ? mapPart : cal.sensors.map;
  // MAP is sampled again once this step's manifold is solved, right before the fuel
  // calculation, the way an ECU samples it just ahead of each injection. This first
  // read, on last step's manifold, is what the boost controller and cam targets use.
  let mapRd = readSensor({ kind: 'map', value: lastPt ? lastPt.map : baro, part: mapPart, scale: mapScale, fault: faults.map, fallback: baro });
  e.sMap += (mapRd.value - e.sMap) * f(cal.sensors.mapFilterS);
  const iatRd = readSensor({ kind: 'iat', value: lastPt ? lastPt.iat : env.ambientK - 273.15, part: hw.sensorHw?.iat ?? 'bosch', scale: cal.sensors.iat, fault: faults.iat, fallback: 40 });
  e.sIat += (iatRd.value - e.sIat) * f(cal.sensors.iatFilterS);
  const ectRd = readSensor({ kind: 'ect', value: s.coolantC, part: hw.sensorHw?.ect ?? 'bosch', scale: cal.sensors.ect, fault: faults.ect, fallback: 90 });
  e.sEct += (ectRd.value - e.sEct) * f(1.0);
  // A fuel cut blows straight air past the wideband; a spark cut still carries its fuel.
  const trueLambda = lastPt && s.running && !(s.fuelCut && e.cutType !== 'spark') ? (lastPt.lambdaExhaust ?? lastPt.lambda) : 1.6;
  // The gas that mixture makes reaches the sensor late: the cycle, then the pipe (o2Delay.js).
  const o2 = o2Delay({
    rpm: s.rpm, exhaustGps: lastPt && s.rpm > 100 ? lastPt.maf * (1 + 1 / (14.7 * Math.max(0.5, lastPt.lambda || 1))) : 0,
    exhaustK: e.egtK, volumeL: o2PipeVolumeL({ displacementL: derived.displacementL, mods, turboOn }),
  });
  const seen = stepPipe(e.o2Pipe, { t: s.elapsed - dt, lambda: trueLambda, target: e.targetNow }, dt, o2.delayS);
  e.o2Pipe = seen.pipe;
  const lag = (tau) => (tau > 0 ? 1 - Math.exp(-dt / tau) : 1);
  e.o2Gas += (seen.lambda - e.o2Gas) * lag(E.O2_SENSOR_TAU_S);
  const wbRd = readSensor({ kind: 'wideband', value: e.o2Gas, part: hw.sensorHw?.wideband ?? 'lambda-0.5-1.5', scale: cal.sensors.wideband, fault: faults.wideband, fallback: 1 });
  e.sLambda += (wbRd.value - e.sLambda) * lag(cal.sensors.widebandFilterS);
  // The ECU knows its loop is late and compares the reading with the target that gas was made to.
  e.o2Target += (seen.target - e.o2Target) * lag(E.O2_SENSOR_TAU_S + cal.sensors.widebandFilterS);
  const oilRd = readSensor({ kind: 'oilPressure', value: e.oilKpa, part: '100psi', scale: cal.sensors.oilPressure, fault: faults.oilPressure });
  const fuelRd = readSensor({ kind: 'fuelPressure', value: e.railKpa, part: '100psi', scale: cal.sensors.fuelPressure, fault: faults.fuelPressure });
  const mafDead = faults.maf === 'open' || faults.maf === 'short';
  const mafRd = { volts: faults.maf === 'short' ? 0 : 5, fault: mafDead };
  const faultList = [tps.fault && 'TPS', mapRd.fault && 'MAP', iatRd.fault && 'IAT', ectRd.fault && 'Coolant', wbRd.fault && 'Wideband', fuelRd.fault && 'Fuel pressure', oilRd.fault && 'Oil pressure'].filter(Boolean);
  e.faultsSeen = faultList;

  // ---- BATTERY AND ALTERNATOR.
  const demandA = E.LOAD_BASE_A + (aux.lights ? E.LOAD_LIGHTS_A : 0) + (aux.ac ? E.LOAD_AC_A : 0);
  let altNm = 0;
  if (s.cranking) e.volts = E.BATTERY_CRANKING_V;
  else if (s.running) {
    // A 120 A alternator turns about 2.8 times crank speed. It gives nothing until it
    // passes its cut-in speed, about half its rating at a hot idle, and nearly all of it
    // from 2000 RPM up — so a car at idle with the lights and A/C on runs a deficit and
    // the voltage sags, while one with nothing switched on holds its charge.
    const capA = E.ALT_RATED_A * clamp(1 - Math.exp(-(s.rpm - E.ALT_CUT_IN_RPM) / E.ALT_RISE_RPM), 0, 1);
    const suppliedA = Math.min(demandA, capA);
    e.volts = demandA <= capA
      ? E.ALT_REGULATED_V - E.ALT_DROOP_V_PER_A * demandA
      : E.BATTERY_DEFICIT_V - (demandA - capA) * E.BATTERY_SAG_V_PER_A;
    altNm = (e.volts * suppliedA) / (Math.max(50, s.rpm) * 2 * Math.PI / 60) / E.ALT_EFFICIENCY;
  } else e.volts = E.BATTERY_REST_V;

  // ---- LIMP AND PROTECTION STATE.
  const P = cal.protect;
  e.limp = null;
  if (P.sensorLimp && faultList.length) e.limp = `${faultList.join(', ')} sensor fault`;
  if (P.ectEnabled && e.sEct > P.ectLimitC) e.limp = 'Coolant over temperature';
  // A VVEL fault has its own fail-safe, in the lift module (airPath.js): the smallest or a fixed
  // lift, and fuel cut above Nissan's fail-safe speed. The throttle limit is not part of it.
  const lifted = hasLiftControl(hw.cfg, cal.vvt);
  const vvelFault = lifted ? faults.vvel : null;
  const limp = !!e.limp;

  // ---- THROTTLE: pedal map, limp limit, electronic throttle slew.
  const idleZone = e.sTps < cal.idle.tpsIdlePct;
  const pedal = input.throttle;
  let bladeTarget = throttleTarget(cal, s.rpm, pedal).target;
  if (limp) bladeTarget = Math.min(bladeTarget, P.limpThrottlePct);
  const maxStep = cal.airflow.etbRatePctS * dt;
  e.throttle += clamp(bladeTarget - e.throttle, -maxStep, maxStep);

  // ---- IDLE CONTROL.
  const idleTarget = read1(cal.idle.target, e.sEct) + (aux.ac ? cal.idle.acRpmAdd : 0);
  e.idleTarget = idleTarget;
  // For the first moments after the engine catches it flares on its own, and the idle
  // valve does not chase the flare down — closing the loop on it winds the controller
  // up for the dip that follows. It will still add air if the engine sags.
  const coast = 100 * scaledOpening(read1(cal.idle.baseAir, e.sEct) / 100, Math.max(1, E.COAST_AIR_SHARE * s.rpm / idleTarget));
  // With the pedal down the follower is already where a lift would need it.
  if (s.running && pedal >= 3 && s.rpm > E.IDLE_CAPTURE_RPM) s.idleTrim = Math.max(s.idleTrim, coast);
  if (s.running && idleZone && pedal < 3) {
    const starting = e.sinceStart < cal.idle.startHoldS;
    const holding = starting && s.rpm > idleTarget;
    // The idle valve starts catching the engine where the overrun fuel comes back (raised on a
    // cold engine), so the returning fuel meets a manifold it can burn in, not deep vacuum.
    const fuelReturnRpm = cal.fuel.dfcoExitRpm + (cal.fuel.dfcoColdRpm ? read1(cal.fuel.dfcoColdRpm, e.sEct) : 0);
    const captureRpm = Math.max(E.IDLE_CAPTURE_RPM, cal.fuel.dfcoEnabled ? fuelReturnRpm + 250 : 0);
    if (holding) { /* hold base air through the flare */ } else if (s.rpm < captureRpm && s.dfco) {
      // Still on the overrun cut: the valve opens to its base air, ready for the fuel coming
      // back, and no further. The speed loop stays out of it — an engine falling a few
      // thousand RPM a second with no fuel is not about to stall, and the damping term
      // read it as one, threw the valve wide, and the returning fuel met so much air that
      // the engine surged back over the cut and chopped in and out of it.
      // How far: the throttle follower holds the air each cycle takes at idle at the speed the
      // engine is turning, so the fuel comes back into a manifold like the idle's — burnable
      // even cold — and not a deep vacuum, nor a surge's worth of air.
      const follower = 100 * scaledOpening(read1(cal.idle.baseAir, e.sEct) / 100, Math.max(1, s.rpm / idleTarget));
      s.idleTrim = clamp(follower, E.IDLE_AIR_MIN_PCT, E.IDLE_AIR_MAX_PCT);
    } else if (s.rpm < captureRpm) {
      const err = idleTarget - s.rpm;
      const gain = err > 0 ? cal.idle.gainUp : cal.idle.gainDown;
      // Damping on the speed change over the last step — the derivative term. (Taken
      // against the step before, not this one: engine speed has not moved yet this step.)
      const damp = (st.rpm - (e.rpmPrev ?? st.rpm)) * cal.idle.damp;
      s.idleTrim = clamp(s.idleTrim + err * gain * (dt / 0.05) - damp, E.IDLE_AIR_MIN_PCT, E.IDLE_AIR_MAX_PCT);
      if (err > cal.idle.antiStallRpm) {
        s.idleTrim = clamp(s.idleTrim + cal.idle.antiStallAir * (dt / 0.05) * E.ANTISTALL_STEP_SHARE, E.IDLE_AIR_MIN_PCT, E.IDLE_AIR_MAX_PCT);
      }
    } else {
      // Coasting down: the ECU does not shut the plate. It lets the revs fall on a manifold in
      // vacuum, but holds the air each cycle takes at a share of idle's, by engine speed, so the
      // manifold never goes deep enough to draw oil past the rings (US 7,757,665, fuel-cut
      // manifold pressure control; the throttle follower of a cable throttle's idle valve).
      s.idleTrim += (coast - s.idleTrim) * cal.idle.bleed * (dt / 0.05);
    }
    // Never less than the base air while starting. The step the engine catches on is
    // still just under the target, and the damping term reads the starter's pull-up as
    // a flare: without this floor it shut the valve in that one step and the hold then
    // held it shut, so a warm restart flared, fell through the target and stalled.
    if (starting) s.idleTrim = Math.max(s.idleTrim, read1(cal.idle.baseAir, e.sEct));
  }
  const idleAir = (s.running ? s.idleTrim : 0) + (aux.ac ? cal.idle.acAirAdd : 0) + (aux.lights ? cal.idle.elecAirAdd : 0);
  e.idleAir = idleAir;
  let effThrottle = clamp(Math.max(e.throttle, idleAir), 0, 100);

  // ---- overrun burble: the "pops and bangs" a tuner writes in on purpose.
  e.liftT = pedal < 3 ? (e.liftT ?? 0) + dt : 0;
  const ig = cal.ignition;
  const burble = !!(ig.burbleEnabled && s.running && !s.cranking && idleZone && pedal < 3
    && e.liftT <= (ig.burbleSeconds ?? 3) && s.rpm > (ig.burbleMinRpm ?? 1800) && s.rpm < (ig.burbleMaxRpm ?? 5500)
    && e.sEct > cal.fuel.dfcoMinEctC);
  e.burble = burble;
  if (burble) effThrottle = Math.max(effThrottle, ig.burbleAirPct ?? 3);

  // ---- overrun fuel cut and rev limiter. Cold, the cut comes in and the fuel comes back at
  // higher speeds (the coolant table every factory fuel cut carries: Toyota US 4,506,638,
  // Honda US 4,434,769), so a cold engine still cuts on the overrun, where a closed throttle
  // holds the manifold so far into vacuum that a fuelled charge will not light, and does not
  // stall as the fuel returns.
  const dfcoCold = cal.fuel.dfcoColdRpm ? read1(cal.fuel.dfcoColdRpm, e.sEct) : 0;
  // The ECU commands its own throttle blade, so it knows the moment the throttle is told to
  // shut, a step before its position sensor reads it: the cut starts with the lift, not
  // one fuelled step into a manifold already in deep vacuum.
  const shutting = idleZone || bladeTarget < cal.idle.tpsIdlePct;
  const dfco = cal.fuel.dfcoEnabled && !burble && s.running && shutting && pedal < 3
    && s.rpm > (s.dfco ? cal.fuel.dfcoExitRpm : cal.fuel.dfcoEnterRpm) + dfcoCold && e.sEct > cal.fuel.dfcoMinEctC;
  s.dfco = dfco;
  let hardCut = limp ? Math.min(P.limpRpm, redline + cal.limiter.offsetRpm) : redline + cal.limiter.offsetRpm;
  if (vvelFault) hardCut = Math.min(hardCut, E.VVEL_FAILSAFE_RPM);
  if (cal.limiter.coldLimitRpm > 0 && e.sEct < cal.limiter.coldBelowC) hardCut = Math.min(hardCut, cal.limiter.coldLimitRpm);
  // Launch control: a second limiter, armed with the clutch in and the throttle pinned.
  const launchArmed = !!(aux.launch && cal.arc.launchEnabled && s.running && pedal > 80);
  if (launchArmed) {
    if (s.rpm >= cal.arc.launchRpm) e.launchCut = true;
    else if (s.rpm < cal.arc.launchRestoreRpm) e.launchCut = false;
  } else e.launchCut = false;
  // Throttle-cut limiter: the blade closes progressively approaching the fuel cut.
  if (cal.limiter.throttleCutRpm > 0 && s.rpm > hardCut - cal.limiter.throttleCutRpm) {
    const f = clamp(1 - (s.rpm - (hardCut - cal.limiter.throttleCutRpm)) / cal.limiter.throttleCutRpm, 0.05, 1);
    effThrottle = Math.min(effThrottle, Math.max(idleAir, e.throttle * f));
  }
  if (s.running) {
    if (s.rpm >= hardCut) s.limiterCut = true;
    else if (s.rpm < hardCut - cal.limiter.restoreBandRpm) s.limiterCut = false;
  } else s.limiterCut = false;
  const softW = cal.limiter.softWindowRpm;
  const soft = softW > 0 ? clamp((s.rpm - (hardCut - softW)) / softW, 0, 1) : 0;
  let cutFrac = 0;
  let cutType = cal.limiter.mode === 'spark' ? 'spark' : 'fuel';
  let limiterRetard = 0;
  if (s.limiterCut) cutFrac = 1;
  else if (soft > 0) {
    if (cal.limiter.mode === 'retard') limiterRetard = E.LIMITER_RETARD_DEG * soft;
    else cutFrac = soft;
  }
  if (launchArmed && e.launchCut) { cutFrac = 1; cutType = 'spark'; }
  if (dfco) { cutFrac = 1; cutType = 'fuel'; }
  if (e.fuelCutProt) { cutFrac = 1; cutType = 'fuel'; }
  s.fuelCut = cutFrac >= 1 && s.running;
  // On the limiter: the gauges read differently there (cut cylinders pump air past the
  // wideband), and the player should be told why. The event-by-event share is added
  // once the step's torque is known, below.
  s.onLimiter = s.running && (s.limiterCut || (soft > 0 && cal.limiter.mode !== 'retard'));
  e.cutType = cutType;
  e.cutQuiet = cutFrac > 0 ? 0 : (e.cutQuiet ?? 1) + dt;

  // ---- COMBUSTION.
  let crankNm = 0;
  let pt = null;
  let log = null;
  if ((s.running || s.cranking) && s.rpm > 100) {
    // The cycle is solved no slower than this: a starter's few hundred RPM is not a cycle speed.
    const rpmC = clamp(s.rpm, s.cranking ? 700 : E.CYCLE_MIN_RPM, redline);
    // Individual throttles open far more area early in the pedal; the idle air has its own valve.
    let aFrac = derived.throttles
      ? Math.max(Math.min(idleAir, effThrottle) / 100, equivalentOpening(Math.min(e.throttle, effThrottle) / 100, derived))
      : effThrottle / 100;
    // At cranking speed the engine barely pumps, so the manifold sits close to
    // atmospheric whatever the throttle is doing. Running, the opening's manifold pressure
    // is where the plate's flow meets what the engine draws at this speed, on its breathing
    // with the cam where the phaser holds it (throttle.js).
    const inletK = chargeTempK(0, mods.intercooler, env);
    // The air warms against the hot manifold on its way in, most of all at idle. The ECU
    // corrects for it from its own coolant and intake sensors.
    const gpsPerL = s.running ? (lastPt?.maf ?? 0) / firingEngine(derived, e.deac?.shut).displacementL : 1e3;
    const heat = chargeHeatScale(inletK - KELVIN_OFFSET, s.coolantC, gpsPerL);
    const heatSensed = chargeHeatScale(e.sIat, e.sEct, gpsPerL);
    // CYLINDER DEACTIVATION (deac.js): whether some cylinders may shut, how far along the change
    // is, and where the blade has to be for the ones that fire. `D` is the engine that fires now.
    let D = derived;
    let deacRetard = 0;
    if (hasDeac(hw.cfg, cal)) {
      const quiet = s.running && pedal >= 3 && cutFrac === 0 && !limp && !launchArmed && !limiterRetard && !e.highDet && e.torqueRetard === 0 && e.boostCutPsi === 0
        && e.extraFuelPct === 0 && !(e.nitrousOnS > 0) && Math.abs(e.aePct) < 5 && e.sinceStart > 2;
      const shutMost = deacCylinders(hw.cfg);
      const airAt = (frac, shut) => {
        const firing = firingEngine(derived, shut);
        const ve = (m) => heat * veOnTheDay(hw.veTruthByPhase, rpmC, m, e.camIn, env);
        const man = solveInduction({
          rpm: rpmC, loadKpa: frac * BARO_KPA, turboOn, boostTargetPsi: e.gateHold ?? 0, targetIsFinal: true, turbine, compressor, veAt: ve, derived: firing,
          intakeKAt: (b) => chargeTempK(b, mods.intercooler, env), lambda: 1, exhaustK: INDUCTION_REF_EXHAUST_K, baroKpa: baro,
          throttle: { boreM: throttleBoreM(derived), coldAirIntake: !!mods.intake }, exhaust: { pipeDiaIn: hw.exhaustDia ?? STOCK_EXHAUST_DIA_IN, mods },
          intakeKAtEff: (b, eta) => chargeTempK(b, mods.intercooler, env, eta),
          ...(hw.blower ? { blower: hw.blower, blowerRatio: hw.blowerRatio } : {}),
        });
        return { mapKpa: man.mapKpa, empKpa: man.empKpa, ve: ve(man.mapKpa), chargeK: chargeTempK(man.boostPsi, mods.intercooler, env) };
      };
      e.deac = stepDeac({
        c: cal.deac, derived, shut: shutMost, st: e.deac, dt, rpm: rpmC, frac: aFrac, stuck: !!faults.deac, airAt, key: Math.round(e.camIn),
        allowed: quiet && deacWindow({ c: cal.deac, rpm: s.rpm, ectC: e.sEct, gear: DYNO_GEAR, active: !!e.deac?.on }),
      });
      D = firingEngine(derived, e.deac.shut);
      aFrac = e.deac.blade;
      if (e.deac.x > 0 && e.deac.x < 1 && lastPt) {
        const now = modelTorqueNm({ derived, shut: e.deac.shut, rpm: rpmC, mapKpa: e.sMap, empKpa: lastPt.emp, ve: heat * veOnTheDay(hw.veTruthByPhase, rpmC, e.sMap, e.camIn, env), chargeK: e.sIat + KELVIN_OFFSET });
        deacRetard = deacRetardDeg(e.deac.wantNm / Math.max(1, now));
      }
    } else e.deac = null;
    const hwNow = D === derived ? hw : { ...hw, derived: D };
    // Variable lift: the pedal asks for air, the tables set lift for it, the motor takes its time
    // getting there, and the blade makes up whatever the valves leave (airPath.js).
    /** @type {{refKpa: number, want: any, blade: number, mapKpa?: number}|null} */
    let air = null;
    if (lifted) {
      const refKpa = refAirKpa(cal.vvt, rpmC);
      const boreM = throttleBoreM(derived);
      const request = s.cranking ? BARO_KPA * E.VVEL_CRANK_LOAD : requestLoadKpa({ throttleFrac: aFrac, refKpa, rpm: rpmC, boreM, displacementL: derived.displacementL });
      const boosted = turboOn || !!hw.blower;
      const want = liftTargets({ vvtCal: cal.vvt, cfg: hw.cfg, rpm: rpmC, loadKpa: boosted ? e.airLoad ?? request : request });
      const to = liftUnderFault(hw.cfg, want.lift, vvelFault);
      const most = (cal.vvt.lift.rateDegS ?? E.VVEL_RATE_DEG_S) * dt;
      e.vvel = e.vvel == null ? to : e.vvel + clamp(to - e.vvel, -most, most);
      e.vvelTarget = want.lift;
      air = { refKpa, want, blade: aFrac };
      if (!boosted && !s.cranking) {
        const at = solveAirState({
          cfg: hw.cfg, breathing: hw.veTruthByPhase, valves: { lift: e.vvel, intakeAdvDeg: allowedAdvance(hw.cfg, e.vvel, e.camIn) },
          requestKpa: request, refKpa, rpm: rpmC, body: { boreM, displacementL: derived.displacementL, coldAirIntake: !!mods.intake },
          env: { ambientK: env.ambientK, baroKpa: BARO_KPA },
        });
        air.blade = at.bladeFrac; air.mapKpa = at.mapKpa;
      }
    } else e.vvel = null;
    // Two sets of cam lobes (lobes.js): the ECU picks one by speed and the pressure it reads.
    e.lobe = hasLobes(hw.cfg, cal.vvt) ? (s.running ? lobeTarget({ vvtCal: cal.vvt, rpm: rpmC, mapKpa: dayKpa(e.sMap), now: e.lobe ?? 1 }) : 1) : null;
    const liftX = e.vvel ?? e.lobe;
    const loadSteady = air?.mapKpa ?? (s.cranking
      ? BARO_KPA * clamp(E.CRANKING_MAP_FRAC - (s.rpm / 1000) * E.CRANKING_MAP_FALL_PER_KRPM, E.CRANKING_MAP_MIN_FRAC, E.CRANKING_MAP_MAX_FRAC)
      : throttledMapKpa({
        throttleFrac: aFrac, boreM: throttleBoreM(derived), coldAirIntake: !!mods.intake, baroKpa: BARO_KPA, inletK,
        engineFlowAt: (m) => (heat * veOnTheDay(hw.veTruthByPhase, rpmC, m, e.camIn, { ambientK: env.ambientK }, liftX) / 100) * (D.displacementL / 1000)
          * ((m * 1000) / (R_AIR * inletK)) * (rpmC / 120),
      }));
    // MANIFOLD FILLING. The plenum is a volume the throttle fills and the engine empties,
    // so its pressure follows a change with a time constant of roughly the plenum's volume
    // over what the engine swallows per second: about a fifth of a second at idle, a few
    // hundredths at high speed. That lag is why an idle controller with too much gain
    // hunts, and why a tip-in reaches the cylinders a few cycles after the throttle.
    const fillTau = (derived.throttles ? E.ITB_VOLUME_TO_DISPLACEMENT : E.PLENUM_TO_DISPLACEMENT) * 120 / Math.max(300, s.rpm) * (derived.displacementL / D.displacementL);
    e.manifold = e.manifold == null ? loadSteady : e.manifold + (loadSteady - e.manifold) * clamp(dt / fillTau, 0, 1);
    const loadKpa = e.manifold;

    // Boost: target, ramp, closed-loop duty, wastegate.
    let target = 0;
    let steps = [];
    if (turboOn) {
      const bt = boostTarget({ cal: cal.boost, baseCurve: boostCurve, rpmAxis: boostCurve.length === CURVE_RPM.length ? CURVE_RPM : RPM, rpm: rpmC, throttlePct: e.sTps, gear: DYNO_GEAR, iatC: e.sIat });
      target = Math.max(0, bt.target - e.boostCutPsi - (e.torqueBoostCut ?? 0) - (limp ? E.BOOST_CUT_ALL_PSI : 0));
      steps = bt.steps;
    }
    e.boostTargetRamped = Math.min(target, e.boostTargetRamped + cal.boost.rampPsiS * dt);
    if (target < e.boostTargetRamped) e.boostTargetRamped = target;
    const sBoost = (e.sMap - baro) / PSI_TO_KPA;
    const base = read2(cal.boost.baseDuty, rpmC, e.boostTargetRamped);
    let duty = base;
    if (cal.boost.mode === 'closed' && turboOn) {
      const err = e.boostTargetRamped - sBoost;
      if (Math.abs(err) < cal.boost.iWindowPsi) e.boostI = clamp(e.boostI + cal.boost.ki * err * dt, -E.BOOST_INTEGRAL_LIMIT_PCT, E.BOOST_INTEGRAL_LIMIT_PCT);
      duty = base + cal.boost.kp * err + e.boostI;
    }
    if (e.boostTargetRamped <= 0.05) { duty = 0; e.boostI = 0; }
    duty = clamp(duty, 0, cal.boost.maxDuty);
    e.boostDuty = duty;
    const tf = clamp(loadKpa / BARO_KPA, 0, 1);
    const gateHold = gateHoldPsi(hw.gate, duty) * (hw.gate?.type === 'pneumatic' ? tf * tf : 1);

    // Cams: target, then the phaser's own dynamics — rate-limited, oil-driven, and
    // locked on its pin until the oil is warm enough to move it predictably.
    const vvt = VVT_OPTS.find((o) => o.id === hw.vvt) ?? VVT_OPTS[0];
    const range = phaserRangeOf(hw.cfg);
    const inT = air ? air.want.intakeAdvDeg : vvt.intake ? clamp(read2(cal.vvt.intakeTarget, rpmC, dayKpa(e.sMap)), 0, range.intake) : 0;
    const exWant = vvt.exhaust ? clamp(read2(cal.vvt.exhaustTarget, rpmC, dayKpa(e.sMap)), 0, range.exhaust) : 0;
    const exT = e.lobe != null ? onLobe(hw.cfg, { intakeAdvDeg: 0, exhaustRetDeg: exWant }, e.lobe).exhaustRetDeg : exWant;
    // Worn bearings bleed oil through their opened clearances: the pump's pressure below
    // its relief valve divides by how much more freely the system leaks.
    const oilKpa = oilPressureKpa(s.rpm, s.oilC, (cond.oilHealth ?? 1) / (wearFx?.oilConductance ?? 1));
    const oilAuth = clamp(oilKpa / E.PHASER_FULL_OIL_KPA, 0, 1);
    const unlocked = s.oilC >= cal.vvt.minOilC && s.running;
    const phase = (pos, tgt, max) => {
      if (!unlocked) return pos + (0 - pos) * clamp(dt * E.PHASER_LOCK_RETURN_PER_S, 0, 1);
      const rate = clamp(cal.vvt.gain * (tgt - pos), -cal.vvt.rateDegS * oilAuth, cal.vvt.rateDegS * oilAuth);
      return clamp(pos + rate * dt, -E.PHASER_OVERTRAVEL_DEG, max + E.PHASER_OVERTRAVEL_DEG);
    };
    e.camIn = phase(e.camIn, inT, range.intake);
    // The valves never meet the pistons: the phaser gives way to the lift (airPath.js).
    if (air) e.camIn = Math.min(e.camIn, allowedAdvance(hw.cfg, e.vvel, range.intake));
    e.camEx = phase(e.camEx, exT, range.exhaust);
    e.camInTarget = inT;

    e.gateHold = gateHold;
    const steady = solveInduction({
      rpm: rpmC, loadKpa, turboOn, boostTargetPsi: gateHold, targetIsFinal: true, turbine, compressor,
      veAt: (m) => heat * veOnTheDay(hw.veTruthByPhase, rpmC, m, e.camIn, env, liftX), derived: D,
      intakeKAt: (b) => chargeTempK(b, mods.intercooler, env),
      // The turbine is priced at the reference full-load exhaust temperature the dyno
      // uses, unless the exhaust is running hotter than that — retarded or afterburning
      // exhaust (a two-step's spark cut) carries more energy to the turbine, which is
      // how anti-lag spools a turbo on the line.
      lambda: 1, exhaustK: Math.max(INDUCTION_REF_EXHAUST_K, e.egtK), baroKpa: baro,
      exhaust: { pipeDiaIn: hw.exhaustDia ?? STOCK_EXHAUST_DIA_IN, mods },
      // The charge heat at the compressor's own efficiency, a turbo's off its map or a blower's.
      intakeKAtEff: (b, eta) => chargeTempK(b, mods.intercooler, env, eta),
      ...(hw.blower ? { blower: hw.blower, blowerRatio: hw.blowerRatio } : {}),
      // Going up, boost comes as fast as the turbine's spare power spins the shaft (turboShaft.js).
      ...(turboOn ? { spool: { boostPsi: s.boostPsi, dtS: dt } } : {}),
    });
    // A supercharger is belted to the crank: no wheel to spool, its boost is there the
    // moment the throttle and the bypass let it through.
    s.boostPsi = hw.blower ? steady.boostPsi
      : !turboOn ? 0 : steady.boostPsi >= s.boostPsi ? steady.boostPsi
        : s.boostPsi + (steady.boostPsi - s.boostPsi) * clamp(dt / Math.max(dt, COEFF.TURBO_DECAY_TAU_S), 0, 1);
    const mapKpa = Math.min(loadKpa * (baro / BARO_KPA), baro) + s.boostPsi * PSI_TO_KPA;
    const sMapPrev = e.sMap;
    mapRd = readSensor({ kind: 'map', value: mapKpa, part: mapPart, scale: mapScale, fault: faults.map, fallback: baro });
    e.sMap = sMapPrev + (mapRd.value - sMapPrev) * f(cal.sensors.mapFilterS);

    // Overboost protection, on the boost the ECU can see.
    if (turboOn && cal.boost.overboostEnabled && sBoost > target + cal.boost.overboostMarginPsi) e.overboostT += dt;
    else e.overboostT = Math.max(0, e.overboostT - dt);
    if (e.overboostT > cal.boost.overboostDelayS) {
      if (cal.boost.overboostAction === 'fuel-cut') e.fuelCutProt = true;
      else e.boostCutPsi = E.BOOST_CUT_ALL_PSI;
    }
    if (pedal < 3) { e.fuelCutProt = e.fuelCutProt && e.overboostT > 0; if (e.boostCutPsi >= E.BOOST_CUT_ALL_PSI && e.overboostT === 0) e.boostCutPsi = 0; }

    // Transient fuelling: acceleration enrichment on the ECU side, wall film on the
    // physical side. The film is fuel that landed on the port wall instead of going into
    // the cylinder; it evaporates back over τ. In steady running the two flows balance
    // and the cylinder gets exactly what was injected.
    const tpsRate = (e.sTps - e.prevTps) / dt;
    e.prevTps = e.sTps;
    const cold = read1(cal.fuel.accelColdMult, e.sEct);
    const injPerCycle = lastPt?.fuelCmd != null && !s.fuelCut ? lastPt.fuelCmd / 1000 : 0;
    const perS = s.rpm / 120;
    const aeWant = tpsRate > 5 ? read1(cal.fuel.accel, tpsRate) * cold : 0;
    const decayed = e.aePct * Math.exp(-dt / Math.max(0.02, cal.fuel.accelDecayS));
    e.aePct = aeWant > 0 ? Math.max(decayed, aeWant) : decayed;
    if (Math.abs(e.aePct) < 0.05) e.aePct = 0;
    // WALL FILM (fuelFilm.js; X-tau, Aquino SAE 810494). The ECU keeps its own account of the
    // film from what it injected, on its own tables, and works out the injection that puts what
    // the air needs into the cylinder: more while the wall is taking fuel up (the throttle
    // opening, the fuel coming back after a cut), less while it gives it back (a lift). The port
    // then does what a port does.
    const portNow = lastPt?.portShare ?? 0;
    const est = ecuFilm(cal.fuel, { ectC: e.sEct, mapKpa: e.sMap, rpm: s.rpm, injection: derived.injection, portShare: portNow });
    const real = portFilm({
      coolantC: s.coolantC, mapKpa, rpm: s.rpm, injection: derived.injection, portShare: portNow,
      ethanol: (hw.ethanolPct ?? 0) / 100, injectorRatio: hw.stockInjectorCc ? hw.injectorCc / hw.stockInjectorCc : 1,
    });
    // Last step's command was sized for last step's air.
    const mapStep = clamp(e.sMap / Math.max(5, e.filmMapPrev ?? e.sMap), 0.25, 4);
    e.filmMapPrev = e.sMap;
    const wanted = (injPerCycle * mapStep * perS) / Math.max(0.05, e.transPrev ?? 1);
    const factor = wanted > 0 && !s.cranking ? rateFor(e.filmEst ?? 0, wanted, est, dt) / wanted : 1;
    // What it takes out on a lift is scaled by the decel enleanment.
    e.filmCompPct = factor < 1 ? Math.max(-95, (factor - 1) * 100 * (cal.fuel.decelEnlean ?? 1)) : Math.min(100, (factor - 1) * 100);
    // The throttle-rate table can only ask for more than the film account does, not on top of it.
    const transPct = Math.max(e.filmCompPct, e.aePct > 0 && e.filmCompPct > -1 ? e.aePct : -95);
    // What the injectors spray for a command, off the last ordinary pulse: one cut right down is
    // too short to judge by.
    if (lastPt?.sprayRatio != null && (e.transPct ?? 0) > -30) e.spray = clamp(lastPt.sprayRatio, 0.1, 10);
    e.transPct = transPct;
    // The film works on the fuel injected THIS step, which is last step's command moved by the
    // change in the transient correction since: its evaporation is a mass, not a share of the
    // command.
    e.transPrev = Math.max(0.05, 1 + transPct / 100);
    const injNow = wanted * e.transPrev;
    e.filmEst = stepFilm(e.filmEst ?? 0, injNow, est, dt).film;
    // The port sees what the injectors really spray, which is the command only where the ECU has
    // their size and dead time right. What the wall gives back is its own mass, not a share of
    // this pulse: it feeds the cylinder even with the injectors all but shut.
    const sprayed = injNow * (e.spray ?? 1);
    const port = stepFilm(e.film, sprayed, real, dt);
    e.film = port.film;
    const wet = injNow > 0 && !s.fuelCut;
    const filmShare = wet ? port.share : s.cranking ? 1 - real.X : 1;
    const wallFuelG = wet ? port.evap / Math.max(1e-6, perS) : 0;
    const filmFactor = wet && sprayed > 0 ? clamp(port.into / sprayed, 0, 10) : filmShare;
    // What reached the cylinder against what the ECU meant to put there, for the log.
    e.filmLog = wet && !s.cranking && e.sinceStart > 2 ? {
      filmMiss: Number((100 * (port.into / (wanted * (e.spray ?? 1)) - 1)).toFixed(1)), filmComp: Number(e.filmCompPct.toFixed(1)), aeTable: Number(e.aePct.toFixed(1)),
      filmXScale: Number((real.X / Math.max(1e-3, est.X)).toFixed(3)), filmTauScale: Number((real.tau / est.tau).toFixed(3)),
    } : null;

    // Knock control: retard in steps on each event heard, recover slowly.
    const idleSpark = s.running && idleZone && pedal < 3 && s.rpm < E.IDLE_SPARK_MAX_RPM
      // Still being pulled up by the start, it takes spark off a flare but adds none: the manifold
      // is full of air there, and advance knocks a hot engine.
      ? clamp((idleTarget - s.rpm) * cal.idle.sparkGain, -cal.idle.sparkLimit, e.sinceStart < cal.idle.startHoldS ? 0 : cal.idle.sparkLimit) : 0;
    const veActual = heat * veOnTheDay(hw.veTruthByPhase, rpmC, mapKpa, e.camIn, env, liftX);
    // What the tables are read by: calculated load off the air meter on a variable-lift engine
    // (airPath.js), the MAP sensor on every other.
    const airLoadKpa = air ? airLoadOf(veActual, mapKpa, air.refKpa, env) : null;
    if (air) e.airLoad = airLoadKpa;
    const sLoad = airLoadKpa ?? e.sMap;
    const crankingPct = s.cranking ? read1(cal.fuel.cranking, e.sEct) : 0;
    // Target lookup delay: a move to a richer target is eased in over the delay; a move
    // leaner is immediate.
    const afrLoad = air ? { mapKpa: airLoadKpa, scale: 1 } : ambientNormalized(e.sMap, baro);
    const afrTable = readEcuTable(tables, 'afr', rpmC, {
      mapKpa: afrLoad.mapKpa,
      airmassG: needsAirmass(tables.layout)
        ? afrLoad.scale * trappedAirGrams({ veActual: readEcuTable(tables, 've', rpmC, { mapKpa: dayKpa(e.sMap) }), mapKpa: e.sMap, chargeK: e.sIat + KELVIN_OFFSET, sweptM3: (derived.displacementL / derived.cyl) / 1000 })
        : 0,
      // On Nissan's load axis (loadAxis.js), the schedule the ECU last worked out: one step old.
      bfsMs: lastPt?.bfs != null ? lastPt.bfs * afrLoad.scale : undefined,
    });
    if (e.afrTargetF == null || cal.fuel.targetDelayS <= 0 || afrTable > e.afrTargetF) e.afrTargetF = afrTable;
    else e.afrTargetF += (afrTable - e.afrTargetF) * clamp(dt / cal.fuel.targetDelayS, 0, 1);
    if (cal.ignition.highDetRetard > 0 && e.knockRetard > cal.ignition.highDetTriggerDeg) { e.highDet = true; e.highDetQuiet = 0; }
    if (e.highDet && e.knockRetard === 0) { e.highDetQuiet = (e.highDetQuiet ?? 0) + dt; if (e.highDetQuiet > E.HIGH_DET_QUIET_S) e.highDet = false; }
    // Nitrous: armed from the cockpit, sprayed inside the controller's window, ramped in
    // real seconds on a progressive controller, and shut off by a lean cut until the
    // driver lifts.
    if (pedal < 3) e.nitrousCut = false;
    let nitrousFrac = 0;
    const armed = aux.nitrous !== false;
    if (hw.nitrous && cal.nitrous && armed && s.running && !e.nitrousCut && s.bottle.massKg > 0) {
      nitrousFrac = nitrousFraction({ ncal: cal.nitrous, rpm: s.rpm, throttlePct: e.sTps, ectC: e.sEct, sinceOnS: e.nitrousOnS ?? 0 });
    }
    e.nitrousOnS = nitrousFrac > 0 ? (e.nitrousOnS ?? 0) + dt : 0;
    const condNow = {
      ...cond, ...(hw.nitrous ? { nitrous: { armed, bottleK: s.bottle.tempK } } : {}),
      ...(learns ? { knockLearn: e.knockLearn } : {}),
    };
    const res = resolveEcuPoint({
      cal, hw: hwNow, cond: condNow, tables, rpm: rpmC, mapKpa, boostPsi: s.boostPsi, veActual,
      cam: camStateOf(hw.cfg, { intakeAdvDeg: e.camIn, exhaustRetDeg: e.camEx }, liftX), empKpa: steady.empKpa, airLoadKpa,
      dyn: {
        sensedMapKpa: e.sMap, sensedTpsPct: e.sTps, sensedIatC: e.sIat, sensedEctC: e.sEct,
        knockRetardDeg: e.knockApplied ?? e.knockRetard, stftPct: s.stft, ltftPct: s.ltft, aePct: e.transPct ?? 0,
        afterStartPct: s.running ? e.afterStartPct : 0, crankingPct, cylinderFuelFactor: filmShare * shotFactor(e, hw.injectorCc, s, D.cyl, dt) * coldFuelBurnable(s.coolantC, s.cranking), wallFuelG: wallFuelG * coldFuelBurnable(s.coolantC, s.cranking), vapourShare: s.cranking ? coldFuelBurnable(s.coolantC, true) : 1, chargeHeat: heatSensed,
        cutFrac, cutType, extraRetardDeg: limiterRetard + e.torqueRetard + deacRetard, extraFuelPct: e.extraFuelPct,
        idleSparkBlend: s.running && !s.cranking && idleZone && pedal < 3
          ? clamp((E.IDLE_SPARK_MAX_RPM - s.rpm) / Math.max(100, E.IDLE_SPARK_MAX_RPM - idleTarget - 200), 0, 1) : 0,
        idleSparkDeg: idleSpark, cranking: s.cranking, decel: pedal < 3 && s.rpm > E.IDLE_SPARK_MAX_RPM && !dfco, burble,
        afrTarget: e.afrTargetF, oilC: s.oilC, highDet: e.highDet, launch: launchArmed, nitrousFrac,
      },
      ...(steady.blower ? { blower: steady.blower } : {}),
      ...(hw.turboOn ? { compressorEff: steady.compressorEff } : {}),
    });
    pt = evaluatePoint(/** @type {any} */ (res.input));
    if (e.deac) pt.cylinders = D.cyl;
    if (turboOn && turbine?.sequential) pt.turbos = turbosOnline(turbine, rpmC);
    e.egtK += (pt.egt + 273.15 - e.egtK) * clamp(dt / E.EGT_FILTER_S, 0, 1);
    // Cranking: the engine turns at a few hundred RPM, not the 700 the cycle is solved
    // at, so friction and pumping are the starter's to overcome; only the combustion
    // that actually lights adds to it.
    crankNm = s.cranking
      ? Math.max(0, (pt.imep * 1e5 * (derived.displacementL / 1000)) / (4 * Math.PI))
      : pt.torque / 0.7376 / DRIVETRAIN_EFF + unevenTorqueNm(pt, derived, s, dt);

    // Knock: what actually happened this step, and whether the sensor heard it.
    // Cylinder by cylinder (liveKnock.js): one reaches its limit before the others.
    const listening = cal.ignition.knockEnabled && s.running && s.rpm >= cal.ignition.knockMinRpm && sLoad >= cal.ignition.knockMinKpa;
    const kn = stepLiveKnock(e.knockCyl, {
      cal, dist: cylinderDistribution(derived, hw.cfg?.configuration), shut: e.deac?.shut ? hw.cfg.deac.cylinders.map((c) => c - 1) : [],
      rpm: s.rpm, mapKpa, dt, listening, marginDeg: pt.margin, limitDeg: pt.threshold, peakBar: pt.peakPressure,
      thresholdV: knockThresholdAt(cal.ignition.knockThreshold, s.rpm, derived), derived, random: () => liveRandom(s),
      limitWith: (airShare, chamberK) => evaluatePoint(/** @type {any} */ ({
        ...res.input, veActualVal: res.input.veActualVal * airShare, ecu: { ...res.input.ecu, chamberOffsetK: (res.input.ecu.chamberOffsetK ?? 0) + chamberK },
      })).threshold,
    });
    e.knockCyl = kn.state;
    // The engine makes the average cylinder's torque and suffers the worst one's knock.
    const actualKnockDeg = kn.unheardMax;
    pt.knockUnheard = Number(actualKnockDeg.toFixed(2));
    // Timing past what this engine tolerates at this instant — as opposed to retard
    // the controller is still giving back after an earlier event, or noise it
    // mistook for knock. That is what makes a timing gauge worth colouring.
    e.knockNow = kn.knocking;
    e.knockRetard = kn.retardMax;
    e.knockApplied = kn.retardMean;
    if (learns && s.running) {
      e.knockLearn = stepKnockLearn(e.knockLearn, { knockRetardDeg: e.knockRetard, rpm: s.rpm, mapKpa: e.sMap, ectC: e.sEct, iatC: e.sIat, dt });
      e.learnDeg = res.sensed.learnDeg;
    }
    if (actualKnockDeg > 0) s.knockCount += actualKnockDeg * dt * E.KNOCK_COUNT_PER_DEG_S;
    e.knockV = kn.volts;

    // Wear: what this step cost each part, at the dyno's own rates per second, plus what
    // only a running engine does to itself. Whoever holds the health takes it off; if it
    // takes a part's last life, the engine fails here and stops making power.
    if (s.running && health) {
      s.wear = liveWear({
        // The first firings after a cut run a little lean while the port walls take up their
        // film again: a cycle or two in a cooled cylinder, not the sustained lean running
        // that melts a crown.
        pt: e.cutQuiet > E.CUT_SETTLE_S ? pt : { ...pt, leanRisk: false, leanBoostBy: 0 }, dt, rpm: s.rpm, oilKpa, healthyOilKpa: oilPressureKpa(s.rpm, s.oilC, 1), coolantC: s.coolantC,
        ratedRpm: derived.bottomEnd?.ratedRpm ?? 0,
        bearingFreeBar: derived.bearingFreeBar ?? COEFF.BEARING_PRESSURE_FREE_BAR,
        bearingWearMult: derived.bearingWearMult ?? 1,
        pointSeconds: SWEEP_STEP_RPM / E.DYNO_SWEEP_RPM_PER_S,
        pullSeconds: (redline - SWEEP_START_RPM) / E.DYNO_SWEEP_RPM_PER_S,
      });
      const gone = failedPart(applyWear(health, s.wear));
      if (gone) {
        s.failure = { part: gone, rpm: Math.round(s.rpm), t: s.elapsed, ...FAILURE_MODES[gone] };
        s.running = false;
        crankNm = 0;
      }
    }

    // Protections that act on the next step.
    const prot = [];
    // Lean protection is disarmed while the ECU itself is cutting fuel: a cut cylinder
    // pumps straight air past the wideband, and that is not a lean mixture.
    if (P.leanEnabled && e.sLambda > P.leanLambda && sLoad > P.leanMinKpa && s.running && cutFrac === 0 && e.cutQuiet > E.CUT_SETTLE_S) e.leanT += dt; else e.leanT = 0;
    if (e.leanT > E.LEAN_CONFIRM_S) {
      prot.push('lean');
      if (P.leanAction === 'fuel-cut') e.fuelCutProt = true;
      else if (P.leanAction === 'torque') e.torqueRetard = Math.min(E.LEAN_RETARD_MAX_DEG, e.torqueRetard + E.LEAN_RETARD_RATE_DEG_S * dt);
      else e.boostCutPsi = Math.max(e.boostCutPsi, P.boostCutPsi);
    }
    // The lean cut judges the mixture the nitrous makes, so it waits for the wideband to read
    // the spray and then for the reading to hold, and stands down in a fuel cut, as the lean
    // protection does.
    if (nitrousFrac > 0 && cal.nitrous.leanCutEnabled && cutFrac === 0 && e.cutQuiet > E.CUT_SETTLE_S && e.sLambda > cal.nitrous.leanCutLambda) e.nitrousLeanT = (e.nitrousLeanT ?? 0) + dt;
    else e.nitrousLeanT = 0;
    if (e.nitrousLeanT > E.LEAN_CONFIRM_S) {
      prot.push('nitrous lean');
      e.nitrousCut = true;
    }
    if (P.egtEnabled && pt.egt > P.egtLimitC) { prot.push('egt'); e.extraFuelPct = Math.min(P.egtEnrichMaxPct, e.extraFuelPct + E.EGT_ENRICH_RATE_PCT_S * dt); } else e.extraFuelPct = Math.max(0, e.extraFuelPct - E.EGT_ENRICH_DECAY_PCT_S * dt);
    if (P.iatEnabled && e.sIat > P.iatLimitC) prot.push('iat');
    // Both act by cutting boost, which only a turbo's wastegate can do — as on the dyno, a
    // supercharged or naturally aspirated engine is left to knock control and the limits.
    if (turboOn && P.knockEnabled && e.knockRetard > P.knockRetardDeg) { prot.push('knock'); e.boostCutPsi = Math.max(e.boostCutPsi, P.knockBoostCutPsi); }
    if (turboOn && P.dutyEnabled && busiestBank(pt).duty > P.dutyLimitPct) { prot.push('duty'); e.boostCutPsi = Math.max(e.boostCutPsi, P.boostCutPsi); }
    const rail = res.sensed.rail;
    e.railKpa = rail.railGaugeKpa;
    if (P.fuelPressEnabled && rail.deltaKpa < P.fuelMinDeltaKpa && s.running) { prot.push('fuel pressure'); e.limp = e.limp ?? 'Low fuel pressure'; }
    // The high-pressure rail lost: boost comes out, or the throttle limp closes on an engine with none.
    if (P.fuelPressEnabled && pt.hpfpLimited && pt.hpRail < RAIL_TRIP_SHARE * pt.hpTarget && s.running) {
      prot.push('fuel pressure');
      if (turboOn) e.boostCutPsi = Math.max(e.boostCutPsi, P.boostCutPsi); else e.limp = e.limp ?? 'Low fuel pressure';
    }
    e.oilKpa = oilKpa;
    // On the sensor's word, not the pump's: with its signal gone the ECU cannot tell a dry sump
    // from a broken wire, so the protection stands down and the fault code says so.
    if (P.oilEnabled && s.running && !oilRd.fault && oilRd.value < read1(P.oilMinKpa, s.rpm)) e.oilT += dt; else e.oilT = 0;
    if (e.oilT > E.OIL_CONFIRM_S) { prot.push('oil pressure'); e.fuelCutProt = true; }
    const limitNm = Math.min(read1(cal.torque.limitByRpm, s.rpm), read1(cal.torque.limitByGear, DYNO_GEAR));
    if (crankNm > limitNm) {
      prot.push('torque');
      e.torqueRetard = Math.min(E.TORQUE_RETARD_MAX_DEG, e.torqueRetard + E.TORQUE_RETARD_RATE_DEG_S * dt);
    } else if (e.leanT === 0) e.torqueRetard = Math.max(0, e.torqueRetard - E.TORQUE_RETARD_RECOVER_DEG_S * dt);
    // Spark answers first because it can act on the next cylinder; on an engine computer that
    // manages torque with boost, the wastegate then takes over and the spark comes back. Held on
    // spark alone, a stock B58 sat at 180 kPa and -5 degrees where its own dyno pull runs 145 and 15.
    if (turboOn && cal.torque.method === 'boost') {
      const cut = e.torqueBoostCut ?? 0;
      const slack = 1 - crankNm / limitNm;
      if (pedal < 3) e.torqueBoostCut = 0;
      else if (slack < 0 || e.torqueRetard > 0) e.torqueBoostCut = Math.min(E.BOOST_CUT_STACK_MAX_PSI, cut + E.TORQUE_BOOST_CUT_PSI_S * dt);
      else if (slack > E.TORQUE_BOOST_SLACK) e.torqueBoostCut = Math.max(0, cut - E.TORQUE_BOOST_RECOVER_PSI_S * dt);
    }
    if (pedal < 3 && e.boostCutPsi > 0 && e.boostCutPsi < E.BOOST_CUT_ALL_PSI) e.boostCutPsi = 0;
    if (e.limp) prot.push('limp');
    if (soft > 0 || s.limiterCut) prot.push('limiter');
    if (e.launchCut) prot.push('launch');
    if (e.highDet) prot.push('high-det');
    e.protect = prot;

    e.injOpen = pt.injOpen ?? 0;
    log = {
      ...(air ? { airLoad: airLoadKpa, ecuLoad: pt.ecuLoad, blade: air.blade * 100 } : {}),
      map: pt.map, boost: s.boostPsi, boostTarget: e.boostTargetRamped, boostWanted: steps.length ? target + e.boostCutPsi : 0, wgDuty: duty, lambda: pt.lambdaExhaust ?? pt.lambda,
      lambdaTarget: res.input.afrCommanded / 14.7, veTable: res.breakdown.ve[0].value, mafPct: pt.trimPct ?? 0, pw: pt.pw, injOpen: pt.injOpen ?? 0, injOpenCmd: pt.injOpenCmd ?? 0, duty: pt.duty, portPw: pt.portPw ?? 0, portDuty: pt.portDuty ?? 0, deadTime: pt.deadTime, railDp: pt.railDp,
      ...(pt.hpRail != null ? { hpRail: pt.hpRail, hpTarget: pt.hpTarget, hpfpPct: pt.hpfpPct, hpfpOut: pt.hpfpLimited } : {}),
      timing: pt.timing, egt: pt.egt, misfire: pt.misfire, afterfire: pt.afterfire ?? 0, filmFactor: filmFactor * 100, bfs: pt.bfs,
      torque: crankNm, breakdown: res.breakdown, boostSteps: steps, closedLoopRegion: res.sensed.closedLoopRegion,
      ...(res.sensed.meter ? { meter: meterChannels(res.sensed.meter) } : {}),
    };
  }

  // ---- ROTATIONAL DYNAMICS.
  const inertia = E.INERTIA_BASE + E.INERTIA_PER_L * derived.displacementL;
  const starterNm = s.cranking ? E.STARTER_STALL_NM * clamp(1 - s.rpm / E.STARTER_FREE_RPM, 0, 1) : 0;
  const crankDrag = s.cranking
    ? ((derived.displacementL / 1000) * (E.CRANKING_FMEP_PA + (pt ? (BARO_KPA - pt.map) * 1000 : 0))) / (4 * Math.PI)
    : 0;
  const acNm = s.running && aux.ac ? E.AC_NM : 0;
  const carNm = s.running ? carDragNm(derived) : 0;
  const netNm = crankNm + starterNm - crankDrag - altNm - acNm - carNm - (s.running ? input.load : 0);
  // A real limiter decides on every firing event, which holds the engine at the cut. This
  // model steps twenty times a second, and a free-revving engine can gain several hundred
  // RPM in one step, so deciding only when the speed has crossed the line lets it sail
  // far past it. Instead: if this step's torque would carry the engine past the cut, cut
  // the share of events that lands it on the line — the per-event limiter, averaged over
  // the step.
  let netNmNow = netNm;
  if (s.running && !s.limiterCut && crankNm > 0 && hardCut > 0) {
    const toCutRadS = (hardCut - s.rpm) * 2 * Math.PI / 60;
    const allowedNet = (toCutRadS * inertia) / dt;
    if (netNm > allowedNet) {
      const share = clamp((netNm - Math.max(allowedNet, netNm - crankNm)) / crankNm, 0, 1);
      netNmNow = netNm - crankNm * share;
      crankNm *= 1 - share;
      e.limiterShare = share;
      s.onLimiter = true;
    } else e.limiterShare = 0;
  }
  s.omega = Math.max(0, s.omega + (netNmNow / inertia) * dt);
  s.rpm = s.omega * 60 / (2 * Math.PI);
  if (!s.running && !s.cranking) s.rpm = Math.max(0, s.rpm - 900 * dt);
  s.omega = s.rpm * 2 * Math.PI / 60;

  // ---- THERMAL. The thermostat and fan hold coolant at 95 °C unless the fan has failed.
  const coolCap = faults.fan === 'failed' ? E.COOLANT_FAN_FAILED_C : cal.protect.fanOnC;
  if (s.running) {
    const heatIn = 0.9 + (Math.max(0, crankNm) / 200) * 3.2;
    s.coolantC = Math.min(coolCap, s.coolantC + heatIn * dt * (s.coolantC < 88 || faults.fan === 'failed' ? 1 : 0.15));
    s.oilC = Math.min(E.OIL_MAX_C, s.oilC + heatIn * dt * 0.7);
  } else {
    // Standing, it cools to the day's air; the shop itself is never kept above 20 °C.
    const standC = Math.min(20, env.ambientK - KELVIN_OFFSET);
    s.coolantC = Math.max(standC, s.coolantC - 0.35 * dt);
    s.oilC = Math.max(standC, s.oilC - 0.3 * dt);
  }

  // ---- CLOSED-LOOP TRIMS, on the wideband as the ECU reads it.
  const lambdaTarget = log ? log.lambdaTarget : 1;
  e.targetNow = lambdaTarget;
  // After a fuel cut the pipe is still full of the air it pumped: wait for it to pass, or the
  // trims would answer it as a lean mixture.
  const o2LagS = E.O2_SENSOR_TAU_S + cal.sensors.widebandFilterS;
  const pipeClear = e.cutQuiet > o2.delayS + 3 * o2LagS;
  // The overrun burble is fuel burnt on purpose where a sensor cannot judge it, so the trims
  // stand down for it as they do for a cut.
  const closedLoop = !!(s.running && pt && log?.closedLoopRegion && !dfco && !burble && Math.abs(e.aePct) < 1 && e.sinceStart > 2 && cutFrac === 0 && pipeClear);
  if (closedLoop) {
    const trim = stepShortTrim(e.stftI ?? s.stft, { errPct: (e.sLambda / Math.max(0.5, e.o2Target) - 1) * 100, dt, fuel: cal.fuel });
    e.stftI = trim.integral;
    s.stft = trim.stft;
    // Long-term learning waits for the engine to be on its base fuelling: while an
    // enrichment the ECU added on purpose is still fading (after-start, warm-up), the
    // short-term trim fights it, and learning that would store a correction the tune
    // does not need.
    const enriching = e.afterStartPct > 0.5 || read1(cal.fuel.warmup, e.sEct) > 0.5;
    if (!enriching) s.ltft = clamp(s.ltft + e.stftI * cal.fuel.ltftRate * (dt / 0.05), -cal.fuel.ltftLimit, cal.fuel.ltftLimit);
  } else if (s.running) {
    // Open loop, the short-term trim fades away.
    e.stftI = (e.stftI ?? s.stft) * Math.pow(0.94, dt / 0.05);
    s.stft = e.stftI;
  }

  // ---- DISPLAY SENSORS (the gauges), as the ECU-less model shows them.
  readSpeedAndAirflow(s, pt, dt, e.vvel != null ? Math.max(0, camStateOf(hw.cfg, { intakeAdvDeg: 0, exhaustRetDeg: 0 }, e.vvel).overlapDeg + e.camIn + e.camEx) : (derived.overlapDeg || 0) + e.camIn + e.camEx);
  s.sensedMap = e.sMap;
  s.sensedIat = e.sIat;
  s.sensedLambda = e.sLambda;
  s.sensedCoolant = e.sEct;
  s.live = pt;
  s.effThrottle = effThrottle;
  // What this step sprayed leaves the bottle, and boils off part of what stays.
  if (s.bottle) {
    s.bottle = {
      ...s.bottle,
      ...stepBottle(s.bottle, ((pt?.nitrousLbMin ?? 0) * 0.45359237 / 60) * dt, dt, {
        heater: !!hw.nitrous.heater, setK: E.N2O_HEATER_SET_K, ambientK: env.ambientK,
      }),
    };
  }
  s.closedLoop = closedLoop;

  // ---- LOG.
  const row = {
    // What Correct VE from logs sorts a row by: it learns nothing from a dead engine or a protection.
    running: s.running, protect: e.protect,
    t: Number(s.elapsed.toFixed(2)), rpm: Math.round(s.rpm), pedal: Math.round(pedal), throttle: Number(e.throttle.toFixed(1)),
    tps: Number(e.sTps.toFixed(1)), sMap: Math.round(e.sMap),
    ...(cal.config.airModel === 'alphan' ? { ecuLoad: Number((clamp(e.sTps, 0, 100) / 100 * BARO_KPA).toFixed(1)) }
      // At altitude the VE table is read by another pressure than the sensor's: Correct VE from
      // logs has to sort the row by it, or the correction lands in the wrong cells.
      : e.vvel == null && baro < BARO_KPA ? { ecuLoad: Number(dayKpa(e.sMap).toFixed(1)) } : {}),
    ...(e.vvel != null ? {
      vvel: Number(e.vvel.toFixed(1)), vvelTarget: Number((e.vvelTarget ?? 0).toFixed(1)), vvelLift: Number(liftStateAt(hw.cfg, e.vvel).liftMm.toFixed(2)),
      ...(log ? { airLoad: Number(log.airLoad.toFixed(1)), ecuLoad: log.ecuLoad, blade: Number(log.blade.toFixed(1)) } : {}),
    } : {}),
    ...(turboOn && turbine?.sequential ? { turbos: turbosOnline(turbine, s.rpm) } : {}),
    ...(e.deac ? { cylinders: (derived.cyl - e.deac.shut), blade: Number(((e.deac.blade ?? 0) * 100).toFixed(1)) } : {}),
    ...(e.lobe != null ? { lobe: e.lobe + 1, ...(hw.cfg.lift.steps[0].liftMm !== hw.cfg.lift.steps[1].liftMm ? { vvelLift: hw.cfg.lift.steps[e.lobe].liftMm } : {}) } : {}),
    stft: Number(s.stft.toFixed(1)), ltft: Number(s.ltft.toFixed(1)),
    // How old the gas the sensor reads is, and the lag it and its filter add: to pair a reading
    // with the point that made it, look back by both. `o2Target` is the target that gas was made to.
    o2DelayS: Number(seen.ageS.toFixed(3)), o2LagS: Number(o2LagS.toFixed(3)), o2Target: Number(e.o2Target.toFixed(3)), closedLoop,
    ...cylinderChannels(e.knockCyl),
    // The wall film's part in the mixture, and how far the ECU's film tables are from the port (transientAdvice).
    filmMiss: 0, ...(log ? e.filmLog : null),
    ae: Number((e.transPct ?? 0).toFixed(1)), warm: Number(read1(cal.fuel.warmup, e.sEct).toFixed(1)), knockRetard: Number(e.knockRetard.toFixed(1)), knockV: Number((e.knockV ?? 0).toFixed(3)),
    camIn: Number(e.camIn.toFixed(1)), camInTarget: Number((e.camInTarget ?? 0).toFixed(1)), camEx: Number(e.camEx.toFixed(1)),
    idleTarget: Math.round(e.idleTarget ?? 0), idleAir: Number((e.idleAir ?? 0).toFixed(1)), iat: Math.round(e.sIat), ect: Math.round(e.sEct),
    oil: Math.round(e.oilKpa), volts: Number(e.volts.toFixed(2)), sLambda: Number(e.sLambda.toFixed(3)), cut: Math.round(cutFrac * 100),
    map: log ? Math.round(log.map) : Math.round(baro), boost: log ? Number(log.boost.toFixed(1)) : 0,
    boostTarget: log ? Number(log.boostTarget.toFixed(1)) : 0, wgDuty: log ? Number(log.wgDuty.toFixed(1)) : 0,
    // A cut cylinder passes air, which reads as an infinitely lean mixture; the log
    // clamps it where a wideband's own range ends so the trace stays readable.
    lambda: log ? Number(Math.min(2, log.lambda).toFixed(3)) : 0, lambdaTarget: log ? Number(log.lambdaTarget.toFixed(3)) : 0,
    pw: log ? log.pw : 0, injOpen: log ? log.injOpen : 0, injOpenCmd: log ? log.injOpenCmd : 0, duty: log ? log.duty : 0, portPw: log ? log.portPw : 0, portDuty: log ? log.portDuty : 0, deadTime: log ? log.deadTime : 0, railDp: log ? log.railDp : 0,
    ...(hw.directPump ? { hpRail: log?.hpRail ?? 0, hpTarget: log?.hpTarget ?? 0, hpfpPct: log?.hpfpPct ?? 0, ...(log?.hpfpOut ? { hpfpOut: true } : {}) } : {}),
    ...(learns ? { knockLearn: Number((e.knockLearn * 100).toFixed(1)), learnDeg: Number((e.learnDeg ?? 0).toFixed(1)) } : {}),
    timing: log ? log.timing : 0, egt: log ? log.egt : 0, misfire: log ? log.misfire : 0,
    // Share of the charge lighting in the exhaust (point.js): the pops, and their heat.
    afterfire: log ? log.afterfire : 0, pops: log ? Math.round(log.afterfire * 100) : 0, burble: e.burble ? 1 : 0,
    filmFactor: log ? Math.round(log.filmFactor) : 100, torque: Math.round(crankNm),
    bfs: log ? log.bfs : 0, knockCount: Math.round(s.knockCount), highDet: e.highDet ? 1 : 0, launch: launchArmed ? 1 : 0,
    nitrous: pt?.nitrousLbMin ?? 0, bottle: s.bottle && s.bottle.massKg > 0 ? Math.round(bottlePressurePsi(s.bottle.tempK)) : 0,
    blowerRpm: pt?.blowerRpm ?? 0,
    // The VE table's value where the ECU looked it up, so a log can say what the table
    // should have held there — even after the table has changed since.
    veTable: log ? Number(log.veTable.toFixed(2)) : 0,
    // The MAF's error the ECU applied to that fuel, so a VE correction can leave it out.
    mafPct: log ? Number(log.mafPct.toFixed(2)) : 0,
    ...(hw.airMeter ? { ...(log?.meter ?? { mafSig: hw.airMeter.fitted.table.x[0], mafRead: 0 }), mafScalar: hw.mafScalar } : {}),
  };
  // ---- DIAGNOSTICS. The wires are watched whenever the key is on; the rest needs a running engine.
  e.dtc = stepFaultCodes(e.dtc ?? makeDtcState(), {
    dt, row, started: s.running && !wasRunning,
    failing: [
      circuitCode('tps', tps), circuitCode('map', mapRd), circuitCode('maf', mafRd), circuitCode('iat', iatRd), circuitCode('ect', ectRd),
      circuitCode('wideband', wbRd), circuitCode('fuelPressure', fuelRd), circuitCode('oilPressure', oilRd),
      vvelFault && (vvelFault === 'sensor' ? 'P1089' : 'P1091'),
      e.deac?.tried && 'P3400',
      ...(s.running && log ? failingTests({
        cal, protect: e.protect, closedLoop, row, hardCutRpm: redline + cal.limiter.offsetRpm, boostWanted: log.boostWanted, turboOn,
      }) : []),
    ].filter(Boolean),
  });
  e.log = [...(st.ecu?.log ?? []), row].slice(-LOG_LENGTH);
  e.breakdown = log?.breakdown ?? null;
  e.boostSteps = log?.boostSteps ?? null;
  return s;
}
