/**
 * What TUNE says about the calibration before the player pulls: the advisor's own full-throttle
 * pull and the spark and fuel advice read off it, the VE table's gap from the engine's true
 * filling, and the injector duty preview.
 */

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import {
  EXHAUST_DIA_OPTS, alphaNFillAt, calibrationAdvice, dutyPreviewRpm, injectorDutyPreview, injectorLabel,
  intakeCamAt, layoutById, portStagingOf, simulateSweep, stockInjectorIdx, veRecommendations,
} from '../../sim/index.js';
import { warm } from '../sim/warm.js';

/** Under the test runner the advisor runs in the render that wants it, as `useSettled` does. */
const IMMEDIATE_ADVISOR = /** @type {any} */ (import.meta).env?.MODE === 'test';

/** What the advisor reads as before it has run: no pull and no advice. */
const NO_PULL = Object.freeze({ points: [], events: [], peakHp: 0, peakTq: 0 });
const NO_ADVICE = Object.freeze({ spark: [], fuelAdv: [], overAdvanced: [], underAdvanced: [], pastMbt: [], wrongMix: [] });

/**
 * `useMemo` that only computes while `wanted`: otherwise it hands back what it last computed
 * (or null), and computes on the first render it is wanted with inputs it has not seen.
 * @template T
 * @param {boolean} wanted
 * @param {() => T} compute
 * @param {unknown[]} deps
 * @returns {{value: T|null, now: () => T}}
 */
function useWhenWanted(wanted, compute, deps) {
  const memo = useRef(/** @type {{deps: unknown[]|null, value: T|null}} */ ({ deps: null, value: null }));
  const now = () => {
    const prev = memo.current.deps;
    if (!prev || prev.length !== deps.length || deps.some((d, i) => !Object.is(d, prev[i]))) {
      memo.current = { deps, value: compute() };
    }
    return /** @type {T} */ (memo.current.value);
  };
  if (wanted) now();
  return { value: memo.current.value, now };
}

/**
 * @param {{
 *   model: import('./useEngineModel.js').EngineModel,
 *   build: import('../state/initialState.js').BuildState,
 *   tune: import('../state/initialState.js').TuneState,
 *   session: import('../state/initialState.js').SessionState,
 *   tab: string|null,
 * }} args
 */
export function useAdvisor({ model, build, tune, session, tab }) {
  const {
    layout, octaneBonus, engineDerived, mafErrorBase, fuel, injectorCc, turbine, compressor, blower,
    veTruth, ecuHw, ecuBundle,
  } = model;
  const { engineConfig, mods, turboOn, boostCurve, injIdx, mafScalar, exhaustDiaIdx, ecuInjectorCc, blowerRatio, nitrous } = build;
  const { ve, timing, afr } = tune;
  const { health, env, faults, liveAux } = session;
  const airModel = tune.ecu?.config?.airModel ?? 'blend';
  const vvtCal = tune.ecu?.vvt;

  // THE ADVISOR AND THE DYNO MUST NEVER DISAGREE. The advisor judges the spark table
  // against a full-throttle pull of this exact engine — same physics, same ECU, same
  // manifold pressures the turbo actually makes — so a cell it calls past the knock limit
  // is one a pull knocks on, and one it calls clean is one a pull does not. Deferred, so
  // editing a table never waits on the pull; both read the same deferred tables, so they
  // always describe the same calibration.
  // The layout defers WITH its tables: a deferred 8 × 6 read through a fresh GM layout
  // (or the reverse) is a table read off the wrong breakpoints.
  const advisorTables = useMemo(() => ({ ve, timing, afr, layout }), [ve, timing, afr, layout]);
  const deferredTables = useDeferredValue(advisorTables);
  // Judged on the engine as worn, to the whole percent: health moves every LIVE step,
  // and a pull a step is not worth re-solving for a hundredth of a percent of wear.
  const hp = Math.round(health.piston), hb = Math.round(health.bearing), hv = Math.round(health.valve);
  const advisorHealth = useMemo(() => ({ piston: hp, bearing: hb, valve: hv }), [hp, hb, hv]);
  // Only when something reads it. The advisor's full-throttle pull and the spark and fuel
  // advice it feeds take about a second of a phone's main thread, and nothing on BUILD, LIVE
  // or the laptop's other apps shows them: computed on every BUILD slider step they froze the
  // page for seconds at a time.
  const advisorShown = (tab === 'tune' || tab === 'dyno' || tab === 'physics') && build.engineReady !== false;
  // And only once worked out off this thread (sim/warm.js), pull and advice both: the last advice
  // stays shown (useWhenWanted keeps it) until the new one is ready, so neither opening TUNE nor
  // editing a table ever holds the page for the second it takes.
  const ecuCal = tune.ecu;
  const warmState = useMemo(
    () => ({ build, tune: { ve, timing, afr, layout: tune.layout, ecu: ecuCal }, session: { env, faults, liveAux, loadKpa: 100 } }),
    [build, ve, timing, afr, tune.layout, ecuCal, env, faults, liveAux],
  );
  /** What the advice is worked out from. A new object exactly when one of these changes. */
  const adviceInputs = useMemo(() => ({ state: warmState, health: advisorHealth }), [warmState, advisorHealth]);
  const adviceInputsRef = useRef(adviceInputs);
  adviceInputsRef.current = adviceInputs;
  const [adviceReady, setAdviceReady] = useState(/** @type {{inputs: object, solved: {pull: any, advice: any}|null}|null} */ (null));
  const adviceBusy = useRef(false);
  const workRef = useRef(/** @type {(() => void)|null} */ (null));
  useEffect(() => {
    if (!advisorShown) return undefined;
    let t = 0; let alive = true;
    const work = () => {
      // One at a time: edits made while it works are taken together once it is done.
      if (adviceBusy.current) return;
      const inputs = adviceInputsRef.current;
      adviceBusy.current = true;
      (warm('advice', inputs) ?? Promise.resolve(null)).then((solved) => {
        adviceBusy.current = false;
        if (adviceInputsRef.current === inputs) setAdviceReady({ inputs, solved: solved?.advice ? solved : null });
        else workRef.current?.();
      });
    };
    workRef.current = work;
    // After the screen that wants it has painted.
    const raf = requestAnimationFrame(() => { t = window.setTimeout(() => { if (alive) work(); }, 0); });
    return () => { alive = false; workRef.current = null; cancelAnimationFrame(raf); window.clearTimeout(t); };
  }, [advisorShown, adviceInputs]);
  const adviceNow = adviceReady?.inputs === adviceInputs ? adviceReady : null;
  // Tests render synchronously and read the advice in the same act(): no frame to wait for.
  const advisorWanted = advisorShown && (!!adviceNow || IMMEDIATE_ADVISOR);
  const advisorPullMemo = useWhenWanted(advisorWanted, () => adviceNow?.solved?.pull ?? simulateSweep({
    loadKpa: 100, ve: deferredTables.ve, veTruth, timing: deferredTables.timing, afr: deferredTables.afr,
    turboOn, boostCurve, octaneBonus, octaneLabel: fuel.label, fuel, injectorCc, ecuInjectorCc,
    injectorLabel: injectorLabel(injIdx, stockInjectorIdx(build)), mods, mafScalar, derived: engineDerived,
    turbine, compressor, ecu: ecuBundle, layout: deferredTables.layout, exhaustDia: EXHAUST_DIA_OPTS[exhaustDiaIdx].dia,
    ...(blower ? { blower, blowerRatio } : {}), ...(nitrous ? { nitrous } : {}),
    health: advisorHealth,
  }), [deferredTables, veTruth, turboOn, boostCurve, octaneBonus, fuel, injectorCc, ecuInjectorCc,
       injIdx, mods, mafScalar, engineDerived, turbine, compressor, ecuBundle, exhaustDiaIdx, blower, blowerRatio, nitrous, advisorHealth]);
  const advisorPull = advisorPullMemo.value ?? NO_PULL;
  // Judged on the tables' own breakpoints, at the cam phase the VVT calibration holds.
  const camAt = useMemo(() => intakeCamAt(engineConfig, vvtCal), [engineConfig, vvtCal]);
  // A port kit's staging, from the calibration the advisor's pull runs, so the advisor
  // grades the charge cooling and filling the kit really leaves the engine. Built from the
  // injector settings alone, not the whole calibration.
  const kitInjector = tune.ecu.injector;
  const portStaging = useMemo(
    () => portStagingOf({ injector: kitInjector }, ecuHw.portKit),
    [kitInjector, ecuHw.portKit],
  );
  const calAdviceMemo = useWhenWanted(advisorWanted, () => adviceNow?.solved?.advice ?? calibrationAdvice({
    ve: deferredTables.ve, veTruth, timing: deferredTables.timing, afr: deferredTables.afr, layout: deferredTables.layout,
    derived: engineDerived, octaneBonus, fuel, mods, turboOn, boostCurve,
    compressor, turbine, camAt, exhaustDia: EXHAUST_DIA_OPTS[exhaustDiaIdx].dia,
    injectorCc, ecuInjectorCc, mafScalar, mafErrorBase, pull: advisorPullMemo.now(), health: advisorHealth, portKit: portStaging,
  }), [deferredTables, veTruth, engineDerived, octaneBonus, fuel, mods, turboOn, boostCurve,
       compressor, turbine, camAt, exhaustDiaIdx, injectorCc, ecuInjectorCc, mafScalar, mafErrorBase, advisorPull, advisorHealth, portStaging]);
  const calAdvice = calAdviceMemo.value ?? NO_ADVICE;

  const veAdvice = useMemo(
    // On alpha-N the table holds the fill against the outside air at each throttle row.
    () => veRecommendations(ve, engineConfig, mods,
      airModel === 'alphan' ? alphaNFillAt(veTruth, engineDerived, mods) : veTruth, (layout ?? layoutById(null)).ve),
    [ve, engineConfig, mods, veTruth, layout, airModel, engineDerived]
  );

  // Injector duty at WOT / 6500 RPM (or the redline, below it), from the tables as they
  // stand, before any pull. The same inputs as the pull (`sweepArgs` below), so the point
  // is the one the pull solves.
  const dutyRpm = dutyPreviewRpm(engineDerived);
  const dutyPreview = useMemo(() => injectorDutyPreview({
    rpm: dutyRpm, loadKpa: 100, ve, veTruth, timing, afr, layout, turboOn, boostCurve, fuel, injectorCc, ecuInjectorCc,
    mods, mafScalar, derived: engineDerived, turbine, compressor, ecu: ecuBundle, exhaustDia: EXHAUST_DIA_OPTS[exhaustDiaIdx].dia,
    ...(blower ? { blower, blowerRatio } : {}), ...(nitrous ? { nitrous } : {}),
  }), [dutyRpm, ve, veTruth, timing, afr, layout, turboOn, boostCurve, fuel, injectorCc, ecuInjectorCc, mods, mafScalar,
       engineDerived, turbine, compressor, ecuBundle, exhaustDiaIdx, blower, blowerRatio, nitrous]);

  return {
    adviceInputs, advisorPull, camAt, calAdvice, veAdvice, dutyRpm, dutyPreview,
    /** The advice on the tables as they stand, worked out now if it has not been. */
    calAdviceNow: calAdviceMemo.now,
  };
}
