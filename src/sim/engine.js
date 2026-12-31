/**
 * Engine architecture — turns the player's short-block design into the derived
 * properties the physics needs.
 *
 * Bore, stroke, compression, materials, camshaft and valve springs are all
 * player-editable and feed real physics downstream.
 */

import { SONIC_AMBIENT_MS } from './constants.js';
import { COEFF } from './coefficients.js';
import { bottomEndLimit } from './bottomEnd.js';
import {
  CYL_COUNT, MAIN_BEARINGS, TYPICAL_INTAKE_VALVE_SHARE, hasBalanceShafts, intakeValvesFor,
} from './hardware.js';

/** Stock camshaft duration, crank degrees. */
export const CAM_BASE_DURATION = 210;

/** Rev limit assumed when an engine does not state one. */
export const DEFAULT_REDLINE_RPM = 7500;

/**
 * Valve overlap — both valves open together around TDC.
 *
 * Scales with duration, and is what makes a big cam idle rough and lose manifold
 * vacuum.
 *
 * @param {number} camDuration crank degrees
 * @returns {number} overlap, crank degrees
 */
export function camOverlapDeg(camDuration) {
  return Math.max(0, (camDuration - CAM_BASE_DURATION) * COEFF.CAM_OVERLAP_PER_DEG);
}

/**
 * The engine speed above which the valves stop following the cam lobe.
 *
 * Springs must close the valve faster than the cam ramp as RPM climbs. Past their
 * limit the valve "floats" — it stops following the lobe, so the cylinder cannot fill
 * and power falls off a cliff. Bigger cams need stiffer springs, and a pushrod valvetrain,
 * with its lifter, pushrod and rocker to move, floats sooner than an overhead cam on the
 * same slider (`COEFF.FLOAT_VALVETRAIN_SCALE`).
 *
 * @param {number} springRate valve spring rate
 * @param {number} camDuration crank degrees
 * @param {string} [valvetrain] 'ohv', 'sohc' or 'dohc'; undefined means dohc
 * @returns {number} float speed, RPM
 */
export function valveFloatRpm(springRate, camDuration, valvetrain) {
  return (COEFF.FLOAT_BASE_RPM
    + (springRate - 50) * COEFF.FLOAT_PER_SPRING_RATE
    - (camDuration - CAM_BASE_DURATION) * COEFF.FLOAT_PER_CAM_DEG) * (COEFF.FLOAT_VALVETRAIN_SCALE[valvetrain ?? 'dohc'] ?? 1);
}

/**
 * The spring-rate slider in pounds: the load on the seat, the rate, and the load at full lift.
 *
 * @param {number} springRate valve spring rate slider
 * @param {string|undefined} valvetrain 'ohv', 'sohc' or 'dohc'; undefined means dohc
 * @param {number} liftIn valve lift, inches
 * @returns {{seatLb: number, rateLbIn: number, openLb: number}}
 */
export function springLoads(springRate, valvetrain, liftIn) {
  const scale = COEFF.SPRING_LOAD_SCALE[valvetrain ?? 'dohc'] ?? 1;
  const seatLb = (COEFF.SPRING_SEAT_LB_BASE + springRate) * scale;
  const rateLbIn = (COEFF.SPRING_RATE_LBIN_BASE + COEFF.SPRING_RATE_LBIN_PER * springRate) * scale;
  return { seatLb, rateLbIn, openLb: seatLb + rateLbIn * liftIn };
}

/**
 * How a cam card's lift moves the float speed, against the lift the head's valve normally
 * carries (the BUILD slider's stock figure; `valveFloatRpm` assumes it).
 *
 * The valve's acceleration on the lobe's flanks scales with lift over (duration / speed)
 * squared, and only the spring holds it on the lobe, so the speed it floats at scales with
 * the square root of the spring's force over the lift. The spring is compressed further at
 * more lift (seat + rate x lift), which pays part of it back. So a high-lift cam on the same
 * springs floats sooner, as every cam maker's spring chart says, and less lift lets it rev.
 *
 * @param {number} springRate valve spring rate slider
 * @param {string|undefined} valvetrain
 * @param {number} liftM valve lift, m
 * @param {number} typicalLiftM the lift the head normally carries, m
 * @returns {number} multiplier on the float speed; 1 at the typical lift
 */
export function liftFloatFactor(springRate, valvetrain, liftM, typicalLiftM) {
  if (liftM === typicalLiftM) return 1;
  const loadPerLift = (m) => {
    const liftIn = m / 0.0254;
    const { seatLb, rateLbIn } = springLoads(springRate, valvetrain, liftIn);
    return (seatLb + rateLbIn * liftIn / 2) / liftIn;
  };
  return Math.sqrt(loadPerLift(liftM) / loadPerLift(typicalLiftM));
}

/**
 * @typedef {object} CamLift a cam card's lifts against the head's usual ones, m
 * @property {string} valvetrain
 * @property {number|null} intakeLiftM
 * @property {number} intakeTypicalM
 * @property {number|null} exhaustLiftM
 * @property {number} exhaustTypicalM
 */

/**
 * The float-speed multiplier for a cam card's lifts at this spring: the side whose lift asks
 * most of its spring floats first.
 *
 * @param {number} springRate
 * @param {CamLift} lift
 * @returns {number}
 */
export function liftFactorOf(springRate, lift) {
  return Math.min(
    lift.intakeLiftM ? liftFloatFactor(springRate, lift.valvetrain, lift.intakeLiftM, lift.intakeTypicalM) : 1,
    lift.exhaustLiftM ? liftFloatFactor(springRate, lift.valvetrain, lift.exhaustLiftM, lift.exhaustTypicalM) : 1);
}

/**
 * The duration the float speed is read at. With no cam card a longer cam stands for the
 * catalogue's bigger cam: more duration and the extra lift ground with it, so it floats
 * sooner. Where the card states the lift, the lift is counted itself (`liftFactorOf`), and
 * duration alone is no harder on the springs: spread over more degrees, the same lift
 * accelerates the valve less, not more.
 *
 * @param {number} camDuration crank degrees, the longer of the two lobes
 * @param {CamLift|null} lift
 * @returns {number}
 */
function floatDuration(camDuration, lift) {
  return lift ? CAM_BASE_DURATION : camDuration;
}

/** The stiffest valve spring the build offers (BUILD → HEADS AND CAM). */
export const SPRING_RATE_MAX = 100;

/**
 * The spring rate that floats the valves COEFF.SPRING_MARGIN_RPM past a redline with this cam
 * (the inverse of `valveFloatRpm`), never below the stock 50.
 *
 * @param {number} redline
 * @param {number} camDuration crank degrees, the longer of the two lobes
 * @param {CamLift|null} [lift] a cam card's lift (deriveEngine's `camLift`)
 * @param {string} [valvetrain] 'ohv', 'sohc' or 'dohc'; undefined means dohc
 * @returns {number}
 */
export function springRateFor(redline, camDuration, lift = null, valvetrain = lift?.valvetrain) {
  const scale = COEFF.FLOAT_VALVETRAIN_SCALE[valvetrain ?? 'dohc'] ?? 1;
  const needed = 50 + ((redline + COEFF.SPRING_MARGIN_RPM) / scale - valveFloatRpm(50, camDuration)) / COEFF.FLOAT_PER_SPRING_RATE;
  const linear = Math.max(50, Math.ceil(needed));
  if (!lift) return linear;
  const lobe = floatDuration(camDuration, lift);
  // A cam card's lift moves the float speed with the spring's own load (liftFloatFactor), so
  // step up from the stock rate until the springs hold to the margin, or stop one
  // past the stiffest the build offers (the advice then says no spring is enough).
  for (let rate = 50; rate <= SPRING_RATE_MAX + 1; rate++) {
    if (valveFloatRpm(rate, lobe, valvetrain) * liftFactorOf(rate, lift) >= redline + COEFF.SPRING_MARGIN_RPM) return rate;
  }
  return SPRING_RATE_MAX + 1;
}

/**
 * Parasitic loss from compressing stiffer valve springs, every cycle.
 *
 * @param {number} springRate valve spring rate
 * @returns {number} extra FMEP, Pa
 */
export function springFrictionPa(springRate) {
  return Math.max(0, (springRate - 50) * COEFF.SPRING_FMEP_PER_RATE);
}

/**
 * Mean piston speed, m/s.
 *
 * The speed that actually limits an engine, more than RPM does. A long-stroke engine
 * reaches a given piston speed at fewer revolutions, which is why it cannot rev as far.
 *
 * @param {number} strokeMm stroke, mm
 * @param {number} rpm engine speed
 * @returns {number} mean piston speed, m/s
 */
export function meanPistonSpeedMs(strokeMm, rpm) {
  return 2 * (strokeMm / 1000) * (rpm / 60);
}

/**
 * Inlet Mach index — how close the charge is to choking on its way past the valve.
 *
 * Taylor's index: the gas velocity through the inlet valve, as a fraction of the speed
 * of sound. Velocity through the valve is the piston speed scaled by how much smaller
 * the valve is than the bore, so
 *
 *     Z = (bore / D_valve)^2 * meanPistonSpeed / sonicVelocity
 *
 * A yardstick, not a term in the airflow: the simulator no longer multiplies VE by any
 * function of it. The fall of VE at speed comes out of the gas-exchange model
 * (breathing.js), which flows the charge through the valves' own open area crank angle by
 * crank angle and chokes where the pressure ratio says it does.
 *
 * @param {number} boreMm bore, mm — unused directly; kept for the geometry it represents
 * @param {number} strokeMm stroke, mm
 * @param {number} rpm engine speed
 * @param {number} [sonicMs] speed of sound in the intake charge, m/s
 * @returns {number} Mach index, dimensionless
 */
export function inletMachIndex(boreMm, strokeMm, rpm, sonicMs = SONIC_AMBIENT_MS, valveAreaRatio = 1) {
  return (COEFF.MACH_BORE_VALVE_FACTOR / valveAreaRatio) * meanPistonSpeedMs(strokeMm, rpm) / sonicMs;
}

/** The reference four-valve head: two intakes at 0.36 of the bore. */
export const REFERENCE_INTAKE_AREA_SHARE = 2 * 0.36 * 0.36;

/**
 * Intake valve area against the reference four-valve head, on the same bore: the part of
 * Taylor's (bore / valve)² that is geometry. 1 for a four-valve head with typical valves;
 * a typical two-valve wedge (one valve at 0.445 of the bore) has 0.78 of it and chokes at
 * a lower piston speed; a GM LS head (one 50.8 mm valve in a 99 mm bore) has 0.98.
 *
 * @param {{bore: number, valvesPerCyl?: number, intakeValveMm?: number|null}} cfg
 * @returns {{ratio: number, intakeValves: number, intakeValveMm: number, typical: boolean}}
 */
export function intakeValveAreaRatio(cfg) {
  const valvesPerCyl = cfg.valvesPerCyl ?? 4;
  const intakeValves = intakeValvesFor(valvesPerCyl);
  const typical = cfg.intakeValveMm == null;
  const intakeValveMm = typical ? TYPICAL_INTAKE_VALVE_SHARE[valvesPerCyl] * cfg.bore : cfg.intakeValveMm;
  const share = intakeValveMm / cfg.bore;
  return { ratio: (intakeValves * share * share) / REFERENCE_INTAKE_AREA_SHARE, intakeValves, intakeValveMm, typical };
}

/**
 * @typedef {object} EngineConfig
 * @property {'I4'|'I5'|'I6'|'V6'|'V8'|'H4'|'H6'} configuration
 * @property {number} bore mm
 * @property {number} stroke mm
 * @property {number} compression static compression ratio
 * @property {'Cast Iron'|'Aluminum'} blockMaterial
 * @property {'Cast Iron'|'Aluminum'} headMaterial
 * @property {number} [camDuration] intake lobe duration at 0.050 inch lift, crank degrees
 * @property {number} [exhaustCamDuration] exhaust lobe duration at 0.050 inch lift, crank
 *   degrees. Every shipped engine states it; a save from before it existed falls back to the
 *   intake lobe's
 * @property {number} [springRate] valve spring rate
 * @property {number} [intakePortCfm] the head's peak intake port flow on a flow bench at 28
 *   inches of water, per cylinder, cfm, where it has been measured (airflow.js)
 * @property {number} [redline] rev limit, RPM
 * @property {'hydraulic'} [powerSteering] a belt-driven steering pump; absent on an electric rack (ecu/liveEcu.js `carDragNm`)
 * @property {'automatic'} [gearbox] an automatic's pump and drum drag instead of a manual's in neutral
 * @property {number} [idleRpm] the factory computer's warm idle speed in neutral, RPM (800 where none is stated)
 * @property {number} [exhaustValveMm] exhaust valve head diameter, mm; absent means the usual
 *   share of the intake's
 * @property {number} [intakeLiftMm] intake valve lift at the valve (the cam card's), mm; absent
 *   means the usual share of the valve's diameter
 * @property {number} [exhaustLiftMm] exhaust valve lift at the valve, mm
 * @property {number} [exhaustPortCfm] the head's peak exhaust port flow on a flow bench at 28
 *   inches of water, cfm
 * @property {number} [lsaDeg] lobe separation angle, cam degrees (the cam card's)
 * @property {number} [iclDeg] installed intake centreline, crank degrees after TDC
 * @property {number} [rockerRatio] a pushrod valvetrain's rocker ratio (default COEFF.ROCKER_RATIO_OHV)
 * @property {number} [headerPrimaryMm] long-tube header primary length, mm, when headers are fitted
 * @property {number} [headerPrimaryIdMm] header primary inside diameter, mm
 * @property {number} [runnerTuneRpm] the speed the intake runners are tuned to (breathing.js); default a share of the redline
 * @property {number} [runnerMm] intake runner length, mm, where the engine sets its own
 * @property {{camDuration: number, exhaustCamDuration?: number}} [manifoldCam] the cam the intake
 *   runners were tuned with; the current cam where absent (a save from before it existed)
 * @property {{prespoolRpm: number, changeoverRpm: number}} [sequential] twin turbos that take turns (hardware.js, `SequentialTurbos`)
 * @property {number} [throttles] individual throttles: how many (throttle.js, `equivalentOpening`); absent, one body
 * @property {number} [throttleMm] each one's bore, mm
 * @property {'belt'|'chain'} [timingDrive] what turns the cams, for the pictures: no physics reads it
 * @property {{cylinders: number[], firingOrder: number[]}} [deac] cylinders its ECU can shut (deactivation.js)
 * @property {import('./lift.js').LiftConfig} [lift] variable intake valve lift (lift.js), where the engine has it
 * @property {number} [intakePhaserDeg] the intake phaser's range, crank degrees of advance
 *   from parked, where the engine's maker publishes it; absent means VVT_AUTHORITY's (vvt.js)
 * @property {number} [exhaustPhaserDeg] the exhaust phaser's range, crank degrees of retard
 * @property {number} [factoryExhaustRetardDeg] where the factory calibration holds the exhaust cam, crank degrees of retard; absent means parked
 * @property {string} [vvt] cam phasers fitted: 'none', 'intake' or 'dual'. Hardware, like
 *   the cam itself; absent means fixed cams
 * @property {string} [factoryFuelPlan] the factory fuel plan (factoryFuel.js) of an engine whose own
 *   calibration runs leaner under load than a port-injected engine may (a B58's 14.7:1): the
 *   mixture advice lets it. Absent, a direct-injected engine is held to the usual boost mixture
 * @property {'port'|'direct'} [injection] where the injectors spray: into each intake port
 *   (multi-point manifold injection) or into the cylinder. Absent means port
 * @property {string} [bottomEnd] what the pistons and rods are built from: a
 *   BOTTOM_END_OPTS id (bottomEnd.js). Absent means production parts
 * @property {number} [bottomEndRatedRpm] a catalogue engine's factory assembly is rated to
 *   this speed, its own factory limiter; set when the preset is loaded
 * @property {boolean} [boostRatedBottomEnd] a factory turbo engine's bottom end, designed
 *   for boosted cylinder pressure; absent on a naturally aspirated one
 * @property {number} [peakPressureLimitBar] the peak cylinder pressure this engine's own pistons
 *   and rods carry, bar, where it is known to differ from its class (the EJ257). Forged or race
 *   parts replace it. Absent, the class figure (coefficients.js PEAK_PRESSURE_LIMIT_BAR)
 * @property {boolean} [highCompressionBottomEnd] a factory naturally aspirated engine's
 *   bottom end, designed for the cylinder pressure its own high compression makes: a
 *   12.5:1 direct-injected engine averages past what a 10:1 engine's bottom end is built
 *   for on its factory tune. Its bearings are rated like a factory turbo engine's
 *   (BEARING_PRESSURE_FREE_BAR_BOOST_RATED); its peak-pressure limit stays the NA one. Set
 *   by its preset
 * @property {1|2} [sparkPlugs] spark plugs per cylinder, both firing together (the
 *   modern Hemi, Mercedes M112, Alfa Twin Spark). Absent means one
 * @property {'ohv'|'sohc'|'dohc'} [valvetrain] how the cams work the valves; absent means
 *   DOHC, the layout every factory preset here has
 * @property {2|3|4|5} [valvesPerCyl] valves per cylinder; absent means 4
 * @property {'roller'|'flat'} [follower] cam followers; absent means the layout's usual one
 *   (roller for pushrod and SOHC, flat bucket for DOHC)
 * @property {number|null} [intakeValveMm] intake valve head diameter, mm; absent means the
 *   typical size for the layout (TYPICAL_INTAKE_VALVE_SHARE)
 * @property {number} [mainJournalMm] crankshaft main journal diameter, mm; absent means
 *   estimated from the bore (see crankGeometry in friction.js)
 * @property {number} [rodJournalMm] connecting rod journal diameter, mm
 * @property {'modern'|'older'} [frictionLevel] the engine's friction technology (see
 *   FRICTION_LEVEL_OPTS); absent means modern
 */

/**
 * @typedef {object} DerivedEngine
 * @property {number} [throttles] individual throttles, where the engine has them
 * @property {number} [throttleMm] each one's bore, mm
 * @property {any} [whole] the whole engine, when some of its cylinders are shut (deactivation.js)
 * @property {number} cyl cylinder count
 * @property {number} displacementL total displacement, litres
 * @property {number} ratio bore ÷ stroke
 * @property {number} compression static compression ratio, carried through unchanged
 * @property {number} bore cylinder bore, mm
 * @property {number} stroke stroke, mm
 * @property {number} boreFlameFactor flame-travel scaling from bore and plug count, 1 at
 *   the reference bore with one plug
 * @property {1|2} sparkPlugs spark plugs per cylinder
 * @property {number} chamberOffsetK chamber heat added to the charge by head material, K
 * @property {string} [factoryFuelPlan] the factory fuel plan its leaner full-load mixture comes from
 * @property {'port'|'direct'} injection where the fuel is sprayed
 * @property {number} evapInCylinder share of the fuel's latent heat drawn from the charge
 * @property {number} torqueScale displacement relative to the 3.5 L baseline
 * @property {number} bearingWearMult block material wear multiplier
 * @property {number} bearingFreeBar average peak pressure the bottom end carries for free, bar
 * @property {number} peakPressureLimitBar peak cylinder pressure the pistons and rods are built for, bar
 * @property {number} bearingEventBar average peak pressure that raises the bottom-end advisory, bar
 * @property {string} character human-readable bore/stroke description
 * @property {number} perCylL per-cylinder displacement, litres
 * @property {number} camDuration intake lobe duration, crank degrees
 * @property {number} exhaustCamDuration exhaust lobe duration, crank degrees
 * @property {number} springRate valve spring rate
 * @property {number} overlapDeg valve overlap, crank degrees
 * @property {CamLift} [camLift] a cam card's lifts, which move the float speed
 * @property {number} intakeCentreDeg installed intake lobe centreline, crank degrees after TDC
 * @property {number} exhaustCentreDeg exhaust lobe centreline, crank degrees before TDC
 * @property {number} ivcAbdcDeg intake closing at 0.050 inch, degrees after BDC, as installed
 * @property {number|null} evoAtdcDeg exhaust opening at 0.050 inch, degrees after TDC firing,
 *   as installed; null without a cam card (cycle.js evoAtdcDeg then)
 * @property {number} floatRpm valve float speed, RPM
 * @property {ReturnType<typeof bottomEndLimit>} bottomEnd what the pistons and rods are
 *   rated to: mean piston speed and the engine speed it is reached at (bottomEnd.js)
 * @property {number} springPa spring friction FMEP, Pa
 * @property {number} balanceShaftFrac fraction of rubbing friction added by balance shafts
 * @property {number} redline rev limit, RPM
 * @property {number} [idleRpm] warm idle speed the factory computer holds, RPM
 * @property {string} [powerSteering]
 * @property {string} [gearbox]
 * @property {string} configuration cylinder layout id, as in the config
 * @property {'ohv'|'sohc'|'dohc'} valvetrain how the cams work the valves
 * @property {number} valvesPerCyl valves per cylinder
 * @property {'roller'|'flat'} follower cam follower type
 * @property {number} intakeValves intake valves per cylinder
 * @property {number} intakeValveMm intake valve head diameter, mm (typical for the bore when not given)
 * @property {number} valveAreaRatio intake valve area relative to the reference 4-valve head
 * @property {number} mainBearings crankshaft main bearings
 * @property {number|null} mainJournalMm main journal diameter, mm; null means the bore's typical share
 * @property {number|null} rodJournalMm rod journal diameter, mm; null means the bore's typical share
 * @property {'modern'|'older'} frictionLevel the engine's friction technology (friction.js)
 */

/**
 * Turns bore/stroke/compression/materials/configuration into the physics deltas used
 * by {@link evaluatePoint}. This is the whole "engine designer" payoff.
 *
 * @param {EngineConfig} cfg
 * @returns {DerivedEngine}
 */
export function deriveEngine(cfg) {
  const cyl = CYL_COUNT[cfg.configuration];
  const boreCm = cfg.bore / 10, strokeCm = cfg.stroke / 10;
  const displacementL = (Math.PI / 4 * boreCm * boreCm * strokeCm * cyl) / 1000;
  const ratio = cfg.bore / cfg.stroke;
  const perCylL = displacementL / cyl;
  // What the architecture contributes to combustion, expressed as the two physical
  // quantities the cycle model reads rather than as bonuses in degrees. Compression
  // needs no term at all: it changes the clearance volume, and the cycle integrates
  // what follows.
  //
  // Flame travel scales with bore, so a big cylinder burns slower.
  //
  // A second plug shortens the travel. Two kernels lit together each have half the
  // chamber to cross, so the distance a flame front runs scales as one over the square
  // root of the plug count: a burn 29% shorter with two. Published reductions bracket
  // that: 11-15% measured on a 125 cc twin- vs single-plug engine (University of Danang,
  // 2023, scv.udn.vn/vdqui/BBao/37172) and about 35-40% as reported from Chandra, "A
  // Critical Study of the Dual Versus Single Plug Systems in S.I. Engines" (SAE 940452).
  // Chrysler fitted the modern Hemi with two "to get the burn rate we needed" (Ward's
  // Auto, Bob Lee). The flame-development delay is untouched: each kernel still forms.
  //
  // Not fitted. Checked afterwards against a stock 2015 6.4 L Hemi calibration (Pro's
  // docs/STOCK-TUNE-REFERENCE.md): with one plug the model's best-torque spark ran up
  // to 12 degrees past the factory table at part load; with two, within about 2.
  const sparkPlugs = cfg.sparkPlugs === 2 ? 2 : 1;
  const boreFlameFactor = (cfg.bore / COEFF.BORE_FLAME_REF_MM) / Math.sqrt(sparkPlugs);
  // An iron head runs a hotter chamber, so the charge in it starts compression hotter.
  const chamberOffsetK = cfg.headMaterial === 'Cast Iron' ? COEFF.IRON_HEAD_CHAMBER_K : 0;
  // Where the injector sprays decides how much of the fuel's evaporation cools the air
  // rather than the metal around it (see FUEL_EVAP_IN_CYLINDER_*).
  const injection = cfg.injection === 'direct' ? 'direct' : 'port';
  const evapInCylinder = injection === 'direct' ? COEFF.FUEL_EVAP_IN_CYLINDER_DIRECT : COEFF.FUEL_EVAP_IN_CYLINDER_PORT;
  // No thermal-efficiency term. The cycle model produces indicated efficiency:
  // compression changes the clearance volume, which changes the expansion the
  // integration runs over, and efficiency is whatever comes out. It is a consequence of
  // the geometry, not a fitted constant.
  const torqueScale = displacementL / 3.5;
  const bearingWearMult = cfg.blockMaterial === 'Cast Iron' ? 0.85 : 1.0;
  // What average peak pressure the bottom end carries for free, and where the advisory
  // starts: see BEARING_PRESSURE_FREE_BAR.
  // A factory bottom end built for high pressure, whether boost or a 12.5:1 compression
  // ratio puts it there, carries the same: the maker designed both for their own load.
  const pressureRated = cfg.boostRatedBottomEnd || cfg.highCompressionBottomEnd;
  const bearingFreeBar = pressureRated ? COEFF.BEARING_PRESSURE_FREE_BAR_BOOST_RATED : COEFF.BEARING_PRESSURE_FREE_BAR;
  const bearingEventBar = pressureRated ? COEFF.BEARING_EVENT_BAR_BOOST_RATED : COEFF.BEARING_EVENT_BAR;
  // The peak cylinder pressure the pistons and rods are built for: forged and race assemblies
  // carry the most, a factory turbo engine's own more than a naturally aspirated one's. An
  // engine known to be weaker than its class carries its own figure (`cfg.peakPressureLimitBar`).
  const peakPressureLimitBar = ['forged', 'race'].includes(cfg.bottomEnd) ? COEFF.PEAK_PRESSURE_LIMIT_BAR_FORGED
    : cfg.peakPressureLimitBar ?? (cfg.boostRatedBottomEnd ? COEFF.PEAK_PRESSURE_LIMIT_BAR_BOOST_RATED : COEFF.PEAK_PRESSURE_LIMIT_BAR);
  // Architecture friction. Main bearings are counted in the friction model itself
  // (friction.js: an inline six pays for its seven mains); balance shafts are a share on
  // top of it.
  const balanceShaftFrac = hasBalanceShafts(cfg.configuration, displacementL)
    ? COEFF.FMEP_BALANCE_SHAFT_FRAC : 0;
  const camDuration = cfg.camDuration ?? CAM_BASE_DURATION;
  const exhaustCamDuration = cfg.exhaustCamDuration ?? camDuration;
  const springRate = cfg.springRate ?? 50;
  // Overlap is shared between the two lobes, each bringing half of its duration to TDC, and
  // read from below none for a short cam, which a tighter separation has to make up first; the
  // more aggressive lobe is the one whose valve floats first.
  const impliedLsa = 180 + COEFF.IVC_BASE_ABDC + (camDuration - COEFF.IVC_CAM_REF_DURATION) * COEFF.IVC_PER_CAM_DEG - camDuration / 2;
  const overlapDeg = Math.max(0, ((camDuration + exhaustCamDuration) / 2 - CAM_BASE_DURATION) * COEFF.CAM_OVERLAP_PER_DEG + (cfg.lsaDeg != null ? 2 * (impliedLsa - cfg.lsaDeg) : 0));
  // Where the cam is installed: the cam card's intake centreline, or (with none) where the
  // model's own IVC puts it. The closed cycle reads the intake closing and exhaust opening
  // from here, at 0.050 inch, so degreeing the cam (advanced or retarded, a tighter or wider
  // lobe separation) moves the trapped compression and the blowdown, not only the breathing
  // (breathing.js valveEvents places the lobes on the same centres).
  const intakeCentreDeg = cfg.iclDeg ?? impliedLsa;
  // A centreline with no lobe separation keeps the model's own (`impliedLsa`), so the
  // exhaust moves with the intake as when a one-piece cam is degreed.
  const exhaustCentreDeg = cfg.lsaDeg != null || cfg.iclDeg != null ? 2 * (cfg.lsaDeg ?? impliedLsa) - intakeCentreDeg : intakeCentreDeg;
  // Without a cam card the model's own formulas, unchanged to the last bit.
  const ivcAbdcDeg = cfg.iclDeg != null ? intakeCentreDeg + camDuration / 2 - 180
    : COEFF.IVC_BASE_ABDC + (camDuration - COEFF.IVC_CAM_REF_DURATION) * COEFF.IVC_PER_CAM_DEG;
  const evoAtdcDeg = cfg.iclDeg != null || cfg.lsaDeg != null ? 360 - exhaustCentreDeg - exhaustCamDuration / 2 : null;
  const springPa = springFrictionPa(springRate);
  const redline = cfg.redline ?? DEFAULT_REDLINE_RPM;
  // What the pistons and rods are good for (bottomEnd.js).
  const bottomEnd = bottomEndLimit(cfg);
  // The valvetrain: layout, valve count and followers. They decide valvetrain friction
  // (friction.js) and, through the intake valve area, where breathing chokes.
  const valvetrain = cfg.valvetrain ?? 'dohc';
  const valvesPerCyl = cfg.valvesPerCyl ?? 4;
  const follower = cfg.follower ?? (valvetrain === 'dohc' ? 'flat' : 'roller');
  const valves = intakeValveAreaRatio({ bore: cfg.bore, valvesPerCyl, intakeValveMm: cfg.intakeValveMm });
  // Float: the spring and the longer lobe, then a cam card's lift against the lift the head
  // normally carries on each side (airflow.js breathingGeometry takes the same defaults). The
  // side whose lift asks most of its spring floats first.
  const intakeValveM = valves.intakeValveMm / 1000;
  const exhaustValvesN = Math.max(1, valvesPerCyl - valves.intakeValves);
  const exhaustValveM = cfg.exhaustValveMm ? cfg.exhaustValveMm / 1000
    : intakeValveM * COEFF.BREATH_EXHAUST_VALVE_SHARE * Math.sqrt(valves.intakeValves / exhaustValvesN);
  /** @type {CamLift|null} */
  const camLift = cfg.intakeLiftMm || cfg.exhaustLiftMm ? {
    valvetrain,
    intakeLiftM: cfg.intakeLiftMm ? cfg.intakeLiftMm / 1000 : null, intakeTypicalM: COEFF.BREATH_LIFT_PER_DIA * intakeValveM,
    exhaustLiftM: cfg.exhaustLiftMm ? cfg.exhaustLiftMm / 1000 : null, exhaustTypicalM: COEFF.BREATH_LIFT_PER_DIA * exhaustValveM,
  } : null;
  const floatBase = valveFloatRpm(springRate, floatDuration(Math.max(camDuration, exhaustCamDuration), camLift), valvetrain);
  const floatRpm = camLift ? floatBase * liftFactorOf(springRate, camLift) : floatBase;
  const character = ratio > 1.05
    ? 'Oversquare — revs and breathes higher'
    : ratio < 0.95 ? 'Undersquare — stronger low-end torque' : 'Square — balanced';
  // Compression is passed through rather than only being folded into the two terms
  // derived from it above. The cycle model needs the ratio itself, to size the clearance
  // volume it integrates over, and every call site already hands
  // `evaluatePoint` a `derived`, so carrying it here keeps the config object out of
  // the per-point signature.
  return {
    cyl, displacementL, ratio, compression: cfg.compression,
    bore: cfg.bore, stroke: cfg.stroke,
    boreFlameFactor, sparkPlugs, chamberOffsetK, injection, evapInCylinder,
    ...(cfg.factoryFuelPlan ? { factoryFuelPlan: cfg.factoryFuelPlan } : {}),
    torqueScale, bearingWearMult, bearingFreeBar, bearingEventBar, peakPressureLimitBar, character, perCylL,
    camDuration, exhaustCamDuration, intakeCentreDeg, exhaustCentreDeg, ivcAbdcDeg, evoAtdcDeg,
    springRate, overlapDeg, floatRpm, springPa, bottomEnd,
    // Only with a cam card's lift, so an engine without one derives what it always did.
    ...(camLift ? { camLift } : {}),
    ...(cfg.lift?.type === 'continuous' ? { variableLift: true } : {}),
    ...(cfg.throttles > 1 ? { throttles: cfg.throttles, throttleMm: cfg.throttleMm } : {}),
    balanceShaftFrac, redline,
    ...(cfg.idleRpm ? { idleRpm: cfg.idleRpm } : {}),
    ...(cfg.powerSteering ? { powerSteering: cfg.powerSteering } : {}),
    ...(cfg.gearbox ? { gearbox: cfg.gearbox } : {}),
    configuration: cfg.configuration, valvetrain, valvesPerCyl, follower,
    intakeValves: valves.intakeValves, intakeValveMm: valves.intakeValveMm, valveAreaRatio: valves.ratio,
    mainBearings: MAIN_BEARINGS[cfg.configuration],
    mainJournalMm: cfg.mainJournalMm ?? null, rodJournalMm: cfg.rodJournalMm ?? null,
    frictionLevel: cfg.frictionLevel === 'older' ? 'older' : 'modern',
  };
}
