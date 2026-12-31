/**
 * The engine on the bench as the simulation takes it: the store's build and calibration
 * turned into what every pull, the live engine and the advisor are solved from.
 */

import { useMemo } from 'react';

import {
  EXHAUST_DIA_OPTS, INJECTOR_OPTS, blowerCurve, blowerOf, deriveEngine, dynoConditions, ecuHardwareOf,
  idealExhaustDiameter, layoutById, mafErrorFactor, meterErrorBase, scheduledVeAt, tankFuel, turbosFitted, veTruthByPhaseFor,
} from '../../sim/index.js';

/** @typedef {ReturnType<typeof useEngineModel>} EngineModel */

/**
 * @param {import('../state/initialState.js').BuildState} build the build as it settles (useSettled.js)
 * @param {import('../state/initialState.js').TuneState} tune
 * @param {import('../state/initialState.js').SessionState} session
 */
export function useEngineModel(build, tune, session) {
  const {
    engineConfig, mods, turboOn, boostCurve, injIdx,
    turbineIdx, turbineCount, compressorIdx, exhaustDiaIdx, nitrous,
  } = build;
  const { env, liveAux, faults } = session;
  // The engine computer whose breakpoints the tables sit on (sim/layouts.js), or null
  // for the ECU Lab grid. Every pull and the live engine read the tables through it.
  const layout = useMemo(() => (tune.layout ? layoutById(tune.layout) : null), [tune.layout]);
  const octaneBonus = tankFuel(build).bonus;
  const engineDerived = useMemo(() => deriveEngine(engineConfig), [engineConfig]);
  // The live tach's full scale follows this engine's own redline (a fixed 7500 would
  // suit only a preset whose redline matches it), with headroom sized for what it
  // actually needs to show: the
  // tach has to leave room for the rev limiter's overshoot bounce (liveStep cuts
  // fuel at redline + 100 RPM) without pegging. (DYNO's own chart axis does the
  // equivalent thing with tighter headroom — see ResultScreen.jsx.)
  const tachFullScaleRpm = engineDerived.redline * 1.1;
  const idealExhaustDia = useMemo(() => idealExhaustDiameter(engineDerived.displacementL, turboOn ? Math.max(...boostCurve) : 0), [engineDerived, turboOn, boostCurve]);
  const exhaustDiaError = EXHAUST_DIA_OPTS[exhaustDiaIdx].dia - idealExhaustDia;
  // The same air meter pullInputs.js prices a pull's steady error with.
  const mafErrorBase = useMemo(() => {
    const meter = ecuHardwareOf(build).airMeter;
    return meterErrorBase(mafErrorFactor(mods, turboOn, meter), meter, tune.ecu);
  }, [build, mods, turboOn, tune.ecu]);

  // The fuel actually in the tank: a pump fuel, or whatever blend a flex tank holds.
  const fuel = useMemo(() => tankFuel(build), [build]);
  const injectorCc = INJECTOR_OPTS[injIdx].cc;

  // Every hardware choice that physically changes how the engine breathes feeds the
  // VE table: bore/stroke, cylinder count, compression, cam duration, valve springs,
  // head material, bolt-ons, exhaust diameter, turbine backpressure, and the fuel's
  // charge-cooling effect.
  //
  // The table is NEVER rewritten silently. Changing hardware leaves your logged VE
  // stale — exactly as it would in a real shop, where the old log does not update
  // itself because you bolted something on. The VE tab shows what changed and by how
  // much, and you choose when to accept it.
  // The turbine as actually fitted, count included. EVERY consumer below reads this
  // rather than indexing TURBINE_OPTS directly, so a twin-turbo preset cannot be
  // simulated as a single housing.
  // One compressor per turbo: a twin-turbo engine has two, side by side, or one after the other
  // where the ECU runs them in sequence.
  const sequence = tune.ecu?.sequential;
  const { turbine, compressor } = useMemo(
    () => turbosFitted({ turbineIdx, compressorIdx, turbineCount, engineConfig }, { sequential: sequence }),
    [turbineIdx, compressorIdx, turbineCount, engineConfig, sequence],
  );

  // A supercharger, if one is fitted instead of a turbo, and what it will make across the
  // rev range at full throttle on this engine — the header, the injector-duty preview
  // and the Engineer Score all need its boost before a pull is run.
  const blower = useMemo(() => blowerOf(build), [build]);
  const blowerWot = useMemo(() => (blower ? blowerCurve(build, fuel) : []), [blower, build, fuel]);
  const blowerPeakPsi = blowerWot.length ? Math.max(...blowerWot.map((p) => p.boostPsi)) : 0;

  const hwForVe = useMemo(() => ({
    turboOn,
    turbine: turboOn ? turbine : null,
    exhaustDia: EXHAUST_DIA_OPTS[exhaustDiaIdx].dia,
    fuel,
    peakBoostPsi: turboOn ? Math.max(...boostCurve) : 0,
    supercharged: !!blower,
  }), [turboOn, turbine, exhaustDiaIdx, fuel, boostCurve, blower]);

  // TRUE cylinder filling for the hardware as currently built. The player's `ve` table
  // is only the ECU's BELIEF about this; the gap between the two is what makes the
  // mixture drift off target and what the fuel-trim histogram measures and corrects.
  // With cam phasers, that is the filling at the phase the calibration puts the cam at.
  const vvtCal = tune.ecu?.vvt;
  const veTruth = useMemo(
    () => scheduledVeAt(engineConfig, mods, hwForVe, vvtCal),
    [engineConfig, mods, hwForVe, vvtCal],
  );

  // The engine management's world: the parts it reads and drives, and the day. The
  // breathing curve is solved at each cam phase the VVT model samples — only once, for
  // an engine with fixed cams.
  const ecuHw = useMemo(() => ({
    ...ecuHardwareOf(build),
    veTruthByPhase: veTruthByPhaseFor(engineConfig, mods, hwForVe),
  }), [build, engineConfig, mods, hwForVe]);
  // The nitrous arming switch is the cockpit's, shared by the dyno and LIVE; the bottle
  // starts at the heater's set point, or the day's temperature without one.
  const nitrousArmed = liveAux.nitrous !== false;
  const ecuBundle = useMemo(
    () => ({
      cal: tune.ecu, hw: nitrous ? { ...ecuHw, nitrous } : ecuHw,
      cond: dynoConditions(env, faults, nitrous ? { armed: nitrousArmed, heater: !!nitrous.heater } : null),
    }),
    [tune.ecu, ecuHw, env, faults, nitrous, nitrousArmed],
  );

  return {
    layout, octaneBonus, engineDerived, tachFullScaleRpm, exhaustDiaError, mafErrorBase, fuel, injectorCc,
    turbine, compressor, blower, blowerPeakPsi, hwForVe, veTruth, ecuHw, nitrousArmed, ecuBundle,
  };
}
