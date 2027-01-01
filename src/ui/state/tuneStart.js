/** SANDBOX's three ways to start tuning a freshly built engine (components/TuneStart.jsx): */

import { useSyncExternalStore } from 'react';

import { BARO_KPA, BLOWER_OPTS, DYNO_GEAR, bfsAxisOf, IDLE_COLUMN_MAX_RPM, INJECTOR_OPTS, KNOCK_SAFETY_DEG, SHEET_DP_KPA, injectorDataMatches, injectorDeadTimeMs, NM_PER_LBFT, OPEN_LOOP_KPA, airMeterHw, foreignCurve, getCal, layoutById, loadFor, loadOfPoint, mafErrorFactor, read1, readTable, tankFuel } from '../../sim/index.js';

import { changedParts, isOwnEngine, offersBaseMap, originPreset } from './baseMap.js';
import { movedLoadAxis } from './layoutSwitch.js';
import { boostSteps, unsafeEntry } from './safeBaseMap.js';

/** Where a signature holds the engine itself, and the boost target. */
const SIG_ENGINE = 0;
const SIG_BOOST = 3;

/** Where the choice is kept: `{ sig, choice }`. */
export const TUNE_START_KEY = 'ecu-lab-tune-start-1';

/**
 * What the build is, as far as a base map cares: the engine, its induction, fuel and bolt-ons.
 * A new signature is a new build, and its base map is worked out afresh.
 * @param {import('./initialState.js').StoreState['build']} build
 * @returns {string}
 */
export function buildSignature(build) {
  const { engineConfig, mods, turboOn, boostCurve, turbineIdx, turbineCount, compressorIdx, blowerId, blowerRatio, nitrous, injIdx, octaneIdx, ethanolPct, exhaustDiaIdx, sensorHw } = build;
  // The engine and the boost target sit where SIG_ENGINE and SIG_BOOST say.
  return JSON.stringify([engineConfig, mods, turboOn, turboOn ? boostCurve : null, turbineIdx, turbineCount, compressorIdx, blowerId, blowerRatio, nitrous, injIdx, octaneIdx, ethanolPct, exhaustDiaIdx, ...((sensorHw?.maf ?? 'stock') === 'stock' ? [] : [sensorHw.maf])]);
}

/**
 * Whether the start is offered: SANDBOX, an engine on the bench that is the player's own or a
 * factory one with parts changed (a stock engine has its factory calibration).
 * @param {{mode: string, build: import('./initialState.js').StoreState['build']}} s
 * @returns {boolean}
 */
export function offersTuneStart({ mode, build }) {
  return mode !== 'career' && build.engineReady !== false && (isOwnEngine(build) || offersBaseMap(build));
}

/** @type {Set<() => void>} */
const listeners = new Set();
/** @type {{sig: string, choice: string}|null|undefined} undefined: not read yet */
let cached;

/** Read the kept choice; null when none, or the browser keeps nothing. */
export function readTuneStart() {
  if (cached !== undefined) return cached;
  try { const v = JSON.parse(globalThis.localStorage?.getItem(TUNE_START_KEY) ?? 'null'); cached = v && typeof v.sig === 'string' ? v : null; } catch { cached = null; }
  return cached;
}
/** Keep the choice for this build, and tell every screen showing it. @param {string} sig @param {'base'|'guided'|'advice'} choice */
export function writeTuneStart(sig, choice) {
  cached = { sig, choice };
  try { globalThis.localStorage?.setItem(TUNE_START_KEY, JSON.stringify(cached)); } catch { /* private mode: asked again next time */ }
  for (const l of listeners) l();
}
/** Forget the kept choice (tests). */
export function clearTuneStart() {
  cached = null;
  try { globalThis.localStorage?.removeItem(TUNE_START_KEY); } catch { /* none */ }
  for (const l of listeners) l();
}
const subscribe = (/** @type {() => void} */ l) => { listeners.add(l); return () => { listeners.delete(l); }; };

/**
 * The choice that still holds for a build changed since it was made. The guide is followed through
 * its own changes (its steps and the log ask for boost, injectors, a cooler), so it holds while the
 * engine is the same one. The other two hold through a new boost target as the one-line bar: a map
 * proven at another boost is not proven at this one. Any other change is a new build.
 * @param {{sig: string, choice: string}|null} kept
 * @param {string} sig
 * @returns {string|null}
 */
function choiceNow(kept, sig) {
  if (!kept || kept.sig === sig) return kept?.choice ?? null;
  try {
    const was = JSON.parse(kept.sig);
    const is = JSON.parse(sig);
    const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);
    if (kept.choice === 'guided') return same(was[SIG_ENGINE], is[SIG_ENGINE]) ? 'guided' : null;
    was[SIG_BOOST] = is[SIG_BOOST];
    return same(was, is) ? 'advice' : null;
  } catch { return null; }
}

/**
 * The way chosen to start this build's tune, or null while it is still to choose. TUNE's card
 * and the Next bar read the same, so they never disagree.
 * @param {string} sig the build's signature
 * @returns {'base'|'guided'|'advice'|null}
 */
export function useTuneStartChoice(sig) {
  const kept = useSyncExternalStore(subscribe, readTuneStart, readTuneStart);
  return /** @type {any} */ (choiceNow(kept, sig));
}

/**
 * @typedef {object} GuideNow the guide's step now, as TUNE's guide shows it: the Next bar names it
 * @property {string} sig the build it is for
 * @property {number} n the step's number, from 1
 * @property {number} of how many steps
 * @property {string} title
 * @property {string} go its TUNE page, `dyno`, or `build:` and a part
 * @property {boolean} checkable the game checks it (false: a pull, worked from its log)
 * @property {boolean} [finished] every step is done
 * @property {GuideCell[]|null} [cells] the FUEL cells the mixture step still needs
 */
/** @type {Set<() => void>} */
const guideListeners = new Set();
/** @type {GuideNow|null} */
let guideNow = null;
/** The guide shows a step: tell the Next bar. @param {GuideNow|null} v */
export function publishGuideStep(v) {
  if (JSON.stringify(v) === JSON.stringify(guideNow)) return;
  guideNow = v;
  for (const l of guideListeners) l();
}
const subscribeGuide = (/** @type {() => void} */ l) => { guideListeners.add(l); return () => { guideListeners.delete(l); }; };
const readGuide = () => guideNow;
/**
 * The guide's step now, for this build.
 * @param {string} sig
 * @returns {GuideNow|null}
 */
export function useGuideStep(sig) {
  const v = useSyncExternalStore(subscribeGuide, readGuide, readGuide);
  return v?.sig === sig ? v : null;
}
/**
 * What the guide needs to know of a pull made while it is followed.
 * @typedef {object} GuidePull
 * @property {number} throttle % it ran at
 * @property {number} psi the boost it was allowed: the target, held to the dyno gear's limit (0 with no turbo)
 * @property {boolean} clean no knock, no lean and no missed mixture in its log
 * @property {boolean} [knock] it knocked
 */
/** Where the pulls are kept: `{ sig, pulls }`. */
const GUIDE_PULLS_KEY = 'ecu-lab-guide-pulls-1';
const GUIDE_PULLS_KEPT = 40;
/** @type {Set<() => void>} */
const pullListeners = new Set();
/** @type {{sig: string, pulls: GuidePull[]}|null|undefined} undefined: not read yet */
let pullsKept;
/** @type {GuidePull[]} */
const NO_PULLS = [];
/** Every pull kept, whichever build it was of. */
export const readGuidePulls = () => {
  if (pullsKept !== undefined) return pullsKept;
  try { const v = JSON.parse(globalThis.localStorage?.getItem(GUIDE_PULLS_KEY) ?? 'null'); pullsKept = v && Array.isArray(v.pulls) ? v : null; } catch { pullsKept = null; }
  return pullsKept;
};

/** The most boost a dyno pull may ask for: the target curve, held to the dyno gear's limit. @param {any} build @param {any} tune */
export function askedBoostPsi(build, tune) {
  if (!build.turboOn) return 0;
  const limit = getCal(tune.ecu, 'boost.gearLimit');
  const target = Math.max(0, ...build.boostCurve);
  return limit?.z ? Math.min(target, read1(limit, DYNO_GEAR)) : target;
}

/**
 * A pull was made: the guide's pull steps are ticked from these.
 * @param {{build: any, tune: any, loadKpa: number, result: {events: any[], failure?: any}}} p
 */
export function noteGuidePull({ build, tune, loadKpa, result }) {
  const sig = buildSignature(build);
  const had = readGuidePulls();
  const was = had?.sig === sig ? had.pulls : NO_PULLS;
  const now = { throttle: loadKpa, psi: askedBoostPsi(build, tune), clean: !result.failure && !result.events.some(unsafeEntry), knock: result.events.some((e) => e.type === 'knock') };
  pullsKept = { sig, pulls: [...was, now].slice(-GUIDE_PULLS_KEPT) };
  try { globalThis.localStorage?.setItem(GUIDE_PULLS_KEY, JSON.stringify(pullsKept)); } catch { /* private mode: kept for this visit */ }
  for (const l of pullListeners) l();
}
const subscribePulls = (/** @type {() => void} */ l) => { pullListeners.add(l); return () => { pullListeners.delete(l); }; };
/** The pulls made on this build. @param {string} sig @returns {GuidePull[]} */
export function useGuidePulls(sig) {
  const v = useSyncExternalStore(subscribePulls, readGuidePulls, readGuidePulls);
  return v?.sig === sig ? v.pulls : NO_PULLS;
}

/** The throttles the part-throttle step asks for, and how near a pull must be to count, %. */
const PART_THROTTLES = [40, 70];
const THROTTLE_NEAR_PCT = 10;
const FULL_THROTTLE_PCT = 95;
/** The duty injectors are sized to at peak, %: the pull log's own figure (sweep.js, 80 to 85). */
const SIZED_DUTY_PCT = 85;
/** A direct injector sprays inside a crank window, not the whole cycle: it is out at about 82 (highPressurePump.js). */
const SIZED_DUTY_DIRECT_PCT = 75;
/** How far over a boost step a pull may ask and still be that step, psi. */
const STEP_NEAR_PSI = 1;

/**
 * The step the guide is on: the first not done, in order (a step skipped ahead to is not where
 * the player is); then the pulls; the last once all are done.
 * @param {GuideStep[]} steps
 * @returns {GuideStep}
 */
export function guideStepNow(steps) {
  return steps.find((s) => s.done === false) ?? steps.find((s) => s.done === null) ?? steps[steps.length - 1];
}

/** The guide's last word: where it stops, and where the player takes over. */
const DONE = ' Once that pull is clean, the base map is done: the engine runs safe on these parts. The power left is yours to find: tap a SPARK cell to see the room the last pull measured there, add a degree or two at a time and pull again. The pull log speaks up only when something is wrong.';

/** How close a cell must come to the target to count, by table. */
export const GUIDE_TOLERANCE = Object.freeze({ spark: 1, afr: 0.3, vePct: 6, maf: 0.02 });

/** @typedef {{ri: number, ci: number, suggested: number}} GuideCell a table cell and the number to set */
/** Cells marked for the player: how a band of them is set at once. */
const BAND_HINT = 'Tap a load at the left edge to take its whole row, or use Range for a block; the editor sets them together, and Use marked numbers fills in the figures shown.';

/**
 * The cells of a table a run was read from that ask for more than the target allows: what is left
 * to change for the step to be done, cell by cell. The target is read at the player's own
 * breakpoints (the base map may sit on others). None where one table is on air and one on pressure.
 * @param {{mine: number[][], want: number[][], axes: any, wantAxes: any, points: any[], slack: number}} t
 * @returns {GuideCell[]}
 */
function cellsOver({ mine, want, axes, wantAxes, points, slack }) {
  if (axes.loadUnit !== wantAxes.loadUnit) return [];
  // The two breakpoints a value sits between (one, past the end of the axis).
  const near = (/** @type {number[]} */ axis, /** @type {number} */ v) => {
    const under = axis.filter((x) => x <= v); const over = axis.filter((x) => x >= v);
    return [...new Set([under.length ? Math.max(...under) : Math.min(...axis), over.length ? Math.min(...over) : Math.max(...axis)])].map((x) => axis.indexOf(x));
  };
  const out = new Map();
  for (const q of points) {
    const load = loadFor(axes, { mapKpa: loadOfPoint(q), airmassG: q.airCharge, bfsMs: q.bfs });
    if (readTable(mine, axes, q.rpm, load) <= readTable(want, wantAxes, q.rpm, load) + slack) continue;
    // The rows above as well: boost creeps up into them, and a table is filled past where it ran.
    const rows = new Set([...near(axes.load, load), ...axes.load.flatMap((/** @type {number} */ l, /** @type {number} */ ri) => (l > load ? [ri] : []))]);
    for (const ri of rows) {
      for (const ci of near(axes.rpm, q.rpm)) {
        const to = readTable(want, wantAxes, axes.rpm[ci], axes.load[ri]);
        if (mine[ri][ci] > to + 0.05) out.set(`${ri}:${ci}`, { ri, ci, suggested: to });
      }
    }
  }
  return [...out.values()];
}

/**
 * @typedef {object} GuideStep
 * @property {string} [brief] the step in a line, where the table below marks the cells itself
 * @property {GuideCell[]} [cells] the cells it still needs, for the table to mark
 * @property {string} id
 * @property {string} title
 * @property {string} [short] a few words for the guide's one line
 * @property {string} text what to do, with the targets the game worked out
 * @property {string} go the TUNE page (or `dyno`, or `build:` and a part) it is done on
 * @property {boolean|null} done null where the game cannot check it
 */

/** The fuel as a player names it: "91 octane", "E85". @param {{label: string}} f */
const fuelName = (f) => (/^\d+$/.test(f.label) ? `${f.label} octane` : f.label);

/**
 * What this build is against the engine it started as, in a few words a player reads: the parts
 * that make a base map different from the factory's.
 * @param {any} build
 * @returns {string[]}
 */
export function buildChanges(build) {
  const preset = originPreset(build);
  if (!preset) return ['your own engine, with a calibration generated for it'];
  const changed = changedParts(build, preset);
  const out = [];
  const peak = Math.max(0, ...(build.boostCurve ?? [0]));
  if (build.turboOn && !preset.induction?.turboOn) out.push(`${(build.turbineCount ?? 1) > 1 ? 'twin turbos' : 'a turbo'} at ${peak} psi${build.mods?.intercooler ? ' with an intercooler' : ', no intercooler'}`);
  // The turbo itself: nitrous or a blower also count as induction, and are named below.
  else if (build.turboOn && changedParts({ ...build, nitrous: null, blowerId: null }, preset).has('induction')) out.push(`the turbo changed (${peak} psi${build.mods?.intercooler ? ', intercooled' : ''})`);
  if (build.blowerId) out.push(`a ${BLOWER_OPTS.find((b) => b.id === build.blowerId)?.label ?? 'supercharger'}${build.mods?.intercooler ? ' with an intercooler' : ''}`);
  if (build.nitrous) out.push(`a ${build.nitrous.shotHp} hp ${build.nitrous.kit} nitrous shot`);
  const fitted = INJECTOR_OPTS[build.injIdx]?.cc;
  const factory = INJECTOR_OPTS[build.factoryInjIdx ?? preset.parts?.injectorIdx]?.cc;
  if (fitted && factory && fitted !== factory) out.push(`${fitted} cc injectors (factory ${factory})`);
  if (build.octaneIdx !== preset.parts?.octaneIdx) out.push(fuelName(tankFuel(build)));
  if (changed.has('block')) out.push((build.engineConfig?.compression ?? 0) > (preset.engine?.compression ?? 0) ? 'higher compression' : 'block changes');
  if (changed.has('head')) out.push('a different head or cam');
  if (changed.has('boltons')) out.push(['intake', 'exhaust', 'headers'].filter((k) => build.mods?.[k] && !preset.mods?.[k]).join(', ') || 'exhaust changes');
  if (changed.has('meter')) out.push('another air meter');
  return out;
}

/**
 * Columns with the same number told once: "11.8 at 1,500 to 2,500, 11.6 at 3,000".
 * @param {number[][]} cols [rpm, value]
 */
function stretches(cols) {
  /** @type {{from: number, to: number, v: number}[]} */
  const runs = [];
  for (const [rpm, v] of cols) {
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.v - v) < 0.05) last.to = rpm; else runs.push({ from: rpm, to: rpm, v });
  }
  return runs.map((r) => `${r.v.toFixed(1)} at ${r.from.toLocaleString('en-US')}${r.to > r.from ? ` to ${r.to.toLocaleString('en-US')}` : ''}`);
}

/**
 * The guided base map's steps for the tables as they stand, against the safe base map's.
 * @param {{build: any, tune: any, target: {ve: number[][], timing: number[][], afr: number[][], layout?: any, mafScalar?: number, ecu?: any}, samples: {rpm: number, map: number, airCharge: number}[], advice?: {overAdvanced?: any[], wrongMix?: any[]}|null, pulls?: GuidePull[]|null,
 *   clean?: boolean, parts?: {type: string, msg: string, fix: string}[]}} s `clean` and `parts` as the safe base map found them
 * @returns {GuideStep[]}
 */
export function guidedSteps({ build, tune, target, samples, advice = null, pulls = null, clean = true, parts = [] }) {
  const at = (table, layout, name, q) => {
    const axes = layoutById(layout)[name];
    return readTable(table, axes, q.rpm, loadFor(axes, { mapKpa: loadOfPoint(q), airmassG: q.airCharge, bfsMs: q.bfs }));
  };
  const mine = (name, q) => at(tune[name === 'timing' ? 'timing' : name], tune.layout, name, q);
  const theirs = (name, q) => at(target[name], target.layout, name, q);
  const pts = samples.length ? samples : [];
  const pick = (f) => pts[Math.min(pts.length - 1, Math.max(0, Math.round((pts.length - 1) * f)))];
  const anchors = pts.length ? [pick(0.2), pick(0.55), pick(0.9)] : [];
  const fittedCc = INJECTOR_OPTS[build.injIdx]?.cc;
  const boosted = !!build.turboOn || !!build.blowerId;
  const full = pts.filter((q) => loadOfPoint(q) >= 85);
  const boostPts = pts.filter((q) => loadOfPoint(q) > 110);
  const afrAt = (list) => (list.length ? theirs('afr', list[Math.floor(list.length / 2)]) : null);
  const naAfr = afrAt(full.filter((q) => loadOfPoint(q) <= 105));
  const boostAfr = afrAt(boostPts);
  const steps = boostSteps(build);
  // Spark cells past the knock limit, as TUNE's advisor judges them on the tables as they
  // stand (the limit moves with the mixture and the air, so a table comparison alone once
  // ticked a cell the advisor called past it).
  /** @type {{load: number, rpm: number, want: number, cannot?: boolean}[]} */
  const hotCells = [];
  const sparkAx = layoutById(tune.layout).timing;
  const rowText = (/** @type {number} */ v) => `${Number(v.toFixed(2))} ${sparkAx.loadUnit}`;
  if (advice?.overAdvanced) {
    for (const c of advice.overAdvanced) hotCells.push({ load: sparkAx.load[c.ri], rpm: c.rpm, want: c.suggested, cannot: !!c.sparkCannotFix });
  } else {
    const tAx = layoutById(target.layout ?? tune.layout).timing;
    if (JSON.stringify(sparkAx) === JSON.stringify(tAx) && sparkAx.loadUnit === 'kPa') {
      const reach = Math.max(BARO_KPA, ...pts.map((q) => loadOfPoint(q)));
      sparkAx.load.forEach((load, ri) => {
        if (load >= OPEN_LOOP_KPA || load > reach + 1) return;
        sparkAx.rpm.forEach((rpm, ci) => {
          if (rpm > IDLE_COLUMN_MAX_RPM && tune.timing[ri][ci] > target.timing[ri][ci] + 0.05) hotCells.push({ load, rpm, want: target.timing[ri][ci] });
        });
      });
    }
  }
  // Mixture cells the advisor calls lean.
  const leanCells = (advice?.wrongMix ?? []).filter((c) => c.suggested < c.current);
  // And every cell the step's own check reads that is still leaner than the base map: the table
  // marks them, so nothing the step needs is only in its text (a reviewer cleared every mark the
  // advisor made, and the step stayed open on numbers no cell showed).
  const overCells = cellsOver({ mine: tune.afr, want: target.afr, axes: layoutById(tune.layout).afr, wantAxes: layoutById(target.layout).afr, points: full, slack: GUIDE_TOLERANCE.afr });
  const mixCells = new Map(overCells.map((c) => [`${c.ri}:${c.ci}`, c]));
  for (const c of leanCells) {
    const had = mixCells.get(`${c.ri}:${c.ci}`);
    if (c.ri != null && (!had || c.suggested < had.suggested)) mixCells.set(`${c.ri}:${c.ci}`, { ri: c.ri, ci: c.ci, suggested: c.suggested });
  }
  // The MAF scaling the base map carries for the intake fitted: where the ECU reads the meter. A
  // step only where this build moved it from the factory's, or the player has since.
  const preset = originPreset(build);
  const mafTarget = target.mafScalar ?? build.mafScalar ?? 1;
  const factoryMaf = preset ? 1 / mafErrorFactor(preset.mods ?? {}, !!preset.induction?.turboOn) : 1;
  const mafStep = ['blend', 'maf'].includes(getCal(tune.ecu, 'config.airModel') ?? 'blend')
    && (Math.abs(mafTarget - factoryMaf) > GUIDE_TOLERANCE.maf || Math.abs((build.mafScalar ?? 1) - mafTarget) > GUIDE_TOLERANCE.maf);
  // The air meter itself: too small for the air the build draws, or read with another one's curve.
  const meter = airMeterHw(build);
  const meterShort = clean ? null : parts.find((e) => e.type === 'mafsat');
  const wrongCurve = !!meter && ['blend', 'maf'].includes(getCal(tune.ecu, 'config.airModel') ?? 'blend') && !!foreignCurve(tune.ecu, meter);
  const ownTube = !!meter?.fitted.own;
  // The injectors: a step where they were changed, or the ECU is not told the ones fitted.
  const factoryCc = INJECTOR_OPTS[build.factoryInjIdx ?? preset?.parts?.injectorIdx ?? build.injIdx]?.cc;
  const railKpa = build.fuelSystem?.basePressureKpa ?? SHEET_DP_KPA;
  const injData = fittedCc != null && tune.ecu?.injector ? injectorDataMatches(tune.ecu.injector, fittedCc, railKpa) : { dead: true, short: true };
  const injStep = fittedCc != null && (fittedCc !== factoryCc || build.ecuInjectorCc !== fittedCc || !injData.dead || !injData.short);
  // The engine computer's torque limit: a step where the factory left one holding the engine to
  // its rating and the base map raises it (safeBaseMap.js), or every part added is trimmed away.
  const myTq = getCal(tune.ecu, 'torque.limitByRpm');
  const wantTq = getCal(target.ecu, 'torque.limitByRpm');
  const tqNeed = wantTq?.z ? Math.min(...wantTq.z) : null;
  const tqFactory = preset?.factory?.torqueCapped && preset.factory.crankTq ? Math.round(preset.factory.crankTq * NM_PER_LBFT) : null;
  const tqStep = tqFactory != null && tqNeed != null && myTq?.z && tqNeed > tqFactory;
  const fuel = tankFuel(build);
  // The FUEL table is written on petrol's scale whatever is in the tank, as many tuning
  // suites show it: 14.7 is lambda 1.00, and the computer converts it with the fuel's own
  // stoichiometric ratio when it works out the fuel (sim/point.js lambdaCommanded).
  const stoich = 14.7;
  const fuelStoich = fuel.stoich ?? 14.7;
  const noCooler = boosted && !build.mods?.intercooler;
  // Nitrous: the spray's own retard and fuel, as the base map was checked with them.
  const wantRetard = build.nitrous ? getCal(target.ecu, 'nitrous.retardDeg') : null;
  const wantTrim = build.nitrous ? getCal(target.ecu, 'nitrous.fuelTrimPct') : null;
  const boostTarget = build.turboOn ? Math.max(0, ...build.boostCurve) : 0;
  // Injectors too small for the build: the base map itself runs lean on them, and so would every
  // full pull the guide goes on to ask for. The size is the log's rule, from the duty it measured.
  const maxed = clean ? null : parts.find((e) => e.type === 'fuel' && /fit (a )?larger/.test(e.fix));
  const maxedDuty = maxed && fittedCc && /^Injectors/.test(maxed.msg) ? Number(/up to (\d+)% duty/.exec(maxed.msg)?.[1]) || null : null;
  const wantCc = maxedDuty ? INJECTOR_OPTS.find((o) => o.cc >= (fittedCc * maxedDuty) / (build.engineConfig?.injection === 'direct' ? SIZED_DUTY_DIRECT_PCT : SIZED_DUTY_PCT))?.cc ?? INJECTOR_OPTS[INJECTOR_OPTS.length - 1].cc : null;
  // The part-throttle pulls still to run clean, and whether knock is what holds the last one.
  const nearThrottle = (/** @type {number} */ t) => (/** @type {GuidePull} */ p) => Math.abs(p.throttle - t) <= THROTTLE_NEAR_PCT;
  const partLeft = pulls ? PART_THROTTLES.filter((t) => !pulls.some((p) => p.clean && nearThrottle(t)(p))) : [];
  const lastPull = pulls?.[pulls.length - 1];
  const partKnock = !!lastPull?.knock && !lastPull.clean && partLeft.some((t) => nearThrottle(t)(lastPull));
  const airDone = pts.length > 0 && pts.every((q) => Math.abs(mine('ve', q) / theirs('ve', q) - 1) * 100 <= GUIDE_TOLERANCE.vePct);
  // The build's whole boost, clean at full throttle: the last step, and proof of the first pull too.
  const provenAtTop = !!pulls?.some((p) => p.clean && p.throttle >= FULL_THROTTLE_PCT && steps.length > 0 && p.psi >= steps[steps.length - 1] - STEP_NEAR_PSI / 2);
  // The order a tuner works (HP Academy, Practical Standalone Tuning; webinar 129): what the
  // ECU is told about the parts, the targets the fuel is tuned to, safe spark, then fuel from
  // low load up, and only then full throttle, a turbo at its least boost first.
  return [
    ...(build.turboOn && boostTarget <= 0 ? [{
      id: 'boost-target', title: 'Give the turbo a boost target', short: 'Boost target', go: 'boost',
      text: 'The turbo is set to make 0 psi of boost, so it only gets in the way of the exhaust: the engine makes less power than it did without it. On TUNE → BOOST, set the Boost target curve; 6–8 psi is a common first step on pump fuel.',
      done: false,
    }] : []),
    ...(maxed && (wantCc == null || wantCc > (fittedCc ?? 0)) ? [{
      id: 'bigger-injectors', title: 'Fit bigger injectors', short: 'Bigger injectors', go: 'build:fuel',
      text: wantCc
        ? `On BUILD → FUEL SYSTEM, fit ${wantCc} cc/min injectors. Injectors are the nozzles that spray the fuel. The ones on the engine now (${fittedCc} cc/min) are too small for this build: near the top of the revs they are open as long as they can be and still do not spray enough, so the engine runs lean (too little fuel), which is how pistons melt. No table can fix that. ${wantCc} leaves room to spare: a tuner sizes them to be open no more than about ${SIZED_DUTY_PCT}% of the time at full power.`
        : `${maxed.msg}. ${maxed.fix} The engine runs lean (too little fuel) on them, and no table can fix that.`,
      done: false,
    }] : []),
    ...(meterShort ? [{
      id: 'bigger-meter', title: 'Fit a bigger air meter', short: 'Bigger air meter', go: 'build:induction',
      text: `${meterShort.msg}. The air meter (MAF) is the sensor in the intake the computer measures the air with. This one has reached the most it can report, so near the top the engine takes in air the computer never sees and it runs lean (too little fuel), which is how pistons melt. No table can fix that. On BUILD → INDUCTION, fit a bigger air meter, or set Air-mass strategy to Speed-density on TUNE → AIRFLOW, which works without one.`,
      done: false,
    }] : []),
    ...(wrongCurve ? [{
      id: 'maf-curve', title: 'Load the air meter\'s own curve', short: 'Air meter curve', go: 'sensors',
      text: `Open SENSORS and press Load this meter's curve. The air meter (MAF) sends the computer a signal, and the MAF curve says how much air each signal means. You fitted another meter (${meter.fitted.label}), and the computer still reads it with the old one's curve, so every airflow comes out wrong. On a real car the curve comes with the meter, from its maker.`,
      done: false,
    }] : []),
    ...(injStep ? [{
      id: 'injectors', title: 'Tell the computer which injectors are fitted', short: 'Injector size', go: 'injectors',
      text: `Open INJECTORS and set ECU Injector Scaling to ${fittedCc}. ${factoryCc && factoryCc !== fittedCc ? `You fitted ${fittedCc} cc/min injectors where the factory ones flowed ${factoryCc}: they are the nozzles that spray the fuel, and each now sprays ${Math.round((fittedCc / factoryCc - 1) * 100)}% more in the same time.` : `The engine has ${fittedCc} cc/min injectors (the nozzles that spray the fuel), but the computer is set for ${build.ecuInjectorCc}.`} The engine's computer (the ECU) works out how long to hold them open from their size: told the wrong size, every spray is wrong and the engine runs ${build.ecuInjectorCc != null && build.ecuInjectorCc < fittedCc ? 'rich (too much fuel), which wastes power and can hide knock' : build.ecuInjectorCc != null && build.ecuInjectorCc > fittedCc ? 'lean (too little fuel), the dangerous way' : 'rich or lean whatever the tables say'}. Then enter the rest of their data sheet, shown on that page: the dead time (how long they take to open, ${injectorDeadTimeMs(14, railKpa, fittedCc).toFixed(2)} ms at 14 V) and the short pulse adder. The size alone leaves idle and cruise wrong. "Enter this data sheet" does all three.`,
      done: build.ecuInjectorCc === fittedCc && injData.dead && injData.short,
    }] : []),
    // A Nissan reads spark and mixture by the pulse that number sizes (sim/ecu/loadAxis.js).
    ...(injStep && bfsAxisOf(tune.layout) ? [{
      id: 'loadaxis', title: 'Put the load axis back', short: 'Load axis', go: 'spark',
      text: 'Open SPARK and press Rescale the load axis. This computer reads the spark and mixture tables by base fuel schedule, the injector pulse in ms. The injector size you just set changes that pulse, so the same air now reads rows written for a different load. The button multiplies the rows by the same amount. Every load then reads the cells it read before, and no cell changes.',
      done: build.ecuInjectorCc === fittedCc && movedLoadAxis({ build, tune }) === null,
    }] : []),
    ...(mafStep ? [{
      id: 'maf', title: 'Tell the computer how to read the air meter', short: 'Air meter (MAF)', go: 'sensors',
      text: ownTube
        ? `Open SENSORS and set the MAF scalar to ${mafTarget.toFixed(2)}. The scalar moves every reading of the air meter (MAF) by one share. It was set for the old meter and the pipework around it; this one came in its own housing with its own curve, so there is nothing left for it to correct.`
        : `Open SENSORS and set the MAF scalar to ${mafTarget.toFixed(2)}. The MAF is the air meter in the intake: the computer measures the air with it and adds fuel to match. The ${build.mods?.intake && build.turboOn ? 'new intake and the turbo pipework change' : build.turboOn ? 'turbo pipework changes' : 'new intake changes'} how the air flows past it, so it now reads about ${Math.round((1 - 1 / mafTarget) * 100)}% less air than really goes in, and the engine would run lean (too little fuel, the dangerous way). The scalar corrects the reading. ${mafTarget.toFixed(2)} is the figure the game checked on the dyno; on a real car it comes from the intake maker, or from a wideband oxygen sensor and the fuel trims, and your first pull's fuel trims check it the same way.`,
      done: Math.abs((build.mafScalar ?? 1) - mafTarget) <= GUIDE_TOLERANCE.maf,
    }] : []),
    ...(tqStep ? [{
      id: 'torque', title: 'Raise the computer\'s torque limit', short: 'Torque limit', go: 'torque',
      text: `Open TORQUE and raise Crank torque limit by RPM to ${tqNeed} Nm at every speed. This engine left the factory with its computer holding it to its rated ${tqFactory} Nm by trimming the boost, so whatever the parts add, the computer takes back. ${tqNeed} Nm is a tenth above the most this build makes at the crank, measured on the dyno: the room a tuner leaves so the limit never trims a clean pull. On a real car, check the gearbox and clutch are rated for it first.`,
      done: Math.min(...myTq.z) >= tqNeed - 5,
    }] : []),
    {
      id: 'mixture', title: 'Choose the fuel mixture', short: 'Fuel mixture', go: 'fuel',
      text: (() => {
        const what = `Open FUEL. This table is the mixture the computer aims for, as an air-fuel ratio (AFR) on petrol's scale: 14.7 is the mixture that burns completely (lambda 1.00), and a lower number is richer (more fuel).${Math.abs(fuelStoich - 14.7) > 0.5 ? ` That holds on ${fuelName(fuel)} too: it burns completely at about ${fuelStoich.toFixed(1)} parts air to 1 of fuel, and the computer converts the table to that itself, so 14.7 still means lambda 1.00 and 12.5 still means lambda 0.85.` : ''}`;
        // The numbers the step is checked against, across the speeds it is checked at: one middle
        // figure, typed everywhere, failed the check where the target richens toward the top (a turbo
        // V6's boost rows run 12.6 at 1500 RPM to 11.6 at 7500, and "about 12.0" left 12.0 typed in
        // cells that had to be 11.9 or richer).
        const span = (list, mid, label) => {
          if (!list.length || mid == null) return null;
          const byRpm = [...list].sort((a, b) => a.rpm - b.rpm);
          const lo = byRpm[0]; const hi = byRpm[byRpm.length - 1];
          const a = theirs('afr', lo); const z = theirs('afr', hi);
          return Math.abs(a - z) >= GUIDE_TOLERANCE.afr
            ? `${label} about ${a.toFixed(1)} at ${lo.rpm.toLocaleString('en-US')} RPM down to ${z.toFixed(1)} at ${hi.rpm.toLocaleString('en-US')} (or richer)`
            : `${label} about ${mid.toFixed(1)}`;
        };
        // On a pressure axis the boost rows' own numbers, column by column, as the safe base map
        // holds them: what the step is checked against, and what a tuner copies.
        const afrAx = layoutById(target.layout).afr;
        const boostRows = afrAx.loadUnit === 'kPa' ? afrAx.load.map((l, ri) => [l, ri]).filter(([l]) => l > 101) : [];
        // Where the rows differ, the richest of them: typed into every boost row, it satisfies each.
        const boostCols = boostRows.length ? afrAx.rpm.map((rpm, ci) => [rpm, Math.min(...boostRows.map(([, ri]) => target.afr[ri][ci]))]).filter(([rpm]) => rpm > IDLE_COLUMN_MAX_RPM && rpm <= (build.engineConfig?.redline ?? Infinity) + 500) : [];
        const boostText = boostCols.length && boostCols.some(([, v]) => Math.abs(v - boostCols[0][1]) >= GUIDE_TOLERANCE.afr)
          ? `the ${boostRows.length > 1 ? `${Math.round(Math.min(...boostRows.map(([l]) => l)))} to ${Math.round(Math.max(...boostRows.map(([l]) => l)))} kPa rows` : `${Math.round(boostRows[0][0])} kPa row`} (full boost) ${stretches(boostCols).join(', ')} RPM, or richer`
          : null;
        const wants = [naAfr && naAfr < stoich * 0.95 ? span(full.filter((q) => loadOfPoint(q) <= 105), naAfr, 'full throttle') : null, boosted && boostAfr ? (boostText ?? span(boostPts, boostAfr, 'full boost')) : null].filter(Boolean).join(' and ');
        const why = boosted ? `Boost packs more air into each cylinder, so it gets hotter: the extra fuel cools it and holds knock off, so${noCooler ? ' with no intercooler (hotter air still)' : ''} the boost rows run richer than full throttle without boost.` : 'Under load the extra fuel cools the cylinder and protects the engine.';
        const done = full.length > 0 && full.every((q) => mine('afr', q) <= theirs('afr', q) + GUIDE_TOLERANCE.afr) && !leanCells.length;
        if (done) return `${what} Your full-throttle cells are already as rich as this build needs: nothing to change. ${why}`;
        return `${what} Leave the cruise cells at ${stoich.toFixed(1)}${wants ? ` and make ${wants}` : ', and keep the full-throttle cells no higher than they are'}. ${why} Richer is the safe side for a first run; leaner is how engines get hurt. This comes before the airflow, because the airflow is tuned to hit these numbers.${leanCells.length ? ` The advisor has marked ${leanCells.length === 1 ? 'a cell' : `${leanCells.length} cells`} on the table that are leaner than safe, with the number to type under each: ${leanCells.slice(0, 3).map((c) => `${sparkAx.load[c.ri] ?? c.map} kPa at ${c.rpm} RPM to ${c.suggested}`).join(', ')}.` : ''}`;
      })(),
      done: full.length > 0 && full.every((q) => mine('afr', q) <= theirs('afr', q) + GUIDE_TOLERANCE.afr) && !leanCells.length,
      cells: [...mixCells.values()],
      ...(mixCells.size ? { brief: `${mixCells.size === 1 ? 'One cell is' : `${mixCells.size} cells are`} too lean for this build. Each is marked with the number it needs; lower is richer. ${BAND_HINT}` } : {}),
    },
    {
      id: 'spark', title: 'Start with safe spark timing', short: 'Safe timing', go: 'spark',
      text: (() => {
        const intro = `Open SPARK. Each cell is how many degrees before the piston reaches the top the spark fires. More timing makes more power, up to a point; too much causes knock, where the fuel explodes instead of burning smoothly, and knock breaks pistons.${boosted ? ` Boost raises the pressure and heat in the cylinder, so this engine knocks at less timing than it did${noCooler ? ', and with no intercooler the air going in is hotter still' : ''}: the boost rows need less timing than the rows below them.` : ''}${fuel.label === 'E85' ? ' E85 resists knock far better than pump fuel, so it takes more timing than the same engine on gasoline.' : ''}`;
        // With TUNE's advisor on the table, the step is the advisor's: the marked cells and the
        // numbers under them are what the player types, so the guide asks for nothing else. (It
        // once also quoted the safe base map's figures, 6 degrees under the limit, while the
        // marks sat 1.5 under it: followed exactly, the marks never ticked the step.)
        if (advice) {
          const cannot = hotCells.filter((c) => c.cannot);
          const typeable = hotCells.filter((c) => !c.cannot);
          // Knock no spark the table holds can fix: the boost there is the problem, as the pull
          // log says, and timing typed lower would not save the engine.
          const unfixable = cannot.length ? ` At ${cannot.length === 1 ? 'one cell' : `${cannot.length} cells`} (${cannot.slice(0, 2).map((c) => `${rowText(c.load)} at ${c.rpm} RPM`).join(', ')}${cannot.length > 2 ? ', …' : ''}) no timing the table can hold is safe at this boost: the knock limit sits under the most retard it allows. Lower the boost there first (TUNE → BOOST), or run a richer mixture, a cooler charge or better fuel, as the pull log says, then come back to this step.` : '';
          if (!typeable.length && cannot.length) return `${intro}${unfixable}`;
          return typeable.length
            ? `${intro} The advisor works out where this engine knocks at every cell it runs and has marked ${typeable.length === 1 ? 'the cell' : `the ${typeable.length} cells`} past that limit, with the number to type under each: ${typeable.slice(0, 3).map((c) => `${rowText(c.load)} at ${c.rpm} RPM to ${Number(c.want.toFixed(1))}°`).join(', ')}${typeable.length > 3 ? `, and ${typeable.length - 3} more` : ''}. Each number sits ${KNOCK_SAFETY_DEG}° under the knock limit, the margin a tuner leaves, and it does not change when you type it: set them all, then pull.${unfixable} The rest is found later on the dyno, a degree or two at a time, watching for knock.`
            : `${intro} Every full-throttle cell is under the knock limit with the ${KNOCK_SAFETY_DEG}° margin a tuner leaves: nothing to change here. The rest is found later on the dyno, a degree or two at a time, watching for knock.`;
        }
        return anchors.length
          ? `${intro} At full throttle keep the timing no higher than about ${anchors.map((q) => `${Math.round(theirs('timing', q))}° at ${Math.round(q.rpm / 100) * 100} RPM`).join(', ')}, and blend the cells between so each column rises smoothly. This starts a few degrees under what the engine can take; the rest is found later on the dyno, a degree or two at a time, watching for knock.`
          : 'Open SPARK and start the full-throttle timing a few degrees under what you expect the engine to take: too much timing causes knock, which breaks pistons.';
      })(),
      ...(advice && hotCells.length && !hotCells.some((c) => c.cannot) ? { brief: `${hotCells.length === 1 ? 'One cell is' : `${hotCells.length} cells are`} past the knock limit. Each is marked with the timing it needs. ${BAND_HINT}` } : {}),
      done: advice ? full.length > 0 && !hotCells.length : full.length > 0 && full.every((q) => mine('timing', q) <= theirs('timing', q) + GUIDE_TOLERANCE.spark) && !hotCells.length,
    },
    {
      id: 'air', title: 'Get the fuel right at part throttle', short: 'Part-throttle fuel', go: partKnock ? 'spark' : 'airflow',
      text: `Now check the fuel against what really happens. On the dyno, run a pull at 40% throttle, then on AIRFLOW press Correct VE from logs. VE (volumetric efficiency) is how full of air each cylinder gets; the computer works out the fuel from it, and the pull's oxygen-sensor log shows where it is off. Pull again and repeat until that pull's log is clean: no lean, no missed mixture and no knock. Then do the same at 70% throttle. If a pull knocks, set the SPARK cells its log names to the timing it gives; the marks on SPARK are for full throttle, so those cells may not be marked.${steps.length ? ` Keep the boost at ${steps[0]} psi for now: on TUNE → BOOST, under Boost limit by gear, set 4th (the gear the dyno pulls in) to ${steps[0]}. The Boost target curve above it stays as it is: the limit holds the boost under it until you raise it.` : ''} Tuners get the fuel right at light load before going to full throttle, because a lean full-throttle run is what damages an engine.`,
      // Logged, not guessed: the table being near the base map's says nothing about what the
      // oxygen sensor read. Without the pulls (a caller that keeps none) the table is all there is.
      done: pulls ? !partLeft.length : airDone,
      ...(partKnock ? { brief: `The last pull, at ${lastPull?.throttle}% throttle, knocked. On SPARK, set the cells its log names to the timing it gives (the marks there are for full throttle, so they may not be marked), then pull again at ${lastPull?.throttle}%.` } : {}),
    },
    {
      id: 'pull', title: steps.length ? `First full-throttle pull at ${steps[0]} psi` : 'First full-throttle pull', short: 'First full pull', go: 'dyno',
      text: `Run one full-throttle pull${steps.length ? ` with the boost held at ${steps[0]} psi (TUNE → BOOST, Boost limit by gear, 4th)` : ''}.${build.blowerId ? ' A supercharger\'s boost comes from its pulley, not from the computer, so this first pull already runs the full boost: the steps before it matter all the more.' : ''}${build.nitrous ? ' Switch the nitrous off for now with the Nitrous button on the dyno\'s controls, beside Run a pull (a kit is armed once fitted): it comes last, once the engine runs clean without it.' : ''} Then read the pull log from the top and do what it says, in its order: problems with the parts and the fuel first (a lean spot, or Correct VE from logs), then knock. Where it reports knock, set the cells it names to the numbers it gives: TUNE → SPARK marks the same cells with the same numbers. If it says false knock, the knock sensor is too sensitive; the timing is fine. Pull again until the log shows no lean and no knock.${steps.length > 1 || build.nitrous ? '' : DONE}`,
      done: pulls ? pulls.some((p) => p.clean && p.throttle >= FULL_THROTTLE_PCT && (!steps.length || p.psi <= steps[0] + STEP_NEAR_PSI)) || provenAtTop : null,
    },
    ...(steps.length > 1 ? [{
      id: 'boost', title: 'Raise the boost a little at a time', short: 'Boost in steps', go: 'boost',
      text: `On TUNE → BOOST, raise Boost limit by gear for 4th in steps: ${steps.join(' → ')} psi. At each step run a pull and fix what the log says before going higher. If a step will not run clean once the marked cells are set, stop there: the log names what limits it (better fuel, an intercooler, bigger injectors, or less boost). When you are done, set the limit back above your ${boostTarget} psi target.${build.nitrous ? '' : DONE}`,
      done: pulls ? provenAtTop : null,
    }] : []),
    ...(build.nitrous ? [{
      id: 'nitrous', title: 'Add the nitrous last', short: 'Nitrous', go: 'nitrous',
      text: `Only once the engine runs clean without it. Nitrous adds oxygen, so the ${build.nitrous.shotHp} hp shot burns more fuel, faster and hotter: while it sprays the engine needs less timing and ${build.nitrous.kit === 'dry' ? 'the computer must add the fuel for it' : 'its own fuel'}. On TUNE → NITROUS set Retard while spraying to at least ${wantRetard ?? 2}°${wantTrim ? ` and Fuel correction while spraying to ${wantTrim}%` : ''} (what the base map was checked with). Then arm it with the Nitrous button on the dyno's controls, make a pull, and work its log the same way.${DONE}`,
      done: wantRetard != null ? (getCal(tune.ecu, 'nitrous.retardDeg') ?? 0) >= wantRetard - 0.25 && (getCal(tune.ecu, 'nitrous.fuelTrimPct') ?? 0) >= (wantTrim ?? 0) - 0.5 : null,
    }] : []),
  ];
}
