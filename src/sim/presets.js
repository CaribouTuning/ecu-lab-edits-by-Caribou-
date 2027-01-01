/**
 * Pre-configured factory engines.
 *
 * Each preset is a real production engine with its published specifications, so a
 * player can start from something they recognise instead of guessing at slider
 * values. Every figure below is sourced in the comment beside it.
 *
 * WHAT "FACTORY CALIBRATION" MEANS HERE
 * Real OEM binaries (BMW MSD80, Siemens Simos 18.1) are not publicly available in a
 * form this project can source or ship. These calibrations are RECONSTRUCTIONS built
 * from what is public — factory boost, compression, published power and torque peaks
 * and typical OEM wide-open-throttle lambda — and then validated against the real
 * power figures by `tests/presets.test.js`. The test is what keeps the claim honest.
 *
 * The tables are generated from the physics rather than hand-authored, so a
 * coefficient change can never leave a stale calibration behind.
 */

import {
  COMPRESSOR_OPTS, CONFIG_OPTS, CYL_COUNT, EXHAUST_DIA_OPTS, FUEL_CHOICES, INJECTOR_OPTS, MATERIAL_OPTS, OCTANE_OPTS,
  VALVES_PER_CYL_OPTS, VALVETRAIN_OPTS, compressorWithCount, idealExhaustDiameter, turbineFitted, factoryCompressorIdx,
  compressorInUse, sequenceOf, withSequence,
} from './hardware.js';
import { blowerCurve } from './blowerPreview.js';
import { BARO_KPA, HP_TO_W, NM_PER_LBFT, PSI_TO_KPA, RHO_AIR, R_AIR } from './constants.js';
import { COEFF } from './coefficients.js';
import { GAME_LAYOUT, engineLayout, fitsGameGrid, kpaForLoad, layoutById, loadForKpa, readEcuTable, readTable } from './layouts.js';
import { chargeIndexOf } from './knock.js';
import { cycleInputsFor, knockLimitedSpark, mbtFromBurn, trappedAirGrams } from './cycle.js';
import { exhaustManifoldKpa } from './friction.js';
import { factoryLambda, fuelStrategyFor } from './factoryFuel.js';
import { peakMapKpaOf, reachableKpa } from './manifold.js';
import { mafErrorFactor } from './sweep.js';
import { chargeHeatEff, chargeTempK, exhaustTempK } from './thermo.js';
import { defaultEcuCalibration, portShareAt } from './ecu/calibration.js';
import { injectorDeadTimeMs } from './ecu/injectorData.js';
import { ECU_COEFF } from './ecu/ecuCoefficients.js';
import { vvelFactoryMaps } from './ecu/vvelMaps.js';
import { DEFAULT_ECU_HW, airBodyOf, camOf, factoryIntakeSchedule, intakeCamAt, portKitOf, scheduledVeAt, tankFuel, veTruthByPhaseFor, wideOpenFillKpa } from './ecu/context.js';
import { manifoldAt } from './ecu/airPath.js';
import { onLobe } from './ecu/lobes.js';
import { camStateOf } from './lift.js';
import { deacCylinders } from './deactivation.js';
import { read2 } from './ecu/ecuTables.js';
import { factoryPedalRequest } from './ecu/pedalRequest.js';
import { VVT_OPTS, burnedAtPhase, veAtPhase } from './ecu/vvt.js';
import { deriveEngine, springRateFor } from './engine.js';
import { BOTTOM_END_OPTS, DEFAULT_BOTTOM_END } from './bottomEnd.js';
import { clamp, curveAt, interp1 } from './math.js';
import { portKitBlend, stagedPortShare } from './point.js';
import { inductionAtFullThrottle, inductionAtMap } from './turbo.js';
import { FACTORY_SPARK, factorySparkAt } from './factorySpark.js';
import { compressorMap } from './compressorMap.js';
import {
  CURVE_RPM, effectiveMafFactor, IDLE_COLUMN_MAX_RPM, interpolationRoomDeg, OPEN_LOOP_KPA, RPM, SPARK_MAX_DEG,
  SPARK_MIN_DEG,
} from './tables.js';

/**
 * How far below the knock limit a factory calibration sits, in degrees.
 *
 * Manufacturers leave margin for fuel quality, altitude, heat soak and engine
 * wear — they do not calibrate to the edge the way a dyno tune can. This margin is
 * one reason the factory tune is beatable; the rest is the maker's own full-load
 * spark and mixture, engine by engine (factorySpark.js, factoryFuel.js).
 *
 * Exported deliberately, not because anything outside this module currently imports
 * it: it is part of this module's documented interface (the number a reader or a
 * future test needs to know "how much margin is a factory tune leaving on the
 * table"), not leftover surface.
 */
export const FACTORY_KNOCK_MARGIN_DEG = 2;

/**
 * @typedef {object} Preset
 * @property {string} id
 * @property {string|null} [fuelPlanId] the factory engine whose fuel strategy this one runs, when it is not itself one (stockCalibrationFor)
 * @property {string|null} [stockOfId] the factory engine this calibration is the stock one of, when it is not itself that preset: RESET ALL TO STOCK (stockCalibrationFor)
 * @property {string} name
 * @property {string} manufacturer
 * @property {string} years
 * @property {string} blurb
 * @property {object} factory published ratings; `torqueCapped`: rated as a torque plateau the
 *   factory engine computer holds with its torque limit (factoryCalibration)
 * @property {import('./engine.js').EngineConfig} engine
 * @property {object} induction
 * @property {{injectorIdx: number, exhaustDiaIdx: number, octaneIdx: number,
 *   ethanolPct?: number, plugGapMm?: number}} parts `octaneIdx` indexes FUEL_CHOICES; `ethanolPct` is what a
 *   flex tank holds (E0 if absent)
 * @property {object} mods
 * @property {object} [fuel] the tank's fuel (`tankFuel`), when it is not one of OCTANE_OPTS
 *   by index: a flex-fuel blend. A catalogue preset names its pump fuel by index instead
 * @property {number} [bottomEndRatedRpm] the speed the factory pistons and rods are rated to,
 *   when it is not the published limiter
 */

/**
 * US regular, 87 AKI: what GM calibrated its truck engines (LM7, LQ4, LR4) for. Their stock
 * calibrations run their spark for it (docs/realism.md), and a truck's owner fills it.
 */
const REGULAR_87 = FUEL_CHOICES.findIndex((f) => f.label === '87');

/** @type {Preset[]} */
export const ENGINE_PRESETS = [
  {
    id: 'vq35de-revup',
    name: 'Nissan VQ35DE Rev-Up',
    manufacturer: 'Nissan',
    years: '2005-2006',
    blurb: 'The high-revving 350Z engine this simulator was originally calibrated around. Its naturally aspirated V6 is the cleanest starting point for learning what the stock tables and hardware are doing.',
    factory: {
      crankHp: 300, crankHpRpm: 6400,   // 300 hp @ 6400 rpm
      crankTq: 260, crankTqRpm: 4800,   // 260 lb-ft @ 4800 rpm
      displacementL: 3.50,
    },
    engine: {
      // FITTED, not measured. Owners put the stock rods at about 400 whp under boost
      // (forums.nicoclub.com/boost-max-psi-on-a-vq35de-t451326.html); 82 bar is what this model reads
      // there. The stock tune peaks at 65.
      peakPressureLimitBar: 82,
      configuration: 'V6',
      // Nissan's 2006 350Z specifications publish 95.5 x 81.4 mm and 10.3:1.
      // These are also the geometry and compression the simulator's generic default
      // was calibrated around. The factory 7000 RPM limit replaces that default's
      // deliberately generic 7500 RPM ceiling here.
      bore: 95.5, stroke: 81.4,
      compression: 10.3,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port', // sequential multi-port
      // DOHC, four valves, direct-acting buckets with shims (Nissan parts list: intake valve
      // shim buckets; Tomei: 'conventional direct-acting valve train').
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
      // Cams, measured, from Jim Wolf Technology's spec card for the VQ35 (jimwolftechnology.com,
      // cam_spec_card_vq35_incl_revup.pdf, 'Stock to compare'): Nissan's 248 / 248 degrees are
      // 214 at 0.050 inch over the stock lash, 0.417 in lift, both lobes centred 126 degrees from
      // TDC with the phasers parked.
      camDuration: 214, exhaustCamDuration: 214, intakeLiftMm: 10.59, exhaustLiftMm: 10.59, springRate: 60,
      iclDeg: 126, lsaDeg: 126,
      // Valves 37.0-37.3 / 31.2-31.5 mm (engine-specs.net, from Nissan's service data; Ferrea's
      // stock-size exhaust valve is 31.35). Ports: no Rev-Up head on a bench was found, so the
      // earlier DE head's 283 / 185 cfm (the vq35hr's source), which the Rev-Up's is no worse than.
      intakeValveMm: 37.15, exhaustValveMm: 31.35, intakePortCfm: 283, exhaustPortCfm: 185,
      // No measured runner length was found (the Rev-Up's upper half alone is about 150 mm; its
      // manifold is shorter than the earlier DE's). This one puts the engine's power within 2% of
      // Nissan's, on the cam card above, and its flat top at the 6400 RPM Nissan rates it at.
      runnerMm: 415,
      // Phasers on both cams, hydraulic on the intake and electromagnetic on the exhaust (Ward's
      // Auto; Nissan's CVTCS). Their range is not published: the model's usual (ecu/vvt.js).
      vvt: 'dual',
      redline: 7000,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // 650 ± 50 warm in neutral (Nissan/Infiniti 2006 service data).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 0, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'vq35de',
    name: 'Nissan VQ35DE',
    manufacturer: 'Nissan',
    years: '2003-2005',
    blurb: 'The first 350Z engine: shorter cams and longer runners than the Rev-Up that followed, so it pulls harder low down and runs out sooner. The one most Z cam tests were done on.',
    factory: {
      crankHp: 287, crankHpRpm: 6200,   // 287 hp @ 6200 rpm
      crankTq: 274, crankTqRpm: 4800,   // 274 lb-ft @ 4800 rpm
      displacementL: 3.50,
    },
    engine: {
      // The Rev-Up's stock-rod limit (above).
      peakPressureLimitBar: 82,
      configuration: 'V6',
      bore: 95.5, stroke: 81.4, compression: 10.3,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
      // Cams, measured, from Jim Wolf Technology's spec card (see vq35de-revup): Nissan's 240
      // exhaust / 238 intake degrees are 205.5 at 0.050 inch (206 here), 0.377 in lift, the intake centred
      // 125 degrees after TDC and the exhaust 112 before it, the phaser parked.
      camDuration: 206, exhaustCamDuration: 206, intakeLiftMm: 9.57, exhaustLiftMm: 9.57, springRate: 60,
      iclDeg: 125, lsaDeg: 118.5,
      // Valves as the Rev-Up's; ports this head's own on a flow bench (the vq35hr's source).
      intakeValveMm: 37.15, exhaustValveMm: 31.35, intakePortCfm: 283, exhaustPortCfm: 185,
      // No measured length was found. This one meets Nissan's 287 hp, and with it Jim Wolf's C2
      // cams gain what MotoIQ measured on the same parts (tests/published-dyno.test.js).
      runnerMm: 480,
      vvt: 'intake', // continuous on the intake cam only (CVTCS)
      redline: 6600,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // As the Rev-Up's: 650 ± 50.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 0, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'vq35hr',
    name: 'Nissan VQ35HR',
    manufacturer: 'Nissan',
    years: '2007-2016',
    blurb: 'A high-revving naturally aspirated V6 — the reference point for what an engine makes without boost. Rewards cam and exhaust work, punishes anyone hoping for torque down low.',
    factory: {
      crankHp: 306, crankHpRpm: 6800,   // 306 hp @ 6800 rpm
      crankTq: 268, crankTqRpm: 4800,   // 268 lb-ft @ 4800 rpm
      displacementL: 3.50,
    },
    engine: {
      configuration: 'V6',
      bore: 95.5, stroke: 81.4,          // 95.5 x 81.4 mm
      compression: 10.6,                 // 10.6:1
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port', // sequential multi-port
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat', // as the DE: direct-acting buckets
      // Cams from the same card as the Rev-Up's: 248 / 248 degrees, 214 at 0.050 inch, 0.415 in
      // lift, the intake centred 122 degrees after TDC and the exhaust 124 before it, parked.
      // The spring rate carries the 7500 redline with margin to spare.
      camDuration: 214, exhaustCamDuration: 214, intakeLiftMm: 10.54, exhaustLiftMm: 10.54, springRate: 68,
      iclDeg: 122, lsaDeg: 123,
      // Valves 36.6-36.9 / 30.2-30.5 mm, the later VQ35's (engine-specs.net).
      intakeValveMm: 36.75, exhaustValveMm: 30.35,
      // Ports on a flow bench: the HR head flows about 304 cfm intake and 208 cfm exhaust per
      // cylinder at full lift, against about 283 and 185 for a stock (non-Rev-Up) DE head (Gord
      // Bush's HR vs DE flow test, data credited to SGSash / onpointdyno, my4dsc.com "VQ35 HR vs
      // DE Head Flow", 2018, read off its charts to about 3 cfm; the test pressure is not stated,
      // and 28 inches of water is the standard these figures are taken as). Estimated from the
      // valves instead, the model gave the HR the DE's ports, 200 and 141 cfm, and the HR fell
      // about 9% short of its rating.
      intakePortCfm: 304, exhaustPortCfm: 208,
      // Phasers as the Rev-Up's. The runner, unpublished, is the length that peaks at Nissan's
      // 6800 RPM: the HR's straight ports and twin plenums make it the shortest of the three.
      runnerMm: 380, vvt: 'dual',
      redline: 7500,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // The VQ35's 650 ± 50.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // The 315 cc option, the smallest the parts list carries and the nearest to the real
    // engine's (about 290 cc): a factory injector runs about 75-85% duty at peak power.
    // It was the 550 here, which left a stock engine at 44%.
    parts: { injectorIdx: 0, exhaustDiaIdx: 1, octaneIdx: 1 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'vq37vhr',
    name: 'Nissan VQ37VHR',
    manufacturer: 'Nissan',
    years: '2008-2020',
    blurb: 'The V6 whose intake valves meter the air. VVEL varies how far and how long they open, so at part load the throttle plate does less of the work and the intake sits nearer outside pressure.',
    factory: {
      crankHp: 332, crankHpRpm: 7000,   // 332 hp @ 7000, 270 lb-ft @ 5200: Nissan's 370Z press kit
      crankTq: 270, crankTqRpm: 5200,   // (usa.nissannews.com); SAE net per Ward's on the G37's 330
      displacementL: 3.70,
    },
    engine: {
      configuration: 'V6',
      bore: 95.5, stroke: 86.0, compression: 11.0, // Nissan's G37 service manual, EM section
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
      // Intake cam: the VVEL link at the factory's largest setting, 72 cam degrees from opening to
      // full lift. That is the manual's own 288-degree event (intake shuts 82 after BDC, opens 63
      // before TDC advanced), about 250 at 0.050 inch, centred 118 after TDC with the phaser parked
      // (EcuTek's 370Z tuning guide). Exhaust: the manual's 256 degrees, centred 116 before TDC;
      // its lift is not published, so it takes the HR's 10.54 mm, which makes it 220 at 0.050.
      camDuration: 250, exhaustCamDuration: 220, intakeLiftMm: 11.79, exhaustLiftMm: 10.54,
      springRate: 70, // fitted: carries 7500 with the HR's margin
      iclDeg: 118, lsaDeg: 117,
      intakeValveMm: 36.75, exhaustValveMm: 30.35, // 36.6-36.9 / 30.2-30.5 mm, the same manual
      // No flow bench figure for this head was found: the HR's ports, whose valves it shares.
      intakePortCfm: 304, exhaustPortCfm: 208,
      runnerMm: 290, // fitted to the rating; no published length was found
      vvt: 'intake', intakePhaserDeg: 65, // the VTC's range in the manual and in EcuTek's tables
      // VVEL (lift.js). The setting is cam degrees from opening to full lift. Range and the control
      // shaft's law: EcuTek's "VVEL Control Shaft Angle to Duration", 26.6 to 77. Lift: EcuTek gives
      // 0.75 mm at 25 and 11.5 at 70, Nissan's JSME award paper 12.5 at the most the parts reach;
      // straight lines between those points are an estimate. The intake may open no earlier than
      // the manual's 63 degrees before TDC, which is where the ECU's valve-to-piston limit is put.
      lift: {
        type: 'continuous', min: 26.6, max: 77, nominal: 72, step: 5.04, maxOpenBtdc: 63, maps: 'vvel',
        law: [[25, 0.75], [70, 11.5], [77, 12.5]],
      },
      redline: 7500,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // The VQ family's 650 ± 50, taken for this one.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // The real injectors are 370 cc at 84% duty (EcuTek). The parts list has no 370, and the 315
    // would run past 90%, so it takes the 440 and shows a lower duty than the car's. The dual
    // exhaust is fitted as one 3.0 inch pipe, the size that meets the rating.
    parts: { injectorIdx: 1, exhaustDiaIdx: 2, octaneIdx: 1 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'n54',
    name: 'BMW N54',
    manufacturer: 'BMW',
    years: '2006-2013',
    blurb: 'A twin-turbo straight six running unusually high compression for a boosted engine. Famous for leaving power on the table from the factory — which makes it the best argument in the app for why tuning exists.',
    factory: {
      crankHp: 302, crankHpRpm: 5800,   // 302 hp @ 5800 rpm
      crankTq: 295, crankTqRpm: 3000,   // 295 lb-ft, flat 1400-5000
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 2.98,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I6',
      bore: 84.0, stroke: 89.6,          // 84 x 89.6 mm
      compression: 10.2,                 // 10.2:1 — high for a turbo engine, thanks to DI
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct', factoryFuelPlan: 'n54', // BMW High Precision Injection: piezo, direct only
      // DOHC, four valves; roller finger followers on hydraulic lash adjusters, as BMW's
      // later B58 (an inference for the N54, not a sourced figure).
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Cams: the OEM figures Cat Cams lists against its N54 set are 239 degrees intake and
      // 263 exhaust at 0.1 mm valve lift, 9.6 / 9.7 mm maximum lift (5150autosport.com, 'Cat
      // Cams camshaft set BMW N54').
      camDuration: 184, exhaustCamDuration: 206, intakeLiftMm: 9.6, exhaustLiftMm: 9.7, springRate: 58,
      // Valves 31.4 / 28.0 mm (BMW's N54 technical data, workshop-manuals.com).
      intakeValveMm: 31.4, exhaustValveMm: 28,
      // Double VANOS. BMW gives the later N55 50 / 50 degrees and calls it more than the N54's
      // without a figure for this one, so the model's usual range (ecu/vvt.js).
      vvt: 'dual',
      redline: 7000,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('td03-10tk3'),
      // Two small turbos (Mitsubishi TD03s), each with its own turbine and compressor.
      // Backpressure is solved from turbine flow area, not assumed proportional to boost,
      // so the count is load-bearing: a pair of small housings passes twice the exhaust of
      // one before it starts choking, and a pair of small compressors twice the air, which
      // is the whole reason a manufacturer fits two small turbos instead of one big one.
      turbineCount: 2,
      // Twin small turbos spool early (0.6 bar / 8.5 psi target by 2500), and a stock 335i
      // still held 8.75 psi at 5545 RPM (official.bankspower.com, '2007 BMW 335i Dyno Test').
      // The torque limit trims it to the rating, on the spark BMW runs (factorySparkTurbo.js):
      // about 6-7 psi here, because the model fills a little better per psi than the real engine.
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 2500 ? 7 : 8.5)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 3, exhaustDiaIdx: 2, octaneIdx: 1 },
    // The factory intercooler, small and quickly heat soaked. Banks' stock 335i (8.75 psi, 17-20 °C
    // day) had 124-151 °F in the manifold from 5000 to 6600 RPM, and 159-213 °F on Stage 1. Against
    // what a 70% compressor puts out, that removes about 45% of the heat at the start of the pull and
    // under a quarter at its end; 35% is the middle (official.bankspower.com/?p=1687).
    mods: { intake: false, exhaust: false, headers: false, intercooler: 0.35 },
  },
  {
    id: 'b58-m0',
    name: 'BMW B58B30M0',
    manufacturer: 'BMW',
    years: '2016-2018',
    blurb: 'One twin-scroll turbo where the N54 ran two, and 11.0:1 compression no 2006 turbo engine could have run — two BMW turbo-six generations apart. Load it next to the N54 to see what a decade of combustion development actually bought.',
    factory: {
      crankHp: 320, crankHpRpm: [5500, 6500],  // plateau-rated
      crankTq: 330, crankTqRpm: 1380,          // 330 lb-ft, flat 1380-5000
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 3.00,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I6',
      bore: 82.0, stroke: 94.6,          // 82 x 94.6 mm
      compression: 11.0,                 // 11.0:1 — higher than the N54, two generations back
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct', factoryFuelPlan: 'b58-m0', // solenoid direct injection, no port injectors
      // DOHC, four valves, roller finger followers ('roller drag lever', BMW part 11337640533).
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Cams: no factory figure for this engine's lobes was found, only aftermarket ones, so
      // both durations are FITTED, on the gas-exchange model through the app's own pull, to
      // the published power and torque; the exhaust lobe is given the intake's for want of a
      // source.
      camDuration: 204, exhaustCamDuration: 204, springRate: 60,
      // Valves 30.1 / 28.5 mm (Supertech's standard-size B58 listing).
      intakeValveMm: 30.1, exhaustValveMm: 28.5,
      // Double VANOS; its range is not published, so the model's usual (ecu/vvt.js).
      vvt: 'dual',
      redline: 7000,
      gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      turboOn: true, turbineIdx: 1, compressorIdx: factoryCompressorIdx('b58'),
      // One twin-scroll turbo rather than the N54's pair. A twin-scroll housing keeps
      // the exhaust pulses of the two cylinder groups separated right up to the
      // turbine, so a single larger turbo spools nearly as early as two small ones —
      // which is why peak boost is commanded from just above idle and the torque
      // plateau is rated from 1380. It then tapers toward redline for the same reasons
      // the N54's does: backpressure and heat.
      //
      // PEAK is the published figure — 13 psi, ~0.9 bar. The top end is what owners log on a stock
      // car, 10.5 psi at 6500 RPM (f30.bimmerpost.com, B58 log review thread, the row the stock
      // spark comes from too); between the two is a straight line, an ESTIMATE. The model reports
      // more torque per unit of manifold pressure than the real engine makes, so the engine
      // computer's torque limit, which holds the rating, runs it several psi under this target.
      boost: [0, 13, 13, 12.4, 11.8, 11.1, 10.5, 10],
    },
    parts: { plugGapMm: 0.8, injectorIdx: 3, exhaustDiaIdx: 2, octaneIdx: 1 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'b58-m1',
    name: 'BMW B58B30M1',
    manufacturer: 'BMW',
    years: '2019-present',
    blurb: 'The same three litres with more boost and a far sharper calibration — 382 hp from an identical short block. What the Golf R is to the GTI, one engine family later.',
    factory: {
      // BMW rates it over a band, as it does the M0: 285 kW (382 hp) at 5800-6500 rpm in its
      // own technical data (BMW Thailand M340i xDrive spec sheet; BMW Canada 2020MY product
      // guide, 'engine speed at maximum power' to 6500). Launch press kits quote 5800 alone.
      crankHp: 382, crankHpRpm: [5800, 6500],  // plateau-rated
      crankTq: 369, crankTqRpm: 1800,   // 369 lb-ft, flat 1800-5000
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 3.00,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I6',
      bore: 82.0, stroke: 94.6,
      compression: 11.0,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct', factoryFuelPlan: 'b58-m1', // solenoid direct injection, no port injectors
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Same short block and head as the M0.
      camDuration: 190, exhaustCamDuration: 190, springRate: 62,
      // Valves 30.1 / 28.5 mm (Supertech's standard-size B58 listing).
      intakeValveMm: 30.1, exhaustValveMm: 28.5,
      // Double VANOS; its range is not published, so the model's usual (ecu/vvt.js).
      vvt: 'dual',
      redline: 7000,
      gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      turboOn: true, turbineIdx: 1, compressorIdx: factoryCompressorIdx('b58'),
      // The revised engine runs meaningfully more boost than the M0 through the same
      // architecture — roughly 1.2 bar against 0.9. Nothing about the short block
      // changed, which is the entire lesson of shipping both.
      //
      // Peak is the published 17 psi and does not move. The shape is fitted: no stock M1 boost log
      // was found. 17 psi to 2500, then a taper to about 10.75 psi at the 7000 limiter, near the
      // 10.5 owners log on a stock M0 at 6500. The torque limit trims it to the rating below that.
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 3500 ? 17 : r < 4500 ? 14
        : r < 6500 ? 12 : r < 7500 ? 11 : 10.5)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 4, exhaustDiaIdx: 2, octaneIdx: 1 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'ea888-gti',
    name: 'VW EA888.3 (GTI)',
    manufacturer: 'Volkswagen',
    years: '2013-2021',
    blurb: 'A small, heavily boosted four with a long stroke and a broad torque plateau. Same short block as the Golf R below — the difference is entirely turbo and calibration, which is the point.',
    factory: {
      crankHp: 220, crankHpRpm: [4700, 6200],  // plateau-rated
      crankTq: 258, crankTqRpm: 1500,
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 1.98,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I4',
      bore: 82.5, stroke: 92.8,          // 82.5 x 92.8 mm
      compression: 9.6,                  // 9.6:1
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'direct', factoryFuelPlan: 'ea888-gti',
      // DOHC, four valves; roller finger followers (an inference: the layout VW's modern
      // four-valve heads use, not a sourced figure for the EA888.3).
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Direct injection only: the North American EA888.3 has no port injectors (the European
      // one is dual-injected).
      camDuration: 210, exhaustCamDuration: 210, springRate: 54,
      // Phasers on both cams (Audi self-study programme 606); 60 degrees on the intake, as VW gives
      // the generation before (automotivetechinfo.com, '2.0L EA888 TSI Engine').
      vvt: 'dual', intakePhaserDeg: 60,
      redline: 6500,
      idleRpm: 750, // ESTIMATE.
    },
    induction: {
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('is20'),
      // IHI IS20, the factory compressor (hardware.js). VW rates 258 lb-ft from 1500 RPM; in
      // this model that needs about 16 psi there, so the target asks for it and the engine
      // computer's torque limit holds the plateau above it (factoryCalibration), as VW's
      // load-based computer does. DERIVED FROM THE RATING: no stock IS20 boost log at 1500 RPM
      // was found. Then the ECU eases off toward redline the way the N54's does.
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 2500 ? 16 : r < 3500 ? 14
        : r < 4500 ? 13 : r < 5500 ? 11.2 : r < 6500 ? 9.5 : 8.5)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 2, exhaustDiaIdx: 1, octaneIdx: 1 },
    // The stock intercooler as ECS Tuning measured it on a tuned Mk7 (289 whp): 84% at 4500 RPM, 75%
    // at 5500, 67% at 6250 as it heat soaks through the pull. The figure at 5500 stands for the pull.
    // https://assets.ecstuning.com/edoc/PDF_23624_Volkswagen_MK7_Front_Mount_Intercooler_Testing_Results.pdf
    mods: { intake: false, exhaust: false, headers: false, intercooler: 0.75 },
  },
  {
    id: 'ea888-r',
    name: 'VW EA888.3 (Golf R)',
    manufacturer: 'Volkswagen',
    years: '2015-2021',
    blurb: 'The same 2.0 litre block with the larger IS38 turbo and a far more aggressive calibration. Compare it against the GTI preset to see how much of an engine is decided after the metal is cast.',
    factory: {
      crankHp: 292, crankHpRpm: [5400, 6500],  // plateau-rated
      crankTq: 280, crankTqRpm: 1800,
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 1.98,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I4',
      bore: 82.5, stroke: 92.8,
      compression: 9.6,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'direct', factoryFuelPlan: 'ea888-r',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Direct injection only, as the GTI.
      camDuration: 190, exhaustCamDuration: 190, springRate: 54,
      // Phasers on both cams (Audi self-study programme 606); 60 degrees on the intake, as VW gives
      // the generation before (automotivetechinfo.com, '2.0L EA888 TSI Engine').
      vvt: 'dual', intakePhaserDeg: 60,
      redline: 6800,
      idleRpm: 750, // ESTIMATE.
    },
    induction: {
      turboOn: true, turbineIdx: 1, compressorIdx: factoryCompressorIdx('is38'),
      // IS38 at 1.2 bar / 17.4 psi, held through the mid-range where this engine's
      // plateau torque is rated, then the same top-end taper as the smaller turbos
      // above — a bigger compressor gives it less of a fall-off, which is exactly
      // the point of the upgrade over the GTI's IS20. From 1500 RPM it asks for the 16 psi
      // VW's rated 280 lb-ft at 1800 needs in this model (DERIVED FROM THE RATING; the torque
      // limit holds the plateau).
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 2500 ? 16 : r < 3500 ? 17
        : r < 4500 ? 17 : r < 5500 ? 16.5 : r < 6500 ? 15.8 : 15.2)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 4, exhaustDiaIdx: 1, octaneIdx: 1 },
    // The stock intercooler as ECS Tuning measured it on a tuned Mk7 (289 whp): 84% at 4500 RPM, 75%
    // at 5500, 67% at 6250 as it heat soaks through the pull. The figure at 5500 stands for the pull.
    // https://assets.ecstuning.com/edoc/PDF_23624_Volkswagen_MK7_Front_Mount_Intercooler_Testing_Results.pdf
    mods: { intake: false, exhaust: false, headers: false, intercooler: 0.75 },
  },
  // ---------------------------------------------------------------------------------
  // PUSHROD V8s. Two valves per cylinder worked by pushrods and roller lifters, so the
  // valvetrain, valve area and friction inputs (engine.js, friction.js) are what make
  // these engines differ from the overhead-cam set above, not a per-engine factor.
  //
  // As for every preset, `camDuration` is the one fitted input: the simulator's single
  // duration stands in for a real cam card, and is set where peak POWER lands on the
  // published figure. Torque, and the speeds at which power and torque peak, are then
  // predictions, and `tests/presets.test.js` holds them to the same bands as the rest.
  // GM's Gen III engines run the GM measured friction level (`older`): that level IS
  // GM's measured friction for this family ("Friction Torque" in the factory
  // calibrations of the LM7, LR4 and two Vortec small-blocks; see friction.js), so for
  // these it is in-sample, not a prediction.
  //
  // Intake valve sizes are cylinder-head casting figures from enthusiast references
  // (2.00 in on the 241/243/317 castings, 1.89 in on the 706/862 truck castings), not
  // GM documents; they set the valve area the gas-exchange model flows through.
  {
    id: 'ls1',
    name: 'GM LS1 (C5 Corvette)',
    manufacturer: 'GM',
    years: '2001-2004',
    blurb: 'The all-aluminium small-block that started the LS family. Pushrods and two big valves per cylinder make strong torque from a mild cam; a good engine for learning how a big naturally aspirated V8 fills.',
    factory: {
      // GM's 2004 Corvette specifications: 350 hp @ 5600, 375 lb-ft @ 4400 with the
      // manual (360 lb-ft @ 4000 with the automatic). corvetteactioncenter.com/specs/c5/2004
      crankHp: 350, crankHpRpm: 5600,
      crankTq: 375, crankTqRpm: 4400,
      displacementL: 5.67,
    },
    engine: {
      configuration: 'V8',
      // 99.0 x 92.0 mm, 10.1:1, 6000 RPM limit (GM 2004 Corvette specifications).
      bore: 99.0, stroke: 92.0,
      compression: 10.1,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 50.8,
      frictionLevel: 'older',
      // Cams: GM 12561721, which Chevrolet Performance lists as the stock cam of the 2001-2004
      // LS1 as well as the LQ4 and LQ9: 196 / 201 degrees at 0.050 inch, 116 degree lobe
      // separation, 0.467 / 0.479 in lift (Chevrolet Performance camshaft listing). Installed
      // straight up on that separation, as for every pushrod engine here: no ground-in advance
      // is published.
      // Head: the 241 casting, 2.00 / 1.55 in valves, benched at 28 inches of water in Speed
      // Parts Testing's LS cathedral-port head test (speedmaster79.com, 'The Ultimate Chevrolet
      // LS Cylinder Head Test'): 244 cfm intake and 206 cfm exhaust at peak (193 exhaust at
      // 0.500 in). Estimated from the valves, the model gave the exhaust port 154 cfm.
      intakePortCfm: 243, exhaustPortCfm: 206, exhaustValveMm: 39.4,
      camDuration: 196, exhaustCamDuration: 201, intakeLiftMm: 11.86, exhaustLiftMm: 12.17,
      lsaDeg: 116, iclDeg: 116, springRate: 60,
      // Runner: 262 mm in the LS1 / LS6 car intake (corvetteforum.com, 'Intake specifications') and
      // about 90 mm of port to the valve.
      runnerMm: 350,
      redline: 6000,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // The automatic's 650 in neutral; six-speed cars hold 800 (ls1tech.com 639307).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // Factory injectors are about 28-29 lb/hr (about 300 cc/min); the 315 cc option is
    // the nearest. Twin 2.5 in pipes have about the flow area of one 3.5 in pipe.
    parts: { injectorIdx: 0, exhaustDiaIdx: 3, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'ls6',
    name: 'GM LS6 (Cadillac CTS-V)',
    manufacturer: 'GM',
    years: '2004-2005',
    blurb: 'The LS1 with the Z06 treatment: higher compression, better-flowing heads and a bigger cam. It makes its power higher in the rev range, which is where the bigger cam earns its keep.',
    factory: {
      // 400 hp @ 6000, 395 lb-ft @ 4800 (Cadillac CTS-V specifications; MotorWeek
      // road test #2324). The Corvette Z06's version is rated 405 / 400.
      crankHp: 400, crankHpRpm: 6000,
      crankTq: 395, crankTqRpm: 4800,
      displacementL: 5.67,
    },
    engine: {
      configuration: 'V8',
      // 99 x 92 mm and 10.5:1 (GM); 6500 RPM limit.
      bore: 99.0, stroke: 92.0,
      compression: 10.5,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 50.8,
      frictionLevel: 'older',
      // Cams: GM 12565308, the 2002-2004 LS6 cam, 204 / 218 degrees at 0.050 inch, 0.550 /
      // 0.547 in lift, 117.5 degree lobe separation (GM's listing; the exhaust lift as
      // corrected by GM's engineers on ls1tech.com, 'LS6 camshaft specs').
      // Exhaust: 195 cfm at 0.550 in, the 1.55 in valve (ls1tech.com, '862/706 vs 243').
      intakePortCfm: 278, exhaustPortCfm: 195, exhaustValveMm: 39.4,
      // Springs: GM fitted the LS6 with a stiffer spring than the LS1's (the 'LS6 spring' LS1
      // owners fit to rev past 6,000). The slider is set where it holds the valves on this cam
      // COEFF.SPRING_MARGIN_RPM past the limiter on a pushrod valvetrain, as GM sized it.
      camDuration: 204, exhaustCamDuration: 218, intakeLiftMm: 13.97, exhaustLiftMm: 13.89,
      lsaDeg: 117.5, iclDeg: 117.5, springRate: 74,
      // Runner: 262 mm in the LS1 / LS6 car intake (corvetteforum.com, 'Intake specifications') and
      // about 90 mm of port to the valve.
      runnerMm: 350,
      redline: 6500,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 800, // Six-speed only, as the manual LS1's 800 (ls1tech.com 639307).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 0, exhaustDiaIdx: 3, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'lq4',
    name: 'GM LQ4 Vortec 6000',
    manufacturer: 'GM',
    years: '1999-2007',
    blurb: 'The iron-block 6.0 truck engine, and one of the most popular engines to turbocharge: low compression, a strong bottom end and a mild cam that makes torque everywhere.',
    factory: {
      // The LQ4 carried several ratings. 325 hp @ 5200 and 370 lb-ft @ 4000 is the 2001
      // GMC Sierra C3's (also the Yukon Denali and Suburban LTZ range). The heavy-duty
      // trucks' 300 hp @ 4400 is a separate calibration that peaks far lower; this
      // preset does not reproduce that one.
      crankHp: 325, crankHpRpm: 5200,
      crankTq: 370, crankTqRpm: 4000,
      displacementL: 5.97,
    },
    engine: {
      configuration: 'V8',
      // 101.6 x 92 mm, 9.4:1; iron block, aluminium 317 heads. 5600 RPM is the fuel
      // cut-off in GM's truck calibrations.
      bore: 101.6, stroke: 92.0,
      compression: 9.4,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 50.8,
      frictionLevel: 'older',
      // Cams: GM 12561721, the stock cam for the LQ4 and LQ9, 196 / 201 degrees at 0.050 inch,
      // 0.467 / 0.479 in lift, 116 degree lobe separation (Chevrolet Performance camshaft
      // listing; michiganmotorsports.com stock-replacement LQ4 cam).
      // Head: the 317 casting, which the Sloppy Mechanics LS head wiki ('LSX Head cast numbers /
      // flow / swap info') benches beside the LS1's 241 on one table: 240 cfm peak intake against the
      // 241's 227. Carried onto the 28 inch bench the LS1's 243 cfm comes from by that ratio.
      // Exhaust as the 243 casting's, whose large-chamber version it is.
      intakePortCfm: 257, exhaustPortCfm: 195, exhaustValveMm: 39.4,
      camDuration: 196, exhaustCamDuration: 201, intakeLiftMm: 11.86, exhaustLiftMm: 12.17,
      lsaDeg: 116, iclDeg: 116, springRate: 60,
      // The Gen III truck intake manifold, one part on the 4.8, 5.3 and 6.0. No published
      // runner length was found; 300 mm is the model's own tuned length for the 5.3.
      runnerMm: 300,
      redline: 5600,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 600, // Stock LS 550-600 (hpacademy.com, LS idle tuning).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // GM rates its trucks on 87 regular, which this game's fuel list does not carry; 91
    // is the nearest, and a factory calibration on 91 is no more knock-limited than on 87.
    parts: { injectorIdx: 0, exhaustDiaIdx: 2, octaneIdx: REGULAR_87 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'lm7',
    name: 'GM LM7 Vortec 5300',
    manufacturer: 'GM',
    years: '2004-2007',
    blurb: 'The 5.3 from millions of Silverados and Tahoes. Iron block, small-port truck heads and a mild cam: built for torque and longevity, and the cheapest way into an LS swap.',
    factory: {
      // 295 hp @ 5200 and 335 lb-ft @ 4000 (2004-2007 rating; 285 / 325 before).
      crankHp: 295, crankHpRpm: 5200,
      crankTq: 335, crankTqRpm: 4000,
      displacementL: 5.33,
    },
    engine: {
      configuration: 'V8',
      // 96 x 92 mm, 9.5:1; the 4.8's bore with the 6.0's stroke.
      bore: 96.0, stroke: 92.0,
      compression: 9.5,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 48.0,
      frictionLevel: 'older',
      // Cams: the 1999-2006 LM7 truck cam, 191 / 190 degrees at 0.050 inch, 0.457 / 0.466 in
      // lift, 114 degree lobe separation (OnAllCylinders, 'LM7 5.3L Vortec 5300 Engine Specs').
      // Head: the 706 / 862 casting, which the Sloppy Mechanics LS head wiki ('LSX Head cast numbers /
      // flow / swap info') benches beside the LS1's 241 on one table: 226 cfm peak intake against the
      // 241's 227. Carried onto the 28 inch bench the LS1's 243 cfm comes from by that ratio.
      // The same 1.55 in exhaust valve as the LS1's, through a port no bench table was found for.
      intakePortCfm: 243, exhaustValveMm: 39.4,
      camDuration: 191, exhaustCamDuration: 190, intakeLiftMm: 11.61, exhaustLiftMm: 11.84,
      lsaDeg: 114, iclDeg: 114, springRate: 60,
      // The Gen III truck intake manifold, one part on the 4.8, 5.3 and 6.0. No published
      // runner length was found; 300 mm is the model's own tuned length for the 5.3.
      runnerMm: 300,
      redline: 5800,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 600, // Stock LS 550-600 (hpacademy.com, LS idle tuning).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 0, exhaustDiaIdx: 2, octaneIdx: REGULAR_87 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'lr4',
    name: 'GM LR4 Vortec 4800',
    manufacturer: 'GM',
    years: '2005-2006',
    blurb: 'The short-stroke 4.8: the 5.3 with 9 mm less stroke. It needs revs to make power, so it shows plainly how stroke trades torque for engine speed.',
    factory: {
      // 285 hp @ 5200 and 295 lb-ft @ 4000 (2005-2006 rating).
      crankHp: 285, crankHpRpm: 5200,
      crankTq: 295, crankTqRpm: 4000,
      displacementL: 4.81,
    },
    engine: {
      configuration: 'V8',
      // 96 x 83 mm, 9.4:1.
      bore: 96.0, stroke: 83.0,
      compression: 9.4,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port',
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 48.0,
      frictionLevel: 'older',
      // Cams: the 4.8 shares the LM7's truck cam, 191 / 190 degrees at 0.050 inch, 0.457 /
      // 0.466 in lift (cartipsdaily.com, '4.8 LS Engine Specs').
      // Head: the 706 / 862 truck casting, as the LM7 (243 cfm on the LS1's bench).
      // The same 1.55 in exhaust valve as the LS1's, through a port no bench table was found for.
      intakePortCfm: 243, exhaustValveMm: 39.4,
      camDuration: 191, exhaustCamDuration: 190, intakeLiftMm: 11.61, exhaustLiftMm: 11.84,
      lsaDeg: 114, iclDeg: 114, springRate: 60,
      // The Gen III truck intake manifold, one part on the 4.8, 5.3 and 6.0. No published
      // runner length was found; 300 mm is the model's own tuned length for the 5.3.
      runnerMm: 300,
      redline: 6000,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 600, // Stock LS 550-600 (hpacademy.com, LS idle tuning).
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 0, exhaustDiaIdx: 2, octaneIdx: REGULAR_87 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'hemi-392',
    name: 'Chrysler 6.4 HEMI (392)',
    manufacturer: 'Chrysler',
    years: '2015',
    blurb: 'A modern pushrod V8 with two spark plugs per cylinder and big 2.14 in intake valves. The twin plugs burn the charge fast, so it needs less spark advance than a one-plug engine.',
    factory: {
      // 2015 Dodge Challenger SRT 392, six-speed manual: 485 hp @ 6100, 475 lb-ft @ 4200
      // (manufacturer figures on cars.com and carbuzz.com). The manual car is the one without
      // cylinder deactivation, whose cam this is; the automatic Jeep's 475 hp is another grind.
      crankHp: 485, crankHpRpm: 6100,
      crankTq: 475, crankTqRpm: 4200,
      displacementL: 6.42,
    },
    engine: {
      configuration: 'V8',
      // 103.9 x 94.6 mm, 10.9:1, iron block, aluminium heads, 2.14 in intake valves, two
      // plugs per cylinder (Chrysler; Ward's: two plugs "to get the burn rate we needed").
      bore: 103.9, stroke: 94.6,
      compression: 10.9,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port', sparkPlugs: 2,
      valvetrain: 'ohv', valvesPerCyl: 2, follower: 'roller', intakeValveMm: 54.4,
      // A 2011-on design, so the published friction level; nothing measured for it.
      frictionLevel: 'modern',
      // Cams: the non-MDS 6.4 cam, 215 / 221 degrees at 0.050 inch, 0.574 / 0.541 in lift, 121
      // degree lobe separation (8020automotive.com, '6.4 HEMI Camshaft Upgrade Guide'; the
      // same figures on lxforums.com, '6.4L Stock Cam Specifications').
      // Springs: set where they hold this cam's valves COEFF.SPRING_MARGIN_RPM past the 6,400
      // limiter on a pushrod valvetrain, as the factory sized them.
      // Head: 2.14 / 1.65 in valves, the intake port about 340 cfm (challengerforum.com, 'Hemi
      // heads'). Rockers 1.65:1 (Brian Tooley Racing's 6.4 cam sheet).
      intakePortCfm: 340, exhaustValveMm: 41.9, rockerRatio: 1.65,
      camDuration: 215, exhaustCamDuration: 221, intakeLiftMm: 14.58, exhaustLiftMm: 13.74,
      lsaDeg: 121, iclDeg: 121, springRate: 73,
      redline: 6400,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // ESTIMATE.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // Factory injectors are about 40 lb/hr (about 420 cc/min): the 440 cc option.
    parts: { injectorIdx: 1, exhaustDiaIdx: 4, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  // ---------------------------------------------------------------------------------
  // FLAT ENGINES (boxers). Two banks of cylinders lying opposite each other on one crank:
  // to the physics a two-bank engine like a V (two heads, two sets of cams, two collectors;
  // `bankCount`, hardware.js), with a main bearing between each pair of throws like an
  // inline (five on a flat four, seven on a flat six).
  //
  // Cams: where a maker or a cam grinder publishes the stock card, it is used. A duration
  // quoted at the valve's opening ("advertised", or "seat to seat") is converted to 0.050
  // inch through the model's own lift curve at 0.1 mm, the convention the N54's 0.1 mm
  // figures above convert by; checked against the one boxer with both figures published,
  // the EJ257 (256 advertised converts to 199, against Crower's measured 204 at 0.050).
  {
    id: 'fa20d',
    name: 'Subaru FA20D (BRZ)',
    manufacturer: 'Subaru',
    years: '2013-2016',
    blurb: 'A square 2.0 litre flat four at 12.5:1, revving to 7450 with its power right at the top. No turbo to hide behind: every horsepower here is breathing, so it is the cleanest engine in the app for learning what cam and spark do to a naturally aspirated four.',
    factory: {
      // 2013 Subaru BRZ: 200 hp @ 7000, 151 lb-ft @ 6400-6600 (Subaru of America
      // specifications; the Toyota 86 / Scion FR-S share the engine and the rating).
      crankHp: 200, crankHpRpm: 7000,
      crankTq: 151, crankTqRpm: 6400,
      displacementL: 2.00,
    },
    engine: {
      configuration: 'H4',
      // 86 x 86 mm, 12.5:1, aluminium block and heads, Toyota D-4S injection (direct and
      // port; the model runs it direct, where its knock margin comes from). Subaru, Toyota.
      bore: 86, stroke: 86,
      compression: 12.5,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct',
      // DOHC, four valves, roller rockers on hydraulic lash adjusters; 35 mm intake valves.
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller', intakeValveMm: 35,
      // A 12.5:1 factory bottom end: see `highCompressionBottomEnd` (engine.js).
      highCompressionBottomEnd: true,
      // Cams: the OEM figures HKS lists against its FA20 step-one cams, 255 / 252 degrees (HKS
      // product data; dsportmag.com, 'HKS FA20 camshafts'), converted at 0.1 mm (see above):
      // 201 / 198 at 0.050 inch. Lift as Tomei measured it on a teardown, 10.75 / 10.47 mm
      // (dsportmag.com, 'Tomei Powered dissects the FA20'; HKS rounds both to 11.0). Not fitted: power lands on the rating
      // with these.
      camDuration: 201, exhaustCamDuration: 198, intakeLiftMm: 10.75, exhaustLiftMm: 10.47,
      // Ports at full lift on a flow bench: 265 / 180 cfm (dsportmag.com, 'WRX vs BRZ FA20
      // Cylinder Heads', which also measures the 35 mm valve).
      intakePortCfm: 265, exhaustPortCfm: 180,
      springRate: 64,
      // Dual AVCS: phasers on both cams, 68 degrees of intake advance and 54 of exhaust retard
      // (crank degrees; the same Tomei teardown). The factory schedule
      // moves the intake cam to best filling (factoryIntakeSchedule).
      vvt: 'dual', intakePhaserDeg: 68, exhaustPhaserDeg: 54,
      redline: 7450,
      idleRpm: 700, // ESTIMATE.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    // US premium (91): Subaru rates and requires it.
    parts: { injectorIdx: 0, exhaustDiaIdx: 1, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'fa20dit',
    name: 'Subaru FA20DIT (WRX)',
    manufacturer: 'Subaru',
    years: '2015-2021',
    blurb: 'The same square FA20 block with direct injection, a twin-scroll turbo and 10.6:1 compression: 268 hp where the BRZ makes 200, and its torque from 2000 RPM. Load the two side by side to see what boost buys on an identical bore and stroke.',
    factory: {
      // 2015 Subaru WRX: 268 hp @ 5600, 258 lb-ft @ 2000-5200 (Subaru of America).
      crankHp: 268, crankHpRpm: 5600,
      crankTq: 258, crankTqRpm: 2000,
      // Rated as a torque plateau, which the factory engine computer holds by trimming boost
      // (its torque limit; factoryCalibration): the engine could make more, and tuners raise it.
      torqueCapped: true,
      displacementL: 2.00,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'H4',
      // 86 x 86 mm, 10.6:1, direct injection only (Subaru).
      bore: 86, stroke: 86,
      compression: 10.6,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller', intakeValveMm: 34,
      // Cams: 236 / 246 degrees seat to seat, 10.24 / 10.14 mm lift (comeanddriveit.com,
      // 'FA20DIT specifications'), converted at 0.1 mm (see above): 183 / 191 at 0.050 inch.
      camDuration: 183, exhaustCamDuration: 191, intakeLiftMm: 10.24, exhaustLiftMm: 10.14,
      // Ports: the same DSPORT test as the FA20D's. The exhaust within 5 cfm of the BRZ's 180
      // and 80% of the intake, so 221 / 177.
      intakePortCfm: 221, exhaustPortCfm: 177,
      springRate: 58,
      // Dual AVCS, as the FA20D; its range is not published for the turbo engine, so the
      // model's usual phaser range (phaserRangeOf in ecu/vvt.js).
      vvt: 'dual',
      redline: 6700,
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      // Garrett MGT2259S twin-scroll on the small turbine (COMPRESSOR_OPTS). The target follows
      // stock WRX logs, about 9 psi at 1500 while it spools and 17 from 2500 (owners' Accessport
      // logs on nasioc.com and wrxforums); the torque limit then trims it to hold 258 lb-ft, as
      // the factory engine computer does. Past 4500 it tapers faster than the logs' 15 psi at
      // 6000, to 14 at 5500 and 10 at 6500: the model fills a little better per psi than the
      // real engine, and this puts the power peak at 5900-6200, inside 500 RPM of the rated
      // 5600, and 4% down at the limiter, where the logged boost holds it flat to 6700.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('mgt2259s'),
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 2500 ? 9 : r < 4500 ? 17 : r < 5500 ? 16
        : r < 6500 ? 14 : 10)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 2, exhaustDiaIdx: 1, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'ej257',
    name: 'Subaru EJ257 (WRX STI)',
    manufacturer: 'Subaru',
    years: '2008-2018',
    blurb: 'The big-bore, short-stroke 2.5 litre turbo flat four with 8.2:1 compression and port injection: an older recipe than the FA, and the engine behind the unequal-length boxer rumble. Low compression is the price of its boost.',
    factory: {
      // 2008-2018 WRX STI (US): 305 hp @ 6000, 290 lb-ft @ 4000 (Subaru of America).
      crankHp: 305, crankHpRpm: 6000,
      crankTq: 290, crankTqRpm: 4000,
      // Its drive-by-wire engine computer (2008 on) limits requested torque; the model's
      // factoryTorqueLimit holds the rating, as the FA20DIT's.
      torqueCapped: true,
      displacementL: 2.46,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      // FITTED, not measured. Its cast ring lands are the known weak point: tuners put the stock
      // short block at about 350 whp (Flatirons Tuning) to 400-450 (DSPORT). 95 bar is what this
      // model reads at 350-360 whp on E85; the stock tune peaks at 66. A modern turbo engine's
      // 130 never warned, at any power.
      peakPressureLimitBar: 95,
      configuration: 'H4',
      // 99.5 x 79 mm, 8.2:1, sequential port injection (Subaru).
      bore: 99.5, stroke: 79,
      compression: 8.2,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      // DOHC, four valves, shim-under-bucket followers.
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
      // Cams: the US STI's stock cams, 204 / 208 degrees at 0.050 inch, 9.60 / 9.78 mm lift,
      // 256 / 256 advertised (Crower's stock-cam listing in its Subaru catalogue). Published at
      // 0.050 inch, so used as they are.
      camDuration: 204, exhaustCamDuration: 208, intakeLiftMm: 9.6, exhaustLiftMm: 9.78,
      springRate: 58,
      // Dual AVCS on the 2008-on US STI (W25 heads; intake and exhaust phasers, which is why
      // aftermarket STI cams are sold 'for dual AVCS'). Range and parked centres from the events
      // ProDemand lists for the 2010 STI: intake opens 25 BTDC to 5 ATDC and closes 35 to 65
      // ABDC, exhaust opens 72 to 32 BBDC and closes 12 BTDC to 28 ATDC.
      // Subaru's exhaust-cam table is not published: 30 degrees of retard is fitted, inside the
      // published range. Held parked, the engine reads 9% under its rating.
      iclDeg: 125, lsaDeg: 128.5, factoryExhaustRetardDeg: 30,
      vvt: 'dual', intakePhaserDeg: 30, exhaustPhaserDeg: 40,
      redline: 6700,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      // IHI VF48 (COMPRESSOR_OPTS) on the small turbine. The target is what stock STI logs
      // show: about 11 psi at 2500 while it spools, 16 psi at 3500-4500 tapering to 13 at 6500
      // (owners' Accessport logs on nasioc.com and iwsti.com, 14-15 by the limiter; a psi under
      // them at the top puts the power peak at the rated 6000, where the logged boost holds it
      // flat to 6700). The torque limit holds the rated 290 lb-ft, as the drive-by-wire ECU's
      // requested-torque tables do.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('vf48'),
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 2500 ? 8 : r < 3500 ? 11 : r < 4500 ? 16
        : r < 5500 ? 15.5 : r < 6500 ? 15 : 13)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 3, exhaustDiaIdx: 2, octaneIdx: 0 },
    // 70% is what Mishimoto measured on a stock STI top mount (2004-on core):
    // https://www.mishimoto.com/mwdownloads/download/link/id/71
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  // ---------------------------------------------------------------------------------
  // THE GERMAN ENGINES (Porsche, Audi, Mercedes-AMG). Where the stock cam card is published it
  // is used, converted to 0.050 inch through the model's own lift curve; where it is not, it
  // is ESTIMATED at what comparable factory direct-injected turbo engines are published with (N54
  // 184 / 206, FA20DIT 183 / 191, RS 3 190 on the intake), and the comment and the blurb both say
  // so. Those engines' rated power is held by the factory torque limit, so the estimate shapes the
  // boost they need for it, not the rating.
  // Compressors: hardware.js COMPRESSOR_OPTS says which sizes are published. Turbines are the
  // catalogue's: no figure for theirs turned up.
  // LEFT OUT: the 997.2 Carrera S (9A1, 3.8). Its cam card is known second-hand, and on it the model
  // makes the rated 385 hp and 310 lb-ft within 2%, but still climbing at the 7500 limiter where
  // Porsche rates it at 6500. Only a 580 mm runner, far longer than the car has room for, brings the
  // peak near, and then torque runs past what a naturally aspirated engine of this kind makes.
  {
    id: '9a2-carrera',
    name: 'Porsche 9A2 3.0 (991.2 Carrera)',
    manufacturer: 'Porsche',
    years: '2017-2019',
    blurb: 'Porsche\'s switch to turbocharging: three litres, two small turbos and 10.0:1 where the 9A1 ran 3.8 litres at 12.5:1. Less displacement, less compression, more torque everywhere. Compare it with the 9A1. Its cam timing is an estimate.',
    factory: {
      // 370 hp @ 6500, 331 lb-ft @ 1700-5000 (Porsche, 2017 911 Carrera technical specifications).
      crankHp: 370, crankHpRpm: 6500,
      crankTq: 331, crankTqRpm: 1700,
      torqueCapped: true, // rated as a torque plateau: see the N54
      displacementL: 2.98,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'H6',
      // 91.0 x 76.4 mm, 10.0:1, 2981 cc (carsales.com.au, 'Porsche reveals more turbo 911
      // details'; Porsche's own sheet rounds the stroke to 76.0, which is not 2981 cc).
      bore: 91, stroke: 76.4,
      compression: 10.0,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat',
      // Cams: NOT PUBLISHED, both durations estimated (above).
      camDuration: 190, exhaustCamDuration: 198, springRate: 62,
      // VarioCam Plus on the intake, a phaser on the exhaust from this engine on (carsales, as
      // above). Ranges not published: the intake's is the 9A1's 40, the exhaust's the usual.
      vvt: 'dual', intakePhaserDeg: 40,
      // The other half of VarioCam Plus: two intake lobes, a small one for light load. Its 3.6 mm is
      // Porsche's own figure; its timing is the 9A1's, read second-hand (opens 39 degrees after
      // TDC, closes 19 after BDC at 1 mm lift: 148 at 0.050 inch, centred 6 degrees earlier than the
      // full lobe). The full lobe's centres and lift are the model's usual ones, not published.
      intakeLiftMm: 8.8, iclDeg: 120, lsaDeg: 120,
      lift: { type: 'steps', steps: [{ durationDeg: 148, liftMm: 3.6, iclDeg: 114 }, { durationDeg: 190, liftMm: 8.8, iclDeg: 120 }] },
      redline: 7500,
      idleRpm: 700, // ESTIMATE.
    },
    induction: {
      // Two small BorgWarner turbos, one per bank, 13 psi peak on the base Carrera (COBB
      // Tuning, 'Porsche 991.2 & 718 Tuning Guide'; autozine.org gives 0.9 bar). Peak
      // published; the shape is fitted.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('9a2'),
      turbineCount: 2,
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 6500 ? 13 : 12)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 2, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'audi-25-tfsi',
    name: 'Audi 2.5 TFSI (RS 3)',
    manufacturer: 'Audi',
    years: '2017-2020',
    blurb: 'Audi\'s turbocharged inline five, firing 1-2-4-5-3: the uneven-sounding odd one out among fours, sixes and eights. One turbo at 1.35 bar on a 10.0:1 bottom end, with a torque plateau from 1700 to 5850 RPM. Cam timing and boost are Audi\'s own figures.',
    factory: {
      // 400 PS (394 hp) @ 5850-7000, 480 N·m (354 lb-ft) @ 1700-5850 (Audi, 2017 RS 3 technical
      // data; Self-Study Program 920273 gives 298 kW and the same bands).
      crankHp: 394, crankHpRpm: [5850, 7000],
      crankTq: 354, crankTqRpm: 1700,
      torqueCapped: true, // rated as a torque plateau: see the N54
      displacementL: 2.48,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I5',
      // 82.5 x 92.8 mm, 10.0:1, 2480 cc, four valves, firing 1-2-4-5-3 (Audi of America,
      // Self-Study Program 920273, 'The Audi 2.5L TFSI EA855 EVO Series Engine', on
      // static.nhtsa.gov as MC-10127901).
      bore: 82.5, stroke: 92.8,
      compression: 10.0,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum',
      // Port and direct injection; the model runs it direct, which is what carries full load.
      injection: 'direct',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Cams: Audi's own lift curves (the same programme, p. 13), read off the page: 195 degrees
      // and 10.7 mm on the intake, 270 and 10 mm on the exhaust's full-load lobe, which the
      // chart marks at 1 mm lift. At 0.050 inch the curves read 190 and 265, centred 127 degrees
      // after TDC and 158 before it, the phasers parked.
      camDuration: 190, exhaustCamDuration: 265, intakeLiftMm: 10.7, exhaustLiftMm: 10,
      iclDeg: 127, lsaDeg: 142.5, springRate: 62,
      // 50 degrees of intake advance, 42 of exhaust retard (the same programme, p. 12).
      vvt: 'dual', intakePhaserDeg: 50, exhaustPhaserDeg: 42,
      // Parked, the full-load exhaust lobe opens 110 degrees before bottom dead centre and throws
      // the expansion away; the 42 degree phaser is there to bring it back. Audi's own schedule is
      // not published: held near the end of its range everywhere, an ESTIMATE.
      factoryExhaustRetardDeg: 40,
      // AUDI VALVELIFT SYSTEM, on the exhaust cam: the short lobe serves low and part load, the long
      // one full load (the same programme). The short lobe's curve reads 194.5 degrees at 0.050
      // inch, centred 122.6 before TDC, at the same lift. The intake cam has one lobe.
      lift: {
        type: 'steps',
        steps: [
          { durationDeg: 190, liftMm: 10.7, iclDeg: 127, exhaustDurationDeg: 194.5, exhaustCentreDeg: 122.6 },
          { durationDeg: 190, liftMm: 10.7, iclDeg: 127, exhaustDurationDeg: 265, exhaustCentreDeg: 158, exhaustHoldDeg: 40 },
        ],
        // Audi's operating-range chart (the same programme, p. 14): to the long lobe above 235 Nm at
        // 1000 RPM rising to 325 at 3000, and always past about 3750; back again some 50 Nm lower.
        // Here as the manifold pressure at which the model makes those torques on the short lobe.
        factorySwitch: { rpm: [1000, 2000, 3000, 3700, 3800], kpa: [98, 112, 124, 126, 0], hystKpa: 12 },
      },
      redline: 7100,
      gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 750, // ESTIMATE.
    },
    induction: {
      // 19.6 psi (1.35 bar) maximum, one turbo (the same programme). Peak published, shape fitted.
      turboOn: true, turbineIdx: 1, compressorIdx: factoryCompressorIdx('ea855'),
      // Held near its maximum to the limiter: the power Audi rates to 7000 RPM needs it.
      boost: [0, 12, 17, 19.6, 19.6, 19.3, 19.3, 18.8],
    },
    parts: { plugGapMm: 0.8, injectorIdx: 4, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'audi-40-tfsi',
    name: 'Audi 4.0 TFSI (C7 S6)',
    manufacturer: 'Audi',
    years: '2013-2018',
    blurb: 'A 4.0 litre V8 with both turbos inside the vee, in the S6\'s mild state of tune. Low boost and a torque plateau from 1400 RPM, and it runs on four cylinders at a light cruise to save fuel. The same family as the RS 6 engine. Its cam timing is an estimate.',
    factory: {
      // 420 hp @ 5500-6400, 406 lb-ft @ 1400-5200 (Audi of America, 2013 S6 technical
      // specifications).
      crankHp: 420, crankHpRpm: [5500, 6400],
      crankTq: 406, crankTqRpm: 1400,
      torqueCapped: true, // rated as a torque plateau: see the N54
      displacementL: 3.99,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'V8',
      // 84.5 x 89.0 mm, 3993 cc. 10.1:1 is what the specification databases agree on for this
      // 420 hp engine (auto-data.net, thecarspec.net, automoli.com); no Audi document giving it was
      // found. Audi publishes no limiter; owners report 6500.
      bore: 84.5, stroke: 89,
      compression: 10.1,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Cams: NOT PUBLISHED, both durations estimated (above).
      camDuration: 190, exhaustCamDuration: 198, springRate: 58,
      // Phasers on all four cams; 50 degrees is what Audi gives this engine's successor (Self-
      // Study Program 920493, the EA825), the exhaust's left at the model's usual.
      vvt: 'dual', intakePhaserDeg: 50,
      // CYLINDER ON DEMAND: 2, 3, 5 and 8 can be shut, leaving 1-4-6-7 firing (Audi's own page on
      // this engine; ecu/deac.js has the window). The firing order is Audi's V8 order.
      deac: { cylinders: [2, 3, 5, 8], firingOrder: [1, 5, 4, 8, 6, 3, 7, 2] },
      redline: 6500,
      gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 600, // ESTIMATE.
    },
    induction: {
      // Two twin-scroll turbos, one per bank. Audi publishes no boost figure for the S6 tune, so
      // the whole curve is fitted; the A8's same 420 hp tune is reported at 12.3 psi peak.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('ea824'),
      turbineCount: 2,
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 5500 ? 12 : r < 6500 ? 11 : 9)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 3, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: 'm156',
    name: 'Mercedes-AMG M156 (E 63 AMG)',
    manufacturer: 'Mercedes-AMG',
    years: '2007-2009',
    blurb: 'AMG\'s first in-house engine: 6.2 litres, no turbos, 11.3:1 and a 7200 RPM limit, built by hand. The C 63 ran the same engine held back to 451 hp. Its cam durations are a cam grinder\'s, read second-hand.',
    factory: {
      // 507 hp @ 6800, 465 lb-ft @ 5200 (2007 E 63 and CLS 63; Wikipedia, 'Mercedes-Benz M156
      // engine'). The C 63's 451 hp is the same engine held back at the factory; on the stock cams
      // below the model makes the E 63's figure, so that is the car this preset is.
      crankHp: 507, crankHpRpm: 6800,
      crankTq: 465, crankTqRpm: 5200,
      displacementL: 6.21,
    },
    engine: {
      configuration: 'V8',
      // 102.2 x 94.6 mm, 11.3:1, 6208 cc, 7200 RPM limit (Mercedes-Benz technical data).
      bore: 102.2, stroke: 94.6,
      compression: 11.3,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'port',
      // Four valves, 40 mm intake and 34 mm exhaust, on bucket tappets.
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat', intakeValveMm: 40, exhaustValveMm: 34,
      // Cams: Web Cam's figures for the stock cams, 215 / 213 degrees at 0.050 inch, 11.9 /
      // 11.05 mm lift. SECOND-HAND: quoted by an owner (mbworld.org, 'Camshaft lifts over .500
      // M156/M159'), a page that would not open for us and was read through a search engine's copy.
      camDuration: 215, exhaustCamDuration: 213, intakeLiftMm: 11.9, exhaustLiftMm: 11.05, springRate: 66,
      // Not published. FITTED: it puts the peak at the rated 6800.
      runnerMm: 375,
      // Phasers on all four cams, up to 42 crank degrees (starmagazine.mbca.org, 'Today's
      // Technology', read the same way).
      vvt: 'dual', intakePhaserDeg: 42, exhaustPhaserDeg: 42,
      redline: 7200,
      powerSteering: 'hydraulic', gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // ESTIMATE.
    },
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx: 1, exhaustDiaIdx: 3, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  },
  {
    id: 'm177',
    name: 'Mercedes-AMG M177 (C 63 S)',
    manufacturer: 'Mercedes-AMG',
    years: '2015-2018',
    blurb: 'The M156\'s replacement: two thirds of the displacement, two turbos inside the vee, and more power and far more torque everywhere. Put the two side by side to see what turbocharging did to the V8. Its cam timing is an estimate.',
    factory: {
      // 503 hp @ 5500-6250, 516 lb-ft @ 1750-4500 (Mercedes-Benz USA, 2017 Mercedes-AMG
      // C 63 S press information).
      crankHp: 503, crankHpRpm: [5500, 6250],
      crankTq: 516, crankTqRpm: 1750,
      torqueCapped: true, // rated as a torque plateau: see the N54
      displacementL: 3.98,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'V8',
      // 83.0 x 92.0 mm, 10.5:1, 3982 cc (Mercedes-AMG technical data), 7000 RPM limit.
      bore: 83, stroke: 92,
      compression: 10.5,
      blockMaterial: 'Aluminum', headMaterial: 'Aluminum', injection: 'direct',
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'roller',
      // Cams: NOT PUBLISHED, both durations estimated (above).
      camDuration: 190, exhaustCamDuration: 198, springRate: 60,
      // Phasers on both sides, 40 crank degrees each (Mercedes-Benz, M177 'Introduction into
      // Service Manual').
      vvt: 'dual', intakePhaserDeg: 40, exhaustPhaserDeg: 40,
      // NO CYLINDER DEACTIVATION on this car. The E 63's M177 shuts 2, 3, 5 and 8 from 1000 to 3250
      // RPM, but AMG's release for that later car says it is the system's first use on a turbocharged
      // AMG engine, so the 2015 C 63 S came without it (mbusa.com, 'Mercedes-AMG-E63.pdf').
      redline: 7000,
      gearbox: 'automatic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 600, // ESTIMATE.
    },
    induction: {
      // Two turbos inside the vee, one per bank, 1.2 bar (17 psi) maximum charge pressure
      // (Wikipedia, 'Mercedes-Benz M176/M177/M178 engine'). Peak reported, shape fitted.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('m177'),
      turbineCount: 2,
      boost: RPM.map((r) => (r < 1500 ? 0 : r < 5500 ? 17 : r < 6500 ? 16 : 14)),
    },
    parts: { plugGapMm: 0.8, injectorIdx: 4, exhaustDiaIdx: 2, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  // ---------------------------------------------------------------------------------
  // THE JAPANESE STRAIGHT SIXES, both 1990s: iron blocks, port injection, 8.5:1, two small turbos.
  //
  // Cams: both makers quote a duration with no checking height. HKS's card for its RB26 cam gives
  // both (280 degrees advertised, 244 at 1 mm of valve lift, 10.2 mm; hks-power.co.jp, 2202-RN139),
  // and through the model's lift curve its 280 is read at 0.2 mm. The stock figures are converted to
  // 0.050 inch at that same height.
  {
    id: 'rb26dett',
    name: 'Nissan RB26DETT (Skyline GT-R)',
    manufacturer: 'Nissan',
    years: '1999-2002',
    blurb: 'The R34 Skyline GT-R\'s 2.6 litre straight six: short stroke, six throttles, two ceramic turbos side by side and an 8000 RPM redline. Nissan printed 276 hp because Japan\'s makers had agreed to print no more. Stock engines measure about 316, and that is what this one makes. Its ports, valve springs, fueling and boost curve are estimates.',
    factory: {
      // THE POWER IS NOT NISSAN'S PRINTED FIGURE. Nissan rated it 280 PS (276 hp) @ 6800, the most the
      // Japanese makers' agreement let any of them print. Late engines are put at 320 PS (316 hp) at
      // the same speed (Wikipedia, 'Nissan RB engine'), and owners' stock cars test near 320
      // (jalopnik.com, 'I Took My Nissan Skyline GT-R To A Dyno'). Torque was not capped: 392 N m
      // (289 lb-ft) @ 4400 is Nissan's own R34 figure.
      crankHp: 316, crankHpRpm: 6800,
      crankTq: 289, crankTqRpm: 4400,
      displacementL: 2.57,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I6',
      // 86.0 x 73.7 mm, 2568 cc, 8.5:1, iron block, aluminium head (Nissan).
      bore: 86, stroke: 73.7,
      compression: 8.5,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port',
      // DOHC, four valves, solid buckets with the shim underneath. Standard valves 34.6 / 30.15 mm
      // (Manley, Ferrea and Supertech all list them as standard size). No flow-bench figure for the
      // stock head was found that states its test, so the ports are the model's usual ones.
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat', intakeValveMm: 34.6, exhaustValveMm: 30.15,
      // Cams: 240 / 236 degrees, 8.58 / 8.28 mm at the cam, centred 117 / 121 degrees on the R34
      // (Tomei's factory camshaft table). At the valve less its 0.45 / 0.38 mm clearance. 196 / 192
      // at 0.050 inch (above). No cam phaser.
      camDuration: 196, exhaustCamDuration: 192, intakeLiftMm: 8.13, exhaustLiftMm: 7.9,
      iclDeg: 117, lsaDeg: 119, springRate: 60, vvt: 'none',
      // SIX THROTTLES, 45 mm each (gtrusablog.com, 'ITB vs single throttle').
      throttles: 6, throttleMm: 45,
      timingDrive: 'belt', // Wikipedia, 'Nissan RB engine'
      redline: 8000,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 900, // 900 ± 50 (nicoclub.com, quoting Nissan's list; owners also report 950).
    },
    induction: {
      // Two T28-type turbos in parallel, three cylinders each. The wastegates hold about 10 psi
      // (Wikipedia, 'Nissan RB engine'); owners quote 0.8 to 1.0 bar. How it falls away past 5000 is
      // not published: FITTED, to put the power at 6800 where it was measured.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('rb26'),
      turbineCount: 2,
      boost: [0, 2, 6, 10, 10, 9, 7.8, 6.2],
    },
    // 444 cc low-impedance injectors behind a resistor pack.
    parts: { plugGapMm: 0.8, injectorIdx: 1, exhaustDiaIdx: 2, octaneIdx: 1 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
  {
    id: '2jz-gte',
    name: 'Toyota 2JZ-GTE (Supra Turbo)',
    manufacturer: 'Toyota',
    years: '1993-1998',
    blurb: 'The US Supra Turbo\'s 3.0 litre straight six: square, iron and famous for taking far more power than it left with. Its two turbos take turns. One feeds the whole engine low down, and the second joins at 4000 RPM. This is the US engine, without VVT-i. Its cam centers, fueling, boost curve and changeover speed are estimates.',
    factory: {
      // US: 320 hp @ 5600, 315 lb-ft @ 4000 (Toyota; motorreviewer.com, supercars.net). The Japanese
      // engine was printed at 280 PS, with smaller cams and injectors, and took VVT-i in 1997.
      crankHp: 320, crankHpRpm: 5600,
      crankTq: 315, crankTqRpm: 4000,
      displacementL: 3.0,
    },
    engine: {
      boostRatedBottomEnd: true,       // a factory turbo engine: see BEARING_PRESSURE_FREE_BAR
      configuration: 'I6',
      // 86.0 x 86.0 mm, 2997 cc, 8.5:1, iron block, aluminium head (Toyota).
      bore: 86, stroke: 86,
      compression: 8.5,
      blockMaterial: 'Cast Iron', headMaterial: 'Aluminum', injection: 'port',
      // DOHC, four valves, solid buckets with the shim on top. 33.5 / 29.0 mm (motorreviewer.com).
      valvetrain: 'dohc', valvesPerCyl: 4, follower: 'flat', intakeValveMm: 33.5, exhaustValveMm: 29,
      // The US cams: 233 / 236 degrees, 8.25 / 8.4 mm (Wikipedia, 'Toyota JZ engine'); Toyota's manual
      // has the exhaust lobe 0.2 mm taller, which agrees. 191 / 194 at 0.050 inch (above). Where
      // they are centred is not published: the model's own, an ESTIMATE.
      camDuration: 191, exhaustCamDuration: 194, intakeLiftMm: 8.25, exhaustLiftMm: 8.4,
      // Ports: the middle of six owners' flow-bench tests of stock heads, 28 inches of water at 0.4
      // inch (supramania.com, 'Supra Head Flow'): 207-246 and 138-154 cfm.
      intakePortCfm: 226, exhaustPortCfm: 151,
      springRate: 60, vvt: 'none',
      // SEQUENTIAL TURBOS. The bypass opens from about 3500 RPM and the second turbo joins at about
      // 4000 (owners' and tuners' write-ups: mkivsupra.net, clublexus.com; they range from 3500 to
      // 4500). Toyota's manual (RM502U) shows the four valves and does not print the speeds.
      sequential: { prespoolRpm: 3500, changeoverRpm: 4000 },
      timingDrive: 'belt', // Toyota RM502U
      redline: 6800,
      powerSteering: 'hydraulic', // what else idles with it (liveEcu.js carDragNm)
      idleRpm: 650, // 650 ± 50 in neutral (Toyota 1995 repair manual, manuals.autorepairshq.com).
    },
    induction: {
      // 8.8-10.8 psi past 5600 RPM (Toyota RM502U, 'Inspect turbocharging pressure'): the low end,
      // because the model fills a little better per psi than the real engine. Below that, FITTED.
      turboOn: true, turbineIdx: 0, compressorIdx: factoryCompressorIdx('ct12b'),
      turbineCount: 2,
      boost: [0, 4, 9, 9, 9, 8.8, 8.8, 8.8],
    },
    // The 2.5 inch pipe stands for the car's own with its catalysts, and is FITTED to the rating.
    // 550 cc. Toyota's own bench test, 111-141 cc in 15 seconds at 2.5 bar, is 550 at 3 bar.
    parts: { plugGapMm: 1.1, injectorIdx: 2, exhaustDiaIdx: 1, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: true },
  },
];

/**
 * The turbine as fitted, with its flow area scaled by how many of them there are.
 *
 * @param {Preset} preset
 * @returns {object|null}
 */
export function presetTurbine(preset) {
  const { turboOn, turbineIdx, turbineCount = 1 } = preset.induction;
  if (!turboOn) return null;
  return withSequence(turbineFitted(turbineIdx, preset.induction.compressorIdx, turbineCount), sequenceOf(preset.engine, null, turbineCount));
}

/**
 * The compressors as fitted: one per turbo, so a twin-turbo engine has two.
 *
 * @param {Preset} preset
 * @returns {object}
 */
export function presetCompressor(preset) {
  const { compressorIdx, turbineCount = 1 } = preset.induction;
  return withSequence(compressorWithCount(COMPRESSOR_OPTS[compressorIdx], turbineCount), sequenceOf(preset.engine, null, turbineCount));
}

/**
 * What a preset's tank holds, as the build fields `tankFuel` reads.
 *
 * `octaneIdx` indexes FUEL_CHOICES, not OCTANE_OPTS: a preset could ship on Flex, which
 * has no OCTANE_OPTS entry. A flex tank holds the preset's own `ethanolPct`, or E0 if it
 * names none: with no ethanol sensor a factory ECU fuels a flex tank as the gasoline it
 * was calibrated on, which only matches the tank at E0. `applyPreset` hands this to the
 * build, so the calibration, the app and `buildRig` all run on the same blend.
 *
 * @param {Preset} preset
 * @returns {{octaneIdx: number, ethanolPct: number}}
 */
function presetTank(preset) {
  return { octaneIdx: preset.parts.octaneIdx, ethanolPct: preset.parts.ethanolPct ?? 0 };
}

/**
 * The fuel in a preset's tank: `preset.fuel` when the caller names it (the bench's own
 * tank, `stockCalibrationFor`), else what the preset ships with. For a pump fuel this is
 * the OCTANE_OPTS entry itself.
 * @param {Preset} preset
 */
function presetFuel(preset) {
  return preset.fuel ?? tankFuel(presetTank(preset));
}

/** The induction hardware bundle `computeHardwareVE` expects. */
function hardwareFor(preset) {
  const { turboOn, boost } = preset.induction;
  return {
    turboOn,
    // Every turbine the engine carries, as the app's own hardware does (pullInputs):
    // a twin-turbo engine breathes against two housings, not one.
    turbine: presetTurbine(preset),
    exhaustDia: EXHAUST_DIA_OPTS[preset.parts.exhaustDiaIdx].dia,
    fuel: presetFuel(preset),
    peakBoostPsi: turboOn ? Math.max(...boost) : 0,
  };
}

/**
 * The breakpoints a preset's tables are generated on when none are asked for: the game's own 8
 * × 6 grid (`GAME_LAYOUT`, 800-7,500 RPM by 20-200 kPa), which is quick to read and tune on
 * any screen, wherever the engine fits inside it and has no factory cam phasers.
 * @param {Preset} preset
 * @param {{rpmCount?: number, loadCount?: number}} [depth] the target computer's table size:
 * @returns {import('./layouts.js').Layout}
 */
export function presetLayout(preset, depth = {}) {
  const redline = preset.engine.redline ?? 7000;
  const peakMapKpa = peakMapKpaOf({ turboOn: preset.induction.turboOn, boostCurve: preset.induction.boost, blowerPeakPsi: preset.induction.blowerPeakPsi ?? 0 });
  // An engine with factory cam phasers fills by where its cam sits, which its schedule moves
  // 20-30 degrees between the game grid's load rows: the air bends between them faster than
  // the straight lines its ECU reads, and no VE on those breakpoints fits every throttle (a
  // phased EJ257 stayed 3% lean at 1500 RPM, 135 kPa, after every Correct VE from logs; on
  // these it tunes clean). Its tables are sized, as a cam-controlled factory ECU's are.
  const phased = VVT_OPTS.find((o) => o.id === (preset.engine.vvt ?? 'none'))?.intake ?? false;
  if (!depth.rpmCount && !depth.loadCount && !phased && fitsGameGrid({ redline, peakMapKpa })) return GAME_LAYOUT;
  // A load axis in calculated load goes lower than manifold pressure does: this engine idles near
  // 15% (Nissan's own tables start at 10), so two more rows carry it there.
  const rows = /** @type {any} */ (preset.engine).lift?.type === 'continuous' && !depth.loadCount ? { loadCount: 18 } : {};
  return engineLayout({ redline, peakMapKpa, ...rows, ...depth });
}

/**
 * The engine a preset puts on the bench, which its factory calibration is written for too.
 * @param {Preset} preset
 */
export function benchEngineOf(preset) {
  const e = preset.engine;
  return {
    ...e,
    ...(e.runnerTuneRpm == null && !preset.induction.turboOn && preset.factory?.crankTqRpm ? { runnerTuneRpm: preset.factory.crankTqRpm } : {}),
    // A boosted engine's intake is made for its own redline and stays the length it is when the
    // rev limit is raised.
    ...(e.runnerTuneRpm == null && preset.induction.turboOn ? { runnerTuneRpm: Math.round((e.redline ?? 7000) * COEFF.BREATH_TUNE_SHARE_OF_REDLINE) } : {}),
    manifoldCam: e.manifoldCam ?? { camDuration: e.camDuration, exhaustCamDuration: e.exhaustCamDuration ?? e.camDuration },
  };
}

/**
 * Generates the factory calibration for a preset, on any layout: the engine-sized one
 * by default, or an engine computer's own breakpoints.
 *
 * Order matters: VE first (it is the physical truth), then FUEL (the knock model
 * needs the mixture), then SPARK (which is knock-limited given that mixture).
 *
 * The airflow every cell is written for is the engine's own breathing at that speed and
 * pressure (`hardwareVeAt`), not a value read off a coarser grid: a table cell at 9000 RPM
 * is the engine at 9000 RPM. A spark table indexed by air per cylinder is solved at the
 * manifold pressure that traps that much air at that speed, which is the cell an engine
 * computer reading its own airmass looks up.
 *
 * A direct-injected engine with a port injection kit (`opts.portKit`) is calibrated for the
 * kit on the staging this calibration ships (`ecu.injector.portShare`, and the minimum
 * opening below which the ECU hands the share to the direct injectors, `stagedPortShare`):
 * where the kit carries fuel, the cylinder fills and cools as port fuel lets it
 * (`portKitBlend`, exactly as the running engine does), and every table is written for
 * that. Without a kit nothing here changes.
 *
 * @param {Preset} preset
 * @param {import('./layouts.js').Layout|string|null} [layout] the engine-sized layout when absent
 * @param {{portKit?: {ecuInjectorCc: number}|null}} [opts] `portKit`: the port injection kit
 *   fitted, as `portKitOf` gives it
 * @returns {{ve: number[][], timing: number[][], afr: number[][], mafScalar: number, layout: import('./layouts.js').Layout,
 *   ecu: ReturnType<typeof defaultEcuCalibration>, boost: number[]}} `ecu` is the engine management the
 *   tables go with; `boost` the boost target curve the factory runs them at
 */
export function factoryCalibration(preset, layout = null, opts = {}) {
  // Written for the engine the preset puts on the bench, runners and all.
  preset = { ...preset, engine: /** @type {any} */ (benchEngineOf(preset)) };
  const L = layout ? layoutById(layout) : presetLayout(preset);
  const derived = deriveEngine(preset.engine);
  const fuel = presetFuel(preset);
  const hw = hardwareFor(preset);
  // An engine with cam phasers is calibrated with them working: the factory schedule puts
  // the intake cam where it fills the cylinder best, on the ECU's own VVT breakpoints, and
  // every table below is written for the cylinder filling at that phase.
  const ecu = defaultEcuCalibration({ derived, gate: DEFAULT_ECU_HW.gate, axes: L.timing, injectorCc: INJECTOR_OPTS[preset.parts.injectorIdx].cc });
  const lifted = /** @type {any} */ (preset.engine).lift?.maps === 'vvel';
  if (lifted) ecu.vvt = vvelCalibration(preset, hw, ecu.vvt);
  const schedule = lifted ? null : factoryIntakeSchedule(preset.engine, preset.mods, hw, ecu.vvt.intakeTarget.x, ecu.vvt.intakeTarget.y);
  if (schedule) ecu.vvt.intakeTarget = { ...ecu.vvt.intakeTarget, z: schedule };
  if (preset.engine.factoryExhaustRetardDeg) {
    // Parked at idle: a late exhaust valve there holds a charge that is 40% burned gas. ESTIMATE of
    // where idle ends; the makers' own tables are not published.
    const { x, y, z } = ecu.vvt.exhaustTarget;
    ecu.vvt.exhaustTarget = { ...ecu.vvt.exhaustTarget, z: z.map((row, i) => row.map((_, j) => (x[j] <= 1000 && y[i] <= 50 ? 0 : preset.engine.factoryExhaustRetardDeg))) };
  }
  // A factory turbo engine rated as a torque plateau holds its rating with the engine computer's
  // torque limit, trimming boost as BMW's and VW's do: the rated torque, and above the plateau the
  // rated power at each speed. The hardware could make more (docs/realism.md); raising the limit is
  // part of tuning it, as it is on the real cars.
  ecu.torque = factoryTorqueLimit(preset, ecu.torque);
  ecu.torque.pedalRequest = factoryPedalRequest(preset.stockOfId ?? preset.id, L.timing.rpm);
  const veHw = scheduledVeAt(preset.engine, preset.mods, hw, schedule || lifted ? ecu.vvt : null);
  // On an engine whose valve lift meters the air, a row is a load, not a pressure (ecu/airPath.js):
  // `mapOf` is the manifold pressure it runs that load at. Everywhere else the row is the pressure.
  const stateAt = /** @type {any} */ (veHw).stateAt ?? null;
  const mapOf = (rpm, load) => manifoldAt(veHw, rpm, load).mapKpa;
  const camAt = schedule ? intakeCamAt(preset.engine, ecu.vvt) : null;

  // Boost actually present at a cell, read off the MAP the cell is indexed by rather than
  // off the preset's boost curve keyed by RPM: a generated table has to be a valid,
  // self-consistent surface at every pressure, whatever this curve reaches at this speed.
  // A supercharger's boost is read the same way: `forced` is either one.
  const blowerPsi = preset.induction.turboOn ? 0 : preset.induction.blowerPeakPsi ?? 0;
  const forced = !!preset.induction.turboOn || blowerPsi > 0;
  const boostAt = (kpa) => (forced && kpa > BARO_KPA ? Math.max(0, (kpa - BARO_KPA) / PSI_TO_KPA) : 0);

  // A turbo (or a bigger intake) changes the airflow profile across the MAF, so at a
  // scalar of 1 the ECU under-reads true air by this factor — see `mafErrorFactor` in
  // sweep.js. A FACTORY calibration was made on its own intake and turbo plumbing, so its
  // MAF calibration already cancels it: the scalar is the reciprocal, the ECU reads the
  // true air, and the fuel table commands exactly the mixture it wants delivered.
  const mafScalar = Number((1 / mafErrorFactor(preset.mods, preset.induction.turboOn)).toFixed(3));
  const turbine = presetTurbine(preset);

  // A spooled turbo at part throttle still compresses, and heats, the air upstream of the
  // plate. The dyno and LIVE solve that (`solveInduction`), and so does the advisor
  // (`inductionAtMap`), so the generator must too.
  const memo = new Map();
  const inductionAt = (rpm, kpa) => {
    if (!preset.induction.turboOn) return null;
    const key = `${rpm}:${kpa.toFixed(3)}`;
    if (!memo.has(key)) {
      memo.set(key, inductionAtMap({
        rpm, mapKpa: mapOf(rpm, kpa), boostTargetPsi: curveAt(preset.induction.boost, rpm), turbine,
        compressor: presetCompressor(preset), veAt: manifoldAt(veHw, rpm, kpa).veAt, derived,
        intakeKAt: (b) => chargeTempK(b, preset.mods.intercooler),
        intakeKAtEff: (b, eta) => chargeTempK(b, preset.mods.intercooler, undefined, eta),
      }));
    }
    return memo.get(key);
  };
  const boostPsiAt = (rpm, kpa) => inductionAt(rpm, kpa)?.boostPsi ?? boostAt(mapOf(rpm, kpa));
  const sweptM3 = (derived.displacementL / derived.cyl) / 1000;
  // The charge heated as the dyno heats it: at the compressor map's efficiency where this
  // cell's flow sits (chargeHeatEff), or the fixed one without a turbo.
  /** The full-throttle state at a speed: where a cell above the turbo's reach is read. */
  const edgeMemo = new Map();
  const edgeAt = (rpm) => {
    if (!edgeMemo.has(rpm)) {
      edgeMemo.set(rpm, inductionAtFullThrottle({
        rpm, boostTargetPsi: curveAt(preset.induction.boost, rpm), turbine,
        compressor: presetCompressor(preset), veAt: manifoldAt(veHw, rpm, BARO_KPA).veAt, derived,
        intakeKAt: (b) => chargeTempK(b, preset.mods.intercooler),
        intakeKAtEff: (b, eta) => chargeTempK(b, preset.mods.intercooler, undefined, eta),
      }));
    }
    return edgeMemo.get(rpm);
  };
  // A cell the turbo cannot reach at this speed heats at the compressor's efficiency at the
  // edge it does reach, so the row past reach continues the one below it rather than stepping
  // to another heat, which the interpolated spark would carry onto the cells the engine runs
  // on.
  const chargeKAt = (rpm, kpa) => {
    const boostPsi = boostPsiAt(rpm, kpa);
    const eff = preset.induction.turboOn ? (inductionAt(rpm, kpa) ?? edgeAt(rpm)).compressorEff : null;
    return chargeTempK(boostPsi, preset.mods.intercooler, undefined, chargeHeatEff({ boostPsi, compressorEff: eff ?? null }));
  };
  // The engine's own factory fuel strategy (factoryFuel.js, with its sources): lambda 1 where
  // the ECU runs closed loop, enrichment ramping in with load to a full-load target that
  // varies with speed. The fuel table below is written from it, and a port kit staged on it.
  const fuelPlan = fuelStrategyFor(preset.fuelPlanId ?? preset.id, forced);
  const fuelAfrAt = (rpm, kpa) => 14.7 * factoryLambda(fuelPlan, rpm, kpa, forced, BARO_KPA);
  // A port kit's share of the fuel at a cell, staged as the ECU stages it: the share this
  // calibration's table asks for, unless the pulse that makes for the fuel the cell wants
  // is under the kit's minimum opening. Then, and without a kit, null.
  const kitAt = opts.portKit && derived.injection === 'direct'
    ? (rpm, kpa) => {
      const asked = portShareAt(ecu, rpm, kpa);
      const blend = portKitBlend(derived, asked);
      if (blend.evapInCylinder == null) return null;
      const airG = trappedAirGrams({ veActual: veHw(rpm, kpa) * blend.veScale, mapKpa: kpa, chargeK: chargeKAt(rpm, kpa), sweptM3 });
      const share = stagedPortShare({
        share: asked, fuelG: airG / (fuel.stoich * (fuelAfrAt(rpm, kpa) / 14.7)),
        ecuCc: opts.portKit.ecuInjectorCc, ecuDensity: fuel.density, minOpenMs: ecu.injector.portMinPwMs,
      });
      return share > 0 ? blend : null;
    }
    : null;
  // The cylinder's real filling: the hardware's, less the direct-injection gain the kit's
  // share does not earn. This is what the VE table is written to and the spark solved on.
  const veAt = kitAt ? (rpm, kpa) => veHw(rpm, kpa) * (kitAt(rpm, kpa)?.veScale ?? 1) : veHw;
  const airAt = (rpm, kpa) => trappedAirGrams({ veActual: veAt(rpm, kpa), mapKpa: mapOf(rpm, kpa), chargeK: chargeKAt(rpm, kpa), sweptM3 });
  /** Manifold pressure for a load-axis value: itself, or the pressure trapping that air. */
  const kpaOf = (axes, rpm, v) => kpaForLoad(axes, rpm, v, airAt);
  const loadOf = (axes, rpm, kpa) => loadForKpa(axes, rpm, kpa, airAt);
  const grid = (axes, f) => axes.load.map((v) => axes.rpm.map((rpm) => f(rpm, kpaOf(axes, rpm, v))));

  // VE: the engine's breathing at each cell. FUEL: the engine's own factory strategy
  // (fuelAfrAt above).
  const ve = fitVeRows(L.ve, (rpm, v) => veAt(rpm, kpaOf(L.ve, rpm, v)), derived.redline);
  const afr = grid(L.afr, (rpm, kpa) => Number(fuelAfrAt(rpm, kpa).toFixed(2)));

  // SPARK: MBT where there is margin for it, knock-limited minus the factory safety
  // margin where there is not. That is what a production calibration is. Knock is
  // evaluated against the mixture the engine will ACTUALLY see: the fuel table just
  // written, read the way the running ECU reads it (interpolated to whatever pressure is
  // asked about, between rows too), then un-corrected for the MAF error it was
  // pre-compensated with. That is `evaluatePoint`'s own arithmetic.
  const cellAt = (rpm, kpa, small = /** @type {{ve: number, cam: any, burnedRatio?: number|null}|null} */ (null), trimmed = true) => {
    const induction = inductionAt(rpm, kpa);
    const veActual = small?.ve ?? veAt(rpm, kpa);
    const afrCommanded = readTable(afr, L.afr, rpm, loadOf(L.afr, rpm, kpa));
    // The ECU fuels for the air its VE table CLAIMS. Between rows that is the table's
    // straight-line blend, and breathing is not a straight line in pressure, so the real
    // mixture there is off by truth / table — leaner where the blend under-reads. Exact
    // on the rows themselves; it is the between-row mixture the interpolation walk below
    // has to protect (point.js: airChargeBelievedG).
    const veTable = readTable(ve, L.ve, rpm, loadOf(L.ve, rpm, kpa));
    // In closed loop (below OPEN_LOOP_KPA) the trims hold the mixture on target whatever the
    // VE table says; open loop gets the table's error, and so does closed loop asked untrimmed.
    const lambda = small || (trimmed && kpa < OPEN_LOOP_KPA) ? afrCommanded / 14.7
      : (afrCommanded / 14.7) / effectiveMafFactor(mafErrorFactor(preset.mods, preset.induction.turboOn) * mafScalar, kpa)
        * (veActual / veTable);
    const chargeK = chargeKAt(rpm, kpa);
    const mapKpa = mapOf(rpm, kpa);
    const airChargeG = trappedAirGrams({ veActual, mapKpa, chargeK, sweptM3 });
    const exhaustFlowKgS = (airChargeG / 1000) * (1 + 1 / (fuel.stoich * lambda)) * derived.cyl * (rpm / 2) / 60;
    // On the engine's own pipe and bolt-ons: the backpressure the pull and the advisor
    // price, so the three agree on the knock limit a cell is written to.
    const empKpa = induction ? induction.empKpa : exhaustManifoldKpa({
      turboOn: preset.induction.turboOn, exhaustFlowKgS, turbine,
      exhaustK: exhaustTempK({ chargeIndex: chargeIndexOf(veActual, mapKpa), lambda }),
      pipeDiaIn: EXHAUST_DIA_OPTS[preset.parts.exhaustDiaIdx]?.dia ?? 3.0, mods: preset.mods, rpm,
    });
    // The generator asks the physics the same question the running ECU asks — how much
    // spark will this cylinder take — by solving the same cycle. Burnable mass releases
    // the heat; delivered mass evaporates and cools the charge, split as point.js splits it.
    const deliveredFuelG = airChargeG / (fuel.stoich * lambda);
    // At the cam phase the schedule puts the intake cam: advance closes the intake valve
    // earlier, raising effective compression, which is what the knock limit answers to.
    // Fuel through a kit evaporates off the valve, so cools this charge less.
    const kit = kitAt ? kitAt(rpm, kpa) : null;
    const cyc = cycleInputsFor({
      rpm, mapKpa, empKpa, intakeK: chargeK, airChargeG, burnedRatio: small ? small.burnedRatio : /** @type {any} */ (veHw).burnedAt?.(rpm, kpa),
      burnedFuelG: Math.min(deliveredFuelG, airChargeG / fuel.stoich), fuelMassG: deliveredFuelG, lambda, fuel,
      derived: kit ? { ...derived, evapInCylinder: kit.evapInCylinder } : derived,
      ...(small ? { cam: small.cam } : stateAt ? { cam: stateAt(rpm, kpa).cam } : camAt ? { cam: camOf(camAt, rpm, kpa) } : {}),
    });
    return { safe: knockLimitedSpark(cyc) - FACTORY_KNOCK_MARGIN_DEG, mbt: mbtFromBurn(cyc.burnDeg) };
  };
  // A FACTORY BOOST TARGET NEVER ASKS FOR PRESSURE ITS SPARK TABLE CANNOT PROTECT. Where
  // even the most retard the table can hold is past the knock limit at the published boost
  // (low speed, full boost: the longest time the end gas has to light itself), a
  // production calibration limits boost there instead — the low-speed torque or boost
  // limit every turbo ECU carries. Stepped down by half a psi until spark can protect it.
  const curveRpm = preset.induction.boost.length === CURVE_RPM.length ? CURVE_RPM : RPM;
  // A factory calibration never asks for boost the compressor can only make past its surge
  // line: there the flow stalls and reverses, the compressor heats the air instead of pumping
  // it (compressorMap's SURGE_EFF_PENALTY) and the turbo is damaged, so a maker's boost target
  // stays on the map. Asked anyway, a B58's 17 psi at 1500 RPM met the surge line at 14 and
  // came out of the intercooler at 75 C, past its own engine computer's protection.
  const compressor = presetCompressor(preset);
  const surges = (rpm, p) => {
    const mapKpa = BARO_KPA + p * PSI_TO_KPA;
    const chargeK = chargeTempK(p, preset.mods.intercooler);
    const flowKgS = (veAt(rpm, mapKpa) / 100) * (derived.displacementL / 1000) * ((mapKpa * 1000) / (R_AIR * chargeK)) * (rpm / 120);
    return compressorMap(compressorInUse(compressor, rpm), flowKgS, mapKpa / BARO_KPA).surge;
  };
  const boost = preset.induction.boost.map((psi, i) => {
    if (!preset.induction.turboOn || psi <= 0) return psi;
    let p = psi;
    while (p > 0 && (cellAt(curveRpm[i], BARO_KPA + p * PSI_TO_KPA).safe < SPARK_MIN_DEG || surges(curveRpm[i], p))) p -= 0.5;
    return Math.max(0, p);
  });

  const T = L.timing;
  // Which cells can knock at all: a row gap between two that cannot needs no check
  // between them, because knock only gets likelier with pressure.
  const unbounded = T.load.map(() => T.rpm.map(() => false));
  const timing = T.load.map((v, ri) => T.rpm.map((rpm, ci) => {
    const { safe, mbt } = cellAt(rpm, kpaOf(T, rpm, v));
    unbounded[ri][ci] = safe >= COEFF.KNOCK_UNBOUNDED_BTDC - FACTORY_KNOCK_MARGIN_DEG;
    return Number(clamp(Math.min(mbt, safe), SPARK_MIN_DEG, SPARK_MAX_DEG).toFixed(1));
  }));
  // GM'S OWN FULL-LOAD SPARK, where this is a GM engine with figures of its own
  // (COEFF.GM_STOCK_WOT_SPARK): a production calibration leaves timing under best power at full
  // throttle, the trucks by 8-14 degrees, and the stock table is the one GM shipped, not the one a
  // tuner finds. Read at each cell's own air per cylinder, between GM's 0.60 and 0.80 g rows (held
  // at the nearer row outside them). Only the stock engine: a base map for a changed one is a
  // tuner's, written to the physics.
  const gmWot = COEFF.GM_STOCK_WOT_SPARK[/** @type {'ls6'} */ (preset.stockOfId ?? preset.id)];
  if (Array.isArray(gmWot)) {
    const G = COEFF.GM_STOCK_WOT_SPARK;
    T.load.forEach((v, ri) => T.rpm.forEach((rpm, ci) => {
      const kpa = kpaOf(T, rpm, v);
      if (rpm <= IDLE_COLUMN_MAX_RPM || kpa < OPEN_LOOP_KPA) return;
      const f = clamp((airAt(rpm, kpa) - G.gPerCyl[0]) / (G.gPerCyl[1] - G.gPerCyl[0]), 0, 1);
      const gm = (1 - f) * interp1(G.rpm, gmWot[0], rpm) + f * interp1(G.rpm, gmWot[1], rpm);
      if (gm < timing[ri][ci]) timing[ri][ci] = Number(clamp(gm, SPARK_MIN_DEG, SPARK_MAX_DEG).toFixed(1));
    }));
  }
  // THE MAKER'S OWN FULL-LOAD SPARK on every other factory engine (factorySpark.js): what its stock
  // calibration leaves under the physics' best. Only the stock engine's, as GM's above; it only
  // ever lowers a cell, so the knock walk below still has the last word.
  const sparkPlan = FACTORY_SPARK[/** @type {string} */ (preset.stockOfId ?? preset.id)];
  if (sparkPlan) {
    T.load.forEach((v, ri) => T.rpm.forEach((rpm, ci) => {
      const kpa = kpaOf(T, rpm, v);
      if (rpm <= IDLE_COLUMN_MAX_RPM || kpa < OPEN_LOOP_KPA) return;
      const deg = factorySparkAt(sparkPlan, rpm, kpa, timing[ri][ci]);
      if (deg < timing[ri][ci]) timing[ri][ci] = Number(clamp(deg, SPARK_MIN_DEG, SPARK_MAX_DEG).toFixed(1));
    }));
  }
  // IDLE SPARK RESERVE: the idle columns held under best power, at the engine's own MBT at
  // that speed and COEFF.IDLE_SPARK_REF_KPA less COEFF.IDLE_SPARK_RESERVE_DEG (GM's pattern).
  // Only ever lowers a cell, so the knock walk below still has the last word.
  T.rpm.forEach((rpm, ci) => {
    if (rpm > IDLE_COLUMN_MAX_RPM) return;
    const cap = cellAt(rpm, COEFF.IDLE_SPARK_REF_KPA).mbt - COEFF.IDLE_SPARK_RESERVE_DEG;
    T.load.forEach((_, ri) => {
      if (timing[ri][ci] > cap) timing[ri][ci] = Number(clamp(cap, SPARK_MIN_DEG, SPARK_MAX_DEG).toFixed(1));
    });
  });

  // THE TABLE HAS TO BE SAFE BETWEEN ITS ROWS, NOT ONLY ON THEM. The ECU reads the table
  // interpolated, so between two rows the cylinder gets a blend at a pressure no row sits
  // on, and the knock ceiling falls faster than the blend does (#43, #46). Same
  // constraint and direction of walk as the advisor: from the most boosted row down, so
  // the excess comes out of the cell reaching up into pressure it does not have to carry.
  // Asked at the preset's PEAK boost at every speed: a factory table has to be a valid
  // surface at every pressure, not only the ones this curve reaches at this speed.
  const peakBoostCurve = CURVE_RPM.map(() => Math.max(0, blowerPsi, ...preset.induction.boost));
  T.rpm.forEach((rpm, ci) => {
    const reachKpa = reachableKpa({ turboOn: forced, boostCurve: peakBoostCurve, rpm });
    const reach = loadOf(T, rpm, reachKpa);
    for (let ri = 1; ri < T.load.length; ri += 1) {
      const span = T.load[ri - 1] - T.load[ri];
      const entered = clamp((reach - T.load[ri]) / span, 0, 1);
      if (entered <= 0 || (unbounded[ri][ci] && unbounded[ri - 1][ci])) continue;
      const room = interpolationRoomDeg({
        // Trimmed or before the trims have caught up, whichever knocks first: the advisor asks both.
        ceilingAtFrac: (f) => {
          const kpa = kpaOf(T, rpm, T.load[ri] + f * span);
          return kpa < OPEN_LOOP_KPA ? Math.min(cellAt(rpm, kpa).safe, cellAt(rpm, kpa, null, false).safe) : cellAt(rpm, kpa).safe;
        },
        aboveDeg: timing[ri - 1][ci],
        entered,
      });
      if (room < timing[ri][ci]) timing[ri][ci] = Number(clamp(Math.floor(room * 2) / 2, SPARK_MIN_DEG, SPARK_MAX_DEG).toFixed(1));
    }
  });
  // A naturally aspirated factory map ends at full throttle. Its maker never ran it in boost,
  // so its cells past what the engine can reach hold its full-throttle values, which is what
  // its ECU reads there anyway: past its last breakpoint it reads that row.
  if (!forced) {
    const plateau = (table, axes) => axes.rpm.forEach((rpm, ci) => {
      const reach = loadOf(axes, rpm, reachableKpa({ turboOn: false, boostCurve: peakBoostCurve, rpm }));
      const atReach = readTable(table, axes, rpm, reach);
      axes.load.forEach((l, ri) => { if (l > reach) table[ri][ci] = Number(atReach.toFixed(2)); });
    });
    plateau(timing, T);
    plateau(afr, L.afr);
    plateau(ve, L.ve);
  }
  // A FULL-LOAD ROW NEVER ASKS FOR MORE SPARK THAN THE ROW UNDER IT. The knock limit only
  // falls with pressure, and a calibrator draws the full-load rows that way: a boost spike or a
  // hot day reads more pressure and meets less spark, never more. Where best-power timing comes
  // out a little higher at the higher row (a turbo LS1's 150 kPa row at 7500 RPM over its 100 kPa
  // row), the higher row takes the lower one's number.
  monotoneFullLoad(timing, T, (rpm, v) => kpaOf(T, rpm, v));
  // Tables written for the boost the engine will actually be asked for: where the limit
  // took boost out, the calibration is generated again at the limited curve (once — the
  // limit is already met there), so RESET, which starts from that curve, gives it back.
  if (deacCylinders(preset.engine)) ecu.deac = deacCalibration();
  if (preset.engine.sequential) ecu.sequential = { ...preset.engine.sequential };
  if (preset.engine.lift?.type === 'steps') {
    ecu.vvt.lobes = lobeCalibration(preset, hw, ecu.vvt, (rpm, kpa, small) => { const c = cellAt(rpm, kpa, small); return Math.min(c.safe, c.mbt); },
      (rpm, kpa) => readTable(ve, L.ve, rpm, loadOf(L.ve, rpm, kpa)));
  }
  if (boost.some((b, i) => b !== preset.induction.boost[i])) {
    return factoryCalibration({ ...preset, induction: { ...preset.induction, boost } }, layout, opts);
  }
  ecu.protect.leanLambda = factoryLeanLimit(ecu.protect, afr, L.afr.load);
  if (METERS_BY_MAF.has(preset.stockOfId ?? preset.id)) ecu.config.airModel = 'maf';
  return { ve, timing, afr, mafScalar, layout: L, ecu, boost };
}

/**
 * When the ECU may shut cylinders (ecu/deac.js, with the sources). The torque line runs from Audi's
 * 120 Nm at the bottom of the window to its 250 at the top.
 */
const deacCalibration = () => ({
  enabled: true, minRpm: 960, maxRpm: 3500, maxNm: { x: [1000, 1500, 2000, 3500], z: [120, 130, 140, 140] },
  hystNm: 10, minEctC: 30, minGear: 3, holdS: 3,
});

/** Pressures the small-lobe corrections are written at, kPa. */
const LOBE_KPA = [20, 27, 35, 50, 65, 80, 100, 125, 150];

/**
 * The ECU's side of two sets of cam lobes (ecu/lobes.js): where it changes over, and how far the
 * small set's filling and best spark sit from the full set's, which the tables are written for.
 *
 * WHERE IT CHANGES comes from the maker where it is published (`lift.factorySwitch`). Porsche says
 * only that the small lobes serve idle and part load, so for the 9A2 it is an ESTIMATE: as high as the small lobes can be used without the throttle running
 * out: 80 kPa to 3500 RPM, falling to nothing at 5000.
 * @param {Preset} preset @param {any} hw @param {any} vvt
 * @param {(rpm: number, kpa: number, small?: {ve: number, cam: any, burnedRatio?: number|null}) => number} sparkAt
 * @param {(rpm: number, kpa: number) => number} tableAt the VE table as the ECU reads it, which is
 *   what the correction multiplies
 */
function lobeCalibration(preset, hw, vvt, sparkAt, tableAt) {
  const cfg = /** @type {any} */ (preset.engine);
  const phases = veTruthByPhaseFor(cfg, preset.mods, hw);
  const rpmAx = [...vvt.intakeTarget.x];
  const known = cfg.lift.factorySwitch;
  const top = Math.min(cfg.redline ?? 7000, 5500);
  const at = (rpm, kpa) => {
    const r = Math.min(rpm, top);
    const cam = onLobe(cfg, { intakeAdvDeg: read2(vvt.intakeTarget, r, kpa), exhaustRetDeg: read2(vvt.exhaustTarget, r, kpa) }, 0);
    const ve = veAtPhase(phases, r, kpa, cam.intakeAdvDeg, 0);
    return { r, ve, burnedRatio: burnedAtPhase(phases, r, kpa, { ...cam, lift: 0 }), vePct: (100 * ve) / tableAt(rpm, kpa) - 100, cam: camStateOf(cfg, cam, 0) };
  };
  const cells = LOBE_KPA.map((kpa) => rpmAx.map((rpm) => {
    const low = at(rpm, kpa);
    return { ve: Number(low.vePct.toFixed(1)), spark: Number(clamp(Math.floor(2 * (sparkAt(low.r, kpa, low) - sparkAt(low.r, kpa))) / 2, -20, 20).toFixed(1)) };
  }));
  return {
    switchKpa: known ? { x: known.rpm, z: known.kpa } : { x: rpmAx, z: rpmAx.map((r) => Math.round(clamp(80 * (5000 - r) / 1500, 0, 80))) },
    hystKpa: known?.hystKpa ?? 5,
    lowVe: { x: rpmAx, y: LOBE_KPA, z: cells.map((row) => row.map((c) => c.ve)) },
    lowSpark: { x: rpmAx, y: LOBE_KPA, z: cells.map((row) => row.map((c) => c.spark)) },
  };
}

/**
 * The cam and lift calibration of an engine with Nissan's VVEL: Nissan's own tables, and the
 * filling they make at full throttle, which is what 100% load means to its ECU.
 * @param {Preset} preset @param {any} hw @param {any} vvt the default VVT section
 */
function vvelCalibration(preset, hw, vvt) {
  const cfg = /** @type {any} */ (preset.engine);
  const { x, y } = vvt.intakeTarget;
  const { target, intakeTarget } = vvelFactoryMaps(x, y);
  // No boost here: full load is the engine's own, and pressure takes it past 100%.
  const engine = { cfg, breathing: veTruthByPhaseFor(cfg, preset.mods, { ...hw, turboOn: false, turbine: null }), body: airBodyOf(cfg, preset.mods) };
  const redline = cfg.redline ?? 7000;
  const refAir = x.map((r) => {
    const rpm = Math.min(r, redline);
    return Number(wideOpenFillKpa(engine, rpm, { lift: read2(target, rpm, BARO_KPA), intakeAdvDeg: read2(intakeTarget, rpm, BARO_KPA) }).toFixed(2));
  });
  return { ...vvt, intakeTarget, lift: { target, refAir: { x: [...x], z: refAir }, min: cfg.lift.min, max: cfg.lift.nominal, rateDegS: ECU_COEFF.VVEL_RATE_DEG_S } };
}

/**
 * The engine computer's torque limit as the factory engine left with it: on one rated as a
 * torque plateau (`factory.torqueCapped`), the rated torque, and above the plateau the rated
 * power at each speed, held by trimming boost; otherwise the limit as given. The factory
 * calibration writes it and TUNE's pages compare against it, so the two are one rule.
 * @param {{factory?: {torqueCapped?: boolean, crankTq?: number, crankHp?: number}}|null|undefined} preset
 * @param {any} torque the engine computer's default torque section
 * @returns {any}
 */
export function factoryTorqueLimit(preset, torque) {
  const f = preset?.factory;
  if (!f?.torqueCapped || !torque?.limitByRpm || !f.crankTq || !f.crankHp) return torque;
  const tqNm = f.crankTq * NM_PER_LBFT;
  const watts = f.crankHp * HP_TO_W;
  return {
    ...torque,
    method: 'boost',
    limitByRpm: { ...torque.limitByRpm, z: torque.limitByRpm.x.map((r) => Math.round(Math.min(tqNm, watts / ((2 * Math.PI * r) / 60)))) },
  };
}

/**
 * Factory engines whose computer fuels from its MAF and holds no VE table to tune: Nissan's VQ
 * V6s (MotoIQ, Project 350Z, ECU tuning with UpRev: "runs off of a Mass Airflow Meter").
 * Tuning one is its MAF curve, K, and the fuel and spark tables. The other engines keep the
 * default until a source says how theirs works.
 */
const METERS_BY_MAF = new Set(['vq35de-revup', 'vq35de', 'vq35hr', 'vq37vhr']);

/**
 * An engine's calibration on an aftermarket ECU that works its air out from a VE table with a MAF
 * trim, which a Nissan's own computer does not. The lessons and the career's customer cars run one,
 * so there is a VE table to teach on.
 * @template {{ecu?: any}} T
 * @param {T} patch an `applyPreset` patch
 * @returns {T}
 */
export const onStandaloneEcu = (patch) => (patch.ecu?.config?.airModel === 'maf'
  ? { ...patch, ecu: { ...patch.ecu, config: { ...patch.ecu.config, airModel: 'blend' } } } : patch);

/** A base map loads into the ECU the car has: how it works out its air is the ECU's, not the map's. */
export const keepAirModel = (/** @type {any} */ ecu, /** @type {any} */ from) => (from?.config?.airModel ? { ...ecu, config: { ...ecu.config, airModel: from.config.airModel } } : ecu);

/**
 * The lean protection limit a factory calibration ships with: the default, or just past the
 * leanest mixture the maker itself runs on boost (a stoichiometric direct-injected engine).
 * @param {{leanLambda: number, leanMinKpa: number}} protect
 * @param {number[][]} afr
 * @param {number[]} load kPa
 */
export function factoryLeanLimit(protect, afr, load) {
  const onBoost = load.flatMap((k, ri) => (k > protect.leanMinKpa ? afr[ri] : []));
  return onBoost.length ? Number(Math.max(protect.leanLambda, Math.max(...onBoost) / 14.7 + 0.02).toFixed(2)) : protect.leanLambda;
}

/**
 * Holds each full-load row (from OPEN_LOOP_KPA up) to no more spark than the row under it, in
 * place, by lowering the higher row.
 * @param {number[][]} timing
 * @param {{rpm: number[], load: number[]}} axes
 * @param {(rpm: number, load: number) => number} kpaAt a row's manifold pressure at a speed
 * @returns {number} the most a cell was lowered, degrees
 */
export function monotoneFullLoad(timing, axes, kpaAt) {
  const up = axes.load.map((v, ri) => [v, ri]).sort((a, b) => a[0] - b[0]).map(([, ri]) => ri);
  let most = 0;
  axes.rpm.forEach((rpm, ci) => {
    let cap = Infinity;
    for (const ri of up) {
      if (kpaAt(rpm, axes.load[ri]) < OPEN_LOOP_KPA) continue;
      if (timing[ri][ci] > cap) { most = Math.max(most, timing[ri][ci] - cap); timing[ri][ci] = cap; }
      cap = timing[ri][ci];
    }
  });
  return most;
}

/**
 * The factory calibration on an engine computer's own breakpoints (layouts.js), or on the
 * engine-sized layout when `layout` is null. Kept for callers written before every
 * calibration could take a layout.
 *
 * @param {Preset} preset
 * @param {import('./layouts.js').Layout|string|null} layout
 */
export function factoryCalibrationOn(preset, layout) {
  return factoryCalibration(preset, layout);
}

/** Worked out once an engine: finding the schedule fills the cylinder at every cam position. */
const FACTORY_VVT = new Map();
/**
 * The cam-phaser settings a preset leaves the factory with: what its VVT page calls factory.
 * @param {Preset} preset
 * @returns {ReturnType<typeof defaultEcuCalibration>['vvt']}
 */
export function factoryVvtOf(preset) {
  if (!FACTORY_VVT.has(preset.id)) FACTORY_VVT.set(preset.id, factoryCalibration(preset).ecu.vvt);
  return FACTORY_VVT.get(preset.id);
}

/**
 * The spark plug gap an engine leaves the factory with, mm, to BUILD's tenth. A boosted engine
 * is gapped tighter, because the denser charge takes more voltage to jump: 0.030 in (0.76 mm)
 * on the B58 and N54, 0.8 mm on the EA888, 0.032 in (0.81 mm) on the EJ257, as the plugs'
 * sellers list the factory part (ECS Tuning, BMW Tuning, RallySport Direct). The FA20DIT's was
 * not found; it is given the same. At the default 1.0 mm a B58 ran at its coils' limit
 * stock, and a point more compression misfired on half its events.
 * @param {Preset|null|undefined} preset
 */
export function stockPlugGapMm(preset) {
  return preset?.parts?.plugGapMm ?? 1.0;
}

/**
 * Everything the app needs to switch to this engine, as one patch.
 *
 * Returned rather than applied, so preset behaviour is testable without React.
 *
 * @param {Preset} preset
 * @returns {object} a complete state patch
 */
export function applyPreset(preset, layout = null) {
  const { ve, timing, afr, mafScalar, layout: L, ecu, boost } = factoryCalibration(preset, layout);
  return {
    presetId: preset.id,
    mafScalar,
    // A catalogue engine's own reciprocating assembly, rated to its own factory limiter:
    // raise the redline past that and BUILD and the pull log say the parts are past it.
    engineConfig: { ...benchEngineOf(preset), bottomEndRatedRpm: preset.bottomEndRatedRpm ?? preset.engine.redline },
    mods: { ...preset.mods },
    turboOn: preset.induction.turboOn,
    // The published boost, limited where the spark table cannot protect it (factoryCalibration).
    boostCurve: boost,
    turbineIdx: preset.induction.turbineIdx,
    turbineCount: preset.induction.turbineCount ?? 1,
    compressorIdx: preset.induction.compressorIdx,
    // The induction it leaves the factory with, kept apart from what is fitted now: RESET
    // ALL TO STOCK calibrates for this (stockCalibrationFor), never for boost added since.
    factoryInduction: {
      turboOn: preset.induction.turboOn, turbineIdx: preset.induction.turbineIdx,
      turbineCount: preset.induction.turbineCount ?? 1, compressorIdx: preset.induction.compressorIdx, boostCurve: boost,
    },
    injIdx: preset.parts.injectorIdx,
    // The injector it left the factory with, so the screens mark that size "(stock)".
    factoryInjIdx: preset.parts.injectorIdx,
    ecuInjectorCc: INJECTOR_OPTS[preset.parts.injectorIdx].cc,
    ...presetTank(preset),
    // The plugs it left the factory with (`stockPlugGapMm`).
    plugGapMm: stockPlugGapMm(preset),
    exhaustDiaIdx: preset.parts.exhaustDiaIdx,
    ve, timing, afr,
    // The breakpoints the three tables are on, kept with them.
    layout: L,
    // The engine management a factory ships with: its knock threshold is set to this
    // engine's own valvetrain noise, which is why a preset carries its own; and, on an
    // engine with cam phasers, the intake schedule its tables were written for.
    ecu,
  };
}

/**
 * What a player must type to describe an engine of their own, and the range each figure
 * can take: the range the model's physics is checked across, and no wider. The property
 * and consistency tests (tests/physics-invariants.test.js, tests/consistency-fuzz.test.js)
 * build thousands of random engines from exactly these ranges (tests/randomBuilds.js) and
 * hold every one to energy, mass, units and the direction each lever pulls. Widened to a
 * 110 mm bore and 14:1, those tests found engines where enrichment stops cooling the
 * exhaust and the ECU stops matching the open-loop model, so the form refuses such
 * figures rather than show numbers nobody has checked. The stroke reaches 102 mm for the
 * GM LQ4's 101.6.
 *
 * The redline reaches 11,000 RPM. The tables are sized to the engine (layouts.js) and the
 * breathing is worked out at every speed, not read off a grid, so nothing stops at a
 * column. What can stop an engine is its bottom end: the form takes what the pistons and
 * rods are built from (`bottomEnd`), and BUILD and the pull log say when the redline puts
 * them past their mean piston speed (bottomEnd.js). The physics above 7500 RPM is checked
 * against five published high-revving engines (docs/accuracy.md), not against 11,000-RPM
 * ones, of which there are none on sale; past about 9,000 it is extrapolation and BUILD
 * says so.
 *
 * BUILD's sliders use the same ranges, so anything the form accepts, the sliders can show
 * and the player can then adjust.
 */
export const CUSTOM_ENGINE_LIMITS = Object.freeze({
  bore: { min: 75, max: 105, step: 0.5, unit: 'mm', why: 'Outside this range the simulator\'s physics has not been checked.' },
  stroke: { min: 65, max: 102, step: 0.5, unit: 'mm', why: 'Outside this range the simulator\'s physics has not been checked.' },
  compression: { min: 8.0, max: 13, step: 0.1, unit: ':1', why: 'Outside this range the simulator\'s physics has not been checked.' },
  redline: {
    min: 4000, max: 11000, step: 100, unit: 'rpm',
    why: 'Past 11,000 rpm is racing-engine territory the simulator has no published engine to check against.',
  },
  camDuration: { min: 180, max: 300, step: 1, unit: '°' },
  exhaustCamDuration: { min: 180, max: 300, step: 1, unit: '°' },
  // The head and cam card's own figures, each optional (absent, the model's usual one). Lift
  // at the valve: production cams lift about 9-12 mm, race cams past 15.
  intakeLiftMm: { min: 6, max: 18, step: 0.1, unit: 'mm' },
  exhaustLiftMm: { min: 6, max: 18, step: 0.1, unit: 'mm' },
  exhaustValveMm: { min: 20, max: 50, step: 0.1, unit: 'mm' },
  // Port flow on a flow bench at 28 inches of water: a stock port 150-250 cfm, a race head's
  // past 350; exhaust ports flow about three quarters of the intake's.
  intakePortCfm: { min: 120, max: 420, step: 1, unit: 'cfm' },
  exhaustPortCfm: { min: 90, max: 330, step: 1, unit: 'cfm' },
  // Lobe separation: aftermarket cams are ground 104-118 degrees, OEM ones wider (Nissan's
  // VQ35DE Rev-Up 126, its phasers parked; the RS 3 five-cylinder 142.5, its exhaust phaser
  // parked 42 degrees early). Installed
  // intake centreline: about four degrees before the separation is the usual install.
  lsaDeg: { min: 100, max: 145, step: 0.5, unit: '°' },
  iclDeg: { min: 96, max: 130, step: 0.5, unit: '°' },
  runnerMm: { min: 100, max: 900, step: 5, unit: 'mm' },
  // Long-tube header primaries: 24-36 inches is the usual run, 1.5-2 inch tube.
  headerPrimaryMm: { min: 300, max: 1200, step: 5, unit: 'mm' },
  headerPrimaryIdMm: { min: 28, max: 55, step: 0.1, unit: 'mm' },
});

/** How much longer than the intake lobe a builder's exhaust lobe is taken to be when not given, degrees. */
const EXHAUST_LOBE_LONGER_DEG = 8;


/** The most a player's own engine's injectors are sized to be open at full throttle (85 %, the usual rule). */
const INJECTOR_SIZING_MAX_DUTY = 0.85;

/**
 * Checks the figures a player entered for an engine of their own.
 *
 * @param {{configuration?: string, bore?: number|string, stroke?: number|string, compression?: number|string,
 *   redline?: number|string, camDuration?: number|string|null, exhaustCamDuration?: number|string|null, injection?: string, valvetrain?: string,
 *   valvesPerCyl?: number|string, blockMaterial?: string, headMaterial?: string, bottomEnd?: string}} spec
 * @returns {{ok: true, engine: import('./engine.js').EngineConfig, estimated: string[], assumed: string[]}
 *   | {ok: false, errors: Record<string, string>}} `estimated` names every figure that was
 *   not entered and so was filled with a stated typical value; `assumed` is the same figures'
 *   `EngineConfig` keys, which the app keeps so the engine screen can say so until they are set
 */
export function validateCustomEngine(spec) {
  /** @type {Record<string, string>} */
  const errors = {};
  const num = (key) => {
    const raw = spec[key];
    if (raw === '' || raw == null) { errors[key] = 'Required.'; return null; }
    const v = Number(raw);
    const lim = CUSTOM_ENGINE_LIMITS[key];
    if (!Number.isFinite(v)) { errors[key] = 'Enter a number.'; return null; }
    if (v < lim.min || v > lim.max) { errors[key] = `Between ${lim.min} and ${lim.max} ${lim.unit}.${lim.why ? ` ${lim.why}` : ''}`; return null; }
    return v;
  };
  if (!CONFIG_OPTS.includes(spec.configuration)) errors.configuration = 'Choose the cylinder layout.';
  const bore = num('bore');
  const stroke = num('stroke');
  const compression = num('compression');
  const redline = num('redline');
  /** @type {string[]} */
  const estimated = [];
  /** @type {string[]} */
  const assumed = [];
  let camDuration = 210;
  if (spec.camDuration === '' || spec.camDuration == null) { estimated.push('cam duration (210° assumed)'); assumed.push('camDuration'); }
  else {
    const v = Number(spec.camDuration);
    const lim = CUSTOM_ENGINE_LIMITS.camDuration;
    if (!Number.isFinite(v) || v < lim.min || v > lim.max) errors.camDuration = `Between ${lim.min} and ${lim.max} ${lim.unit}, or leave blank.`;
    else camDuration = v;
  }
  // The exhaust lobe, where the builder does not give it: factory cams run it longer than
  // the intake, by -1 to +22 degrees across the published cams in ENGINE_PRESETS (about +8
  // on average), since the exhaust valve is smaller and the blowdown wants an early opening.
  let exhaustCamDuration = Math.min(CUSTOM_ENGINE_LIMITS.exhaustCamDuration.max, camDuration + EXHAUST_LOBE_LONGER_DEG);
  if (spec.exhaustCamDuration === '' || spec.exhaustCamDuration == null) {
    estimated.push(`exhaust cam duration (${exhaustCamDuration}° assumed, ${EXHAUST_LOBE_LONGER_DEG}° longer than the intake as factory cams run)`);
    assumed.push('exhaustCamDuration');
  } else {
    const v = Number(spec.exhaustCamDuration);
    const lim = CUSTOM_ENGINE_LIMITS.exhaustCamDuration;
    if (!Number.isFinite(v) || v < lim.min || v > lim.max) errors.exhaustCamDuration = `Between ${lim.min} and ${lim.max} ${lim.unit}, or leave blank.`;
    else exhaustCamDuration = v;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const bottomEnd = BOTTOM_END_OPTS.some((o) => o.id === spec.bottomEnd) ? spec.bottomEnd : DEFAULT_BOTTOM_END;
  const valvetrain = /** @type {'ohv'|'sohc'|'dohc'} */ (VALVETRAIN_OPTS.some((o) => o.id === spec.valvetrain) ? spec.valvetrain : 'dohc');
  const valvesPerCyl = /** @type {2|3|4|5} */ (VALVES_PER_CYL_OPTS.includes(Number(spec.valvesPerCyl)) ? Number(spec.valvesPerCyl) : 4);
  if (!spec.valvetrain) { estimated.push('valvetrain (DOHC assumed)'); assumed.push('valvetrain'); }
  if (!spec.valvesPerCyl) { estimated.push('valves per cylinder (4 assumed)'); assumed.push('valvesPerCyl'); }
  const material = (m) => (MATERIAL_OPTS.includes(m) ? m : 'Aluminum');
  if (!spec.blockMaterial) { estimated.push('block material (aluminium assumed)'); assumed.push('blockMaterial'); }
  if (!spec.headMaterial) { estimated.push('head material (aluminium assumed)'); assumed.push('headMaterial'); }
  if (!spec.injection) { estimated.push('fuel injection (port assumed)'); assumed.push('injection'); }
  if (!spec.bottomEnd) { estimated.push('pistons and rods (production assumed)'); assumed.push('bottomEnd'); }
  return {
    ok: true,
    estimated,
    assumed,
    engine: {
      configuration: /** @type {'I4'|'I5'|'I6'|'V6'|'V8'|'H4'|'H6'} */ (spec.configuration),
      bore: /** @type {number} */ (bore), stroke: /** @type {number} */ (stroke),
      compression: /** @type {number} */ (compression),
      blockMaterial: /** @type {'Cast Iron'|'Aluminum'} */ (material(spec.blockMaterial)),
      headMaterial: /** @type {'Cast Iron'|'Aluminum'} */ (material(spec.headMaterial)),
      injection: spec.injection === 'direct' ? 'direct' : 'port',
      // Valve springs specified for the redline, as a builder specifies them: stiff enough
      // to keep the valves on the cam COEFF.SPRING_MARGIN_RPM past the limiter, never softer than
      // the stock rate. A 9000-RPM engine on stock springs floats its valves at 8000, which
      // no one who chose that redline would build.
      camDuration, exhaustCamDuration,
      springRate: springRateFor(/** @type {number} */ (redline), Math.max(camDuration, exhaustCamDuration), null, valvetrain),
      redline: /** @type {number} */ (redline),
      valvetrain, valvesPerCyl, bottomEnd,
    },
  };
}

/**
 * Everything the app needs to start on an engine the player described, as one patch: the
 * same shape `applyPreset` returns, with a factory-style calibration generated from the
 * physics for these exact figures (never a table borrowed from another engine), the
 * smallest stock injector that feeds that calibration's own full-throttle airflow at no
 * more than 85 % duty, and the exhaust nearest the ideal diameter. `presetId` is null: it is not a catalogue
 * engine, so nothing may claim to be a published figure.
 *
 * @param {import('./engine.js').EngineConfig} engine from {@link validateCustomEngine}
 * @param {string[]} [assumed] the `assumed` keys from {@link validateCustomEngine}
 * @returns {object} a complete state patch
 */
export function customEnginePatch(engine, assumed = []) {
  const derived = deriveEngine(engine);
  const cylinders = CYL_COUNT[engine.configuration];
  const ideal = idealExhaustDiameter(derived.displacementL);
  const exhaustDiaIdx = EXHAUST_DIA_OPTS.reduce((best, o, i) => (Math.abs(o.dia - ideal) < Math.abs(EXHAUST_DIA_OPTS[best].dia - ideal) ? i : best), 0);
  /** @param {number} injectorIdx @returns {Preset} */
  const adHoc = (injectorIdx) => ({
    id: 'custom', name: 'Your engine', manufacturer: '', years: '', blurb: '',
    factory: { displacementL: derived.displacementL },
    engine,
    induction: { turboOn: false, turbineIdx: 1, compressorIdx: 1, boost: RPM.map(() => 0) },
    parts: { injectorIdx, exhaustDiaIdx, octaneIdx: 0 },
    mods: { intake: false, exhaust: false, headers: false, intercooler: false },
  });
  // Injectors sized from this engine's own full-throttle airflow, cam and all, read off the
  // calibration's VE and fuel tables at every speed up to the redline: each cylinder's fuel
  // per cycle has to fit in 85 % of the cycle, less the injector's dead time. (A flat
  // power-per-litre guess left a 270-degree cam out of injector at the top of its first pull.)
  const fuel = OCTANE_OPTS[0];
  const cal = applyPreset(adHoc(INJECTOR_OPTS.length - 1));
  const speeds = [];
  for (let r = 1500; r < engine.redline; r += 250) speeds.push(r);
  speeds.push(engine.redline);
  const neededCc = (deadMs) => Math.max(...speeds.map((rpm) => {
    const airPerCylG = (readEcuTable(cal, 've', rpm, { mapKpa: BARO_KPA }) / 100) * (derived.displacementL / 1000 / cylinders) * RHO_AIR * 1000;
    const fuelPerCylG = airPerCylG / ((readEcuTable(cal, 'afr', rpm, { mapKpa: BARO_KPA }) / 14.7) * fuel.stoich);
    const openMs = INJECTOR_SIZING_MAX_DUTY * (120000 / rpm) - deadMs;
    return (fuelPerCylG * 60000) / (fuel.density * openMs);
  }));
  // The smallest that covers it; the largest stocked when none does.
  const fits = INJECTOR_OPTS.findIndex((o) => o.cc >= neededCc(injectorDeadTimeMs(13.5, undefined, o.cc)));
  const injectorIdx = fits === -1 ? INJECTOR_OPTS.length - 1 : fits;
  const patch = applyPreset(adHoc(injectorIdx));
  // Not a catalogue engine: its pistons and rods are what the player said they are
  // (`bottomEnd`), not a factory assembly rated to whatever redline was typed.
  const { bottomEndRatedRpm: _rated, ...engineConfig } = patch.engineConfig;
  return { ...patch, engineConfig, presetId: null, assumed };
}

/**
 * The bolt-ons RESET ALL TO STOCK leaves on: none, except an intercooler while a turbo or a
 * supercharger is fitted. The reset keeps the induction hardware (it resets a calibration,
 * it does not uninstall a turbo), and the intercooler is part of it: every factory turbo
 * engine in the catalogue has one. Taking it off left a stock N54 or Golf R logging IAT and
 * EGT protection on its next pull.
 *
 * @param {{mods?: {intercooler?: boolean|number}, turboOn?: boolean, blowerId?: string|null}} build
 * @returns {{intake: boolean, exhaust: boolean, headers: boolean, intercooler: boolean|number}}
 */
export function stockModsOf(build) {
  const forced = !!build.turboOn || !!build.blowerId;
  return { intake: false, exhaust: false, headers: false, intercooler: forced && (build.mods?.intercooler ?? false) };
}

/**
 * The factory-style calibration for the hardware on the bench, with its bolt-ons taken off
 * (`stockModsOf`) and on the induction it left the factory with: what RESET ALL TO STOCK
 * writes. Generated from the physics for THIS engine, fuel and
 * boost, exactly as a catalogue preset's own is, so it is knock-safe on a turbo or a big V8
 * as much as on the Nissan V6 the generic tables were drawn for. A port injection kit on a
 * direct-injected engine is part of the hardware on the bench, so the tables are written
 * for it on factory staging, the port share and minimum opening RESET ALL writes with them.
 *
 * @param {{engineConfig: object, turboOn: boolean, boostCurve: number[], turbineIdx: number,
 *   turbineCount?: number, compressorIdx: number, injIdx: number, exhaustDiaIdx: number,
 *   octaneIdx: number, ethanolPct?: number, plugGapMm?: number, mods?: object, blowerId?: string|null, presetId?: string|null,
 *   factoryInduction?: {turboOn: boolean, turbineIdx: number, turbineCount?: number, compressorIdx: number, boostCurve: number[]}|null,
 *   portKit?: {injIdx: number, ecuInjectorCc: number}|null}} build the BUILD
 *   slice (or the fields of it named)
 * @param {import('./layouts.js').Layout|string|null} [layout] the breakpoints to write on: the
 *   tune's own, so a reset changes the numbers and not the axes the player is looking at
 * @returns {ReturnType<typeof factoryCalibration>}
 */
export function stockCalibrationFor(build, layout = null) {
  // The induction the engine left the factory with (`build.factoryInduction`, recorded when
  // the engine is chosen; none means naturally aspirated, as every engine of the player's own
  // starts).
  const f = build.factoryInduction ?? null;
  const induction = f
    ? { turboOn: !!f.turboOn, turbineIdx: f.turbineIdx, turbineCount: f.turbineCount ?? 1, compressorIdx: f.compressorIdx, boost: f.boostCurve }
    : { turboOn: false, turbineIdx: build.turbineIdx, turbineCount: 1, compressorIdx: build.compressorIdx, boost: build.boostCurve.map(() => 0) };
  // The factory engine it is, when it is one: RESET gives back what that engine's own calibration
  // holds, its maker's full-load spark (GM_STOCK_WOT_SPARK) and its torque limit included, the
  // same tables and limit choosing the engine wrote. (Reset by its hardware alone, an LS6 came
  // back with best-power spark where its preset carries GM's, and TUNE marked the difference.)
  const origin = build.presetId ? ENGINE_PRESETS.find((x) => x.id === build.presetId) ?? null : null;
  /** @type {Preset} */
  const hardware = {
    id: 'stock', name: 'Stock', manufacturer: '', years: '', blurb: '',
    factory: origin?.factory ?? {},
    engine: /** @type {any} */ (build.engineConfig),
    induction,
    parts: { injectorIdx: build.injIdx, exhaustDiaIdx: build.exhaustDiaIdx, octaneIdx: build.octaneIdx },
    mods: stockModsOf({ ...build, turboOn: induction.turboOn, blowerId: null }),
    fuel: tankFuel(/** @type {any} */ (build)),
    // The factory engine it started as, for that engine's own fuel strategy (factoryFuel.js).
    fuelPlanId: build.presetId ?? null,
    stockOfId: origin?.id ?? null,
  };
  return factoryCalibration(hardware, layout, { portKit: portKitOf(build) });
}

/**
 * A base start-up map for the engine as it is built now: the parts fitted, the boost asked
 * for, the bolt-ons on.
 * @param {Parameters<typeof stockCalibrationFor>[0] & {originPresetId?: string|null}} build
 * @param {import('./layouts.js').Layout|string|null} [layout]
 * @returns {ReturnType<typeof factoryCalibration>}
 */
export function baseMapFor(build, layout = null) {
  /** @type {Preset} */
  const hardware = {
    id: 'base', name: 'Base map', manufacturer: '', years: '', blurb: '',
    factory: {},
    engine: /** @type {any} */ (build.engineConfig),
    induction: {
      turboOn: build.turboOn, turbineIdx: build.turbineIdx, turbineCount: build.turbineCount ?? 1,
      compressorIdx: build.compressorIdx, boost: build.boostCurve,
      // A supercharger is no turbo with a target: its boost is what the drive ratio and the
      // engine's own airflow make. The map needs its rows, its heat and boost's fuel all the same.
      ...(build.blowerId ? { blowerPeakPsi: Math.max(0, ...blowerCurve(/** @type {any} */ (build), tankFuel(/** @type {any} */ (build))).map((p) => p.boostPsi)) } : {}),
    },
    parts: { injectorIdx: build.injIdx, exhaustDiaIdx: build.exhaustDiaIdx, octaneIdx: build.octaneIdx },
    mods: { intake: !!build.mods?.intake, exhaust: !!build.mods?.exhaust, headers: !!build.mods?.headers, intercooler: !!build.mods?.intercooler },
    fuel: tankFuel(/** @type {any} */ (build)),
    fuelPlanId: build.originPresetId ?? build.presetId ?? null,
  };
  const cal = factoryCalibration(hardware, layout, { portKit: portKitOf(build) });
  return { ...cal, timing: startUpTiming(cal.timing, layoutById(cal.layout).timing) };
}

/**
 * How far a start-up map's spark sits short of the engine's target at full load. A base
 * map is what a tuner loads so a new or changed engine starts and survives its first pull,
 * not a tune: the timing is the tuner's to find on the dyno, so it starts short of it.
 */
export const START_UP_RETARD_DEG = 4;

/**
 * A start-up map's spark: the factory rule's timing with START_UP_RETARD_DEG taken out of the
 * full-load cells (from where open loop begins, OPEN_LOOP_KPA, up), so the first pull is safe
 * and the timing left is the player's to find from the log and TUNE.
 * @param {number[][]} timing
 * @param {import('./layouts.js').TableAxes} axes the spark table's breakpoints
 * @returns {number[][]}
 */
export function startUpTiming(timing, axes) {
  const top = Math.max(...axes.load);
  const full = (load) => (axes.loadUnit === 'kPa' ? load >= OPEN_LOOP_KPA : load >= top * 0.6);
  return timing.map((row, ri) => (full(axes.load[ri])
    ? row.map((v, ci) => (axes.rpm[ci] > IDLE_COLUMN_MAX_RPM ? Math.max(SPARK_MIN_DEG, v - START_UP_RETARD_DEG) : v))
    : [...row]));
}

/**
 * Finds a preset by id.
 * @param {string} id
 * @returns {Preset|undefined}
 */
export const presetById = (id) => ENGINE_PRESETS.find((p) => p.id === id);

/**
 * Presets grouped by manufacturer, in first-appearance order.
 *
 * The picker needs headings once the list outgrows a flat stack of buttons. Deriving
 * the grouping here rather than in the component keeps it assertable in plain Node —
 * the same reason `applyPreset` returns a patch instead of applying one — and means
 * the JSX renders a shape rather than computing one.
 *
 * Order comes from {@link ENGINE_PRESETS} itself, never from a second list kept
 * alongside it. A separate ordering table would be free to drift out of agreement
 * with the presets it claims to order; this cannot.
 *
 * @type {{manufacturer: string, presets: Preset[]}[]}
 */
export const PRESET_GROUPS = ENGINE_PRESETS.reduce((groups, preset) => {
  const group = groups.find((g) => g.manufacturer === preset.manufacturer);
  if (group) group.presets.push(preset);
  else groups.push({ manufacturer: preset.manufacturer, presets: [preset] });
  return groups;
}, /** @type {{manufacturer: string, presets: Preset[]}[]} */ ([]));

/**
 * A factory VE table fitted the way a calibrator finishes one: each load row set so the ECU's
 * straight-line blend between breakpoints matches the engine across the speeds it runs (least
 * squares on a 100 rpm sweep, up to the redline), not just at the breakpoints.
 * @param {{rpm: number[], load: number[]}} axes
 * @param {(rpm: number, load: number) => number} truthAt VE, percent
 * @param {number} redline
 * @returns {number[][]}
 */
export function fitVeRows(axes, truthAt, redline) {
  const R = axes.rpm, n = R.length;
  const PRIOR = 0.05;
  return axes.load.map((v) => {
    // Normal equations of a hat-function basis are tridiagonal: diag a, off-diagonal b, rhs d.
    const a = new Array(n).fill(0), b = new Array(n).fill(0), d = new Array(n).fill(0);
    const top = Math.min(R[n - 1], redline);
    for (let rpm = R[0]; rpm <= top + 1e-9; rpm += 100) {
      let i = 0;
      while (i < n - 2 && rpm > R[i + 1]) i += 1;
      const t = R[i + 1] === R[i] ? 0 : Math.min(1, Math.max(0, (rpm - R[i]) / (R[i + 1] - R[i])));
      const y = truthAt(rpm, v);
      const w0 = 1 - t, w1 = t;
      a[i] += w0 * w0; a[i + 1] += w1 * w1; b[i] += w0 * w1;
      d[i] += w0 * y; d[i + 1] += w1 * y;
    }
    for (let i = 0; i < n; i += 1) { const y = truthAt(R[i], v); a[i] += PRIOR; d[i] += PRIOR * y; }
    // Thomas algorithm.
    const c = new Array(n).fill(0), e = new Array(n).fill(0);
    for (let i = 0; i < n; i += 1) {
      const m = a[i] - (i > 0 ? b[i - 1] * c[i - 1] : 0);
      c[i] = i < n - 1 ? b[i] / m : 0;
      e[i] = (d[i] - (i > 0 ? b[i - 1] * e[i - 1] : 0)) / m;
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i -= 1) x[i] = e[i] - (i < n - 1 ? c[i] * x[i + 1] : 0);
    return x.map((val) => Number(val.toFixed(1)));
  });
}

/**
 * The injector a build's engine left the factory with: kept on the build since November
 * 2026, read through its factory engine for a save from before.
 * @param {{factoryInjIdx?: number|null, originPresetId?: string|null, presetId?: string|null}} build
 * @returns {number|null}
 */
export function stockInjectorIdx(build) {
  if (Number.isInteger(build?.factoryInjIdx)) return build.factoryInjIdx;
  const id = build?.originPresetId ?? build?.presetId;
  const p = id ? ENGINE_PRESETS.find((x) => x.id === id) : null;
  return p ? p.parts.injectorIdx : null;
}

