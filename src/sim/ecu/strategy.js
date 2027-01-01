/**
 * The engine management's decisions at one operating point.
 *
 * `resolveEcuPoint` is the ECU: it reads its sensors, looks up its tables at the load it
 * THINKS it is at, stacks every correction on top, and hands `evaluatePoint` the
 * commanded spark, commanded fuel and everything it believes along the way. It never
 * sees a true value it would not have a sensor for.
 *
 * `ecuSteadyPoint` is a settled operating point on the dyno: the boost controller, the
 * cam phasers and the knock controller have all had as long as they need, the trims have
 * converged, and any protection that would trip has tripped. It iterates, because a
 * protection changes the point that tripped it.
 *
 * Every correction lands in a breakdown — base value, each correction in the order the
 * ECU applies it, final value — so the UI can show a tuner exactly where a number came
 * from.
 */

import { pointWear } from '../damage.js';
import { throttleBoreM } from '../throttle.js';
import { BARO_KPA, DRIVETRAIN_EFF, KELVIN_OFFSET, NM_PER_LBFT, PSI_TO_KPA } from '../constants.js';
import { trappedAirGrams } from '../cycle.js';
import { OCTANE_OPTS, STOCK_EXHAUST_DIA_IN, bankCount, turbosOnline } from '../hardware.js';
import { needsAirmass, readEcuTable } from '../layouts.js';
import { bfsAxisOf, bfsMsPerG, loadShift } from './loadAxis.js';
import { pedalLoad } from './pedalRequest.js';
import { N2O_AIR_EQUIV } from '../nitrous.js';
import { clamp } from '../math.js';
import { busiestBank, evaluatePoint } from '../point.js';
import { CURVE_RPM, RPM } from '../tables.js';
import { chargeHeatEff, chargeTempK, INDUCTION_REF_EXHAUST_K } from '../thermo.js';
import { solveInduction } from '../turbo.js';
import { boostTarget, steadyGate } from './boost.js';
import { DYNO_GEAR, portShareAt } from './calibration.js';
import { ECU_COEFF as E } from './ecuCoefficients.js';
import {
  COIL_OPTS, coilOutput, fuelRail, INJECTOR_RATED_DP_KPA, injectorFlowScale,
  oilPressureKpa,
} from './ecuHardware.js';
import { airLoadOf, airStateAtLoad, hasLiftControl, liftTargets, liftUnderFault, refAirKpa, requestLoadKpa, solveAirState } from './airPath.js';
import { read1, read2 } from './ecuTables.js';
import { camStateOf, liftStateAt } from '../lift.js';
import { deacCylinders, firingEngine } from '../deactivation.js';
import { deacThrottle, deacWindow, hasDeac } from './deac.js';
import { hasLobes, lobeCorrection, lobeTarget, onLobe } from './lobes.js';
import { blendFuel } from './fuelBlend.js';
import { fuelErrorsAt } from './fuelCauses.js';
import { adderAt, deadTimeOf, injectorDeadTimeMs, injectorShortPulse } from './injectorData.js';
import { RAIL_TRIP_SHARE } from './highPressurePump.js';
import { knockLearnActive, knockLearnDeg } from './knockLearn.js';
import { knockDetection, knockEar, knockThresholdAt } from './knockSensor.js';
import { readAirMeter } from './mafSensor.js';
import { nitrousDelivery, nitrousFraction } from './nitrousControl.js';
import { LIMP_SENSORS, deadSensors, readSensor } from './sensors.js';
import { ambientNormalized, ambientVeScale, camTargets, burnedOnTheDay, valveLossAtPhase, veOnTheDay } from './vvt.js';


/**
 * Everything physical the ECU is attached to, gathered once per pull.
 *
 * @typedef {object} EcuHardware
 * @property {object} fuel the fuel actually in the tank
 * @property {number} [ethanolPct] ethanol content of that fuel, for a flex sensor
 * @property {boolean} [flexTank] the tank holds a flex blend rather than one pump fuel
 * @property {{regulator: string, basePressureKpa: number, pumpIdx: number}} fuelSystem
 * @property {{map: string, wideband: string, iat: string, ect: string, flex: boolean, maf?: string}} sensorHw
 * @property {{type: string, springPsi: number}} gate
 * @property {{ringLeakFrac: number, cylLossFrac: number, deadFrac: number, oilConductance?: number}|null} [wear] the
 *   engine's worn parts (damage.js `wearEffects`)
 * @property {ReturnType<typeof import('./mafSensor.js').airMeterHw>} [airMeter] the air meter fitted, where the build has one modelled
 * @property {string} vvt VVT hardware id
 * @property {string} coil coil id
 * @property {number} plugGapMm
 * @property {number} injectorCc
 * @property {number} ecuInjectorCc the injector flow the ECU works with, its K applied (loadAxis.js)
 * @property {string|null} [factoryPedalId] the factory engine whose own pedal table it left with
 * @property {boolean} [nissanK] a 350Z, G35 or 370Z's computer, with a K fuel multiplier
 * @property {{injectorCc: number, ecuInjectorCc: number}|null} [portKit] a port injection kit
 *   staged over direct injection, when one is fitted
 * @property {import('./highPressurePump.js').DirectPump} [directPump] a direct-injected engine's
 *   high-pressure pump
 * @property {object} mods
 * @property {boolean} turboOn
 * @property {number[]} boostCurve
 * @property {object|null} turbine
 * @property {object} compressor
 * @property {object} derived
 * @property {number} mafScalar
 * @property {number} mafErrorBase
 * @property {number[][][]} veTruthByPhase hardware VE at each intake phase of `phaseSamplesOf`
 * @property {object} [cfg] the engine config, for the cylinder layout
 * @property {object|null} [blower] a supercharger (a BLOWER_OPTS entry), instead of a turbo
 * @property {number|null} [exhaustDia] the exhaust pipe fitted, inches (its pressure drop, breathing.js)
 * @property {number} [blowerRatio] crank pulley ÷ blower pulley
 * @property {{kit: 'wet'|'dry', shotHp: number, heater?: boolean, bottleLb?: number}|null} [nitrous]
 *   a nitrous kit
 * @property {boolean} [gmKnockLearn] a GM Gen III computer, with two spark tables (knockLearn.js)
 */

/**
 * The conditions around the engine.
 * @typedef {object} EcuConditions
 * @property {{ambientK: number, baroKpa: number}} env
 * @property {number} ectC
 * @property {number} oilC
 * @property {number} volts
 * @property {number} gear
 * @property {Record<string, string>} [faults]
 * @property {number} [pumpHealth]
 * @property {number} [oilHealth]
 * @property {{armed: boolean, bottleK: number, setK?: number}} [nitrous] a nitrous kit's arming
 *   switch and the bottle's temperature, which sets its pressure
 * @property {number} [knockLearn] how far a GM computer has learned toward its low-octane
 *   table, 0 to 1; a pull without it runs the main table alone
 */

// A manifold pressure is read against the mixture table as a factory ECU's "normalized load"
// does: as a share of the outside air, so a wide-open throttle is wide open at any altitude.
export { ambientNormalized } from './vvt.js';

/**
 * The fuel the ECU believes is in the tank.
 * @param {object} cal
 * @param {EcuHardware} hw
 * @param {number|null} sensedEthanol
 */
export function ecuFuelBelief(cal, hw, sensedEthanol) {
  if (cal.config.flexEnabled && hw.sensorHw?.flex && sensedEthanol != null) {
    return blendFuel(sensedEthanol);
  }
  if (cal.config.stoichMode === 'gasoline') return OCTANE_OPTS[1];
  if (cal.config.stoichMode === 'e85') return OCTANE_OPTS[3];
  // "Matches tank" means the ECU was calibrated for the fuel that goes in. A pump fuel is
  // one known fuel; a flex tank is whatever blend the last fills left, which only an
  // ethanol sensor can report — without one the ECU fuels it as the gasoline it was
  // calibrated on.
  if (hw.flexTank) return OCTANE_OPTS[1];
  return hw.fuel;
}

/**
 * How the cylinders of this engine share the manifold's air and heat.
 *
 * Runners do not flow identically: the charge's momentum piles up at the far end of a
 * plenum and the cylinders nearest the inlet are shadowed, a spread of a few percent.
 * The cylinders in the middle of a bank are surrounded by hot neighbours on both sides
 * and run a hotter chamber than the ends. Fixed by the architecture, not by the tune —
 * which is why per-cylinder trims exist.
 *
 * @param {{cyl: number}} derived
 * @param {string} [configuration]
 * @returns {{air: number, chamberK: number, bank: number, x: number}[]} `x` is where it sits
 *   along its bank, -1 to 1
 */
export function cylinderDistribution(derived, configuration) {
  const n = derived.cyl;
  const banks = bankCount(configuration ?? 'I4');
  const perBank = n / banks;
  const out = [];
  for (let i = 0; i < n; i++) {
    const bank = banks === 2 ? i % 2 : 0;
    const pos = banks === 2 ? Math.floor(i / 2) : i;
    const x = perBank > 1 ? (pos / (perBank - 1)) * 2 - 1 : 0;
    out.push({ x, bank });
  }
  const meanSq = out.reduce((s, c) => s + c.x * c.x, 0) / n;
  return out.map((c) => ({
    air: 1 + E.CYL_AIR_END_GAIN * (c.x * c.x - meanSq) - E.CYL_AIR_SKEW * c.x,
    chamberK: E.CYL_CHAMBER_MID_K * ((1 - c.x * c.x) - (1 - meanSq)),
    bank: c.bank,
    x: c.x,
  }));
}

/**
 * One operating point, as the ECU sees and commands it.
 *
 * @param {object} input
 * @param {object} input.cal the calibration
 * @param {EcuHardware} input.hw
 * @param {EcuConditions} input.cond
 * @param {{ve: number[][], timing: number[][], afr: number[][], layout?: import('../layouts.js').Layout|null}} input.tables
 * @param {number} input.rpm
 * @param {number} input.mapKpa true manifold pressure
 * @param {number} input.boostPsi
 * @param {number} input.veActual true filling here, percent
 * @param {{intakeAdvDeg: number, exhaustRetDeg: number, lift?: number}} input.cam actual cam positions
 * @param {number|null} [input.airLoadKpa] true calculated load, on an engine whose valve lift meters the air
 * @param {number} [input.empKpa]
 * @param {object} [input.dyn] the live controllers' states and any protection overrides
 * @param {number} [input.cylIdx] which cylinder, when solving them separately
 * @param {ReturnType<typeof import('../blower.js').solveBlower>} [input.blower] a
 *   supercharger's state at this point: its efficiency sets the charge the IAT sensor reads
 * @param {number|null} [input.compressorEff] a turbo compressor's efficiency at this point, off its map
 * @returns {{input: object, sensed: object, breakdown: object}}
 */
export function resolveEcuPoint({
  cal, hw, cond, tables, rpm, mapKpa, boostPsi, veActual, cam, empKpa, airLoadKpa = null, dyn = {}, cylIdx, blower = null, compressorEff = null,
}) {
  const env = cond.env;
  const faults = /** @type {Record<string, any>} */ (cond.faults ?? {});
  const chargeK = chargeTempK(boostPsi, hw.mods.intercooler, env, chargeHeatEff({ blower, boostPsi, compressorEff }));

  // A dead air meter leaves the ECU its pressure sensor and VE table: speed-density, whatever
  // strategy it was set to (alpha-N never used the meter).
  const deadMeter = (faults.maf === 'open' || faults.maf === 'short') && cal.config.airModel !== 'alphan';
  const airModel = deadMeter ? 'sd' : cal.config.airModel;

  // ---- SENSORS. The ECU knows nothing it cannot measure.
  const mapPart = hw.sensorHw?.map ?? '3bar';
  const mapScale = cal.sensors.map === 'auto' ? mapPart : cal.sensors.map;
  const mapRead = dyn.sensedMapKpa != null
    ? { value: dyn.sensedMapKpa, fault: false }
    : readSensor({ kind: 'map', value: mapKpa, part: mapPart, scale: mapScale, fault: faults.map, fallback: env.baroKpa });
  const sMap = mapRead.value;
  const iatRead = dyn.sensedIatC != null
    ? { value: dyn.sensedIatC, fault: false }
    : readSensor({ kind: 'iat', value: chargeK - KELVIN_OFFSET, part: hw.sensorHw?.iat ?? 'bosch', scale: cal.sensors.iat, fault: faults.iat, fallback: 40 });
  const sIatC = iatRead.value;
  const ectRead = dyn.sensedEctC != null
    ? { value: dyn.sensedEctC, fault: false }
    : readSensor({ kind: 'ect', value: cond.ectC, part: hw.sensorHw?.ect ?? 'bosch', scale: cal.sensors.ect, fault: faults.ect, fallback: 90 });
  const sEctC = ectRead.value;
  const sEthanol = hw.sensorHw?.flex ? (hw.ethanolPct ?? 0) : null;
  const sensorFault = !!(mapRead.fault || iatRead.fault || ectRead.fault);

  // ---- WHAT THE ECU THINKS IS IN THE TANK.
  const ecuFuel = ecuFuelBelief(cal, hw, sEthanol);

  // ---- NITROUS: the dose the controller is passing, and what the kit brings with it.
  const ncal = cal.nitrous;
  const nFrac = hw.nitrous && ncal ? (dyn.nitrousFrac ?? 0) : 0;
  const nitrous = nFrac > 0
    ? nitrousDelivery({
      kit: hw.nitrous, frac: nFrac, bottleK: cond.nitrous?.bottleK ?? env.ambientK, mapKpa,
      baroKpa: env.baroKpa, fuel: hw.fuel, dryFuelPct: ncal.dryFuelPct, fuelTrimPct: ncal.fuelTrimPct ?? 0,
    })
    : null;

  // ---- BASE TABLES, read at the load the ECU believes: manifold pressure, or (on a
  // layout that reads spark by air per cylinder, layouts.js) the air its own VE table
  // and sensors work out.
  //
  // ALPHA-N reads all three by THROTTLE instead: the opening, as a share of the outside
  // air's pressure, on the same load rows a pull uses (`loadKpa / 101.3` is a throttle
  // opening). Its VE table then holds the cylinder's fill against the outside air, not
  // against the manifold, and the air sum runs on the barometric pressure: Speeduino's and
  // MegaSquirt's alpha-N, with the barometric correction on. It is how a carburetted
  // engine is first converted (no MAP signal worth reading on a big cam at idle), and its
  // blind spot is real: it cannot see boost or a blocked filter, only where the blade is.
  const alphaN = airModel === 'alphan';
  const sTps = dyn.sensedTpsPct ?? 100;
  // An engine whose valve lift meters the air reads its tables by calculated load instead: its
  // airflow over its full-load airflow at this speed (airPath.js), off the air meter, so an air
  // meter that reads wrong moves it. In speed density the air is worked out from the MAP sensor.
  const byAir = airLoadKpa != null && !alphaN;
  const sweptM3 = (hw.derived.displacementL / hw.derived.cyl) / 1000;
  const airG = trappedAirGrams({ veActual, mapKpa, chargeK, sweptM3 });
  const mafGps = (airG * hw.derived.cyl * (rpm / 2)) / 60;
  // The meter itself, where the build has one modelled: its volts, its ceiling and its curve.
  const meter = hw.airMeter && !deadMeter
    ? readAirMeter({ maf: hw.airMeter, cal, gps: mafGps, base: hw.mafErrorBase, rpm, mapKpa, baroKpa: env.baroKpa, dirty: faults.maf === 'bias' })
    : null;
  const meterBase = meter && mafGps > 0 ? (meter.gps === mafGps * hw.mafErrorBase ? hw.mafErrorBase : meter.gps / mafGps) : hw.mafErrorBase;
  const mafTrim = read1(cal.airflow.mafTrim, mafGps * meterBase);
  const mafNetFactor = meterBase * hw.mafScalar * (1 + mafTrim / 100);
  const ecuLoadKpa = alphaN ? clamp(sTps, 0, 100) / 100 * BARO_KPA
    : byAir ? airLoadKpa * (airModel === 'sd' ? sMap / mapKpa : mafNetFactor) : sMap;
  // Nissan's load: what K, the injector scaling and the fuel make a gram of air worth in pulse
  // (loadAxis.js), and how far that has moved off what the tables were written for.
  const bfsAxis = bfsAxisOf(tables.layout);
  const msPerG = bfsMsPerG(hw.ecuInjectorCc, ecuFuel);
  // Load-indexed corrections follow the same axis as the tables, and move with it.
  const corrKpa = (byAir ? ecuLoadKpa : sMap) * (bfsAxis ? loadShift(tables.layout, msPerG) : 1);
  // The ECU's air on that engine is the meter's, as far off as its VE table is from what the
  // engine holds at this load on the lift it was set up for. In speed density there is no meter:
  // it multiplies the VE table by the manifold pressure, and lift that is not where the tables
  // expect it goes unseen.
  const airSumKpa = alphaN ? env.baroKpa
    : byAir && airModel !== 'sd'
      ? (veActual * mapKpa) / (airStateAtLoad({ cfg: hw.cfg, breathing: hw.veTruthByPhase, vvtCal: cal.vvt, body: { boreM: throttleBoreM(hw.derived), displacementL: hw.derived.displacementL, coldAirIntake: !!hw.mods.intake, boosted: airLoadKpa > BARO_KPA + 1 } }, rpm, airLoadKpa).ve * ambientVeScale(env) * (dyn.chargeHeat ?? 1))
      : sMap;
  // Filling follows the manifold pressure over the day's outside air (`ambientNormalized`), so the
  // VE table is read by it, like the fuel table below: read at raw pressure, every stock turbo
  // engine ran lean on boost at altitude, 4% at 1600 m on a B58. The spark table stays on raw
  // pressure, which is what knock follows.
  const veLoadKpa = alphaN || byAir ? ecuLoadKpa : ambientNormalized(sMap, env.baroKpa).mapKpa;
  const veBase = readEcuTable(tables, 've', rpm, { mapKpa: veLoadKpa });
  const camVe = read2(cal.airflow.camVeCorr, rpm, cam.intakeAdvDeg);
  // The table is built on the 25 °C day; the ECU's charge-temperature model carries it to today's.
  const lobeCorr = lobeCorrection(hw.cfg, cal.vvt, cam.lift, rpm, veLoadKpa);
  const veVal = veBase * (1 + camVe / 100) * (1 + lobeCorr.vePct / 100) * ambientVeScale(env) * (dyn.chargeHeat ?? 1);
  const ecuAirG = needsAirmass(tables.layout)
    ? trappedAirGrams({ veActual: veVal, mapKpa: airSumKpa, chargeK: sIatC + KELVIN_OFFSET, sweptM3: (hw.derived.displacementL / hw.derived.cyl) / 1000 })
    : 0;
  // The meter's error is in it: base fuel schedule is worked out from the flow the ECU reads.
  const metered = cal.config.airModel === 'sd' || alphaN ? 1 : mafNetFactor;
  const bfsMs = bfsAxis ? (cal.config.airModel === 'maf' ? airG : ecuAirG) * metered * msPerG : undefined;
  const timingBase = readEcuTable(tables, 'timing', rpm, { mapKpa: ecuLoadKpa, airmassG: ecuAirG, bfsMs });
  const afrLoad = alphaN || byAir ? { mapKpa: ecuLoadKpa, scale: 1 } : ambientNormalized(sMap, env.baroKpa);
  const afrBase = readEcuTable(tables, 'afr', rpm, { mapKpa: afrLoad.mapKpa, airmassG: ecuAirG * afrLoad.scale, bfsMs: bfsMs == null ? undefined : bfsMs * afrLoad.scale });

  // ---- SPARK: base, then every correction in the order the ECU stacks them.
  const timingSteps = [{ label: 'Base table', value: timingBase }];
  let timing = timingBase;
  const addT = (label, deg) => {
    if (!deg) return;
    timing += deg;
    timingSteps.push({ label, value: timing, delta: deg });
  };
  addT('Small cam lobe', lobeCorr.sparkDeg);
  // GM's blend of its two spark tables, where the learned value stands (knockLearn.js).
  const learnDeg = knockLearnActive(cal, hw, cond) ? knockLearnDeg(cal, cond.knockLearn, rpm, ecuLoadKpa) : 0;
  addT(`Knock learn (${Math.round((cond.knockLearn ?? 0) * 100)}% to low octane)`, -learnDeg);
  addT('Intake temperature', read1(cal.ignition.iatCorr, sIatC));
  addT('Coolant temperature', read1(cal.ignition.ectCorr, sEctC));
  addT('Oil temperature', read1(cal.ignition.oilCorr, dyn.oilC ?? cond.oilC));
  addT('Barometric', read1(cal.ignition.baroCorr, env.baroKpa));
  if (cal.config.flexEnabled && sEthanol != null) {
    addT(`Ethanol (E${Math.round(sEthanol)})`, read2(cal.ignition.flexAdd, rpm, corrKpa) * Math.min(1, sEthanol / 85));
  }
  if (cylIdx != null) addT(`Cylinder ${cylIdx + 1} trim`, cal.ignition.cylTrim[cylIdx] ?? 0);
  if (cal.protect.iatEnabled && sIatC > cal.protect.iatLimitC) {
    addT('IAT protection', -(sIatC - cal.protect.iatLimitC) * cal.protect.iatRetardPerC);
  }
  addT('High-det map', dyn.highDet ? -cal.ignition.highDetRetard : 0);
  // The idle spark table takes over from the spark table as a closed throttle falls to idle.
  const idleW = dyn.idleSparkBlend ?? 0;
  if (idleW > 0 && cal.idle.sparkBase) addT('Idle spark table', idleW * (read1(cal.idle.sparkBase, sEctC) - timing));
  addT('Idle spark control', dyn.idleSparkDeg ?? 0);
  addT('Overrun retard', dyn.decel ? -cal.ignition.decelRetard : 0);
  addT('Limiter / torque retard', -(dyn.extraRetardDeg ?? 0));
  if (nitrous) addT('Nitrous retard', -ncal.retardDeg * nFrac);
  if (dyn.cranking) {
    timing = cal.ignition.crankingDeg;
    timingSteps.push({ label: 'Cranking timing (overrides)', value: timing });
  } else if (dyn.burble) {
    timing = cal.ignition.burbleSparkDeg ?? -15;
    timingSteps.push({ label: 'Overrun burble timing (overrides)', value: timing });
  } else if (dyn.launch) {
    timing = cal.arc.launchTiming;
    timingSteps.push({ label: 'Launch control timing (overrides)', value: timing });
  }

  // ---- FUEL: target, then the multipliers.
  const stoichTarget = Math.abs(afrBase - 14.7) < 0.05;
  // Closed loop stands down while nitrous flows, as it does on a real controller: the
  // wideband is reading a mixture the base tune is not responsible for, and trimming to
  // it would learn the nitrous into the fuelling it goes back to when the spray stops.
  // It also needs a wideband it can believe: with the signal gone the ECU runs its tables alone.
  const wbRead = (value) => readSensor({ kind: 'wideband', value, part: hw.sensorHw?.wideband ?? 'lambda-0.5-1.5', scale: cal.sensors.wideband, fault: faults.wideband });
  const closedLoopAllowed = cal.fuel.closedLoop && sEctC >= cal.fuel.clMinEctC
    && (!cal.fuel.clStoichOnly || stoichTarget) && !nitrous && !wbRead(1).fault;
  const closedLoopRegion = closedLoopAllowed && ecuLoadKpa < cal.fuel.openLoopKpa;
  const afrCmd = dyn.afrTarget ?? afrBase;
  const fuelSteps = [{ label: 'Target (AFR table)', value: afrBase / 14.7, unit: 'λ' }];
  if (dyn.afrTarget != null && Math.abs(dyn.afrTarget - afrBase) > 0.01) {
    fuelSteps.push({ label: 'Target lookup delay (still moving)', value: dyn.afrTarget / 14.7, unit: 'λ' });
  }
  const mults = [];
  const addF = (label, pct) => { if (pct) mults.push({ label, pct }); };
  addF('Fuel compensation', read2(cal.fuel.comp, rpm, corrKpa) - 100);
  addF('Warm-up', read1(cal.fuel.warmup, sEctC));
  addF('After-start', dyn.afterStartPct ?? 0);
  addF('Cranking', dyn.crankingPct ?? 0);
  addF('Acceleration', dyn.aePct ?? 0);
  if (cylIdx != null) {
    addF(`Cylinder ${cylIdx + 1} trim`, cal.fuel.cylTrim[cylIdx] ?? 0);
    addF('Bank trim', cal.fuel.bankTrim[dyn.bank ?? 0] ?? 0);
  }
  addF('Component protection', dyn.extraFuelPct ?? 0);
  addF('Short-term trim', dyn.stftPct ?? 0);
  addF('Long-term trim', dyn.ltftPct ?? 0);
  const fuelMult = mults.reduce((m, s) => m * (1 + s.pct / 100), 1);
  mults.forEach((s) => fuelSteps.push({ label: s.label, value: s.pct, unit: '%' }));

  // ---- AIR MODEL.

  // ---- INJECTORS AND RAIL.
  const volts = cond.volts;
  const stoich = ecuFuel.stoich;
  const fuelPerCycleG = (airG * fuelMult) / Math.max(0.3, (afrCmd / 14.7) * stoich);
  // The pump also feeds the nitrous kit: a wet kit's fuel jet, or a dry kit's fuel through
  // the injectors. A pump that cannot keep up sags the rail for both.
  const kitLph = nitrous ? ((nitrous.wetFuelKgS + Math.max(0, nitrous.injFuelKgS)) / hw.fuel.density) * 3600 : 0;
  const requiredLph = (fuelPerCycleG / hw.fuel.density) * hw.derived.cyl * (rpm / 120) * 3.6 + kitLph;
  const rail = fuelRail({
    fuelSystem: hw.fuelSystem, mapKpa, baroKpa: env.baroKpa, demandLph: requiredLph, volts,
    pumpHealth: cond.pumpHealth ?? 1,
  });
  // The pressure the ECU believes is across the injectors. Uncompensated, it assumes the
  // rail pressure it was given holds steady, as a return-style regulator makes it do.
  let ecuDp = cal.injector.refPressureKpa;
  if (cal.injector.pressureComp === 'manifold') ecuDp = cal.injector.refPressureKpa + env.baroKpa - sMap;
  else if (cal.injector.pressureComp === 'sensor') {
    const fp = readSensor({ kind: 'fuelPressure', value: rail.railGaugeKpa, part: '100psi', scale: cal.sensors.fuelPressure, fault: faults.fuelPressure, fallback: INJECTOR_RATED_DP_KPA });
    ecuDp = fp.value + env.baroKpa - sMap;
  }
  const deadEcuMs = deadTimeOf(cal.injector.deadTime, volts, Math.max(1, ecuDp));
  const minEff = cal.injector.minEffPwMs;
  const inj = {
    actualFlowScale: rail.flowScale,
    ecuFlowScale: injectorFlowScale(Math.max(1, ecuDp)),
    deadActualMs: injectorDeadTimeMs(volts, rail.deltaKpa, hw.injectorCc),
    deadEcuMs,
    shortActual: injectorShortPulse(hw.injectorCc),
    shortEcu: cal.injector.shortPulse,
    minPwMs: minEff > 0 ? minEff + adderAt(cal.injector.shortPulse, minEff) + deadEcuMs : 0,
    maxDutyFrac: cal.injector.maxDutyPct / 100,
    railDeltaKpa: rail.deltaKpa,
  };

  // ---- KNOCK CONTROL.
  const peakEst = E.PEAK_BAR_PER_KPA * (airLoadKpa ?? mapKpa);
  const ear = knockEar(cal.ignition, rpm, cylIdx ?? null);
  const det = knockDetection({
    noiseGain: ear.noise, ringGain: ear.ring, rpm, peakBar: peakEst, thresholdV: knockThresholdAt(cal.ignition.knockThreshold, rpm, hw.derived),
    derived: hw.derived, maxRetardDeg: cal.ignition.knockMaxRetard,
  });
  // Outside its window the knock controller is not listening at all.
  const knockListening = cal.ignition.knockEnabled && rpm >= cal.ignition.knockMinRpm && corrKpa >= cal.ignition.knockMinKpa;
  const knock = dyn.knockRetardDeg != null
    ? { enabled: knockListening, retardDeg: knockListening ? dyn.knockRetardDeg : 0, maxRetardDeg: cal.ignition.knockMaxRetard }
    : {
      enabled: knockListening,
      deadbandDeg: det.deadbandDeg,
      falseRetardDeg: det.falseRetardDeg,
      maxRetardDeg: cal.ignition.knockMaxRetard,
      stepDeg: cal.ignition.knockStep,
    };

  // ---- COIL.
  const coil = COIL_OPTS.find((c) => c.id === hw.coil) ?? COIL_OPTS[0];
  const dwell = read1(cal.ignition.dwell, volts);
  const co = coilOutput(dwell, volts, coil);

  const dist = cylIdx != null ? dyn.dist?.[cylIdx] : null;
  // A port kit's share of this cycle's fuel, read at the load the ECU believes, and the
  // shortest opening the ECU will give it (point.js hands a shorter one to the direct bank).
  const portKit = hw.portKit ? { ...hw.portKit, share: portShareAt(cal, rpm, corrKpa), minOpenMs: cal.injector.portMinPwMs } : null;
  const ctx = {
    env,
    // Nitrous fuel through the injectors — a dry kit's, and the tuner's correction — on top
    // of what the ECU meters for the air, so it counts against their duty like any other
    // fuel. A speed-density ECU cannot see the air the nitrous vapour displaced, so on a
    // wet kit the correction is usually a reduction.
    ...(nitrous?.injFuelKgS ? { extraFuelG: (nitrous.injFuelKgS * 1000) / (hw.derived.cyl * (rpm / 2) / 60) } : {}),
    sensedMapKpa: sMap,
    ...(alphaN || byAir ? { ecuLoadKpa, airSumKpa } : {}),
    ...(veLoadKpa !== sMap ? { veLoadKpa } : {}),
    ...(airLoadKpa != null ? { airLoadKpa } : {}),
    ...(bfsMs != null ? { bfsMs } : {}),
    sensedIatK: sIatC + KELVIN_OFFSET,
    airModel,
    mafNetFactor,
    // Closed loop only where the ECU would actually be trimming; everywhere else it
    // runs open loop and the whole airflow error reaches the cylinder.
    openLoopKpa: closedLoopAllowed ? cal.fuel.openLoopKpa : -1,
    // The whole airflow error reaches the fuel sum. Taking it back out is the trims' job, off
    // the wideband, in `settledTrims` here and step by step in LIVE.
    trimResidual: 1,
    ecuFuel,
    fuelMult,
    cylinderFuelFactor: dyn.cylinderFuelFactor ?? 1, vapourShare: dyn.vapourShare ?? 1,
    ...(dyn.wallFuelG != null ? { wallFuelG: dyn.wallFuelG } : {}),
    inj,
    ...(portKit ? { portKit } : {}),
    ...(hw.directPump ? { directPump: hw.directPump } : {}),
    knock,
    cam,
    chamberOffsetK: dist?.chamberK ?? 0,
    cutFrac: dyn.cutFrac ?? 0,
    cutType: dyn.cutType ?? 'fuel',
    spark: { kvAvailable: co.kv, gapMm: hw.plugGapMm ?? 1.0 },
  };

  return {
    input: {
      rpm, mapKpa, boostPsi,
      veVal, veActualVal: veActual * (dist?.air ?? 1),
      valveLossKpa: valveLossAtPhase(hw.veTruthByPhase, rpm, mapKpa, cam.intakeAdvDeg, cam.lift),
      // The same gas exchange's, read as its VE is.
      burnedRatio: burnedOnTheDay(hw.veTruthByPhase, rpm, mapKpa, cam, env),
      timingVal: timing, afrCommanded: afrCmd,
      fuel: hw.fuel, mods: { ...hw.mods, turboFitted: hw.turboOn },
      mafScalar: hw.mafScalar, mafErrorBase: hw.mafErrorBase,
      injectorCc: hw.injectorCc, ecuInjectorCc: hw.ecuInjectorCc,
      derived: hw.derived, compressor: hw.compressor,
      turbine: hw.turboOn ? hw.turbine : null, exhaustDia: hw.exhaustDia ?? null,
      ...(empKpa != null ? { empKpa } : {}),
      ...(blower ? { blower } : {}),
      ...(compressorEff != null ? { compressorEff } : {}),
      // A wet kit's fuel jet is an orifice on the same rail as the injectors, so it flows
      // with the pressure the pump holds.
      ...(nitrous ? { nitrous: { n2oKgS: nitrous.n2oKgS, fuelKgS: nitrous.wetFuelKgS * rail.flowScale, frac: nFrac, bottleK: cond.nitrous?.bottleK ?? env.ambientK, bottlePsi: nitrous.bottlePsi } } : {}),
      // Worn parts (damage.js), when the engine has any.
      ...(hw.wear ? { wear: hw.wear } : {}),
      ecu: ctx,
    },
    sensed: {
      mapKpa: sMap, loadKpa: corrKpa, iatC: sIatC, ectC: sEctC, ethanol: sEthanol, fault: sensorFault,
      closedLoopRegion, chargeK, dwell, coilMj: co.mj, rail, knockNoiseV: det.noiseV,
      learnDeg, knockDeadband: det.deadbandDeg, knockFalse: det.falseRetardDeg, ecuFuel, mafGps, meter,
    },
    breakdown: { timing: timingSteps, fuel: fuelSteps, ve: [{ label: 'VE table', value: veBase }, ...(camVe ? [{ label: 'Cam-angle correction', value: veVal }] : [])] },
  };
}

/** Numeric fields a multi-cylinder result takes the worst of, rather than the mean. */
const WORST_MAX = new Set(['peakPressure', 'knockPull', 'knockUnheard', 'duty', 'pw', 'portDuty', 'portPw', 'egtMax', 'misfire', 'sparkKvNeed']);
// An injector opening is ballistic if any cylinder's is, so the opening reported with it is
// the shortest, not a mean that can sit above the threshold the flag says it is short of.
const WORST_MIN = new Set(['threshold', 'margin', 'injOpen', 'portOpen']);

/**
 * Combines per-cylinder results into the engine's.
 * @param {object[]} pts
 * @returns {object}
 */
export function combineCylinders(pts) {
  if (pts.length === 1) return pts[0];
  const out = {};
  for (const k of Object.keys(pts[0])) {
    const vals = pts.map((p) => p[k]);
    if (typeof vals[0] === 'boolean') out[k] = vals.some(Boolean);
    else if (typeof vals[0] === 'number') {
      if (WORST_MAX.has(k)) out[k] = Math.max(...vals);
      else if (WORST_MIN.has(k)) out[k] = Math.min(...vals);
      else {
        const m = vals.reduce((s, v) => s + v, 0) / vals.length;
        out[k] = Math.abs(m) >= 100 ? Math.round(m) : Number(m.toFixed(3));
      }
    } else out[k] = vals[0];
  }
  out.hp = Math.round(pts.reduce((s, p) => s + p.hp, 0) / pts.length);
  out.torque = Math.round(pts.reduce((s, p) => s + p.torque, 0) / pts.length);
  out.egtMax = Math.max(...pts.map((p) => p.egt));
  out.cyl = pts.map((p) => ({
    lambda: p.lambda, timing: p.timing, knockPull: p.knockPull, margin: p.margin,
    egt: p.egt, peakPressure: p.peakPressure, misfire: p.misfire ?? 0,
  }));
  return out;
}

/**
 * Evaluates the engine at one resolved condition — as the average cylinder, or cylinder
 * by cylinder when the calibration asks for it.
 *
 * @param {Parameters<typeof resolveEcuPoint>[0]} args
 * @returns {{pt: object, resolved: ReturnType<typeof resolveEcuPoint>}}
 */
export function evaluateEcu(args) {
  const { cal, hw } = args;
  if (!cal.config.cylinderModel) {
    const resolved = resolveEcuPoint(args);
    return { pt: evaluatePoint(/** @type {any} */ (resolved.input)), resolved };
  }
  // With some cylinders shut only the ones that fire are solved, each under its own number.
  const dist = cylinderDistribution(hw.derived.whole ?? hw.derived, hw.cfg?.configuration);
  const firing = dist.map((d, i) => i).filter((i) => !(hw.derived.whole && hw.cfg.deac.cylinders.includes(i + 1)));
  const solveAll = (dynExtra) => firing.map((i) => {
    const d = dist[i];
    const r = resolveEcuPoint({ ...args, cylIdx: i, dyn: { ...(args.dyn ?? {}), dist, bank: d.bank, ...dynExtra } });
    return { r, pt: evaluatePoint(/** @type {any} */ (r.input)) };
  });
  let cyls = solveAll({});
  // Global knock control can only retard every cylinder together, so the one that knocks
  // worst sets the retard for all of them.
  if (!cal.ignition.knockPerCylinder && args.dyn?.knockRetardDeg == null) {
    const worst = Math.max(...cyls.map((c) => c.pt.knockPull));
    if (worst > 0) cyls = solveAll({ knockRetardDeg: worst });
  }
  return { pt: combineCylinders(cyls.map((c) => c.pt)), resolved: cyls[0].r };
}

/**
 * A settled operating point with the whole engine management in the loop: boost
 * control, cam phasing, knock control, trims and protections.
 *
 * @param {object} input
 * @param {object} input.cal
 * @param {EcuHardware} input.hw
 * @param {EcuConditions} input.cond
 * @param {{ve: number[][], timing: number[][], afr: number[][], layout?: import('../layouts.js').Layout|null}} input.tables
 * @param {number} input.rpm
 * @param {number} input.loadKpa the dyno's throttle, as sea-level kPa
 * @param {boolean} [input.traceCycle] keep the closed cycle's pressure trace, as `cycleTrace`
 * @returns {object} the datalog record, with ECU channels and the correction breakdown
 */
export function ecuSteadyPoint({ cal, hw, cond, tables, rpm, loadKpa: pedalKpa, traceCycle = false }) {
  // The pull's throttle is the driver's pedal; the pedal tables decide the blade (pedalRequest.js).
  const drive = pedalLoad(cal, rpm, pedalKpa);
  const { loadKpa } = drive;
  const throttleFrac = clamp(loadKpa / BARO_KPA, 0, 1);
  const throttlePct = throttleFrac * 100;
  const gear = cond.gear ?? DYNO_GEAR;
  const protect = new Set();
  // What the wideband read when a lean protection tripped. The logged point is the state
  // AFTER the protection acted — boost out, so richer — and reporting that reading made
  // the log say "λ 0.96, leaner than the λ 1.02 limit".
  let leanTripLambda = 0;
  // The manifold pressure the ECU read when that lean tripped it: while the turbo spools it
  // trips below the boost asked for, and the cells to raise are the ones it ran there.
  let leanTripKpa = 0;
  // Whether the injectors had nothing left when it tripped: then no table can add the fuel.
  let leanTripMaxed = false;
  // Whether the pump had run out when a lean or fuel-pressure protection tripped: once boost is
  // out it keeps up again, so the logged point does not show it.
  let pumpTripped = false;
  // The same for a direct engine's high-pressure pump, with the rail as it was when it tripped.
  /** @type {{bar: number, target: number, pct: number}|null} */
  let hpTrip = null;
  // What the lean cut on the nitrous caught, read while it still sprayed: with the spray off the
  // injectors have room again and the log blamed the bottle for them.
  /** @type {{psi: number, maxed: boolean, starved: boolean}|null} */
  let nitrousTrip = null;
  // The exhaust temperature that tripped the EGT enrichment: the logged point is after it
  // acted, cooler than the limit it crossed (as `leanTripLambda` is for the lean protection).
  let egtTripC = 0;
  // The knock retard that tripped the knock protection's boost cut: after the cut the pull
  // logs the engine at less boost, where it may not knock at all.
  let knockTripDeg = 0;
  // And the pressure it was at, which while the turbo spools is under the boost it asked for.
  let knockTripKpa = 0;
  const mod = { ...NO_INTERVENTION };
  // The pump's delivery against how freely the system leaks: a weak pump or low oil, and
  // worn crank bearings (damage.js `oilConductance`).
  const oilFlow = (cond.oilHealth ?? 1) / (hw.wear?.oilConductance ?? 1);

  // Nitrous: the controller's window and, on the dyno, its progressive ramp in RPM — the
  // pull sweeps at a known rate, so seconds since the window opened are RPM travelled.
  if (hw.nitrous && cond.nitrous?.armed && cal.nitrous) {
    const n = cal.nitrous;
    mod.nitrousFrac = nitrousFraction({
      ncal: n, rpm, throttlePct, ectC: cond.ectC, sinceOnS: (rpm - n.minRpm) / E.DYNO_SWEEP_RPM_PER_S,
    });
  }

  // Rev limiter: a soft window below the hard cut.
  const hardCut = (hw.derived.redline ?? 7500) + cal.limiter.offsetRpm;
  // A VVEL fault holds the engine under Nissan's fail-safe speed by cutting fuel.
  if (hasLiftControl(hw.cfg, cal.vvt) && /** @type {any} */ (cond.faults)?.vvel && rpm > E.VVEL_FAILSAFE_RPM) {
    protect.add('vvel'); mod.cutFrac = 1; mod.cutType = 'fuel';
  }
  const soft = cal.limiter.softWindowRpm > 0 ? clamp((rpm - (hardCut - cal.limiter.softWindowRpm)) / cal.limiter.softWindowRpm, 0, 1) : 0;
  if (cal.limiter.throttleCutRpm > 0 && rpm > hardCut - cal.limiter.throttleCutRpm) {
    protect.add('limiter');
    mod.loadScale = clamp(1 - (rpm - (hardCut - cal.limiter.throttleCutRpm)) / cal.limiter.throttleCutRpm, E.THROTTLE_CUT_MIN, 1);
  }
  // Limp mode, as LIVE runs it (liveEcu.js): the throttle held part shut and fuel cut past its
  // own rev limit. The boost comes out where the point is solved, below.
  if (cal.protect.sensorLimp && deadSensors(/** @type {any} */ (cond.faults)).some((k) => LIMP_SENSORS.includes(k))) {
    protect.add('limp');
    mod.loadScale = Math.min(mod.loadScale, Math.max(E.THROTTLE_CUT_MIN, Math.min(1, cal.protect.limpThrottlePct / throttlePct)));
    if (hw.turboOn) mod.boostCutPsi = E.BOOST_CUT_ALL_PSI;
    if (rpm > cal.protect.limpRpm) { mod.cutFrac = 1; mod.cutType = 'fuel'; }
  }
  if (soft > 0 && mod.cutFrac < 1) {
    protect.add('limiter');
    if (cal.limiter.mode === 'retard') mod.extraRetardDeg += E.LIMITER_RETARD_DEG * soft;
    else { mod.cutFrac = Math.max(mod.cutFrac, soft); mod.cutType = cal.limiter.mode === 'spark' ? 'spark' : 'fuel'; }
  }

  let last = null;
  // The engine as it ran before any protection acted. A protection answers what has already
  // happened, so the pull charges this state's wear where one first trips (`tripWear`).
  let first = null;
  /** @type {{gps: number, pct: number}|null} */
  let meterTrip = null;
  for (let iter = 0; iter < 4; iter += 1) {
    last = settle({ cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear }, mod);
    const { pt, resolved, solved } = last;
    first ??= pt;
    // A lean protection that takes the boost out also takes the air back under a pegged meter's
    // ceiling: what it was pegged at is kept for the log, as `leanTripLambda` is.
    if (iter === 0 && resolved.sensed.meter?.sat && pt.trimPct < 0) meterTrip = { gps: pt.maf, pct: pt.trimPct };

    // ---- PROTECTIONS. Each acts on what the ECU can measure.
    let changed = false;
    const P = cal.protect;
    const sensedLambda = sensedLambdaOf(pt, cal, hw, cond);
    // A lean reading while spraying shuts the nitrous off before anything else acts: it is
    // the likeliest cause, and the one that melts pistons. Neither lean check acts while a limiter
    // is cutting cylinders, as on LIVE: a cut one pumps straight air past the wideband, and the
    // log blamed a right wideband scaling, or a hot bottle, for a soft rev limiter.
    if (mod.nitrousFrac > 0 && cal.nitrous.leanCutEnabled && mod.cutFrac === 0 && sensedLambda > cal.nitrous.leanCutLambda) {
      protect.add('nitrous lean');
      nitrousTrip = { psi: pt.bottlePsi ?? 0, maxed: !!pt.fuelLimited, starved: !!resolved.sensed.rail.starved };
      leanTripLambda = Math.max(leanTripLambda, sensedLambda);
      mod.nitrousFrac = 0;
      changed = true;
    }
    // On the boost the ECU can see: a MAP sensor that tops out below it never trips this.
    if (hw.turboOn && cal.boost.overboostEnabled && (resolved.sensed.mapKpa - cond.env.baroKpa) / PSI_TO_KPA > solved.target + cal.boost.overboostMarginPsi) {
      protect.add('overboost');
      if (cal.boost.overboostAction === 'fuel-cut') { if (mod.cutFrac < 1) { mod.cutFrac = 1; changed = true; } } else if (mod.boostCutPsi < E.BOOST_CUT_ALL_PSI) { mod.boostCutPsi = E.BOOST_CUT_ALL_PSI; changed = true; }
    }
    if (P.leanEnabled && sensedLambda > P.leanLambda && resolved.sensed.loadKpa > P.leanMinKpa && mod.cutFrac === 0) {
      protect.add('lean');
      if (resolved.sensed.rail.starved) pumpTripped = true;
      if (pt.hpfpLimited) hpTrip ??= { bar: pt.hpRail, target: pt.hpTarget, pct: pt.hpfpPct };
      if (sensedLambda > leanTripLambda) { leanTripKpa = resolved.sensed.mapKpa; leanTripMaxed = !!pt.fuelLimited; }
      leanTripLambda = Math.max(leanTripLambda, sensedLambda);
      changed = applyAction(P.leanAction, mod, P.boostCutPsi, hw.turboOn) || changed;
    } else if (P.fuelPressEnabled && pt.hpfpLimited && pt.hpRail < RAIL_TRIP_SHARE * pt.hpTarget && mod.cutFrac === 0) {
      // The rail's own sensor says the high-pressure pump has lost it: boost comes out, or the
      // throttle closes on an engine without any, before the mixture gives out.
      protect.add('fuelpressure');
      hpTrip ??= { bar: pt.hpRail, target: pt.hpTarget, pct: pt.hpfpPct };
      changed = applyAction(hw.turboOn ? 'boost-cut' : 'torque', mod, P.boostCutPsi, hw.turboOn) || changed;
    }
    if (P.egtEnabled && pt.egt > P.egtLimitC) {
      const want = Math.min(P.egtEnrichMaxPct, mod.extraFuelPct + ((pt.egt - P.egtLimitC) / 10) * P.egtEnrichPctPer10C);
      if (want > mod.extraFuelPct + E.EGT_ENRICH_DEADBAND_PCT) { mod.extraFuelPct = want; changed = true; protect.add('egt'); egtTripC = Math.max(egtTripC, pt.egt); }
    }
    // Heavy knock control drops the ECU onto its high-detonation map.
    if (!mod.highDet && cal.ignition.highDetRetard > 0 && pt.knockPull > cal.ignition.highDetTriggerDeg) {
      mod.highDet = true; changed = true; protect.add('highdet');
    }
    if (P.knockEnabled && hw.turboOn && pt.knockPull > P.knockRetardDeg && mod.boostCutPsi < E.BOOST_CUT_STACK_MAX_PSI) {
      mod.boostCutPsi += P.knockBoostCutPsi; changed = true; protect.add('knock');
      if (pt.knockPull > knockTripDeg) knockTripKpa = resolved.sensed.mapKpa;
      knockTripDeg = Math.max(knockTripDeg, pt.knockPull);
    }
    if (P.dutyEnabled && hw.turboOn && busiestBank(pt).duty > P.dutyLimitPct && mod.boostCutPsi < E.BOOST_CUT_STACK_MAX_PSI) {
      mod.boostCutPsi += P.boostCutPsi; changed = true; protect.add('duty');
    }
    if (P.fuelPressEnabled && resolved.sensed.rail.deltaKpa < P.fuelMinDeltaKpa && mod.cutFrac < 1) {
      protect.add('fuelpressure');
      if (resolved.sensed.rail.starved) pumpTripped = true;
      if (hw.turboOn && mod.boostCutPsi < E.BOOST_CUT_ALL_PSI) { mod.boostCutPsi = E.BOOST_CUT_ALL_PSI; changed = true; }
    }
    if (P.sensorLimp && resolved.sensed.fault && hw.turboOn && mod.boostCutPsi < E.BOOST_CUT_ALL_PSI) {
      protect.add('limp'); mod.boostCutPsi = E.BOOST_CUT_ALL_PSI; changed = true;
    }
    if (P.oilEnabled && oilPressureKpa(rpm, cond.oilC, oilFlow) < read1(P.oilMinKpa, rpm) && mod.cutFrac < 1) {
      protect.add('oil'); mod.cutFrac = 1; mod.cutType = 'fuel'; changed = true;
    }
    // ---- TORQUE LIMIT, reduced by the calibrated method until it fits.
    const limitNm = Math.min(read1(cal.torque.limitByGear, gear), read1(cal.torque.limitByRpm, rpm));
    if (ecuTorqueNm(pt) > limitNm + 2 && mod.cutFrac < 1) {
      protect.add('torque');
      last = limitTorque({ cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear, mod, limitNm });
      break;
    }
    if (!changed) break;
  }

  const { pt, resolved, solved, trims } = last;
  const fuelErr = fuelErrorsAt({ cal, hw, pt: resolved.sensed.meter ? { ...pt, ...meterChannels(resolved.sensed.meter) } : pt, volts: cond.volts, input: resolved.input, ectC: cond.ectC, sEctC: resolved.sensed.ectC, chargeK: resolved.sensed.chargeK, starved: !!resolved.sensed.rail.starved });
  // Intake-temperature protection acts inside the spark resolve, not in the loop above,
  // so it is named here — a retard the player cannot see the reason for teaches nothing.
  if (cal.protect.iatEnabled && pt.sensedIat > cal.protect.iatLimitC) protect.add('iat');
  const oil = oilPressureKpa(rpm, cond.oilC, oilFlow);
  const tripped = first !== pt && ['lean', 'knock'].some((k) => protect.has(k)) ? pointWear(first) : null;
  return {
    ...pt,
    ...liftChannels(solved.air, cal, hw),
    ...meterChannels(resolved.sensed.meter),
    ...(meterTrip && !resolved.sensed.meter?.sat && first !== pt ? { mafTrip: meterTrip } : {}),
    // What the driver asked and what the ECU let the blade do; `pedalAsk` is the pedal curve's answer.
    pedal: Number(drive.pedal.toFixed(1)), pedalAsk: Number(drive.asked.toFixed(1)),
    throttle: Number((drive.target * mod.loadScale).toFixed(1)),
    boostTarget: Number(solved.target.toFixed(1)),
    wgDuty: Number(solved.gate.duty.toFixed(1)),
    wgDutyBase: Number(solved.gate.dutyBase.toFixed(1)),
    gateLimited: solved.gate.limited,
    boostSteps: solved.steps,
    railKpa: Number(resolved.sensed.rail.railGaugeKpa.toFixed(0)),
    pumpLph: Math.round(resolved.sensed.rail.pumpLph),
    fuelStarved: resolved.sensed.rail.starved,
    dwell: Number(resolved.sensed.dwell.toFixed(2)),
    knockNoise: Number(resolved.sensed.knockNoiseV.toFixed(3)),
    knockFalse: Number(resolved.sensed.knockFalse.toFixed(1)),
    oilKpa: Math.round(oil),
    sensedLambda: Number(sensedLambdaOf(pt, cal, hw, cond).toFixed(3)),
    // The trims, only where the ECU is trimming: open loop has none to show.
    ...(trims ? { stft: Number(trims.stftPct.toFixed(1)), ltft: Number(trims.ltftPct.toFixed(1)) } : {}),
    ...(fuelErr ? { fuelErr } : {}),
    sensedEct: Math.round(resolved.sensed.ectC), ect: Math.round(cond.ectC),
    ecuStoich: Number(resolved.sensed.ecuFuel.stoich.toFixed(2)),
    torqueLimitNm: Math.round(Math.min(read1(cal.torque.limitByGear, gear), read1(cal.torque.limitByRpm, rpm))),
    protect: [...protect],
    ...(tripped && tripped.piston + tripped.valve > 0 ? { tripWear: tripped } : {}),
    ...(knockLearnActive(cal, hw, cond) ? { knockLearn: Number((cond.knockLearn * 100).toFixed(1)), learnDeg: Number(resolved.sensed.learnDeg.toFixed(1)) } : {}),
    ...(leanTripLambda > 0 ? { leanTripLambda: Number(leanTripLambda.toFixed(3)), ...(leanTripKpa > 0 ? { leanTripKpa: Math.round(leanTripKpa) } : {}), ...(leanTripMaxed ? { leanTripMaxed } : {}) } : {}),
    ...(pumpTripped ? { pumpTripped } : {}),
    ...(hpTrip ? { hpTripBar: hpTrip.bar, hpTripTarget: hpTrip.target, hpTripPct: hpTrip.pct } : {}),
    ...(nitrousTrip ? { nitrousTrip } : {}),
    ...(egtTripC > 0 ? { egtTripC: Math.round(egtTripC) } : {}),
    ...(knockTripDeg > 0 ? { knockTripDeg: Number(knockTripDeg.toFixed(1)), ...(knockTripKpa > 0 ? { knockTripKpa: Math.round(knockTripKpa) } : {}) } : {}),
    breakdown: { ...resolved.breakdown, boost: solved.steps },
    // The closed cycle's pressure trace at the settled point, for the Physics page: the same
    // resolved inputs evaluated once more with the trace kept.
    ...(traceCycle && resolved?.input ? { cycleTrace: evaluatePoint({ .../** @type {any} */ (resolved.input), traceCycle: true }).cycleTrace } : {}),
  };
}

/**
 * The air meter's log channels: its signal (volts, or hertz on a GM meter), whether it has run out
 * of range, how far the ECU's curve is off the part's there, and how much air it counted twice.
 * None on a build with no meter modelled.
 * @param {ReturnType<typeof readAirMeter>|null} m
 */
export function meterChannels(m) {
  if (!m) return {};
  return {
    mafSig: Number(m.signal.toFixed(m.signal > 100 ? 0 : 3)), mafRead: Number(m.gps.toFixed(1)), ...(m.sat ? { mafSat: true } : {}), ...(m.dirty ? { mafDirty: true } : {}),
    ...(Math.abs(m.curvePct) > 0.05 ? { mafCurvePct: Number(m.curvePct.toFixed(1)) } : {}),
    ...(m.revPct > 0.05 ? { mafRevPct: Number(m.revPct.toFixed(1)) } : {}),
  };
}

/**
 * The log channels of an engine with variable lift: what the ECU asked for and got, the load its
 * tables were read at, and the blade opening left over. None on any other engine.
 * @param {any} air @param {any} cal @param {any} hw
 */
function liftChannels(air, cal, hw) {
  if (!air) return {};
  const mm = (x) => Number(liftStateAt(hw.cfg, x).liftMm.toFixed(2));
  return {
    airLoad: Number(air.loadKpa.toFixed(1)), vvel: Number(air.lift.toFixed(1)), vvelTarget: Number(air.liftTarget.toFixed(1)),
    vvelLift: mm(air.lift), blade: Number((air.bladeFrac * 100).toFixed(1)), ...(air.short ? { vvelShort: true, askedLoad: Number(air.requestKpa.toFixed(1)) } : {}),
  };
}

/**
 * What the limiter, the protections and the torque limit change at a settled point.
 * @typedef {{boostCutPsi: number, extraFuelPct: number, extraRetardDeg: number, cutFrac: number,
 *   cutType: string, loadScale: number, highDet: boolean, nitrousFrac: number}} Interventions
 */

/** @type {Readonly<Interventions>} none of them acting */
const NO_INTERVENTION = Object.freeze({
  boostCutPsi: 0, extraFuelPct: 0, extraRetardDeg: 0, cutFrac: 0, cutType: 'fuel', loadScale: 1, highDet: false, nitrousFrac: 0,
});

/**
 * Where the fuel trims settle in closed loop, on what the wideband READS: short-term trim walks
 * the reading onto the target, and long-term learns it until the short-term one rests at zero or
 * the long-term one runs out of authority and leaves the rest to it. They correct everything the
 * reading shows, whatever caused it (VE, MAF, dead time, pressure, the wrong fuel), which is
 * why a tuner reads them as the size of the base error; and an error past both their limits is
 * left in the mixture. A mis-scaled wideband is trimmed to a target it only appears to reach.
 *
 * @param {(trims: {stftPct: number, ltftPct: number}) => {pt: object, resolved: ReturnType<typeof resolveEcuPoint>}} run
 *   the point with those trims applied
 * @param {(pt: object) => number} readLambda the wideband as the ECU reads it
 * @param {{stftLimit: number, ltftLimit: number}} fuel
 */
function settledTrims(run, readLambda, fuel) {
  let trims = { stftPct: 0, ltftPct: 0 };
  let at = run(trims);
  if (!at.resolved.sensed.closedLoopRegion) return { ...at, trims: null };
  // The fuel is not quite in proportion to the trim (dead time, a ballistic injector), so it
  // takes a few steps, as the controller does.
  for (let i = 0; i < 4; i += 1) {
    const errPct = (readLambda(at.pt) / (at.resolved.input.afrCommanded / 14.7) - 1) * 100;
    if (Math.abs(errPct) < E.TRIM_DEADBAND_PCT) break;
    const total = (1 + trims.stftPct / 100) * (1 + trims.ltftPct / 100) * (1 + errPct / 100);
    const ltftPct = clamp((total - 1) * 100, -fuel.ltftLimit, fuel.ltftLimit);
    const stftPct = clamp((total / (1 + ltftPct / 100) - 1) * 100, -fuel.stftLimit, fuel.stftLimit);
    if (ltftPct === trims.ltftPct && stftPct === trims.stftPct) break;
    trims = { stftPct, ltftPct };
    at = run(trims);
  }
  return { ...at, trims };
}

/**
 * One pass of a settled point: the operating point the hardware reaches with these
 * interventions in force, and the ECU's resolve of it.
 *
 * @param {object} at the point: `{cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear}`
 * @param {Interventions} m the interventions in force
 * @returns {{pt: object, resolved: ReturnType<typeof resolveEcuPoint>, solved: ReturnType<typeof solveOperatingPoint>,
 *   trims: {stftPct: number, ltftPct: number}|null}} `trims` null in open loop
 */
function settle({ cal, hw: whole, cond, tables, rpm, loadKpa, throttlePct, gear }, m) {
  const deac = settledDeac({ cal, hw: whole, cond, rpm, loadKpa, throttlePct, gear }, m);
  const hw = deac?.hw ?? whole;
  const solved = deac?.solved ?? solveOperatingPoint({ cal, hw, cond, rpm, loadKpa: loadKpa * m.loadScale, throttlePct, gear, boostCutPsi: m.boostCutPsi });
  const run = (trims) => evaluateEcu({
    cal, hw, cond, tables, rpm, mapKpa: solved.man.mapKpa, boostPsi: solved.man.boostPsi,
    veActual: solved.veActual, cam: solved.cam, empKpa: solved.man.empKpa, airLoadKpa: solved.air?.loadKpa ?? null,
    dyn: {
      ...trims, sensedTpsPct: clamp(throttlePct * m.loadScale, 0, 100),
      extraFuelPct: m.extraFuelPct, extraRetardDeg: m.extraRetardDeg, cutFrac: m.cutFrac,
      cutType: m.cutType, highDet: m.highDet, nitrousFrac: m.nitrousFrac,
    },
    ...(solved.man.blower ? { blower: solved.man.blower } : {}),
    ...(hw.turboOn ? { compressorEff: solved.man.compressorEff } : {}),
  });
  const { pt, resolved, trims } = settledTrims(run, (p) => sensedLambdaOf(p, cal, hw, cond), cal.fuel);
  if (hasDeac(whole.cfg, cal)) pt.cylinders = hw.derived.cyl;
  if (hw.turboOn && hw.turbine?.sequential) pt.turbos = turbosOnline(hw.turbine, rpm);
  if (solved.cam?.lift != null && hasLobes(whole.cfg, cal.vvt)) pt.lobe = solved.cam.lift + 1;
  if (deac?.short) pt.deacShort = true;
  if (solved.man.surgeLimited) pt.surgeLimited = true;
  if (solved.man.spooling) pt.spooling = true;
  return { pt, resolved, solved, trims };
}

/**
 * The settled point on fewer cylinders, where the ECU would run it (deac.js), or null: the blade
 * where the cylinders that fire make what all of them made. Nothing but plain running
 * qualifies: any protection, limiter or nitrous holds every cylinder on.
 * @param {any} at @param {Interventions} m
 * @returns {{hw?: any, solved?: any, short?: boolean}|null}
 */
function settledDeac({ cal, hw, cond, rpm, loadKpa, throttlePct, gear }, m) {
  if (!hasDeac(hw.cfg, cal) || loadKpa >= BARO_KPA || m.loadScale < 1 || m.cutFrac > 0 || m.highDet || m.nitrousFrac > 0 || m.boostCutPsi > 0 || m.extraRetardDeg > 0 || m.extraFuelPct > 0) return null;
  if (/** @type {any} */ (cond.faults)?.deac || !deacWindow({ c: cal.deac, rpm, ectC: cond.ectC, gear, active: false })) return null;
  const shut = deacCylinders(hw.cfg);
  const on = { ...hw, derived: firingEngine(hw.derived, shut) };
  let last = null;
  const airAt = (frac, n) => {
    last = solveOperatingPoint({ cal, hw: n ? on : hw, cond, rpm, loadKpa: frac * BARO_KPA, throttlePct, gear });
    return { mapKpa: last.man.mapKpa, empKpa: last.man.empKpa, ve: last.veActual, chargeK: chargeTempK(last.man.boostPsi, hw.mods.intercooler, cond.env) };
  };
  const plan = deacThrottle({ c: cal.deac, derived: hw.derived, shut, rpm, frac: loadKpa / BARO_KPA, active: false, airAt });
  if (plan.short) return { short: true };
  if (!plan.ok) return null;
  airAt(plan.frac, shut);
  return { hw: on, solved: last };
}

/** What the ECU reads on its wideband at a solved point. */
const sensedLambdaOf = (pt, cal, hw, cond) => readSensor({
  kind: 'wideband', value: pt.lambdaExhaust ?? pt.lambda, part: hw.sensorHw?.wideband ?? 'lambda-0.5-1.5', scale: cal.sensors.wideband,
  fault: /** @type {any} */ (cond.faults ?? {}).wideband, fallback: 1,
}).value;

/**
 * What the tune asks of the engine at one settled point, before anything answers it.
 *
 * The same point as `ecuSteadyPoint` (boost control, cam phasing, sensors, the fuel the
 * ECU believes in, its injector model) with no limiter, protection or torque limit
 * acting and the nitrous off. A protection that trips on a demand hides it: duty
 * protection cuts boost until duty is back under its limit, so the settled point says
 * the injectors cope when the tune is asking more of them than they can give.
 *
 * @param {object} input
 * @param {object} input.cal
 * @param {EcuHardware} input.hw
 * @param {EcuConditions} input.cond
 * @param {{ve: number[][], timing: number[][], afr: number[][], layout?: import('../layouts.js').Layout|null}} input.tables
 * @param {number} input.rpm
 * @param {number} input.loadKpa the dyno's throttle, as sea-level kPa
 * @returns {object} the datalog record of `evaluatePoint`
 */
export function ecuDemandPoint({ cal, hw, cond, tables, rpm, loadKpa: pedalKpa }) {
  const { loadKpa } = pedalLoad(cal, rpm, pedalKpa);
  const throttlePct = clamp(loadKpa / BARO_KPA, 0, 1) * 100;
  return settle({ cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear: cond.gear ?? DYNO_GEAR }, NO_INTERVENTION).pt;
}

/**
 * @param {string} action
 * @param {object} mod
 * @param {number} cutPsi
 * @param {boolean} turboOn
 * @returns {boolean} whether anything changed
 */
function applyAction(action, mod, cutPsi, turboOn) {
  if (action === 'fuel-cut') { if (mod.cutFrac >= 1) return false; mod.cutFrac = 1; mod.cutType = 'fuel'; return true; }
  if (action === 'torque') {
    if (mod.loadScale <= E.PROTECT_THROTTLE_MIN) return false;
    mod.loadScale *= E.PROTECT_THROTTLE_STEP;
    return true;
  }
  if (!turboOn || mod.boostCutPsi >= E.BOOST_CUT_STACK_MAX_PSI) return false;
  mod.boostCutPsi += cutPsi;
  return true;
}

/**
 * Boost target, gate ceiling, induction solve and cam position for one settled point.
 *
 * @param {object} input
 * @returns {{man: any, air?: any, target: number, gate: ReturnType<typeof steadyGate>,
 *   steps: {label: string, value: number}[], cam: {intakeAdvDeg: number, exhaustRetDeg: number, lift?: number}, veActual: number}}
 */
export function solveOperatingPoint({ cal, hw, cond, rpm, loadKpa, throttlePct, gear, boostCutPsi = 0 }) {
  const { env } = cond;
  const throttleFrac = clamp(loadKpa / BARO_KPA, 0, 1);
  // The target is decided before the turbo has answered, on the IAT the ECU reads now.
  const iatGuessC = chargeTempK(hw.turboOn ? Math.max(...hw.boostCurve) * E.IAT_GUESS_BOOST_SHARE : 0, hw.mods.intercooler, env) - KELVIN_OFFSET;
  const bt = hw.turboOn
    ? boostTarget({ cal: cal.boost, baseCurve: hw.boostCurve, rpmAxis: hw.boostCurve.length === CURVE_RPM.length ? CURVE_RPM : RPM, rpm, throttlePct, gear, iatC: iatGuessC })
    : { target: 0, steps: [] };
  let target = bt.target;
  const steps = [...bt.steps];
  if (boostCutPsi > 0 && hw.turboOn) {
    target = Math.max(0, target - boostCutPsi);
    steps.push({ label: 'Protection boost cut', value: target });
  }
  const gate = steadyGate({ cal: cal.boost, gate: hw.gate, rpm, target, throttleFrac });
  if (hw.turboOn) steps.push({ label: gate.limited === 'spring' ? 'Gate ceiling (spring floor)' : gate.limited === 'duty' ? 'Gate ceiling (duty maxed)' : 'Gate ceiling', value: gate.ceiling });

  if (hasLiftControl(hw.cfg, cal.vvt)) {
    return { ...solveLiftPoint({ cal, hw, cond, rpm, loadKpa, throttleFrac, ceiling: gate.ceiling }), target, gate, steps };
  }
  // Cams: targets depend on the load the ECU reads, which depends on the cams. Two passes.
  /** @type {{intakeAdvDeg: number, exhaustRetDeg: number, lift?: number}} */
  let cam = camTargets({ cal: cal.vvt, vvt: hw.vvt, cfg: hw.cfg, rpm, mapKpa: Math.min(loadKpa, BARO_KPA) + target * PSI_TO_KPA });
  // Two sets of lobes (lobes.js): worked out on the full ones first. A pull at full throttle ends
  // there; a light load may go round again on the small ones, and stays only if they can carry it.
  const lobes = hasLobes(hw.cfg, cal.vvt);
  let lobe = 1;
  if (lobes) cam = onLobe(hw.cfg, cam, lobe);
  let man = null;
  for (let pass = 0; pass < (lobes ? 4 : 2); pass += 1) {
    const camNow = cam;
    man = solveInduction({
      rpm, loadKpa, turboOn: hw.turboOn, boostTargetPsi: gate.ceiling, targetIsFinal: true,
      turbine: hw.turbine, compressor: hw.compressor,
      veAt: (m) => veOnTheDay(hw.veTruthByPhase, rpm, m, camNow.intakeAdvDeg, env, camNow.lift),
      derived: hw.derived,
      intakeKAt: (b) => chargeTempK(b, hw.mods.intercooler, env),
      lambda: 1, exhaustK: INDUCTION_REF_EXHAUST_K, baroKpa: env.baroKpa,
      throttle: { boreM: throttleBoreM(hw.derived), coldAirIntake: !!hw.mods.intake },
      exhaust: { pipeDiaIn: hw.exhaustDia ?? STOCK_EXHAUST_DIA_IN, mods: hw.mods },
      // The charge heat at the compressor's own efficiency, a turbo's off its map or a blower's.
      intakeKAtEff: (b, eta) => chargeTempK(b, hw.mods.intercooler, env, eta),
      ...(hw.blower ? { blower: hw.blower, blowerRatio: hw.blowerRatio } : {}),
      ...(cond.spool ? { spool: cond.spool } : {}),
    });
    // The cam tables are read as the VE table is: by the pressure over the day's outside air.
    const camKpa = ambientNormalized(man.mapKpa, env.baroKpa).mapKpa;
    let next = camTargets({ cal: cal.vvt, vvt: hw.vvt, cfg: hw.cfg, rpm, mapKpa: camKpa });
    if (lobes) {
      const want = lobeTarget({ vvtCal: cal.vvt, rpm, mapKpa: camKpa, now: lobe });
      next = onLobe(hw.cfg, next, want);
      if (want !== lobe && pass < 3) { lobe = want; cam = next; continue; }
      next = onLobe(hw.cfg, next, lobe);
    }
    if (Math.abs(next.intakeAdvDeg - cam.intakeAdvDeg) < 0.5 && Math.abs(next.exhaustRetDeg - cam.exhaustRetDeg) < 0.5) break;
    cam = next;
  }
  if (hw.turboOn) steps.push({ label: 'Achieved', value: man.boostPsi });
  const veActual = veOnTheDay(hw.veTruthByPhase, rpm, man.mapKpa, cam.intakeAdvDeg, env, cam.lift);
  return { man, target, gate, steps, cam: lobes ? camStateOf(hw.cfg, cam, lobe) : cam, veActual };
}

/**
 * The settled point of an engine whose valve lift meters the air (airPath.js): the pedal asks for
 * air, the tables set lift and cam for it, the blade makes up the rest. With a turbo or a blower
 * the pedal opens the blade itself and lift follows the load the engine then reaches, because a
 * filling past the engine's own full load can only come from pressure.
 * @param {any} at
 */
function solveLiftPoint({ cal, hw, cond, rpm, loadKpa, throttleFrac, ceiling }) {
  const { env } = cond;
  const vvtCal = cal.vvt;
  const fault = cond.faults?.vvel;
  const refKpa = refAirKpa(vvtCal, rpm);
  const body = { boreM: throttleBoreM(hw.derived), displacementL: hw.derived.displacementL, coldAirIntake: !!hw.mods.intake };
  const breathing = hw.veTruthByPhase;
  const boosted = !!(hw.turboOn || hw.blower);
  const valvesAt = (load) => {
    const want = liftTargets({ vvtCal, cfg: hw.cfg, rpm, loadKpa: load });
    return { ...want, lift: liftUnderFault(hw.cfg, want.lift, fault), liftTarget: want.lift, exhaustRetDeg: 0 };
  };
  const induction = (valves, kpa, throttle) => solveInduction({
    rpm, loadKpa: kpa, turboOn: hw.turboOn, boostTargetPsi: ceiling, targetIsFinal: true, turbine: hw.turbine, compressor: hw.compressor,
    veAt: (m) => veOnTheDay(breathing, rpm, m, valves.intakeAdvDeg, env, valves.lift),
    derived: hw.derived, intakeKAt: (b) => chargeTempK(b, hw.mods.intercooler, env), lambda: 1, exhaustK: INDUCTION_REF_EXHAUST_K, baroKpa: env.baroKpa,
    ...(throttle ? { throttle: { boreM: body.boreM, coldAirIntake: body.coldAirIntake } } : {}),
    exhaust: { pipeDiaIn: hw.exhaustDia ?? STOCK_EXHAUST_DIA_IN, mods: hw.mods },
    intakeKAtEff: (b, eta) => chargeTempK(b, hw.mods.intercooler, env, eta),
    ...(hw.blower ? { blower: hw.blower, blowerRatio: hw.blowerRatio } : {}),
    ...(cond.spool ? { spool: cond.spool } : {}),
  });
  const request = requestLoadKpa({ throttleFrac, refKpa, rpm, boreM: body.boreM, displacementL: body.displacementL });
  let valves = valvesAt(request);
  let man;
  let blade = throttleFrac;
  let short = false;
  if (boosted) {
    for (let pass = 0; pass < 3; pass += 1) {
      man = induction(valves, loadKpa, true);
      const ve = veOnTheDay(breathing, rpm, man.mapKpa, valves.intakeAdvDeg, env, valves.lift);
      const next = valvesAt(airLoadOf(ve, man.mapKpa, refKpa, env));
      const settled = Math.abs(next.lift - valves.lift) < 0.2 && Math.abs(next.intakeAdvDeg - valves.intakeAdvDeg) < 0.5;
      if (settled || pass === 2) break;
      valves = next;
    }
  } else {
    const s = solveAirState({ cfg: hw.cfg, breathing, valves, requestKpa: request, refKpa, rpm, body, env });
    man = induction(valves, (s.mapKpa / env.baroKpa) * BARO_KPA, false);
    blade = s.bladeFrac; short = s.short;
  }
  const veActual = veOnTheDay(breathing, rpm, man.mapKpa, valves.intakeAdvDeg, env, valves.lift);
  return {
    man, veActual, cam: camStateOf(hw.cfg, { intakeAdvDeg: valves.intakeAdvDeg, exhaustRetDeg: 0 }, valves.lift),
    air: { loadKpa: airLoadOf(veActual, man.mapKpa, refKpa, env), requestKpa: request, bladeFrac: blade, short, lift: valves.lift, liftTarget: valves.liftTarget },
  };
}

/**
 * The crank torque the ECU believes the engine makes, which is what its torque limit holds.
 * A factory torque model works from the air it meters (Bosch ME7/MED17's torque structure:
 * air mass, spark efficiency, lambda), so the oxygen a nitrous kit adds past the air meter is
 * invisible to it: a wet shot on a torque-limited turbo engine is not trimmed back out by
 * boost, as on the real car. Without nitrous it is the point's own torque.
 * @param {{torque: number, maf: number, nitrousLbMin?: number}} pt
 * @returns {number} N·m at the crank
 */
function ecuTorqueNm(pt) {
  const crankNm = (pt.torque * NM_PER_LBFT) / DRIVETRAIN_EFF;
  if (!pt.nitrousLbMin || !(pt.maf > 0)) return crankNm;
  const n2oGps = (pt.nitrousLbMin * 453.59237) / 60;
  return crankNm * (pt.maf / (pt.maf + n2oGps * N2O_AIR_EQUIV));
}

/**
 * Brings crank torque down to a limit with the calibrated actuator, by bisection on
 * that actuator. The torque comes out of the same physics as every other point: pull
 * spark and the burn phases late, so torque falls AND the exhaust runs hotter; close the
 * throttle and there is less air; cut boost and there is less air and less heat; cut
 * cylinders and some events simply do not fire.
 *
 * @param {object} input
 * @returns {{pt: object, resolved: object, solved: object, trims?: any}}
 */
function limitTorque({ cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear, mod, limitNm }) {
  const method = cal.torque.method;
  const run = (m) => settle({ cal, hw, cond, tables, rpm, loadKpa, throttlePct, gear }, m);
  const nm = (r) => ecuTorqueNm(r.pt);
  if (method === 'fuel') {
    const base = run(mod);
    const n = hw.derived.cyl;
    const keep = Math.floor((limitNm / Math.max(1, nm(base))) * n) / n;
    return run({ ...mod, cutFrac: clamp(1 - keep, 0, 1), cutType: 'fuel' });
  }
  const knob = method === 'throttle' ? 'loadScale' : method === 'boost' ? 'boostCutPsi' : 'extraRetardDeg';
  let lo = method === 'throttle' ? E.THROTTLE_CUT_MIN : mod[knob];
  let hi = method === 'throttle' ? mod.loadScale : method === 'boost' ? mod.boostCutPsi + 40 : mod.extraRetardDeg + 35;
  let best = null;
  for (let i = 0; i < 10; i += 1) {
    const mid = (lo + hi) / 2;
    const r = run({ ...mod, [knob]: mid });
    const over = nm(r) > limitNm;
    if (method === 'throttle') { if (over) hi = mid; else { lo = mid; best = r; } } else if (over) lo = mid; else { hi = mid; best = r; }
  }
  return best ?? run({ ...mod, [knob]: method === 'throttle' ? lo : hi });
}
