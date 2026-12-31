/**
 * Moving the three main tables onto another engine computer's breakpoints.
 *
 * A factory engine whose tables have not been touched gets its factory calibration
 * generated afresh on the new breakpoints (`factoryCalibrationOn`): the same physics at
 * every cell the computer has, not a resample of the 8 × 6. Anything else is the
 * player's own work, so it is carried across cell by cell: every new cell is read off the
 * old table. Where one axis is manifold pressure and the other air per cylinder, the
 * conversion is the ECU's own: the air its VE table traps at that pressure.
 *
 * A BUILD change never moves the tables. More boost or a higher limiter than the tables
 * reach is what a real ECU meets too: past its last breakpoint it reads the edge. The
 * player extends the axes when they are ready (`extendAxes`), and the new cells are
 * marked not tuned until they write them.
 */

import {
  airMeterHw, BARO_KPA, ECU_LAYOUTS, GAME_LAYOUT, LOAD_AXIS_SLACK, NISSAN_LAYOUT_ID, PSI_TO_KPA, bfsAxisOf, bfsMsPerG, bindLoadAxis,
  blowerCurve, chargeTempK, deriveEngine, ecuFuelBelief, ecuHardwareOf, engineLayout, extendAxesTo, factoryCalibrationOn,
  hasLiftControl, kFuelPctOf, kFuelledCc, layoutById, loadShift, mafErrorFactor, meterErrorBase, manifoldAt, nissanLayout, oemLayout, peakMapKpaOf, presetById, readTable,
  rescaleLoadAxis, resampleTable, solveIncreasing, tankFuel, trappedAirGrams,
} from '../../sim/index.js';
import { pullInputs } from './pullInputs.js';

/** The most manifold pressure the engine as built makes, kPa. @param {StoreState['build']} build */
function peakKpaOf(build) {
  const wot = build.blowerId ? blowerCurve(build, tankFuel(build)) : [];
  return peakMapKpaOf({
    turboOn: build.turboOn, boostCurve: build.boostCurve,
    blowerPeakPsi: wot.length ? Math.max(...wot.map((p) => p.boostPsi)) : 0,
  });
}

/**
 * The breakpoints sized to the engine as built: from cranking to just past its limiter,
 * from overrun to just past the most manifold pressure it makes (sim/layouts.js
 * `engineLayout`), 16 × 16 like most standalone and factory computers.
 *
 * @param {StoreState['build']} build
 */
function buildLayout(build) {
  return engineLayout({ redline: build.engineConfig.redline ?? 7000, peakMapKpa: peakKpaOf(build) });
}

/**
 * The layout a TUNE layout choice names, for this build: `game` for the game's 8 × 6 grid,
 * `engine` for breakpoints sized to it, or an engine computer's own (an ECU_LAYOUTS id),
 * whose tables it gives no breakpoints for sit on the engine's. `nissan-bfs` puts spark and mixture
 * on base fuel schedule and leaves the VE table on the breakpoints it has.
 *
 * @param {StoreState['build']} build
 * @param {string} choice
 * @param {StoreState['tune']|null} [tune] the tune it is for: its K, and the VE table's breakpoints
 */
export function layoutFor(build, choice, tune = null) {
  // The game's own 8 × 6 grid: where every engine that fits it starts (presets.js
  // `presetLayout`), and where a player who tried the finer grid comes back to.
  if (choice === 'game') return GAME_LAYOUT;
  const engine = buildLayout(build);
  if (choice === NISSAN_LAYOUT_ID) {
    const now = tune ? layoutById(tune.layout) : null;
    const ve = now && now.ve.loadUnit === 'kPa' && !ECU_LAYOUTS[now.id] ? now.ve : engine.ve;
    const msPerG = bfsNow({ build, tune });
    const made = nissanLayout({ ...engine.ve }, topFillG(build) * msPerG, msPerG);
    return { ...made, ve };
  }
  return ECU_LAYOUTS[choice] ? oemLayout(choice, engine.ve) : engine;
}

/** How full a cylinder a BFS axis has to reach, against outside air: past the best the VQs fill to. */
const TOP_FILL_PCT = 105;

/** The most air the axis has to reach, grams a cylinder: full throttle, or the boost asked for. @param {StoreState['build']} build */
function topFillG(build) {
  const derived = deriveEngine(build.engineConfig);
  const kpa = Math.max(BARO_KPA, peakKpaOf(build));
  return trappedAirGrams({
    veActual: TOP_FILL_PCT, mapKpa: kpa, sweptM3: derived.displacementL / derived.cyl / 1000,
    chargeK: chargeTempK(Math.max(0, (kpa - BARO_KPA) / PSI_TO_KPA), build.mods?.intercooler ?? false),
  });
}

/**
 * What a gram of air is worth in base fuel schedule on this build and tune, ms: the injector flow
 * the ECU is set for, its K, and the fuel it believes is in the tank (sim/ecu/loadAxis.js).
 * @param {{build: StoreState['build'], tune: StoreState['tune']|null}} state
 */
export function bfsNow({ build, tune }) {
  const cal = /** @type {any} */ (tune)?.ecu;
  const hw = ecuHardwareOf(build);
  const fuel = cal?.config ? ecuFuelBelief(cal, hw, hw.sensorHw?.flex ? hw.ethanolPct ?? 0 : null) : tankFuel(build);
  return bfsMsPerG(kFuelledCc(build.ecuInjectorCc, kFuelPctOf(cal)), fuel);
}

/**
 * Whether K, the injector scaling or the fuel has moved the ECU's load off what a BFS axis was
 * written for, as the pull log judges it (`loadAxisEvents`).
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @returns {number|null} the load now over the load then, or null where they agree
 */
export function movedLoadAxis({ build, tune }) {
  if (!bfsAxisOf(tune.layout)) return null;
  const shift = loadShift(tune.layout, bfsNow({ build, tune }));
  return Math.abs(shift - 1) > LOAD_AXIS_SLACK ? shift : null;
}

/**
 * The SET_LAYOUT that multiplies the BFS rows by as much as the load moved: every operating point
 * reads the cells it read before, and no cell changes.
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @returns {import('./reducer.js').SetLayoutAction}
 */
export function rescaleAxis({ build, tune }) {
  const { ve, timing, afr, baseline } = tune;
  return { type: 'SET_LAYOUT', layout: rescaleLoadAxis(/** @type {any} */ (tune.layout), bfsNow({ build, tune })), ve, timing, afr, baseline, untuned: tune.untuned ?? null };
}

/** The layouts whose breakpoints are the game's to add to: its own grid, the sized one, and the BFS rows made for this engine. */
const EXTENDABLE = new Set(['game', 'engine', NISSAN_LAYOUT_ID]);

/** The top of a BFS axis this build needs, in the ms its rows were written in. A moved axis is rescaled, not extended. */
const topMsFor = (/** @type {StoreState['build']} */ build, /** @type {any} */ axis) => topFillG(build) * axis.msPerG;

/**
 * Whether the engine reaches past its tables' breakpoints: more boost than the top load row,
 * or a limiter past the last RPM column.
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @returns {boolean}
 */
export function engineOutgrowsTables(state) {
  const { build, tune } = state;
  if (!tune.layout || typeof tune.layout !== 'object' || !EXTENDABLE.has(tune.layout.id)) return false;
  const want = buildLayout(build).ve;
  const have = tune.layout.ve;
  const bfs = bfsAxisOf(tune.layout);
  if (bfs && bfs.load[0] < topMsFor(build, bfs) - 1e-6) return true;
  return want.load[0] > have.load[0] + 0.5 || want.rpm[want.rpm.length - 1] > have.rpm[have.rpm.length - 1] + 0.5;
}

/**
 * The SET_LAYOUT that extends breakpoints sized to the engine to reach what it reaches now, as
 * tuning software's "extend axis" does: new rows and columns are ADDED, and every existing
 * breakpoint and cell stays exactly as it was (nothing is re-sampled, so a value the player
 * typed is the value that is there).
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @returns {import('./reducer.js').SetLayoutAction}
 */
export function extendAxes(state) {
  const { build, tune } = state;
  const from = layoutById(tune.layout);
  const want = buildLayout(build).ve;
  const wantAt = { loadKpa: want.load[0], rpm: want.rpm[want.rpm.length - 1] };
  const names = /** @type {const} */ (['ve', 'timing', 'afr']);
  /** @type {Record<string, ReturnType<typeof extendAxesTo>>} */
  const grown = {};
  for (const n of names) grown[n] = extendAxesTo(from[n], from[n].loadUnit === 'ms' ? { ...wantAt, loadMs: topMsFor(build, from[n]) } : wantAt);
  const to = { ...from, ve: grown.ve.axes, timing: grown.timing.axes, afr: grown.afr.axes };
  const grow = (table, n) => {
    const { addRows, addCols } = grown[n];
    return table.length && (addRows || addCols) ? extendTable(table, addRows, addCols) : table;
  };
  const was = /** @type {{ve?: string[], timing?: string[], afr?: string[]}} */ (tune.untuned ?? {});
  const untuned = Object.fromEntries(names.map((n) => {
    const { addRows } = grown[n];
    const cols = from[n].rpm.length;
    // What was marked keeps its mark, on its new row; every new row and column is marked.
    const keys = new Set((was[n] ?? []).map((k) => { const [r, c] = k.split(':').map(Number); return `${r + addRows}:${c}`; }));
    to[n].load.forEach((_, ri) => to[n].rpm.forEach((__, ci) => { if (ri < addRows || ci >= cols) keys.add(`${ri}:${ci}`); }));
    return [n, [...keys]];
  }));
  const base = tune.baseline;
  return {
    type: /** @type {const} */ ('SET_LAYOUT'), layout: to,
    ve: grow(tune.ve, 've'), timing: grow(tune.timing, 'timing'), afr: grow(tune.afr, 'afr'),
    baseline: base ? { ve: grow(base.ve, 've'), timing: grow(base.timing, 'timing'), afr: grow(base.afr, 'afr') } : base,
    untuned: /** @type {any} */ (untuned),
  };
}

/**
 * A table with `addRows` rows put above and `addCols` columns after, every old cell where it
 * was. A new cell is the edge cell it is beyond (the top row's, the last column's): what a
 * table is read as past its last breakpoint.
 * @param {number[][]} t
 * @param {number} addRows
 * @param {number} addCols
 * @returns {number[][]}
 */
function extendTable(t, addRows, addCols) {
  const last = t[0].length - 1;
  return Array.from({ length: t.length + addRows }, (_, r) => {
    const src = t[Math.max(0, r - addRows)];
    return [...src, ...Array(addCols).fill(src[last])];
  });
}

/**
 * The SET_LAYOUT carrying the tables cell by cell onto `to`, with the cells past the old
 * edge (kPa and RPM axes) marked not tuned. For a change of layout, where the breakpoints
 * differ and every new cell is read off the old table; `extendAxes` does not use it.
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @param {import('../../sim/layouts.js').Layout} to
 * @returns {import('./reducer.js').SetLayoutAction}
 */
function carried(state, to) {
  const { build, tune } = state;
  // A BFS axis is read with what a gram of air is worth to this ECU now, its air meter's error
  // included, so the tune reads the same at every operating point after the move as before it.
  const model = /** @type {any} */ (tune).ecu?.config?.airModel;
  const meter = airMeterHw(build);
  const metered = model === 'sd' || model === 'alphan' ? 1 : meterErrorBase(mafErrorFactor(build.mods, build.turboOn, meter), meter, tune.ecu) * build.mafScalar;
  const bound = (/** @type {any} */ l) => bindLoadAxis(l, bfsNow(state) * metered);
  const from = bound(layoutById(tune.layout));
  const conv = airmassConversion(state);
  const past = (axes, fromAxes) => {
    if (axes.loadUnit !== 'kPa' || fromAxes.loadUnit !== 'kPa') return [];
    const keys = [];
    axes.load.forEach((load, ri) => axes.rpm.forEach((rpm, ci) => {
      if (load > fromAxes.load[0] + 0.5 || rpm > fromAxes.rpm[fromAxes.rpm.length - 1] + 0.5) keys.push(`${ri}:${ci}`);
    }));
    return keys;
  };
  return {
    type: /** @type {const} */ ('SET_LAYOUT'), layout: to, ...moveTables(tune, from, bound(to), conv),
    baseline: moveTables(tune.baseline, from, bound(to), conv),
    untuned: { ve: past(to.ve, from.ve), timing: past(to.timing, from.timing), afr: past(to.afr, from.afr) },
  };
}

/** @typedef {import('./initialState.js').StoreState} StoreState */

/**
 * The air the ECU believes one cylinder holds at a speed and pressure, from its own VE
 * table, and the inverse. Boost heats the charge as the dyno heats it.
 * @param {Pick<StoreState, 'build'|'tune'>} state
 */
function airmassConversion(state) {
  const { build, tune } = state;
  // On an engine whose valve lift meters the air a row is a load: the manifold pressure it runs
  // that load at comes from the engine's own breathing (ecu/airPath.js).
  const lifted = hasLiftControl(/** @type {any} */ (build.engineConfig), /** @type {any} */ (tune).ecu?.vvt)
    ? pullInputs(/** @type {any} */ ({ build, tune, session: { loadKpa: 100, faults: {} } })).veTruth : null;
  const mapOf = lifted ? (rpm, kpa) => manifoldAt(lifted, rpm, kpa).mapKpa : (_, kpa) => kpa;
  const axes = layoutById(tune.layout).ve;
  const derived = deriveEngine(build.engineConfig);
  const sweptM3 = derived.displacementL / derived.cyl / 1000;
  const airmassAt = (rpm, kpa) => trappedAirGrams({
    veActual: readTable(tune.ve, axes, rpm, kpa),
    mapKpa: mapOf(rpm, kpa),
    chargeK: chargeTempK(Math.max(0, (mapOf(rpm, kpa) - BARO_KPA) / PSI_TO_KPA), build.mods?.intercooler ?? false),
    sweptM3,
  });
  const kpaFor = (rpm, g) => solveIncreasing((kpa) => airmassAt(rpm, kpa), g, 5, 600);
  return { airmassAt, kpaFor };
}

/**
 * The SET_LAYOUT payload that puts the tune on `layoutId`'s breakpoints.
 * @param {Pick<StoreState, 'build'|'tune'>} state
 * @param {string|null} layoutId an ECU_LAYOUTS id, or `engine` (or null) for breakpoints sized to the engine
 * @returns {import('./reducer.js').SetLayoutAction}
 */
export function layoutSwitch(state, layoutId) {
  const { build, tune } = state;
  const to = layoutFor(build, layoutId ?? 'engine', tune);
  const preset = build.presetId ? presetById(build.presetId) : null;
  // Untouched tables on a factory engine are its factory calibration, generated afresh on the
  // new breakpoints.
  const stockInduction = preset && !!build.turboOn === !!preset.induction.turboOn && !build.blowerId && !build.nitrous;
  const kAsSet = !bfsAxisOf(to) || kFuelPctOf(tune.ecu) === 100;
  if (preset && !tune.tablesDirty && stockInduction && kAsSet) {
    const f = factoryCalibrationOn(preset, to);
    const tables = { ve: f.ve, timing: f.timing, afr: f.afr };
    return { type: 'SET_LAYOUT', layout: to, ...tables, baseline: tables, untuned: null };
  }
  return carried(state, to);
}

/**
 * The three tables carried from one layout's breakpoints to another's.
 * @param {{ve: number[][], timing: number[][], afr: number[][]}} t
 * @param {import('../../sim/layouts.js').Layout} from
 * @param {import('../../sim/layouts.js').Layout} to
 * @param {ReturnType<typeof airmassConversion>} conv
 */
function moveTables(t, from, to, conv) {
  return {
    ve: resampleTable(t.ve, from.ve, to.ve, conv, 1),
    timing: resampleTable(t.timing, from.timing, to.timing, conv, 1),
    afr: resampleTable(t.afr, from.afr, to.afr, conv, 2),
  };
}
